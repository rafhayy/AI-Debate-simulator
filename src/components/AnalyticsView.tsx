import { useMemo, useState } from 'react';
import {
  BarChart3,
  FileDown,
  Loader2,
  PlusCircle,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  DIFFICULTY_OPTIONS,
  PERSONALITY_OPTIONS,
  formatDifficultyLabel,
  formatDuration,
  formatPersonalityLabel,
} from '../constants/debate';
import {
  AnalyticsTimeframe,
  AppRoute,
  DebateDifficulty,
  SavedDebateSession,
} from '../types/debate';
import { exportOverallAnalyticsPdf } from '../utils/pdfExport';

interface AnalyticsViewProps {
  sessions: SavedDebateSession[];
  onNavigate: (route: AppRoute) => void;
}

const TIMEFRAME_OPTIONS: { value: AnalyticsTimeframe; label: string }[] = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'all', label: 'All Time' },
];

type ModeFilter = 'all' | 'text' | 'voice';
type DifficultyFilter = 'all' | DebateDifficulty;

const DIMENSION_META = [
  { key: 'logicalReasoning', label: 'Logical Reasoning', max: 25 },
  { key: 'evidenceSupport', label: 'Evidence & Supporting Facts', max: 20 },
  { key: 'relevance', label: 'Relevance to Topic', max: 20 },
  { key: 'clarityStructure', label: 'Clarity & Structure', max: 15 },
  { key: 'rebuttalEffectiveness', label: 'Rebuttal Effectiveness', max: 20 },
] as const;

function scoreBarTone(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500 dark:bg-emerald-400';
  if (pct >= 60) return 'bg-indigo-600 dark:bg-indigo-400';
  if (pct >= 40) return 'bg-amber-500 dark:bg-amber-400';
  return 'bg-rose-500 dark:bg-rose-400';
}

function avgOfNumbers(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
}

export function AnalyticsView({ sessions, onNavigate }: AnalyticsViewProps) {
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('30d');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const filteredSessions = useMemo(() => {
    const cutoff =
      timeframe === 'all'
        ? null
        : Date.now() - (timeframe === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000;

    return sessions.filter((session) => {
      if (cutoff !== null) {
        const ts = new Date(session.updatedAt ?? session.savedAt).getTime();
        if (ts < cutoff) return false;
      }
      if (modeFilter !== 'all' && session.config.mode !== modeFilter) return false;
      if (
        difficultyFilter !== 'all' &&
        (session.currentDifficulty ?? session.config.difficulty) !== difficultyFilter
      ) {
        return false;
      }
      return true;
    });
  }, [sessions, timeframe, modeFilter, difficultyFilter]);

  const totalSessions = filteredSessions.length;
  const completedCount = filteredSessions.filter((s) => s.status === 'completed').length;
  const perspectiveCount = filteredSessions.filter((s) => s.isPerspectivePractice).length;
  const totalArguments = filteredSessions.reduce(
    (acc, s) => acc + s.entries.filter((e) => e.role !== 'ai').length,
    0
  );
  const totalDuration = filteredSessions.reduce((acc, s) => acc + s.durationSeconds, 0);

  const textSessions = filteredSessions.filter((s) => s.config.mode === 'text');
  const voiceSessions = filteredSessions.filter((s) => s.config.mode === 'voice');
  const textAvg = avgOfNumbers(
    textSessions.map((s) => s.score).filter((v): v is number => typeof v === 'number')
  );
  const voiceAvg = avgOfNumbers(
    voiceSessions.map((s) => s.score).filter((v): v is number => typeof v === 'number')
  );

  const evaluatedEntries = useMemo(
    () =>
      filteredSessions
        .flatMap((s) =>
          s.entries
            .filter((e) => e.role === 'user' && e.evaluation)
            .map((e) => ({
              id: e.id,
              sessionId: s.id,
              topic: s.config.topic,
              round: e.round,
              createdAt: e.evaluation!.evaluatedAt,
              evaluation: e.evaluation!,
            }))
        )
        .sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        ),
    [filteredSessions]
  );

  const unavailableEvalCount = useMemo(
    () =>
      filteredSessions.reduce(
        (acc, s) =>
          acc +
          s.entries.filter(
            (e) =>
              e.role === 'user' &&
              !e.evaluation &&
              (e.evaluationStatus === 'skipped' || e.evaluationStatus === 'error')
          ).length,
        0
      ),
    [filteredSessions]
  );

  const avgScore = useMemo(
    () => avgOfNumbers(evaluatedEntries.map((item) => item.evaluation.overallScore)),
    [evaluatedEntries]
  );

  const scoreDelta = useMemo(() => {
    if (evaluatedEntries.length < 2) return null;
    const first = evaluatedEntries[0].evaluation.overallScore;
    const latest = evaluatedEntries[evaluatedEntries.length - 1].evaluation.overallScore;
    return latest - first;
  }, [evaluatedEntries]);

  const totalFallacies = useMemo(
    () => evaluatedEntries.reduce((acc, item) => acc + item.evaluation.fallacies.length, 0),
    [evaluatedEntries]
  );

  const totalContradictions = useMemo(
    () => evaluatedEntries.reduce((acc, item) => acc + item.evaluation.contradictions.length, 0),
    [evaluatedEntries]
  );

  const dimensionAverages = useMemo(() => {
    return DIMENSION_META.map((meta) => {
      const vals = evaluatedEntries
        .map((item) => item.evaluation.categoryScores[meta.key])
        .filter((v): v is number => typeof v === 'number');
      if (vals.length === 0) {
        return { ...meta, average: null as number | null, pct: 0, count: 0 };
      }
      const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
      const pct = Math.max(0, Math.min(100, Math.round((avg / meta.max) * 100)));
      return { ...meta, average: Math.round(avg * 10) / 10, pct, count: vals.length };
    });
  }, [evaluatedEntries]);

  const skillExtremes = useMemo(() => {
    const valid = dimensionAverages.filter((d) => d.average !== null);
    if (valid.length === 0) return { strongest: null, weakest: null };
    const sorted = [...valid].sort((a, b) => b.pct - a.pct);
    return {
      strongest: sorted[0],
      weakest: sorted[sorted.length - 1],
    };
  }, [dimensionAverages]);

  const fallacyFrequency = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of evaluatedEntries) {
      for (const f of item.evaluation.fallacies) {
        counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [evaluatedEntries]);

  const difficultyBreakdown = useMemo(
    () =>
      DIFFICULTY_OPTIONS.map((opt) => {
        const list = filteredSessions.filter(
          (s) => (s.currentDifficulty ?? s.config.difficulty) === opt.value
        );
        const avg = avgOfNumbers(
          list.map((s) => s.score).filter((v): v is number => typeof v === 'number')
        );
        return { ...opt, count: list.length, avg };
      }),
    [filteredSessions]
  );

  const personalityBreakdown = useMemo(
    () =>
      PERSONALITY_OPTIONS.map((opt) => {
        const list = filteredSessions.filter((s) => s.config.personality === opt.value);
        const avg = avgOfNumbers(
          list.map((s) => s.score).filter((v): v is number => typeof v === 'number')
        );
        return { ...opt, count: list.length, avg };
      }).sort((a, b) => b.count - a.count),
    [filteredSessions]
  );

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportNotice(null);
    try {
      const timeframeLabel =
        TIMEFRAME_OPTIONS.find((t) => t.value === timeframe)?.label ?? timeframe;
      const modeLabel = modeFilter === 'all' ? 'All Modes' : modeFilter.toUpperCase();
      const diffLabel =
        difficultyFilter === 'all'
          ? 'All Difficulties'
          : formatDifficultyLabel(difficultyFilter);

      const fileName = await exportOverallAnalyticsPdf({
        sessions: filteredSessions,
        timeframeLabel,
        modeFilterLabel: modeLabel,
        difficultyFilterLabel: diffLabel,
      });
      setExportNotice(`Downloaded ${fileName}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not generate PDF report.');
    } finally {
      setIsExporting(false);
    }
  };

  const hasActiveFilters = modeFilter !== 'all' || difficultyFilter !== 'all' || timeframe !== 'all';

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Performance Analytics
          </h2>
          <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-1.5">
            Live metrics derived strictly from saved debate sessions and verified AI rubric evaluations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0F0F19] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
            )}
            {isExporting ? 'Generating PDF...' : 'Export PDF Report'}
          </button>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.05]"
            role="tablist"
            aria-label="Analytics timeframe"
          >
            {TIMEFRAME_OPTIONS.map((option) => {
              const active = timeframe === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTimeframe(option.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.05]">
          {(['all', 'text', 'voice'] as ModeFilter[]).map((mode) => {
            const active = modeFilter === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setModeFilter(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'all' ? 'All Modes' : mode}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Filter by difficulty"
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value as DifficultyFilter)}
          className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Difficulties</option>
          {DIFFICULTY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setTimeframe('all');
              setModeFilter('all');
              setDifficultyFilter('all');
            }}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        )}

        {(exportNotice || exportError) && (
          <span
            className={`text-xs font-medium ml-auto ${
              exportError
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {exportError ?? exportNotice}
          </span>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Sessions Recorded
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalSessions}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
            {completedCount} completed · {perspectiveCount} opposite-stance
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            User Arguments
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalArguments}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
            {evaluatedEntries.length} evaluated
            {unavailableEvalCount > 0 ? ` · ${unavailableEvalCount} unavailable` : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Average Evaluation
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {avgScore !== null ? `${avgScore}/100` : '—'}
          </p>
          <p className="text-[11px] mt-1.5 flex items-center gap-1 text-slate-500 dark:text-slate-400">
            {scoreDelta !== null ? (
              <>
                {scoreDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                )}
                <span className="font-mono tabular-nums">
                  {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} pts first to latest
                </span>
              </>
            ) : (
              'Needs 2+ evaluated args'
            )}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Timed Practice
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalDuration === 0 ? '00:00' : formatDuration(totalDuration)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono tabular-nums">
            {totalFallacies} {totalFallacies === 1 ? 'fallacy' : 'fallacies'} · {totalContradictions}{' '}
            {totalContradictions === 1 ? 'contradiction' : 'contradictions'}
          </p>
        </div>
      </div>

      {/* Main Chart Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 flex flex-col">
          <div className="mb-5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Score Progression
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {evaluatedEntries.length > 0
                ? `${evaluatedEntries.length} evaluated ${evaluatedEntries.length === 1 ? 'argument' : 'arguments'} plotted chronologically (0–100 scale).`
                : 'Plots evaluated argument scores on a 0–100 scale once debates are graded.'}
            </p>
          </div>

          {evaluatedEntries.length === 0 ? (
            <div className="relative flex-1 min-h-[260px] rounded-xl border border-dashed border-slate-300/90 dark:border-white/[0.1] flex flex-col items-center justify-center text-center p-6 overflow-hidden">
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {[20, 40, 60, 80].map((pct) => (
                  <line
                    key={pct}
                    x1="0"
                    y1={`${pct}%`}
                    x2="100%"
                    y2={`${pct}%`}
                    className="stroke-slate-200 dark:stroke-white/[0.05]"
                    strokeWidth="1"
                  />
                ))}
              </svg>
              <div className="relative z-10 max-w-sm">
                <BarChart3
                  className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto mb-3"
                  strokeWidth={1.5}
                />
                <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  No evaluated debates in this filter
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mb-4">
                  This chart never displays fake placeholder curves. Complete a debate or widen your filters to inspect real scores.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(AppRoute.Configure)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Configure Debate
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const width = 560;
              const height = 240;
              const padX = 32;
              const padY = 24;
              const innerW = width - padX * 2;
              const innerH = height - padY * 2;
              const pts = evaluatedEntries.map((item, idx) => ({
                id: item.id,
                score: item.evaluation.overallScore,
                label: `A${idx + 1} (R${item.round})`,
                tooltip: `${item.topic} — Round ${item.round}: ${item.evaluation.overallScore}/100`,
                x:
                  evaluatedEntries.length === 1
                    ? width / 2
                    : padX + (idx / (evaluatedEntries.length - 1)) * innerW,
                y: padY + ((100 - item.evaluation.overallScore) / 100) * innerH,
              }));
              const polyline = pts.map((p) => `${p.x},${p.y}`).join(' ');
              const areaPath =
                pts.length > 1
                  ? `M ${pts[0].x},${padY + innerH} L ${pts.map((p) => `${p.x},${p.y}`).join(' L ')} L ${pts[pts.length - 1].x},${padY + innerH} Z`
                  : '';
              return (
                <div className="relative flex-1 min-h-[260px] rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0B13] p-4 flex items-center">
                  <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-full h-[230px]"
                    role="img"
                    aria-label="Evaluated argument score progression"
                  >
                    {[0, 25, 50, 75, 100].map((val) => {
                      const y = padY + ((100 - val) / 100) * innerH;
                      return (
                        <g key={val}>
                          <line
                            x1={padX}
                            y1={y}
                            x2={width - padX}
                            y2={y}
                            className="stroke-slate-200 dark:stroke-white/[0.06]"
                            strokeWidth="1"
                            strokeDasharray={val === 50 ? '4 4' : undefined}
                          />
                          <text
                            x={4}
                            y={y + 3}
                            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}
                    {areaPath && (
                      <path
                        d={areaPath}
                        className="fill-indigo-500/10 dark:fill-indigo-400/12"
                      />
                    )}
                    {pts.length > 1 && (
                      <polyline
                        points={polyline}
                        fill="none"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="stroke-indigo-600 dark:stroke-indigo-400"
                      />
                    )}
                    {pts.map((pt, idx) => (
                      <g key={pt.id}>
                        <title>{pt.tooltip}</title>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={4.5}
                          className="fill-white dark:fill-[#0F0F19] stroke-indigo-600 dark:stroke-indigo-400"
                          strokeWidth="2.5"
                        />
                        {(pts.length <= 12 || idx === 0 || idx === pts.length - 1 || idx % Math.ceil(pts.length / 8) === 0) && (
                          <>
                            <text
                              x={pt.x}
                              y={pt.y - 10}
                              textAnchor="middle"
                              className="fill-slate-800 dark:fill-slate-200 text-[10px] font-mono font-semibold"
                            >
                              {pt.score}
                            </text>
                            <text
                              x={pt.x}
                              y={height - 4}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                            >
                              {pt.label}
                            </text>
                          </>
                        )}
                      </g>
                    ))}
                  </svg>
                </div>
              );
            })()
          )}
        </section>

        {/* Argument Dimensions Frame */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 flex flex-col">
          <div className="mb-5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Evaluation Dimensions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {evaluatedEntries.length > 0
                ? 'Averages across your evaluated arguments in this filter.'
                : 'Rubric categories awaiting evaluated argument data.'}
            </p>
          </div>

          <div className="space-y-4 flex-1 flex flex-col justify-center">
            {dimensionAverages.map((dim) => (
              <div key={dim.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-700 dark:text-slate-300">{dim.label}</span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {dim.average !== null ? `${dim.average} / ${dim.max} (${dim.pct}%)` : '—'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                  {dim.average !== null && (
                    <div
                      className={`h-full rounded-full transition-[width] duration-700 ease-out ${scoreBarTone(dim.pct)}`}
                      style={{ width: `${dim.pct}%` }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          {skillExtremes.strongest && skillExtremes.weakest && (
            <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.06] grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Strongest Skill</p>
                <p className="font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
                  {skillExtremes.strongest.label}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Focus Area</p>
                <p className="font-semibold text-amber-700 dark:text-amber-300 mt-0.5 truncate">
                  {skillExtremes.weakest.label}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mode & Fallacy Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Mode Distribution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Volume and average score across Text and Voice arenas.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {totalSessions} total
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0B13] p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Text Debates</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {textSessions.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {totalSessions === 0
                  ? 'No sessions'
                  : `${Math.round((textSessions.length / totalSessions) * 100)}% · avg ${textAvg !== null ? `${textAvg}/100` : '—'}`}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0B13] p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Voice Debates</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {voiceSessions.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {totalSessions === 0
                  ? 'No sessions'
                  : `${Math.round((voiceSessions.length / totalSessions) * 100)}% · avg ${voiceAvg !== null ? `${voiceAvg}/100` : '—'}`}
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recurring Logical Fallacies
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Genuine fallacy detections counted across filtered evaluations.
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>

          {fallacyFrequency.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/[0.08]">
              {evaluatedEntries.length === 0
                ? 'No evaluated arguments in this window yet.'
                : 'No logical fallacies detected in your evaluated arguments.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {fallacyFrequency.slice(0, 6).map((item) => {
                const pct = Math.max(
                  8,
                  Math.round((item.count / fallacyFrequency[0].count) * 100)
                );
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300">
                        {item.count}×
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500 dark:bg-amber-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Difficulty & Opponent Performance Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              By Difficulty Level
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Reflects the final active difficulty for adaptive debates.
            </p>
          </div>
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
            {difficultyBreakdown.map((item) => (
              <div
                key={item.value}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.label}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.count} {item.count === 1 ? 'session' : 'sessions'}
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {item.avg !== null ? `${item.avg}/100` : '—'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              By AI Opponent
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Session counts and averages across all six opponent personalities.
            </p>
          </div>
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
            {personalityBreakdown.map((item) => (
              <div
                key={item.value}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPersonalityLabel(item.value)}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.count} {item.count === 1 ? 'session' : 'sessions'}
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {item.avg !== null ? `${item.avg}/100` : '—'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
