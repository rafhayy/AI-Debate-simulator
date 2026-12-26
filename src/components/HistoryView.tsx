import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Clock,
  Eye,
  FileDown,
  Loader2,
  Play,
  PlusCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DIFFICULTY_OPTIONS,
  formatDifficultyLabel,
  formatDuration,
  formatPersonalityLabel,
  formatPositionLabel,
} from '../constants/debate';
import {
  AppRoute,
  CoachingReport,
  DebateConfig,
  DebateDifficulty,
  ResolvedPosition,
  SavedDebateSession,
} from '../types/debate';
import { exportDebateReportPdf } from '../utils/pdfExport';
import { EvaluationDetailContent } from './EvaluationPanel';
import { FinalDebateSummary } from './CoachAndSummaryPanel';

interface HistoryViewProps {
  sessions: SavedDebateSession[];
  onDeleteSession: (id: string) => void;
  onResumeSession: (session: SavedDebateSession) => void;
  onSwitchPerspective: (source: {
    id: string;
    config: DebateConfig;
    userPosition: ResolvedPosition;
  }) => void;
  onUpdateCoachReport: (sessionId: string, report: CoachingReport) => void;
  onNavigate: (route: AppRoute) => void;
}

function getResolvableUserPosition(session: SavedDebateSession): ResolvedPosition | null {
  if (session.resolvedUserPosition === 'for' || session.resolvedUserPosition === 'against') {
    return session.resolvedUserPosition;
  }
  if (session.config.position === 'for' || session.config.position === 'against') {
    return session.config.position;
  }
  return null;
}

type ModeFilter = 'all' | 'text' | 'voice';
type StatusFilter = 'all' | 'completed' | 'in_progress';
type DifficultyFilter = 'all' | DebateDifficulty;
type SortOrder = 'newest' | 'oldest';

function formatStatusLabel(status: SavedDebateSession['status']): string {
  if (status === 'completed') return 'Completed';
  if (status === 'in_progress') return 'In Progress';
  return 'Draft';
}

export function HistoryView({
  sessions,
  onDeleteSession,
  onResumeSession,
  onSwitchPerspective,
  onUpdateCoachReport,
  onNavigate,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [selectedSession, setSelectedSession] = useState<SavedDebateSession | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedEvalId, setExpandedEvalId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const handleExportSessionPdf = async (session: SavedDebateSession) => {
    if (exportingId) return;
    setExportingId(session.id);
    try {
      await exportDebateReportPdf(session);
    } finally {
      setExportingId(null);
    }
  };

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return sessions
      .filter((session) => (modeFilter === 'all' ? true : session.config.mode === modeFilter))
      .filter((session) => (statusFilter === 'all' ? true : session.status === statusFilter))
      .filter((session) =>
        difficultyFilter === 'all'
          ? true
          : (session.currentDifficulty ?? session.config.difficulty) === difficultyFilter
      )
      .filter((session) =>
        query
          ? session.config.topic.toLowerCase().includes(query) ||
            formatDifficultyLabel(session.currentDifficulty ?? session.config.difficulty)
              .toLowerCase()
              .includes(query) ||
            formatPersonalityLabel(session.config.personality).toLowerCase().includes(query)
          : true
      )
      .sort((a, b) => {
        const diff =
          new Date(a.updatedAt ?? a.savedAt).getTime() -
          new Date(b.updatedAt ?? b.savedAt).getTime();
        return sortOrder === 'newest' ? -diff : diff;
      });
  }, [sessions, searchQuery, modeFilter, statusFilter, difficultyFilter, sortOrder]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Debate History
          </h2>
          <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-1.5">
            Review full AI debate transcripts, resume in-progress debates, or remove local sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(AppRoute.Configure)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          New Debate
        </button>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved motions, personalities, or difficulties..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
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
                  {mode}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Status</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In Progress</option>
          </select>

          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as DifficultyFilter)}
            className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Levels</option>
            {DIFFICULTY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
          </button>
        </div>
      </div>

      {/* Table or Empty State */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] overflow-hidden">
        {sessions.length === 0 ? (
          <div className="py-20 px-6 flex flex-col items-center justify-center text-center">
            <Clock className="w-8 h-8 text-slate-400 dark:text-slate-500 mb-3" strokeWidth={1.5} />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1.5">
              No debates recorded yet
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed mb-6">
              Completed and in-progress AI debates save automatically to your browser storage so you can inspect every round later.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Configure)}
              className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
            >
              Configure First Debate
            </button>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mb-1">
              No matching sessions
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try adjusting your search query or mode filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0C0C15]">
                  <th className="py-3.5 px-5">Motion</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Opponent</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Mode</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Difficulty</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Score</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Rounds</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Updated</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-sm">
                {filteredSessions.map((session) => (
                  <tr
                    key={session.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.025] transition-colors"
                  >
                    <td className="py-3.5 px-5 max-w-[300px]">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {session.config.topic}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        You: {formatPositionLabel(session.resolvedUserPosition ?? session.config.position)}
                        {session.resolvedAiPosition
                          ? ` · AI: ${formatPositionLabel(session.resolvedAiPosition)}`
                          : ''}
                        {session.isPerspectivePractice ? ' · Opposite Perspective' : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {session.entries.some((e) => e.role === 'ai') || session.config.mode === 'text'
                        ? formatPersonalityLabel(session.config.personality)
                        : '—'}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {session.config.mode}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDifficultyLabel(session.currentDifficulty ?? session.config.difficulty)}
                      {session.adaptiveDifficulty || session.config.adaptiveDifficulty
                        ? ' · Adaptive'
                        : ''}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          session.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                            : session.status === 'in_progress'
                              ? 'text-indigo-600 dark:text-indigo-300 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {formatStatusLabel(session.status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {typeof session.score === 'number' ? (
                        <span
                          className={`font-semibold ${
                            session.score >= 80
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : session.score >= 60
                                ? 'text-indigo-600 dark:text-indigo-300'
                                : session.score >= 40
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {session.score}/100
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {session.roundsReached}/{session.config.rounds}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(session.updatedAt ?? session.savedAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {confirmDeleteId === session.id ? (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSession(session.id);
                              setConfirmDeleteId(null);
                              if (selectedSession?.id === session.id) {
                                setSelectedSession(null);
                              }
                            }}
                            className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {session.config.mode === 'text' && session.status === 'in_progress' && (
                            <button
                              type="button"
                              onClick={() => onResumeSession(session)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15 cursor-pointer"
                              aria-label="Resume debate"
                              title="Resume debate"
                            >
                              <Play className="w-4 h-4" />
                            </button>
                          )}
                          {session.status === 'completed' &&
                            getResolvableUserPosition(session) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const pos = getResolvableUserPosition(session);
                                  if (!pos) return;
                                  onSwitchPerspective({
                                    id: session.id,
                                    config: session.config,
                                    userPosition: pos,
                                  });
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-white/[0.06] cursor-pointer"
                                aria-label="Switch perspective"
                                title="Practice opposite perspective"
                              >
                                <ArrowLeftRight className="w-4 h-4" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => void handleExportSessionPdf(session)}
                            disabled={exportingId === session.id}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-white/[0.06] disabled:opacity-50 cursor-pointer"
                            aria-label="Export PDF report"
                            title="Export PDF report"
                          >
                            {exportingId === session.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <FileDown className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSession(session);
                              setExpandedEvalId(null);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-white/[0.06] cursor-pointer"
                            aria-label="Inspect transcript"
                            title="Inspect transcript"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(session.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-white/[0.06] cursor-pointer"
                            aria-label="Delete session"
                            title="Delete session"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Session Inspector Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-white/[0.08] flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-indigo-600 dark:text-indigo-300 font-medium mb-1">
                  {formatStatusLabel(selectedSession.status)} · {formatDuration(selectedSession.durationSeconds)}
                  {typeof selectedSession.score === 'number'
                    ? ` · Avg Score ${selectedSession.score}/100`
                    : ''}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {selectedSession.config.topic}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSession(null);
                  setExpandedEvalId(null);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="capitalize">{selectedSession.config.mode} Mode</span>
                <span aria-hidden="true">·</span>
                <span>
                  You: {formatPositionLabel(selectedSession.resolvedUserPosition ?? selectedSession.config.position)}
                </span>
                {selectedSession.resolvedAiPosition && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatPersonalityLabel(selectedSession.config.personality)}: {formatPositionLabel(selectedSession.resolvedAiPosition)}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {formatDifficultyLabel(
                    selectedSession.currentDifficulty ?? selectedSession.config.difficulty
                  )}
                  {selectedSession.adaptiveDifficulty || selectedSession.config.adaptiveDifficulty
                    ? ' (Adaptive)'
                    : ''}
                </span>
                {selectedSession.isPerspectivePractice && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-indigo-600 dark:text-indigo-300 font-medium">
                      Opposite Perspective
                    </span>
                  </>
                )}
              </div>

              {selectedSession.perspectiveComparisonNote && (
                <p className="text-xs text-indigo-700 dark:text-indigo-200 rounded-xl border border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/50 dark:bg-indigo-950/20 px-4 py-2.5 leading-relaxed">
                  {selectedSession.perspectiveComparisonNote}
                </p>
              )}

              {selectedSession.entries.length > 0 ? (
                <div className="space-y-3 pt-2">
                  {selectedSession.entries.map((entry) => {
                    const isAi = entry.role === 'ai';
                    const isEvalOpen = expandedEvalId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border p-4 ${
                          isAi
                            ? 'border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/45 dark:bg-indigo-950/20'
                            : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#131320]'
                        }`}
                      >
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          <span className={isAi ? 'text-indigo-700 dark:text-indigo-300 font-semibold' : 'text-slate-800 dark:text-slate-200 font-semibold'}>
                            {isAi
                              ? `${formatPersonalityLabel(selectedSession.config.personality)} (AI)`
                              : 'You'}
                          </span>{' '}
                          · Round {entry.round} · {entry.stage} · {entry.wordCount} words
                        </p>
                        <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {entry.content}
                        </p>

                        {!isAi && entry.evaluation && (
                          <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-white/[0.06]">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-300">
                                Evaluation: {entry.evaluation.overallScore}/100
                                <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                                  {' '}
                                  · {entry.evaluation.fallacies.length}{' '}
                                  {entry.evaluation.fallacies.length === 1 ? 'fallacy' : 'fallacies'} ·{' '}
                                  {entry.evaluation.contradictions.length}{' '}
                                  {entry.evaluation.contradictions.length === 1 ? 'contradiction' : 'contradictions'}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedEvalId(isEvalOpen ? null : entry.id)
                                }
                                className="font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                              >
                                {isEvalOpen ? 'Hide Feedback' : 'View Feedback'}
                              </button>
                            </div>
                            {isEvalOpen && (
                              <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-white/[0.06]">
                                <EvaluationDetailContent
                                  evaluation={entry.evaluation}
                                  compact={true}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : selectedSession.voiceNotes ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#131320] p-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Voice Speaking Notes
                  </p>
                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {selectedSession.voiceNotes}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                  No written arguments or notes were attached to this session.
                </p>
              )}

              {(selectedSession.status === 'completed' ||
                selectedSession.entries.some((e) => e.role === 'user' && e.evaluation)) &&
                getResolvableUserPosition(selectedSession) && (
                  <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08]">
                    <FinalDebateSummary
                      topic={selectedSession.config.topic}
                      userPosition={getResolvableUserPosition(selectedSession)!}
                      entries={selectedSession.entries}
                      adaptiveDifficulty={Boolean(
                        selectedSession.adaptiveDifficulty ??
                          selectedSession.config.adaptiveDifficulty
                      )}
                      initialDifficulty={selectedSession.config.difficulty}
                      currentDifficulty={
                        selectedSession.currentDifficulty ?? selectedSession.config.difficulty
                      }
                      difficultyHistory={selectedSession.difficultyHistory ?? []}
                      coachingReport={selectedSession.coachingReport}
                      isPerspectivePractice={Boolean(selectedSession.isPerspectivePractice)}
                      perspectiveSourcePosition={selectedSession.perspectiveSourcePosition}
                      onReportGenerated={(report) => {
                        onUpdateCoachReport(selectedSession.id, report);
                        setSelectedSession((prev) =>
                          prev && prev.id === selectedSession.id
                            ? { ...prev, coachingReport: report }
                            : prev
                        );
                      }}
                      onExportPdf={() => handleExportSessionPdf(selectedSession)}
                      onSwitchPerspective={
                        selectedSession.status === 'completed'
                          ? () => {
                              const pos = getResolvableUserPosition(selectedSession);
                              if (!pos) return;
                              const target = selectedSession;
                              setSelectedSession(null);
                              onSwitchPerspective({
                                id: target.id,
                                config: target.config,
                                userPosition: pos,
                              });
                            }
                          : undefined
                      }
                    />
                  </div>
                )}

              {selectedSession.config.mode === 'text' && selectedSession.status === 'in_progress' && (
                <div className="pt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedSession;
                      setSelectedSession(null);
                      onResumeSession(target);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume Debate
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
