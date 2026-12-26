interface BrandMarkProps {
  compact?: boolean;
  onClick?: () => void;
}

export function BrandMark({ compact = false, onClick }: BrandMarkProps) {
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          width="28"
          height="28"
          rx="8"
          className="fill-indigo-600 dark:fill-indigo-500/20"
        />
        <rect
          x="0.5"
          y="0.5"
          width="27"
          height="27"
          rx="7.5"
          className="stroke-indigo-500/30 dark:stroke-indigo-400/35"
        />
        <path
          d="M8.5 18.5L14 8.5L19.5 18.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-white dark:text-indigo-200"
        />
        <path
          d="M11.2 15.2H16.8"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          className="text-indigo-200 dark:text-violet-300"
        />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
          DebateArena AI
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
        aria-label="DebateArena AI Home"
      >
        {content}
      </button>
    );
  }

  return content;
}
