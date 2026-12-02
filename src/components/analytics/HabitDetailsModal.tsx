import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Habit, HabitLog } from '../../types/habit';
import { useAppStore } from '../../stores/useAppStore';
import { STREAK_CHALLENGES, CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import {
  Flame,
  Trophy,
  Calendar as CalendarIcon,
  Edit2,
  Trash2,
  Award,
  Sparkles,
  Lock,
  CheckCircle2,
  History,
  Clock,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Hash,
} from 'lucide-react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isSameDay,
  subMonths,
  addMonths,
  isAfter,
  startOfDay,
  parseISO,
} from 'date-fns';
import clsx from 'clsx';

import { computeHabitStreaks, evaluateHabitSuccess, getPairSlotIds } from '../../utils/streakEngine';
import { isDateInThisWeek, isDateInThisMonth, getTodayKey } from '../../utils/dateMath';
import { SecurityModal } from '../security/SecurityModal';
import { PairSlotsGroup } from '../habits/PairSlotsGroup';
import { ChecklistPartsGroup } from '../habits/ChecklistPartsGroup';
import { formatTimerClock } from '../habits/TimerTrackerControl';
import {
  JustTrackingDateLogModal,
  formatCompactTimerValue,
  formatReadableTimerValue,
} from '../habits/JustTrackingDateLogModal';

interface HabitDetailsModalProps {
  habit: Habit | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: (habit: Habit) => void;
}

export const HabitDetailsModal: React.FC<HabitDetailsModalProps> = ({
  habit,
  isOpen,
  onClose,
  onEdit,
}) => {
  const { categories, logs, habits, deleteHabit, backfillPastHabitEntries } = useAppStore();
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState(new Date());
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [pendingSecurityAction, setPendingSecurityAction] = useState<{
    type: 'edit' | 'delete' | 'backfill';
    title: string;
  } | null>(null);
  const [isBackfillMode, setIsBackfillMode] = useState(false);
  const [selectedPastDates, setSelectedPastDates] = useState<string[]>([]);
  const [backfillNumericInput, setBackfillNumericInput] = useState<string>('');
  const [backfillTimerSecs, setBackfillTimerSecs] = useState<number>(0);
  const [backfillError, setBackfillError] = useState<string>('');
  const [backfillNotice, setBackfillNotice] = useState<string>('');
  const [isSavingBackfill, setIsSavingBackfill] = useState(false);
  const [justTrackingEditDateKey, setJustTrackingEditDateKey] = useState<string | null>(null);

  const liveHabit = (habit && habits.find((h) => h.id === habit.id)) || habit;

  useEffect(() => {
    setCurrentCalendarMonth(new Date());
    setIsBackfillMode(false);
    setSelectedPastDates([]);
    setBackfillError('');
    setBackfillNotice('');
    setJustTrackingEditDateKey(null);
  }, [habit?.id, isOpen]);

  if (!liveHabit) return null;

  const hasUsedBackfill = Boolean(liveHabit.pastBackfillUsedAt);
  const isJustTracking = liveHabit.frequency?.type === 'JUST_TRACKING';

  const category = categories.find((c) => c.id === liveHabit.categoryId);
  const CategoryIcon =
    CATEGORY_ICONS.find((i) => i.id === category?.icon)?.icon || CATEGORY_ICONS[0].icon;

  // Filter logs for this habit and derive live stats dynamically
  const habitLogs = Object.values(logs || {}).filter((l) => l && l.habitId === liveHabit.id);
  const completedLogs = habitLogs.filter((l) => l.status === 'COMPLETED');
  const excusedLogs = habitLogs.filter((l) => l.status === 'EXCUSED');
  const missedLogs = habitLogs.filter((l) => l.status === 'MISSED' || l.status === 'FAILED');
  const skippedLogs = habitLogs.filter((l) => l.status === 'SKIPPED');
  const totalTracked = habitLogs.length;

  const sortedHabitLogs = [...habitLogs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const displayedLogs = showAllLogs ? sortedHabitLogs : sortedHabitLogs.slice(0, 7);

  const formatSecondsReadable = (totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${totalSecs}s`;
  };

  const renderLogWorkValue = (log: HabitLog) => {
    switch (liveHabit.type) {
      case 'TIMER': {
        const secs = log.valueTimerSeconds ?? 0;
        const targetSecs = liveHabit.config?.timer?.targetSeconds ?? 0;
        return (
          <span className="font-mono text-xs font-bold text-ink">
            {formatSecondsReadable(secs)} <span className="text-stone text-[10px] font-normal">/ {formatSecondsReadable(targetSecs)}</span>
          </span>
        );
      }
      case 'NUMERIC': {
        const num = log.valueNumeric ?? 0;
        const goal = liveHabit.config?.numeric?.goal ?? 1;
        const unit = liveHabit.config?.numeric?.unit ? ` ${liveHabit.config.numeric.unit}` : '';
        return (
          <span className="font-mono text-xs font-bold text-ink">
            {num} <span className="text-stone text-[10px] font-normal">/ {goal}{unit}</span>
          </span>
        );
      }
      case 'CHECKLIST': {
        const done = log.valueChecklistCompletedItemIds?.length ?? 0;
        const total = liveHabit.config?.checklist?.items?.length ?? 0;
        return (
          <span className="font-mono text-xs font-bold text-ink">
            {done} <span className="text-stone text-[10px] font-normal">/ {total} items done</span>
          </span>
        );
      }
      case 'PAIR': {
        const slotIds = getPairSlotIds(liveHabit.config?.pair?.pairs);
        const valid = new Set(slotIds);
        const done = (log.valuePairCompletedSlotIds || []).filter((id) => valid.has(id)).length;
        return (
          <span className="font-mono text-xs font-bold text-ink">
            {done} <span className="text-stone text-[10px] font-normal">/ {slotIds.length} paired</span>
          </span>
        );
      }
      case 'YES_NO':
      default: {
        return (
          <span className="text-xs font-medium text-ink">
            {log.status === 'COMPLETED' ? 'Marked Complete' : 'Incomplete'}
          </span>
        );
      }
    }
  };

  const formatLogDateLabel = (dateStr: string) => {
    try {
      const parsed = parseISO(dateStr);
      if (isSameDay(parsed, new Date())) return 'Today';
      return format(parsed, 'EEE, dd MMM yyyy');
    } catch {
      return dateStr;
    }
  };

  let streakInfo = { currentStreak: 0, bestStreak: 0, unlockedChallenges: [] as number[] };
  try {
    streakInfo = computeHabitStreaks(liveHabit, logs || {});
  } catch (err) {
    console.error('Failed to compute streaks:', err);
  }

  const currentStreak = streakInfo.currentStreak ?? liveHabit.stats?.currentStreak ?? 0;
  const bestStreak = Math.max(streakInfo.bestStreak ?? 0, liveHabit.stats?.bestStreak ?? 0);
  const unlockedBadges = streakInfo.unlockedChallenges?.length
    ? streakInfo.unlockedChallenges
    : (liveHabit.stats?.unlockedChallenges || []);

  const unlockedBadgesCount = STREAK_CHALLENGES.filter(
    (challenge) => bestStreak >= challenge.days || unlockedBadges.includes(challenge.days)
  ).length;

  const timesCompletedThisWeek = habitLogs.filter((l) => l.status === 'COMPLETED' && l.date && isDateInThisWeek(l.date)).length;
  const timesCompletedThisMonth = habitLogs.filter((l) => l.status === 'COMPLETED' && l.date && isDateInThisMonth(l.date)).length;
  const timesCompletedAllTime = completedLogs.length || liveHabit.stats?.timesCompletedAllTime || 0;

  const numericUnit = liveHabit.config?.numeric?.unit?.trim() || '';
  const numericLogs = habitLogs.filter((l) => typeof l.valueNumeric === 'number');
  const numericThisWeek = Number(
    numericLogs
      .filter((l) => l.date && isDateInThisWeek(l.date))
      .reduce((sum, l) => sum + (l.valueNumeric || 0), 0)
      .toFixed(2)
  );
  const numericThisMonth = Number(
    numericLogs
      .filter((l) => l.date && isDateInThisMonth(l.date))
      .reduce((sum, l) => sum + (l.valueNumeric || 0), 0)
      .toFixed(2)
  );
  const numericAllTime = Number(
    numericLogs.reduce((sum, l) => sum + (l.valueNumeric || 0), 0).toFixed(2)
  );
  const numericAvgPerLog =
    numericLogs.length > 0 ? Number((numericAllTime / numericLogs.length).toFixed(1)) : 0;

  const timerLogs = habitLogs.filter((l) => typeof l.valueTimerSeconds === 'number');
  const timerThisWeek = timerLogs
    .filter((l) => l.date && isDateInThisWeek(l.date))
    .reduce((sum, l) => sum + (l.valueTimerSeconds || 0), 0);
  const timerThisMonth = timerLogs
    .filter((l) => l.date && isDateInThisMonth(l.date))
    .reduce((sum, l) => sum + (l.valueTimerSeconds || 0), 0);
  const timerAllTime = timerLogs.reduce((sum, l) => sum + (l.valueTimerSeconds || 0), 0);
  const timerAvgPerSession = timerLogs.length > 0 ? Math.round(timerAllTime / timerLogs.length) : 0;

  const successRate =
    totalTracked > 0 ? Math.round((completedLogs.length / totalTracked) * 100) : 0;

  // Calendar days
  const monthStart = startOfMonth(currentCalendarMonth);
  const monthEnd = endOfMonth(currentCalendarMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const initBackfillDefaults = () => {
    setSelectedPastDates([]);
    setBackfillError('');
    if (liveHabit.type === 'NUMERIC') {
      const cfg = liveHabit.config.numeric;
      const g = cfg?.goal ?? 1;
      const defaultNum = cfg?.operator === 'LESS_THAN' ? Math.max(0, g - 1) : g;
      setBackfillNumericInput(String(defaultNum));
    } else if (liveHabit.type === 'TIMER') {
      const cfg = liveHabit.config.timer;
      const t = cfg?.targetSeconds ?? 900;
      const defaultSecs =
        cfg?.operator === 'LESS_THAN'
          ? Math.max(60, Math.floor(t / 2))
          : cfg?.operator === 'ANY_VALUE'
          ? 300
          : t;
      setBackfillTimerSecs(defaultSecs);
    }
  };

  const handleRequestEdit = () => {
    setPendingSecurityAction({
      type: 'edit',
      title: `Authorize editing habit: "${liveHabit.name}"`,
    });
  };

  const handleRequestBackfill = () => {
    if (hasUsedBackfill) return;
    setPendingSecurityAction({
      type: 'backfill',
      title: `Unlock one-time past entry calendar for "${liveHabit.name}"`,
    });
  };

  const handleRequestDelete = () => {
    setPendingSecurityAction({
      type: 'delete',
      title: `Permanently delete habit: "${liveHabit.name}" and all historical stats`,
    });
  };

  const handleExecuteSecurityAction = async () => {
    if (!pendingSecurityAction) return;
    if (pendingSecurityAction.type === 'edit') {
      onEdit?.(liveHabit);
    } else if (pendingSecurityAction.type === 'backfill') {
      initBackfillDefaults();
      setIsBackfillMode(true);
    } else if (pendingSecurityAction.type === 'delete') {
      await deleteHabit(liveHabit.id);
      onClose();
    }
    setPendingSecurityAction(null);
  };

  const togglePastDate = (dateKey: string) => {
    setBackfillError('');
    setSelectedPastDates((prev) =>
      prev.includes(dateKey) ? prev.filter((d) => d !== dateKey) : [...prev, dateKey].sort()
    );
  };

  const handleSaveBackfill = async () => {
    if (hasUsedBackfill || selectedPastDates.length === 0 || isSavingBackfill) return;
    setBackfillError('');

    const payloadBase: {
      valueYesNo?: boolean;
      valueNumeric?: number;
      valueTimerSeconds?: number;
      valueChecklistCompletedItemIds?: string[];
      valuePairCompletedSlotIds?: string[];
    } = {};

    if (liveHabit.type === 'YES_NO') {
      payloadBase.valueYesNo = true;
    } else if (liveHabit.type === 'NUMERIC') {
      const parsed = Number(backfillNumericInput);
      if (backfillNumericInput.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
        setBackfillError('Enter a valid numeric value.');
        return;
      }
      payloadBase.valueNumeric = parsed;
    } else if (liveHabit.type === 'TIMER') {
      payloadBase.valueTimerSeconds = backfillTimerSecs;
    } else if (liveHabit.type === 'CHECKLIST') {
      payloadBase.valueChecklistCompletedItemIds = (liveHabit.config.checklist?.items || []).map((i) => i.id);
    } else if (liveHabit.type === 'PAIR') {
      payloadBase.valuePairCompletedSlotIds = getPairSlotIds(liveHabit.config.pair?.pairs || []);
    }

    const { isSuccess } = evaluateHabitSuccess(liveHabit, payloadBase);
    if (!isSuccess) {
      if (liveHabit.type === 'NUMERIC') {
        const op = liveHabit.config.numeric?.operator || 'AT_LEAST';
        const g = liveHabit.config.numeric?.goal ?? 1;
        setBackfillError(
          op === 'LESS_THAN'
            ? `Value must be less than ${g} to count as completed.`
            : op === 'EXACTLY'
            ? `Value must be exactly ${g} to count as completed.`
            : op === 'ANY_VALUE'
            ? 'Value must be greater than 0.'
            : `Value must be at least ${g} to count as completed.`
        );
      } else if (liveHabit.type === 'TIMER') {
        const op = liveHabit.config.timer?.operator || 'AT_LEAST';
        const t = liveHabit.config.timer?.targetSeconds ?? 60;
        setBackfillError(
          op === 'LESS_THAN'
            ? `Duration must be less than ${formatTimerClock(t)}.`
            : op === 'ANY_VALUE'
            ? 'Duration must be greater than 0s.'
            : `Duration must be at least ${formatTimerClock(t)}.`
        );
      } else {
        setBackfillError('Entry value does not meet habit completion target.');
      }
      return;
    }

    setIsSavingBackfill(true);
    try {
      const savedCount = await backfillPastHabitEntries(
        liveHabit.id,
        selectedPastDates.map((dateKey) => ({
          dateKey,
          ...payloadBase,
        }))
      );
      setIsBackfillMode(false);
      setSelectedPastDates([]);
      if (savedCount > 0) {
        setBackfillNotice(
          `✅ ${savedCount} past ${savedCount === 1 ? 'entry' : 'entries'} saved & permanently locked (1-time limit used).`
        );
      }
    } finally {
      setIsSavingBackfill(false);
    }
  };

  return (
    <>
      <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={liveHabit.name}
      subtitle={liveHabit.description || 'Habit progress & history'}
      maxWidth="xl"
    >
      <div className="space-y-6">
        {/* HEADER BADGE */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 bg-surface-card rounded-2xl border border-hairline shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shadow-xs shrink-0"
              style={{
                backgroundColor: boostVibrancy(category?.color),
                color: getContrastIconColor(boostVibrancy(category?.color)),
              }}
            >
              <CategoryIcon size={20} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] sm:text-xs font-bold text-charcoal uppercase tracking-wider block truncate">
                {category?.name || 'Category'}
              </span>
              <p className="text-xs sm:text-sm font-semibold text-charcoal truncate">
                Priority: <span className="font-mono text-primary font-bold">{liveHabit.schedule?.priority ?? 50}/100</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {!isJustTracking && (
              <Button
                variant="outline"
                size="sm"
                disabled={hasUsedBackfill}
                onClick={handleRequestBackfill}
                className={clsx(
                  'gap-1 text-xs py-1.5 px-2.5 h-8',
                  hasUsedBackfill && 'opacity-60 cursor-not-allowed'
                )}
                title={hasUsedBackfill ? 'One-time past entry already used' : 'Log past entries (One-time only)'}
              >
                {hasUsedBackfill ? <Lock size={12} /> : <History size={13} />}
                <span>{hasUsedBackfill ? 'Past Used' : 'Past (1×)'}</span>
              </Button>
            )}
            {onEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRequestEdit}
                className="gap-1 text-xs py-1.5 px-2.5 h-8"
              >
                <Edit2 size={13} /> <span className="hidden sm:inline">Edit</span>
              </Button>
            )}
            <Button
              variant="danger"
              size="sm"
              onClick={handleRequestDelete}
              className="gap-1 text-xs py-1.5 px-2.5 h-8"
            >
              <Trash2 size={13} /> <span className="hidden sm:inline">Delete</span>
            </Button>
          </div>
        </div>

        {/* JUST TRACKING FEATURE BANNER */}
        {isJustTracking && (
          <div className="p-3.5 bg-primary/10 border border-primary/20 rounded-2xl flex items-center gap-2.5 animate-in fade-in duration-200">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0 text-primary">
              <Sparkles size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-primary">Just Tracking Mode</span>
                <span className="text-[10px] font-bold text-primary/80 bg-primary/15 px-2 py-0.5 rounded-full">
                  Flexible
                </span>
              </div>
              <p className="text-[11px] text-charcoal mt-0.5 leading-relaxed">
                Not mandatory daily. Log whenever you do it. Missed days do not break streaks or reduce hearts. Completed days lock permanently.
              </p>
            </div>
          </div>
        )}

        {/* PAIR HABIT BREAKDOWN (TODAY) */}
        {liveHabit.type === 'PAIR' && (liveHabit.config.pair?.pairs?.length || 0) > 0 && (
          <div className="p-4 bg-surface-card border border-hairline rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                Linked Pairs (Today)
              </h4>
              <span className="text-[11px] font-semibold text-purple-700">
                Both sides required to finish
              </span>
            </div>
            <PairSlotsGroup
              pairs={liveHabit.config.pair?.pairs || []}
              completedSlotIds={logs?.[`${liveHabit.id}_${getTodayKey()}`]?.valuePairCompletedSlotIds || []}
              readOnly
              compact
            />
          </div>
        )}

        {/* MULTI-PART COMBO BREAKDOWN (TODAY) */}
        {liveHabit.type === 'CHECKLIST' && (liveHabit.config.checklist?.items?.length || 0) > 0 && (
          <div className="p-4 bg-surface-card border border-hairline rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                Habit Parts (Today)
              </h4>
              <span className="text-[11px] font-semibold text-emerald-700">
                Complete parts to finish habit
              </span>
            </div>
            <ChecklistPartsGroup
              items={liveHabit.config.checklist?.items || []}
              completedItemIds={logs?.[`${liveHabit.id}_${getTodayKey()}`]?.valueChecklistCompletedItemIds || []}
              showStarBadges={liveHabit.config.checklist?.successCondition === 'STARRED_ONLY'}
              readOnly
              compact
            />
          </div>
        )}

        {/* 1. STREAK & COMPLETION METRICS GRID */}
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal mb-2 ml-1">
            {isJustTracking ? 'Tracking Frequency Analytics' : 'Streaks & Performance'}
          </h4>
          {isJustTracking ? (
            liveHabit.type === 'NUMERIC' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <CalendarIcon size={14} className="text-primary" /> This Week
                  </span>
                  <p className="font-mono text-2xl font-bold text-primary mt-1">
                    {numericThisWeek}{' '}
                    {numericUnit && <span className="text-xs font-sans text-charcoal">{numericUnit}</span>}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <CalendarIcon size={14} className="text-primary" /> This Month
                  </span>
                  <p className="font-mono text-2xl font-bold text-primary mt-1">
                    {numericThisMonth}{' '}
                    {numericUnit && <span className="text-xs font-sans text-charcoal">{numericUnit}</span>}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <Trophy size={14} className="text-amber-500" /> Total Value
                  </span>
                  <p className="font-mono text-2xl font-bold text-badge-success mt-1">
                    {numericAllTime}{' '}
                    {numericUnit && <span className="text-xs font-sans text-charcoal">{numericUnit}</span>}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <Hash size={14} className="text-violet-500" /> Avg / Log
                  </span>
                  <p className="font-mono text-2xl font-bold text-ink mt-1">
                    {numericAvgPerLog}{' '}
                    <span className="text-xs font-sans text-charcoal">
                      ({completedLogs.length}d)
                    </span>
                  </p>
                </div>
              </div>
            ) : liveHabit.type === 'TIMER' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <Clock size={14} className="text-primary" /> This Week
                  </span>
                  <p className="font-mono text-2xl font-bold text-primary mt-1">
                    {formatReadableTimerValue(timerThisWeek)}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <CalendarIcon size={14} className="text-primary" /> This Month
                  </span>
                  <p className="font-mono text-2xl font-bold text-primary mt-1">
                    {formatReadableTimerValue(timerThisMonth)}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <Trophy size={14} className="text-amber-500" /> Total Time
                  </span>
                  <p className="font-mono text-2xl font-bold text-badge-success mt-1">
                    {formatReadableTimerValue(timerAllTime)}
                  </p>
                </div>

                <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                  <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                    <CheckCircle2 size={14} className="text-violet-500" /> Avg / Session
                  </span>
                  <p className="font-mono text-2xl font-bold text-ink mt-1">
                    {formatReadableTimerValue(timerAvgPerSession)}{' '}
                    <span className="text-xs font-sans text-charcoal">({completedLogs.length}d)</span>
                  </p>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                  <CalendarIcon size={14} className="text-primary" /> This Week
                </span>
                <p className="font-mono text-2xl font-bold text-primary mt-1">
                  {timesCompletedThisWeek}{' '}
                  <span className="text-xs font-sans text-charcoal">times</span>
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                  <CalendarIcon size={14} className="text-primary" /> This Month
                </span>
                <p className="font-mono text-2xl font-bold text-primary mt-1">
                  {timesCompletedThisMonth}{' '}
                  <span className="text-xs font-sans text-charcoal">times</span>
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                  <Trophy size={14} className="text-amber-500" /> All-Time
                </span>
                <p className="font-mono text-2xl font-bold text-badge-success mt-1">
                  {timesCompletedAllTime}{' '}
                  <span className="text-xs font-sans text-charcoal">times</span>
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1 font-medium">
                  <CheckCircle2 size={14} className="text-violet-500" /> Total Check-ins
                </span>
                <p className="font-mono text-2xl font-bold text-ink mt-1">
                  {completedLogs.length}{' '}
                  <span className="text-xs font-sans text-charcoal">days</span>
                </p>
              </div>
            </div>
            )
          ) : (
            <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1">
                  <Flame size={14} className="text-primary" /> Current Streak
                </span>
                <p className="font-mono text-2xl font-bold text-primary mt-1">
                  {currentStreak}{' '}
                  <span className="text-xs font-sans text-charcoal">{currentStreak === 1 ? 'day' : 'days'}</span>
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal flex items-center justify-center gap-1">
                  <Trophy size={14} className="text-amber-500" /> Best Streak
                </span>
                <p className="font-mono text-2xl font-bold text-ink mt-1">
                  {bestStreak}{' '}
                  <span className="text-xs font-sans text-charcoal">{bestStreak === 1 ? 'day' : 'days'}</span>
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal">This Week</span>
                <p className="font-mono text-2xl font-bold text-ink mt-1">
                  {timesCompletedThisWeek}
                </p>
              </div>

              <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl text-center">
                <span className="text-xs text-charcoal">All-Time Completed</span>
                <p className="font-mono text-2xl font-bold text-badge-success mt-1">
                  {timesCompletedAllTime}
                </p>
              </div>
            </div>

            {liveHabit.type === 'NUMERIC' && (
              <div className="grid grid-cols-3 gap-2 p-3 bg-surface-card border border-hairline rounded-2xl text-center">
                <div>
                  <span className="text-[11px] text-charcoal block">Week Total</span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {numericThisWeek}{numericUnit ? ` ${numericUnit}` : ''}
                  </span>
                </div>
                <div className="border-x border-hairline">
                  <span className="text-[11px] text-charcoal block">Month Total</span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {numericThisMonth}{numericUnit ? ` ${numericUnit}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-charcoal block">All-Time Total</span>
                  <span className="font-mono text-sm font-bold text-badge-success">
                    {numericAllTime}{numericUnit ? ` ${numericUnit}` : ''}
                  </span>
                </div>
              </div>
            )}

            {liveHabit.type === 'TIMER' && (
              <div className="grid grid-cols-3 gap-2 p-3 bg-surface-card border border-hairline rounded-2xl text-center">
                <div>
                  <span className="text-[11px] text-charcoal block">Week Time</span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {formatReadableTimerValue(timerThisWeek)}
                  </span>
                </div>
                <div className="border-x border-hairline">
                  <span className="text-[11px] text-charcoal block">Month Time</span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {formatReadableTimerValue(timerThisMonth)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-charcoal block">All-Time Total</span>
                  <span className="font-mono text-sm font-bold text-badge-success">
                    {formatReadableTimerValue(timerAllTime)}
                  </span>
                </div>
              </div>
            )}
            </div>
          )}
        </div>

        {/* 2. SUCCESS VS FAILURE DISTRIBUTION */}
        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal ml-1 truncate">
              {isJustTracking ? 'Consistency & Activity Summary' : 'Consistency & Breakdown'}
            </h4>
            <span className="text-xs font-mono font-bold text-ink bg-surface-bone px-2.5 py-1 rounded-full border border-hairline whitespace-nowrap shrink-0">
              {isJustTracking ? `${completedLogs.length} Completed` : `${successRate}% Success Rate`}
            </span>
          </div>

          <div className="w-full bg-surface-bone h-3 rounded-full overflow-hidden flex">
            <div
              className="bg-badge-success transition-all duration-500"
              style={{ width: `${totalTracked > 0 ? (completedLogs.length / totalTracked) * 100 : isJustTracking && completedLogs.length > 0 ? 100 : 0}%` }}
              title={`Completed: ${completedLogs.length}`}
            />
            {!isJustTracking && (
              <>
                <div
                  className="bg-blue-400 transition-all duration-500"
                  style={{ width: `${totalTracked > 0 ? (excusedLogs.length / totalTracked) * 100 : 0}%` }}
                  title={`Excused: ${excusedLogs.length}`}
                />
                <div
                  className="bg-red-400 transition-all duration-500"
                  style={{ width: `${totalTracked > 0 ? ((missedLogs.length + skippedLogs.length) / totalTracked) * 100 : 0}%` }}
                  title={`Missed/Skipped: ${missedLogs.length + skippedLogs.length}`}
                />
              </>
            )}
          </div>

          <div className="flex items-center justify-around mt-3 text-xs text-charcoal flex-wrap gap-2">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-badge-success" />
              Completed ({completedLogs.length})
            </span>
            {!isJustTracking && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                  Excused ({excusedLogs.length})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                  Missed ({missedLogs.length + skippedLogs.length})
                </span>
              </>
            )}
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              Total Logged: {totalTracked}
            </span>
          </div>
        </div>

        {/* 3. STREAK CHALLENGE TROPHY RACK (10 MILESTONES) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal ml-1 truncate min-w-0">
              Streak Challenge Badges
            </h4>
            <span className="text-xs text-primary font-semibold flex items-center gap-1 whitespace-nowrap shrink-0">
              <Sparkles size={13} className="shrink-0" /> {unlockedBadgesCount} / {STREAK_CHALLENGES.length} Unlocked
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {STREAK_CHALLENGES.map((challenge) => {
              const isUnlocked = bestStreak >= challenge.days || unlockedBadges.includes(challenge.days);
              return (
                <div
                  key={challenge.days}
                  className={clsx(
                    'p-3 rounded-2xl border text-center transition-all flex flex-col items-center justify-center',
                    isUnlocked
                      ? 'bg-amber-50/60 border-amber-300 shadow-xs'
                      : 'bg-surface-bone/60 border-hairline opacity-60'
                  )}
                >
                  <div
                    className={clsx(
                      'w-10 h-10 rounded-full flex items-center justify-center mb-1.5',
                      isUnlocked
                        ? 'bg-amber-500 text-white shadow-sm'
                        : 'bg-stone/30 text-charcoal'
                    )}
                  >
                    <Award size={20} />
                  </div>
                  <span className="font-mono text-xs font-bold text-ink">
                    {challenge.badgeLabel}
                  </span>
                  <span className="text-[11px] font-medium text-charcoal truncate max-w-full">
                    {challenge.title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. INTERACTIVE CALENDAR VIEW */}
        <div className="p-3.5 sm:p-4 bg-surface-card border border-hairline rounded-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal flex items-center gap-1.5 shrink-0">
              <CalendarIcon size={14} className="text-primary" /> Habit Activity Calendar
            </h4>
            <div className="flex items-center gap-1.5 flex-wrap ml-auto">
              {!isBackfillMode && !isJustTracking && (
                <button
                  type="button"
                  disabled={hasUsedBackfill}
                  onClick={handleRequestBackfill}
                  className={clsx(
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all',
                    hasUsedBackfill
                      ? 'bg-surface-bone text-charcoal/60 border-hairline cursor-not-allowed'
                      : 'bg-primary/10 text-primary border-primary/25 hover:bg-primary/20 cursor-pointer active:scale-95'
                  )}
                  title={hasUsedBackfill ? 'One-time past entry already used' : 'Enter missed past dates once via Security check'}
                >
                  {hasUsedBackfill ? <Lock size={11} /> : <Edit2 size={11} />}
                  <span>{hasUsedBackfill ? 'Past Locked (1× Used)' : 'Log Past (1×)'}</span>
                </button>
              )}
              <div className="flex items-center gap-1 bg-surface-bone/60 p-0.5 rounded-full border border-hairline shrink-0">
                <button
                  type="button"
                  aria-label="Previous Month"
                  onClick={() => setCurrentCalendarMonth(subMonths(currentCalendarMonth, 1))}
                  className="w-6 h-6 rounded-full bg-surface-card hover:bg-stone/20 text-charcoal flex items-center justify-center border border-hairline transition-all active:scale-95 cursor-pointer shadow-2xs"
                  title="Previous Month"
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="text-xs font-bold text-ink font-mono px-2 text-center whitespace-nowrap min-w-[100px]">
                  {format(currentCalendarMonth, 'MMMM yyyy')}
                </span>
                <button
                  type="button"
                  aria-label="Next Month"
                  onClick={() => setCurrentCalendarMonth(addMonths(currentCalendarMonth, 1))}
                  className="w-6 h-6 rounded-full bg-surface-card hover:bg-stone/20 text-charcoal flex items-center justify-center border border-hairline transition-all active:scale-95 cursor-pointer shadow-2xs"
                  title="Next Month"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </div>

          {backfillNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
              <span>{backfillNotice}</span>
            </div>
          )}

          {isBackfillMode && !hasUsedBackfill && (
            <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-300 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-amber-950 block">
                    📅 One-Time Past Entries Mode ({selectedPastDates.length} selected)
                  </span>
                  <span className="text-[11px] text-amber-900/80 block mt-0.5">
                    Tap unlogged past dates below. Once saved, they lock forever and this 1-time backfill cannot be repeated.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsBackfillMode(false);
                    setSelectedPastDates([]);
                    setBackfillError('');
                  }}
                  className="text-[11px] font-bold text-charcoal hover:text-ink px-2 py-1 rounded-lg bg-white border border-amber-200 shrink-0"
                >
                  Cancel
                </button>
              </div>

              {liveHabit.type === 'NUMERIC' && (
                <div className="flex items-center justify-between gap-2 p-2.5 bg-white rounded-xl border border-amber-200">
                  <span className="text-xs font-semibold text-ink">
                    Value per selected day ({liveHabit.config.numeric?.unit || 'units'}):
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={backfillNumericInput}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9.]/g, '');
                      setBackfillNumericInput(raw);
                      setBackfillError('');
                    }}
                    className="w-24 text-center font-mono font-bold text-sm px-2.5 py-1.5 rounded-lg border border-hairline bg-surface-bone text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              )}

              {liveHabit.type === 'TIMER' && (() => {
                const targetSecs = liveHabit.config.timer?.targetSeconds || 900;
                const maxSecs = Math.max(Math.ceil(targetSecs * 1.5), targetSecs + 600, 300);
                const stepSecs = maxSecs <= 120 ? 5 : maxSecs <= 1200 ? 30 : 60;
                return (
                  <div className="p-2.5 bg-white rounded-xl border border-amber-200 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">Time per selected day:</span>
                      <span className="font-mono font-bold text-primary">
                        {formatTimerClock(backfillTimerSecs)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxSecs}
                      step={stepSecs}
                      value={Math.min(maxSecs, backfillTimerSecs)}
                      onChange={(e) => {
                        setBackfillTimerSecs(Number(e.target.value));
                        setBackfillError('');
                      }}
                      className="w-full h-2 accent-primary cursor-pointer"
                    />
                  </div>
                );
              })()}

              {backfillError && (
                <p className="text-xs font-semibold text-red-600">{backfillError}</p>
              )}

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={selectedPastDates.length === 0 || isSavingBackfill}
                  onClick={handleSaveBackfill}
                  className="gap-1.5"
                >
                  <Lock size={12} />
                  <span>
                    {isSavingBackfill
                      ? 'Saving...'
                      : `Save ${selectedPastDates.length} Past ${selectedPastDates.length === 1 ? 'Entry' : 'Entries'} (Lock Forever)`}
                  </span>
                </Button>
              </div>
            </div>
          )}

          {/* Calendar Day Grid (Monday First) */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => (
              <span key={idx} className="text-[10px] font-bold text-charcoal py-1">
                {day}
              </span>
            ))}
            {/* Monday-start offset padding */}
            {Array.from({ length: daysInMonth[0] ? (getDay(daysInMonth[0]) + 6) % 7 : 0 }).map((_, idx) => (
              <div key={`offset-${idx}`} className="h-9" />
            ))}
            {daysInMonth.map((day) => {
              const dateKey = format(day, 'yyyy-MM-dd');
              const logKey = `${liveHabit.id}_${dateKey}`;
              const dayLog = logs?.[logKey];
              const isCompleted = dayLog?.status === 'COMPLETED';
              const isPartial = dayLog?.status === 'PARTIAL';
              const isExcused = dayLog?.status === 'EXCUSED';
              const isMissed = dayLog?.status === 'MISSED' || dayLog?.status === 'FAILED';
              const isSkipped = dayLog?.status === 'SKIPPED';
              const isToday = isSameDay(day, new Date());
              const isFuture = isAfter(startOfDay(day), startOfDay(new Date()));
              const todayKey = getTodayKey();
              const isPastSelectable =
                isBackfillMode &&
                !hasUsedBackfill &&
                dateKey < todayKey &&
                !isCompleted &&
                !isExcused &&
                !isSkipped;
              const isJustTrackingClickable = isJustTracking && !isFuture;
              const isSelectedForBackfill = selectedPastDates.includes(dateKey);
              const calValBadge =
                liveHabit.type === 'NUMERIC' && typeof dayLog?.valueNumeric === 'number'
                  ? `${dayLog.valueNumeric}`
                  : liveHabit.type === 'TIMER' && typeof dayLog?.valueTimerSeconds === 'number'
                  ? formatCompactTimerValue(dayLog.valueTimerSeconds)
                  : null;

              return (
                <button
                  type="button"
                  key={dateKey}
                  disabled={!isPastSelectable && !isJustTrackingClickable}
                  onClick={() => {
                    if (isPastSelectable) togglePastDate(dateKey);
                    else if (isJustTrackingClickable) setJustTrackingEditDateKey(dateKey);
                  }}
                  aria-label={`${dateKey} activity`}
                  className={clsx(
                    'h-10 rounded-xl flex flex-col items-center justify-center text-xs font-mono transition-all border select-none',
                    isSelectedForBackfill && 'bg-primary text-white border-primary ring-2 ring-primary/40 font-bold shadow-xs scale-[1.03] cursor-pointer',
                    !isSelectedForBackfill && isCompleted && 'bg-badge-success text-white border-badge-success font-bold shadow-2xs',
                    !isSelectedForBackfill && isPartial && 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
                    !isSelectedForBackfill && isExcused && 'bg-blue-100 text-blue-700 border-blue-300 font-bold',
                    !isSelectedForBackfill && isMissed && 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
                    !isSelectedForBackfill && isSkipped && 'bg-red-100 text-red-600 border-red-200',
                    !isSelectedForBackfill && !dayLog && !isFuture && 'bg-surface-bone text-charcoal border-hairline/60',
                    (isPastSelectable || isJustTrackingClickable) && !isSelectedForBackfill && 'hover:border-primary hover:bg-primary/10 cursor-pointer',
                    isPastSelectable && !isSelectedForBackfill && 'ring-1 ring-amber-400/50',
                    !isPastSelectable && !isJustTrackingClickable && 'cursor-default',
                    isFuture && 'opacity-35 bg-surface-bone/50 text-charcoal/50 border-hairline/30',
                    isToday && !isSelectedForBackfill && !isCompleted && !isPartial && !isExcused && !isMissed && !isSkipped && 'border-primary ring-1 ring-primary/30 font-bold bg-primary/5 text-primary',
                    isToday && (isCompleted || isPartial || isExcused || isMissed || isSkipped) && 'ring-2 ring-primary/50 font-bold'
                  )}
                  title={`${dateKey}: ${
                    isSelectedForBackfill
                      ? 'Selected for 1-time past entry'
                      : isCompleted
                      ? 'Completed'
                      : isPartial
                      ? 'Partial'
                      : isFuture
                      ? 'Upcoming'
                      : isExcused
                      ? `Excused: ${dayLog?.missedReasonText || 'Protected'}`
                      : isMissed
                      ? `Missed: ${dayLog?.missedReasonText || 'Incomplete'}`
                      : isSkipped
                      ? 'Skipped'
                      : isJustTracking
                      ? 'Tap to log or edit'
                      : 'Not Tracked'
                  }`}
                >
                  <span>{format(day, 'd')}</span>
                  {isSelectedForBackfill && (
                    <span className="text-[8px] leading-none font-bold">+ADD</span>
                  )}
                  {!isSelectedForBackfill && calValBadge && (
                    <span className="text-[8px] leading-none font-bold truncate max-w-[34px]">
                      {calValBadge}
                    </span>
                  )}
                  {!isSelectedForBackfill && !calValBadge && isCompleted && (
                    <div className="flex items-center gap-0.5 text-[8px] leading-none">
                      <span>✓</span>
                      {(isJustTracking || dayLog?.isManualLocked || dayLog?.isRetroactiveBackfill) && <Lock size={7} />}
                    </div>
                  )}
                  {!isSelectedForBackfill && !calValBadge && isPartial && <span className="text-[8px] leading-none">•</span>}
                  {!isSelectedForBackfill && isExcused && <span className="text-[8px] leading-none">🛡️</span>}
                  {!isSelectedForBackfill && isMissed && <span className="text-[8px] leading-none">!</span>}
                  {!isSelectedForBackfill && isSkipped && <span className="text-[8px] leading-none">⏭️</span>}
                </button>
              );
            })}
          </div>

          {/* Calendar Helper Info */}
          <div className="mt-3 pt-2.5 border-t border-hairline/70 flex items-center justify-between text-[11px] text-charcoal flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-badge-success shrink-0" /> Completed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" /> Excused
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" /> Missed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" /> Skipped
              </span>
            </div>
            <span className="text-charcoal/75">
              {isJustTracking
                ? '💡 Tap any date above to log or edit its value.'
                : hasUsedBackfill
                ? '🔒 1-time past backfill used.'
                : '💡 Missed a day? Tap "Log Past (1×)" above (one-time).'}
            </span>
          </div>
        </div>

        {/* 5. DETAILED DAILY ACTIVITY LOGS & WORK RECORDED */}
        <div className="p-4 bg-surface-card border border-hairline rounded-2xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <History size={16} className="text-primary shrink-0" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-ink truncate">
                Activity Log
              </h4>
            </div>
            <span className="text-[11px] font-mono font-bold text-charcoal bg-surface-bone px-2.5 py-0.5 rounded-full border border-hairline shrink-0 whitespace-nowrap">
              {sortedHabitLogs.length} {sortedHabitLogs.length === 1 ? 'Record' : 'Records'}
            </span>
          </div>

          {sortedHabitLogs.length === 0 ? (
            <div className="p-6 bg-surface-bone/50 border border-dashed border-hairline rounded-xl text-center text-xs text-charcoal">
              No activity logs recorded yet. Check off this habit on the dashboard to build your log history!
            </div>
          ) : (
            <div className="space-y-3">
              {/* MOBILE CARD VIEW (< sm) */}
              <div className="space-y-2 sm:hidden">
                {displayedLogs.map((log) => {
                  const isDone = log.status === 'COMPLETED';
                  const isPart = log.status === 'PARTIAL';
                  const isExc = log.status === 'EXCUSED';
                  const isMis = log.status === 'MISSED' || log.status === 'FAILED';
                  const isSkip = log.status === 'SKIPPED';
                  return (
                    <div
                      key={log.date}
                      className="p-3 bg-canvas rounded-xl border border-hairline/80 flex flex-col gap-1.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-ink">
                          {formatLogDateLabel(log.date)}
                        </span>
                        <div className="flex items-center gap-1.5">
                        {isDone && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            ✓ Done
                          </span>
                        )}
                        {isPart && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            • Partial
                          </span>
                        )}
                        {isExc && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                            🛡️ Excused
                          </span>
                        )}
                        {isMis && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            ⚠️ Missed
                          </span>
                        )}
                        {isSkip && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            ⏭️ Skipped
                          </span>
                        )}
                        {isJustTracking && (
                          <button
                            type="button"
                            onClick={() => setJustTrackingEditDateKey(log.date)}
                            className="p-1 rounded-lg bg-surface-bone hover:bg-primary/10 text-charcoal hover:text-primary border border-hairline cursor-pointer"
                            title="Edit date entry"
                          >
                            <Edit2 size={11} />
                          </button>
                        )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-hairline/60">
                        <span className="text-charcoal font-medium">Recorded Work:</span>
                        {renderLogWorkValue(log)}
                      </div>

                      {log.missedReasonText && (
                        <div className="text-[11px] text-charcoal bg-surface-bone px-2.5 py-1 rounded-lg border border-hairline/60 italic">
                          "{log.missedReasonText}"
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* DESKTOP / TABLET TABLE VIEW (>= sm) */}
              <div className="hidden sm:block overflow-hidden rounded-xl border border-hairline bg-canvas">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-bone/80 border-b border-hairline text-charcoal font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3.5">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Work / Value Recorded</th>
                      <th className="py-2.5 px-3.5 text-right">Notes / Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline/60">
                    {displayedLogs.map((log) => {
                      const isDone = log.status === 'COMPLETED';
                      const isPart = log.status === 'PARTIAL';
                      const isExc = log.status === 'EXCUSED';
                      const isMis = log.status === 'MISSED' || log.status === 'FAILED';
                      const isSkip = log.status === 'SKIPPED';
                      return (
                        <tr key={log.date} className="hover:bg-surface-bone/40 transition-colors">
                          <td className="py-2.5 px-3.5 font-mono font-bold text-ink whitespace-nowrap">
                            {formatLogDateLabel(log.date)}
                          </td>
                          <td className="py-2.5 px-3">
                            {isDone && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                ✓ Done
                              </span>
                            )}
                            {isPart && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                                • Partial
                              </span>
                            )}
                            {isExc && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
                                🛡️ Excused
                              </span>
                            )}
                            {isMis && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                                ⚠️ Missed
                              </span>
                            )}
                            {isSkip && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 whitespace-nowrap">
                                ⏭️ Skipped
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {renderLogWorkValue(log)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right text-charcoal text-[11px] truncate max-w-[200px]">
                            <div className="inline-flex items-center gap-2 justify-end">
                              <span>{log.missedReasonText ? `"${log.missedReasonText}"` : '—'}</span>
                              {isJustTracking && (
                                <button
                                  type="button"
                                  onClick={() => setJustTrackingEditDateKey(log.date)}
                                  className="p-1 rounded-lg bg-surface-bone hover:bg-primary/10 text-charcoal hover:text-primary border border-hairline cursor-pointer"
                                  title="Edit date entry"
                                >
                                  <Edit2 size={11} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {sortedHabitLogs.length > 7 && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllLogs(!showAllLogs)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-primary-deep px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    <span>{showAllLogs ? 'Show Recent 7 Days' : `View All ${sortedHabitLogs.length} Days`}</span>
                    {showAllLogs ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* FOOTER CLOSE */}
        <div className="flex justify-end pt-2">
          <Button variant="dark" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>

    <JustTrackingDateLogModal
      habit={liveHabit}
      dateKey={justTrackingEditDateKey}
      isOpen={Boolean(justTrackingEditDateKey)}
      onClose={() => setJustTrackingEditDateKey(null)}
    />

    {/* SECURITY VERIFICATION MODAL FOR EDIT / DELETE */}
    <SecurityModal
      isOpen={Boolean(pendingSecurityAction)}
      onClose={() => setPendingSecurityAction(null)}
      title={
        pendingSecurityAction?.type === 'delete'
          ? 'Confirm Habit Deletion'
          : pendingSecurityAction?.type === 'backfill'
          ? 'Authorize 1-Time Past Entry'
          : 'Authorize Habit Editing'
      }
      actionTitle={pendingSecurityAction?.title || ''}
      isDanger={pendingSecurityAction?.type === 'delete'}
      onSuccess={handleExecuteSecurityAction}
    />
  </>
  );
};
