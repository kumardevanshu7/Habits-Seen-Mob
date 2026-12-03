import React, { useState, useEffect, useRef } from 'react';
import { Check, RotateCcw, Lock } from 'lucide-react';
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
  onLockDay?: (finalSeconds?: number) => void;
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

/** Minimal duration slider, min:sec input & Done-for-today control for TIMER habits. */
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
  const sliderStep =
    sliderMax <= 120 ? 5 : sliderMax <= 1200 ? 15 : sliderMax <= 7200 ? 60 : 300;

  const [displaySeconds, setDisplaySeconds] = useState(loggedSeconds);
  const [isSliding, setIsSliding] = useState(false);
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [editMins, setEditMins] = useState('0');
  const [editSecs, setEditSecs] = useState('00');
  const [needTargetHint, setNeedTargetHint] = useState(false);
  const minsInputRef = useRef<HTMLInputElement | null>(null);
  const latestSecondsRef = useRef(displaySeconds);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  latestSecondsRef.current = displaySeconds;

  useEffect(() => {
    if (!isSliding && !isEditingTime) {
      setDisplaySeconds(loggedSeconds);
      latestSecondsRef.current = loggedSeconds;
    }
  }, [loggedSeconds, isSliding, isEditingTime]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  const triggerHint = () => {
    setNeedTargetHint(true);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setNeedTargetHint(false), 2500);
  };

  useEffect(() => {
    if (isEditingTime && minsInputRef.current) {
      minsInputRef.current.focus();
      minsInputRef.current.select();
    }
  }, [isEditingTime]);

  const stopCardGesture = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleQuickAddMinutes = (mins: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const next = Math.min(86400, latestSecondsRef.current + mins * 60);
    latestSecondsRef.current = next;
    setDisplaySeconds(next);
    setNeedTargetHint(false);
    onCommitSeconds(next);
  };

  const handleResetUnsaved = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    if (isCompleted && minCompletedFloor > 0) {
      onLockedAttempt();
      return;
    }
    latestSecondsRef.current = 0;
    setDisplaySeconds(0);
    setNeedTargetHint(false);
    if (hasLogged && loggedSeconds > 0) {
      onCommitSeconds(0);
    }
  };

  const handleSliderChange = (rawVal: number) => {
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const clamped = Math.max(minCompletedFloor, Math.floor(rawVal));
    latestSecondsRef.current = clamped;
    setIsSliding(true);
    setNeedTargetHint(false);
    setDisplaySeconds(clamped);
  };

  const handleSliderCommit = () => {
    if (!isSliding && displaySeconds === loggedSeconds) return;
    setIsSliding(false);
    if (isLocked) return;
    const targetVal = latestSecondsRef.current;
    if (targetVal < minCompletedFloor) {
      onLockedAttempt();
      setDisplaySeconds(loggedSeconds);
      return;
    }
    if (targetVal !== loggedSeconds) {
      onCommitSeconds(targetVal);
    }
  };

  const handleOpenManualEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const totalMins = Math.floor(displaySeconds / 60);
    const remSecs = displaySeconds % 60;
    setEditMins(String(totalMins));
    setEditSecs(String(remSecs).padStart(2, '0'));
    setIsEditingTime(true);
  };

  const handleApplyManualEdit = (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    const m = Math.max(0, Math.min(1440, parseInt(editMins, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(editSecs, 10) || 0));
    const total = Math.min(86400, m * 60 + s);
    setIsEditingTime(false);
    if (isCompleted && total < minCompletedFloor) {
      onLockedAttempt();
      return;
    }
    latestSecondsRef.current = total;
    setDisplaySeconds(total);
    setNeedTargetHint(false);
    onCommitSeconds(total);
  };

  const handleDoneCheck = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const current = latestSecondsRef.current;
    if (operator === 'AT_LEAST' && current < targetSeconds) {
      triggerHint();
      return;
    }
    if (operator === 'ANY_VALUE' && current <= 0) {
      triggerHint();
      return;
    }
    if (operator === 'LESS_THAN' && current >= targetSeconds) {
      triggerHint();
      return;
    }
    if (onLockDay) {
      onLockDay(current);
    } else {
      onCommitSeconds(current);
    }
  };

  const quickMinutes = targetSeconds >= 600 ? 5 : 1;
  const isTargetMetForDone =
    operator === 'LESS_THAN'
      ? displaySeconds < targetSeconds
      : operator === 'ANY_VALUE'
      ? displaySeconds > 0
      : displaySeconds >= targetSeconds;

  const targetClockLabel =
    operator === 'LESS_THAN'
      ? `< ${formatTimerClock(targetSeconds)}`
      : operator === 'ANY_VALUE'
      ? 'logged'
      : `/ ${formatTimerClock(targetSeconds)}`;

  const containerClasses = clsx(
    'rounded-2xl border transition-all',
    compact ? 'p-2' : 'p-3',
    isCompleted
      ? 'bg-emerald-50/90 border-emerald-200/90'
      : displaySeconds > 0
      ? 'bg-indigo-50/60 border-indigo-200/80'
      : 'bg-zinc-50/90 border-zinc-200/80'
  );

  if (compact) {
    return (
      <div className={containerClasses} onClick={stopCardGesture}>
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={handleOpenManualEdit}
            className="min-w-0 flex-1 text-left pl-0.5 rounded-lg hover:bg-white/60 transition-colors"
            title={isLocked ? undefined : 'Tap to set min:sec'}
          >
            <div
              className={clsx(
                'font-mono text-xs font-extrabold tabular-nums truncate',
                isCompleted ? 'text-emerald-700' : 'text-ink'
              )}
            >
              {formatTimerClock(displaySeconds)}
            </div>
            <div className="text-[9px] font-mono text-zinc-500 truncate">
              {targetClockLabel}
            </div>
            {needTargetHint && (
              <div className="text-[9px] font-semibold text-amber-700 leading-tight mt-0.5">
                {operator === 'LESS_THAN'
                  ? `< ${formatTimerClock(targetSeconds)}`
                  : operator === 'ANY_VALUE'
                  ? 'Set > 0s'
                  : `Min ${formatTimerClock(targetSeconds)}`}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={handleDoneCheck}
            className={clsx(
              'h-7 px-2 rounded-xl flex items-center justify-center gap-1 text-[10px] font-bold transition-all shrink-0 shadow-2xs',
              isLocked
                ? 'bg-emerald-500 text-white cursor-default'
                : isTargetMetForDone
                ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95'
                : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95'
            )}
            aria-label={isLocked ? 'Locked' : 'Mark done'}
          >
            {isLocked ? <Lock size={11} /> : <Check size={12} strokeWidth={2.75} />}
          </button>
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
              onPointerUp={handleSliderCommit}
              onPointerCancel={handleSliderCommit}
              onKeyUp={handleSliderCommit}
              className="w-full h-1.5 accent-indigo-600 cursor-pointer bg-zinc-200 rounded-lg"
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={clsx(containerClasses, 'space-y-2.5')} onClick={stopCardGesture}>
      <div className="flex items-center justify-between gap-2">
        {isEditingTime ? (
          <div
            className="flex items-center gap-1.5 flex-1 select-text"
            onContextMenu={(e) => e.stopPropagation()}
          >
            <input
              ref={minsInputRef}
              type="text"
              inputMode="numeric"
              aria-label="Minutes"
              value={editMins}
              onChange={(e) => setEditMins(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyManualEdit();
                if (e.key === 'Escape') setIsEditingTime(false);
              }}
              className="w-12 text-center font-mono text-sm font-extrabold text-ink bg-white border border-indigo-300 rounded-lg py-1 focus:outline-none select-text"
              placeholder="MM"
            />
            <span className="font-mono font-bold text-zinc-500">:</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Seconds"
              value={editSecs}
              onChange={(e) => setEditSecs(e.target.value.replace(/\D/g, '').slice(0, 2))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyManualEdit();
                if (e.key === 'Escape') setIsEditingTime(false);
              }}
              className="w-11 text-center font-mono text-sm font-extrabold text-ink bg-white border border-indigo-300 rounded-lg py-1 focus:outline-none select-text"
              placeholder="SS"
            />
            <button
              type="button"
              onClick={handleApplyManualEdit}
              className="h-8 px-2.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              Set
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleOpenManualEdit}
            className={clsx(
              'min-w-0 text-left px-1.5 py-0.5 rounded-xl transition-colors',
              !isLocked && 'hover:bg-white/75 cursor-text'
            )}
            title={isLocked ? undefined : 'Tap to set minutes & seconds'}
          >
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span
                className={clsx(
                  'font-mono text-xl font-black tabular-nums tracking-tight',
                  isCompleted ? 'text-emerald-700' : 'text-ink'
                )}
              >
                {formatTimerClock(displaySeconds)}
              </span>
              <span className="font-mono text-xs font-bold text-zinc-500">
                {targetClockLabel}
              </span>
            </div>
            {needTargetHint ? (
              <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">
                {operator === 'LESS_THAN'
                  ? `Must be < ${formatTimerClock(targetSeconds)}`
                  : operator === 'ANY_VALUE'
                  ? 'Set > 0s first'
                  : `Set at least ${formatTimerClock(targetSeconds)}`}
              </span>
            ) : isLocked && isCompleted ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 mt-0.5">
                <Lock size={10} />
                <span>Locked for today</span>
              </span>
            ) : null}
          </button>
        )}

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
              {!isCompleted && displaySeconds > 0 && (
                <button
                  type="button"
                  onClick={handleResetUnsaved}
                  className="w-9 h-9 rounded-xl bg-white border border-zinc-200 text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 active:scale-95 flex items-center justify-center transition-all"
                  title="Reset"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={handleDoneCheck}
            className={clsx(
              'h-9 px-3 rounded-xl flex items-center justify-center gap-1 text-xs font-bold transition-all shadow-xs shrink-0',
              isLocked
                ? 'bg-emerald-500 text-white cursor-default'
                : isTargetMetForDone
                ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95'
                : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95'
            )}
            aria-label={isLocked ? 'Locked for today' : 'Done for today'}
          >
            {isLocked ? (
              <Lock size={14} strokeWidth={2.5} />
            ) : (
              <>
                <Check size={15} strokeWidth={2.75} />
                <span>Done</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Duration Slider */}
      {!isLocked && (
        <div
          className="pt-0.5 space-y-1"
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
            onPointerUp={handleSliderCommit}
            onPointerCancel={handleSliderCommit}
            onKeyUp={handleSliderCommit}
            className="w-full h-2 accent-indigo-600 cursor-pointer bg-white/90 rounded-lg border border-zinc-200/70"
          />
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-0.5">
            <span>{formatTimerClock(minCompletedFloor)}</span>
            {operator === 'AT_LEAST' && targetSeconds > minCompletedFloor && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  latestSecondsRef.current = targetSeconds;
                  setDisplaySeconds(targetSeconds);
                  setNeedTargetHint(false);
                  onCommitSeconds(targetSeconds);
                }}
                className="font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Target {formatTimerClock(targetSeconds)}
              </button>
            )}
            <span>{formatTimerClock(sliderMax)}</span>
          </div>
        </div>
      )}
    </div>
  );
};
