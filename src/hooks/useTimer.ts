import { useCallback, useEffect, useRef, useState } from 'react';

interface UseTimerOptions {
  /** Initial countdown length in seconds; 0 runs as a stopwatch counting up. */
  limitSeconds: number;
}

export function useTimer({ limitSeconds }: UseTimerOptions) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const intervalRef = useRef<number | null>(null);

  const isCountdown = limitSeconds > 0;
  const remainingSeconds = isCountdown ? Math.max(0, limitSeconds - elapsedSeconds) : 0;
  const isFinished = isCountdown && elapsedSeconds >= limitSeconds;

  useEffect(() => {
    if (!isRunning) {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (isCountdown && next >= limitSeconds) {
          setIsRunning(false);
          return limitSeconds;
        }
        return next;
      });
    }, 1000);

    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRunning, isCountdown, limitSeconds]);

  const toggle = useCallback(() => {
    setIsRunning((prev) => {
      if (!prev && isCountdown && elapsedSeconds >= limitSeconds) {
        setElapsedSeconds(0);
      }
      return !prev;
    });
  }, [isCountdown, elapsedSeconds, limitSeconds]);

  const start = useCallback(() => {
    if (isCountdown && elapsedSeconds >= limitSeconds) {
      setElapsedSeconds(0);
    }
    setIsRunning(true);
  }, [isCountdown, elapsedSeconds, limitSeconds]);

  const pause = useCallback(() => {
    setIsRunning(false);
  }, []);

  const reset = useCallback(() => {
    setIsRunning(false);
    setElapsedSeconds(0);
  }, []);

  const displaySeconds = isCountdown ? remainingSeconds : elapsedSeconds;
  const progress = isCountdown ? Math.min(1, elapsedSeconds / limitSeconds) : 0;

  return {
    elapsedSeconds,
    remainingSeconds,
    displaySeconds,
    isRunning,
    isCountdown,
    isFinished,
    progress,
    toggle,
    start,
    pause,
    reset,
  };
}
