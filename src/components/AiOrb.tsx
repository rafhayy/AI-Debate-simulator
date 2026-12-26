import { CSSProperties, useId } from 'react';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'awaiting';

interface AiOrbProps {
  state?: OrbState;
  /** Normalized audio amplitude between 0 and 1 from real mic or AI playback analysis */
  audioLevel?: number;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: { container: 'w-40 h-40', core: 'w-20 h-20' },
  md: { container: 'w-56 h-56', core: 'w-28 h-28' },
  lg: { container: 'w-64 h-64 sm:w-72 sm:h-72', core: 'w-32 h-32 sm:w-36 sm:h-36' },
};

export function AiOrb({ state = 'idle', audioLevel = 0, size = 'lg' }: AiOrbProps) {
  const uid = useId().replace(/:/g, '');
  const primaryArcId = `orbArcPrimary-${uid}`;
  const secondaryArcId = `orbArcSecondary-${uid}`;
  const clampedLevel = Math.min(1, Math.max(0, audioLevel));
  const dynamicScale =
    state === 'speaking'
      ? 1 + clampedLevel * 0.28
      : state === 'listening'
        ? 1 + clampedLevel * 0.22
        : state === 'paused'
          ? 0.92
          : 1;
  const ringOpacity =
    state === 'paused'
      ? 0.14
      : state === 'speaking'
        ? 0.4 + clampedLevel * 0.45
        : state === 'listening'
          ? 0.34 + clampedLevel * 0.4
          : state === 'thinking'
            ? 0.45
            : 0.24;
  const sizeTokens = SIZE_MAP[size];

  const dynamicCoreStyle: CSSProperties = {
    transform: `scale(${dynamicScale.toFixed(3)})`,
    transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
    opacity: state === 'paused' ? 0.55 : 1,
  };

  return (
    <div
      className={`relative flex items-center justify-center ${sizeTokens.container} select-none`}
      aria-label={`AI voice orb — ${state}`}
    >
      {/* Ambient radial halo */}
      <div
        className="absolute inset-0 rounded-full blur-3xl pointer-events-none transition-opacity duration-300"
        style={{
          background:
            state === 'listening'
              ? 'radial-gradient(circle, rgba(99,102,241,0.42) 0%, rgba(139,92,246,0.22) 45%, transparent 72%)'
              : 'radial-gradient(circle, rgba(99,102,241,0.28) 0%, rgba(124,58,237,0.14) 48%, transparent 72%)',
          opacity: state === 'paused' ? 0.3 : 0.95,
          transform: `scale(${(1 + clampedLevel * 0.18).toFixed(3)})`,
        }}
      />

      {/* Expanding acoustic rings */}
      {state !== 'paused' && (
        <>
          <span
            className="absolute inset-3 rounded-full border border-indigo-400/35 dark:border-indigo-400/30 animate-orb-ring pointer-events-none"
            style={{ animationDelay: '0s', opacity: ringOpacity }}
          />
          <span
            className="absolute inset-3 rounded-full border border-violet-400/30 dark:border-violet-400/25 animate-orb-ring pointer-events-none"
            style={{ animationDelay: '1.9s', opacity: ringOpacity * 0.8 }}
          />
        </>
      )}

      {/* Subtle architectural concentric orbital arcs */}
      <svg
        viewBox="0 0 280 280"
        className="absolute inset-0 w-full h-full pointer-events-none"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="140"
          cy="140"
          r="128"
          className="stroke-indigo-500/20 dark:stroke-indigo-300/12"
          strokeWidth="1"
          strokeDasharray="3 7"
        />
        <circle
          cx="140"
          cy="140"
          r="108"
          className="stroke-violet-500/25 dark:stroke-violet-300/18"
          strokeWidth="1"
        />
      </svg>

      {/* Slowly rotating gradient arc 1 */}
      <svg
        viewBox="0 0 280 280"
        className={`absolute inset-2 w-[calc(100%-16px)] h-[calc(100%-16px)] pointer-events-none ${
          state === 'paused' ? '' : 'animate-orb-rotate-slow'
        }`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={primaryArcId} x1="0" y1="0" x2="280" y2="280" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#A78BFA" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle
          cx="140"
          cy="140"
          r="116"
          stroke={`url(#${primaryArcId})`}
          strokeWidth="1.5"
          strokeDasharray="190 540"
          strokeLinecap="round"
        />
      </svg>

      {/* Slowly rotating gradient arc 2 */}
      <svg
        viewBox="0 0 280 280"
        className={`absolute inset-6 w-[calc(100%-48px)] h-[calc(100%-48px)] pointer-events-none ${
          state === 'paused' ? '' : 'animate-orb-rotate-reverse'
        }`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={secondaryArcId} x1="280" y1="0" x2="0" y2="280" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.7" />
            <stop offset="60%" stopColor="#6366F1" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle
          cx="140"
          cy="140"
          r="102"
          stroke={`url(#${secondaryArcId})`}
          strokeWidth="1.25"
          strokeDasharray="120 520"
          strokeLinecap="round"
        />
      </svg>

      {/* Interactive audio-scaled core wrapper */}
      <div style={dynamicCoreStyle} className="relative flex items-center justify-center">
        {/* Breathing glass shell */}
        <div
          className={`relative rounded-full ${sizeTokens.core} ${
            state === 'paused' ? '' : 'animate-orb-breathe'
          } overflow-hidden shadow-[0_0_60px_rgba(99,102,241,0.36),inset_0_1px_16px_rgba(255,255,255,0.4)]`}
          style={{
            background:
              'radial-gradient(circle at 32% 28%, #E0E7FF 0%, #818CF8 22%, #6366F1 48%, #4338CA 74%, #1E1B4B 100%)',
          }}
        >
          {/* Internal swirling silk sheen 1 */}
          <div
            className={`absolute -inset-6 rounded-full opacity-70 mix-blend-screen ${
              state === 'paused' ? '' : 'animate-orb-rotate-slow'
            }`}
            style={{
              background:
                'conic-gradient(from 0deg, transparent 0deg, rgba(196,181,253,0.65) 70deg, transparent 150deg, rgba(129,140,248,0.45) 240deg, transparent 360deg)',
            }}
          />

          {/* Internal counter-rotating core light */}
          <div
            className={`absolute inset-1 rounded-full opacity-55 ${
              state === 'paused' ? '' : 'animate-orb-rotate-reverse'
            }`}
            style={{
              background:
                'radial-gradient(circle at 70% 72%, rgba(167,139,250,0.85) 0%, transparent 52%), radial-gradient(circle at 26% 24%, rgba(255,255,255,0.75) 0%, transparent 38%)',
            }}
          />

          {/* Subtle frosted inner horizon ring */}
          <div className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/30" />
        </div>
      </div>
    </div>
  );
}
