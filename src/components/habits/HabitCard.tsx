import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Habit } from '../../types/habit';
import { useAppStore } from '../../stores/useAppStore';
import { CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { format, parseISO } from 'date-fns';
import { useTodayKey } from '../../hooks/useTodayKey';
import {
  Check,
  Edit2,
  Flame,
  MoreVertical,
  Flag,
  Calendar,
  Link2,
  CheckSquare,
  Minus,
  Plus,
} from 'lucide-react';
import clsx from 'clsx';
import confetti from 'canvas-confetti';
import { computeHabitStreaks, evaluateHabitSuccess, getPairSlotIds } from '../../utils/streakEngine';
import { hasSecurityGuard } from '../../utils/cryptoUtils';
import { SecurityModal } from '../security/SecurityModal';
import { HabitActionsModal } from './HabitActionsModal';
import { PairSlotsGroup } from './PairSlotsGroup';
import { ChecklistPartsGroup } from './ChecklistPartsGroup';
import { NumericCounterControl } from './NumericCounterControl';
import { TimerTrackerControl, formatTimerClock } from './TimerTrackerControl';

interface HabitCardProps {
  habit: Habit;
  dateKey: string;
  onOpenDetails: (habit: Habit) => void;
  onEdit?: (habit: Habit) => void;
  variant?: 'grid' | 'list' | 'hori';
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  isFirst?: boolean;
  isLast?: boolean;
}

export const HabitCard: React.FC<HabitCardProps> = ({
  habit,
  dateKey,
  onOpenDetails,
  onEdit,
  variant = 'grid',
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
}) => {
  const categories = useAppStore((s) => s.categories);
  const logs = useAppStore((s) => s.logs);
  const logHabit = useAppStore((s) => s.logHabit);
  const user = useAppStore((s) => s.user);
  const [isEditSecurityOpen, setIsEditSecurityOpen] = useState(false);

  const category = useMemo(
    () => categories.find((c) => c.id === habit.categoryId),
    [categories, habit.categoryId]
  );
  const CategoryIcon =
    CATEGORY_ICONS.find((i) => i.id === category?.icon)?.icon || CATEGORY_ICONS[0].icon;

  const logKey = `${habit.id}_${dateKey}`;
  const dayLog = logs[logKey];
  const isCompleted = dayLog?.status === 'COMPLETED';

  const todayKey = useTodayKey();
  const isFutureDate = dateKey > todayKey;
  const isPastDate = dateKey < todayKey;
  const isJustTracking = habit.frequency?.type === 'JUST_TRACKING';
  const isManualLocked = Boolean(dayLog?.isManualLocked);
  const isDateLocked = isFutureDate || (isPastDate && !isJustTracking);

  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const lockedNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = (msg: string, duration = 3000) => {
    setLockedNotice(msg);
    if (lockedNoticeTimerRef.current) clearTimeout(lockedNoticeTimerRef.current);
    lockedNoticeTimerRef.current = setTimeout(() => setLockedNotice(null), duration);
  };

  const showLockedNotice = () => {
    showNotice(
      isFutureDate
        ? `🔒 Future date (${dateKey}) cannot be marked in advance.`
        : `🔒 Past date (${dateKey}) locked at midnight.`,
      3500
    );
  };

  const showCompletedLockedNotice = (customMsg?: string) => {
    showNotice(customMsg || `🔒 Completed task is locked — cannot be unchecked!`, 3000);
  };

  const streakInfo = useMemo(() => computeHabitStreaks(habit, logs), [habit, logs]);
  const currentStreak = streakInfo.currentStreak;

  // Options Menu State
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);

  // Touch-hold (450ms) Detection — ignore interactive children (buttons, inputs, textareas)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressRef = useRef(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (lockedNoticeTimerRef.current) clearTimeout(lockedNoticeTimerRef.current);
    };
  }, []);

  const isInteractiveTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('button, input, textarea, select, [data-no-longpress]'));
  };

  const handlePressStart = (e: React.TouchEvent | React.MouseEvent) => {
    if (isInteractiveTarget(e.target)) return;
    isLongPressRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(45);
        } catch {
          // ignore
        }
      }
      setIsOptionsMenuOpen(true);
    }, 450);
  };

  const handlePressEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleCardClick = () => {
    if (isLongPressRef.current) {
      isLongPressRef.current = false;
      return;
    }
    onOpenDetails(habit);
  };

  // State for Numeric Value
  const [currentNum, setCurrentNum] = useState<number>(dayLog?.valueNumeric ?? 0);
  const numericGoal = habit.config.numeric?.goal ?? 1;
  const numericUnit = habit.config.numeric?.unit || '';
  const numericOperator = habit.config.numeric?.operator || 'AT_LEAST';
  const canModifyNumericAfterComplete =
    numericOperator === 'AT_LEAST' ||
    numericOperator === 'ANY_VALUE' ||
    numericOperator === 'LESS_THAN';

  // State for Timer Logging
  const targetSeconds = habit.config.timer?.targetSeconds || 1500;
  const timerOperator = habit.config.timer?.operator || 'AT_LEAST';
  const canModifyTimerAfterComplete =
    timerOperator === 'AT_LEAST' ||
    timerOperator === 'ANY_VALUE' ||
    timerOperator === 'LESS_THAN';
  const [currentTimerSecs, setCurrentTimerSecs] = useState<number>(dayLog?.valueTimerSeconds ?? 0);

  const isNumericLocked =
    isDateLocked || isManualLocked || (isCompleted && !canModifyNumericAfterComplete);
  const isTimerLocked =
    isDateLocked || isManualLocked || (isCompleted && !canModifyTimerAfterComplete);

  useEffect(() => {
    if (dayLog) {
      setCurrentNum(typeof dayLog.valueNumeric === 'number' ? dayLog.valueNumeric : 0);
      setCurrentTimerSecs(typeof dayLog.valueTimerSeconds === 'number' ? dayLog.valueTimerSeconds : 0);
    } else {
      setCurrentNum(0);
      setCurrentTimerSecs(0);
    }
  }, [dayLog]);

  const handleLockedAttempt = () => {
    if (isDateLocked) {
      showLockedNotice();
    } else if (isManualLocked) {
      showCompletedLockedNotice('🔒 Completed & locked — cannot change anymore!');
    } else if (isCompleted) {
      if (habit.type === 'NUMERIC' && numericOperator === 'AT_LEAST') {
        showCompletedLockedNotice(`🔒 Minimum goal (${numericGoal}) completed — cannot go below it!`);
      } else if (habit.type === 'NUMERIC' && numericOperator === 'ANY_VALUE') {
        showCompletedLockedNotice(`🔒 Minimum (> 0) completed — cannot reset to 0!`);
      } else if (habit.type === 'TIMER' && timerOperator === 'AT_LEAST') {
        showCompletedLockedNotice(`🔒 Minimum target (${formatTimerClock(targetSeconds)}) completed!`);
      } else if (habit.type === 'TIMER' && timerOperator === 'ANY_VALUE') {
        showCompletedLockedNotice(`🔒 Minimum (> 0s) completed — cannot reset to 0!`);
      } else {
        showCompletedLockedNotice();
      }
    }
  };

  const handleLockDay = async (finalTimerSeconds?: number) => {
    if (isDateLocked || isManualLocked) {
      handleLockedAttempt();
      return;
    }
    const prevTimerSecs = dayLog?.valueTimerSeconds ?? 0;
    try {
      if (habit.type === 'TIMER' && typeof finalTimerSeconds === 'number') {
        const cleanSecs = Math.max(0, Math.floor(finalTimerSeconds));
        setCurrentTimerSecs(cleanSecs);
        await logHabit(habit.id, dateKey, {
          valueTimerSeconds: cleanSecs,
          lockDay: true,
          allowUnlock: timerOperator === 'LESS_THAN',
        });
        if (!isCompleted) {
          confetti({ particleCount: 50, spread: 65, origin: { y: 0.7 } });
        }
      } else {
        await logHabit(habit.id, dateKey, { lockDay: true });
      }
      showCompletedLockedNotice('🔒 Done & locked for today!');
    } catch {
      if (habit.type === 'TIMER') setCurrentTimerSecs(prevTimerSecs);
      showNotice('⚠️ Could not save log. Please retry.');
    }
  };

  const handleCommitNumeric = async (nextValue: number) => {
    if (isDateLocked || isManualLocked) {
      handleLockedAttempt();
      return;
    }
    const cleanVal = Math.max(0, nextValue);
    if (isCompleted) {
      if (!canModifyNumericAfterComplete) {
        handleLockedAttempt();
        return;
      }
      if (numericOperator === 'AT_LEAST' && cleanVal < numericGoal) {
        handleLockedAttempt();
        return;
      }
      if (numericOperator === 'ANY_VALUE' && cleanVal <= 0) {
        handleLockedAttempt();
        return;
      }
    }
    const prevVal = dayLog?.valueNumeric ?? 0;
    setCurrentNum(cleanVal);

    try {
      await logHabit(habit.id, dateKey, {
        valueNumeric: cleanVal,
        ...(numericOperator === 'LESS_THAN' ? { allowUnlock: true } : {}),
      });
      const { isSuccess: willComplete } = evaluateHabitSuccess(habit, {
        ...dayLog,
        valueNumeric: cleanVal,
      });
      if (willComplete && !isCompleted) {
        confetti({ particleCount: 50, spread: 65, origin: { y: 0.7 } });
      }
    } catch {
      setCurrentNum(prevVal);
      showNotice('⚠️ Could not save count. Please retry.');
    }
  };

  const handleCommitTimer = async (nextSeconds: number) => {
    if (isDateLocked || isManualLocked) {
      handleLockedAttempt();
      return;
    }
    const cleanSecs = Math.max(0, Math.floor(nextSeconds));
    if (isCompleted) {
      if (!canModifyTimerAfterComplete) {
        handleLockedAttempt();
        return;
      }
      if (timerOperator === 'AT_LEAST' && cleanSecs < targetSeconds) {
        handleLockedAttempt();
        return;
      }
      if (timerOperator === 'ANY_VALUE' && cleanSecs <= 0) {
        handleLockedAttempt();
        return;
      }
    }
    const prevSecs = dayLog?.valueTimerSeconds ?? 0;
    setCurrentTimerSecs(cleanSecs);

    try {
      await logHabit(habit.id, dateKey, {
        valueTimerSeconds: cleanSecs,
        ...(timerOperator === 'LESS_THAN' ? { allowUnlock: true } : {}),
      });
      const { isSuccess: willComplete } = evaluateHabitSuccess(habit, {
        ...dayLog,
        valueTimerSeconds: cleanSecs,
      });
      if (willComplete && !isCompleted) {
        confetti({ particleCount: 50, spread: 65, origin: { y: 0.7 } });
      }
    } catch {
      setCurrentTimerSecs(prevSecs);
      showNotice('⚠️ Could not save timer. Please retry.');
    }
  };

  // YES / NO TOGGLE
  const handleToggleYesNo = async () => {
    if (isDateLocked) {
      showLockedNotice();
      return;
    }
    if (isCompleted) {
      showCompletedLockedNotice();
      return;
    }
    try {
      await logHabit(habit.id, dateKey, { valueYesNo: true });
      confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 } });
    } catch {
      showNotice('⚠️ Could not save check-in. Please retry.');
    }
  };

  // PAIR HABIT SLOT DATA & TOGGLE
  const pairList = habit.config.pair?.pairs || [];
  const allPairSlotIds = useMemo(() => getPairSlotIds(pairList), [pairList]);
  const completedPairSlots = useMemo(() => {
    const valid = new Set(allPairSlotIds);
    return (dayLog?.valuePairCompletedSlotIds || []).filter((id) => valid.has(id));
  }, [dayLog?.valuePairCompletedSlotIds, allPairSlotIds]);

  const handleTogglePairSlot = async (slotId: string) => {
    if (isDateLocked) {
      showLockedNotice();
      return;
    }
    if (isCompleted) {
      showCompletedLockedNotice();
      return;
    }

    const latestLog = useAppStore.getState().logs[logKey];
    const valid = new Set(allPairSlotIds);
    const currentSlots = (latestLog?.valuePairCompletedSlotIds || []).filter((id) => valid.has(id));
    const exists = currentSlots.includes(slotId);
    const nextSlots = exists
      ? currentSlots.filter((id) => id !== slotId)
      : [...currentSlots, slotId];

    const willCompleteAll =
      allPairSlotIds.length > 0 && allPairSlotIds.every((id) => nextSlots.includes(id));

    try {
      await logHabit(habit.id, dateKey, { valuePairCompletedSlotIds: nextSlots });
      if (willCompleteAll) {
        confetti({ particleCount: 55, spread: 70, origin: { y: 0.7 } });
      }
    } catch {
      showNotice('⚠️ Could not save pair slot. Please retry.');
    }
  };

  // MULTI-PART / CHECKLIST ITEM DATA & TOGGLE
  const checklistItems = habit.config.checklist?.items || [];
  const completedChecklistIds = useMemo(() => {
    const valid = new Set(checklistItems.map((it) => it.id));
    return (dayLog?.valueChecklistCompletedItemIds || []).filter((id) => valid.has(id));
  }, [dayLog?.valueChecklistCompletedItemIds, checklistItems]);

  const handleToggleChecklistItem = async (itemId: string) => {
    if (isDateLocked) {
      showLockedNotice();
      return;
    }
    if (isCompleted) {
      showCompletedLockedNotice();
      return;
    }

    const latestLog = useAppStore.getState().logs[logKey];
    const valid = new Set(checklistItems.map((it) => it.id));
    const currentIds = (latestLog?.valueChecklistCompletedItemIds || []).filter((id) => valid.has(id));
    const exists = currentIds.includes(itemId);
    const nextIds = exists
      ? currentIds.filter((id) => id !== itemId)
      : [...currentIds, itemId];

    const { isSuccess: willComplete } = evaluateHabitSuccess(habit, {
      ...latestLog,
      valueChecklistCompletedItemIds: nextIds,
    });

    try {
      await logHabit(habit.id, dateKey, { valueChecklistCompletedItemIds: nextIds });
      if (willComplete) {
        confetti({ particleCount: 55, spread: 70, origin: { y: 0.7 } });
      }
    } catch {
      showNotice('⚠️ Could not save item. Please retry.');
    }
  };

  const multiBadgeLabel =
    habit.type === 'PAIR'
      ? `${completedPairSlots.length}/${allPairSlotIds.length}`
      : habit.type === 'CHECKLIST'
      ? `${completedChecklistIds.length}/${checklistItems.length}`
      : null;

  // Calculate Progress Percentage for Progress Bar
  const progressPercent = useMemo(() => {
    if (isCompleted) return 100;
    if (habit.type === 'PAIR') {
      return allPairSlotIds.length > 0
        ? Math.min(100, Math.round((completedPairSlots.length / allPairSlotIds.length) * 100))
        : 0;
    }
    if (habit.type === 'NUMERIC') {
      const { progressRatio } = evaluateHabitSuccess(habit, {
        ...dayLog,
        valueNumeric: currentNum,
      });
      return Math.min(100, Math.round(progressRatio * 100));
    }
    if (habit.type === 'TIMER') {
      const { progressRatio } = evaluateHabitSuccess(habit, {
        ...dayLog,
        valueTimerSeconds: currentTimerSecs,
      });
      return Math.min(100, Math.round(progressRatio * 100));
    }
    if (habit.type === 'CHECKLIST') {
      const total = checklistItems.length || 1;
      return Math.min(100, Math.round((completedChecklistIds.length / total) * 100));
    }
    return 0;
  }, [isCompleted, habit, dayLog, allPairSlotIds.length, completedPairSlots.length, currentNum, currentTimerSecs, checklistItems.length, completedChecklistIds.length]);

  const priorityLabel = habit.schedule.priority >= 70 ? 'High' : habit.schedule.priority >= 40 ? 'Medium' : 'Low';
  const priorityBg =
    priorityLabel === 'High'
      ? 'bg-[#e0d7ff] text-[#18181b]'
      : priorityLabel === 'Medium'
      ? 'bg-[#fde68a] text-[#18181b]'
      : 'bg-[#d2f1e4] text-[#18181b]';

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpenDetails(habit);
          }
        }}
        onTouchStart={handlePressStart}
        onTouchEnd={handlePressEnd}
        onTouchMove={handlePressEnd}
        onMouseDown={handlePressStart}
        onMouseUp={handlePressEnd}
        onMouseLeave={handlePressEnd}
        onContextMenu={(e) => {
          if (isInteractiveTarget(e.target)) return;
          e.preventDefault();
          setIsOptionsMenuOpen(true);
        }}
        className={clsx(
          'group relative transition-all duration-200 border cursor-pointer select-none active:scale-[0.99]',
          variant === 'grid'
            ? 'rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between aspect-square overflow-hidden'
            : variant === 'hori'
            ? 'rounded-2xl px-3 py-2 flex items-center justify-between gap-2 overflow-hidden'
            : 'rounded-3xl p-4 sm:p-5 flex flex-col',
          isCompleted
            ? 'bg-[#f4f6fa]/60 border-emerald-200/60'
            : 'bg-white border-zinc-200/80 hover:border-zinc-300 shadow-xs hover:shadow-md'
        )}
      >
        {lockedNotice && (
          <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-30 bg-black text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-lg border border-white/20 whitespace-nowrap">
            {lockedNotice}
          </div>
        )}

        {variant === 'hori' ? (
          /* -------------------- HORI VIEW (MINIMAL HORIZONTAL LINE) -------------------- */
          <>
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0 border border-zinc-200/60">
                <CategoryIcon size={14} strokeWidth={2.2} />
              </div>
              <h3
                className={clsx(
                  'font-display font-bold text-xs sm:text-sm text-zinc-900 tracking-tight truncate min-w-0 flex-1',
                  isCompleted && 'line-through text-zinc-400'
                )}
                title={habit.name}
              >
                {habit.name}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/60 text-[10px] font-bold">
                <Flame size={10} className="text-amber-500 fill-amber-500" />
                <span>{currentStreak}d</span>
              </span>

              {habit.type === 'YES_NO' ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleYesNo();
                  }}
                  className={clsx(
                    'w-7 h-7 rounded-full flex items-center justify-center transition-all shadow-2xs shrink-0',
                    isCompleted
                      ? 'bg-emerald-500 text-white cursor-default'
                      : 'bg-zinc-900 text-white hover:bg-zinc-700 active:scale-90'
                  )}
                  title={isCompleted ? 'Done' : 'Mark done'}
                  aria-label={isCompleted ? 'Completed' : 'Mark habit completed'}
                >
                  <Check size={13} strokeWidth={2.75} />
                </button>
              ) : habit.type === 'NUMERIC' && numericOperator !== 'LESS_THAN' ? (
                <div
                  className={clsx(
                    'inline-flex items-center gap-1 rounded-full px-1 h-7 border text-[11px] font-mono font-bold',
                    isCompleted
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-zinc-100 border-zinc-200/80 text-zinc-800'
                  )}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleCommitNumeric(Math.max(0, currentNum - 1))}
                    disabled={isNumericLocked || currentNum <= 0}
                    className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white disabled:opacity-35"
                    aria-label="Decrease value"
                  >
                    <Minus size={11} strokeWidth={2.5} />
                  </button>
                  <span className="px-0.5 tabular-nums">
                    {numericOperator === 'ANY_VALUE' ? currentNum : `${currentNum}/${numericGoal}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCommitNumeric(currentNum + 1)}
                    disabled={isNumericLocked}
                    className={clsx(
                      'w-5 h-5 rounded-full flex items-center justify-center text-white disabled:opacity-40',
                      isCompleted ? 'bg-emerald-600' : 'bg-zinc-900 hover:bg-zinc-700'
                    )}
                    aria-label="Increase value"
                  >
                    {isNumericLocked ? <Check size={10} strokeWidth={3} /> : <Plus size={11} strokeWidth={2.5} />}
                  </button>
                </div>
              ) : (
                <span
                  className={clsx(
                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold',
                    isCompleted
                      ? 'bg-emerald-500 text-white'
                      : progressPercent > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-zinc-100 text-zinc-600'
                  )}
                >
                  {isCompleted && <Check size={10} strokeWidth={3} />}
                  <span>
                    {isCompleted
                      ? 'Done'
                      : habit.type === 'NUMERIC'
                      ? `${currentNum}/<${numericGoal}`
                      : habit.type === 'TIMER'
                      ? `${formatTimerClock(currentTimerSecs)}`
                      : multiBadgeLabel}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOptionsMenuOpen(true);
                }}
                className="w-6 h-6 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-800 flex items-center justify-center transition-colors shrink-0"
                title="Habit Options"
              >
                <MoreVertical size={14} />
              </button>
            </div>

            {/* Subtle 2px progress line */}
            <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-zinc-100 pointer-events-none">
              <div
                className={clsx(
                  'h-full transition-all duration-300',
                  isCompleted ? 'bg-emerald-500' : progressPercent > 50 ? 'bg-[#cbbafd]' : 'bg-amber-300'
                )}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </>
        ) : variant === 'grid' ? (
          /* -------------------- GRID VIEW (COMPACT 2-COLUMN SQUARE TILE) -------------------- */
          <>
            <div className="min-h-0 flex flex-col flex-1">
              {/* TOP ROW: CATEGORY ICON + PRIORITY + OPTIONS MENU */}
              <div className="flex items-center justify-between gap-1 mb-1.5 shrink-0">
                <div className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0 border border-zinc-200/60">
                  <CategoryIcon size={14} strokeWidth={2.2} />
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <span className={clsx('inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold', priorityBg)}>
                    <Flag size={8} className="fill-current" />
                    {priorityLabel}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsOptionsMenuOpen(true);
                    }}
                    className="w-6 h-6 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-800 flex items-center justify-center transition-colors shrink-0"
                    title="Habit Options"
                  >
                    <MoreVertical size={13} />
                  </button>
                </div>
              </div>

              {/* TITLE + CATEGORY DOT */}
              <h3
                className={clsx(
                  'font-display font-bold text-xs sm:text-sm text-zinc-900 tracking-tight truncate leading-tight shrink-0',
                  isCompleted && 'line-through text-zinc-400'
                )}
                title={habit.name}
              >
                {habit.name}
              </h3>

              {category && (
                <div className="mt-0.5 mb-1.5 flex items-center gap-1 min-w-0 shrink-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: category.color || '#6366f1' }}
                  />
                  <span className="text-[10px] font-semibold text-zinc-500 truncate">
                    {category.name}
                  </span>
                </div>
              )}

              {/* COMPACT INTERACTIVE MIDDLE CONTROLS INSIDE SQUARE BOX */}
              <div className="flex-1 min-h-0 flex flex-col justify-center overflow-hidden">
                {habit.type === 'PAIR' && pairList.length > 0 && (
                  <div className="grid grid-cols-2 gap-1 max-h-[54px] overflow-y-auto no-scrollbar">
                    {pairList.flatMap((pair, pIdx) => [
                      { id: `${pair.id}:left`, title: pair.leftTitle || `L${pIdx + 1}` },
                      { id: `${pair.id}:right`, title: pair.rightTitle || `R${pIdx + 1}` },
                    ]).map((slot) => {
                      const done = completedPairSlots.includes(slot.id);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={isDateLocked || isCompleted}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleTogglePairSlot(slot.id);
                          }}
                          className={clsx(
                            'px-1.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-1 min-w-0 transition-all',
                            done
                              ? 'bg-emerald-500 border-emerald-600 text-white'
                              : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-emerald-50/70'
                          )}
                        >
                          <span className="truncate">{slot.title}</span>
                          {done && <Check size={9} strokeWidth={3} className="shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {habit.type === 'CHECKLIST' && checklistItems.length > 0 && (
                  <div className="space-y-1 max-h-[56px] overflow-y-auto no-scrollbar pr-0.5">
                    {checklistItems.map((item, idx) => {
                      const done = completedChecklistIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={isDateLocked || isCompleted}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleChecklistItem(item.id);
                          }}
                          className={clsx(
                            'w-full px-1.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-1 min-w-0 transition-all text-left',
                            done
                              ? 'bg-emerald-500 border-emerald-600 text-white'
                              : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-emerald-50/70'
                          )}
                        >
                          <span className="truncate">{idx + 1}. {item.text}</span>
                          {done && <Check size={9} strokeWidth={3} className="shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {habit.type === 'NUMERIC' && (
                  <NumericCounterControl
                    value={currentNum}
                    hasLogged={dayLog?.valueNumeric !== undefined}
                    goal={numericGoal}
                    unit={numericUnit}
                    operator={numericOperator}
                    isCompleted={isCompleted}
                    isLocked={isNumericLocked}
                    compact
                    onCommitValue={handleCommitNumeric}
                    onLockDay={handleLockDay}
                    onLockedAttempt={handleLockedAttempt}
                  />
                )}

                {habit.type === 'TIMER' && (
                  <TimerTrackerControl
                    loggedSeconds={currentTimerSecs}
                    hasLogged={dayLog?.valueTimerSeconds !== undefined}
                    targetSeconds={targetSeconds}
                    operator={timerOperator}
                    isCompleted={isCompleted}
                    isLocked={isTimerLocked}
                    compact
                    onCommitSeconds={handleCommitTimer}
                    onLockDay={handleLockDay}
                    onLockedAttempt={handleLockedAttempt}
                  />
                )}
              </div>
            </div>

            <div className="pt-1.5 shrink-0">
              {/* PROGRESS BAR */}
              <div className="w-full bg-zinc-100 rounded-full h-1 mb-1.5 overflow-hidden">
                <div
                  className={clsx(
                    'h-full rounded-full transition-all duration-500',
                    isCompleted ? 'bg-emerald-500' : progressPercent > 50 ? 'bg-[#cbbafd]' : 'bg-amber-300'
                  )}
                  style={{ width: `${progressPercent > 0 ? Math.max(5, progressPercent) : 0}%` }}
                />
              </div>

              {/* BOTTOM ROW: STREAK PILL + CHECK / STATUS ACTION */}
              <div className="flex items-center justify-between gap-1">
                <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/60 text-[10px] font-bold shrink-0">
                  <Flame size={10} className="text-amber-500 fill-amber-500" />
                  <span>{currentStreak > 0 ? `${currentStreak}d` : '0d'}</span>
                </div>

                {habit.type === 'PAIR' || habit.type === 'CHECKLIST' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : (habit.type === 'PAIR' ? completedPairSlots.length : completedChecklistIds.length) > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={9} strokeWidth={3} />}
                    <span>{isCompleted ? 'Done' : multiBadgeLabel}</span>
                  </span>
                ) : habit.type === 'NUMERIC' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : currentNum > 0 || dayLog?.valueNumeric !== undefined
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={9} strokeWidth={3} />}
                    <span>
                      {isCompleted
                        ? canModifyNumericAfterComplete && currentNum > numericGoal
                          ? `Done · ${currentNum}`
                          : 'Done'
                        : numericOperator === 'ANY_VALUE'
                        ? `${currentNum}`
                        : `${currentNum}/${numericGoal}`}
                    </span>
                  </span>
                ) : habit.type === 'TIMER' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : currentTimerSecs > 0
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={9} strokeWidth={3} />}
                    <span>{isCompleted ? 'Done' : `${progressPercent}%`}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleYesNo();
                    }}
                    className={clsx(
                      'w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-all shadow-xs shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white cursor-default'
                        : 'bg-zinc-900 text-white hover:bg-zinc-700 active:scale-90'
                    )}
                    title={isCompleted ? 'Done' : 'Mark done'}
                  >
                    <Check size={13} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          /* -------------------- LIST VIEW (RICH HORIZONTAL ROW) -------------------- */
          <>
            {/* TOP ROW: CATEGORY ICON + TITLE + ACTIONS */}
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0 border border-zinc-200/60 shadow-2xs">
                  <CategoryIcon size={18} strokeWidth={2.2} />
                </div>
                <h3 className={clsx('font-display font-bold text-base text-zinc-900 tracking-tight truncate', isCompleted && 'line-through text-zinc-400')}>
                  {habit.name}
                </h3>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onEdit) {
                      if (hasSecurityGuard(user)) {
                        setIsEditSecurityOpen(true);
                      } else {
                        onEdit(habit);
                      }
                    } else {
                      onOpenDetails(habit);
                    }
                  }}
                  className="w-8 h-8 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-800 flex items-center justify-center transition-colors shrink-0"
                  title="Edit Habit"
                >
                  <Edit2 size={15} />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOptionsMenuOpen(true);
                  }}
                  className="w-8 h-8 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-800 flex items-center justify-center transition-colors shrink-0"
                  title="Habit Options (Hold card to open)"
                >
                  <MoreVertical size={16} />
                </button>
              </div>
            </div>

            {/* TAGS ROW: ONGOING STATUS + PRIORITY BADGE */}
            <div className="flex items-center gap-2 mb-3.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 text-zinc-600 text-xs font-semibold">
                <span
                  className={clsx(
                    'w-1.5 h-1.5 rounded-full',
                    isCompleted
                      ? 'bg-emerald-500'
                      : dayLog?.status === 'PARTIAL'
                      ? 'bg-purple-500'
                      : 'bg-amber-500'
                  )}
                />
                {isCompleted
                  ? 'Completed'
                  : (habit.type === 'PAIR' && completedPairSlots.length > 0) ||
                    (habit.type === 'CHECKLIST' && completedChecklistIds.length > 0)
                  ? `Progress (${multiBadgeLabel})`
                  : habit.type === 'NUMERIC' && (currentNum > 0 || dayLog?.valueNumeric !== undefined)
                  ? numericOperator === 'LESS_THAN' && currentNum >= numericGoal
                    ? `Over limit (${currentNum}/${numericGoal})`
                    : numericOperator === 'EXACTLY' && currentNum > numericGoal
                    ? `Over (${currentNum}/${numericGoal})`
                    : numericOperator === 'ANY_VALUE'
                    ? `Logged (${currentNum})`
                    : `Progress (${currentNum}/${numericGoal})`
                  : habit.type === 'TIMER' && currentTimerSecs > 0
                  ? `Progress (${formatTimerClock(currentTimerSecs)})`
                  : 'Ongoing'}
              </span>

              <span className={clsx('inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold', priorityBg)}>
                <Flag size={11} className="fill-current" />
                {priorityLabel}
              </span>

              {/* CATEGORY CUSTOM COLOR BADGE */}
              {category && (
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-2xs"
                  style={{
                    backgroundColor: `${category.color || '#6366f1'}15`,
                    color: category.color || '#6366f1',
                    borderColor: `${category.color || '#6366f1'}35`,
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: category.color || '#6366f1' }}
                  />
                  {category.name}
                </span>
              )}

              {habit.type === 'PAIR' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold">
                  <Link2 size={11} />
                  {multiBadgeLabel}
                </span>
              )}

              {habit.type === 'CHECKLIST' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                  <CheckSquare size={11} />
                  {multiBadgeLabel}
                </span>
              )}
            </div>

            {/* PAIR SLOTS GROUP (LEFT o—|—o RIGHT) */}
            {habit.type === 'PAIR' && pairList.length > 0 && (
              <div className="mb-3.5">
                <PairSlotsGroup
                  pairs={pairList}
                  completedSlotIds={completedPairSlots}
                  onToggleSlot={handleTogglePairSlot}
                  readOnly={isDateLocked || isCompleted}
                />
              </div>
            )}

            {/* MULTI-PART CHECKLIST GROUP (3-6+ ITEMS) */}
            {habit.type === 'CHECKLIST' && checklistItems.length > 0 && (
              <div className="mb-3.5">
                <ChecklistPartsGroup
                  items={checklistItems}
                  completedItemIds={completedChecklistIds}
                  onToggleItem={handleToggleChecklistItem}
                  showStarBadges={habit.config.checklist?.successCondition === 'STARRED_ONLY'}
                  readOnly={isDateLocked || isCompleted}
                />
              </div>
            )}

            {/* NUMERIC STEPPER & DIRECT INPUT */}
            {habit.type === 'NUMERIC' && (
              <div className="mb-3.5">
                <NumericCounterControl
                  value={currentNum}
                  hasLogged={dayLog?.valueNumeric !== undefined}
                  goal={numericGoal}
                  unit={numericUnit}
                  operator={numericOperator}
                  isCompleted={isCompleted}
                  isLocked={isNumericLocked}
                  onCommitValue={handleCommitNumeric}
                  onLockDay={handleLockDay}
                  onLockedAttempt={handleLockedAttempt}
                />
              </div>
            )}

            {/* TIMER STOPWATCH & DURATION TRACKER */}
            {habit.type === 'TIMER' && (
              <div className="mb-3.5">
                <TimerTrackerControl
                  loggedSeconds={currentTimerSecs}
                  hasLogged={dayLog?.valueTimerSeconds !== undefined}
                  targetSeconds={targetSeconds}
                  operator={timerOperator}
                  isCompleted={isCompleted}
                  isLocked={isTimerLocked}
                  onCommitSeconds={handleCommitTimer}
                  onLockDay={handleLockDay}
                  onLockedAttempt={handleLockedAttempt}
                />
              </div>
            )}

            {/* PROGRESS BAR */}
            <div className="w-full bg-zinc-100 rounded-full h-2 mb-4 overflow-hidden p-0.5 border border-zinc-200/40">
              <div
                className={clsx(
                  'h-full rounded-full transition-all duration-500',
                  isCompleted ? 'bg-emerald-500' : progressPercent > 50 ? 'bg-[#cbbafd]' : 'bg-amber-300'
                )}
                style={{ width: `${progressPercent > 0 ? Math.max(5, progressPercent) : 0}%` }}
              />
            </div>

            {/* FOOTER ROW: STREAK BADGE + DATE + CHECK / STATUS ACTION */}
            <div className="flex items-center justify-between gap-3 pt-1">
              {/* Dynamic Streak Badge (Replaced dummy avatars) */}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200/60 text-xs font-bold shrink-0">
                <Flame size={13} className="text-amber-500 fill-amber-500" />
                <span>{currentStreak > 0 ? `${currentStreak}d Streak` : '0d Streak'}</span>
              </div>

              {/* Right side: Date + Action */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-zinc-100 text-zinc-600 text-xs font-medium">
                  <Calendar size={12} />
                  <span>{format(parseISO(dateKey), 'dd MMM')}</span>
                </div>

                {habit.type === 'PAIR' || habit.type === 'CHECKLIST' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : (habit.type === 'PAIR' ? completedPairSlots.length : completedChecklistIds.length) > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={12} strokeWidth={3} />}
                    <span>
                      {isCompleted
                        ? 'Done'
                        : `${progressPercent}% (${multiBadgeLabel})`}
                    </span>
                  </span>
                ) : habit.type === 'NUMERIC' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-mono font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : currentNum > 0 || dayLog?.valueNumeric !== undefined
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={12} strokeWidth={3} />}
                    <span>
                      {isCompleted
                        ? canModifyNumericAfterComplete && currentNum > numericGoal
                          ? `Done · ${currentNum}`
                          : 'Done'
                        : numericOperator === 'LESS_THAN' && currentNum >= numericGoal
                        ? `Over (${currentNum}/${numericGoal})`
                        : numericOperator === 'EXACTLY' && currentNum > numericGoal
                        ? `Over (${currentNum}/${numericGoal})`
                        : numericOperator === 'ANY_VALUE'
                        ? `${currentNum} ${numericUnit}`.trim()
                        : `${progressPercent}% (${currentNum}/${numericGoal})`}
                    </span>
                  </span>
                ) : habit.type === 'TIMER' ? (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-mono font-bold shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : currentTimerSecs > 0
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-zinc-100 text-zinc-600'
                    )}
                  >
                    {isCompleted && <Check size={12} strokeWidth={3} />}
                    <span>
                      {isCompleted
                        ? 'Done'
                        : currentTimerSecs > 0
                        ? `${progressPercent}% · ${formatTimerClock(currentTimerSecs)}`
                        : `${progressPercent}%`}
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleYesNo();
                    }}
                    className={clsx(
                      'w-8 h-8 rounded-full flex items-center justify-center transition-all shadow-xs shrink-0',
                      isCompleted
                        ? 'bg-emerald-500 text-white cursor-default'
                        : 'bg-zinc-900 text-white hover:bg-zinc-700 active:scale-95'
                    )}
                    title={isCompleted ? 'Done' : 'Mark done'}
                  >
                    <Check size={16} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <HabitActionsModal
        habit={habit}
        subtitle={currentStreak > 0 ? `${currentStreak}d Streak` : '0d Streak'}
        isOpen={isOptionsMenuOpen}
        onClose={() => setIsOptionsMenuOpen(false)}
        onOpenDetails={onOpenDetails}
        onEdit={onEdit}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        isFirst={isFirst}
        isLast={isLast}
      />

      {isEditSecurityOpen && onEdit && (
        <SecurityModal
          isOpen={isEditSecurityOpen}
          onClose={() => setIsEditSecurityOpen(false)}
          onSuccess={() => {
            setIsEditSecurityOpen(false);
            onEdit(habit);
          }}
          title="Authorize Habit Editing"
          actionTitle={`Edit Habit: "${habit.name}"`}
        />
      )}
    </>
  );
};
