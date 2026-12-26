import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Compass,
  FileDown,
  Gauge,
  GraduationCap,
  Lightbulb,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatDifficultyLabel,
  formatPositionLabel,
  getOppositePosition,
} from '../constants/debate';
import { CoachApiError, requestCoachingReport } from '../services/coachApi';
import {
  ArgumentEntry,
  CoachingReport,
  DebateDifficulty,
  DifficultyAdjustmentRecord,
  ResolvedPosition,
} from '../types/debate';
import {
  computeDebateFinalSummary,
  SkillAverageSummary,
} from '../utils/adaptiveDifficulty';
import { ScoreRing } from './EvaluationPanel';

function barTone(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500 dark:bg-emerald-400';
  if (pct >= 60) return 'bg-indigo-600 dark:bg-indigo-400';
  if (pct >= 40) return 'bg-amber-500 dark:bg-amber-400';
  return 'bg-rose-500 dark:bg-rose-400';
}

interface SkillProgressBarsProps {
  skills: SkillAverageSummary[];
}

export function SkillProgressBars({ skills }: SkillProgressBarsProps) {
  return (
    <div className="space-y-3">
      {skills.map((skill) => (
        <div key={skill.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {skill.label}
            </span>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {skill.average !== null
                ? `${skill.average} / ${skill.max} (${skill.pct}%)`
                : 'Unavailable'}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
            {skill.average !== null && (
              <div
                className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${barTone(skill.pct)}`}
                style={{ width: `${skill.pct}%` }}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

interface AdaptiveDifficultyIndicatorProps {
  enabled: boolean;
  initialDifficulty: DebateDifficulty;
  currentDifficulty: DebateDifficulty;
  history: DifficultyAdjustmentRecord[];
  evaluatedCount: number;
  compact?: boolean;
}

export function AdaptiveDifficultyIndicator({
  enabled,
  initialDifficulty,
  currentDifficulty,
  history,
  evaluatedCount,
  compact = false,
}: AdaptiveDifficultyIndicatorProps) {
  const latest = history.length > 0 ? history[history.length - 1] : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0B13] p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
          <span className="font-display text-xs font-semibold text-slate-900 dark:text-white">
            Difficulty: {formatDifficultyLabel(currentDifficulty)}
          </span>
        </div>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {enabled ? 'Adaptive On' : 'Manual Locked'}
        </span>
      </div>

      {!enabled ? (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Adaptive difficulty is disabled. The AI opponent remains at {formatDifficultyLabel(initialDifficulty)} for all rounds.
        </p>
      ) : latest ? (
        <p className="text-[11px] leading-relaxed text-indigo-700 dark:text-indigo-300">
          Round {latest.round}: {latest.reason}
        </p>
      ) : evaluatedCount < 2 ? (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Adaptive tracking active ({evaluatedCount}/2 evaluated arguments needed before first round-boundary adjustment).
        </p>
      ) : (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Adaptive tracking active. Your latest two scores align with {formatDifficultyLabel(currentDifficulty)}.
        </p>
      )}

      {!compact && enabled && history.length > 0 && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Adjustment Log
          </p>
          {history.map((item, idx) => (
            <div
              key={`${item.round}_${idx}`}
              className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                R{item.round}: {formatDifficultyLabel(item.from)} →{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {formatDifficultyLabel(item.to)}
                </strong>
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                avg {item.recentAverage}/100
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface PersonalizedCoachPanelProps {
  topic: string;
  userPosition: ResolvedPosition;
  entries: ArgumentEntry[];
  coachingReport?: CoachingReport;
  isPerspectivePractice?: boolean;
  onReportGenerated: (report: CoachingReport) => void;
}

export function PersonalizedCoachPanel({
  topic,
  userPosition,
  entries,
  coachingReport,
  isPerspectivePractice = false,
  onReportGenerated,
}: PersonalizedCoachPanelProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const summary = useMemo(() => computeDebateFinalSummary(entries), [entries]);
  const hasNewEvaluations =
    coachingReport && summary.evaluatedCount > coachingReport.sourceEvaluationCount;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleGenerate = async () => {
    if (inFlightRef.current || summary.evaluatedCount === 0) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const report = await requestCoachingReport(
        {
          topic,
          userPosition,
          isPerspectivePractice,
          entries,
        },
        controller.signal
      );
      onReportGenerated(report);
    } catch (err) {
      if (err instanceof CoachApiError && err.code === 'ABORTED') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate personalized coaching right now.'
      );
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-violet-600/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300 shrink-0 mt-0.5">
            <GraduationCap className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Personalized AI Debate Coach
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Independent from your opponent · analyzes your evaluated arguments defending{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">
                {formatPositionLabel(userPosition)}
              </strong>
              .
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isLoading || summary.evaluatedCount === 0}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Analyzing...
            </>
          ) : coachingReport ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              {hasNewEvaluations ? 'Update Coaching' : 'Refresh Coaching'}
            </>
          ) : (
            <>
              <GraduationCap className="w-3.5 h-3.5" />
              Generate Coaching Plan
            </>
          )}
        </button>
      </div>

      {/* Deterministic Snapshot from Existing Evaluation Data (Zero API Cost) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Strongest Skill
          </p>
          <p className="font-display font-semibold text-emerald-700 dark:text-emerald-300">
            {summary.strongestSkill
              ? `${summary.strongestSkill.label} (${summary.strongestSkill.pct}%)`
              : 'Not yet measured'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Focus Area to Improve
          </p>
          <p className="font-display font-semibold text-amber-700 dark:text-amber-300">
            {summary.weakestSkill
              ? `${summary.weakestSkill.label} (${summary.weakestSkill.pct}%)`
              : 'Not yet measured'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Recurring Fallacies
          </p>
          <p className="font-medium text-slate-800 dark:text-slate-200">
            {summary.evaluatedCount === 0
              ? 'Not yet measured'
              : summary.recurringFallacies.length === 0
                ? 'None detected'
                : summary.recurringFallacies
                    .map((f) => `${f.name} (${f.count}×)`)
                    .join(' · ')}
          </p>
        </div>
      </div>

      {summary.evaluatedCount === 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Coaching requires at least one completed argument evaluation. Submit a substantive argument in Text or Voice mode to unlock personalized recommendations.
        </p>
      )}

      {error && (
        <div
          className="rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            className="font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {coachingReport && (
        <div className="space-y-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.06]">
          <div className="space-y-1.5">
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {coachingReport.summary}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Based on {coachingReport.sourceEvaluationCount} evaluated{' '}
              {coachingReport.sourceEvaluationCount === 1 ? 'argument' : 'arguments'} · Model:{' '}
              <span className="font-mono">{coachingReport.model}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Recommendations */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0B0B13] p-4 space-y-2">
              <div className="flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
                <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                  Personalized Recommendations
                </h5>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {coachingReport.recommendations.map((rec, idx) => (
                  <li key={`rec_${idx}`}>{rec}</li>
                ))}
              </ul>
            </div>

            {/* Rebuttal Advice */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0B0B13] p-4 space-y-2">
              <div className="flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                  Stronger Rebuttals
                </h5>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-4">
                {coachingReport.rebuttalAdvice.map((tip, idx) => (
                  <li key={`reb_${idx}`}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Recurring Fallacies Advice */}
          {coachingReport.recurringFallacies.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                  Addressing Recurring Fallacies
                </h5>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {coachingReport.recurringFallacies.map((item, idx) => (
                  <div
                    key={`cf_${item.name}_${idx}`}
                    className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/15 p-3.5 text-xs space-y-1"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {item.name} ·{' '}
                      <span className="font-mono font-normal text-amber-700 dark:text-amber-300">
                        {item.count}× detected
                      </span>
                    </p>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      {item.advice}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stronger Argument Examples (Locked to User's Position) */}
          {coachingReport.strongerArgumentExamples.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
                  <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    Stronger Argument Examples
                  </h5>
                </div>
                <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                  Defending your stance: {formatPositionLabel(coachingReport.userPosition)}
                </span>
              </div>
              <div className="space-y-3">
                {coachingReport.strongerArgumentExamples.map((item, idx) => (
                  <div
                    key={`ex_${idx}`}
                    className="rounded-xl border border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/40 dark:bg-indigo-950/15 p-4 space-y-1.5 text-xs"
                  >
                    <p className="font-semibold text-indigo-800 dark:text-indigo-200">
                      {item.context}
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {item.example}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Practice Exercises */}
          {coachingReport.practiceExercises.length > 0 && (
            <div className="space-y-2.5">
              <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                Recommended Practice Exercises
              </h5>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {coachingReport.practiceExercises.map((ex, idx) => (
                  <div
                    key={`drill_${idx}`}
                    className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4 space-y-1.5 text-xs"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {ex.title}
                    </p>
                    <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                      Focus: {ex.focus}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ex.drill}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Improvement Plan */}
          {coachingReport.improvementPlan.length > 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-950/10 p-4 space-y-2">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <h5 className="font-display text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  Personalized Improvement Plan
                </h5>
              </div>
              <ol className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-decimal pl-4">
                {coachingReport.improvementPlan.map((step, idx) => (
                  <li key={`plan_${idx}`}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FinalDebateSummaryProps {
  topic: string;
  userPosition: ResolvedPosition;
  entries: ArgumentEntry[];
  adaptiveDifficulty?: boolean;
  initialDifficulty: DebateDifficulty;
  currentDifficulty: DebateDifficulty;
  difficultyHistory?: DifficultyAdjustmentRecord[];
  coachingReport?: CoachingReport;
  isPerspectivePractice?: boolean;
  perspectiveSourcePosition?: ResolvedPosition;
  onReportGenerated: (report: CoachingReport) => void;
  onSwitchPerspective?: () => void;
  onExportPdf?: () => Promise<unknown> | void;
}

export function FinalDebateSummary({
  topic,
  userPosition,
  entries,
  adaptiveDifficulty = false,
  initialDifficulty,
  currentDifficulty,
  difficultyHistory = [],
  coachingReport,
  isPerspectivePractice = false,
  perspectiveSourcePosition,
  onReportGenerated,
  onSwitchPerspective,
  onExportPdf,
}: FinalDebateSummaryProps) {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const summary = useMemo(() => computeDebateFinalSummary(entries), [entries]);
  const oppositePosition = getOppositePosition(userPosition);
  const unavailableCount = summary.skippedCount + summary.errorCount;

  const handleExportPdf = async () => {
    if (!onExportPdf || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await onExportPdf();
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <section className="space-y-5 animate-fade-up">
      <div className="rounded-2xl border border-indigo-500/25 dark:border-indigo-400/20 bg-white dark:bg-[#0F0F19] p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-indigo-600 dark:text-indigo-300 font-medium">
              <Award className="w-3.5 h-3.5 shrink-0" />
              <span>Final Debate Summary</span>
              {isPerspectivePractice && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Opposite Perspective Practice
                    {perspectiveSourcePosition
                      ? ` (switched from ${formatPositionLabel(perspectiveSourcePosition)})`
                      : ''}
                  </span>
                </>
              )}
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
              {topic}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary.evaluatedCount} of {summary.totalUserTurns} user turns scored
              {unavailableCount > 0
                ? ` · ${unavailableCount} unavailable (${summary.skippedCount} skipped, ${summary.errorCount} failed)`
                : ''}
              {summary.pendingCount > 0 ? ` · ${summary.pendingCount} pending` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
            {onExportPdf && (
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                disabled={isExportingPdf}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#0B0B13] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
                )}
                {isExportingPdf ? 'Exporting...' : 'Download PDF'}
              </button>
            )}
            {onSwitchPerspective && (
              <button
                type="button"
                onClick={onSwitchPerspective}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-indigo-500/35 bg-indigo-600/10 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Switch Perspective (Argue {formatPositionLabel(oppositePosition)})
              </button>
            )}
          </div>
        </div>

        {/* Core Summary Metrics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-3 flex items-center lg:flex-col lg:text-center gap-4">
            {summary.averageScore !== null ? (
              <ScoreRing
                score={summary.averageScore}
                size={112}
                strokeWidth={8}
                caption="avg score"
              />
            ) : (
              <div className="w-28 h-28 rounded-full border-2 border-dashed border-slate-300 dark:border-white/[0.12] flex flex-col items-center justify-center text-center shrink-0">
                <span className="font-mono text-lg font-semibold text-slate-400 dark:text-slate-500">
                  —
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  unscored
                </span>
              </div>
            )}
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {summary.averageScore !== null ? (
                <span>Calculated strictly from genuinely evaluated arguments.</span>
              ) : (
                <span>No completed evaluations are available yet (distinct from a score of 0).</span>
              )}
            </div>
          </div>

          <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Best Round
              </p>
              <p className="font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                {summary.bestRound ? `${summary.bestRound.score}/100` : '—'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.bestRound
                  ? `R${summary.bestRound.round} · ${summary.bestRound.stage}`
                  : 'Unavailable'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Weakest Round
              </p>
              <p className="font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                {summary.weakestRound ? `${summary.weakestRound.score}/100` : '—'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.weakestRound
                  ? `R${summary.weakestRound.round} · ${summary.weakestRound.stage}`
                  : 'Unavailable'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Round Progression
              </p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums inline-flex items-center gap-1 ${
                  summary.performanceDelta === null
                    ? 'text-slate-500 dark:text-slate-400'
                    : summary.performanceDelta > 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : summary.performanceDelta < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {summary.performanceDelta === null ? (
                  '—'
                ) : (
                  <>
                    {summary.performanceDelta > 0 ? (
                      <TrendingUp className="w-4 h-4" />
                    ) : summary.performanceDelta < 0 ? (
                      <TrendingDown className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                    {summary.performanceDelta > 0 ? '+' : ''}
                    {summary.performanceDelta} pts
                  </>
                )}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.performanceDelta === null
                  ? 'Needs 2+ scored rounds'
                  : 'First to latest scored round'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Total Fallacies
              </p>
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                {summary.evaluatedCount > 0 ? summary.totalFallacies : '—'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.evaluatedCount === 0
                  ? 'Unavailable'
                  : summary.totalFallacies === 0
                    ? 'Clean reasoning'
                    : 'Across scored turns'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Contradictions
              </p>
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                {summary.evaluatedCount > 0 ? summary.totalContradictions : '—'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.evaluatedCount === 0
                  ? 'Unavailable'
                  : summary.totalContradictions === 0
                    ? 'Consistent stance'
                    : 'Internal conflicts flagged'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0B0B13] p-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Final Difficulty
              </p>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white mt-1">
                {formatDifficultyLabel(currentDifficulty)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {adaptiveDifficulty
                  ? `${difficultyHistory.length} adaptive ${difficultyHistory.length === 1 ? 'change' : 'changes'}`
                  : `Locked (${formatDifficultyLabel(initialDifficulty)})`}
              </p>
            </div>
          </div>
        </div>

        {/* Skill Breakdown + Adaptive Log */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.06]">
          <div className="lg:col-span-7 space-y-3">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Skill Breakdown
            </h4>
            <SkillProgressBars skills={summary.skillAverages} />
          </div>
          <div className="lg:col-span-5">
            <AdaptiveDifficultyIndicator
              enabled={adaptiveDifficulty}
              initialDifficulty={initialDifficulty}
              currentDifficulty={currentDifficulty}
              history={difficultyHistory}
              evaluatedCount={summary.evaluatedCount}
            />
          </div>
        </div>
      </div>

      {/* Independent Personalized AI Debate Coach */}
      <PersonalizedCoachPanel
        topic={topic}
        userPosition={userPosition}
        entries={entries}
        coachingReport={coachingReport}
        isPerspectivePractice={isPerspectivePractice}
        onReportGenerated={onReportGenerated}
      />
    </section>
  );
}
