import {
  ArgumentEntry,
  DebateDifficulty,
  DebatePersonality,
  ResolvedPosition,
} from '../types/debate';

export const DEBATE_REQUEST_TIMEOUT_MS = 30_000;

export interface DebateTurnRequest {
  topic: string;
  userPosition: ResolvedPosition;
  difficulty: DebateDifficulty;
  personality: DebatePersonality;
  currentRound: number;
  totalRounds: number;
  userArgument: string;
  contextNotes?: string;
  spokenMode?: boolean;
  history: Pick<ArgumentEntry, 'role' | 'round' | 'stage' | 'content'>[];
}

export interface DebateTurnResponse {
  aiArgument: string;
  aiPosition: ResolvedPosition;
  userPosition: ResolvedPosition;
  round: number;
  stage: string;
  totalRounds: number;
  completed: boolean;
  model: string;
  generatedAt: string;
}

export class DebateApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'API_ERROR', status = 500) {
    super(message);
    this.name = 'DebateApiError';
    this.code = code;
    this.status = status;
  }
}

export async function fetchDebateHealth(): Promise<{ configured: boolean; model: string }> {
  const response = await fetch('/api/debate/health');
  if (!response.ok) {
    throw new DebateApiError('Could not check AI service readiness.', 'HEALTH_CHECK_FAILED', response.status);
  }
  return (await response.json()) as { configured: boolean; model: string };
}

export async function requestAiDebateTurn(
  payload: DebateTurnRequest,
  externalSignal?: AbortSignal
): Promise<DebateTurnResponse> {
  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, DEBATE_REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timeoutId);
      throw new DebateApiError('Request was cancelled.', 'ABORTED', 499);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch('/api/debate/turn', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new DebateApiError(
        'The AI opponent did not respond within 30 seconds. Please check your connection and click Retry.',
        'TIMEOUT',
        504
      );
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new DebateApiError('Request was cancelled.', 'ABORTED', 499);
    }
    throw new DebateApiError(
      'Unable to reach the debate server. Check your connection and retry.',
      'NETWORK_ERROR',
      0
    );
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response body
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'The AI opponent could not generate a counterargument. Please retry.';
    const code = typeof data.code === 'string' ? data.code : 'UPSTREAM_ERROR';
    throw new DebateApiError(message, code, response.status);
  }

  if (typeof data.aiArgument !== 'string' || !data.aiArgument.trim()) {
    throw new DebateApiError(
      'The server returned an empty counterargument. Please retry.',
      'EMPTY_RESPONSE',
      502
    );
  }

  return data as unknown as DebateTurnResponse;
}
