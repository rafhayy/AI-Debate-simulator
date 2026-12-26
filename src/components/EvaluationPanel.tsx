import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Info,
  Lightbulb,
  Loader2,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  ArgumentEntry,
  ArgumentEvaluation,
  FallacySeverity,
} from '../types/debate';

function scoreTone(score: number): {
  stroke: string;
  bar: string;
  text: string;
  label: string;
} {
  if (score >= 80) {
    return {
      stroke: 'stroke-emerald-500 dark:stroke-emerald-400',
      bar: 'bg-emerald-500 dark:bg-emerald-400',
      text: 'text-emerald-700 dark:text-emerald-300',
      label: 'Strong',
    };
  }
  if (score >= 60) {
    return {
      stroke: 'stroke-indigo-600 dark:stroke-indigo-400',
      bar: 'bg-indigo-600 dark:bg-indigo-400',
      text: 'text-indigo-700 dark:text-indigo-300',
      label: 'Solid',
    };
  }
  if (score >= 40) {
    return {
      stroke: 'stroke-amber-500 dark:stroke-amber-400',
      bar: 'bg-amber-500 dark:bg-amber-400',
      text: 'text-amber-700 dark:text-amber-300',
      label: 'Developing',
    };
  }
  return {
    stroke: 'stroke-rose-500 dark:stroke-rose-400',
    bar: 'bg-rose-500 dark:bg-rose-400',
    text: 'text-rose-700 dark:text-rose-300',
    label: 'Weak',
  };
}

function severityTextClass(severity: FallacySeverity): string {
  if (severity === 'high') return 'text-rose-700 dark:text-rose-300';
  if (severity === 'medium') return 'text-amber-700 dark:text-amber-300';
  return 'text-slate-600 dark:text-slate-300';
}

function severityBorderClass(severity: FallacySeverity): string {
  if (severity === 'high') {
    return 'border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/20';
  }
  if (severity === 'medium') {
    return 'border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20';
  }
  return 'border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-white/[0.03]';
}

interface ScoreRingProps {
  score: number;
  size?: number;
  strokeWidth?: number;
  caption?: string;
}

export function ScoreRing({
  score,
  size = 112,
  strokeWidth = 8,
  caption = 'overall',
}: ScoreRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;

  const [offset, setOffset] = useState(circumference);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setOffset(targetOffset);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setOffset(targetOffset);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [targetOffset]);

  const tone = scoreTone(clamped);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Overall score ${clamped} out of 100`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-200 dark:stroke-white/[0.08]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${tone.stroke} transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white leading-none">
          {clamped}
        </span>
        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
          / 100 · {caption}
        </span>
      </div>
    </div>
  );
}

interface InlineEvaluationBadgeProps {
  entry: ArgumentEntry;
  onInspect?: () => void;
  onRetry?: () => void;
}

export function InlineEvaluationBadge({
  entry,
  onInspect,
  onRetry,
}: InlineEvaluationBadgeProps) {
  if (entry.role !== 'user') return null;

  if (entry.evaluationStatus === 'pending') {
    return (
      <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500 shrink-0" />
        <span>Evaluating argument...</span>
      </div>
    );
  }

  if (entry.evaluationStatus === 'skipped') {
    return (
      <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Not scored · too brief or non-substantive for rubric evaluation</span>
      </div>
    );
  }

  if (entry.evaluationStatus === 'error') {
    return (
      <div className="mt-3 pt-2.5 border-t border-rose-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-rose-600 dark:text-rose-400">
          Evaluation unavailable{entry.evaluationError ? ` · ${entry.evaluationError}` : ''}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        )}
      </div>
    );
  }

  if (!entry.evaluation) return null;

  const ev = entry.evaluation;
  const tone = scoreTone(ev.overallScore);
  const issueParts: string[] = [];
  if (ev.fallacies.length > 0) {
    issueParts.push(
      `${ev.fallacies.length} ${ev.fallacies.length === 1 ? 'fallacy' : 'fallacies'}`
    );
  }
  if (ev.contradictions.length > 0) {
    issueParts.push(
      `${ev.contradictions.length} ${ev.contradictions.length === 1 ? 'contradiction' : 'contradictions'}`
    );
  }

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className={`font-mono font-semibold tabular-nums ${tone.text}`}>
          Score: {ev.overallScore}/100
        </span>
        <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
          ·
        </span>
        <span className="text-slate-600 dark:text-slate-300">{tone.label}</span>
        {ev.isOpening && (
          <>
            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400">Normalized (opening)</span>
          </>
        )}
        {issueParts.length > 0 && (
          <>
            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-amber-700 dark:text-amber-300">
              {issueParts.join(' · ')}
            </span>
          </>
        )}
      </div>
      {onInspect && (
        <button
          type="button"
          onClick={onInspect}
          className="font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer whitespace-nowrap"
        >
          View Feedback →
        </button>
      )}
    </div>
  );
}

interface EvaluationDetailContentProps {
  evaluation: ArgumentEvaluation;
  compact?: boolean;
}

export function EvaluationDetailContent({
  evaluation,
  compact = false,
}: EvaluationDetailContentProps) {
  const { categoryScores, fallacies, contradictions } = evaluation;
  const categories = [
    { label: 'Logical reasoning', value: categoryScores.logicalReasoning, max: 25 },
    { label: 'Evidence & supporting facts', value: categoryScores.evidenceSupport, max: 20 },
    { label: 'Relevance to topic', value: categoryScores.relevance, max: 20 },
    { label: 'Clarity & structure', value: categoryScores.clarityStructure, max: 15 },
    {
      label: 'Rebuttal effectiveness',
      value: categoryScores.rebuttalEffectiveness,
      max: 20,
    },
  ];

  const tone = scoreTone(evaluation.overallScore);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* Score Overview + Category Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-4 flex items-center md:flex-col md:text-center gap-4">
          <ScoreRing
            score={evaluation.overallScore}
            size={compact ? 92 : 116}
            strokeWidth={compact ? 7 : 8}
            caption={tone.label}
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Round {evaluation.round} · {evaluation.stage}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {evaluation.isOpening
                ? 'Opening argument: 4 applicable criteria scored out of 80 and normalized to 100.'
                : 'Scored out of 100 across all 5 rubric categories by an independent judge.'}
            </p>
          </div>
        </div>

        <div className="md:col-span-8 space-y-3">
          {categories.map((cat) => {
            const isNa = cat.value === null;
            const pct = isNa ? 0 : Math.max(0, Math.min(100, Math.round((cat.value! / cat.max) * 100)));
            return (
              <div key={cat.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {cat.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {isNa ? 'N/A — normalized' : `${cat.value} / ${cat.max}`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                  {!isNa && (
                    <div
                      className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${
                        pct >= 80
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : pct >= 60
                            ? 'bg-indigo-600 dark:bg-indigo-400'
                            : pct >= 40
                              ? 'bg-amber-500 dark:bg-amber-400'
                              : 'bg-rose-500 dark:bg-rose-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Logical Fallacies */}
      <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] space-y-3">
        <div className="flex items-center gap-2">
          {fallacies.length > 0 ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Logical Fallacies
          </h4>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            ({fallacies.length})
          </span>
        </div>

        {fallacies.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-400 rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/15 px-4 py-3">
            No logical fallacies detected in this argument.
          </p>
        ) : (
          <div className="space-y-3">
            {fallacies.map((fallacy, idx) => (
              <div
                key={`${fallacy.name}_${idx}`}
                className={`rounded-xl border p-4 space-y-2 ${severityBorderClass(fallacy.severity)}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {fallacy.name}
                  </span>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wide ${severityTextClass(fallacy.severity)}`}
                  >
                    {fallacy.severity} severity
                  </span>
                </div>
                <blockquote className="text-xs italic text-slate-700 dark:text-slate-300 bg-white/60 dark:bg-black/20 rounded-lg px-3 py-2">
                  “{fallacy.quote}”
                </blockquote>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {fallacy.explanation}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <strong className="font-semibold text-slate-800 dark:text-slate-200">
                    Suggested correction:
                  </strong>{' '}
                  {fallacy.suggestion}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contradictions */}
      <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] space-y-3">
        <div className="flex items-center gap-2">
          {contradictions.length > 0 ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Internal Consistency
          </h4>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            ({contradictions.length} {contradictions.length === 1 ? 'conflict' : 'conflicts'})
          </span>
        </div>

        {contradictions.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-400 rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/15 px-4 py-3">
            No contradictions detected against your previous statements in this debate.
          </p>
        ) : (
          <div className="space-y-3">
            {contradictions.map((item, idx) => (
              <div
                key={`contradiction_${idx}`}
                className={`rounded-xl border p-4 space-y-2.5 ${severityBorderClass(item.severity)}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Contradiction Warning
                  </span>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wide ${severityTextClass(item.severity)}`}
                  >
                    {item.severity} severity
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-white/60 dark:bg-black/20 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      Earlier Statement
                    </p>
                    <p className="italic text-slate-700 dark:text-slate-300">
                      “{item.previousQuote}”
                    </p>
                  </div>
                  <div className="rounded-lg bg-white/60 dark:bg-black/20 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      Current Statement
                    </p>
                    <p className="italic text-slate-700 dark:text-slate-300">
                      “{item.currentQuote}”
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {item.explanation}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Strengths & Weaknesses */}
      <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-950/10 p-4 space-y-2">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
            Strengths
          </h4>
          {evaluation.strengths.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
              {evaluation.strengths.map((item, idx) => (
                <li key={`str_${idx}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No specific strengths highlighted.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-rose-50/40 dark:bg-rose-950/10 p-4 space-y-2">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-rose-800 dark:text-rose-300">
            Weaknesses
          </h4>
          {evaluation.weaknesses.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
              {evaluation.weaknesses.map((item, idx) => (
                <li key={`weak_${idx}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No major weaknesses identified.
            </p>
          )}
        </div>
      </div>

      {/* Unsupported Claims & Suggestions */}
      {(evaluation.unsupportedClaims.length > 0 ||
        evaluation.improvementSuggestions.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {evaluation.unsupportedClaims.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] p-4 space-y-2">
              <div className="flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                  Unsupported Claims
                </h4>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {evaluation.unsupportedClaims.map((claim, idx) => (
                  <li key={`claim_${idx}`}>{claim}</li>
                ))}
              </ul>
            </div>
          )}

          {evaluation.improvementSuggestions.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] p-4 space-y-2">
              <div className="flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                  Improvement Suggestions
                </h4>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {evaluation.improvementSuggestions.map((tip, idx) => (
                  <li key={`tip_${idx}`}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Example of Stronger Argument */}
      {evaluation.strongerExample.trim().length > 0 && (
        <div className="rounded-xl border border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/40 dark:bg-indigo-950/15 p-4 space-y-1.5">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
            Example of a Stronger Argument
          </h4>
          <p className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {evaluation.strongerExample}
          </p>
        </div>
      )}

      {/* Fact-Check Honesty Notice */}
      <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 dark:text-slate-500" />
        <span>
          {evaluation.factCheckNote} · Evaluated by <span className="font-mono">{evaluation.model}</span>
        </span>
      </div>
    </div>
  );
}

interface EvaluationPanelProps {
  entries: ArgumentEntry[];
  selectedEntryId?: string | null;
  onSelectEntry?: (entryId: string) => void;
  onRetryEntry?: (entryId: string) => void;
  defaultExpanded?: boolean;
  title?: string;
}

export function EvaluationPanel({
  entries,
  selectedEntryId,
  onSelectEntry,
  onRetryEntry,
  defaultExpanded = true,
  title = 'Argument Evaluation',
}: EvaluationPanelProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [showDetailedFeedback, setShowDetailedFeedback] = useState(true);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);

  const userEntries = useMemo(
    () => entries.filter((entry) => entry.role === 'user'),
    [entries]
  );

  const evaluatedEntries = useMemo(
    () => userEntries.filter((entry) => Boolean(entry.evaluation)),
    [userEntries]
  );

  const pendingCount = useMemo(
    () => userEntries.filter((entry) => entry.evaluationStatus === 'pending').length,
    [userEntries]
  );

  const avgScore = useMemo(() => {
    if (evaluatedEntries.length === 0) return null;
    const sum = evaluatedEntries.reduce((acc, e) => acc + e.evaluation!.overallScore, 0);
    return Math.round(sum / evaluatedEntries.length);
  }, [evaluatedEntries]);

  const totalFallacies = useMemo(
    () => evaluatedEntries.reduce((acc, e) => acc + e.evaluation!.fallacies.length, 0),
    [evaluatedEntries]
  );

  const totalContradictions = useMemo(
    () => evaluatedEntries.reduce((acc, e) => acc + e.evaluation!.contradictions.length, 0),
    [evaluatedEntries]
  );

  // Sync external focus request (e.g. clicking "View Feedback →" on an argument card)
  useEffect(() => {
    if (selectedEntryId) {
      setInternalSelectedId(selectedEntryId);
      setIsExpanded(true);
      setShowDetailedFeedback(true);
    }
  }, [selectedEntryId]);

  const activeEntry = useMemo(() => {
    const desiredId = selectedEntryId ?? internalSelectedId;
    if (desiredId) {
      const found = userEntries.find((e) => e.id === desiredId);
      if (found) return found;
    }
    if (evaluatedEntries.length > 0) {
      return evaluatedEntries[evaluatedEntries.length - 1];
    }
    return userEntries[userEntries.length - 1] ?? null;
  }, [evaluatedEntries, internalSelectedId, selectedEntryId, userEntries]);

  const handleSelect = (id: string) => {
    setInternalSelectedId(id);
    onSelectEntry?.(id);
  };

  // SVG Chart coordinate calculations for round-wise performance
  const chartData = useMemo(() => {
    const width = 520;
    const height = 140;
    const padX = 28;
    const padY = 18;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const points = evaluatedEntries.map((entry, idx) => {
      const x =
        evaluatedEntries.length === 1
          ? width / 2
          : padX + (idx / (evaluatedEntries.length - 1)) * innerW;
      const score = entry.evaluation!.overallScore;
      const y = padY + ((100 - score) / 100) * innerH;
      return { x, y, score, round: entry.round, id: entry.id, label: `R${entry.round}` };
    });

    const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
    return { width, height, padX, padY, innerH, points, polyline };
  }, [evaluatedEntries]);

  return (
    <section
      id="evaluation-panel"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] overflow-hidden"
    >
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              {title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {avgScore !== null
                  ? `Average ${avgScore}/100`
                  : 'No scored arguments yet'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {evaluatedEntries.length} evaluated
              </span>
              {pendingCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {pendingCount} pending
                  </span>
                </>
              )}
              {evaluatedEntries.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {totalFallacies} {totalFallacies === 1 ? 'fallacy' : 'fallacies'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {totalContradictions} {totalContradictions === 1 ? 'contradiction' : 'contradictions'}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {avgScore !== null && (
            <span
              className={`font-mono text-sm font-bold tabular-nums ${scoreTone(avgScore).text}`}
            >
              {avgScore}/100
            </span>
          )}
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-6">
          {userEntries.length === 0 ? (
            <div className="py-10 text-center">
              <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                Independent judge ready
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                Every substantive argument you submit is analyzed asynchronously by a neutral AI judge across logic, evidence, relevance, clarity, and rebuttal quality—plus fallacy and contradiction checks.
              </p>
            </div>
          ) : (
            <>
              {/* Round-wise Performance Chart */}
              {evaluatedEntries.length > 0 && (
                <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0B13] p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Round-wise Score Trend
                    </h4>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      0–100 rubric scale
                    </span>
                  </div>
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                      className="w-full h-[140px] min-w-[260px]"
                      role="img"
                      aria-label="Round-wise evaluation scores"
                    >
                      {[0, 50, 100].map((val) => {
                        const y = chartData.padY + ((100 - val) / 100) * chartData.innerH;
                        return (
                          <g key={val}>
                            <line
                              x1={chartData.padX}
                              y1={y}
                              x2={chartData.width - chartData.padX}
                              y2={y}
                              className="stroke-slate-200 dark:stroke-white/[0.07]"
                              strokeWidth="1"
                              strokeDasharray={val === 50 ? '4 4' : undefined}
                            />
                            <text
                              x={6}
                              y={y + 3}
                              className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      {chartData.points.length > 1 && (
                        <polyline
                          points={chartData.polyline}
                          fill="none"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="stroke-indigo-600 dark:stroke-indigo-400"
                        />
                      )}

                      {chartData.points.map((pt) => {
                        const isSelected = activeEntry?.id === pt.id;
                        return (
                          <g
                            key={pt.id}
                            onClick={() => handleSelect(pt.id)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isSelected ? 6 : 4.5}
                              className={
                                isSelected
                                  ? 'fill-indigo-600 dark:fill-indigo-300 stroke-white dark:stroke-[#0B0B13]'
                                  : 'fill-white dark:fill-[#0F0F19] stroke-indigo-600 dark:stroke-indigo-400'
                              }
                              strokeWidth="2"
                            />
                            <text
                              x={pt.x}
                              y={pt.y - 10}
                              textAnchor="middle"
                              className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono font-semibold"
                            >
                              {pt.score}
                            </text>
                            <text
                              x={pt.x}
                              y={chartData.height - 2}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                            >
                              {pt.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}

              {/* Entry Selector Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {userEntries.map((entry, idx) => {
                  const isActive = activeEntry?.id === entry.id;
                  const label = entry.evaluation
                    ? `R${entry.round} · ${entry.evaluation.overallScore}`
                    : entry.evaluationStatus === 'pending'
                      ? `R${entry.round} · ...`
                      : entry.evaluationStatus === 'error'
                        ? `R${entry.round} · Error`
                        : entry.evaluationStatus === 'skipped'
                          ? `R${entry.round} · Skipped`
                          : `R${entry.round} · Turn ${idx + 1}`;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => handleSelect(entry.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/[0.09]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Active Entry Evaluation State */}
              {activeEntry && activeEntry.evaluationStatus === 'pending' && (
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-50/40 dark:bg-indigo-950/15 p-5 flex items-center gap-3">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-300 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Scoring Round {activeEntry.round} argument...
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Running independent rubric evaluation, fallacy check, and contradiction review without blocking your debate.
                    </p>
                  </div>
                </div>
              )}

              {activeEntry && activeEntry.evaluationStatus === 'skipped' && (
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] p-5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  This utterance was skipped because it was too brief, a greeting, or filler speech without a substantive claim to score.
                </div>
              )}

              {activeEntry && activeEntry.evaluationStatus === 'error' && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/20 p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                      Evaluation failed for Round {activeEntry.round}
                    </p>
                    <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
                      {activeEntry.evaluationError || 'Could not evaluate this argument right now.'}
                    </p>
                  </div>
                  {onRetryEntry && (
                    <button
                      type="button"
                      onClick={() => onRetryEntry(activeEntry.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Evaluation
                    </button>
                  )}
                </div>
              )}

              {activeEntry && activeEntry.evaluation && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Evaluating: <span className="italic text-slate-700 dark:text-slate-300">“{activeEntry.content.slice(0, 110)}{activeEntry.content.length > 110 ? '…' : ''}”</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowDetailedFeedback((prev) => !prev)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {showDetailedFeedback ? 'Hide details' : 'Expand details'}
                    </button>
                  </div>

                  {showDetailedFeedback ? (
                    <EvaluationDetailContent evaluation={activeEntry.evaluation} />
                  ) : (
                    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-white/[0.02] p-4">
                      <ScoreRing
                        score={activeEntry.evaluation.overallScore}
                        size={72}
                        strokeWidth={6}
                        caption={scoreTone(activeEntry.evaluation.overallScore).label}
                      />
                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Round {activeEntry.round} · {activeEntry.stage}
                        </p>
                        <p>
                          {activeEntry.evaluation.fallacies.length} {activeEntry.evaluation.fallacies.length === 1 ? 'fallacy' : 'fallacies'} · {activeEntry.evaluation.contradictions.length} {activeEntry.evaluation.contradictions.length === 1 ? 'contradiction' : 'contradictions'} · {activeEntry.evaluation.strengths.length} strengths · {activeEntry.evaluation.weaknesses.length} weaknesses
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
