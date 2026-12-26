import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Download, FileDown, Loader2, Monitor, Moon, Sun, Trash2, Upload } from 'lucide-react';
import { DIFFICULTY_OPTIONS, PERSONALITY_OPTIONS, ROUND_OPTIONS, TIMER_OPTIONS } from '../constants/debate';
import {
  AppSettings,
  DebateDifficulty,
  DebateMode,
  DebatePersonality,
  SavedDebateSession,
  ThemeMode,
  TurnTimerSeconds,
} from '../types/debate';
import { exportOverallAnalyticsPdf } from '../utils/pdfExport';

interface SettingsViewProps {
  settings: AppSettings;
  sessions: SavedDebateSession[];
  onChangeSettings: (next: AppSettings) => void;
  onImportSessions: (imported: SavedDebateSession[]) => number;
  onClearAllData: () => void;
}

const THEME_OPTIONS: {
  value: ThemeMode;
  label: string;
  description: string;
  icon: typeof Moon;
}[] = [
  {
    value: 'dark',
    label: 'Dark',
    description: 'Deep obsidian canvas with subtle indigo-violet accents.',
    icon: Moon,
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Crisp high-contrast light slate surface for bright rooms.',
    icon: Sun,
  },
  {
    value: 'system',
    label: 'System',
    description: 'Automatically matches your operating system theme.',
    icon: Monitor,
  },
];

export function SettingsView({
  settings,
  sessions,
  onChangeSettings,
  onImportSessions,
  onClearAllData,
}: SettingsViewProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceMessage, setDeviceMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const flashNotice = (message: string, isError = false) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    if (isError) {
      setStatusError(message);
      setStatusNotice(null);
    } else {
      setStatusNotice(message);
      setStatusError(null);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setStatusNotice(null);
      setStatusError(null);
    }, 4500);
  };

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
  };

  const handleLoadAudioDevices = async () => {
    setDeviceMessage(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      setDeviceMessage('Audio device enumeration is not supported in this browser.');
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === 'audioinput');
      setDevices(inputs);
      if (inputs.length === 0) {
        setDeviceMessage('No microphone input devices detected.');
      } else if (inputs.every((d) => !d.label)) {
        setDeviceMessage('Enable microphone access inside the Voice Arena to reveal device labels.');
      }
    } catch {
      setDeviceMessage('Could not inspect audio input devices.');
    }
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'DebateArena AI',
      settings,
      sessions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `debatearena-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    flashNotice('Exported local settings and debate history as JSON.');
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const fileName = await exportOverallAnalyticsPdf({
        sessions,
        timeframeLabel: 'All Time',
        modeFilterLabel: 'All Modes',
        difficultyFilterLabel: 'All Difficulties',
      });
      flashNotice(`Downloaded ${fileName}.`);
    } catch {
      flashNotice('Could not generate overall PDF report.', true);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleImportJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as { sessions?: unknown; settings?: unknown };
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.sessions)
          ? parsed.sessions
          : null;
      if (!list) {
        flashNotice('Invalid backup file: expected a DebateArena JSON export.', true);
        return;
      }
      const validSessions = list.filter(
        (item): item is SavedDebateSession =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as SavedDebateSession).id === 'string' &&
              (item as SavedDebateSession).config &&
              typeof (item as SavedDebateSession).config.topic === 'string' &&
              Array.isArray((item as SavedDebateSession).entries)
          )
      );
      if (validSessions.length === 0) {
        flashNotice('No valid debate sessions found in that JSON file.', true);
        return;
      }
      const addedCount = onImportSessions(validSessions);
      flashNotice(
        addedCount > 0
          ? `Imported ${addedCount} ${addedCount === 1 ? 'session' : 'sessions'} into local history.`
          : 'All valid sessions in that backup already exist locally.'
      );
    } catch {
      flashNotice('Could not parse JSON backup file.', true);
    }
  };

  return (
    <div className="max-w-4xl space-y-8 animate-fade-up">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h2>
        <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-1.5">
          Customize your workspace appearance, debate defaults, audio reactivity, and local browser data.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-6">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Appearance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Switch between dark and light themes instantly across all pages.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = settings.theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => update('theme', option.value)}
                className={`text-left rounded-xl border p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                    : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
                aria-pressed={active}
              >
                <Icon
                  className={`w-5 h-5 mb-3 ${
                    active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <p
                  className={`text-sm font-semibold ${
                    active ? 'text-indigo-700 dark:text-indigo-200' : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {option.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06] divide-y divide-slate-200/60 dark:divide-white/[0.05]">
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Reduced Motion
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pause ambient AI orb rotation and gentle fade animations.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.reducedMotion}
              onClick={() => update('reducedMotion', !settings.reducedMotion)}
              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                settings.reducedMotion ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/[0.15]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform duration-150 ${
                  settings.reducedMotion ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="py-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Collapse Sidebar by Default
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Start desktop sessions with the compact icon navigation rail.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.sidebarDefaultCollapsed}
              onClick={() => update('sidebarDefaultCollapsed', !settings.sidebarDefaultCollapsed)}
              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                settings.sidebarDefaultCollapsed ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/[0.15]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform duration-150 ${
                  settings.sidebarDefaultCollapsed ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Debate Defaults */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Default Debate Format
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Applied whenever you reset or start a fresh debate configuration.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="default-mode"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Mode
            </label>
            <select
              id="default-mode"
              value={settings.defaultMode}
              onChange={(e) => update('defaultMode', e.target.value as DebateMode)}
              className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="text">Text Debate</option>
              <option value="voice">Voice Debate</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="default-difficulty"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Difficulty
            </label>
            <select
              id="default-difficulty"
              value={settings.defaultDifficulty}
              onChange={(e) => update('defaultDifficulty', e.target.value as DebateDifficulty)}
              className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="default-personality"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default AI Opponent
            </label>
            <select
              id="default-personality"
              value={settings.defaultPersonality}
              onChange={(e) => update('defaultPersonality', e.target.value as DebatePersonality)}
              className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {PERSONALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="default-rounds"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Rounds
            </label>
            <select
              id="default-rounds"
              value={settings.defaultRounds}
              onChange={(e) => update('defaultRounds', Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {ROUND_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? 'round' : 'rounds'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="default-timer"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Turn Timer
            </label>
            <select
              id="default-timer"
              value={settings.defaultTurnTimerSeconds}
              onChange={(e) =>
                update('defaultTurnTimerSeconds', Number(e.target.value) as TurnTimerSeconds)
              }
              className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {TIMER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Enable Adaptive Difficulty by Default
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automatically toggle adaptive difficulty on when resetting to your default debate format.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.defaultAdaptiveDifficulty)}
            onClick={() => update('defaultAdaptiveDifficulty', !settings.defaultAdaptiveDifficulty)}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              settings.defaultAdaptiveDifficulty ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/[0.15]'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform duration-150 ${
                settings.defaultAdaptiveDifficulty ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Audio */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Voice & Audio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configure microphone reactivity for the Voice Arena orb using native browser audio APIs.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 py-1">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Live Orb Reactivity
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pulse the orb core in response to real microphone volume while unmuted.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.micReactivityEnabled}
            onClick={() => update('micReactivityEnabled', !settings.micReactivityEnabled)}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              settings.micReactivityEnabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/[0.15]'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform duration-150 ${
                settings.micReactivityEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="preferred-mic"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Preferred Input Device
            </label>
            <button
              type="button"
              onClick={handleLoadAudioDevices}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
            >
              Scan microphones
            </button>
          </div>
          <select
            id="preferred-mic"
            value={settings.preferredMicDeviceId}
            onChange={(e) => update('preferredMicDeviceId', e.target.value)}
            className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">System Default Microphone</option>
            {devices.map((device, index) => (
              <option key={device.deviceId || index} value={device.deviceId}>
                {device.label || `Microphone ${index + 1}`}
              </option>
            ))}
          </select>
          {deviceMessage && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{deviceMessage}</p>
          )}
        </div>
      </section>

      {/* Local Data */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Local Storage & Privacy
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            All preferences and saved practice drafts stay inside your browser storage. Currently storing{' '}
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {sessions.length}
            </span>{' '}
            saved {sessions.length === 1 ? 'draft' : 'drafts'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={isExportingPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isExportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Export Overall PDF
          </button>

          <button
            type="button"
            onClick={handleExportData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportJson(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>

          {confirmClear ? (
            <div className="inline-flex items-center gap-3 px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs">
              <span className="text-rose-700 dark:text-rose-300 font-medium">
                Clear all local data?
              </span>
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                  flashNotice('Local workspace data cleared.');
                }}
                className="font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-300/70 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Local Data
            </button>
          )}
        </div>

        {statusNotice && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{statusNotice}</p>
        )}
        {statusError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
            {statusError}
          </p>
        )}
      </section>
    </div>
  );
}
