import { ArgumentEntry, CoachingReport, ResolvedPosition } from '../types/debate';

const COACH_TIMEOUT_MS = 28_000;

export class CoachApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'COACH_ERROR', status = 500) {
    super(message);
    this.name = 'CoachApiError';
    this.code = code;
    this.status = status;
  }
}

export interface CoachRequestDigest {
  round: number;
  stage: string;
  overallScore: number;
  categoryScores: {
    logicalReasoning: number;
    evidenceSupport: number;
    relevance: number;
    clarityStructure: number;
    rebuttalEffectiveness: number | null;
  };
  fallacies: string[];
  contradictionCount: number;
  weaknesses: string[];
  unsupportedClaims: string[];
  excerpt: string;
}

export function buildCoachDigestsFromEntries(entries: ArgumentEntry[]): CoachRequestDigest[] {
  return entries
    .filter((entry) => entry.role === 'user' && entry.evaluation)
    .map((entry) => {
      const ev = entry.evaluation!;
      return {
        round: ev.round,
        stage: ev.stage,
        overallScore: ev.overallScore,
        categoryScores: ev.categoryScores,
        fallacies: ev.fallacies.map((f) => f.name),
        contradictionCount: ev.contradictions.length,
        weaknesses: ev.weaknesses.slice(0, 4),
        unsupportedClaims: ev.unsupportedClaims.slice(0, 4),
        excerpt: entry.content.trim().slice(0, 320),
      };
    });
}

export async function requestCoachingReport(
  params: {
    topic: string;
    userPosition: ResolvedPosition;
    isPerspectivePractice?: boolean;
    entries: ArgumentEntry[];
  },
  externalSignal?: AbortSignal
): Promise<CoachingReport> {
  const digests = buildCoachDigestsFromEntries(params.entries);
  if (digests.length === 0) {
    throw new CoachApiError(
      'At least one evaluated argument is required before generating coaching.',
      'NO_EVALUATIONS',
      400
    );
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, COACH_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      throw new CoachApiError('Coaching request cancelled.', 'ABORTED', 499);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch('/api/debate/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: params.topic.trim(),
        userPosition: params.userPosition,
        isPerspectivePractice: Boolean(params.isPerspectivePractice),
        digests,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new CoachApiError('Coaching generation timed out after 28 seconds.', 'TIMEOUT', 504);
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new CoachApiError('Coaching request cancelled.', 'ABORTED', 499);
    }
    throw new CoachApiError('Network error while generating coaching.', 'NETWORK_ERROR', 0);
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
        : 'Unable to generate coaching recommendations right now.';
    const code = typeof data.code === 'string' ? data.code : 'COACH_ERROR';
    throw new CoachApiError(message, code, response.status);
  }

  if (!data.report || typeof data.report !== 'object') {
    throw new CoachApiError('Invalid coaching response from server.', 'INVALID_RESPONSE', 502);
  }

  return data.report as CoachingReport;
}
