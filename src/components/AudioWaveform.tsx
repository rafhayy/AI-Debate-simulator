interface AudioWaveformProps {
  /** Normalized real frequency/amplitude bars between 0 and 1 */
  bars: number[];
  active: boolean;
  tone?: 'user' | 'ai' | 'idle';
}

export function AudioWaveform({ bars, active, tone = 'idle' }: AudioWaveformProps) {
  const barColor =
    tone === 'ai'
      ? 'bg-violet-500 dark:bg-violet-400'
      : tone === 'user'
        ? 'bg-indigo-600 dark:bg-indigo-400'
        : 'bg-slate-300 dark:bg-white/[0.16]';

  return (
    <div
      className="flex items-center justify-center gap-1 h-10 px-4"
      aria-hidden="true"
    >
      {bars.map((val, idx) => {
        const clamped = active ? Math.min(1, Math.max(0, val)) : 0;
        const heightPercent = Math.round(12 + clamped * 88);
        return (
          <span
            key={idx}
            className={`w-1 rounded-full transition-[transform,opacity] duration-75 ease-out ${barColor}`}
            style={{
              height: '100%',
              transform: `scaleY(${(heightPercent / 100).toFixed(3)})`,
              opacity: active ? 0.45 + clamped * 0.55 : 0.35,
            }}
          />
        );
      })}
    </div>
  );
}
