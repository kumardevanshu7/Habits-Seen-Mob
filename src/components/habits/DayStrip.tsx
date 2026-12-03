import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { getDueHabitsForDate } from '../../utils/dateMath';
import { useTodayKey } from '../../hooks/useTodayKey';
import {
  format,
  subDays,
  addDays,
  parseISO,
  differenceInCalendarDays,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  addMonths,
  subMonths,
  isAfter,
  startOfDay,
} from 'date-fns';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Calendar, Eye, CheckCircle2, Sparkles } from 'lucide-react';
import { useDragScroll } from '../../hooks/useDragScroll';
import { Modal } from '../ui/Modal';

export const DayStrip: React.FC = () => {
  const habits = useAppStore((s) => s.habits);
  const logs = useAppStore((s) => s.logs);
  const selectedDate = useAppStore((s) => s.selectedDate);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const todayKey = useTodayKey();
  const [anchorDate, setAnchorDate] = useState(() => parseISO(selectedDate));
  const [isMonthModalOpen, setIsMonthModalOpen] = useState(false);
  const [modalMonth, setModalMonth] = useState(() => parseISO(selectedDate));

  const { ref: dayStripRef, isDragging: isStripDragging, events: stripDragEvents } =
    useDragScroll<HTMLDivElement>();

  // Filter out archived habits
  const activeHabits = useMemo(() => habits.filter((h) => !h.isArchived), [habits]);

  // Smooth / Immediate helper to align date in visible strip
  const scrollToDateKey = (
    targetDateKey: string,
    behavior: ScrollBehavior = 'auto',
    forceStart: boolean = false
  ) => {
    if (!dayStripRef.current) return;
    const container = dayStripRef.current;
    const targetEl = container.querySelector<HTMLElement>(`[data-date-key="${targetDateKey}"]`);
    if (!targetEl) return;

    const containerLeft = container.scrollLeft;
    const containerRight = containerLeft + container.clientWidth;
    const elLeft = targetEl.offsetLeft - container.offsetLeft;
    const elRight = elLeft + targetEl.offsetWidth;

    if (forceStart) {
      container.scrollTo({
        left: Math.max(0, elLeft - 4),
        behavior,
      });
    } else {
      const isVisible = elLeft >= containerLeft + 8 && elRight <= containerRight - 8;
      if (!isVisible) {
        if (elLeft < containerLeft) {
          container.scrollTo({ left: Math.max(0, elLeft - 4), behavior });
        } else {
          container.scrollTo({ left: Math.max(0, elRight - container.clientWidth + 4), behavior });
        }
      }
    }
  };

  // 1. Initial Mount: Ensure active date (Today / selectedDate) is immediately visible at the front
  useEffect(() => {
    const target = selectedDate || todayKey;
    scrollToDateKey(target, 'auto', true);

    const rafId = requestAnimationFrame(() => {
      scrollToDateKey(target, 'auto', true);
    });

    const t1 = setTimeout(() => scrollToDateKey(target, 'auto', true), 60);
    const t2 = setTimeout(() => scrollToDateKey(target, 'auto', true), 180);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  // 2. Visibility change: When user returns to app from background, align current date
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const target = selectedDate || todayKey;
        scrollToDateKey(target, 'auto', true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [selectedDate, todayKey]);

  // Center anchor only when selectedDate explicitly changes to a date outside the current window
  const prevSelectedDateRef = useRef(selectedDate);
  useEffect(() => {
    if (prevSelectedDateRef.current === selectedDate) return;
    prevSelectedDateRef.current = selectedDate;
    try {
      const parsed = parseISO(selectedDate);
      const diff = Math.abs(differenceInCalendarDays(parsed, anchorDate));
      if (diff > 7) {
        setAnchorDate(parsed);
      }
      scrollToDateKey(selectedDate, 'smooth', false);
    } catch {
      // Ignore invalid date parsing
    }
  }, [selectedDate, anchorDate]);

  // Generate 22 continuous days (-7 to +14 days around anchor date)
  const days = Array.from({ length: 22 }, (_, i) => addDays(anchorDate, i - 7));

  // Current active month & year label
  const monthYearLabel = format(anchorDate, 'MMMM yyyy');

  const handlePrevWeek = () => {
    const newAnchor = subDays(anchorDate, 7);
    setAnchorDate(newAnchor);
    const scrollTarget = format(newAnchor, 'yyyy-MM-dd');
    setTimeout(() => scrollToDateKey(scrollTarget, 'smooth', true), 40);
  };

  const handleNextWeek = () => {
    const newAnchor = addDays(anchorDate, 7);
    setAnchorDate(newAnchor);
    const scrollTarget = format(newAnchor, 'yyyy-MM-dd');
    setTimeout(() => scrollToDateKey(scrollTarget, 'smooth', true), 40);
  };

  const handleTodayClick = () => {
    const today = parseISO(todayKey);
    setAnchorDate(today);
    setSelectedDate(todayKey);
    setTimeout(() => scrollToDateKey(todayKey, 'smooth', true), 40);
  };

  const openMonthModal = () => {
    setModalMonth(anchorDate);
    setIsMonthModalOpen(true);
  };

  const todayStart = useMemo(() => startOfDay(parseISO(todayKey)), [todayKey]);

  // Compute Full Month Calendar Grid & KPI Stats ONLY while modal is open
  const { monthCalendarDays, monthPerfectDaysCount, monthAvgRate } = useMemo(() => {
    if (!isMonthModalOpen) {
      return {
        monthCalendarDays: [] as Date[],
        monthPerfectDaysCount: 0,
        monthAvgRate: 0,
      };
    }

    const mStart = startOfMonth(modalMonth);
    const mEnd = endOfMonth(modalMonth);
    const calStart = startOfWeek(mStart, { weekStartsOn: 0 });
    const calEnd = endOfWeek(mEnd, { weekStartsOn: 0 });
    const calDays = eachDayOfInterval({ start: calStart, end: calEnd });

    const allDaysInMonth = eachDayOfInterval({ start: mStart, end: mEnd });
    let perfectCount = 0;
    let totalDue = 0;
    let totalCompleted = 0;

    allDaysInMonth.forEach((d) => {
      const dKey = format(d, 'yyyy-MM-dd');
      const isPastOrToday = !isAfter(startOfDay(d), todayStart);
      if (isPastOrToday) {
        const due = getDueHabitsForDate(activeHabits, d, logs);
        if (due.length > 0) {
          totalDue += due.length;
          const completed = due.filter((h) => {
            const l = logs[`${h.id}_${dKey}`];
            return l?.status === 'COMPLETED' || l?.status === 'EXCUSED';
          }).length;
          totalCompleted += completed;
          if (completed === due.length) {
            perfectCount += 1;
          }
        }
      }
    });

    return {
      monthCalendarDays: calDays,
      monthPerfectDaysCount: perfectCount,
      monthAvgRate: totalDue > 0 ? Math.round((totalCompleted / totalDue) * 100) : 0,
    };
  }, [isMonthModalOpen, modalMonth, activeHabits, logs, todayStart]);

  const radius = 14;
  const circumference = 2 * Math.PI * radius; // ~87.96

  return (
    <div className="bg-surface-card border border-hairline rounded-3xl p-4 sm:p-5 shadow-xs">
      {/* 1. TOP HEADER: MONTH, YEAR, AND CONTROLS */}
      <div className="flex items-center justify-between mb-3.5 px-1">
        <button
          type="button"
          onClick={openMonthModal}
          className="flex items-center gap-2 group text-left cursor-pointer transition-transform active:scale-95"
          title="Click to view full month calendar grid"
        >
          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-colors">
            <Calendar size={17} className="shrink-0" />
          </div>
          <div className="flex items-center gap-1.5">
            <h2 className="font-display font-bold text-sm sm:text-lg text-ink tracking-tight group-hover:text-primary transition-colors">
              {monthYearLabel}
            </h2>
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-full border border-primary/20 transition-colors">
              <Eye size={11} /> Month
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          {selectedDate !== todayKey && (
            <button
              onClick={handleTodayClick}
              className="text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-full border border-primary/20 transition-colors"
            >
              Today
            </button>
          )}

          <div className="flex items-center gap-1 bg-surface-bone p-1 rounded-full border border-hairline">
            <button
              type="button"
              onClick={handlePrevWeek}
              className="p-1 rounded-full hover:bg-white text-charcoal hover:text-ink transition-colors"
              title="Previous 7 Days"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={handleNextWeek}
              className="p-1 rounded-full hover:bg-white text-charcoal hover:text-ink transition-colors"
              title="Next 7 Days"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. CONTINUOUS DATES STRIP (NO CUTOFFS - DRAG TO SCROLL) */}
      <div
        ref={dayStripRef}
        {...stripDragEvents}
        className={clsx(
          'flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5 select-none cursor-grab active:cursor-grabbing',
          isStripDragging && 'cursor-grabbing'
        )}
      >
        {days.map((day) => {
          const key = format(day, 'yyyy-MM-dd');
          const isSelected = key === selectedDate;
          const isToday = key === todayKey;

          // Compute habits scheduled & completed on this date
          const dueHabits = getDueHabitsForDate(activeHabits, day, logs);
          const completedHabits = dueHabits.filter((h) => {
            const l = logs[`${h.id}_${key}`];
            return l?.status === 'COMPLETED' || l?.status === 'EXCUSED';
          });

          const totalDue = dueHabits.length;
          const totalCompleted = completedHabits.length;
          const completionPercentage =
            totalDue > 0 ? Math.round((totalCompleted / totalDue) * 100) : 0;
          const strokeOffset = circumference - (completionPercentage / 100) * circumference;

          return (
            <button
              key={key}
              data-date-key={key}
              type="button"
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => setSelectedDate(key)}
              title={
                totalDue > 0
                  ? `${format(day, 'EEEE, d MMM yyyy')}: ${totalCompleted}/${totalDue} completed (${completionPercentage}%)`
                  : `${format(day, 'EEEE, d MMM yyyy')}: No habits scheduled`
              }
              className={clsx(
                'flex flex-col items-center justify-center min-w-[58px] sm:min-w-[64px] py-2 px-1.5 rounded-2xl border transition-all select-none shrink-0 gap-0.5',
                isSelected
                  ? 'bg-ink text-white border-ink ring-2 ring-primary shadow-sm scale-105'
                  : 'bg-canvas text-charcoal border-hairline hover:bg-surface-bone hover:text-ink'
              )}
            >
              {/* Day of Week + Today Dot */}
              <div className="flex items-center gap-1">
                <span
                  className={clsx(
                    'text-[10px] uppercase font-bold tracking-wider',
                    isSelected ? 'text-primary' : 'text-stone'
                  )}
                >
                  {format(day, 'EEE')}
                </span>
                {isToday && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                    title="Today"
                  />
                )}
              </div>

              {/* Circular Progress Ring enclosing the Date Number */}
              <div className="relative w-9 h-9 flex items-center justify-center my-0.5">
                <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                  {/* Background Track Circle */}
                  <circle
                    cx="18"
                    cy="18"
                    r={radius}
                    fill="none"
                    stroke={isSelected ? 'rgba(255, 255, 255, 0.2)' : 'currentColor'}
                    strokeWidth="2.5"
                    className={clsx(!isSelected && 'text-stone/20')}
                  />
                  {/* Progress Indicator Circle */}
                  {totalDue > 0 && completionPercentage > 0 && (
                    <circle
                      cx="18"
                      cy="18"
                      r={radius}
                      fill="none"
                      stroke={
                        completionPercentage === 100
                          ? '#10B981'
                          : isSelected
                          ? '#FF758F'
                          : '#F43F5E'
                      }
                      strokeWidth="2.5"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeOffset}
                      strokeLinecap="round"
                      className="transition-all duration-300"
                    />
                  )}
                </svg>

                <span className="absolute font-mono text-xs sm:text-sm font-bold leading-none">
                  {format(day, 'd')}
                </span>
              </div>

              {/* Completion Percentage Badge */}
              <span
                className={clsx(
                  'text-[10px] font-mono font-bold leading-tight',
                  isSelected
                    ? totalDue === 0
                      ? 'text-white/60'
                      : completionPercentage === 100
                      ? 'text-emerald-300'
                      : 'text-white/80'
                    : totalDue === 0
                    ? 'text-stone/50'
                    : completionPercentage === 100
                    ? 'text-emerald-600'
                    : completionPercentage > 0
                    ? 'text-primary'
                    : 'text-stone/60'
                )}
              >
                {totalDue > 0 ? `${completionPercentage}%` : '—'}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. FULL MONTH CALENDAR MODAL */}
      <Modal
        isOpen={isMonthModalOpen}
        onClose={() => setIsMonthModalOpen(false)}
        title="Full Month Calendar"
        subtitle="Inspect daily completion rates and click any date to jump directly to it"
        maxWidth="lg"
      >
        <div className="space-y-4">
          {/* Month Navigation & Metrics Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface-bone rounded-2xl border border-hairline">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => setModalMonth((prev) => subMonths(prev, 1))}
                className="p-1.5 rounded-full hover:bg-white text-charcoal hover:text-ink transition-colors border border-hairline/60 cursor-pointer active:scale-90"
                title="Previous Month"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="font-display font-bold text-base sm:text-lg text-ink min-w-[130px] text-center">
                {format(modalMonth, 'MMMM yyyy')}
              </span>
              <button
                type="button"
                onClick={() => setModalMonth((prev) => addMonths(prev, 1))}
                className="p-1.5 rounded-full hover:bg-white text-charcoal hover:text-ink transition-colors border border-hairline/60 cursor-pointer active:scale-90"
                title="Next Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* Quick KPI stats for this month */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                <CheckCircle2 size={12} /> {monthPerfectDaysCount} Perfect Days
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 shadow-2xs">
                <Sparkles size={12} /> {monthAvgRate}% Completion
              </span>
              {!isSameMonth(modalMonth, todayStart) && (
                <button
                  type="button"
                  onClick={() => setModalMonth(todayStart)}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white hover:bg-surface-bone text-charcoal hover:text-ink border border-hairline transition-colors cursor-pointer shadow-2xs"
                >
                  This Month
                </button>
              )}
            </div>
          </div>

          {/* 7-Day Column Headers */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <span
                key={d}
                className="text-[10px] sm:text-[11px] uppercase font-bold tracking-wider text-charcoal/70 py-1"
              >
                {d}
              </span>
            ))}
          </div>

          {/* Calendar Day Cells Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {monthCalendarDays.map((day) => {
              const dKey = format(day, 'yyyy-MM-dd');
              const inCurrentMonth = isSameMonth(day, modalMonth);
              const isSelected = dKey === selectedDate;
              const isToday = dKey === todayKey;
              const isFuture = isAfter(startOfDay(day), todayStart);

              const dueHabits = getDueHabitsForDate(activeHabits, day, logs);
              const completedHabits = dueHabits.filter((h) => {
                const l = logs[`${h.id}_${dKey}`];
                return l?.status === 'COMPLETED' || l?.status === 'EXCUSED';
              });

              const totalDue = dueHabits.length;
              const totalCompleted = completedHabits.length;
              const pct = totalDue > 0 ? Math.round((totalCompleted / totalDue) * 100) : 0;
              const isPerfect = totalDue > 0 && totalCompleted === totalDue && !isFuture;

              return (
                <button
                  key={dKey}
                  type="button"
                  onClick={() => {
                    setSelectedDate(dKey);
                    setAnchorDate(day);
                    setIsMonthModalOpen(false);
                  }}
                  className={clsx(
                    'flex flex-col items-center justify-between p-1 sm:p-2 rounded-xl sm:rounded-2xl border transition-all text-left relative min-h-[52px] sm:min-h-[64px] group cursor-pointer',
                    !inCurrentMonth && 'opacity-20 bg-surface-bone/30 border-transparent pointer-events-none',
                    inCurrentMonth && !isSelected && isPerfect && 'bg-emerald-50/40 border-emerald-200/70 hover:bg-emerald-50/70',
                    inCurrentMonth && !isSelected && !isPerfect && 'bg-surface-card hover:bg-surface-bone border-hairline/70',
                    isSelected && 'bg-ink text-white border-ink ring-2 ring-primary shadow-sm'
                  )}
                  title={`${format(day, 'EEEE, d MMMM yyyy')}: ${totalCompleted}/${totalDue} completed (${pct}%)`}
                >
                  {/* Date number and Today indicator */}
                  <div className="flex items-center justify-between w-full px-1">
                    <span
                      className={clsx(
                        'font-mono text-xs sm:text-sm font-bold',
                        isSelected ? 'text-white' : inCurrentMonth ? 'text-ink' : 'text-stone/40'
                      )}
                    >
                      {format(day, 'd')}
                    </span>
                    {isToday && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-primary ring-2 ring-primary/20"
                        title="Today"
                      />
                    )}
                  </div>

                  {/* Completion indicator: only for past or today with due habits */}
                  {inCurrentMonth && !isFuture && totalDue > 0 ? (
                    <div className="w-full px-0.5 mt-0.5">
                      <div className="flex items-center justify-center sm:justify-between text-[9.5px] sm:text-[10px] font-mono font-bold leading-none mb-1">
                        <span
                          className={clsx(
                            isPerfect
                              ? isSelected
                                ? 'text-emerald-300'
                                : 'text-emerald-600'
                              : isSelected
                              ? 'text-white/80'
                              : pct > 0
                              ? 'text-amber-600'
                              : 'text-stone/70'
                          )}
                        >
                          {pct}%
                        </span>
                        <span
                          className={clsx(
                            'hidden sm:inline text-[9px] font-mono',
                            isSelected ? 'text-white/60' : 'text-stone/80'
                          )}
                        >
                          {totalCompleted}/{totalDue}
                        </span>
                      </div>
                      <div className="w-full bg-stone/20 h-1 sm:h-1.5 rounded-full overflow-hidden">
                        <div
                          className={clsx(
                            'h-full rounded-full transition-all',
                            isPerfect
                              ? 'bg-emerald-500'
                              : pct >= 50
                              ? 'bg-amber-500'
                              : 'bg-primary'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  ) : inCurrentMonth && isFuture ? (
                    <span className="text-[9px] text-stone/40 font-mono self-center mt-1 sm:mt-2">
                      ·
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Legend and jump footer */}
          <div className="flex items-center justify-between pt-2 border-t border-hairline text-xs text-charcoal flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> 100% Perfect
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> In Progress
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Today
              </span>
            </div>
            <span className="text-[11px] text-stone">
              Click any date to view checklist
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
};
