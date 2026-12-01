import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, Check, RotateCcw, Lock } from 'lucide-react';
import clsx from 'clsx';
import { TimerOperator } from '../../types/habit';

interface TimerTrackerControlProps {
  loggedSeconds: number;
  hasLogged: boolean;
  targetSeconds: number;
  operator: TimerOperator;
  isCompleted: boolean;
  isLocked: boolean;
  compact?: boolean;
  onCommitSeconds: (seconds: number) => void;
  onLockDay?: () => void;
  onLockedAttempt: () => void;
}

export function formatTimerClock(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/** Interactive stopwatch & duration logging control for TIMER habits across List and Grid views. */
export const TimerTrackerControl: React.FC<TimerTrackerControlProps> = ({
  loggedSeconds,
  hasLogged,
  targetSeconds,
  operator,
  isCompleted,
  isLocked,
  compact = false,
  onCommitSeconds,
  onLockDay,
  onLockedAttempt,
}) => {
  const canContinueAfterComplete = operator === 'AT_LEAST' || operator === 'ANY_VALUE';
  const minCompletedFloor = !isCompleted
    ? 0
    : operator === 'ANY_VALUE'
    ? 1
    : operator === 'AT_LEAST'
    ? Math.max(0, targetSeconds)
    : 0;
  const sliderMax = Math.max(
    operator === 'ANY_VALUE' ? 3600 : Math.ceil(targetSeconds * 1.5),
    targetSeconds + (targetSeconds >= 600 ? 600 : 60),
    loggedSeconds,
    60
  );
  const sliderStep = sliderMax <= 120 ? 5 : sliderMax <= 1200 ? 15 : 60;
  const [isRunning, setIsRunning] = useState(false);
  const [displaySeconds, setDisplaySeconds] = useState(loggedSeconds);
  const [isSliding, setIsSliding] = useState(false);
  const baseSecondsRef = useRef(loggedSeconds);
  const startedAtRef = useRef<number | null>(null);
  const autoCompletedRef = useRef(false);
  const startedBelowTargetRef = useRef(false);

  useEffect(() => {
    if (!isRunning && !isSliding) {
      baseSecondsRef.current = loggedSeconds;
      setDisplaySeconds(loggedSeconds);
    }
  }, [loggedSeconds, isRunning, isSliding]);

  useEffect(() => {
    if (isLocked && isRunning) {
      setIsRunning(false);
      startedAtRef.current = null;
    }
  }, [isLocked, isRunning]);

  useEffect(() => {
    if (!isRunning) return;
    autoCompletedRef.current = false;

    const tick = () => {
      if (startedAtRef.current === null) return;
      const elapsedSinceStart = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const next = baseSecondsRef.current + Math.max(0, elapsedSinceStart);
      setDisplaySeconds(next);

      // Auto-complete AT_LEAST timer cleanly ONLY on the initial crossing of targetSeconds
      if (
        operator === 'AT_LEAST' &&
        targetSeconds > 0 &&
        startedBelowTargetRef.current &&
        next >= targetSeconds &&
        !autoCompletedRef.current
      ) {
        autoCompletedRef.current = true;
        startedBelowTargetRef.current = false;
        setIsRunning(false);
        startedAtRef.current = null;
        baseSecondsRef.current = next;
        onCommitSeconds(next);
      }
    };

    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [isRunning, operator, targetSeconds, onCommitSeconds]);

  const handleToggleRun = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }

    if (isRunning) {
      const elapsedSinceStart =
        startedAtRef.current !== null ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0;
      const total = baseSecondsRef.current + Math.max(0, elapsedSinceStart);
      startedAtRef.current = null;
      baseSecondsRef.current = total;
      setIsRunning(false);
      setDisplaySeconds(total);
      if (operator !== 'LESS_THAN' && total > loggedSeconds) {
        onCommitSeconds(total);
      }
    } else {
      baseSecondsRef.current = displaySeconds;
      startedBelowTargetRef.current = !isCompleted && displaySeconds < targetSeconds;
      startedAtRef.current = Date.now();
      setIsRunning(true);
    }
  };

  const handleQuickAddMinutes = (mins: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const next = displaySeconds + mins * 60;
    baseSecondsRef.current = next;
    if (isRunning) {
      startedAtRef.current = Date.now();
    }
    setDisplaySeconds(next);
    if (operator !== 'LESS_THAN') {
      onCommitSeconds(next);
    }
  };

  const handleResetUnsaved = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    setIsRunning(false);
    startedAtRef.current = null;
    baseSecondsRef.current = 0;
    setDisplaySeconds(0);
    if (hasLogged && loggedSeconds > 0 && !isCompleted) {
      onCommitSeconds(0);
    }
  };

  const handleSliderChange = (rawVal: number) => {
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    if (isRunning) {
      setIsRunning(false);
      startedAtRef.current = null;
    }
    const clamped = Math.max(minCompletedFloor, Math.floor(rawVal));
    setIsSliding(true);
    baseSecondsRef.current = clamped;
    setDisplaySeconds(clamped);
  };

  const handleSliderCommit = () => {
    setIsSliding(false);
    if (isLocked) return;
    if (displaySeconds < minCompletedFloor) {
      onLockedAttempt();
      setDisplaySeconds(loggedSeconds);
      return;
    }
    if (operator !== 'LESS_THAN' && displaySeconds !== loggedSeconds) {
      onCommitSeconds(displaySeconds);
    }
  };

  const stopCardGesture = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const quickMinutes = targetSeconds >= 600 ? 5 : 1;
  const showLockedCheckIcon = isCompleted && !canContinueAfterComplete;

  const containerClasses = clsx(
    'rounded-2xl border transition-all',
    compact ? 'p-1.5' : 'p-2.5 sm:p-3',
    isCompleted
      ? 'bg-emerald-50/90 border-emerald-200/90'
      : isRunning
      ? 'bg-indigo-50/90 border-indigo-300 shadow-2xs'
      : displaySeconds > 0
      ? 'bg-indigo-50/60 border-indigo-200/80'
      : 'bg-zinc-50/90 border-zinc-200/80'
  );

  if (compact) {
    return (
      <div className={containerClasses} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-1.5">
          <div className="min-w-0 flex-1 pl-1">
            <div
              className={clsx(
                'font-mono text-xs font-extrabold tabular-nums truncate',
                isCompleted ? 'text-emerald-700' : isRunning ? 'text-indigo-700' : 'text-ink'
              )}
            >
              {formatTimerClock(displaySeconds)}
            </div>
            <div className="text-[9px] font-mono text-zinc-500 truncate">
              {operator === 'LESS_THAN'
                ? `< ${formatTimerClock(targetSeconds)}`
                : operator === 'ANY_VALUE'
                ? '> 0s'
                : `/ ≥${formatTimerClock(targetSeconds)}`}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleRun}
              className={clsx(
                'w-7 h-7 rounded-xl flex items-center justify-center transition-all shadow-2xs',
                isLocked || showLockedCheckIcon
                  ? 'bg-emerald-500 text-white cursor-default'
                  : isRunning
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700 active:scale-90'
                  : isCompleted
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-90'
                  : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-90'
              )}
              aria-label={isLocked ? 'Timer locked' : showLockedCheckIcon ? 'Timer completed' : isRunning ? 'Pause timer' : 'Start timer'}
            >
              {isLocked ? (
                <Lock size={12} strokeWidth={2.5} />
              ) : showLockedCheckIcon ? (
                <Check size={13} strokeWidth={3} />
              ) : isRunning ? (
                <Pause size={12} fill="currentColor" />
              ) : (
                <Play size={12} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            {!isCompleted && !isLocked && (operator === 'LESS_THAN' || operator === 'ANY_VALUE' || displaySeconds !== loggedSeconds) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsRunning(false);
                  startedAtRef.current = null;
                  baseSecondsRef.current = displaySeconds;
                  onCommitSeconds(displaySeconds);
                }}
                className="px-1.5 h-7 rounded-xl bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 active:scale-95"
              >
                Log
              </button>
            )}
          </div>
        </div>
        {!isLocked && (
          <div
            className="mt-1.5 px-0.5"
            onClick={stopCardGesture}
            onMouseDown={stopCardGesture}
            onTouchStart={stopCardGesture}
            onPointerDown={stopCardGesture}
          >
            <input
              type="range"
              aria-label="Select timer duration"
              min={minCompletedFloor}
              max={sliderMax}
              step={sliderStep}
              value={Math.min(sliderMax, Math.max(minCompletedFloor, displaySeconds))}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              onMouseUp={handleSliderCommit}
              onTouchEnd={handleSliderCommit}
              onPointerUp={handleSliderCommit}
              onKeyUp={handleSliderCommit}
              className="w-full h-1.5 accent-indigo-600 cursor-pointer bg-zinc-200 rounded-lg"
            />
          </div>
        )}
        {canContinueAfterComplete && isCompleted && !isLocked && onLockDay && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsRunning(false);
              onLockDay();
            }}
            className="mt-1.5 w-full py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95 shadow-2xs"
          >
            <Lock size={10} />
            <span>Complete & Lock</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={clsx(containerClasses, 'space-y-2.5')} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={handleToggleRun}
          className={clsx(
            'w-10 h-10 rounded-xl flex items-center justify-center transition-all shrink-0 shadow-xs',
            isLocked || showLockedCheckIcon
              ? 'bg-emerald-500 text-white cursor-default'
              : isRunning
              ? 'bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95'
              : isCompleted
              ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95'
          )}
          aria-label={isLocked ? 'Timer locked' : showLockedCheckIcon ? 'Timer completed' : isRunning ? 'Pause timer' : 'Start timer'}
        >
          {isLocked ? (
            <Lock size={15} strokeWidth={2.5} />
          ) : showLockedCheckIcon ? (
            <Check size={17} strokeWidth={3} />
          ) : isRunning ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" className="ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0 text-center">
          <div className="flex items-baseline justify-center gap-1.5 flex-wrap">
            <span
              className={clsx(
                'font-mono text-xl font-black tabular-nums tracking-tight',
                isCompleted ? 'text-emerald-700' : isRunning ? 'text-indigo-700' : 'text-ink'
              )}
            >
              {formatTimerClock(displaySeconds)}
            </span>
            <span className="font-mono text-xs font-bold text-zinc-500">
              {operator === 'LESS_THAN'
                ? `/ < ${formatTimerClock(targetSeconds)}`
                : operator === 'ANY_VALUE'
                ? 'logged (> 0s)'
                : `/ ≥ ${formatTimerClock(targetSeconds)}`}
            </span>
          </div>
          <span
            className={clsx(
              'block text-[10px] font-medium leading-tight mt-0.5',
              operator === 'LESS_THAN' && displaySeconds >= targetSeconds
                ? 'text-amber-700 font-semibold'
                : isLocked && isCompleted
                ? 'text-emerald-700 font-bold'
                : isCompleted && canContinueAfterComplete
                ? 'text-emerald-700 font-semibold'
                : 'text-zinc-400'
            )}
          >
            {isLocked && isCompleted
              ? '🔒 Completed & Locked'
              : operator === 'LESS_THAN' && displaySeconds >= targetSeconds
              ? `Exceeded < ${formatTimerClock(targetSeconds)} limit`
              : isCompleted && canContinueAfterComplete
              ? 'Goal met! Slide/add more or Complete to lock'
              : isCompleted
              ? 'Target duration completed'
              : isRunning
              ? 'Timer running live...'
              : 'Use slider, play, or +min to log time'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isLocked && (
            <>
              <button
                type="button"
                onClick={(e) => handleQuickAddMinutes(quickMinutes, e)}
                className="h-9 px-2.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 text-xs font-mono font-bold hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 active:scale-95 transition-all"
              >
                +{quickMinutes}m
              </button>
              {operator === 'LESS_THAN' || (operator === 'ANY_VALUE' && !isCompleted) || displaySeconds !== loggedSeconds ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsRunning(false);
                    startedAtRef.current = null;
                    baseSecondsRef.current = displaySeconds;
                    onCommitSeconds(displaySeconds);
                  }}
                  className="h-9 px-3 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 active:scale-95 shadow-2xs"
                >
                  Log
                </button>
              ) : (
                !isCompleted &&
                displaySeconds > 0 && (
                  <button
                    type="button"
                    onClick={handleResetUnsaved}
                    className="w-9 h-9 rounded-xl bg-white border border-zinc-200 text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 active:scale-95 flex items-center justify-center transition-all"
                    title="Reset timer"
                  >
                    <RotateCcw size={14} />
                  </button>
                )
              )}
            </>
          )}
        </div>
      </div>

      {/* Interactive Time Selection Slider */}
      {!isLocked && (
        <div
          className="pt-1 space-y-1"
          onClick={stopCardGesture}
          onMouseDown={stopCardGesture}
          onTouchStart={stopCardGesture}
          onPointerDown={stopCardGesture}
        >
          <input
            type="range"
            aria-label="Select timer duration"
            min={minCompletedFloor}
            max={sliderMax}
            step={sliderStep}
            value={Math.min(sliderMax, Math.max(minCompletedFloor, displaySeconds))}
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            onMouseUp={handleSliderCommit}
            onTouchEnd={handleSliderCommit}
            onPointerUp={handleSliderCommit}
            onKeyUp={handleSliderCommit}
            className="w-full h-2 accent-indigo-600 cursor-pointer bg-white/90 rounded-lg border border-zinc-200/70"
          />
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-0.5">
            <span>{formatTimerClock(minCompletedFloor)}</span>
            {operator !== 'ANY_VALUE' && targetSeconds > minCompletedFloor && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsRunning(false);
                  startedAtRef.current = null;
                  baseSecondsRef.current = targetSeconds;
                  setDisplaySeconds(targetSeconds);
                  if (operator !== 'LESS_THAN') {
                    onCommitSeconds(targetSeconds);
                  }
                }}
                className="font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Target: {formatTimerClock(targetSeconds)}
              </button>
            )}
            <span>{formatTimerClock(sliderMax)}</span>
          </div>
        </div>
      )}

      {/* Explicit Complete & Lock Bar once target met */}
      {canContinueAfterComplete && isCompleted && !isLocked && onLockDay && (
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-emerald-200/80">
          <span className="text-[11px] font-medium text-emerald-800">
            Session finished?
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsRunning(false);
              onLockDay();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
          >
            <Lock size={12} />
            <span>Complete & Lock</span>
          </button>
        </div>
      )}
    </div>
  );
};
