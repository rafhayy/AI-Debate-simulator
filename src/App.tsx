import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { AppShell } from './components/AppShell';
import { ConfigureView } from './components/ConfigureView';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { LandingPage } from './components/LandingPage';
import { SettingsView } from './components/SettingsView';
import { TextArenaView } from './components/TextArenaView';
import { VoiceArenaView } from './components/VoiceArenaView';
import {
  DEFAULT_DEBATE_CONFIG,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  formatPositionLabel,
  getOppositePosition,
  normalizeDifficulty,
  normalizePersonality,
} from './constants/debate';
import { useLocalStorage } from './hooks/useLocalStorage';
import {
  AppRoute,
  AppSettings,
  CoachingReport,
  DebateConfig,
  DebateMode,
  ResolvedPosition,
  SavedDebateSession,
} from './types/debate';

const VALID_ROUTES = new Set<string>(Object.values(AppRoute));

function getInitialRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  if (VALID_ROUTES.has(hash)) {
    return hash as AppRoute;
  }
  return AppRoute.Landing;
}

export default function App() {
  const [activeRoute, setActiveRoute] = useState<AppRoute>(getInitialRoute);
  const [rawSettings, setSettings, resetSettings] = useLocalStorage<AppSettings>(
    STORAGE_KEYS.settings,
    DEFAULT_SETTINGS
  );
  const [rawDraftConfig, setDraftConfig, resetDraftConfig] = useLocalStorage<DebateConfig>(
    STORAGE_KEYS.draftConfig,
    DEFAULT_DEBATE_CONFIG
  );
  const [rawSessions, setSessions, resetSessions] = useLocalStorage<SavedDebateSession[]>(
    STORAGE_KEYS.sessions,
    []
  );
  const [activeSessionId, setActiveSessionId, resetActiveSessionId] = useLocalStorage<string | null>(
    STORAGE_KEYS.activeSessionId,
    null
  );

  // Normalize settings & older localStorage shapes seamlessly
  const settings: AppSettings = useMemo(
    () => ({
      ...DEFAULT_SETTINGS,
      ...rawSettings,
      defaultDifficulty: normalizeDifficulty(rawSettings?.defaultDifficulty),
      defaultPersonality: normalizePersonality(rawSettings?.defaultPersonality),
    }),
    [rawSettings]
  );

  const draftConfig: DebateConfig = useMemo(
    () => ({
      ...DEFAULT_DEBATE_CONFIG,
      ...rawDraftConfig,
      difficulty: normalizeDifficulty(rawDraftConfig?.difficulty),
      personality: normalizePersonality(rawDraftConfig?.personality),
    }),
    [rawDraftConfig]
  );

  const sessions: SavedDebateSession[] = useMemo(
    () =>
      (Array.isArray(rawSessions) ? rawSessions : []).map((session) => ({
        ...session,
        config: {
          ...DEFAULT_DEBATE_CONFIG,
          ...session.config,
          difficulty: normalizeDifficulty(session.config?.difficulty),
          personality: normalizePersonality(session.config?.personality),
        },
        entries: (Array.isArray(session.entries) ? session.entries : []).map((entry) => ({
          ...entry,
          role: entry.role === 'ai' ? 'ai' : 'user',
        })),
      })),
    [rawSessions]
  );

  const activeSession = useMemo(
    () => (activeSessionId ? sessions.find((s) => s.id === activeSessionId) ?? null : null),
    [activeSessionId, sessions]
  );

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    settings.sidebarDefaultCollapsed
  );
  const [pendingPerspectiveSession, setPendingPerspectiveSession] =
    useState<SavedDebateSession | null>(null);

  // Sync URL hash for reliable back/forward navigation
  useEffect(() => {
    const onHashChange = () => {
      setActiveRoute(getInitialRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route: AppRoute) => {
    setActiveRoute(route);
    const nextHash = route === AppRoute.Landing ? '' : `#/${route}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash || window.location.pathname);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Apply Dark / Light / System theme immediately to <html>
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', isDark);
    };

    applyTheme();
    if (settings.theme === 'system') {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
  }, [settings.theme]);

  // Apply reduced motion toggle class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
  }, [settings.reducedMotion]);

  const handleResetConfig = useCallback(() => {
    setDraftConfig({
      ...DEFAULT_DEBATE_CONFIG,
      difficulty: settings.defaultDifficulty,
      adaptiveDifficulty: Boolean(settings.defaultAdaptiveDifficulty),
      personality: settings.defaultPersonality,
      rounds: settings.defaultRounds,
      mode: settings.defaultMode,
      turnTimerSeconds: settings.defaultTurnTimerSeconds,
    });
  }, [
    setDraftConfig,
    settings.defaultAdaptiveDifficulty,
    settings.defaultDifficulty,
    settings.defaultPersonality,
    settings.defaultMode,
    settings.defaultRounds,
    settings.defaultTurnTimerSeconds,
  ]);

  const handleLaunchArena = useCallback(
    (config: DebateConfig) => {
      setDraftConfig(config);
      setPendingPerspectiveSession(null);
      if (config.mode === 'text') {
        resetActiveSessionId();
        navigate(AppRoute.TextArena);
      } else {
        navigate(AppRoute.VoiceArena);
      }
    },
    [navigate, resetActiveSessionId, setDraftConfig]
  );

  const handleQuickStartMode = useCallback(
    (mode: DebateMode) => {
      setDraftConfig((prev) => ({ ...prev, mode }));
      navigate(AppRoute.Configure);
    },
    [navigate, setDraftConfig]
  );

  const handleUpsertSession = useCallback(
    (session: SavedDebateSession) => {
      setPendingPerspectiveSession((prev) => (prev?.id === session.id ? null : prev));
      setActiveSessionId(session.id);
      setSessions((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const exists = list.some((item) => item.id === session.id);
        if (exists) {
          return list.map((item) => (item.id === session.id ? session : item));
        }
        return [session, ...list];
      });
    },
    [setActiveSessionId, setSessions]
  );

  const handleSaveVoiceDraft = useCallback(
    (session: SavedDebateSession) => {
      setPendingPerspectiveSession((prev) => (prev?.id === session.id ? null : prev));
      setSessions((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const exists = list.some((item) => item.id === session.id);
        if (exists) {
          return list.map((item) => (item.id === session.id ? session : item));
        }
        return [session, ...list];
      });
    },
    [setSessions]
  );

  const handleResumeSession = useCallback(
    (session: SavedDebateSession) => {
      setPendingPerspectiveSession(null);
      setDraftConfig(session.config);
      setActiveSessionId(session.id);
      navigate(AppRoute.TextArena);
    },
    [navigate, setActiveSessionId, setDraftConfig]
  );

  const handleSwitchPerspective = useCallback(
    (source: {
      id: string;
      config: DebateConfig;
      userPosition: ResolvedPosition;
    }) => {
      const oppositeUserPosition = getOppositePosition(source.userPosition);
      const oppositeAiPosition = source.userPosition;
      const now = new Date().toISOString();

      const perspectiveConfig: DebateConfig = {
        ...source.config,
        position: oppositeUserPosition,
        difficulty: normalizeDifficulty(source.config.difficulty),
        personality: normalizePersonality(source.config.personality),
      };

      const prefix = source.config.mode === 'voice' ? 'voice_persp' : 'persp';
      const newSession: SavedDebateSession = {
        id: `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        config: perspectiveConfig,
        resolvedUserPosition: oppositeUserPosition,
        resolvedAiPosition: oppositeAiPosition,
        entries: [],
        voiceNotes: '',
        roundsReached: 1,
        durationSeconds: 0,
        status: 'in_progress',
        savedAt: now,
        updatedAt: now,
        score: null,
        adaptiveDifficulty: Boolean(source.config.adaptiveDifficulty),
        currentDifficulty: perspectiveConfig.difficulty,
        difficultyHistory: [],
        isPerspectivePractice: true,
        perspectiveSourceSessionId: source.id,
        perspectiveSourcePosition: source.userPosition,
        perspectiveComparisonNote: `Perspective switching practice: originally argued ${formatPositionLabel(source.userPosition)}, now defending ${formatPositionLabel(oppositeUserPosition)} on the same motion.`,
      };

      setDraftConfig(perspectiveConfig);
      resetActiveSessionId();
      setPendingPerspectiveSession(newSession);
      navigate(perspectiveConfig.mode === 'voice' ? AppRoute.VoiceArena : AppRoute.TextArena);
    },
    [navigate, resetActiveSessionId, setDraftConfig]
  );

  const handleUpdateSessionCoachReport = useCallback(
    (sessionId: string, report: CoachingReport) => {
      setSessions((prev) =>
        (Array.isArray(prev) ? prev : []).map((item) =>
          item.id === sessionId
            ? { ...item, coachingReport: report, updatedAt: new Date().toISOString() }
            : item
        )
      );
    },
    [setSessions]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => (Array.isArray(prev) ? prev.filter((item) => item.id !== id) : []));
      if (activeSessionId === id) {
        resetActiveSessionId();
      }
    },
    [activeSessionId, resetActiveSessionId, setSessions]
  );

  const handleImportSessions = useCallback(
    (imported: SavedDebateSession[]): number => {
      let added = 0;
      setSessions((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const existingIds = new Set(list.map((s) => s.id));
        const fresh = imported.filter((s) => !existingIds.has(s.id));
        added = fresh.length;
        if (fresh.length === 0) return list;
        return [...fresh, ...list].sort(
          (a, b) =>
            new Date(b.updatedAt ?? b.savedAt).getTime() -
            new Date(a.updatedAt ?? a.savedAt).getTime()
        );
      });
      return added;
    },
    [setSessions]
  );

  const handleClearAllData = useCallback(() => {
    resetSettings();
    resetDraftConfig();
    resetSessions();
    resetActiveSessionId();
    setPendingPerspectiveSession(null);
    setSidebarCollapsed(false);
  }, [resetActiveSessionId, resetDraftConfig, resetSessions, resetSettings]);

  if (activeRoute === AppRoute.Landing) {
    return <LandingPage onNavigate={navigate} />;
  }

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={navigate}
      collapsed={sidebarCollapsed}
      onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      theme={settings.theme}
    >
      {activeRoute === AppRoute.Dashboard && (
        <DashboardView
          sessions={sessions}
          activeConfig={draftConfig}
          onNavigate={navigate}
          onQuickStartMode={handleQuickStartMode}
        />
      )}

      {activeRoute === AppRoute.Configure && (
        <ConfigureView
          config={draftConfig}
          onChangeConfig={setDraftConfig}
          onResetConfig={handleResetConfig}
          onLaunchArena={handleLaunchArena}
          onNavigate={navigate}
        />
      )}

      {activeRoute === AppRoute.TextArena && (
        <TextArenaView
          config={draftConfig}
          activeSession={
            activeSession ??
            (pendingPerspectiveSession?.config.mode === 'text' ? pendingPerspectiveSession : null)
          }
          onNavigate={navigate}
          onUpsertSession={handleUpsertSession}
          onResetActiveSession={() => {
            setPendingPerspectiveSession(null);
            resetActiveSessionId();
          }}
          onSwitchPerspective={handleSwitchPerspective}
        />
      )}

      {activeRoute === AppRoute.VoiceArena && (
        <VoiceArenaView
          config={draftConfig}
          initialPerspectiveSession={
            pendingPerspectiveSession?.config.mode === 'voice' ? pendingPerspectiveSession : null
          }
          micReactivityEnabled={settings.micReactivityEnabled}
          preferredMicDeviceId={settings.preferredMicDeviceId}
          onNavigate={navigate}
          onSaveDraft={handleSaveVoiceDraft}
          onSwitchPerspective={handleSwitchPerspective}
        />
      )}

      {activeRoute === AppRoute.Analytics && (
        <AnalyticsView sessions={sessions} onNavigate={navigate} />
      )}

      {activeRoute === AppRoute.History && (
        <HistoryView
          sessions={sessions}
          onDeleteSession={handleDeleteSession}
          onResumeSession={handleResumeSession}
          onSwitchPerspective={handleSwitchPerspective}
          onUpdateCoachReport={handleUpdateSessionCoachReport}
          onNavigate={navigate}
        />
      )}

      {activeRoute === AppRoute.Settings && (
        <SettingsView
          settings={settings}
          sessions={sessions}
          onChangeSettings={setSettings}
          onImportSessions={handleImportSessions}
          onClearAllData={handleClearAllData}
        />
      )}
    </AppShell>
  );
}
