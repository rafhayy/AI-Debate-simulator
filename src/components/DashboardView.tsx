import { ArrowRight, BarChart3, Clock, MessageSquareText, Mic, PlusCircle } from 'lucide-react';
import { formatDifficultyLabel, formatDuration, formatPositionLabel } from '../constants/debate';
import { AppRoute, DebateConfig, SavedDebateSession } from '../types/debate';

interface DashboardViewProps {
  sessions: SavedDebateSession[];
  activeConfig: DebateConfig;
  onNavigate: (route: AppRoute) => void;
  onQuickStartMode: (mode: 'text' | 'voice') => void;
}

export function DashboardView({
  sessions,
  activeConfig,
  onNavigate,
  onQuickStartMode,
}: DashboardViewProps) {
  const totalDrafts = sessions.length;
  const completedDebates = sessions.filter((s) => s.status === 'completed').length;
  const totalArguments = sessions.reduce(
    (acc, s) => acc + s.entries.filter((e) => e.role !== 'ai').length,
    0
  );
  const totalDurationSeconds = sessions.reduce((acc, s) => acc + s.durationSeconds, 0);

  const scoredPoints = sessions
    .filter((s) => typeof s.score === 'number')
    .slice()
    .sort(
      (a, b) =>
        new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime()
    )
    .map((s, idx) => ({
      id: s.id,
      score: s.score as number,
      label: `S${idx + 1}`,
      topic: s.config.topic,
    }));

  const averageScore =
    scoredPoints.length > 0
      ? Math.round(
          scoredPoints.reduce((acc, pt) => acc + pt.score, 0) / scoredPoints.length
        )
      : null;

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Intro Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome to your Debate Workspace
          </h2>
          <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
            Performance metrics update truthfully from your actual saved debates and evaluated arguments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(AppRoute.Configure)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          Start New Debate
        </button>
      </div>

      {/* Empty Performance Statistics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Saved Debates
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalDrafts}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {totalDrafts === 0
              ? 'No sessions logged yet'
              : `${completedDebates} completed · local storage`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Arguments Logged
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalArguments}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {totalArguments === 0 ? 'Awaiting first entry' : 'Across text & voice rounds'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Average Debate Score
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {averageScore !== null ? `${averageScore}/100` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {scoredPoints.length === 0
              ? 'No evaluated sessions yet'
              : `Across ${scoredPoints.length} scored ${scoredPoints.length === 1 ? 'session' : 'sessions'}`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
            Active Practice Time
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalDurationSeconds === 0 ? '00:00' : formatDuration(totalDurationSeconds)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {totalDurationSeconds === 0 ? 'No timed rounds recorded' : 'Total timer duration'}
          </p>
        </div>
      </div>

      {/* Main 2-column content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Empty Trend Chart Frame */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Performance Trajectory
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {scoredPoints.length > 0
                  ? 'Real evaluation averages plotted across saved debates (0–100).'
                  : 'Round-over-round evaluation scores populate as arguments are judged.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Analytics)}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Analytics →
            </button>
          </div>

          {scoredPoints.length === 0 ? (
            <div className="relative flex-1 min-h-[240px] rounded-xl border border-dashed border-slate-300/90 dark:border-white/[0.1] flex flex-col items-center justify-center text-center p-6 overflow-hidden">
              {/* Subtle empty coordinate gridlines */}
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <line x1="0" y1="25%" x2="100%" y2="25%" className="stroke-slate-300 dark:stroke-white/[0.06]" strokeWidth="1" />
                <line x1="0" y1="50%" x2="100%" y2="50%" className="stroke-slate-300 dark:stroke-white/[0.06]" strokeWidth="1" />
                <line x1="0" y1="75%" x2="100%" y2="75%" className="stroke-slate-300 dark:stroke-white/[0.06]" strokeWidth="1" />
              </svg>

              <div className="relative z-10 max-w-sm">
                <BarChart3 className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto mb-3" strokeWidth={1.5} />
                <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  No performance data recorded
                </p>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Submit a substantive argument in Text or Voice mode to generate your first genuine evaluation score.
                </p>
              </div>
            </div>
          ) : (
            (() => {
              const width = 560;
              const height = 220;
              const padX = 32;
              const padY = 24;
              const innerW = width - padX * 2;
              const innerH = height - padY * 2;
              const pts = scoredPoints.map((pt, idx) => ({
                ...pt,
                x:
                  scoredPoints.length === 1
                    ? width / 2
                    : padX + (idx / (scoredPoints.length - 1)) * innerW,
                y: padY + ((100 - pt.score) / 100) * innerH,
              }));
              const polyline = pts.map((p) => `${p.x},${p.y}`).join(' ');
              return (
                <div className="relative flex-1 min-h-[240px] rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0B13] p-4 flex items-center">
                  <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-full h-[210px]"
                    role="img"
                    aria-label="Debate score trajectory"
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
                    {pts.map((pt) => (
                      <g key={pt.id}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={5}
                          className="fill-white dark:fill-[#0F0F19] stroke-indigo-600 dark:stroke-indigo-400"
                          strokeWidth="2.5"
                        />
                        <text
                          x={pt.x}
                          y={pt.y - 11}
                          textAnchor="middle"
                          className="fill-slate-800 dark:fill-slate-200 text-[11px] font-mono font-semibold"
                        >
                          {pt.score}
                        </text>
                        <text
                          x={pt.x}
                          y={height - 4}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                        >
                          {pt.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              );
            })()
          )}
        </section>

        {/* Recent Sessions Panel */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent Sessions
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Locally saved practice drafts appear here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.History)}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View History →
            </button>
          </div>

          {sessions.length === 0 ? (
            <div className="flex-1 min-h-[240px] rounded-xl border border-dashed border-slate-300/90 dark:border-white/[0.1] flex flex-col items-center justify-center text-center p-6">
              <Clock className="w-7 h-7 text-slate-400 dark:text-slate-500 mb-3" strokeWidth={1.5} />
              <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                Your debate log is empty
              </p>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-xs mb-5">
                Configure a motion to enter either the Text or Voice arena and draft your first round.
              </p>
              <button
                type="button"
                onClick={() => onNavigate(AppRoute.Configure)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                Configure First Debate
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] flex-1">
              {sessions.slice(0, 4).map((session) => (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onNavigate(AppRoute.History)}
                  className="w-full text-left py-3.5 first:pt-0 hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {session.config.topic || 'Untitled Motion'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
                    <span className="capitalize">{session.config.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatPositionLabel(session.config.position)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDifficultyLabel(session.config.difficulty)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{session.config.rounds}R</span>
                    {typeof session.score === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-300">
                          {session.score}/100
                        </span>
                      </>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Mode Launch Row */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <button
          type="button"
          onClick={() => onQuickStartMode('text')}
          className="text-left rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] hover:border-indigo-500/45 dark:hover:border-indigo-400/35 p-6 transition-colors cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="p-2.5 rounded-lg bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 shrink-0">
                <MessageSquareText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Text Debate Arena
                </h3>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 mt-1">
                  Structure written rounds with word counts, stage markers, and turn timing.
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0 mt-1" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onQuickStartMode('voice')}
          className="text-left rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] hover:border-indigo-500/45 dark:hover:border-indigo-400/35 p-6 transition-colors cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="p-2.5 rounded-lg bg-violet-600/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300 shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Voice Debate Arena
                </h3>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 mt-1">
                  Practice vocal pacing with the animated AI orb and optional live mic reactivity.
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0 mt-1" />
          </div>
        </button>
      </section>

      {activeConfig.topic.trim().length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#0F0F19]/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-300">
              Current Draft Motion
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-200 truncate mt-0.5">
              {activeConfig.topic}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onNavigate(activeConfig.mode === 'voice' ? AppRoute.VoiceArena : AppRoute.TextArena)
            }
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Resume in {activeConfig.mode === 'voice' ? 'Voice' : 'Text'} Arena →
          </button>
        </div>
      )}
    </div>
  );
}
