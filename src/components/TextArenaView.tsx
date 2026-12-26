import { useEffect, useMemo, useRef, useState } from 'react';
import { exportDebateReportPdf } from '../utils/pdfExport';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mic,
  Pause,
  Play,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import {
  formatDifficultyLabel,
  formatDuration,
  formatPersonalityLabel,
  formatPositionLabel,
  getOppositePosition,
  getRoundStageLabel,
  resolveDebateSides,
} from '../constants/debate';
import { useTimer } from '../hooks/useTimer';
import { DebateApiError, requestAiDebateTurn } from '../services/debateApi';
import {
  computeSessionAverageScore,
  EvaluationApiError,
  isSubstantiveArgument,
  requestArgumentEvaluation,
} from '../services/evaluationApi';
import {
  AppRoute,
  ArgumentEntry,
  CoachingReport,
  DebateConfig,
  DebateDifficulty,
  DifficultyAdjustmentRecord,
  ResolvedPosition,
  SavedDebateSession,
} from '../types/debate';
import {
  computeNextAdaptiveDifficulty,
  getEvaluatedUserEntries,
} from '../utils/adaptiveDifficulty';
import {
  AdaptiveDifficultyIndicator,
  FinalDebateSummary,
} from './CoachAndSummaryPanel';
import { EvaluationPanel, InlineEvaluationBadge } from './EvaluationPanel';

interface TextArenaViewProps {
  config: DebateConfig;
  activeSession: SavedDebateSession | null;
  onNavigate: (route: AppRoute) => void;
  onUpsertSession: (session: SavedDebateSession) => void;
  onResetActiveSession: () => void;
  onSwitchPerspective: (source: {
    id: string;
    config: DebateConfig;
    userPosition: ResolvedPosition;
  }) => void;
}

interface PendingErrorState {
  message: string;
  code: string;
  round: number;
  userEntry: ArgumentEntry;
  historyBeforeUser: ArgumentEntry[];
}

export function TextArenaView({
  config,
  activeSession,
  onNavigate,
  onUpsertSession,
  onResetActiveSession,
  onSwitchPerspective,
}: TextArenaViewProps) {
  const sessionIdRef = useRef<string>(
    activeSession?.id ?? `session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const inFlightRef = useRef<boolean>(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const initialSides = useMemo(() => {
    if (activeSession?.resolvedUserPosition && activeSession?.resolvedAiPosition) {
      return {
        userPosition: activeSession.resolvedUserPosition,
        aiPosition: activeSession.resolvedAiPosition,
      };
    }
    return resolveDebateSides(config.position);
  }, [activeSession?.id, activeSession?.resolvedAiPosition, activeSession?.resolvedUserPosition, config.position]);

  const [sessionConfig, setSessionConfig] = useState<DebateConfig>(
    activeSession?.config ?? config
  );
  const [userPosition, setUserPosition] = useState<ResolvedPosition>(initialSides.userPosition);
  const [aiPosition, setAiPosition] = useState<ResolvedPosition>(initialSides.aiPosition);
  const [entries, setEntries] = useState<ArgumentEntry[]>(activeSession?.entries ?? []);
  const [currentRound, setCurrentRound] = useState<number>(activeSession?.roundsReached ?? 1);
  const [isCompleted, setIsCompleted] = useState<boolean>(activeSession?.status === 'completed');
  const [accumulatedSeconds, setAccumulatedSeconds] = useState<number>(
    activeSession?.durationSeconds ?? 0
  );

  const [draftText, setDraftText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [thinkingSeconds, setThinkingSeconds] = useState(0);
  const [pendingError, setPendingError] = useState<PendingErrorState | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [focusedEvalId, setFocusedEvalId] = useState<string | null>(null);

  const [activeDifficulty, setActiveDifficulty] = useState<DebateDifficulty>(
    activeSession?.currentDifficulty ?? activeSession?.config.difficulty ?? config.difficulty
  );
  const [difficultyHistory, setDifficultyHistory] = useState<DifficultyAdjustmentRecord[]>(
    activeSession?.difficultyHistory ?? []
  );
  const [coachingReport, setCoachingReport] = useState<CoachingReport | undefined>(
    activeSession?.coachingReport
  );
  const [adaptiveBanner, setAdaptiveBanner] = useState<string | null>(null);

  const entriesRef = useRef<ArgumentEntry[]>(entries);
  const currentRoundRef = useRef<number>(currentRound);
  const isCompletedRef = useRef<boolean>(isCompleted);
  const accumulatedSecondsRef = useRef<number>(accumulatedSeconds);
  const activeDifficultyRef = useRef<DebateDifficulty>(activeDifficulty);
  const difficultyHistoryRef = useRef<DifficultyAdjustmentRecord[]>(difficultyHistory);
  const coachingReportRef = useRef<CoachingReport | undefined>(coachingReport);
  const evaluatedIdsRef = useRef<Set<string>>(
    new Set(
      (activeSession?.entries ?? [])
        .filter(
          (entry) =>
            entry.role === 'user' &&
            (entry.evaluationStatus === 'completed' || entry.evaluationStatus === 'skipped')
        )
        .map((entry) => entry.id)
    )
  );
  const evalControllersRef = useRef<Map<string, AbortController>>(new Map());

  entriesRef.current = entries;
  currentRoundRef.current = currentRound;
  isCompletedRef.current = isCompleted;
  accumulatedSecondsRef.current = accumulatedSeconds;
  activeDifficultyRef.current = activeDifficulty;
  difficultyHistoryRef.current = difficultyHistory;
  coachingReportRef.current = coachingReport;

  const timer = useTimer({ limitSeconds: sessionConfig.turnTimerSeconds });

  // Sync when a different saved session is explicitly resumed or cleared
  useEffect(() => {
    const abortAllEvaluations = () => {
      evalControllersRef.current.forEach((ctrl) => ctrl.abort());
      evalControllersRef.current.clear();
    };

    if (activeSession) {
      if (activeSession.id !== sessionIdRef.current) {
        abortAllEvaluations();
        sessionIdRef.current = activeSession.id;
        evaluatedIdsRef.current = new Set(
          activeSession.entries
            .filter(
              (entry) =>
                entry.role === 'user' &&
                (entry.evaluationStatus === 'completed' || entry.evaluationStatus === 'skipped')
            )
            .map((entry) => entry.id)
        );
        setSessionConfig(activeSession.config);
        setEntries(activeSession.entries);
        setCurrentRound(activeSession.roundsReached || 1);
        setIsCompleted(activeSession.status === 'completed');
        setAccumulatedSeconds(activeSession.durationSeconds || 0);
        const resolvedUser = activeSession.resolvedUserPosition ?? (activeSession.config.position === 'against' ? 'against' : 'for');
        const resolvedAi = activeSession.resolvedAiPosition ?? getOppositePosition(resolvedUser);
        setUserPosition(resolvedUser);
        setAiPosition(resolvedAi);
        setActiveDifficulty(activeSession.currentDifficulty ?? activeSession.config.difficulty);
        setDifficultyHistory(activeSession.difficultyHistory ?? []);
        setCoachingReport(activeSession.coachingReport);
        setAdaptiveBanner(null);
        setPendingError(null);
        setDraftText('');
        setFocusedEvalId(null);
        timer.reset();
      }
    } else if (
      config.topic.trim() !== sessionConfig.topic.trim() ||
      config.rounds !== sessionConfig.rounds ||
      config.personality !== sessionConfig.personality ||
      config.difficulty !== sessionConfig.difficulty ||
      config.position !== sessionConfig.position ||
      Boolean(config.adaptiveDifficulty) !== Boolean(sessionConfig.adaptiveDifficulty)
    ) {
      abortAllEvaluations();
      evaluatedIdsRef.current.clear();
      sessionIdRef.current = `session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const freshSides = resolveDebateSides(config.position);
      setSessionConfig(config);
      setUserPosition(freshSides.userPosition);
      setAiPosition(freshSides.aiPosition);
      setEntries([]);
      setCurrentRound(1);
      setIsCompleted(false);
      setAccumulatedSeconds(0);
      setActiveDifficulty(config.difficulty);
      setDifficultyHistory([]);
      setCoachingReport(undefined);
      setAdaptiveBanner(null);
      setPendingError(null);
      setDraftText('');
      setFocusedEvalId(null);
      timer.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.id, config.topic, config.rounds, config.personality, config.difficulty, config.position, config.adaptiveDifficulty]);

  useEffect(() => {
    if (!isGenerating) {
      setThinkingSeconds(0);
      return;
    }
    const interval = window.setInterval(() => {
      setThinkingSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isGenerating]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, isGenerating, pendingError]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      evalControllersRef.current.forEach((ctrl) => ctrl.abort());
      evalControllersRef.current.clear();
    };
  }, []);

  const hasMotion = sessionConfig.topic.trim().length >= 6;
  const stageLabel = getRoundStageLabel(currentRound, sessionConfig.rounds);
  const personalityLabel = formatPersonalityLabel(sessionConfig.personality);

  const userHasSpokenInCurrentRound = useMemo(
    () => entries.some((entry) => entry.role === 'user' && entry.round === currentRound),
    [entries, currentRound]
  );

  const aiHasSpokenInCurrentRound = useMemo(
    () => entries.some((entry) => entry.role === 'ai' && entry.round === currentRound),
    [entries, currentRound]
  );

  const awaitingNextRoundAdvance =
    !isCompleted &&
    aiHasSpokenInCurrentRound &&
    currentRound < sessionConfig.rounds;

  const canComposeNow =
    !isCompleted &&
    !isGenerating &&
    !pendingError &&
    !userHasSpokenInCurrentRound;

  const wordCount = useMemo(() => {
    const trimmed = draftText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [draftText]);

  const totalUserWords = useMemo(
    () => entries.filter((e) => e.role === 'user').reduce((sum, e) => sum + e.wordCount, 0),
    [entries]
  );

  const totalAiWords = useMemo(
    () => entries.filter((e) => e.role === 'ai').reduce((sum, e) => sum + e.wordCount, 0),
    [entries]
  );

  const sessionAverageScore = useMemo(
    () => computeSessionAverageScore(entries),
    [entries]
  );

  const evaluatedUserCount = useMemo(
    () => getEvaluatedUserEntries(entries).length,
    [entries]
  );

  const isAdaptiveEnabled = Boolean(sessionConfig.adaptiveDifficulty);

  const persistSession = (params: {
    nextEntries: ArgumentEntry[];
    nextRound: number;
    completed: boolean;
    durationSecs: number;
    nextDifficulty?: DebateDifficulty;
    nextDifficultyHistory?: DifficultyAdjustmentRecord[];
    nextCoachingReport?: CoachingReport;
  }) => {
    const now = new Date().toISOString();
    const record: SavedDebateSession = {
      id: sessionIdRef.current,
      config: { ...sessionConfig, mode: 'text' },
      resolvedUserPosition: userPosition,
      resolvedAiPosition: aiPosition,
      entries: params.nextEntries,
      voiceNotes: '',
      roundsReached: params.nextRound,
      durationSeconds: params.durationSecs,
      status: params.completed ? 'completed' : 'in_progress',
      savedAt: activeSession?.savedAt ?? now,
      updatedAt: now,
      completedAt: params.completed ? now : undefined,
      score: computeSessionAverageScore(params.nextEntries),
      adaptiveDifficulty: isAdaptiveEnabled,
      currentDifficulty: params.nextDifficulty ?? activeDifficultyRef.current,
      difficultyHistory: params.nextDifficultyHistory ?? difficultyHistoryRef.current,
      coachingReport: params.nextCoachingReport ?? coachingReportRef.current,
      isPerspectivePractice: activeSession?.isPerspectivePractice,
      perspectiveSourceSessionId: activeSession?.perspectiveSourceSessionId,
      perspectiveSourcePosition: activeSession?.perspectiveSourcePosition,
      perspectiveComparisonNote: activeSession?.perspectiveComparisonNote,
    };
    onUpsertSession(record);
  };

  const handleCoachReportGenerated = (report: CoachingReport) => {
    coachingReportRef.current = report;
    setCoachingReport(report);
    persistSession({
      nextEntries: entriesRef.current,
      nextRound: currentRoundRef.current,
      completed: isCompletedRef.current,
      durationSecs: accumulatedSecondsRef.current,
      nextCoachingReport: report,
    });
  };

  const patchEntryEvaluation = (
    entryId: string,
    patch: Partial<Pick<ArgumentEntry, 'evaluation' | 'evaluationStatus' | 'evaluationError'>>
  ) => {
    const nextEntries = entriesRef.current.map((entry) =>
      entry.id === entryId ? { ...entry, ...patch } : entry
    );
    entriesRef.current = nextEntries;
    setEntries(nextEntries);
    persistSession({
      nextEntries,
      nextRound: currentRoundRef.current,
      completed: isCompletedRef.current,
      durationSecs: accumulatedSecondsRef.current,
    });
  };

  const triggerEvaluation = (userEntry: ArgumentEntry, historyBeforeUser: ArgumentEntry[]) => {
    if (evaluatedIdsRef.current.has(userEntry.id)) return;
    evaluatedIdsRef.current.add(userEntry.id);

    if (!isSubstantiveArgument(userEntry.content)) {
      patchEntryEvaluation(userEntry.id, {
        evaluationStatus: 'skipped',
        evaluationError: undefined,
      });
      return;
    }

    patchEntryEvaluation(userEntry.id, {
      evaluationStatus: 'pending',
      evaluationError: undefined,
    });

    const controller = new AbortController();
    evalControllersRef.current.set(userEntry.id, controller);
    const activeSessionId = sessionIdRef.current;

    const previousUserStatements = historyBeforeUser
      .filter((entry) => entry.role === 'user')
      .map((entry) => ({
        round: entry.round,
        stage: entry.stage,
        content: entry.content,
      }));

    const latestOpponentStatement = [...historyBeforeUser]
      .reverse()
      .find((entry) => entry.role === 'ai')?.content;

    void requestArgumentEvaluation(
      {
        entryId: userEntry.id,
        topic: sessionConfig.topic.trim(),
        userPosition,
        currentRound: userEntry.round,
        totalRounds: sessionConfig.rounds,
        userArgument: userEntry.content,
        previousUserStatements,
        latestOpponentStatement,
      },
      controller.signal
    )
      .then((response) => {
        if (sessionIdRef.current !== activeSessionId) return;
        if (response.skipped) {
          patchEntryEvaluation(userEntry.id, {
            evaluationStatus: 'skipped',
            evaluationError: undefined,
          });
          return;
        }
        patchEntryEvaluation(userEntry.id, {
          evaluation: response.evaluation,
          evaluationStatus: 'completed',
          evaluationError: undefined,
        });
      })
      .catch((error) => {
        if (sessionIdRef.current !== activeSessionId) return;
        if (error instanceof EvaluationApiError && error.code === 'ABORTED') return;
        const message =
          error instanceof Error ? error.message : 'Unable to evaluate argument.';
        patchEntryEvaluation(userEntry.id, {
          evaluationStatus: 'error',
          evaluationError: message,
        });
      })
      .finally(() => {
        evalControllersRef.current.delete(userEntry.id);
      });
  };

  const handleRetryEvaluation = (entryId: string) => {
    const idx = entriesRef.current.findIndex((entry) => entry.id === entryId);
    if (idx === -1) return;
    const target = entriesRef.current[idx];
    if (target.role !== 'user') return;
    const historyBefore = entriesRef.current.slice(0, idx);
    evaluatedIdsRef.current.delete(entryId);
    triggerEvaluation(target, historyBefore);
  };

  const handleInspectEvaluation = (entryId: string) => {
    setFocusedEvalId(entryId);
    window.setTimeout(() => {
      document.getElementById('evaluation-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const executeAiTurn = async (params: {
    userEntry: ArgumentEntry;
    historyBeforeUser: ArgumentEntry[];
    round: number;
    allEntriesWithUser: ArgumentEntry[];
  }) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsGenerating(true);
    setPendingError(null);
    timer.pause();

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await requestAiDebateTurn(
        {
          topic: sessionConfig.topic.trim(),
          userPosition,
          difficulty: activeDifficultyRef.current,
          personality: sessionConfig.personality,
          currentRound: params.round,
          totalRounds: sessionConfig.rounds,
          userArgument: params.userEntry.content,
          contextNotes: sessionConfig.contextNotes,
          history: params.historyBeforeUser.map((entry) => ({
            role: entry.role,
            round: entry.round,
            stage: entry.stage,
            content: entry.content,
          })),
        },
        controller.signal
      );

      const aiEntry: ArgumentEntry = {
        id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role: 'ai',
        round: params.round,
        stage: response.stage || getRoundStageLabel(params.round, sessionConfig.rounds),
        content: response.aiArgument.trim(),
        wordCount: response.aiArgument.trim().split(/\s+/).length,
        createdAt: response.generatedAt || new Date().toISOString(),
        model: response.model,
      };

      const nextEntries = [...entriesRef.current, aiEntry];
      const nextCompleted = response.completed || params.round >= sessionConfig.rounds;
      const nextDuration = accumulatedSeconds + timer.elapsedSeconds;

      entriesRef.current = nextEntries;
      setEntries(nextEntries);
      setIsCompleted(nextCompleted);
      setAccumulatedSeconds(nextDuration);
      timer.reset();

      persistSession({
        nextEntries,
        nextRound: params.round,
        completed: nextCompleted,
        durationSecs: nextDuration,
      });

      setSavedNotice(
        nextCompleted
          ? 'Debate completed and saved locally to History.'
          : `Round ${params.round} saved locally.`
      );
      window.setTimeout(() => setSavedNotice(null), 4000);
    } catch (error) {
      if (error instanceof DebateApiError && error.code === 'ABORTED') {
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to generate an AI counterargument. Please retry.';
      const code = error instanceof DebateApiError ? error.code : 'UPSTREAM_ERROR';

      setPendingError({
        message,
        code,
        round: params.round,
        userEntry: params.userEntry,
        historyBeforeUser: params.historyBeforeUser,
      });
    } finally {
      inFlightRef.current = false;
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleSubmitArgument = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canComposeNow || inFlightRef.current) return;

    const cleaned = draftText.trim();
    if (cleaned.length < 3) return;

    const userEntry: ArgumentEntry = {
      id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      round: currentRound,
      stage: stageLabel,
      content: cleaned,
      wordCount: cleaned.split(/\s+/).length,
      createdAt: new Date().toISOString(),
    };

    const historyBeforeUser = [...entriesRef.current];
    const nextEntries = [...historyBeforeUser, userEntry];
    const nextDuration = accumulatedSeconds + timer.elapsedSeconds;

    entriesRef.current = nextEntries;
    setEntries(nextEntries);
    setDraftText('');
    setAccumulatedSeconds(nextDuration);

    persistSession({
      nextEntries,
      nextRound: currentRound,
      completed: false,
      durationSecs: nextDuration,
    });

    // Launch independent evaluation asynchronously without blocking the AI opponent turn
    triggerEvaluation(userEntry, historyBeforeUser);

    await executeAiTurn({
      userEntry,
      historyBeforeUser,
      round: currentRound,
      allEntriesWithUser: nextEntries,
    });
  };

  const handleRetryAiTurn = async () => {
    if (!pendingError || inFlightRef.current) return;
    await executeAiTurn({
      userEntry: pendingError.userEntry,
      historyBeforeUser: pendingError.historyBeforeUser,
      round: pendingError.round,
      allEntriesWithUser: entries,
    });
  };

  const handleAdvanceRound = () => {
    if (!awaitingNextRoundAdvance || inFlightRef.current) return;
    const nextRound = Math.min(sessionConfig.rounds, currentRound + 1);

    // Adaptive difficulty adjusts ONLY at round boundaries when enabled
    const adaptive = computeNextAdaptiveDifficulty({
      enabled: isAdaptiveEnabled,
      currentDifficulty: activeDifficultyRef.current,
      entries: entriesRef.current,
      nextRound,
    });

    const nextDifficulty = adaptive.nextDifficulty;
    const nextHistory = adaptive.adjustment
      ? [...difficultyHistoryRef.current, adaptive.adjustment]
      : difficultyHistoryRef.current;

    if (adaptive.adjustment) {
      activeDifficultyRef.current = nextDifficulty;
      difficultyHistoryRef.current = nextHistory;
      setActiveDifficulty(nextDifficulty);
      setDifficultyHistory(nextHistory);
      setAdaptiveBanner(adaptive.adjustment.reason);
      window.setTimeout(() => setAdaptiveBanner(null), 6500);
    }

    setCurrentRound(nextRound);
    timer.reset();
    persistSession({
      nextEntries: entriesRef.current,
      nextRound,
      completed: false,
      durationSecs: accumulatedSeconds,
      nextDifficulty,
      nextDifficultyHistory: nextHistory,
    });
  };

  const handleStartNewDebate = () => {
    abortRef.current?.abort();
    evalControllersRef.current.forEach((ctrl) => ctrl.abort());
    evalControllersRef.current.clear();
    onResetActiveSession();
    onNavigate(AppRoute.Configure);
  };

  if (!hasMotion) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center animate-fade-up">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-8 text-center">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mb-2">
            No debate motion configured
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6">
            Choose a motion, your stance, AI opponent personality, difficulty level, and round count to begin a live text debate.
          </p>
          <button
            type="button"
            onClick={() => onNavigate(AppRoute.Configure)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Configure Debate
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 animate-fade-up">
      {/* Arena Header Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-2">
              <span className="font-medium text-indigo-600 dark:text-indigo-300">
                Text Debate
              </span>
              {activeSession?.isPerspectivePractice && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-violet-600 dark:text-violet-300">
                    Opposite Perspective Practice
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>You: {formatPositionLabel(userPosition)}</span>
              <span aria-hidden="true">·</span>
              <span>{personalityLabel}: {formatPositionLabel(aiPosition)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatDifficultyLabel(activeDifficulty)}
                {isAdaptiveEnabled ? ' (Adaptive)' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Round {currentRound} of {sessionConfig.rounds}
              </span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
              {sessionConfig.topic}
            </h2>
            {activeSession?.perspectiveComparisonNote && (
              <p className="text-xs text-violet-700 dark:text-violet-300 mt-1.5">
                {activeSession.perspectiveComparisonNote}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Timer control */}
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3 py-1.5">
              <span
                className={`font-mono text-sm font-semibold tabular-nums ${
                  timer.isFinished
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatDuration(timer.displaySeconds)}
              </span>
              <button
                type="button"
                disabled={isGenerating || isCompleted}
                onClick={timer.toggle}
                className="p-1 rounded text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label={timer.isRunning ? 'Pause timer' : 'Start timer'}
              >
                {timer.isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={timer.reset}
                className="p-1 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Reset timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(AppRoute.VoiceArena)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5" />
              Voice Mode
            </button>

            <button
              type="button"
              onClick={handleStartNewDebate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              New Debate
            </button>
          </div>
        </div>

        {/* Round Progression Bar */}
        <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from({ length: sessionConfig.rounds }, (_, idx) => idx + 1).map((round) => {
              const roundDone =
                entries.some((e) => e.role === 'user' && e.round === round) &&
                entries.some((e) => e.role === 'ai' && e.round === round);
              const isActive = round === currentRound && !isCompleted;
              return (
                <span
                  key={round}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                    roundDone
                      ? 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : isActive
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-white/[0.04] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  R{round} · {getRoundStageLabel(round, sessionConfig.rounds)}
                </span>
              );
            })}
          </div>

          {(adaptiveBanner || savedNotice) && (
            <span className="text-xs font-medium text-indigo-600 dark:text-indigo-300">
              {adaptiveBanner ?? savedNotice}
            </span>
          )}
        </div>
      </section>

      {/* Main arena grid: Transcript + Right Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] overflow-hidden min-h-[540px]">
          {/* Transcript Stream */}
          <div className="flex-1 p-5 sm:p-6 space-y-5 overflow-y-auto max-h-[560px]">
            {entries.length === 0 && !isGenerating && (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
                <p className="font-display text-base font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  Round 1 ready: {stageLabel}
                </p>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
                  You are arguing <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatPositionLabel(userPosition)}</strong>. Present your opening argument below and <strong className="font-semibold text-slate-700 dark:text-slate-200">{personalityLabel}</strong> will respond live arguing <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatPositionLabel(aiPosition)}</strong>.
                </p>
              </div>
            )}

            {entries.map((entry) => {
              const isUser = entry.role === 'user';
              return (
                <article
                  key={entry.id}
                  className={`rounded-xl border p-4 sm:p-5 ${
                    isUser
                      ? 'border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#131320]'
                      : 'border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/45 dark:bg-indigo-950/20'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`font-semibold ${
                          isUser
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {isUser ? 'You' : `${personalityLabel} (AI)`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatPositionLabel(isUser ? userPosition : aiPosition)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">R{entry.round}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.stage}</span>
                    </div>
                    <span className="font-mono tabular-nums">
                      {entry.wordCount} {entry.wordCount === 1 ? 'word' : 'words'}
                    </span>
                  </div>
                  <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {entry.content}
                  </div>
                  {isUser && (
                    <InlineEvaluationBadge
                      entry={entry}
                      onInspect={() => handleInspectEvaluation(entry.id)}
                      onRetry={() => handleRetryEvaluation(entry.id)}
                    />
                  )}
                </article>
              );
            })}

            {/* AI Thinking / Loading Indicator */}
            {isGenerating && (
              <div
                className="rounded-xl border border-indigo-500/25 dark:border-indigo-400/25 bg-indigo-50/40 dark:bg-indigo-950/20 p-5 flex items-center justify-between gap-4"
                role="status"
                aria-live="polite"
              >
                <div className="flex items-center gap-3">
                  <Loader2 className="w-4 h-4 text-indigo-600 dark:text-indigo-300 animate-spin shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {personalityLabel} is formulating a counterargument...
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Reviewing conversation context for Round {currentRound} ({formatDifficultyLabel(activeDifficulty)} difficulty)
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs tabular-nums text-indigo-600 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                  {thinkingSeconds}s / 30s
                </span>
              </div>
            )}

            {/* Honest API Error Banner with Retry */}
            {pendingError && !isGenerating && (
              <div
                className="rounded-xl border border-rose-500/35 bg-rose-50/80 dark:bg-rose-950/25 p-5 space-y-3"
                role="alert"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                      {pendingError.code === 'MISSING_API_KEY'
                        ? 'Gemini API configuration required'
                        : pendingError.code === 'TIMEOUT'
                          ? 'AI response timed out'
                          : pendingError.code === 'HIGH_DEMAND'
                            ? 'Model temporarily busy'
                            : 'Could not receive AI counterargument'}
                    </p>
                    <p className="text-xs leading-relaxed text-rose-700 dark:text-rose-300 mt-1">
                      {pendingError.message}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pl-7">
                  <button
                    type="button"
                    onClick={handleRetryAiTurn}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry AI Response
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.History)}
                    className="text-xs font-medium text-rose-800 dark:text-rose-200 hover:underline cursor-pointer"
                  >
                    View saved draft in History
                  </button>
                </div>
              </div>
            )}

            {/* Debate Completed Banner */}
            {isCompleted && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/20 p-5 sm:p-6 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Debate Completed
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      All {sessionConfig.rounds} {sessionConfig.rounds === 1 ? 'round has' : 'rounds have'} concluded against {personalityLabel} ({formatDifficultyLabel(activeDifficulty)}). Scroll below for your Final Summary and AI Debate Coach.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pl-8 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSwitchPerspective({
                        id: sessionIdRef.current,
                        config: { ...sessionConfig, mode: 'text' },
                        userPosition,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-indigo-500/35 bg-indigo-600/10 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600/20 transition-colors cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Argue {formatPositionLabel(getOppositePosition(userPosition))} Next
                  </button>
                  <button
                    type="button"
                    onClick={handleStartNewDebate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Start New Debate
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.History)}
                    className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    Open Debate History
                  </button>
                </div>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>

          {/* Bottom Composer / Advance Round Dock */}
          <div className="border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0B0B13] p-4 sm:p-5">
            {awaitingNextRoundAdvance ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-1">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Round {currentRound} complete
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Review {personalityLabel}’s counterargument above, then advance to Round {currentRound + 1} ({getRoundStageLabel(currentRound + 1, sessionConfig.rounds)}).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAdvanceRound}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Proceed to Round {currentRound + 1}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : isCompleted ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-1 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  This session is finalized. Start a new debate to argue another motion or test a different AI personality.
                </span>
                <button
                  type="button"
                  onClick={handleStartNewDebate}
                  className="text-indigo-600 dark:text-indigo-300 font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Configure next debate →
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitArgument} className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Round {currentRound} ·{' '}
                    <strong className="font-medium text-slate-700 dark:text-slate-200">
                      {stageLabel}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums">
                    {wordCount} {wordCount === 1 ? 'word' : 'words'} · {draftText.length} chars
                  </span>
                </div>

                <textarea
                  rows={4}
                  value={draftText}
                  disabled={!canComposeNow}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      if (canComposeNow && draftText.trim().length >= 3) {
                        void handleSubmitArgument(e);
                      }
                    }
                  }}
                  placeholder={
                    isGenerating
                      ? `Waiting for ${personalityLabel} to respond...`
                      : pendingError
                        ? 'Retry the AI response above before submitting the next round.'
                        : currentRound === 1
                          ? 'Present your opening claim, reasoning, and supporting evidence...'
                          : `Respond to ${personalityLabel}’s arguments and strengthen your case...`
                  }
                  className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F0F19] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none disabled:opacity-60 disabled:cursor-not-allowed"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Press Ctrl/Cmd + Enter to submit. Duplicate submissions are blocked while thinking.
                  </span>
                  <button
                    type="submit"
                    disabled={!canComposeNow || draftText.trim().length < 3}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        AI Thinking...
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        Submit Round {currentRound}
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Right Side Panel: Round Guide & Live Context */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5 sm:p-6 flex flex-col gap-6">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
              Current Stage Focus
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isCompleted
                ? 'Review how both sides framed claims, answered objections, and supported assertions with evidence.'
                : currentRound === 1
                  ? 'Define key terms, state your primary thesis clearly, and present 2–3 structured contentions supported by reasoning or evidence.'
                  : currentRound === sessionConfig.rounds
                    ? 'Synthesize the decisive points of clash, weigh the strongest impacts, and close cleanly without introducing unsupported new claims.'
                    : `Answer ${personalityLabel}’s strongest premises directly, challenge any gaps, and reinforce why your framing holds.`}
            </p>
          </div>

          <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06]">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
              Debate Details
            </h3>
            <div className="divide-y divide-slate-200/60 dark:divide-white/[0.05] text-xs">
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Your position</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {formatPositionLabel(userPosition)}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">AI position</span>
                <span className="font-medium text-indigo-600 dark:text-indigo-300">
                  {formatPositionLabel(aiPosition)}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Opponent</span>
                <span className="text-slate-900 dark:text-slate-100">{personalityLabel}</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Difficulty</span>
                <span className="text-slate-900 dark:text-slate-100">
                  {formatDifficultyLabel(activeDifficulty)}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span className="text-slate-900 dark:text-slate-100 capitalize">
                  {isCompleted ? 'Completed' : 'In Progress'}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Your words</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {totalUserWords}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">AI words</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {totalAiWords}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Evaluation score</span>
                <span
                  className={`font-mono tabular-nums ${
                    sessionAverageScore !== null
                      ? 'font-semibold text-indigo-600 dark:text-indigo-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {sessionAverageScore !== null ? `${sessionAverageScore}/100` : '—'}
                </span>
              </div>
            </div>
          </div>

          {sessionConfig.contextNotes.trim() && (
            <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                Framing Notes
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                {sessionConfig.contextNotes}
              </p>
            </div>
          )}

          <AdaptiveDifficultyIndicator
            enabled={isAdaptiveEnabled}
            initialDifficulty={sessionConfig.difficulty}
            currentDifficulty={activeDifficulty}
            history={difficultyHistory}
            evaluatedCount={evaluatedUserCount}
          />

          <div className="mt-auto pt-4 space-y-2">
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Opponent &amp; Judge: Gemini (<span className="font-mono">gemini-3.5-flash-lite</span>). Evaluation runs asynchronously and never blocks your rounds.
            </p>
          </div>
        </aside>
      </div>

      {/* Intelligent Final Debate Summary + Personalized AI Debate Coach */}
      {isCompleted && (
        <FinalDebateSummary
          topic={sessionConfig.topic}
          userPosition={userPosition}
          entries={entries}
          adaptiveDifficulty={isAdaptiveEnabled}
          initialDifficulty={sessionConfig.difficulty}
          currentDifficulty={activeDifficulty}
          difficultyHistory={difficultyHistory}
          coachingReport={coachingReport}
          isPerspectivePractice={activeSession?.isPerspectivePractice}
          perspectiveSourcePosition={activeSession?.perspectiveSourcePosition}
          onReportGenerated={handleCoachReportGenerated}
          onExportPdf={() =>
            exportDebateReportPdf({
              id: sessionIdRef.current,
              config: { ...sessionConfig, mode: 'text' },
              resolvedUserPosition: userPosition,
              resolvedAiPosition: aiPosition,
              entries: entriesRef.current,
              voiceNotes: '',
              roundsReached: currentRoundRef.current,
              durationSeconds: accumulatedSecondsRef.current + timer.elapsedSeconds,
              status: 'completed',
              savedAt: activeSession?.savedAt ?? new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              score: computeSessionAverageScore(entriesRef.current),
              adaptiveDifficulty: isAdaptiveEnabled,
              currentDifficulty: activeDifficultyRef.current,
              difficultyHistory: difficultyHistoryRef.current,
              coachingReport: coachingReportRef.current,
              isPerspectivePractice: activeSession?.isPerspectivePractice,
              perspectiveSourceSessionId: activeSession?.perspectiveSourceSessionId,
              perspectiveSourcePosition: activeSession?.perspectiveSourcePosition,
              perspectiveComparisonNote: activeSession?.perspectiveComparisonNote,
            })
          }
          onSwitchPerspective={() =>
            onSwitchPerspective({
              id: sessionIdRef.current,
              config: { ...sessionConfig, mode: 'text' },
              userPosition,
            })
          }
        />
      )}

      {/* Collapsible Intelligent Argument Evaluation Panel */}
      <EvaluationPanel
        entries={entries}
        selectedEntryId={focusedEvalId}
        onSelectEntry={setFocusedEvalId}
        onRetryEntry={handleRetryEvaluation}
        defaultExpanded={true}
      />
    </div>
  );
}
