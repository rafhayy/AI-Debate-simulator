import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { exportDebateReportPdf } from '../utils/pdfExport';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Hand,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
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
  computeRmsLevel,
  float32ToPcm16Base64,
  PcmStreamPlayer,
} from '../utils/pcmAudio';
import { AiOrb, OrbState } from './AiOrb';
import { AudioWaveform } from './AudioWaveform';
import {
  AdaptiveDifficultyIndicator,
  FinalDebateSummary,
} from './CoachAndSummaryPanel';
import { EvaluationPanel, InlineEvaluationBadge } from './EvaluationPanel';

type VoiceTransport = 'live' | 'browser';
type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'fallback' | 'error';
type TurnPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'completed';

const WAVE_BAR_COUNT = 24;

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface VoiceArenaViewProps {
  config: DebateConfig;
  initialPerspectiveSession?: SavedDebateSession | null;
  micReactivityEnabled: boolean;
  preferredMicDeviceId: string;
  onNavigate: (route: AppRoute) => void;
  onSaveDraft: (session: SavedDebateSession) => void;
  onSwitchPerspective: (source: {
    id: string;
    config: DebateConfig;
    userPosition: ResolvedPosition;
  }) => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function VoiceArenaView({
  config,
  initialPerspectiveSession = null,
  micReactivityEnabled,
  preferredMicDeviceId,
  onNavigate,
  onSaveDraft,
  onSwitchPerspective,
}: VoiceArenaViewProps) {
  const [transport, setTransport] = useState<VoiceTransport>('live');
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [phase, setPhase] = useState<TurnPhase>('idle');
  const [currentRound, setCurrentRound] = useState(1);

  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const [entries, setEntries] = useState<ArgumentEntry[]>([]);
  const [interimUserText, setInterimUserText] = useState('');
  const [interimAiText, setInterimAiText] = useState('');
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    suggestFallback?: boolean;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [activeVoiceName, setActiveVoiceName] = useState<string | null>(null);

  const [audioLevel, setAudioLevel] = useState(0);
  const [waveBars, setWaveBars] = useState<number[]>(() => new Array(WAVE_BAR_COUNT).fill(0));
  const [focusedEvalId, setFocusedEvalId] = useState<string | null>(null);

  const sessionIdRef = useRef<string>(
    initialPerspectiveSession?.id ??
      `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const initialSides = useMemo(() => {
    if (
      initialPerspectiveSession?.resolvedUserPosition &&
      initialPerspectiveSession?.resolvedAiPosition
    ) {
      return {
        userPosition: initialPerspectiveSession.resolvedUserPosition,
        aiPosition: initialPerspectiveSession.resolvedAiPosition,
      };
    }
    return resolveDebateSides(config.position);
  }, [
    config.position,
    initialPerspectiveSession?.id,
    initialPerspectiveSession?.resolvedAiPosition,
    initialPerspectiveSession?.resolvedUserPosition,
  ]);
  const [userPosition, setUserPosition] = useState<ResolvedPosition>(initialSides.userPosition);
  const [aiPosition, setAiPosition] = useState<ResolvedPosition>(initialSides.aiPosition);

  const [activeDifficulty, setActiveDifficulty] = useState<DebateDifficulty>(
    initialPerspectiveSession?.currentDifficulty ?? config.difficulty
  );
  const [difficultyHistory, setDifficultyHistory] = useState<DifficultyAdjustmentRecord[]>(
    initialPerspectiveSession?.difficultyHistory ?? []
  );
  const [coachingReport, setCoachingReport] = useState<CoachingReport | undefined>(
    undefined
  );
  const [adaptiveNotice, setAdaptiveNotice] = useState<string | null>(null);

  // Refs for real-time audio callbacks (avoids stale closures)
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micFreqBufRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(new ArrayBuffer(0)));
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const fallbackAbortRef = useRef<AbortController | null>(null);
  const rafRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const micMutedRef = useRef(isMicMuted);
  const speakerMutedRef = useRef(isSpeakerMuted);
  const pausedRef = useRef(isPaused);
  const phaseRef = useRef(phase);
  const roundRef = useRef(currentRound);
  const transportRef = useRef(transport);
  const entriesRef = useRef(entries);
  const interimAiBufferRef = useRef('');
  const interimUserBufferRef = useRef('');
  const fallbackDraftBufferRef = useRef('');
  const fallbackInFlightRef = useRef(false);
  const savedOnUnmountRef = useRef(false);
  const evaluatedIdsRef = useRef<Set<string>>(new Set());
  const evalControllersRef = useRef<Map<string, AbortController>>(new Map());
  const activeDifficultyRef = useRef<DebateDifficulty>(activeDifficulty);
  const difficultyHistoryRef = useRef<DifficultyAdjustmentRecord[]>(difficultyHistory);
  const coachingReportRef = useRef<CoachingReport | undefined>(coachingReport);
  const adaptiveNoticeTimerRef = useRef<number | null>(null);

  micMutedRef.current = isMicMuted;
  speakerMutedRef.current = isSpeakerMuted;
  pausedRef.current = isPaused;
  phaseRef.current = phase;
  roundRef.current = currentRound;
  transportRef.current = transport;
  entriesRef.current = entries;
  activeDifficultyRef.current = activeDifficulty;
  difficultyHistoryRef.current = difficultyHistory;
  coachingReportRef.current = coachingReport;

  const timer = useTimer({ limitSeconds: config.turnTimerSeconds });
  const hasMotion = config.topic.trim().length >= 6;
  const stageLabel = getRoundStageLabel(currentRound, config.rounds);
  const personalityLabel = formatPersonalityLabel(config.personality);

  const speechRecSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  useEffect(() => {
    setUserPosition(initialSides.userPosition);
    setAiPosition(initialSides.aiPosition);
  }, [initialSides.userPosition, initialSides.aiPosition]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, interimUserText, interimAiText]);

  const stopWaveformLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setAudioLevel(0);
    setWaveBars(new Array(WAVE_BAR_COUNT).fill(0));
  }, []);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    micAnalyserRef.current = null;
  }, []);

  const stopAiPlayback = useCallback(() => {
    playerRef.current?.stopAll();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopBrowserRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const teardownSession = useCallback(() => {
    fallbackAbortRef.current?.abort();
    fallbackAbortRef.current = null;
    fallbackInFlightRef.current = false;

    stopBrowserRecognition();
    stopMicCapture();
    stopAiPlayback();
    stopWaveformLoop();

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.onmessage = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (adaptiveNoticeTimerRef.current !== null) {
      window.clearTimeout(adaptiveNoticeTimerRef.current);
      adaptiveNoticeTimerRef.current = null;
    }

    timer.pause();
  }, [stopAiPlayback, stopBrowserRecognition, stopMicCapture, stopWaveformLoop, timer]);

  // Reset cleanly when switching perspective to a new Voice practice session while mounted
  useEffect(() => {
    if (!initialPerspectiveSession) return;
    if (initialPerspectiveSession.id === sessionIdRef.current) return;

    evalControllersRef.current.forEach((ctrl) => ctrl.abort());
    evalControllersRef.current.clear();
    evaluatedIdsRef.current.clear();
    teardownSession();

    sessionIdRef.current = initialPerspectiveSession.id;
    const nextDifficulty = initialPerspectiveSession.currentDifficulty ?? config.difficulty;
    const nextHistory = initialPerspectiveSession.difficultyHistory ?? [];

    entriesRef.current = [];
    interimAiBufferRef.current = '';
    interimUserBufferRef.current = '';
    fallbackDraftBufferRef.current = '';
    activeDifficultyRef.current = nextDifficulty;
    difficultyHistoryRef.current = nextHistory;
    coachingReportRef.current = undefined;

    setConnectionState('disconnected');
    setPhase('idle');
    setCurrentRound(1);
    setEntries([]);
    setInterimUserText('');
    setInterimAiText('');
    setErrorBanner(null);
    setSavedNotice(null);
    setAdaptiveNotice(null);
    setFocusedEvalId(null);
    setIsPaused(false);
    setActiveDifficulty(nextDifficulty);
    setDifficultyHistory(nextHistory);
    setCoachingReport(undefined);
    if (
      initialPerspectiveSession.resolvedUserPosition &&
      initialPerspectiveSession.resolvedAiPosition
    ) {
      setUserPosition(initialPerspectiveSession.resolvedUserPosition);
      setAiPosition(initialPerspectiveSession.resolvedAiPosition);
    }
    timer.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPerspectiveSession?.id]);

  // Guaranteed hardware/socket/evaluation cleanup when leaving the Voice Arena
  useEffect(() => {
    return () => {
      evalControllersRef.current.forEach((ctrl) => ctrl.abort());
      evalControllersRef.current.clear();
      teardownSession();
      playerRef.current?.dispose();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep player gain synced with Speaker Mute button
  useEffect(() => {
    playerRef.current?.setMuted(isSpeakerMuted);
    if (isSpeakerMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [isSpeakerMuted]);

  const isAdaptiveEnabled = Boolean(config.adaptiveDifficulty);

  const evaluatedUserCount = useMemo(
    () => getEvaluatedUserEntries(entries).length,
    [entries]
  );

  const persistCurrentTranscript = useCallback(
    (
      completed: boolean,
      overrideEntries?: ArgumentEntry[],
      overrideDifficulty?: DebateDifficulty,
      overrideHistory?: DifficultyAdjustmentRecord[],
      overrideCoaching?: CoachingReport
    ) => {
      const list = overrideEntries ?? entriesRef.current;
      if (list.length === 0) return;
      const now = new Date().toISOString();
      const session: SavedDebateSession = {
        id: sessionIdRef.current,
        config: { ...config, mode: 'voice' },
        resolvedUserPosition: userPosition,
        resolvedAiPosition: aiPosition,
        entries: list,
        voiceNotes: '',
        roundsReached: roundRef.current,
        durationSeconds: timer.elapsedSeconds,
        status: completed ? 'completed' : 'in_progress',
        savedAt: now,
        updatedAt: now,
        completedAt: completed ? now : undefined,
        score: computeSessionAverageScore(list),
        adaptiveDifficulty: isAdaptiveEnabled,
        currentDifficulty: overrideDifficulty ?? activeDifficultyRef.current,
        difficultyHistory: overrideHistory ?? difficultyHistoryRef.current,
        coachingReport: overrideCoaching ?? coachingReportRef.current,
        isPerspectivePractice: initialPerspectiveSession?.isPerspectivePractice,
        perspectiveSourceSessionId: initialPerspectiveSession?.perspectiveSourceSessionId,
        perspectiveSourcePosition: initialPerspectiveSession?.perspectiveSourcePosition,
        perspectiveComparisonNote: initialPerspectiveSession?.perspectiveComparisonNote,
      };
      onSaveDraft(session);
      savedOnUnmountRef.current = true;
    },
    [
      aiPosition,
      config,
      initialPerspectiveSession?.isPerspectivePractice,
      initialPerspectiveSession?.perspectiveComparisonNote,
      initialPerspectiveSession?.perspectiveSourcePosition,
      initialPerspectiveSession?.perspectiveSourceSessionId,
      isAdaptiveEnabled,
      onSaveDraft,
      timer.elapsedSeconds,
      userPosition,
    ]
  );

  const handleVoiceCoachReportGenerated = useCallback(
    (report: CoachingReport) => {
      coachingReportRef.current = report;
      setCoachingReport(report);
      persistCurrentTranscript(
        phaseRef.current === 'completed',
        entriesRef.current,
        activeDifficultyRef.current,
        difficultyHistoryRef.current,
        report
      );
    },
    [persistCurrentTranscript]
  );

  const patchVoiceEntryEvaluation = useCallback(
    (
      entryId: string,
      patch: Partial<Pick<ArgumentEntry, 'evaluation' | 'evaluationStatus' | 'evaluationError'>>
    ) => {
      const updated = entriesRef.current.map((entry) =>
        entry.id === entryId ? { ...entry, ...patch } : entry
      );
      entriesRef.current = updated;
      setEntries(updated);
      persistCurrentTranscript(phaseRef.current === 'completed', updated);
    },
    [persistCurrentTranscript]
  );

  const triggerVoiceEvaluation = useCallback(
    (userEntry: ArgumentEntry, priorHistory: ArgumentEntry[]) => {
      if (evaluatedIdsRef.current.has(userEntry.id)) return;
      evaluatedIdsRef.current.add(userEntry.id);

      if (!isSubstantiveArgument(userEntry.content)) {
        patchVoiceEntryEvaluation(userEntry.id, {
          evaluationStatus: 'skipped',
          evaluationError: undefined,
        });
        return;
      }

      patchVoiceEntryEvaluation(userEntry.id, {
        evaluationStatus: 'pending',
        evaluationError: undefined,
      });

      const controller = new AbortController();
      evalControllersRef.current.set(userEntry.id, controller);
      const activeSessionId = sessionIdRef.current;

      const previousUserStatements = priorHistory
        .filter((entry) => entry.role === 'user')
        .map((entry) => ({
          round: entry.round,
          stage: entry.stage,
          content: entry.content,
        }));

      const latestOpponentStatement = [...priorHistory]
        .reverse()
        .find((entry) => entry.role === 'ai')?.content;

      void requestArgumentEvaluation(
        {
          entryId: userEntry.id,
          topic: config.topic.trim(),
          userPosition,
          currentRound: userEntry.round,
          totalRounds: config.rounds,
          userArgument: userEntry.content,
          previousUserStatements,
          latestOpponentStatement,
        },
        controller.signal
      )
        .then((response) => {
          if (sessionIdRef.current !== activeSessionId) return;
          if (response.skipped) {
            patchVoiceEntryEvaluation(userEntry.id, {
              evaluationStatus: 'skipped',
              evaluationError: undefined,
            });
            return;
          }
          patchVoiceEntryEvaluation(userEntry.id, {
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
          patchVoiceEntryEvaluation(userEntry.id, {
            evaluationStatus: 'error',
            evaluationError: message,
          });
        })
        .finally(() => {
          evalControllersRef.current.delete(userEntry.id);
        });
    },
    [config.rounds, config.topic, patchVoiceEntryEvaluation, userPosition]
  );

  const handleRetryVoiceEvaluation = useCallback(
    (entryId: string) => {
      const idx = entriesRef.current.findIndex((entry) => entry.id === entryId);
      if (idx === -1) return;
      const target = entriesRef.current[idx];
      if (target.role !== 'user') return;
      evaluatedIdsRef.current.delete(entryId);
      triggerVoiceEvaluation(target, entriesRef.current.slice(0, idx));
    },
    [triggerVoiceEvaluation]
  );

  const appendEntry = useCallback(
    (role: 'user' | 'ai', text: string, round: number, modelName?: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const priorHistory = entriesRef.current;
      const entry: ArgumentEntry = {
        id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role,
        round,
        stage: getRoundStageLabel(round, config.rounds),
        content: cleaned,
        wordCount: cleaned.split(/\s+/).length,
        createdAt: new Date().toISOString(),
        model: modelName,
      };
      const nextList = [...priorHistory, entry];
      entriesRef.current = nextList;
      setEntries(nextList);

      if (role === 'user') {
        triggerVoiceEvaluation(entry, priorHistory);
      }
    },
    [config.rounds, triggerVoiceEvaluation]
  );

  const startWaveformLoop = useCallback(() => {
    stopWaveformLoop();
    const loop = () => {
      if (pausedRef.current) {
        setAudioLevel(0);
        setWaveBars(new Array(WAVE_BAR_COUNT).fill(0));
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      if (phaseRef.current === 'speaking' && playerRef.current?.getIsPlaying()) {
        const { level, bars } = playerRef.current.readAnalyserLevels(WAVE_BAR_COUNT);
        setAudioLevel(micReactivityEnabled ? level : 0);
        setWaveBars(micReactivityEnabled ? bars : new Array(WAVE_BAR_COUNT).fill(0));
      } else if (
        phaseRef.current === 'listening' &&
        !micMutedRef.current &&
        micAnalyserRef.current &&
        micReactivityEnabled
      ) {
        micAnalyserRef.current.getByteFrequencyData(micFreqBufRef.current);
        const buf = micFreqBufRef.current;
        const step = Math.max(1, Math.floor(buf.length / WAVE_BAR_COUNT));
        const bars: number[] = [];
        let sum = 0;
        for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
          const idx = Math.min(buf.length - 1, i * step);
          const v = buf[idx] / 255;
          bars.push(v);
          sum += v;
        }
        setAudioLevel(Math.min(1, (sum / WAVE_BAR_COUNT) * 2.2));
        setWaveBars(bars);
      } else {
        setAudioLevel(0);
        setWaveBars(new Array(WAVE_BAR_COUNT).fill(0));
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [micReactivityEnabled, stopWaveformLoop]);

  const startMicrophoneCapture = useCallback(
    async (streamToLiveWs: boolean) => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser.');
      }

      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(preferredMicDeviceId ? { deviceId: { exact: preferredMicDeviceId } } : {}),
        },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      micAnalyserRef.current = analyser;
      micFreqBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      if (streamToLiveWs) {
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (event) => {
          if (micMutedRef.current || pausedRef.current) return;
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;

          const inputData = event.inputBuffer.getChannelData(0);
          // Optional soft noise gate keeps orb responsive strictly on real speech
          const rms = computeRmsLevel(inputData);
          if (rms > 0.004 || phaseRef.current === 'listening') {
            const base64 = float32ToPcm16Base64(inputData, inputCtx.sampleRate);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          }
        };
        source.connect(processor);
        processor.connect(inputCtx.destination);
      }
    },
    [preferredMicDeviceId]
  );

  const flushLiveTranscripts = useCallback(() => {
    const userText = interimUserBufferRef.current.trim();
    if (userText) {
      appendEntry('user', userText, roundRef.current);
      interimUserBufferRef.current = '';
      setInterimUserText('');
    }
    const aiText = interimAiBufferRef.current.trim();
    if (aiText) {
      appendEntry('ai', aiText, roundRef.current, 'gemini-4-live');
      interimAiBufferRef.current = '';
      setInterimAiText('');
    }
  }, [appendEntry]);

  // START: Native Gemini Live Real-Time Mode
  const startLiveSession = useCallback(async () => {
    teardownSession();
    setErrorBanner(null);
    setSavedNotice(null);
    setConnectionState('connecting');
    setPhase('thinking');
    setIsPaused(false);
    setIsMicMuted(false);

    if (!playerRef.current) {
      playerRef.current = new PcmStreamPlayer();
    }
    playerRef.current.setMuted(speakerMutedRef.current);
    playerRef.current.setOnDrain(() => {
      if (phaseRef.current === 'speaking' && !pausedRef.current) {
        setPhase('listening');
      }
    });
    await playerRef.current.prime();

    try {
      await startMicrophoneCapture(true);
    } catch {
      setConnectionState('error');
      setPhase('idle');
      setErrorBanner({
        message: 'Microphone permission was declined or no input device was detected.',
        suggestFallback: false,
      });
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/voice/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          config: {
            topic: config.topic.trim(),
            userPosition,
            difficulty: config.difficulty,
            personality: config.personality,
            totalRounds: config.rounds,
            contextNotes: config.contextNotes,
          },
        })
      );
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'ready') {
        setConnectionState('connected');
        setActiveVoiceName(typeof msg.voiceName === 'string' ? msg.voiceName : null);
        setPhase('listening');
        timer.start();
        startWaveformLoop();
        return;
      }

      if (type === 'user_transcript_interim' && typeof msg.text === 'string') {
        setInterimUserText(msg.text);
        return;
      }

      if (type === 'user_transcript' && typeof msg.text === 'string') {
        const chunk = msg.text.trim();
        if (chunk) {
          interimUserBufferRef.current = `${interimUserBufferRef.current} ${chunk}`.trim();
          setInterimUserText(interimUserBufferRef.current);
        }
        return;
      }

      if (type === 'ai_transcript' && typeof msg.text === 'string') {
        const chunk = msg.text;
        // Commit finished user utterance before AI begins speaking
        if (interimUserBufferRef.current.trim()) {
          appendEntry('user', interimUserBufferRef.current, roundRef.current);
          interimUserBufferRef.current = '';
          setInterimUserText('');
        }
        interimAiBufferRef.current = `${interimAiBufferRef.current}${chunk}`;
        setInterimAiText(interimAiBufferRef.current);
        return;
      }

      if (type === 'audio' && typeof msg.data === 'string') {
        if (!pausedRef.current) {
          if (phaseRef.current !== 'speaking') {
            setPhase('speaking');
          }
          playerRef.current?.enqueue(msg.data);
        }
        return;
      }

      if (type === 'interrupted') {
        playerRef.current?.stopAll();
        if (interimAiBufferRef.current.trim()) {
          appendEntry('ai', `${interimAiBufferRef.current.trim()} [interrupted]`, roundRef.current, 'gemini-4-live');
          interimAiBufferRef.current = '';
          setInterimAiText('');
        }
        if (!pausedRef.current) {
          setPhase('listening');
        }
        return;
      }

      if (type === 'turn_complete') {
        flushLiveTranscripts();
        if (!playerRef.current?.getIsPlaying() && !pausedRef.current) {
          setPhase('listening');
        }
        return;
      }

      if (type === 'difficulty_updated' && typeof msg.difficulty === 'string') {
        setAdaptiveNotice(
          `Opponent adjusted to ${formatDifficultyLabel(msg.difficulty)} for Round ${String(msg.round ?? roundRef.current)}.`
        );
        window.setTimeout(() => setAdaptiveNotice(null), 5000);
        return;
      }

      if (type === 'error') {
        const message = typeof msg.message === 'string' ? msg.message : 'Live voice connection error.';
        const suggestFallback = Boolean(msg.fallbackRecommended);
        setConnectionState('error');
        setPhase('idle');
        stopMicCapture();
        stopWaveformLoop();
        stopAiPlayback();
        timer.pause();
        setErrorBanner({ message, suggestFallback });
        return;
      }

      if (type === 'closed') {
        flushLiveTranscripts();
        if (phaseRef.current !== 'completed') {
          setConnectionState('disconnected');
          setPhase('idle');
        }
        stopMicCapture();
        stopWaveformLoop();
        timer.pause();
      }
    };

    ws.onerror = () => {
      setConnectionState('error');
      setPhase('idle');
      stopMicCapture();
      stopWaveformLoop();
      timer.pause();
      setErrorBanner({
        message: 'WebSocket connection to the live voice server failed. You can retry or switch to Browser Voice mode.',
        suggestFallback: true,
      });
    };
  }, [
    appendEntry,
    config.contextNotes,
    config.difficulty,
    config.personality,
    config.rounds,
    config.topic,
    flushLiveTranscripts,
    startMicrophoneCapture,
    startWaveformLoop,
    stopAiPlayback,
    stopMicCapture,
    stopWaveformLoop,
    teardownSession,
    timer,
    userPosition,
  ]);

  // Browser Fallback: speak AI response via window.speechSynthesis
  const speakFallbackText = useCallback(
    (text: string, onDone: () => void) => {
      if (speakerMutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onDone();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.onstart = () => setPhase('speaking');
      utterance.onend = () => onDone();
      utterance.onerror = () => onDone();
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  // Browser Fallback: send user transcript to working gemini-3.5-flash-lite endpoint
  const submitFallbackTurn = useCallback(
    async (spokenText: string) => {
      const cleaned = spokenText.trim();
      if (!cleaned || fallbackInFlightRef.current) return;

      fallbackInFlightRef.current = true;
      stopBrowserRecognition();
      setInterimUserText('');
      fallbackDraftBufferRef.current = '';
      setPhase('thinking');
      setErrorBanner(null);

      const round = roundRef.current;
      const userEntry: ArgumentEntry = {
        id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role: 'user',
        round,
        stage: getRoundStageLabel(round, config.rounds),
        content: cleaned,
        wordCount: cleaned.split(/\s+/).length,
        createdAt: new Date().toISOString(),
      };
      const priorHistory = entriesRef.current;
      const withUser = [...priorHistory, userEntry];
      entriesRef.current = withUser;
      setEntries(withUser);
      triggerVoiceEvaluation(userEntry, priorHistory);

      const controller = new AbortController();
      fallbackAbortRef.current = controller;

      try {
        const res = await requestAiDebateTurn(
          {
            topic: config.topic.trim(),
            userPosition,
            difficulty: activeDifficultyRef.current,
            personality: config.personality,
            currentRound: round,
            totalRounds: config.rounds,
            userArgument: cleaned,
            contextNotes: config.contextNotes,
            spokenMode: true,
            history: priorHistory.map((e) => ({
              role: e.role,
              round: e.round,
              stage: e.stage,
              content: e.content,
            })),
          },
          controller.signal
        );

        const aiEntry: ArgumentEntry = {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: 'ai',
          round,
          stage: res.stage,
          content: res.aiArgument.trim(),
          wordCount: res.aiArgument.trim().split(/\s+/).length,
          createdAt: res.generatedAt,
          model: res.model,
        };
        const updated = [...entriesRef.current, aiEntry];
        entriesRef.current = updated;
        setEntries(updated);

        const isDone = round >= config.rounds;
        persistCurrentTranscript(isDone, updated);

        speakFallbackText(aiEntry.content, () => {
          if (isDone) {
            setPhase('completed');
            timer.pause();
            stopMicCapture();
            stopWaveformLoop();
          } else if (!pausedRef.current) {
            const nextRound = Math.min(config.rounds, round + 1);
            setCurrentRound(nextRound);
            setPhase('listening');
          }
        });
      } catch (err) {
        if (err instanceof DebateApiError && err.code === 'ABORTED') return;
        setPhase('idle');
        setErrorBanner({
          message: err instanceof Error ? err.message : 'Could not generate AI voice reply.',
          suggestFallback: false,
        });
      } finally {
        fallbackInFlightRef.current = false;
        fallbackAbortRef.current = null;
      }
    },
    [
      config.contextNotes,
      config.difficulty,
      config.personality,
      config.rounds,
      config.topic,
      persistCurrentTranscript,
      speakFallbackText,
      stopBrowserRecognition,
      stopMicCapture,
      stopWaveformLoop,
      timer,
      triggerVoiceEvaluation,
      userPosition,
    ]
  );

  // START: Browser Speech Recognition + Text Engine + TTS Fallback Mode
  const startBrowserVoiceSession = useCallback(async () => {
    teardownSession();
    setErrorBanner(null);
    setSavedNotice(null);
    setIsPaused(false);
    setIsMicMuted(false);

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setConnectionState('error');
      setPhase('idle');
      setErrorBanner({
        message:
          'This browser does not support built-in Speech Recognition. Try Chrome/Edge, use Native Live mode, or switch to the Text Arena.',
        suggestFallback: false,
      });
      return;
    }

    try {
      await startMicrophoneCapture(false);
    } catch {
      setConnectionState('error');
      setPhase('idle');
      setErrorBanner({
        message: 'Microphone permission was declined or no input device was detected.',
        suggestFallback: false,
      });
      return;
    }

    const recognition = new SpeechCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    fallbackDraftBufferRef.current = '';

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript ?? '';
        if (event.results[i].isFinal) {
          fallbackDraftBufferRef.current = `${fallbackDraftBufferRef.current} ${transcript}`.trim();
        } else {
          interim += transcript;
        }
      }
      setInterimUserText(`${fallbackDraftBufferRef.current} ${interim}`.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === 'aborted' || event.error === 'no-speech') return;
      setErrorBanner({
        message: `Browser speech recognition issue (${event.error}). Press End Turn or retry.`,
        suggestFallback: false,
      });
    };

    recognition.onend = () => {
      // Keep listening cleanly if user is still in listening phase in fallback mode
      if (
        transportRef.current === 'browser' &&
        phaseRef.current === 'listening' &&
        !pausedRef.current &&
        !micMutedRef.current &&
        recognitionRef.current === recognition
      ) {
        try {
          recognition.start();
        } catch {
          // ignore already-started errors
        }
      }
    };

    recognitionRef.current = recognition;
    setConnectionState('fallback');
    setPhase('listening');
    timer.start();
    startWaveformLoop();

    try {
      recognition.start();
    } catch {
      // ignore if browser delays start
    }
  }, [startMicrophoneCapture, startWaveformLoop, teardownSession, timer]);

  const handleStart = () => {
    if (transport === 'live') {
      void startLiveSession();
    } else {
      void startBrowserVoiceSession();
    }
  };

  const handleSwitchTransport = (next: VoiceTransport) => {
    if (next === transport) return;
    teardownSession();
    setTransport(next);
    setConnectionState('disconnected');
    setPhase('idle');
    setErrorBanner(null);
    setInterimAiText('');
    setInterimUserText('');
  };

  const handleTogglePause = () => {
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    if (nextPaused) {
      timer.pause();
      stopAiPlayback();
      if (transport === 'browser') {
        try {
          recognitionRef.current?.stop();
        } catch {
          // ignore
        }
      }
      setPhase('paused');
    } else {
      timer.start();
      if (transport === 'browser' && recognitionRef.current && !isMicMuted) {
        try {
          recognitionRef.current.start();
        } catch {
          // ignore
        }
      }
      setPhase('listening');
    }
  };

  const handleToggleMicMute = () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (transport === 'browser' && recognitionRef.current) {
      try {
        if (nextMuted) {
          recognitionRef.current.stop();
        } else if (!isPaused && phase === 'listening') {
          recognitionRef.current.start();
        }
      } catch {
        // ignore
      }
    }
  };

  const handleInterruptAi = () => {
    stopAiPlayback();
    if (transport === 'live' && interimAiBufferRef.current.trim()) {
      appendEntry('ai', `${interimAiBufferRef.current.trim()} [interrupted]`, roundRef.current, 'gemini-4-live');
      interimAiBufferRef.current = '';
      setInterimAiText('');
    }
    if (phase === 'speaking' || phase === 'thinking') {
      setPhase('listening');
    }
  };

  const handleEndTurn = () => {
    if (transport === 'live') {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'end_turn' }));
        setPhase('thinking');
      }
    } else {
      const textToSend = (fallbackDraftBufferRef.current || interimUserText).trim();
      if (textToSend) {
        void submitFallbackTurn(textToSend);
      }
    }
  };

  const handleAdvanceRound = () => {
    if (currentRound >= config.rounds) return;
    flushLiveTranscripts();
    const nextRound = currentRound + 1;

    // Safe round-boundary adaptive difficulty update (never interrupts active speech)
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
      setAdaptiveNotice(adaptive.adjustment.reason);
      if (adaptiveNoticeTimerRef.current !== null) {
        window.clearTimeout(adaptiveNoticeTimerRef.current);
      }
      adaptiveNoticeTimerRef.current = window.setTimeout(() => {
        adaptiveNoticeTimerRef.current = null;
        setAdaptiveNotice(null);
      }, 6000);
    }

    setCurrentRound(nextRound);
    timer.reset();
    timer.start();
    if (transport === 'live' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'round_update',
          round: nextRound,
          ...(adaptive.adjustment ? { difficulty: nextDifficulty } : {}),
        })
      );
    }
    persistCurrentTranscript(false, entriesRef.current, nextDifficulty, nextHistory);
    if (transport === 'browser' && !isPaused && recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch {
        // ignore
      }
    }
    setPhase('listening');
  };

  const handleEndDebate = () => {
    flushLiveTranscripts();
    teardownSession();
    setConnectionState('disconnected');
    setPhase('completed');
    if (entriesRef.current.length > 0 || interimUserBufferRef.current.trim() || interimAiBufferRef.current.trim()) {
      persistCurrentTranscript(true);
      setSavedNotice('Voice debate transcript saved to Debate History.');
    }
  };

  const handleResetDebate = () => {
    evalControllersRef.current.forEach((ctrl) => ctrl.abort());
    evalControllersRef.current.clear();
    evaluatedIdsRef.current.clear();
    teardownSession();
    entriesRef.current = [];
    setEntries([]);
    setFocusedEvalId(null);
    setInterimAiText('');
    setInterimUserText('');
    interimAiBufferRef.current = '';
    interimUserBufferRef.current = '';
    fallbackDraftBufferRef.current = '';
    setCurrentRound(1);
    setActiveDifficulty(config.difficulty);
    setDifficultyHistory([]);
    setCoachingReport(undefined);
    setAdaptiveNotice(null);
    activeDifficultyRef.current = config.difficulty;
    difficultyHistoryRef.current = [];
    coachingReportRef.current = undefined;
    setConnectionState('disconnected');
    setPhase('idle');
    setErrorBanner(null);
    setSavedNotice(null);
    timer.reset();
    sessionIdRef.current = `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  };

  if (!hasMotion) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center animate-fade-up">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-8 text-center">
          <div className="flex justify-center mb-5">
            <AiOrb state="idle" size="sm" />
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mb-2">
            Voice Arena awaits a motion
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6">
            Configure a motion, your stance, AI opponent personality, difficulty, and round count before starting a voice debate.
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

  const isSessionActive =
    connectionState === 'connected' || connectionState === 'fallback' || connectionState === 'connecting';

  const orbState: OrbState =
    phase === 'paused'
      ? 'paused'
      : phase === 'speaking'
        ? 'speaking'
        : phase === 'listening'
          ? 'listening'
          : phase === 'thinking'
            ? 'thinking'
            : 'idle';

  const statusLabel =
    connectionState === 'connecting'
      ? 'Connecting to Gemini Live...'
      : connectionState === 'error'
        ? 'Connection error'
        : connectionState === 'connected'
          ? `Live · ${activeVoiceName ?? 'Native Audio'}`
          : connectionState === 'fallback'
            ? 'Browser Voice Mode'
            : phase === 'completed'
              ? 'Completed'
              : 'Disconnected';

  const phaseHeadline =
    phase === 'speaking'
      ? `${personalityLabel} is speaking`
      : phase === 'thinking'
        ? transport === 'live'
          ? 'Connecting & processing speech'
          : `${personalityLabel} is formulating response`
        : phase === 'listening'
          ? isMicMuted
            ? 'Microphone muted'
            : 'Listening — speak naturally'
          : phase === 'paused'
            ? 'Session paused'
            : phase === 'completed'
              ? 'Voice debate completed'
              : 'Ready to start voice debate';

  return (
    <div className="flex flex-col gap-5 animate-fade-up">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Main Orb & Control Stage */}
      <section className="lg:col-span-7 relative rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-gradient-to-b from-white via-[#F6F5FD] to-[#EFEFFB] dark:from-[#0E0E1A] dark:via-[#0B0B14] dark:to-[#08080F] p-5 sm:p-7 flex flex-col justify-between min-h-[600px] overflow-hidden">
        <div className="absolute inset-0 surface-grid opacity-45 pointer-events-none" aria-hidden="true" />

        {/* Stage Top Metadata & Transport Switch */}
        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => handleSwitchTransport('live')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  transport === 'live'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Native Live API
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTransport('browser')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  transport === 'browser'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Browser Voice
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span
                className={`font-medium ${
                  connectionState === 'connected'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : connectionState === 'fallback'
                      ? 'text-indigo-700 dark:text-indigo-300'
                      : connectionState === 'error'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {statusLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  teardownSession();
                  onNavigate(AppRoute.TextArena);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300/80 dark:border-white/[0.1] text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                Text Mode
              </button>
            </div>
          </div>

          <div className="pt-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1">
              {initialPerspectiveSession?.isPerspectivePractice && (
                <>
                  <span className="font-medium text-violet-600 dark:text-violet-300">
                    Opposite Perspective
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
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
                Round {currentRound} of {config.rounds}
              </span>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
              {config.topic}
            </h2>
            {initialPerspectiveSession?.perspectiveComparisonNote && (
              <p className="text-[11px] text-violet-700 dark:text-violet-300 mt-1">
                {initialPerspectiveSession.perspectiveComparisonNote}
              </p>
            )}
          </div>
        </div>

        {/* Central Animated AI Orb + Real Audio-Reactive Waveform */}
        <div className="relative z-10 flex flex-col items-center justify-center py-5 my-auto">
          <AiOrb state={orbState} audioLevel={audioLevel} size="lg" />

          <div className="mt-3 w-full max-w-xs">
            <AudioWaveform
              bars={waveBars}
              active={
                !isPaused &&
                ((phase === 'listening' && !isMicMuted) || phase === 'speaking') &&
                micReactivityEnabled
              }
              tone={phase === 'speaking' ? 'ai' : phase === 'listening' ? 'user' : 'idle'}
            />
          </div>

          <div className="mt-3 text-center max-w-md px-2">
            <p className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center justify-center gap-2">
              {phase === 'thinking' && <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />}
              {phaseHeadline}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {transport === 'live'
                ? 'Two-way real-time PCM audio via Gemini Live API (gemini-4-live). Speak naturally or interrupt anytime.'
                : 'Turn-based free fallback: browser Speech Recognition + Gemini (gemini-3.5-flash-lite) + browser Speech Synthesis.'}
            </p>
          </div>

          {errorBanner && (
            <div
              className="mt-4 w-full max-w-md rounded-xl border border-rose-500/35 bg-rose-50/90 dark:bg-rose-950/35 p-3.5 text-left space-y-2"
              role="alert"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <p className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                  {errorBanner.message}
                </p>
              </div>
              {errorBanner.suggestFallback && transport === 'live' && (
                <button
                  type="button"
                  onClick={() => handleSwitchTransport('browser')}
                  className="ml-6 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                >
                  Switch to Browser Voice Mode →
                </button>
              )}
            </div>
          )}

          {(adaptiveNotice || savedNotice) && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 text-center max-w-md">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {adaptiveNotice ?? savedNotice}
            </p>
          )}
        </div>

        {/* Control Dock */}
        <div className="relative z-10 space-y-3 pt-4 border-t border-slate-300/60 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {/* Timer */}
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-300/80 dark:border-white/[0.1] bg-white/80 dark:bg-[#11111D]/90 px-3.5 py-2">
              <span
                className={`font-mono text-sm font-semibold tabular-nums ${
                  timer.isFinished
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatDuration(timer.displaySeconds)}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {stageLabel}
              </span>
            </div>

            {!isSessionActive && phase !== 'completed' && (
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                {transport === 'live' ? 'Start Live Voice Debate' : 'Start Browser Voice'}
              </button>
            )}

            {isSessionActive && (
              <>
                <button
                  type="button"
                  onClick={handleToggleMicMute}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    isMicMuted
                      ? 'border-rose-500/45 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'border-slate-300/80 dark:border-white/[0.12] bg-white/75 dark:bg-[#11111D]/85 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {isMicMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>

                <button
                  type="button"
                  onClick={() => setIsSpeakerMuted((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    isSpeakerMuted
                      ? 'border-amber-500/45 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-300/80 dark:border-white/[0.12] bg-white/75 dark:bg-[#11111D]/85 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {isSpeakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {isSpeakerMuted ? 'Unmute Audio' : 'Mute Audio'}
                </button>

                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-300/80 dark:border-white/[0.12] bg-white/75 dark:bg-[#11111D]/85 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {isPaused ? 'Resume' : 'Pause'}
                </button>

                <button
                  type="button"
                  disabled={phase !== 'listening' || isPaused}
                  onClick={handleEndTurn}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  End Turn
                </button>

                <button
                  type="button"
                  disabled={phase !== 'speaking'}
                  onClick={handleInterruptAi}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-violet-400/50 bg-violet-500/10 text-violet-700 dark:text-violet-200 hover:bg-violet-500/20 disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Hand className="w-3.5 h-3.5" />
                  Interrupt AI
                </button>

                {currentRound < config.rounds && (
                  <button
                    type="button"
                    onClick={handleAdvanceRound}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-300/80 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Next Round
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleEndDebate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  End Debate
                </button>
              </>
            )}

            {phase === 'completed' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSwitchPerspective({
                      id: sessionIdRef.current,
                      config: { ...config, mode: 'voice' },
                      userPosition,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-indigo-500/35 bg-indigo-600/10 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600/20 transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Argue {formatPositionLabel(getOppositePosition(userPosition))}
                </button>
                <button
                  type="button"
                  onClick={handleResetDebate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  New Voice Session
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(AppRoute.History)}
                  className="px-4 py-2 rounded-xl text-xs font-medium border border-slate-300/80 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-white/60 dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  View History
                </button>
              </>
            )}
          </div>

          {transport === 'browser' && !speechRecSupported && (
            <p className="text-[11px] text-center text-amber-700 dark:text-amber-300">
              Your browser does not expose SpeechRecognition. Native Live API works across modern desktop/mobile browsers.
            </p>
          )}
        </div>
      </section>

      {/* Right Panel: Live Transcript */}
      <aside className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-5 sm:p-6 flex flex-col max-h-[680px]">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.06]">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Live Transcript
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Real-time speech capture and AI captions
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {entries.length} {entries.length === 1 ? 'turn' : 'turns'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-3 min-h-[260px]">
          {entries.length === 0 && !interimUserText && !interimAiText ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                No spoken turns yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
                Start the voice session and begin speaking. Live transcripts for both you and {personalityLabel} will stream here automatically.
              </p>
            </div>
          ) : (
            <>
              {entries.map((entry) => {
                const isAi = entry.role === 'ai';
                return (
                  <article
                    key={entry.id}
                    className={`rounded-xl border p-3.5 ${
                      isAi
                        ? 'border-indigo-500/25 dark:border-indigo-400/20 bg-indigo-50/45 dark:bg-indigo-950/20'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#131320]'
                    }`}
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span
                        className={`font-semibold ${
                          isAi
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {isAi ? `${personalityLabel} (AI)` : 'You'}
                      </span>{' '}
                      · R{entry.round}
                    </p>
                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {entry.content}
                    </p>
                    {!isAi && (
                      <InlineEvaluationBadge
                        entry={entry}
                        onInspect={() => {
                          setFocusedEvalId(entry.id);
                          window.setTimeout(() => {
                            document.getElementById('evaluation-panel')?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }, 60);
                        }}
                        onRetry={() => handleRetryVoiceEvaluation(entry.id)}
                      />
                    )}
                  </article>
                );
              })}

              {interimUserText && (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.15] p-3.5 bg-slate-50/50 dark:bg-white/[0.02]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    You (speaking...)
                  </p>
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {interimUserText}
                  </p>
                </div>
              )}

              {interimAiText && (
                <div className="rounded-xl border border-dashed border-indigo-400/45 p-3.5 bg-indigo-50/30 dark:bg-indigo-950/15">
                  <p className="text-[11px] text-indigo-600 dark:text-indigo-300 mb-1">
                    {personalityLabel} (speaking...)
                  </p>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {interimAiText}
                  </p>
                </div>
              )}
            </>
          )}
          <div ref={transcriptEndRef} />
        </div>

        <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex justify-between">
            <span>Active mode</span>
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              {transport === 'live'
                ? 'Native Live (gemini-4-live)'
                : 'Browser Voice (gemini-3.5-flash-lite)'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Audio format</span>
            <span className="font-mono tabular-nums">
              {transport === 'live' ? 'PCM 16kHz in / 24kHz out' : 'Web Speech + TTS'}
            </span>
          </div>
        </div>
      </aside>
    </div>

    <AdaptiveDifficultyIndicator
      enabled={isAdaptiveEnabled}
      initialDifficulty={config.difficulty}
      currentDifficulty={activeDifficulty}
      history={difficultyHistory}
      evaluatedCount={evaluatedUserCount}
      compact={phase !== 'completed'}
    />

    {phase === 'completed' && (
      <FinalDebateSummary
        topic={config.topic}
        userPosition={userPosition}
        entries={entries}
        adaptiveDifficulty={isAdaptiveEnabled}
        initialDifficulty={config.difficulty}
        currentDifficulty={activeDifficulty}
        difficultyHistory={difficultyHistory}
        coachingReport={coachingReport}
        isPerspectivePractice={initialPerspectiveSession?.isPerspectivePractice}
        perspectiveSourcePosition={initialPerspectiveSession?.perspectiveSourcePosition}
        onReportGenerated={handleVoiceCoachReportGenerated}
        onExportPdf={() =>
          exportDebateReportPdf({
            id: sessionIdRef.current,
            config: { ...config, mode: 'voice' },
            resolvedUserPosition: userPosition,
            resolvedAiPosition: aiPosition,
            entries: entriesRef.current,
            voiceNotes: '',
            roundsReached: roundRef.current,
            durationSeconds: timer.elapsedSeconds,
            status: 'completed',
            savedAt: initialPerspectiveSession?.savedAt ?? new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            score: computeSessionAverageScore(entriesRef.current),
            adaptiveDifficulty: isAdaptiveEnabled,
            currentDifficulty: activeDifficultyRef.current,
            difficultyHistory: difficultyHistoryRef.current,
            coachingReport: coachingReportRef.current,
            isPerspectivePractice: initialPerspectiveSession?.isPerspectivePractice,
            perspectiveSourceSessionId: initialPerspectiveSession?.perspectiveSourceSessionId,
            perspectiveSourcePosition: initialPerspectiveSession?.perspectiveSourcePosition,
            perspectiveComparisonNote: initialPerspectiveSession?.perspectiveComparisonNote,
          })
        }
        onSwitchPerspective={() =>
          onSwitchPerspective({
            id: sessionIdRef.current,
            config: { ...config, mode: 'voice' },
            userPosition,
          })
        }
      />
    )}

    <EvaluationPanel
      entries={entries}
      selectedEntryId={focusedEvalId}
      onSelectEntry={setFocusedEvalId}
      onRetryEntry={handleRetryVoiceEvaluation}
      defaultExpanded={true}
      title="Voice Argument Evaluation"
    />
    </div>
  );
}
