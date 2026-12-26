import { useState } from 'react';
import { ArrowRight, Gauge, MessageSquareText, Mic, RotateCcw } from 'lucide-react';
import {
  DIFFICULTY_OPTIONS,
  PERSONALITY_OPTIONS,
  POSITION_OPTIONS,
  ROUND_OPTIONS,
  SUGGESTED_MOTIONS,
  TIMER_OPTIONS,
  formatDifficultyLabel,
  formatPersonalityLabel,
  formatPositionLabel,
} from '../constants/debate';
import { ADAPTIVE_SCORE_BANDS } from '../utils/adaptiveDifficulty';
import { AppRoute, DebateConfig, TurnTimerSeconds } from '../types/debate';

interface ConfigureViewProps {
  config: DebateConfig;
  onChangeConfig: (next: DebateConfig) => void;
  onResetConfig: () => void;
  onLaunchArena: (config: DebateConfig) => void;
  onNavigate: (route: AppRoute) => void;
}

export function ConfigureView({
  config,
  onChangeConfig,
  onResetConfig,
  onLaunchArena,
}: ConfigureViewProps) {
  const [topicError, setTopicError] = useState('');

  const updateField = <K extends keyof DebateConfig>(field: K, value: DebateConfig[K]) => {
    if (field === 'topic' && topicError) {
      setTopicError('');
    }
    onChangeConfig({ ...config, [field]: value });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (config.topic.trim().length < 6) {
      setTopicError('Enter a debate motion or topic of at least 6 characters.');
      return;
    }
    onLaunchArena({ ...config, topic: config.topic.trim() });
  };

  const activeTimerLabel =
    TIMER_OPTIONS.find((item) => item.value === config.turnTimerSeconds)?.label ?? 'Untimed';

  const aiSideLabel =
    config.position === 'for'
      ? 'Against'
      : config.position === 'against'
        ? 'For'
        : 'Opposite (Auto)';

  return (
    <form onSubmit={handleSubmit} className="space-y-8 animate-fade-up" noValidate>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Configure Debate
          </h2>
          <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-1.5">
            Set the motion, your stance, AI opponent personality, difficulty tier, and round structure before entering the arena.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTopicError('');
            onResetConfig();
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Form controls */}
        <div className="lg:col-span-8 space-y-6">
          {/* Topic Section */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-5">
            <div>
              <label
                htmlFor="debate-topic"
                className="block font-display text-sm font-semibold text-slate-900 dark:text-white mb-1.5"
              >
                01. Debate Topic or Motion
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Write a clear proposition that can be argued from either side.
              </p>
              <textarea
                id="debate-topic"
                rows={3}
                value={config.topic}
                onChange={(e) => updateField('topic', e.target.value)}
                placeholder="e.g., Universities should replace timed closed-book exams with oral defense assessments."
                className={`w-full rounded-xl border bg-slate-50 dark:bg-[#0A0A12] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none transition-colors ${
                  topicError
                    ? 'border-rose-500/80 dark:border-rose-400/70'
                    : 'border-slate-300/90 dark:border-white/[0.1]'
                }`}
              />
              {topicError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{topicError}</p>
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                Or select a starter motion:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SUGGESTED_MOTIONS.map((item) => {
                  const isSelected = config.topic.trim() === item.motion;
                  return (
                    <button
                      key={item.motion}
                      type="button"
                      onClick={() => updateField('topic', item.motion)}
                      className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                          : 'border-slate-200 dark:border-white/[0.08] hover:border-indigo-400/60 dark:hover:border-indigo-400/35 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="block text-[11px] font-medium text-indigo-600 dark:text-indigo-300 mb-0.5">
                        {item.category}
                      </span>
                      <span className="block text-xs leading-snug text-slate-700 dark:text-slate-300 line-clamp-2">
                        {item.motion}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Position & Mode */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-6">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                02. Your Position
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                The AI opponent is automatically assigned the strict opposite position.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {POSITION_OPTIONS.map((option) => {
                  const active = config.position === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => updateField('position', option.value)}
                      className={`text-left rounded-xl border p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        active
                          ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                          : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                      aria-pressed={active}
                    >
                      <p
                        className={`text-sm font-semibold mb-1 ${
                          active
                            ? 'text-indigo-700 dark:text-indigo-200'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {option.label}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                03. AI Opponent Personality
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Select how your Gemini AI opponent frames arguments, probes assumptions, and challenges evidence.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PERSONALITY_OPTIONS.map((persona) => {
                  const active = config.personality === persona.value;
                  return (
                    <button
                      key={persona.value}
                      type="button"
                      onClick={() => updateField('personality', persona.value)}
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        active
                          ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                          : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                      aria-pressed={active}
                    >
                      <p
                        className={`text-sm font-semibold ${
                          active
                            ? 'text-indigo-700 dark:text-indigo-200'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {persona.label}
                      </p>
                      <p className="text-[11px] font-medium text-indigo-600/85 dark:text-indigo-300/90 mt-0.5 mb-1.5">
                        {persona.tagline}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {persona.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                04. Debate Mode
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Choose between structured written debates or real-time two-way spoken debates with Gemini Live.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => updateField('mode', 'text')}
                  className={`text-left rounded-xl border p-4 flex items-start gap-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    config.mode === 'text'
                      ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                      : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                  aria-pressed={config.mode === 'text'}
                >
                  <MessageSquareText
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      config.mode === 'text'
                        ? 'text-indigo-600 dark:text-indigo-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        config.mode === 'text'
                          ? 'text-indigo-700 dark:text-indigo-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      Text Debate
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Live multi-round Gemini counterarguments with full context and local saving.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updateField('mode', 'voice')}
                  className={`text-left rounded-xl border p-4 flex items-start gap-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    config.mode === 'voice'
                      ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                      : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                  aria-pressed={config.mode === 'voice'}
                >
                  <Mic
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      config.mode === 'voice'
                        ? 'text-indigo-600 dark:text-indigo-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        config.mode === 'voice'
                          ? 'text-indigo-700 dark:text-indigo-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      Voice Debate
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Real-time two-way native audio via Gemini Live API with free browser voice fallback.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </section>

          {/* Difficulty, Rounds, Timer */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-6">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                05. Difficulty Level
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Controls the AI opponent’s analytical depth, counterargument rigor, and reasoning effort.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DIFFICULTY_OPTIONS.map((option) => {
                  const active = config.difficulty === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => updateField('difficulty', option.value)}
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        active
                          ? 'border-indigo-500 bg-indigo-600/10 dark:bg-indigo-500/15'
                          : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                      aria-pressed={active}
                    >
                      <p
                        className={`text-sm font-semibold ${
                          active
                            ? 'text-indigo-700 dark:text-indigo-200'
                            : 'text-slate-900 dark:text-slate-100'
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

              {/* Adaptive Difficulty Toggle */}
              <div className="mt-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0B13] p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-300 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Adaptive Difficulty
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {config.adaptiveDifficulty
                          ? 'Adjusts the opponent by at most one level per round using the average of your latest two evaluated substantive arguments.'
                          : 'Manual difficulty is locked. Enable to let real argument scores adjust opponent rigor automatically at round boundaries.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(config.adaptiveDifficulty)}
                    aria-label="Toggle adaptive difficulty"
                    onClick={() => updateField('adaptiveDifficulty', !config.adaptiveDifficulty)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0B13] ${
                      config.adaptiveDifficulty
                        ? 'bg-indigo-600'
                        : 'bg-slate-300 dark:bg-white/[0.15]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                        config.adaptiveDifficulty ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {ADAPTIVE_SCORE_BANDS.map((band, index) => (
                    <span key={band.difficulty} className="inline-flex items-center gap-2">
                      {index > 0 && <span aria-hidden="true">·</span>}
                      <span
                        className={
                          config.adaptiveDifficulty
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {band.range} {band.label}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2.5">
                  06. Number of Rounds
                </h3>
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0A0A12] border border-slate-200/80 dark:border-white/[0.06]">
                  {ROUND_OPTIONS.map((num) => {
                    const active = config.rounds === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => updateField('rounds', num)}
                        className={`flex-1 py-2 rounded-lg text-sm font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-indigo-600 text-indigo-700 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                        aria-pressed={active}
                      >
                        {num}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                  {config.rounds === 1
                    ? 'Single exchange (opening + AI counter-case)'
                    : `Includes opening, ${config.rounds > 2 ? 'rebuttals, ' : ''}and closing summary`}
                </p>
              </div>

              <div>
                <label
                  htmlFor="turn-timer"
                  className="block font-display text-sm font-semibold text-slate-900 dark:text-white mb-2.5"
                >
                  07. Turn Time Limit
                </label>
                <select
                  id="turn-timer"
                  value={config.turnTimerSeconds}
                  onChange={(e) =>
                    updateField('turnTimerSeconds', Number(e.target.value) as TurnTimerSeconds)
                  }
                  className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {TIMER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                  {config.turnTimerSeconds === 0
                    ? 'Runs as an open-ended elapsed stopwatch'
                    : 'Counts down per round inside the arena'}
                </p>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.06]">
              <label
                htmlFor="context-notes"
                className="block font-display text-sm font-semibold text-slate-900 dark:text-white mb-1"
              >
                Optional Framing Notes
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Scope constraints or definitions passed directly into the AI opponent’s context.
              </p>
              <textarea
                id="context-notes"
                rows={2}
                value={config.contextNotes}
                onChange={(e) => updateField('contextNotes', e.target.value)}
                placeholder="Optional framing, definitions, or geographic/policy scope..."
                className="w-full rounded-xl border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0A0A12] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              />
            </div>
          </section>
        </div>

        {/* Right column: Live Configuration Summary */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-6 space-y-6">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Session Summary
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Review your setup before starting the debate.
            </p>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Motion</p>
              <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                {config.topic.trim() || 'No motion entered yet'}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.06] divide-y divide-slate-200/60 dark:divide-white/[0.05]">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Your Side</span>
                <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {formatPositionLabel(config.position)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">AI Opponent Side</span>
                <span className="text-xs font-medium text-indigo-600 dark:text-indigo-300">
                  {aiSideLabel}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">AI Personality</span>
                <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {formatPersonalityLabel(config.personality)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Difficulty</span>
                <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {formatDifficultyLabel(config.difficulty)}
                  {config.adaptiveDifficulty ? ' · Adaptive' : ''}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Mode</span>
                <span className="text-xs font-medium text-slate-900 dark:text-slate-100 capitalize">
                  {config.mode} Debate
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Rounds</span>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {config.rounds} {config.rounds === 1 ? 'round' : 'rounds'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Turn Timer</span>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {activeTimerLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer"
            >
              Start {config.mode === 'voice' ? 'Voice Session' : 'Text Debate'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 text-center">
              {config.mode === 'text'
                ? 'Powered by Gemini (gemini-3.5-flash-lite) on the server. Conversations save locally in your browser.'
                : 'Uses Gemini Live API (gemini-4-live) for real-time two-way audio, with a free browser voice fallback.'}
            </p>
          </div>
        </aside>
      </div>
    </form>
  );
}
