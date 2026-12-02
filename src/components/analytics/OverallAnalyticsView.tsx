import React from 'react';
import { useAppStore, deduplicateCategories } from '../../stores/useAppStore';
import { WILL_HABIT_TIERS, CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { levelFromXp, GAME_RULES } from '../../constants/gamification';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import { isChallengeActive } from '../../utils/challengeState';
import { computeHabitStreaks } from '../../utils/streakEngine';
import { formatReadableTimerValue } from '../habits/JustTrackingDateLogModal';
import {
  Award,
  Flame,
  CheckCircle2,
  Calendar,
  Layers,
  ShieldCheck,
  TrendingUp,
  PieChart,
  Target,
  Sparkles,
  Clock,
  CheckSquare,
  Hash,
  ToggleLeft,
  Zap,
  Heart,
  Skull,
  Trophy,
  BarChart2,
  ChevronRight,
  Sun,
  Sunset,
  Moon,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  Compass,
  Hourglass,
  RotateCcw,
} from 'lucide-react';
import {
  eachDayOfInterval,
  format,
  subDays,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  isWithinInterval,
} from 'date-fns';
import clsx from 'clsx';
import { Habit } from '../../types/habit';

interface OverallAnalyticsViewProps {
  onOpenHabitDetails?: (habit: Habit) => void;
}

export const OverallAnalyticsView: React.FC<OverallAnalyticsViewProps> = ({
  onOpenHabitDetails,
}) => {
  const { user, habits, logs, habitBreaks, categories, challenges } = useAppStore();

  const userLevel = user?.gamification?.level ?? 1;
  const userXp = user?.gamification?.totalXp ?? 0;
  const userTitle = user?.gamification?.levelTitle ?? 'Will Habit Initiate';

  const lvlInfo = levelFromXp(userXp);
  const currentTier =
    WILL_HABIT_TIERS.find((t) => t.level === userLevel) || WILL_HABIT_TIERS[0];
  const nextTier = WILL_HABIT_TIERS.find((t) => t.level === userLevel + 1);
  const xpProgress = lvlInfo.progress * 100;

  // Live streaks per habit so backfilled & same-day completions never show stale stats
  const liveStreaksByHabitId = React.useMemo(() => {
    const map: Record<string, { currentStreak: number; bestStreak: number }> = {};
    for (const h of habits) {
      const s = computeHabitStreaks(h, logs || {});
      map[h.id] = {
        currentStreak: Math.max(s.currentStreak ?? 0, 0),
        bestStreak: Math.max(s.bestStreak ?? 0, h.stats?.bestStreak ?? 0),
      };
    }
    return map;
  }, [habits, logs]);

  // Total Completed Logs & Live Consistency
  const allLogsArray = Object.values(logs);
  const totalCompletedLogs = allLogsArray.filter((l) => l.status === 'COMPLETED').length;
  const completedOrExcusedLogsCount = allLogsArray.filter(
    (l) => l.status === 'COMPLETED' || l.status === 'EXCUSED'
  ).length;
  const userConsistency =
    allLogsArray.length > 0
      ? Math.round((completedOrExcusedLogsCount / allLogsArray.length) * 100)
      : (user?.gamification?.consistencyScore ?? 100);
  const bestOverallStreak = habits.reduce(
    (max, h) => Math.max(max, liveStreaksByHabitId[h.id]?.bestStreak ?? h.stats?.bestStreak ?? 0),
    0
  );

  // Weekly & Monthly Stats Calculation
  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  const weeklyLogs = allLogsArray.filter((l) => {
    try {
      const d = parseISO(l.date);
      return isWithinInterval(d, { start: weekStart, end: weekEnd });
    } catch {
      return false;
    }
  });
  const weeklyCompleted = weeklyLogs.filter((l) => l.status === 'COMPLETED').length;
  const weeklyRate = weeklyLogs.length > 0 ? Math.round((weeklyCompleted / weeklyLogs.length) * 100) : 0;

  const monthlyLogs = allLogsArray.filter((l) => {
    try {
      const d = parseISO(l.date);
      return isWithinInterval(d, { start: monthStart, end: monthEnd });
    } catch {
      return false;
    }
  });
  const monthlyCompleted = monthlyLogs.filter((l) => l.status === 'COMPLETED').length;
  const monthlyRate = monthlyLogs.length > 0 ? Math.round((monthlyCompleted / monthlyLogs.length) * 100) : 0;

  // Habit Type Breakdown
  const yesNoCount = habits.filter((h) => h.type === 'YES_NO').length;
  const numericCount = habits.filter((h) => h.type === 'NUMERIC').length;
  const timerCount = habits.filter((h) => h.type === 'TIMER').length;
  const checklistCount = habits.filter((h) => h.type === 'CHECKLIST').length;

  // Day of the Week Consistency (Monday-first: Mon..Sun)
  const dayOrder = [1, 2, 3, 4, 5, 6, 0];
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayStats = dayNames.map((name, idx) => {
    const dayOfWeek = dayOrder[idx];
    const dayLogs = allLogsArray.filter((l) => {
      try {
        return parseISO(l.date).getDay() === dayOfWeek;
      } catch {
        return false;
      }
    });
    const completed = dayLogs.filter((l) => l.status === 'COMPLETED').length;
    const rate = dayLogs.length > 0 ? Math.round((completed / dayLogs.length) * 100) : 0;
    return { name, dayIndex: dayOfWeek, total: dayLogs.length, completed, rate };
  });

  // 120-Day Activity Heatmap Matrix & Pre-aggregated Completions Lookup
  const pastYearDays = eachDayOfInterval({
    start: subDays(now, 119),
    end: now,
  });

  const completionsByDate = React.useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of allLogsArray) {
      if (l.status === 'COMPLETED' && l.date) {
        map[l.date] = (map[l.date] || 0) + 1;
      }
    }
    return map;
  }, [logs]);

  // --- DEEP ANALYTICS METRICS ---
  // 1. Circadian / Peak Discipline Execution Window
  const timeBuckets = {
    morning: 0,   // 05:00 - 11:59
    afternoon: 0, // 12:00 - 16:59
    evening: 0,   // 17:00 - 21:59
    night: 0,     // 22:00 - 04:59
  };
  let timestampedCount = 0;

  allLogsArray.forEach((l) => {
    if (l.status !== 'COMPLETED') return;
    const t = l.loggedAt || (l as any).completedAt;
    if (t) {
      try {
        const parsed = parseISO(t);
        const h = parsed.getHours();
        if (h >= 5 && h < 12) timeBuckets.morning++;
        else if (h >= 12 && h < 17) timeBuckets.afternoon++;
        else if (h >= 17 && h < 22) timeBuckets.evening++;
        else timeBuckets.night++;
        timestampedCount++;
      } catch {
        // ignore parsing error
      }
    }
  });

  const getBucketPct = (count: number) =>
    timestampedCount > 0 ? Math.round((count / timestampedCount) * 100) : 0;

  const bucketEntries = [
    { key: 'Morning', sub: '5 AM - 12 PM', count: timeBuckets.morning, pct: getBucketPct(timeBuckets.morning) },
    { key: 'Afternoon', sub: '12 PM - 5 PM', count: timeBuckets.afternoon, pct: getBucketPct(timeBuckets.afternoon) },
    { key: 'Evening', sub: '5 PM - 10 PM', count: timeBuckets.evening, pct: getBucketPct(timeBuckets.evening) },
    { key: 'Night', sub: '10 PM - 5 AM', count: timeBuckets.night, pct: getBucketPct(timeBuckets.night) },
  ];
  const peakBucket = bucketEntries.reduce((prev, curr) => (curr.count > prev.count ? curr : prev), bucketEntries[0]);

  // 2. Perfect Days Velocity & Willpower Ledger
  const perfectDaysList = user?.gamification?.perfectDaysCompleted || [];
  const totalPerfectDays = perfectDaysList.length;
  const thirtyDaysAgoKey = format(subDays(now, 30), 'yyyy-MM-dd');
  const past30dPerfectDays = perfectDaysList.filter((k) => k >= thirtyDaysAgoKey).length;
  const perfectDaysXpGenerated = totalPerfectDays * GAME_RULES.PERFECT_DAY_XP_BONUS;

  // 3. Habit Streak Health Quadrants (Strictly for scheduled streak habits, excludes Just Tracking)
  const streakHabitsList = habits.filter(
    (h) => !h.isArchived && h.frequency?.type !== 'JUST_TRACKING'
  );
  const masteryHabitsCount = streakHabitsList.filter(
    (h) => (liveStreaksByHabitId[h.id]?.currentStreak ?? h.stats?.currentStreak ?? 0) >= 30
  ).length;
  const momentumHabitsCount = streakHabitsList.filter((h) => {
    const s = liveStreaksByHabitId[h.id]?.currentStreak ?? h.stats?.currentStreak ?? 0;
    return s >= 7 && s < 30;
  }).length;
  const formingHabitsCount = streakHabitsList.filter((h) => {
    const s = liveStreaksByHabitId[h.id]?.currentStreak ?? h.stats?.currentStreak ?? 0;
    return s >= 1 && s < 7;
  }).length;
  const atRiskHabitsCount = streakHabitsList.filter(
    (h) => (liveStreaksByHabitId[h.id]?.currentStreak ?? h.stats?.currentStreak ?? 0) === 0
  ).length;
  const excusedShieldCount = allLogsArray.filter((l) => l.status === 'EXCUSED').length;

  // 4. Focus Hours & Sobriety Ledger
  const totalTimerSeconds = allLogsArray.reduce((acc, l) => acc + (l.valueTimerSeconds || 0), 0);
  const focusHours = Math.floor(totalTimerSeconds / 3600);
  const focusMins = Math.floor((totalTimerSeconds % 3600) / 60);

  const activeHabitBreaks = habitBreaks.filter((b) => !b.isArchived);
  let longestSobrietyHours = 0;
  activeHabitBreaks.forEach((hb) => {
    try {
      const s = parseISO(hb.startedAt);
      const diffMs = now.getTime() - s.getTime();
      if (diffMs > 0) {
        const hours = Math.floor(diffMs / (1000 * 60 * 60));
        if (hours > longestSobrietyHours) longestSobrietyHours = hours;
      }
    } catch {
      // ignore
    }
  });
  const longestSobrietyDays = Math.floor(longestSobrietyHours / 24);

  // 5. 4-Week Rolling Consistency Velocity
  const fourWeeks = [3, 2, 1, 0].map((weeksAgo) => {
    const targetDate = subDays(now, weeksAgo * 7);
    const wStart = startOfWeek(targetDate, { weekStartsOn: 1 });
    const wEnd = endOfWeek(targetDate, { weekStartsOn: 1 });
    const weekLogs = allLogsArray.filter((l) => {
      try {
        const d = parseISO(l.date);
        return isWithinInterval(d, { start: wStart, end: wEnd });
      } catch {
        return false;
      }
    });
    const completed = weekLogs.filter((l) => l.status === 'COMPLETED').length;
    const rate = weekLogs.length > 0 ? Math.round((completed / weekLogs.length) * 100) : 0;
    const label =
      weeksAgo === 0
        ? 'Current Wk'
        : weeksAgo === 1
        ? 'Last Wk'
        : `${weeksAgo}w Ago`;
    return { label, completed, total: weekLogs.length, rate };
  });

  const currentWkRate = fourWeeks[3].rate;
  const prevWkRate = fourWeeks[2].rate;
  const velocityDiff = currentWkRate - prevWkRate;

  return (
    <div className="space-y-6">
      {/* 1. WILL HABIT GAMIFICATION CARD */}
      <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-primary to-primary-glow flex items-center justify-center text-white shadow-md">
              <Award size={32} />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-charcoal">
                CURRENT GAMIFICATION TIER
              </span>
              <h3 className="font-display font-bold text-2xl text-ink tracking-tight">
                {userTitle}
              </h3>
              <p className="text-xs text-charcoal">
                Level {userLevel} &bull;{' '}
                <span className="font-mono font-bold text-ink">{userXp} XP</span>{' '}
                Earned
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-xs font-semibold text-charcoal">Global Consistency Score</span>
            <div className="font-mono text-3xl font-bold text-primary">
              {userConsistency}%
            </div>
          </div>
        </div>

        {/* Level XP Progress Bar */}
        <div>
          <div className="flex justify-between text-xs text-charcoal mb-1.5 font-mono">
            <span>Progress: {Math.round(xpProgress)}%</span>
            <span>
              {nextTier ? `${nextTier.minXp - userXp} XP to ${nextTier.title}` : 'MAX TIER ACHIEVED'}
            </span>
          </div>
          <div className="w-full bg-surface-bone h-3 rounded-full overflow-hidden border border-hairline">
            <div
              className="bg-primary h-full rounded-full transition-all duration-700"
              style={{ width: `${xpProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. ENRICHED MACRO METRICS GRID (6 CARDS) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <Layers size={14} className="text-primary" /> Active Habits
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-ink mt-1">
            {habits.filter((h) => !h.isArchived).length}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <CheckCircle2 size={14} className="text-badge-success" /> Total Check-ins
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-badge-success mt-1">
            {totalCompletedLogs}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <Flame size={14} className="text-primary" /> Top Active Streak
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-primary mt-1">
            {bestOverallStreak} <span className="text-xs font-sans text-charcoal">{bestOverallStreak === 1 ? 'day' : 'days'}</span>
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <ShieldCheck size={14} className="text-blue-600" /> Habits Broken
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-blue-600 mt-1">
            {habitBreaks.length}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <TrendingUp size={14} className="text-emerald-600" /> Weekly Rate
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-emerald-600 mt-1">
            {weeklyRate}%
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl">
          <span className="text-xs text-charcoal flex items-center gap-1.5 truncate">
            <Sparkles size={14} className="text-amber-500" /> Monthly Rate
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-amber-600 mt-1">
            {monthlyRate}%
          </p>
        </div>
      </div>

      {/* 3. CATEGORY PERFORMANCE BREAKDOWN */}
      <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="font-display font-bold text-lg text-ink flex items-center gap-2">
              <PieChart size={18} className="text-primary" /> Category Performance Matrix
            </h4>
            <p className="text-xs text-charcoal">
              Consistency distribution and active load across your custom categories.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {deduplicateCategories(categories).map((cat) => {
            const catHabits = habits.filter((h) => h.categoryId === cat.id);
            const catBreaks = habitBreaks.filter((b) => b.categoryId === cat.id && !b.isArchived);
            const Icon =
              CATEGORY_ICONS.find((i) => i.id === cat.icon)?.icon ||
              CATEGORY_ICONS[0].icon;
            const effectiveColor = boostVibrancy(cat.color);
            const iconColor = getContrastIconColor(effectiveColor);

            // Completion rate for this category's habits
            const catLogs = allLogsArray.filter((l) =>
              catHabits.some((h) => h.id === l.habitId)
            );
            const catCompleted = catLogs.filter((l) => l.status === 'COMPLETED').length;
            const catHabitRate = catLogs.length > 0 ? Math.round((catCompleted / catLogs.length) * 100) : 0;

            // Abstinence adherence for habit break timers
            const breakAdherence = catBreaks.length > 0
              ? Math.round(
                  catBreaks.reduce((acc, b) => {
                    const relapses = b.relapseHistory?.length || 0;
                    return acc + Math.max(0, 100 - relapses * 15);
                  }, 0) / catBreaks.length
                )
              : 0;

            // Blended or specific rate
            let catRate = 0;
            if (catHabits.length > 0 && catBreaks.length > 0) {
              catRate = Math.round((catHabitRate + breakAdherence) / 2);
            } else if (catHabits.length === 0 && catBreaks.length > 0) {
              catRate = breakAdherence;
            } else {
              catRate = catHabitRate;
            }

            return (
              <div
                key={cat.id}
                className="p-3.5 bg-canvas rounded-2xl border-2 transition-all"
                style={{ borderColor: `${effectiveColor}50` }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                      style={{ backgroundColor: effectiveColor, color: iconColor }}
                    >
                      <Icon size={14} strokeWidth={2.5} />
                    </span>
                    <span className="font-bold text-xs text-ink">{cat.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold">
                    <span className="text-charcoal">{catHabits.length} habits</span>
                    {catBreaks.length > 0 && (
                      <>
                        <span className="text-stone/60">•</span>
                        <span className="text-primary font-bold">
                          {catBreaks.length} quit {catBreaks.length === 1 ? 'timer' : 'timers'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-charcoal">
                    <span>
                      {catHabits.length === 0 && catBreaks.length > 0
                        ? 'Abstinence Adherence'
                        : 'Performance'}
                    </span>
                    <span className="font-bold text-ink">{catRate}%</span>
                  </div>
                  <div className="w-full bg-surface-bone h-2 rounded-full overflow-hidden border border-hairline/60">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${catRate}%`,
                        backgroundColor: effectiveColor,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3.5. HARDCORE CHALLENGES ANALYTICS */}
      <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h4 className="font-display font-bold text-lg text-ink flex items-center gap-2">
              <Zap size={18} className="text-rose-600" /> Hardcore Challenges Analytics
            </h4>
            <p className="text-xs text-charcoal">
              Survival rate, EXP rewards, and 90% health penalty ledger across your active &amp; conquered challenges.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono font-bold shrink-0 flex-wrap">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 whitespace-nowrap">
              {challenges.filter((c) => c.status === 'COMPLETED').length} Conquered
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-200 shrink-0 whitespace-nowrap">
              {challenges.filter((c) => isChallengeActive(c)).length} Active
            </span>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 bg-canvas rounded-2xl border border-hairline">
            <span className="text-[11px] font-bold text-charcoal flex items-center gap-1">
              <Trophy size={13} className="text-amber-500" /> Total Challenge EXP
            </span>
            <p className="font-mono text-xl font-black text-amber-600 mt-1">
              +{challenges.reduce((acc, c) => acc + (c.totalXpEarned || 0), 0)} XP
            </p>
          </div>

          <div className="p-3 bg-canvas rounded-2xl border border-hairline">
            <span className="text-[11px] font-bold text-charcoal flex items-center gap-1">
              <Heart size={13} className="text-emerald-600 fill-emerald-600" /> Hearts Earned
            </span>
            <p className="font-mono text-xl font-black text-emerald-600 mt-1">
              +{challenges.reduce((acc, c) => acc + (c.totalHeartsGained || 0), 0)} ❤️
            </p>
          </div>

          <div className="p-3 bg-canvas rounded-2xl border border-hairline">
            <span className="text-[11px] font-bold text-charcoal flex items-center gap-1">
              <Skull size={13} className="text-rose-600" /> Hearts Lost (90% Rule)
            </span>
            <p className="font-mono text-xl font-black text-rose-600 mt-1">
              -{Number(challenges.reduce((acc, c) => acc + (c.totalHeartsLost || 0), 0).toFixed(1))} ❤️
            </p>
          </div>

          <div className="p-3 bg-canvas rounded-2xl border border-hairline">
            <span className="text-[11px] font-bold text-charcoal flex items-center gap-1">
              <Flame size={13} className="text-primary" /> Challenge Days Done
            </span>
            <p className="font-mono text-xl font-black text-primary mt-1">
              {challenges.reduce(
                (acc, c) =>
                  acc +
                  Object.values(c.dayLogs || {}).filter((l) => l.status === 'COMPLETED').length,
                0
              )}d
            </p>
          </div>
        </div>

        {/* Individual Challenge Progress Bars */}
        {challenges.length === 0 ? (
          <div className="p-4 bg-canvas rounded-2xl border border-dashed border-hairline text-center text-xs text-charcoal">
            No hardcore challenges created yet. Launch a 7, 9, 11, or custom-day challenge from the Challenges tab!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {challenges.map((c) => {
              const IconComp =
                CATEGORY_ICONS.find((i) => i.id === c.icon)?.icon || CATEGORY_ICONS[0].icon;
              const vColor = boostVibrancy(c.color);
              const iColor = getContrastIconColor(vColor);
              const completedDaysCount = Object.values(c.dayLogs || {}).filter(
                (l) => l.status === 'COMPLETED'
              ).length;
              const pct = Math.min(100, Math.round((completedDaysCount / c.targetDays) * 100));

              return (
                <div
                  key={c.id}
                  className="p-3.5 bg-canvas rounded-2xl border-2 transition-all"
                  style={{ borderColor: `${vColor}50` }}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
                        style={{ backgroundColor: vColor, color: iColor }}
                      >
                        <IconComp size={14} strokeWidth={2.5} />
                      </span>
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-ink block truncate">
                          {c.name}
                        </span>
                        <span className="text-[10px] font-mono text-charcoal">
                          {completedDaysCount}/{c.targetDays} Days &bull; +{c.totalXpEarned || 0} XP
                        </span>
                      </div>
                    </div>
                    <span
                      className={clsx(
                        'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0',
                        c.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      )}
                    >
                      {c.status === 'COMPLETED' ? 'CONQUERED' : `${pct}%`}
                    </span>
                  </div>

                  <div className="w-full bg-surface-bone h-2 rounded-full overflow-hidden border border-hairline/60">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: vColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. INDIVIDUAL HABITS CONSISTENCY & DETAILED ANALYTICS */}
      <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="font-display font-bold text-lg text-ink flex items-center gap-2">
              <BarChart2 size={19} className="text-primary" /> Individual Habit Analytics
            </h4>
            <p className="text-xs text-charcoal">
              Tap any habit to view in-depth streaks, calendar completion matrix, and metrics.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-charcoal bg-surface-bone px-2.5 py-1 rounded-full border border-hairline shrink-0 whitespace-nowrap">
            {habits.length} Habits Tracked
          </span>
        </div>

        {habits.length === 0 ? (
          <div className="p-4 bg-canvas rounded-2xl border border-dashed border-hairline text-center text-xs text-charcoal">
            No habits created yet. Go to Habits tab and create your first routine!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {habits.map((h) => {
              const category = categories.find((c) => c.id === h.categoryId);
              const CatIcon =
                CATEGORY_ICONS.find((i) => i.id === category?.icon)?.icon || CATEGORY_ICONS[0].icon;
              const catColor = boostVibrancy(category?.color);
              const iconColor = getContrastIconColor(catColor);

              const hLogs = allLogsArray.filter((l) => l.habitId === h.id);
              const hCompleted = hLogs.filter((l) => l.status === 'COMPLETED').length;
              const hSuccessRate =
                hLogs.length > 0 ? Math.round((hCompleted / hLogs.length) * 100) : 0;
              const streak = liveStreaksByHabitId[h.id]?.currentStreak ?? h.stats?.currentStreak ?? 0;
              const hNumericTotal =
                h.type === 'NUMERIC'
                  ? Number(
                      hLogs
                        .reduce((s, l) => s + (typeof l.valueNumeric === 'number' ? l.valueNumeric : 0), 0)
                        .toFixed(2)
                    )
                  : null;
              const hNumericUnit = h.config?.numeric?.unit?.trim() || '';
              const hTimerTotal =
                h.type === 'TIMER'
                  ? hLogs.reduce(
                      (s, l) => s + (typeof l.valueTimerSeconds === 'number' ? l.valueTimerSeconds : 0),
                      0
                    )
                  : null;

              return (
                <div
                  key={h.id}
                  onClick={() => onOpenHabitDetails?.(h)}
                  className="p-3.5 bg-canvas hover:bg-surface-bone/80 rounded-2xl border border-hairline hover:border-hairline-strong transition-all cursor-pointer flex items-center justify-between gap-3 group shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
                      style={{ backgroundColor: catColor, color: iconColor }}
                    >
                      <CatIcon size={18} strokeWidth={2.5} />
                    </span>
                    <div className="min-w-0">
                      <h5 className="font-bold text-sm text-ink group-hover:text-primary transition-colors truncate flex items-center gap-1.5">
                        <span className="truncate">{h.name}</span>
                        {h.isArchived && (
                          <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-surface-bone text-charcoal border border-hairline shrink-0">
                            Archived
                          </span>
                        )}
                      </h5>
                      <div className="flex items-center gap-2 text-[10px] text-charcoal mt-0.5 flex-wrap">
                        <span className="font-semibold uppercase tracking-wider">
                          {category?.name || 'General'}
                        </span>
                        <span>•</span>
                        <span className="font-mono">
                          {hCompleted} completed
                        </span>
                        {hNumericTotal !== null && (
                          <>
                            <span>•</span>
                            <span className="font-mono font-bold text-emerald-700">
                              {hNumericTotal}{hNumericUnit ? ` ${hNumericUnit}` : ''} total
                            </span>
                          </>
                        )}
                        {hTimerTotal !== null && (
                          <>
                            <span>•</span>
                            <span className="font-mono font-bold text-amber-700">
                              {formatReadableTimerValue(hTimerTotal)} total
                            </span>
                          </>
                        )}
                        {streak > 0 && (
                          <>
                            <span>•</span>
                            <span className="font-mono font-bold text-primary flex items-center gap-0.5">
                              <Flame size={10} className="fill-current" /> {streak}d streak
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <span className="font-mono text-xs font-bold text-ink block">
                        {hSuccessRate}%
                      </span>
                      <span className="text-[9px] text-stone uppercase">Rate</span>
                    </div>
                    <span className="w-7 h-7 rounded-full bg-surface-card group-hover:bg-primary group-hover:text-white text-charcoal flex items-center justify-center transition-colors border border-hairline">
                      <ChevronRight size={14} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. DAY-OF-WEEK DISCIPLINE MATRIX & HABIT TYPES */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Day of Week Consistency */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <h4 className="font-display font-bold text-base text-ink mb-1 flex items-center gap-2">
            <Calendar size={17} className="text-primary" /> Day of Week Discipline Index
          </h4>
          <p className="text-xs text-charcoal mb-4">
            Which days of the week are you most consistent?
          </p>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {dayStats.map((d) => (
              <div
                key={d.name}
                className="p-2 bg-canvas rounded-2xl border border-hairline flex flex-col items-center justify-between h-20"
              >
                <span className="text-[10px] font-bold uppercase text-charcoal">{d.name}</span>
                <span className="font-mono text-sm font-extrabold text-ink">{d.rate}%</span>
                <div className="w-full bg-surface-bone h-1.5 rounded-full overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all',
                      d.rate >= 80 ? 'bg-badge-success' : d.rate >= 50 ? 'bg-amber-500' : 'bg-primary'
                    )}
                    style={{ width: `${d.rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Habit Type Distribution */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <h4 className="font-display font-bold text-base text-ink mb-1 flex items-center gap-2">
            <Target size={17} className="text-primary" /> Behavioral Habit Types Load
          </h4>
          <p className="text-xs text-charcoal mb-4">
            Balance between your routine models.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center gap-3">
              <span className="p-2 rounded-xl bg-primary/10 text-primary">
                <ToggleLeft size={20} />
              </span>
              <div>
                <span className="text-xs text-charcoal block">Yes / No</span>
                <span className="font-mono text-lg font-bold text-ink">{yesNoCount}</span>
              </div>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center gap-3">
              <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
                <Hash size={20} />
              </span>
              <div>
                <span className="text-xs text-charcoal block">Numeric Targets</span>
                <span className="font-mono text-lg font-bold text-ink">{numericCount}</span>
              </div>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center gap-3">
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <Clock size={20} />
              </span>
              <div>
                <span className="text-xs text-charcoal block">Timer Sessions</span>
                <span className="font-mono text-lg font-bold text-ink">{timerCount}</span>
              </div>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center gap-3">
              <span className="p-2 rounded-xl bg-purple-50 text-purple-600">
                <CheckSquare size={20} />
              </span>
              <div>
                <span className="text-xs text-charcoal block">Checklist Routines</span>
                <span className="font-mono text-lg font-bold text-ink">{checklistCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6. DEEP ANALYTICS: PEAK CHRONO-WINDOW & 4-WEEK ROLLING VELOCITY */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Circadian Execution Window */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h4 className="font-display font-bold text-base text-ink flex items-center gap-2 min-w-0">
              <Compass size={17} className="text-primary shrink-0" />
              <span>Peak Execution Chrono-Window</span>
            </h4>
            {timestampedCount > 0 && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0 whitespace-nowrap ml-auto">
                Peak: {peakBucket.key}
              </span>
            )}
          </div>
          <p className="text-xs text-charcoal mb-4">
            Analysis of the exact time of day you check off your daily habits.
          </p>

          <div className="space-y-3">
            {bucketEntries.map((b) => {
              const isPeak = b.key === peakBucket.key && timestampedCount > 0;
              return (
                <div key={b.key} className="p-3 bg-canvas rounded-2xl border border-hairline">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <div className="flex items-center gap-2">
                      {b.key === 'Morning' && <Sun size={15} className="text-amber-500" />}
                      {b.key === 'Afternoon' && <Sun size={15} className="text-orange-500" />}
                      {b.key === 'Evening' && <Sunset size={15} className="text-rose-500" />}
                      {b.key === 'Night' && <Moon size={15} className="text-indigo-400" />}
                      <span className="font-bold text-ink">{b.key}</span>
                      <span className="text-[10px] text-stone">({b.sub})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-ink">{b.pct}%</span>
                      <span className="text-[10px] text-stone font-mono">({b.count})</span>
                    </div>
                  </div>
                  <div className="w-full bg-surface-bone h-2 rounded-full overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full transition-all duration-500',
                        isPeak ? 'bg-primary' : 'bg-charcoal/40'
                      )}
                      style={{ width: `${b.pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4-Week Rolling Consistency Velocity */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h4 className="font-display font-bold text-base text-ink flex items-center gap-2 min-w-0">
              <Activity size={17} className="text-primary shrink-0" />
              <span>4-Week Momentum Velocity</span>
            </h4>
            <span
              className={clsx(
                'text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full flex items-center gap-1 border shrink-0 whitespace-nowrap ml-auto',
                velocityDiff >= 0
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              )}
            >
              {velocityDiff >= 0 ? (
                <>
                  <ArrowUpRight size={12} className="shrink-0" /> +{velocityDiff}% Momentum
                </>
              ) : (
                <>
                  <ArrowDownRight size={12} className="shrink-0" /> {velocityDiff}% Momentum
                </>
              )}
            </span>
          </div>
          <p className="text-xs text-charcoal mb-4">
            Rolling weekly consistency to measure habit acceleration over time.
          </p>

          <div className="grid grid-cols-4 gap-2">
            {fourWeeks.map((w, idx) => {
              const isCurrent = idx === 3;
              return (
                <div
                  key={w.label}
                  className={clsx(
                    'p-3 rounded-2xl border flex flex-col items-center justify-between h-36 transition-all',
                    isCurrent
                      ? 'bg-ink text-white border-ink shadow-xs ring-1 ring-primary/40'
                      : 'bg-canvas text-charcoal border-hairline'
                  )}
                >
                  <span
                    className={clsx(
                      'text-[10px] font-bold uppercase tracking-wider',
                      isCurrent ? 'text-primary' : 'text-stone'
                    )}
                  >
                    {w.label}
                  </span>

                  <div className="flex flex-col items-center my-1">
                    <span
                      className={clsx(
                        'font-mono text-lg font-black',
                        isCurrent ? 'text-white' : 'text-ink'
                      )}
                    >
                      {w.rate}%
                    </span>
                    <span
                      className={clsx(
                        'text-[9px] font-mono',
                        isCurrent ? 'text-white/60' : 'text-stone'
                      )}
                    >
                      {w.completed} logs
                    </span>
                  </div>

                  <div className="w-full bg-surface-bone/30 h-1.5 rounded-full overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full transition-all',
                        isCurrent
                          ? 'bg-primary'
                          : w.rate >= 80
                          ? 'bg-emerald-500'
                          : w.rate >= 50
                          ? 'bg-amber-500'
                          : 'bg-stone'
                      )}
                      style={{ width: `${w.rate}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 p-2.5 bg-surface-bone rounded-2xl border border-hairline flex items-center justify-between text-xs text-charcoal">
            <span className="font-semibold text-ink">30-Day Perfect Days:</span>
            <span className="font-mono font-bold text-primary">
              {past30dPerfectDays} / 30 Days ({((past30dPerfectDays / 30) * 100).toFixed(0)}%)
            </span>
          </div>
        </div>
      </div>

      {/* 7. DEEP ANALYTICS: HABIT STREAK QUADRANTS & DEEP FOCUS / SOBRIETY LEDGER */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Habit Streak Longevity Quadrants */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <div className="flex items-center justify-between mb-1">
            <h4 className="font-display font-bold text-base text-ink flex items-center gap-2">
              <ShieldCheck size={17} className="text-primary" /> Habit Longevity Quadrant
            </h4>
            <span className="text-[10px] font-bold text-stone">
              {streakHabitsList.length} Active Habits
            </span>
          </div>
          <p className="text-xs text-charcoal mb-4">
            Streak stability breakdown across habit neuro-pathway formation.
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 bg-canvas rounded-2xl border border-hairline">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 mb-0.5">
                <Trophy size={14} /> Mastery (30d+)
              </div>
              <span className="font-mono text-xl font-black text-ink">{masteryHabitsCount}</span>
              <p className="text-[10px] text-stone mt-0.5">Automated routines</p>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline">
              <div className="flex items-center gap-1.5 text-xs font-bold text-primary mb-0.5">
                <Flame size={14} /> Momentum (7-29d)
              </div>
              <span className="font-mono text-xl font-black text-ink">{momentumHabitsCount}</span>
              <p className="text-[10px] text-stone mt-0.5">Strong habit groove</p>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600 mb-0.5">
                <Sparkles size={14} /> Forming (1-6d)
              </div>
              <span className="font-mono text-xl font-black text-ink">{formingHabitsCount}</span>
              <p className="text-[10px] text-stone mt-0.5">Willpower building</p>
            </div>

            <div className="p-3 bg-canvas rounded-2xl border border-hairline">
              <div className="flex items-center gap-1.5 text-xs font-bold text-stone mb-0.5">
                <RotateCcw size={14} /> At Risk (0d)
              </div>
              <span className="font-mono text-xl font-black text-ink">{atRiskHabitsCount}</span>
              <p className="text-[10px] text-stone mt-0.5">Needs focus today</p>
            </div>
          </div>

          {excusedShieldCount > 0 && (
            <div className="mt-3 p-2.5 bg-blue-50/70 border border-blue-200/60 rounded-2xl flex items-center justify-between text-xs text-blue-900">
              <span className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck size={14} className="text-blue-600" /> Life Shields Used:
              </span>
              <span className="font-mono font-bold">{excusedShieldCount} days preserved</span>
            </div>
          )}
        </div>

        {/* Deep Focus & Sobriety Accumulation */}
        <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
          <div className="flex items-center justify-between mb-1">
            <h4 className="font-display font-bold text-base text-ink flex items-center gap-2">
              <Hourglass size={17} className="text-primary" /> Willpower & Focus Ledger
            </h4>
            <span className="text-[10px] font-bold uppercase tracking-wider text-charcoal">
              Discipline Assets
            </span>
          </div>
          <p className="text-xs text-charcoal mb-4">
            Total accumulated hours of deep focus, clean sobriety, and 100% days.
          </p>

          <div className="space-y-2.5">
            {/* Timer Focus Hours */}
            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                  <Clock size={20} />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink block">Deep Timer Focus</span>
                  <span className="text-[11px] text-stone">Accumulated in session habits</span>
                </div>
              </div>
              <div className="text-right">
                <span className="font-mono text-lg font-black text-ink">
                  {focusHours}h {focusMins}m
                </span>
                <span className="text-[9px] uppercase tracking-wider text-stone block">Total Logged</span>
              </div>
            </div>

            {/* Sobriety Days */}
            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink block">Sobriety Clean Time</span>
                  <span className="text-[11px] text-stone">Longest continuous clean streak</span>
                </div>
              </div>
              <div className="text-right">
                <span className="font-mono text-lg font-black text-ink">
                  {longestSobrietyDays}d <span className="text-xs font-semibold text-stone">({longestSobrietyHours}h)</span>
                </span>
                <span className="text-[9px] uppercase tracking-wider text-stone block">Clean Time</span>
              </div>
            </div>

            {/* Perfect Days XP Generated */}
            <div className="p-3 bg-canvas rounded-2xl border border-hairline flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Sparkles size={20} />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink block">All-Time Perfect Days</span>
                  <span className="text-[11px] text-stone">100% daily task execution</span>
                </div>
              </div>
              <div className="text-right">
                <span className="font-mono text-lg font-black text-primary">
                  {totalPerfectDays} Days
                </span>
                <span className="text-[9px] font-mono font-bold text-emerald-600 block">
                  +{perfectDaysXpGenerated} XP Earned
                </span>
              </div>
            </div>

            {/* Numeric Habit Cumulative Totals */}
            {habits.some((h) => h.type === 'NUMERIC') && (
              <div className="p-3 bg-canvas rounded-2xl border border-hairline space-y-2">
                <div className="flex items-center gap-2">
                  <Hash size={15} className="text-blue-600" />
                  <span className="text-xs font-bold text-ink">Numeric Totals</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {habits
                    .filter((h) => h.type === 'NUMERIC')
                    .map((h) => {
                      const totalVal = Number(
                        allLogsArray
                          .filter((l) => l.habitId === h.id && typeof l.valueNumeric === 'number')
                          .reduce((s, l) => s + (l.valueNumeric || 0), 0)
                          .toFixed(2)
                      );
                      const unit = h.config?.numeric?.unit?.trim() || '';
                      return (
                        <span
                          key={h.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-surface-bone text-ink border border-hairline"
                        >
                          <span className="font-sans text-charcoal">{h.name}:</span>
                          <span className="text-blue-700">
                            {totalVal}{unit ? ` ${unit}` : ''}
                          </span>
                        </span>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 8. ACTIVITY HEATMAP (120 DAYS) */}
      <div className="p-5 bg-surface-card border border-hairline rounded-3xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="font-display font-bold text-lg text-ink flex items-center gap-2">
              <Calendar size={18} /> Daily Consistency Matrix (120 Days)
            </h4>
            <p className="text-xs text-charcoal">
              Color intensity indicates total completions across all habits on that day.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1">
          {pastYearDays.map((day) => {
            const dateKey = format(day, 'yyyy-MM-dd');
            const dayCompletions = completionsByDate[dateKey] || 0;

            return (
              <div
                key={dateKey}
                className={clsx(
                  'w-5 h-5 rounded-md transition-all border',
                  dayCompletions === 0 && 'bg-surface-bone border-hairline/60',
                  dayCompletions === 1 && 'bg-emerald-200 border-emerald-300',
                  dayCompletions === 2 && 'bg-emerald-400 border-emerald-500',
                  dayCompletions >= 3 && 'bg-emerald-600 border-emerald-700 text-white'
                )}
                title={`${dateKey}: ${dayCompletions} habit(s) completed`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 text-[11px] text-charcoal mt-3">
          <span>Less</span>
          <span className="w-3.5 h-3.5 rounded bg-surface-bone border border-hairline" />
          <span className="w-3.5 h-3.5 rounded bg-emerald-200" />
          <span className="w-3.5 h-3.5 rounded bg-emerald-400" />
          <span className="w-3.5 h-3.5 rounded bg-emerald-600" />
          <span>More Active</span>
        </div>
      </div>
    </div>
  );
};
