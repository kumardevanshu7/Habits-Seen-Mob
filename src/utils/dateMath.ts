import {
  format,
  differenceInCalendarDays,
  isSameDay,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  isWithinInterval,
} from 'date-fns';
import { Habit, HabitLog } from '../types/habit';

export function getTodayKey(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function formatDateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

// Per-snapshot memoized index of COMPLETED counts per `${habitId}_${period}_${periodKey}`
const periodCompletedIndexCache = new WeakMap<
  Record<string, HabitLog>,
  Map<string, number>
>();

export function getPeriodKeyForDate(
  date: Date,
  period: 'WEEK' | 'MONTH' | 'YEAR'
): string {
  if (period === 'MONTH') return format(date, 'yyyy-MM');
  if (period === 'YEAR') return format(date, 'yyyy');
  return format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

function getOrBuildPeriodIndex(allLogs: Record<string, HabitLog>): Map<string, number> {
  const existing = periodCompletedIndexCache.get(allLogs);
  if (existing) return existing;

  const index = new Map<string, number>();
  for (const log of Object.values(allLogs)) {
    if (!log || log.status !== 'COMPLETED' || !log.date) continue;
    try {
      const d = parseISO(log.date);
      if (Number.isNaN(d.getTime())) continue;
      const weekKey = `${log.habitId}_WEEK_${format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd')}`;
      const monthKey = `${log.habitId}_MONTH_${format(d, 'yyyy-MM')}`;
      const yearKey = `${log.habitId}_YEAR_${format(d, 'yyyy')}`;
      index.set(weekKey, (index.get(weekKey) || 0) + 1);
      index.set(monthKey, (index.get(monthKey) || 0) + 1);
      index.set(yearKey, (index.get(yearKey) || 0) + 1);
    } catch {
      // ignore invalid date strings
    }
  }
  periodCompletedIndexCache.set(allLogs, index);
  return index;
}

export function calculateDaysBetween(startDateStr?: string, endDateStr?: string): number {
  if (!startDateStr || !endDateStr) return 0;
  try {
    const start = parseISO(startDateStr);
    const end = parseISO(endDateStr);
    const diff = differenceInCalendarDays(end, start);
    return diff >= 0 ? diff + 1 : 0;
  } catch {
    return 0;
  }
}

/**
 * Evaluates whether a habit is permanently archived or past its scheduled end date
 */
export function isHabitArchived(habit: Habit, targetDateKey?: string): boolean {
  if (habit.isArchived) return true;
  if (targetDateKey && habit.schedule?.endDate && targetDateKey > habit.schedule.endDate) {
    return true;
  }
  return false;
}

/**
 * Returns all active, non-archived habits scheduled/due on a given date.
 * Excludes JUST_TRACKING habits (which are flexible and never count toward mandatory perfect days or streak penalties).
 */
export function getDueHabitsForDate(
  habits: Habit[],
  targetDate: Date,
  allLogs?: Record<string, HabitLog>
): Habit[] {
  const targetKey = format(targetDate, 'yyyy-MM-dd');
  return habits.filter(
    (h) =>
      !isHabitArchived(h, targetKey) &&
      h.frequency?.type !== 'JUST_TRACKING' &&
      isHabitDueOnDate(h, targetDate, allLogs)
  );
}

export function isHabitDueOnDate(
  habit: Habit,
  targetDate: Date,
  allLogs?: Record<string, HabitLog>
): boolean {
  const targetKey = format(targetDate, 'yyyy-MM-dd');
  const { startDate, endDate } = habit.schedule;

  if (endDate && targetKey > endDate) return false;

  // If the user explicitly recorded a log (including 1-time past backfill before startDate),
  // treat this date as active/due so DayStrip, Month Calendar, HabitsView, and Perfect Day stats include it.
  const existingLog = allLogs?.[`${habit.id}_${targetKey}`];
  if (
    existingLog &&
    (existingLog.status === 'COMPLETED' ||
      existingLog.status === 'EXCUSED' ||
      existingLog.status === 'SKIPPED' ||
      existingLog.status === 'MISSED' ||
      existingLog.status === 'FAILED')
  ) {
    return true;
  }

  // Bound check (only when there is no explicit recorded log on targetKey)
  if (startDate && targetKey < startDate) return false;

  const { type, daysOfWeek, daysOfMonth, daysOfYear, repeatEveryDays, daysPerPeriod } = habit.frequency;

  switch (type) {
    case 'JUST_TRACKING':
      return true;

    case 'EVERYDAY':
      return true;

    case 'SPECIFIC_DAYS_OF_WEEK': {
      // getDay() gives 0 for Sunday, 1 for Monday, etc.
      const day = targetDate.getDay();
      return Array.isArray(daysOfWeek) ? daysOfWeek.includes(day) : false;
    }

    case 'SPECIFIC_DAYS_OF_MONTH': {
      if (!Array.isArray(daysOfMonth)) return false;
      const dayOfMonth = targetDate.getDate();
      const lastDayOfMonth = endOfMonth(targetDate).getDate();
      // If target is the last day of month (e.g. Feb 28, Apr 30), match scheduled days beyond the month length
      if (dayOfMonth === lastDayOfMonth && daysOfMonth.some((d) => d >= lastDayOfMonth)) {
        return true;
      }
      return daysOfMonth.includes(dayOfMonth);
    }

    case 'SPECIFIC_DAYS_OF_YEAR': {
      const monthDay = format(targetDate, 'MM-dd');
      return Array.isArray(daysOfYear) ? daysOfYear.includes(monthDay) : false;
    }

    case 'DAYS_PER_PERIOD': {
      if (!daysPerPeriod) return true;
      const { targetCount, period } = daysPerPeriod;
      if (!allLogs) return true;

      // If targetDate was explicitly completed, it is due & completed
      const logToday = allLogs[`${habit.id}_${targetKey}`];
      if (logToday && (logToday.status === 'COMPLETED' || logToday.status === 'EXCUSED')) {
        return true;
      }

      const pKey = getPeriodKeyForDate(targetDate, period);
      const index = getOrBuildPeriodIndex(allLogs);
      const completedCount = index.get(`${habit.id}_${period}_${pKey}`) || 0;

      // Due only while target count in period is not yet met
      return completedCount < targetCount;
    }

    case 'INTERVAL_REPEAT': {
      const anchorStr =
        startDate ||
        (habit.createdAt ? format(parseISO(habit.createdAt), 'yyyy-MM-dd') : getTodayKey());
      const start = parseISO(anchorStr);
      const diff = differenceInCalendarDays(targetDate, start);
      if (diff < 0) return false;
      const interval = repeatEveryDays && repeatEveryDays > 0 ? repeatEveryDays : 1;
      return diff % interval === 0;
    }

    default:
      return true;
  }
}

export function isDateInThisWeek(dateKey: string): boolean {
  if (!dateKey) return false;
  try {
    const date = parseISO(dateKey);
    const now = new Date();
    return isWithinInterval(date, {
      start: startOfWeek(now, { weekStartsOn: 1 }),
      end: endOfWeek(now, { weekStartsOn: 1 }),
    });
  } catch {
    return false;
  }
}

export function isDateInThisMonth(dateKey: string): boolean {
  if (!dateKey) return false;
  try {
    const date = parseISO(dateKey);
    const now = new Date();
    return isWithinInterval(date, {
      start: startOfMonth(now),
      end: endOfMonth(now),
    });
  } catch {
    return false;
  }
}

export function isDateInThisYear(dateKey: string): boolean {
  if (!dateKey) return false;
  try {
    const date = parseISO(dateKey);
    const now = new Date();
    return isWithinInterval(date, {
      start: startOfYear(now),
      end: endOfYear(now),
    });
  } catch {
    return false;
  }
}

export function formatSecondsToHMS(totalSeconds: number): {
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const formatted = `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  return { hours, minutes, seconds, formatted };
}

export function parseHMSToSeconds(hours: number, minutes: number, seconds: number): number {
  const h = Math.max(0, Number(hours) || 0);
  const m = Math.max(0, Math.min(59, Number(minutes) || 0));
  const s = Math.max(0, Math.min(59, Number(seconds) || 0));
  return h * 3600 + m * 60 + s;
}
