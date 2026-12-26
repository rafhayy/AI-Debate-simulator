import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import {
  buildDebateInputPrompt,
  buildDebateSystemInstruction,
  buildVoiceDebateSystemInstruction,
  getThinkingLevelForDifficulty,
  getVoiceNameForPersonality,
  type ServerDifficulty,
  type ServerPersonality,
  type ServerPosition,
  type ServerTranscriptEntry,
} from './server/debatePrompts.ts';
import {
  ALLOWED_FALLACIES,
  buildEvaluationSystemInstruction,
  buildEvaluationUserPrompt,
  checkSubstantiveArgument,
  EVALUATION_RESPONSE_SCHEMA,
} from './server/evaluationPrompt.ts';
import {
  buildCoachSystemInstruction,
  buildCoachUserPrompt,
  COACH_RESPONSE_SCHEMA,
  type CoachEvaluationDigest,
} from './server/coachPrompt.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Text Debate: Fast, free-tier Gemini model verified via Interactions API
const TEXT_MODEL_ID = 'gemini-3.5-flash-lite';
// Voice Debate: Official Gemini Live API unified native audio model
const LIVE_MODEL_ID = 'gemini-4-live';

const SERVER_REQUEST_TIMEOUT_MS = 28_000;
const LIVE_CONNECT_TIMEOUT_MS = 15_000;
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_DIFFICULTIES = new Set<ServerDifficulty>([
  'beginner',
  'intermediate',
  'advanced',
  'expert',
]);

const VALID_PERSONALITIES = new Set<ServerPersonality>([
  'professor',
  'lawyer',
  'philosopher',
  'challenger',
  'friendly_coach',
  'expert_debater',
]);

const VALID_POSITIONS = new Set<ServerPosition>(['for', 'against']);

// Standard client for Interactions API (text debate)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
    timeout: SERVER_REQUEST_TIMEOUT_MS,
  },
});

// Dedicated module-scope Live API client (requires v1beta)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function hasConfiguredApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function getRoundStageLabelServer(round: number, totalRounds: number): string {
  if (totalRounds === 1) return 'Single Statement';
  if (round === 1) return 'Opening Case';
  if (round === totalRounds) return 'Closing Summary';
  if (totalRounds === 3 && round === 2) return 'Rebuttal & Clash';
  if (totalRounds === 4 && round === 2) return 'First Rebuttal';
  if (totalRounds === 4 && round === 3) return 'Cross-Examination';
  if (totalRounds === 5 && round === 2) return 'Constructive Extension';
  if (totalRounds === 5 && round === 3) return 'Direct Clash';
  if (totalRounds === 5 && round === 4) return 'Final Rebuttal';
  return `Round ${round} Rebuttal`;
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as { status?: number; statusCode?: number; code?: number };
  if (typeof candidate.status === 'number') return candidate.status;
  if (typeof candidate.statusCode === 'number') return candidate.statusCode;
  if (typeof candidate.code === 'number') return candidate.code;
  return undefined;
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; message?: string };
  const name = (err.name ?? '').toLowerCase();
  const message = (err.message ?? '').toLowerCase();
  return (
    name.includes('abort') ||
    name.includes('timeout') ||
    message.includes('aborted') ||
    message.includes('timed out')
  );
}

function isTransientUpstreamError(error: unknown): boolean {
  const status = extractStatusCode(error);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    message.includes('overloaded') ||
    message.includes('high demand') ||
    message.includes('temporarily unavailable') ||
    message.includes('econnreset')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractOutputText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const collected: string[] = [];
    for (const step of interaction.steps) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block && block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
            collected.push(block.text.trim());
          }
        }
      }
    }
    if (collected.length > 0) {
      return collected.join('\n\n').trim();
    }
  }
  return '';
}

async function generateWithinBudget(params: {
  input: string;
  systemInstruction: string;
  thinkingLevel: 'minimal' | 'medium' | 'high';
  signal: AbortSignal;
}): Promise<string> {
  const startedAt = Date.now();
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const elapsed = Date.now() - startedAt;
    const remainingMs = SERVER_REQUEST_TIMEOUT_MS - elapsed;
    if (remainingMs <= 1500 || params.signal.aborted) {
      const timeoutErr = new Error('AI request exceeded the 28-second server timeout.');
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }

    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort(params.signal.reason);
    params.signal.addEventListener('abort', onParentAbort, { once: true });
    const attemptTimer = setTimeout(() => {
      attemptController.abort(new Error('Upstream timeout'));
    }, remainingMs);

    try {
      const interaction = await ai.interactions.create(
        {
          model: TEXT_MODEL_ID,
          input: params.input,
          system_instruction: params.systemInstruction,
          generation_config: {
            thinking_level: params.thinkingLevel,
          },
          store: false,
        },
        { signal: attemptController.signal }
      );

      const output = extractOutputText(
        interaction as {
          output_text?: string;
          steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
        }
      );

      if (!output) {
        throw new Error('The AI model returned an empty response. Please try again.');
      }
      return output;
    } catch (error) {
      lastError = error;
      const elapsedAfter = Date.now() - startedAt;
      const leftAfter = SERVER_REQUEST_TIMEOUT_MS - elapsedAfter;

      if (
        attempt < maxAttempts &&
        !params.signal.aborted &&
        leftAfter > 9_000 &&
        isTransientUpstreamError(error)
      ) {
        const delayMs = 600 + Math.floor(Math.random() * 250);
        await sleep(delayMs);
        continue;
      }
      throw error;
    } finally {
      clearTimeout(attemptTimer);
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }

  throw lastError ?? new Error('Failed to generate AI debate response.');
}

function sanitizeHistory(raw: unknown): ServerTranscriptEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: ServerTranscriptEntry[] = [];

  const slice = raw.slice(-24);
  for (const item of slice) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const role = record.role === 'user' || record.role === 'ai' ? record.role : null;
    const content = typeof record.content === 'string' ? record.content.trim().slice(0, 4000) : '';
    const round =
      typeof record.round === 'number' && Number.isInteger(record.round) && record.round >= 1 && record.round <= 10
        ? record.round
        : 1;
    const stage = typeof record.stage === 'string' ? record.stage.trim().slice(0, 60) : `Round ${round}`;
    if (role && content) {
      entries.push({ role, round, stage, content });
    }
  }
  return entries;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

// Existing Text Debate Health
app.get('/api/debate/health', (_req: Request, res: Response) => {
  res.json({
    configured: hasConfiguredApiKey(),
    model: TEXT_MODEL_ID,
    timeoutMs: SERVER_REQUEST_TIMEOUT_MS,
  });
});

// Voice Debate Health
app.get('/api/voice/health', (_req: Request, res: Response) => {
  res.json({
    configured: hasConfiguredApiKey(),
    liveAvailable: hasConfiguredApiKey(),
    model: LIVE_MODEL_ID,
    fallbackModel: TEXT_MODEL_ID,
    sampleRates: { input: 16000, output: 24000 },
  });
});

// Existing Text Debate Turn Route (preserved identically)
app.post('/api/debate/turn', async (req: Request, res: Response) => {
  const reqStartedAt = Date.now();

  if (!hasConfiguredApiKey()) {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error:
        'GEMINI_API_KEY is not configured on the server. Add your free-tier Gemini API key in Settings > Secrets and retry.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid JSON request body.' });
    return;
  }

  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  const userArgument = typeof body.userArgument === 'string' ? body.userArgument.trim() : '';
  const contextNotes = typeof body.contextNotes === 'string' ? body.contextNotes.trim().slice(0, 1500) : '';
  const rawPosition = typeof body.userPosition === 'string' ? body.userPosition : '';
  const rawDifficulty = typeof body.difficulty === 'string' ? body.difficulty : '';
  const rawPersonality = typeof body.personality === 'string' ? body.personality : '';
  const currentRound = Number(body.currentRound);
  const totalRounds = Number(body.totalRounds);
  const isVoiceFallback = Boolean(body.spokenMode);

  if (topic.length < 6 || topic.length > 500) {
    res.status(400).json({
      code: 'INVALID_TOPIC',
      error: 'Debate motion must be between 6 and 500 characters.',
    });
    return;
  }

  if (userArgument.length < 3 || userArgument.length > 6000) {
    res.status(400).json({
      code: 'INVALID_ARGUMENT',
      error: 'Your debate argument must be between 3 and 6,000 characters.',
    });
    return;
  }

  if (!VALID_POSITIONS.has(rawPosition as ServerPosition)) {
    res.status(400).json({
      code: 'INVALID_POSITION',
      error: 'User position must be either "for" or "against".',
    });
    return;
  }

  if (!VALID_DIFFICULTIES.has(rawDifficulty as ServerDifficulty)) {
    res.status(400).json({
      code: 'INVALID_DIFFICULTY',
      error: 'Difficulty must be beginner, intermediate, advanced, or expert.',
    });
    return;
  }

  if (!VALID_PERSONALITIES.has(rawPersonality as ServerPersonality)) {
    res.status(400).json({
      code: 'INVALID_PERSONALITY',
      error: 'Selected AI opponent personality is invalid.',
    });
    return;
  }

  if (
    !Number.isInteger(totalRounds) ||
    totalRounds < 1 ||
    totalRounds > 5 ||
    !Number.isInteger(currentRound) ||
    currentRound < 1 ||
    currentRound > totalRounds
  ) {
    res.status(400).json({
      code: 'INVALID_ROUND',
      error: 'Round numbers are out of range for this debate configuration.',
    });
    return;
  }

  const userPosition = rawPosition as ServerPosition;
  const aiPosition: ServerPosition = userPosition === 'for' ? 'against' : 'for';
  const difficulty = rawDifficulty as ServerDifficulty;
  const personality = rawPersonality as ServerPersonality;
  const stageLabel = getRoundStageLabelServer(currentRound, totalRounds);
  const history = sanitizeHistory(body.history);

  const systemInstruction = isVoiceFallback
    ? buildVoiceDebateSystemInstruction({
        topic,
        userPosition,
        aiPosition,
        difficulty,
        personality,
        currentRound,
        totalRounds,
        stageLabel,
        contextNotes,
      })
    : buildDebateSystemInstruction({
        topic,
        userPosition,
        aiPosition,
        difficulty,
        personality,
        currentRound,
        totalRounds,
        stageLabel,
        contextNotes,
      });

  const inputPrompt = buildDebateInputPrompt({
    topic,
    userPosition,
    aiPosition,
    currentRound,
    totalRounds,
    stageLabel,
    history,
    userArgument,
  });

  const requestController = new AbortController();
  let timedOut = false;
  const overallTimer = setTimeout(() => {
    timedOut = true;
    requestController.abort(new Error('Request timed out'));
  }, SERVER_REQUEST_TIMEOUT_MS);

  const onClose = () => {
    if (!res.writableEnded) {
      requestController.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);

  try {
    const aiArgument = await generateWithinBudget({
      input: inputPrompt,
      systemInstruction,
      thinkingLevel: getThinkingLevelForDifficulty(difficulty),
      signal: requestController.signal,
    });

    if (res.writableEnded) return;

    console.info(
      `[debate] OK model=${TEXT_MODEL_ID} difficulty=${difficulty} personality=${personality} spoken=${isVoiceFallback} round=${currentRound}/${totalRounds} ms=${Date.now() - reqStartedAt}`
    );

    res.json({
      aiArgument,
      aiPosition,
      userPosition,
      round: currentRound,
      stage: stageLabel,
      totalRounds,
      completed: currentRound >= totalRounds,
      model: TEXT_MODEL_ID,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (res.writableEnded) return;

    const status = extractStatusCode(error);
    const rawMessage = error instanceof Error ? error.message : 'Unexpected server error.';
    const lower = rawMessage.toLowerCase();

    console.error(
      `[debate] ERR model=${TEXT_MODEL_ID} difficulty=${difficulty} status=${status ?? 'none'} timedOut=${timedOut} ms=${Date.now() - reqStartedAt} msg=${rawMessage.slice(0, 180)}`
    );

    if (timedOut || isAbortOrTimeoutError(error)) {
      res.status(504).json({
        code: 'TIMEOUT',
        error:
          'The AI opponent took too long to respond (timed out after 28 seconds). Please retry.',
      });
      return;
    }

    if (status === 401 || status === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
      res.status(403).json({
        code: 'API_KEY_INVALID',
        error:
          'Your Gemini API key could not be verified. Please check GEMINI_API_KEY in Settings > Secrets and try again.',
      });
      return;
    }

    if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error:
          'The free-tier Gemini API rate limit was reached. Wait a few moments and click Retry.',
      });
      return;
    }

    if (status === 503 || lower.includes('high demand') || lower.includes('overloaded')) {
      res.status(503).json({
        code: 'HIGH_DEMAND',
        error:
          'The Gemini model is temporarily experiencing high demand. Wait a moment and click Retry.',
      });
      return;
    }

    if (status === 404) {
      res.status(502).json({
        code: 'MODEL_UNAVAILABLE',
        error: `The configured model (${TEXT_MODEL_ID}) was not found by the API endpoint. Please verify your API configuration.`,
      });
      return;
    }

    res.status(502).json({
      code: 'UPSTREAM_ERROR',
      error: 'Unable to generate an AI counterargument right now. Please retry.',
    });
  } finally {
    clearTimeout(overallTimer);
    res.off('close', onClose);
  }
});

const FALLACY_SET = new Set<string>(ALLOWED_FALLACIES);
const SEVERITY_SET = new Set<string>(['low', 'medium', 'high']);

function clampInt(raw: unknown, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeStringList(raw: unknown, maxItems = 4, maxLen = 280): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const trimmed = item.trim().slice(0, maxLen);
      if (trimmed) out.push(trimmed);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

// Phase 4: Neutral AI Argument Evaluation Route (structured JSON + programmatic score math)
app.post('/api/debate/evaluate', async (req: Request, res: Response) => {
  const reqStartedAt = Date.now();

  if (!hasConfiguredApiKey()) {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid JSON request body.' });
    return;
  }

  const entryId = typeof body.entryId === 'string' ? body.entryId.trim().slice(0, 120) : '';
  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  const userArgument = typeof body.userArgument === 'string' ? body.userArgument.trim() : '';
  const rawPosition = typeof body.userPosition === 'string' ? body.userPosition : '';
  const currentRound = Number(body.currentRound);
  const totalRounds = Number(body.totalRounds);

  if (!entryId || topic.length < 6 || topic.length > 500 || !VALID_POSITIONS.has(rawPosition as ServerPosition)) {
    res.status(400).json({
      code: 'INVALID_REQUEST',
      error: 'Missing or invalid evaluation parameters.',
    });
    return;
  }

  if (
    !Number.isInteger(totalRounds) ||
    totalRounds < 1 ||
    totalRounds > 5 ||
    !Number.isInteger(currentRound) ||
    currentRound < 1 ||
    currentRound > totalRounds
  ) {
    res.status(400).json({
      code: 'INVALID_ROUND',
      error: 'Invalid round metadata for evaluation.',
    });
    return;
  }

  if (userArgument.length > 6000) {
    res.status(400).json({
      code: 'INVALID_ARGUMENT',
      error: 'Argument exceeds evaluation length limit (6,000 characters).',
    });
    return;
  }

  // Gate greetings, filler words, incomplete fragments, and mic noise
  const check = checkSubstantiveArgument(userArgument);
  if (!check.substantive) {
    res.json({
      skipped: true,
      entryId,
      reason: check.reason ?? 'Statement is not substantive enough to score.',
    });
    return;
  }

  const previousUserStatements: Array<{ round: number; stage: string; content: string }> = [];
  if (Array.isArray(body.previousUserStatements)) {
    for (const item of body.previousUserStatements.slice(-12)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const content = typeof rec.content === 'string' ? rec.content.trim().slice(0, 2500) : '';
      const round = Number.isInteger(rec.round) ? Number(rec.round) : 1;
      const stage = typeof rec.stage === 'string' ? rec.stage.trim().slice(0, 60) : `Round ${round}`;
      if (content) {
        previousUserStatements.push({ round, stage, content });
      }
    }
  }

  const latestOpponentStatement =
    typeof body.latestOpponentStatement === 'string' && body.latestOpponentStatement.trim().length > 0
      ? body.latestOpponentStatement.trim().slice(0, 2500)
      : undefined;

  const isOpening = !latestOpponentStatement;
  const stageLabel = getRoundStageLabelServer(currentRound, totalRounds);
  const userPosition = rawPosition as ServerPosition;

  const systemInstruction = buildEvaluationSystemInstruction();
  const inputPrompt = buildEvaluationUserPrompt({
    topic,
    userPosition,
    currentRound,
    totalRounds,
    stageLabel,
    isOpening,
    userArgument,
    previousUserStatements,
    latestOpponentStatement,
  });

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Evaluation timeout'));
  }, 24_000);

  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);

  try {
    const interaction = await ai.interactions.create(
      {
        model: TEXT_MODEL_ID,
        input: inputPrompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EVALUATION_RESPONSE_SCHEMA,
        },
        store: false,
      },
      { signal: controller.signal }
    );

    if (res.writableEnded) return;

    const rawJson = extractOutputText(
      interaction as {
        output_text?: string;
        steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      }
    );

    if (!rawJson) {
      throw new Error('Evaluation model returned an empty response.');
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new Error('Evaluation model returned malformed JSON.');
    }

    // Strictly validate and clamp every category score
    const logicalReasoning = clampInt(parsed.logicalReasoning, 0, 25);
    const evidenceSupport = clampInt(parsed.evidenceSupport, 0, 20);
    const relevance = clampInt(parsed.relevance, 0, 20);
    const clarityStructure = clampInt(parsed.clarityStructure, 0, 15);
    const rebuttalEffectiveness = isOpening ? null : clampInt(parsed.rebuttalEffectiveness, 0, 20);

    // Programmatically compute overallScore out of 100 (never trust LLM total)
    const overallScore = isOpening
      ? Math.round(((logicalReasoning + evidenceSupport + relevance + clarityStructure) / 80) * 100)
      : logicalReasoning + evidenceSupport + relevance + clarityStructure + (rebuttalEffectiveness ?? 0);

    // Validate detected fallacies strictly against allow-list
    const fallacies: Array<{
      name: string;
      quote: string;
      explanation: string;
      severity: 'low' | 'medium' | 'high';
      suggestion: string;
    }> = [];
    if (Array.isArray(parsed.fallacies)) {
      for (const item of parsed.fallacies.slice(0, 5)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        const quote = typeof rec.quote === 'string' ? rec.quote.trim().slice(0, 350) : '';
        const explanation = typeof rec.explanation === 'string' ? rec.explanation.trim().slice(0, 420) : '';
        const severityRaw = typeof rec.severity === 'string' ? rec.severity.toLowerCase() : 'medium';
        const severity = (SEVERITY_SET.has(severityRaw) ? severityRaw : 'medium') as 'low' | 'medium' | 'high';
        const suggestion = typeof rec.suggestion === 'string' ? rec.suggestion.trim().slice(0, 350) : '';
        if (FALLACY_SET.has(name) && quote && explanation && suggestion) {
          fallacies.push({ name, quote, explanation, severity, suggestion });
        }
      }
    }

    // Validate contradictions strictly
    const contradictions: Array<{
      previousQuote: string;
      currentQuote: string;
      explanation: string;
      severity: 'low' | 'medium' | 'high';
    }> = [];
    if (previousUserStatements.length > 0 && Array.isArray(parsed.contradictions)) {
      for (const item of parsed.contradictions.slice(0, 4)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const previousQuote = typeof rec.previousQuote === 'string' ? rec.previousQuote.trim().slice(0, 350) : '';
        const currentQuote = typeof rec.currentQuote === 'string' ? rec.currentQuote.trim().slice(0, 350) : '';
        const explanation = typeof rec.explanation === 'string' ? rec.explanation.trim().slice(0, 420) : '';
        const severityRaw = typeof rec.severity === 'string' ? rec.severity.toLowerCase() : 'medium';
        const severity = (SEVERITY_SET.has(severityRaw) ? severityRaw : 'medium') as 'low' | 'medium' | 'high';
        if (previousQuote && currentQuote && explanation) {
          contradictions.push({ previousQuote, currentQuote, explanation, severity });
        }
      }
    }

    const strongerExample =
      typeof parsed.strongerExample === 'string' ? parsed.strongerExample.trim().slice(0, 1200) : '';

    const evaluation = {
      entryId,
      round: currentRound,
      stage: stageLabel,
      isOpening,
      overallScore,
      categoryScores: {
        logicalReasoning,
        evidenceSupport,
        relevance,
        clarityStructure,
        rebuttalEffectiveness,
      },
      fallacies,
      contradictions,
      strengths: sanitizeStringList(parsed.strengths, 4, 300),
      weaknesses: sanitizeStringList(parsed.weaknesses, 4, 300),
      unsupportedClaims: sanitizeStringList(parsed.unsupportedClaims, 5, 300),
      improvementSuggestions: sanitizeStringList(parsed.improvementSuggestions, 4, 300),
      strongerExample,
      factCheckNote:
        'Scores assess argument structure, logic, and internal support. External factual claims have not been independently fact-checked.',
      evaluatedAt: new Date().toISOString(),
      model: TEXT_MODEL_ID,
    };

    console.info(
      `[evaluate] OK model=${TEXT_MODEL_ID} round=${currentRound}/${totalRounds} opening=${isOpening} score=${overallScore} fallacies=${fallacies.length} contradictions=${contradictions.length} ms=${Date.now() - reqStartedAt}`
    );

    res.json({ skipped: false, evaluation });
  } catch (error) {
    if (res.writableEnded) return;
    const status = extractStatusCode(error);
    const rawMessage = error instanceof Error ? error.message : 'Evaluation failed.';
    console.error(
      `[evaluate] ERR status=${status ?? 'none'} timedOut=${timedOut} ms=${Date.now() - reqStartedAt} msg=${rawMessage.slice(0, 180)}`
    );

    if (timedOut || isAbortOrTimeoutError(error)) {
      res.status(504).json({
        code: 'TIMEOUT',
        error: 'Evaluation timed out. Your debate can continue normally.',
      });
      return;
    }

    if (status === 429) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Free-tier quota reached for evaluation. Retry in a moment.',
      });
      return;
    }

    res.status(502).json({
      code: 'EVALUATION_ERROR',
      error: 'Could not evaluate this argument right now. Your debate is unaffected.',
    });
  } finally {
    clearTimeout(timer);
    res.off('close', onClose);
  }
});

// Phase 5: Independent Personalized AI Debate Coach Route (reuses existing evaluation digests)
app.post('/api/debate/coach', async (req: Request, res: Response) => {
  const reqStartedAt = Date.now();

  if (!hasConfiguredApiKey()) {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid JSON request body.' });
    return;
  }

  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  const rawPosition = typeof body.userPosition === 'string' ? body.userPosition : '';
  const isPerspectivePractice = Boolean(body.isPerspectivePractice);

  if (topic.length < 6 || topic.length > 500 || !VALID_POSITIONS.has(rawPosition as ServerPosition)) {
    res.status(400).json({
      code: 'INVALID_REQUEST',
      error: 'Missing or invalid debate topic or user position.',
    });
    return;
  }

  if (!Array.isArray(body.digests) || body.digests.length === 0) {
    res.status(400).json({
      code: 'NO_EVALUATIONS',
      error: 'At least one completed argument evaluation is required before generating coaching.',
    });
    return;
  }

  const digests: CoachEvaluationDigest[] = [];
  const realFallacyCounts = new Map<string, number>();
  const skillTotals: Record<string, { sum: number; max: number; count: number; label: string }> = {
    logicalReasoning: { sum: 0, max: 25, count: 0, label: 'Logical Reasoning' },
    evidenceSupport: { sum: 0, max: 20, count: 0, label: 'Evidence & Support' },
    relevance: { sum: 0, max: 20, count: 0, label: 'Relevance' },
    clarityStructure: { sum: 0, max: 15, count: 0, label: 'Clarity & Structure' },
    rebuttalEffectiveness: { sum: 0, max: 20, count: 0, label: 'Rebuttal Effectiveness' },
  };

  for (const item of body.digests.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const cat = (rec.categoryScores ?? {}) as Record<string, unknown>;
    const logicalReasoning = clampInt(cat.logicalReasoning, 0, 25);
    const evidenceSupport = clampInt(cat.evidenceSupport, 0, 20);
    const relevance = clampInt(cat.relevance, 0, 20);
    const clarityStructure = clampInt(cat.clarityStructure, 0, 15);
    const rebuttalEffectiveness =
      cat.rebuttalEffectiveness === null || cat.rebuttalEffectiveness === undefined
        ? null
        : clampInt(cat.rebuttalEffectiveness, 0, 20);

    skillTotals.logicalReasoning.sum += logicalReasoning;
    skillTotals.logicalReasoning.count += 1;
    skillTotals.evidenceSupport.sum += evidenceSupport;
    skillTotals.evidenceSupport.count += 1;
    skillTotals.relevance.sum += relevance;
    skillTotals.relevance.count += 1;
    skillTotals.clarityStructure.sum += clarityStructure;
    skillTotals.clarityStructure.count += 1;
    if (rebuttalEffectiveness !== null) {
      skillTotals.rebuttalEffectiveness.sum += rebuttalEffectiveness;
      skillTotals.rebuttalEffectiveness.count += 1;
    }

    const fallacies = sanitizeStringList(rec.fallacies, 5, 60).filter((name) =>
      FALLACY_SET.has(name)
    );
    for (const f of fallacies) {
      realFallacyCounts.set(f, (realFallacyCounts.get(f) ?? 0) + 1);
    }

    digests.push({
      round: clampInt(rec.round, 1, 10),
      stage: typeof rec.stage === 'string' ? rec.stage.trim().slice(0, 60) : 'Round',
      overallScore: clampInt(rec.overallScore, 0, 100),
      categoryScores: {
        logicalReasoning,
        evidenceSupport,
        relevance,
        clarityStructure,
        rebuttalEffectiveness,
      },
      fallacies,
      contradictionCount: clampInt(rec.contradictionCount, 0, 10),
      weaknesses: sanitizeStringList(rec.weaknesses, 4, 240),
      unsupportedClaims: sanitizeStringList(rec.unsupportedClaims, 4, 240),
      excerpt: typeof rec.excerpt === 'string' ? rec.excerpt.trim().slice(0, 320) : '',
    });
  }

  if (digests.length === 0) {
    res.status(400).json({
      code: 'NO_EVALUATIONS',
      error: 'No valid evaluation digests were supplied for coaching.',
    });
    return;
  }

  // Derive strongest and weakest skills programmatically from genuine category percentages
  const scoredSkillEntries = Object.values(skillTotals)
    .filter((entry) => entry.count > 0)
    .map((entry) => ({
      label: entry.label,
      pct: Math.round((entry.sum / (entry.count * entry.max)) * 100),
    }));

  const strongestSkill =
    scoredSkillEntries.length > 0
      ? scoredSkillEntries.reduce((a, b) => (b.pct > a.pct ? b : a)).label
      : 'Not yet measured';
  const weakestSkill =
    scoredSkillEntries.length > 0
      ? scoredSkillEntries.reduce((a, b) => (b.pct < a.pct ? b : a)).label
      : 'Not yet measured';

  const fallacyCounts = Array.from(realFallacyCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const userPosition = rawPosition as ServerPosition;
  const systemInstruction = buildCoachSystemInstruction();
  const inputPrompt = buildCoachUserPrompt({
    topic,
    userPosition,
    isPerspectivePractice,
    strongestSkill,
    weakestSkill,
    fallacyCounts,
    digests,
  });

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Coach request timeout'));
  }, 24_000);

  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);

  try {
    const interaction = await ai.interactions.create(
      {
        model: TEXT_MODEL_ID,
        input: inputPrompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COACH_RESPONSE_SCHEMA,
        },
        store: false,
      },
      { signal: controller.signal }
    );

    if (res.writableEnded) return;

    const rawJson = extractOutputText(
      interaction as {
        output_text?: string;
        steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      }
    );

    if (!rawJson) {
      throw new Error('Coach model returned an empty response.');
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new Error('Coach model returned malformed JSON.');
    }

    // Only keep recurring fallacy advice for fallacies that genuinely occurred in the input
    const recurringFallacies: Array<{ name: string; count: number; advice: string }> = [];
    if (fallacyCounts.length > 0 && Array.isArray(parsed.recurringFallacies)) {
      const adviceByName = new Map<string, string>();
      for (const item of parsed.recurringFallacies) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        const advice = typeof rec.advice === 'string' ? rec.advice.trim().slice(0, 320) : '';
        if (name && advice && realFallacyCounts.has(name)) {
          adviceByName.set(name, advice);
        }
      }
      for (const fc of fallacyCounts) {
        recurringFallacies.push({
          name: fc.name,
          count: fc.count,
          advice:
            adviceByName.get(fc.name) ??
            `Watch for ${fc.name} patterns and ground claims directly in specific reasons or evidence.`,
        });
      }
    }

    const practiceExercises: Array<{ title: string; focus: string; drill: string }> = [];
    if (Array.isArray(parsed.practiceExercises)) {
      for (const item of parsed.practiceExercises.slice(0, 3)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 120) : '';
        const focus = typeof rec.focus === 'string' ? rec.focus.trim().slice(0, 100) : weakestSkill;
        const drill = typeof rec.drill === 'string' ? rec.drill.trim().slice(0, 420) : '';
        if (title && drill) {
          practiceExercises.push({ title, focus, drill });
        }
      }
    }

    const strongerArgumentExamples: Array<{ context: string; example: string }> = [];
    if (Array.isArray(parsed.strongerArgumentExamples)) {
      for (const item of parsed.strongerArgumentExamples.slice(0, 2)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const context = typeof rec.context === 'string' ? rec.context.trim().slice(0, 180) : '';
        const example = typeof rec.example === 'string' ? rec.example.trim().slice(0, 900) : '';
        if (example) {
          strongerArgumentExamples.push({
            context: context || `Strengthened ${userPosition === 'for' ? 'Affirmative' : 'Negative'} argument`,
            example,
          });
        }
      }
    }

    const report = {
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 600)
          : `Coaching generated from ${digests.length} evaluated argument${digests.length === 1 ? '' : 's'}.`,
      recommendations: sanitizeStringList(parsed.recommendations, 4, 320),
      recurringFallacies,
      strongestSkill,
      weakestSkill,
      rebuttalAdvice: sanitizeStringList(parsed.rebuttalAdvice, 3, 300),
      practiceExercises,
      strongerArgumentExamples,
      improvementPlan: sanitizeStringList(parsed.improvementPlan, 4, 300),
      userPosition,
      sourceEvaluationCount: digests.length,
      generatedAt: new Date().toISOString(),
      model: TEXT_MODEL_ID,
    };

    console.info(
      `[coach] OK model=${TEXT_MODEL_ID} digests=${digests.length} stance=${userPosition} fallacies=${recurringFallacies.length} ms=${Date.now() - reqStartedAt}`
    );

    res.json({ report });
  } catch (error) {
    if (res.writableEnded) return;
    const status = extractStatusCode(error);
    const rawMessage = error instanceof Error ? error.message : 'Coaching request failed.';
    console.error(
      `[coach] ERR status=${status ?? 'none'} timedOut=${timedOut} ms=${Date.now() - reqStartedAt} msg=${rawMessage.slice(0, 180)}`
    );

    if (timedOut || isAbortOrTimeoutError(error)) {
      res.status(504).json({
        code: 'TIMEOUT',
        error: 'Coaching generation timed out. Please retry.',
      });
      return;
    }

    if (status === 429) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Free-tier quota reached for coaching. Wait a moment and retry.',
      });
      return;
    }

    res.status(502).json({
      code: 'COACH_ERROR',
      error: 'Unable to generate coaching recommendations right now. Please retry.',
    });
  } finally {
    clearTimeout(timer);
    res.off('close', onClose);
  }
});

// Helper for safe WebSocket JSON send
function sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

interface LiveSessionHandle {
  sendRealtimeInput: (input: Record<string, unknown>) => void;
  sendContextUpdate?: (update: Record<string, unknown>) => void;
  close: () => void;
}

function attachLiveWebSocketServer(server: http.Server): void {
  const wss = new WebSocketServer({
    server,
    path: '/api/voice/live',
    maxPayload: 256 * 1024,
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: LiveSessionHandle | null = null;
    let isConnecting = false;
    let isClosed = false;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;

    let sessionMeta: {
      topic: string;
      userPosition: ServerPosition;
      aiPosition: ServerPosition;
      difficulty: ServerDifficulty;
      personality: ServerPersonality;
      totalRounds: number;
      currentRound: number;
      contextNotes: string;
    } | null = null;

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore already-closed errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', () => {
      cleanup();
    });

    clientWs.on('error', () => {
      cleanup();
    });

    clientWs.on('message', async (rawData) => {
      if (isClosed) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        sendWsJson(clientWs, { type: 'error', code: 'INVALID_JSON', message: 'Invalid message payload.' });
        return;
      }

      const type = msg.type;

      // Start a fresh Gemini Live session
      if (type === 'start') {
        if (liveSession || isConnecting) return;

        if (!hasConfiguredApiKey()) {
          sendWsJson(clientWs, {
            type: 'error',
            code: 'MISSING_API_KEY',
            message: 'GEMINI_API_KEY is not configured on the server.',
            fallbackRecommended: true,
          });
          return;
        }

        const cfg = (msg.config ?? {}) as Record<string, unknown>;
        const topic = typeof cfg.topic === 'string' ? cfg.topic.trim() : '';
        const rawPos = typeof cfg.userPosition === 'string' ? cfg.userPosition : '';
        const rawDiff = typeof cfg.difficulty === 'string' ? cfg.difficulty : '';
        const rawPersona = typeof cfg.personality === 'string' ? cfg.personality : '';
        const totalRounds = Number(cfg.totalRounds);
        const contextNotes = typeof cfg.contextNotes === 'string' ? cfg.contextNotes.trim().slice(0, 1500) : '';

        if (
          topic.length < 6 ||
          topic.length > 500 ||
          !VALID_POSITIONS.has(rawPos as ServerPosition) ||
          !VALID_DIFFICULTIES.has(rawDiff as ServerDifficulty) ||
          !VALID_PERSONALITIES.has(rawPersona as ServerPersonality) ||
          !Number.isInteger(totalRounds) ||
          totalRounds < 1 ||
          totalRounds > 5
        ) {
          sendWsJson(clientWs, {
            type: 'error',
            code: 'INVALID_CONFIG',
            message: 'Invalid voice debate configuration. Please return to Configure Debate.',
            fallbackRecommended: false,
          });
          return;
        }

        const userPosition = rawPos as ServerPosition;
        const aiPosition: ServerPosition = userPosition === 'for' ? 'against' : 'for';
        const difficulty = rawDiff as ServerDifficulty;
        const personality = rawPersona as ServerPersonality;
        const voiceName = getVoiceNameForPersonality(personality);
        const stageLabel = getRoundStageLabelServer(1, totalRounds);

        sessionMeta = {
          topic,
          userPosition,
          aiPosition,
          difficulty,
          personality,
          totalRounds,
          currentRound: 1,
          contextNotes,
        };

        const systemInstruction = buildVoiceDebateSystemInstruction({
          topic,
          userPosition,
          aiPosition,
          difficulty,
          personality,
          currentRound: 1,
          totalRounds,
          stageLabel,
          contextNotes,
        });

        isConnecting = true;
        connectTimer = setTimeout(() => {
          if (isConnecting && !liveSession) {
            isConnecting = false;
            sendWsJson(clientWs, {
              type: 'error',
              code: 'CONNECT_TIMEOUT',
              message: 'Timed out connecting to Gemini Live API. You can retry or switch to Browser Voice mode.',
              fallbackRecommended: true,
            });
            cleanup();
          }
        }, LIVE_CONNECT_TIMEOUT_MS);

        try {
          const connectedAt = Date.now();
          const session = await liveAi.live.connect({
            model: LIVE_MODEL_ID,
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                console.info(
                  `[voice-live] OPEN model=${LIVE_MODEL_ID} personality=${personality} voice=${voiceName} ms=${Date.now() - connectedAt}`
                );
              },
              onmessage: (message: LiveServerMessage) => {
                if (isClosed) return;
                const content = message.serverContent;
                if (!content) return;

                if (content.interimInputTranscription?.text) {
                  sendWsJson(clientWs, {
                    type: 'user_transcript_interim',
                    text: content.interimInputTranscription.text,
                  });
                }

                if (content.inputTranscription?.text) {
                  sendWsJson(clientWs, {
                    type: 'user_transcript',
                    text: content.inputTranscription.text,
                  });
                }

                if (content.outputTranscription?.text) {
                  sendWsJson(clientWs, {
                    type: 'ai_transcript',
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendWsJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content.interrupted) {
                  sendWsJson(clientWs, { type: 'interrupted' });
                }

                if (content.turnComplete) {
                  sendWsJson(clientWs, { type: 'turn_complete' });
                }
              },
              onerror: (event) => {
                const detail = event && typeof event === 'object' && 'message' in event ? String(event.message) : 'Live API stream error.';
                console.error(`[voice-live] ERR msg=${detail.slice(0, 180)}`);
                sendWsJson(clientWs, {
                  type: 'error',
                  code: 'LIVE_ERROR',
                  message: 'The real-time voice stream encountered an error. You can reconnect or use Browser Voice mode.',
                  fallbackRecommended: true,
                });
              },
              onclose: (event) => {
                const code = event?.code ?? 1000;
                const reason = event?.reason ?? '';
                console.info(`[voice-live] CLOSE code=${code} reason=${reason}`);
                if (!isClosed) {
                  sendWsJson(clientWs, {
                    type: 'closed',
                    code,
                    reason: reason || (code === 1000 ? 'Session ended.' : 'Connection closed unexpectedly.'),
                  });
                }
                cleanup();
              },
            },
          });

          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
          isConnecting = false;

          if (isClosed) {
            try {
              session.close();
            } catch {
              // ignore
            }
            return;
          }

          liveSession = session as unknown as LiveSessionHandle;
          sendWsJson(clientWs, {
            type: 'ready',
            model: LIVE_MODEL_ID,
            voiceName,
            userPosition,
            aiPosition,
            round: 1,
            totalRounds,
          });
        } catch (error) {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
          isConnecting = false;
          const rawMessage = error instanceof Error ? error.message : 'Unable to connect to Gemini Live API.';
          console.error(`[voice-live] CONNECT_ERR msg=${rawMessage.slice(0, 200)}`);
          const lower = rawMessage.toLowerCase();
          const isQuota = lower.includes('quota') || lower.includes('429') || lower.includes('resource_exhausted');
          sendWsJson(clientWs, {
            type: 'error',
            code: isQuota ? 'RATE_LIMITED' : 'LIVE_UNAVAILABLE',
            message: isQuota
              ? 'Free-tier Gemini Live quota reached. Switch to Browser Voice mode (uses gemini-3.5-flash-lite + browser speech) or retry later.'
              : 'Could not connect to Gemini Live native audio. You can retry or switch to Browser Voice mode.',
            fallbackRecommended: true,
          });
          cleanup();
        }
        return;
      }

      if (!liveSession) return;

      // Forward raw 16kHz PCM audio chunk from browser mic
      if (type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // Ignore send race during teardown
        }
        return;
      }

      // User pressed End Turn to signal speech end immediately
      if (type === 'end_turn') {
        try {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
        return;
      }

      // Mid-session round progression & safe round-boundary adaptive difficulty update
      if (type === 'round_update' && sessionMeta && typeof msg.round === 'number') {
        const nextRound = Math.max(1, Math.min(sessionMeta.totalRounds, Math.floor(msg.round)));
        sessionMeta.currentRound = nextRound;

        let difficultyChanged = false;
        if (
          typeof msg.difficulty === 'string' &&
          VALID_DIFFICULTIES.has(msg.difficulty as ServerDifficulty) &&
          msg.difficulty !== sessionMeta.difficulty
        ) {
          sessionMeta.difficulty = msg.difficulty as ServerDifficulty;
          difficultyChanged = true;
        }

        const stageLabel = getRoundStageLabelServer(nextRound, sessionMeta.totalRounds);
        const updatedInstruction = buildVoiceDebateSystemInstruction({
          topic: sessionMeta.topic,
          userPosition: sessionMeta.userPosition,
          aiPosition: sessionMeta.aiPosition,
          difficulty: sessionMeta.difficulty,
          personality: sessionMeta.personality,
          currentRound: nextRound,
          totalRounds: sessionMeta.totalRounds,
          stageLabel,
          contextNotes: sessionMeta.contextNotes,
        });
        try {
          if (typeof liveSession.sendContextUpdate === 'function') {
            liveSession.sendContextUpdate({ systemInstruction: updatedInstruction });
          }
        } catch {
          // ignore if unsupported mid-session
        }
        if (difficultyChanged) {
          sendWsJson(clientWs, {
            type: 'difficulty_updated',
            round: nextRound,
            difficulty: sessionMeta.difficulty,
          });
        }
        return;
      }

      // Optional text prompt push (e.g., if user typed a quick fallback line in live session)
      if (type === 'text_turn' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          liveSession.sendRealtimeInput({ text: msg.text.trim().slice(0, 2000) });
        } catch {
          // ignore
        }
        return;
      }

      if (type === 'close') {
        cleanup();
      }
    });
  });
}

async function startServer() {
  const server = http.createServer(app);
  attachLiveWebSocketServer(server);

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `DebateArena AI server running on http://0.0.0.0:${PORT} (text=${TEXT_MODEL_ID}, live=${LIVE_MODEL_ID})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start DebateArena AI server:', err);
  process.exit(1);
});
