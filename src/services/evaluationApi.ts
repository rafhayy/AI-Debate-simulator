import { ArgumentEvaluation } from '../types/debate';

const EVALUATION_TIMEOUT_MS = 28_000;

export interface EvaluateArgumentRequest {
  entryId: string;
  topic: string;
  userPosition: 'for' | 'against';
  currentRound: number;
  totalRounds: number;
  userArgument: string;
  previousUserStatements: Array<{ round: number; stage: string; content: string }>;
  latestOpponentStatement?: string;
}

export type EvaluateArgumentResponse =
  | { skipped: true; entryId: string; reason: string }
  | { skipped: false; evaluation: ArgumentEvaluation };

export class EvaluationApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'EVALUATION_ERROR', status = 500) {
    super(message);
    this.name = 'EvaluationApiError';
    this.code = code;
    this.status = status;
  }
}

const FILLER_WORDS = new Set([
  'hi', 'hello', 'hey', 'yo', 'hola', 'greetings',
  'thanks', 'thank', 'you', 'ok', 'okay', 'sure', 'yes', 'no', 'yeah', 'yep', 'nope',
  'um', 'uh', 'er', 'ah', 'hmm', 'like', 'well', 'so', 'actually', 'basically',
  'good', 'morning', 'afternoon', 'evening', 'bye', 'goodbye', 'please', 'sorry',
  'test', 'testing', 'mic', 'check', 'can', 'hear', 'me', 'one', 'two', 'three',
]);

/**
 * Fast client-side pre-filter to avoid spending free-tier tokens on greetings,
 * mic noise, filler-only utterances, or incomplete transcript fragments.
 */
export function isSubstantiveArgument(text: string): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 24) return false;
  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length < 6) return false;
  const meaningful = words.filter((w) => !FILLER_WORDS.has(w) && w.length >= 2);
  return meaningful.length >= 4;
}

export function computeSessionAverageScore(
  entries: Array<{ role: string; evaluation?: ArgumentEvaluation }>
): number | null {
  const scores = entries
    .filter((entry) => entry.role === 'user' && typeof entry.evaluation?.overallScore === 'number')
    .map((entry) => entry.evaluation!.overallScore);
  if (scores.length === 0) return null;
  const sum = scores.reduce((acc, value) => acc + value, 0);
  return Math.round(sum / scores.length);
}

export async function requestArgumentEvaluation(
  payload: EvaluateArgumentRequest,
  externalSignal?: AbortSignal
): Promise<EvaluateArgumentResponse> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, EVALUATION_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      throw new EvaluationApiError('Evaluation cancelled.', 'ABORTED', 499);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch('/api/debate/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new EvaluationApiError('Evaluation timed out after 28 seconds.', 'TIMEOUT', 504);
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new EvaluationApiError('Evaluation cancelled.', 'ABORTED', 499);
    }
    throw new EvaluationApiError('Network error while evaluating argument.', 'NETWORK_ERROR', 0);
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'Unable to evaluate argument right now.';
    const code = typeof data.code === 'string' ? data.code : 'EVALUATION_ERROR';
    throw new EvaluationApiError(message, code, response.status);
  }

  return data as unknown as EvaluateArgumentResponse;
}
