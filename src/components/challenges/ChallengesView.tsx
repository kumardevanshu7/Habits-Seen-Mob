import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { Challenge } from '../../types/habit';
import { CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import { getTodayKey } from '../../utils/dateMath';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { CreateChallengeModal } from './CreateChallengeModal';
import { ChallengeDetailsModal } from './ChallengeDetailsModal';
import { SecurityModal } from '../security/SecurityModal';
import {
  Flame,
  Plus,
  Trophy,
  Heart,
  Zap,
  ShieldAlert,
  BarChart2,
  Check,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  XCircle,
  Pencil,
  Archive,
  ArchiveRestore,
  Calendar,
  Lock,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  addDays,
  format,
  parseISO,
  isValid,
  differenceInCalendarDays,
  startOfMonth,
  getDaysInMonth,
  getDay,
  addMonths,
  subMonths,
  isSameDay,
} from 'date-fns';
import clsx from 'clsx';
import {
  isChallengeConquered,
  isChallengeExpired,
  isChallengeFinished,
  isChallengeActive,
  safeFormat,
} from '../../utils/challengeState';
import { GAME_RULES } from '../../constants/gamification';

export const ChallengesView: React.FC = () => {
  const {
    challenges,
    logChallengeDay,
    failChallengeDay,
    updateChallenge,
    deleteChallenge,
    toggleArchiveChallenge,
    user,
  } = useAppStore();

  const [challengesTab, setChallengesTab] = useState<'active' | 'archived'>('active');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState<Challenge | null>(null);
  const [inspectedChallenge, setInspectedChallenge] = useState<Challenge | null>(null);
  const [challengeToDelete, setChallengeToDelete] = useState<Challenge | null>(null);
  const [pendingFailConfirm, setPendingFailConfirm] = useState<{ challenge: Challenge; dateKey: string } | null>(null);
  const [pendingCompleteConfirm, setPendingCompleteConfirm] = useState<{ challenge: Challenge; dateKey: string } | null>(null);
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);
  const [penaltyToast, setPenaltyToast] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const autoEnforcedRef = useRef<Set<string>>(new Set());
  const penaltyToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (penaltyToastTimerRef.current) clearTimeout(penaltyToastTimerRef.current);
    };
  }, []);

  const showPenaltyToast = (msg: string) => {
    setPenaltyToast(msg);
    if (penaltyToastTimerRef.current) clearTimeout(penaltyToastTimerRef.current);
    penaltyToastTimerRef.current = setTimeout(() => setPenaltyToast(null), 6000);
  };

  const activeDateKey = getTodayKey();

  // 1. Auto-enforce Rule 2 (-90% Health Deduction) on any past elapsed day left uncompleted/PARTIAL
  // Runs before marking an expired challenge FAILED so missed final days are always strictly penalized
  useEffect(() => {
    const today = getTodayKey();
    let penaltyEnforcedThisCycle = false;

    for (const c of challenges) {
      if (c.status === 'COMPLETED') continue;
      const targetDays = Math.max(1, c.targetDays || 7);
      for (let idx = 0; idx < targetDays; idx++) {
        const dKey = format(addDays(parseISO(c.startDate), idx), 'yyyy-MM-dd');
        if (dKey >= today) break; // Only inspect past days that have fully elapsed
        const log = c.dayLogs?.[dKey];
        const enforceKey = `${c.id}_${dKey}`;
        if (
          (!log || log.status === 'PARTIAL') &&
          !autoEnforcedRef.current.has(enforceKey) &&
          !penaltyEnforcedThisCycle
        ) {
          autoEnforcedRef.current.add(enforceKey);
          penaltyEnforcedThisCycle = true;
          failChallengeDay(c.id, dKey)
            .then(() => {
              showPenaltyToast(
                `⚠️ Rule 2 Auto-Enforced on "${c.name}" (${dKey}): Missed day detected — 90% Health & ${GAME_RULES.CHALLENGE_FAIL_XP_PENALTY} XP deducted!`
              );
            })
            .catch((err) => {
              console.error('Failed to auto-enforce penalty:', err);
              autoEnforcedRef.current.delete(enforceKey);
            });
          break;
        }
      }
      if (penaltyEnforcedThisCycle) break;
    }
  }, [challenges, failChallengeDay]);

  // 2. Auto-sync: Conquer if target days achieved, Fail if endDate elapsed without target days
  // (only transition to FAILED after all elapsed days have been logged or penalized)
  useEffect(() => {
    const today = getTodayKey();
    for (const c of challenges) {
      if (c.isArchived) continue;
      if (c.status !== 'COMPLETED' && isChallengeConquered(c)) {
        updateChallenge({
          ...c,
          status: 'COMPLETED',
          completedAt: c.completedAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } else if (c.status !== 'FAILED' && c.status !== 'COMPLETED' && isChallengeExpired(c, today)) {
        // Confirm all elapsed days have a record before finalizing status
        const targetDays = Math.max(1, c.targetDays || 7);
        let hasUnloggedElapsedDay = false;
        for (let idx = 0; idx < targetDays; idx++) {
          const dKey = format(addDays(parseISO(c.startDate), idx), 'yyyy-MM-dd');
          if (dKey < today && (!c.dayLogs?.[dKey] || c.dayLogs[dKey].status === 'PARTIAL')) {
            hasUnloggedElapsedDay = true;
            break;
          }
        }
        if (!hasUnloggedElapsedDay) {
          updateChallenge({
            ...c,
            status: 'FAILED',
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }
  }, [challenges, updateChallenge]);

  const activeChallenges = challenges.filter((c) => isChallengeActive(c));
  const archivedChallenges = challenges.filter((c) => isChallengeFinished(c));
  const completedChallenges = challenges.filter((c) => isChallengeConquered(c));

  // Aggregate Challenge Analytics
  const totalChallengeDaysCompleted = challenges.reduce((sum, c) => {
    const logs = Object.values(c.dayLogs || {});
    return sum + logs.filter((l) => l.status === 'COMPLETED').length;
  }, 0);

  const totalChallengeDaysFailed = challenges.reduce((sum, c) => {
    const logs = Object.values(c.dayLogs || {});
    return sum + logs.filter((l) => l.status === 'FAILED').length;
  }, 0);

  const totalChallengeXp = challenges.reduce(
    (sum, c) => sum + (c.totalXpEarned || 0),
    0
  );

  const overallSurvivalRate =
    totalChallengeDaysCompleted + totalChallengeDaysFailed > 0
      ? Math.round(
          (totalChallengeDaysCompleted /
            (totalChallengeDaysCompleted + totalChallengeDaysFailed)) *
            100
        )
      : 100;

  const handleToggleSubTask = async (
    challenge: Challenge,
    dateKey: string,
    taskId: string
  ) => {
    if (isChallengeFinished(challenge) || challenge.status === 'COMPLETED' || challenge.isArchived) return;

    const dayLog = challenge.dayLogs?.[dateKey];
    if (dayLog?.status === 'FAILED' || dayLog?.status === 'COMPLETED') return;

    const currentIds = dayLog?.completedTaskIds || [];

    // STRICT HARDCORE PROTOCOL: Once marked, a task CANNOT be unchecked!
    if (currentIds.includes(taskId)) {
      return;
    }

    const nextIds = [...currentIds, taskId];
    await logChallengeDay(challenge.id, dateKey, nextIds, false);
  };

  const getIntegerFailDeduction = (hearts: number) => {
    const safeHearts = Math.max(0, Math.round(hearts));
    const deducted =
      safeHearts <= 1
        ? safeHearts
        : Math.min(
            safeHearts - 1,
            Math.max(1, Math.floor(safeHearts * (GAME_RULES.CHALLENGE_FAIL_HEALTH_DEDUCTION_PCT / 100)))
          );
    return { currentHearts: safeHearts, deducted, remaining: Math.max(0, safeHearts - deducted) };
  };

  const handleTriggerFailPenalty = (challenge: Challenge, dateKey: string) => {
    setPendingFailConfirm({ challenge, dateKey });
  };

  const executeConfirmFailPenalty = async () => {
    if (!pendingFailConfirm || isActionSubmitting) return;
    const { challenge, dateKey } = pendingFailConfirm;
    const { deducted } = getIntegerFailDeduction(user?.gamification?.hearts ?? GAME_RULES.STARTING_HEARTS);
    setIsActionSubmitting(true);
    try {
      await failChallengeDay(challenge.id, dateKey);
      setPendingFailConfirm(null);
      showPenaltyToast(
        `⚠️ Rule 2 Enforced on "${challenge.name}": -${deducted} ❤️ & -${GAME_RULES.CHALLENGE_FAIL_XP_PENALTY} XP deducted!`
      );
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const executeConfirmCompleteDay = async () => {
    if (!pendingCompleteConfirm || isActionSubmitting) return;
    const { challenge, dateKey } = pendingCompleteConfirm;
    setIsActionSubmitting(true);
    try {
      await logChallengeDay(challenge.id, dateKey, undefined, true);
      setPendingCompleteConfirm(null);
    } finally {
      setIsActionSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. MONTH CALENDAR CARD (DYNAMIC & ACCURATE) */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xs border border-zinc-200/80 space-y-4">
        {/* Calendar Header with real month navigation */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCalendarDate((prev) => subMonths(prev, 1))}
            className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-700 transition-colors active:scale-95 cursor-pointer"
            title="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="flex items-center gap-2">
            <h3 className="font-display font-extrabold text-lg text-zinc-900 tracking-tight">
              {format(calendarDate, 'MMMM yyyy')}
            </h3>
            {format(calendarDate, 'yyyy-MM') !== format(new Date(), 'yyyy-MM') && (
              <button
                type="button"
                onClick={() => setCalendarDate(new Date())}
                className="text-[10px] font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full hover:bg-primary/20 transition-colors cursor-pointer"
              >
                Today
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCalendarDate((prev) => addMonths(prev, 1))}
            className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-700 transition-colors active:scale-95 cursor-pointer"
            title="Next month"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* 7 Column Days Header */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-zinc-400">
          <div>S</div>
          <div>M</div>
          <div>T</div>
          <div>W</div>
          <div>T</div>
          <div>F</div>
          <div>S</div>
        </div>

        {/* Calendar Grid Days */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-zinc-700">
          {/* Day of week leading offset blanks */}
          {Array.from({ length: getDay(startOfMonth(calendarDate)) }).map((_, i) => (
            <div key={`blank-${i}`} className="h-9" />
          ))}

          {/* Actual days of the month */}
          {Array.from({ length: getDaysInMonth(calendarDate) }).map((_, idx) => {
            const dayNum = idx + 1;
            const currentCellDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), dayNum);
            const dKey = format(currentCellDate, 'yyyy-MM-dd');
            const isTodayDate = isSameDay(currentCellDate, new Date());
            const isFuture = dKey > activeDateKey;

            // Check if any active or archived challenge has a log for this day
            const hasCompleted = challenges.some((c) => c.dayLogs?.[dKey]?.status === 'COMPLETED');
            const hasFailed = challenges.some((c) => c.dayLogs?.[dKey]?.status === 'FAILED');

            return (
              <div
                key={dayNum}
                className={clsx(
                  'h-9 rounded-xl flex flex-col items-center justify-center transition-all select-none relative',
                  isTodayDate
                    ? 'bg-zinc-950 text-white font-extrabold shadow-sm scale-105 z-10'
                    : hasCompleted
                    ? 'bg-emerald-50 text-emerald-800 font-bold border border-emerald-200/80 shadow-2xs'
                    : hasFailed
                    ? 'bg-rose-50 text-rose-800 font-bold border border-rose-200/80'
                    : isFuture
                    ? 'text-zinc-300 font-normal pointer-events-none'
                    : 'text-zinc-700 hover:bg-zinc-100 font-medium'
                )}
              >
                <span>{dayNum}</span>
                {hasCompleted && !isTodayDate && (
                  <span className="w-1 h-1 rounded-full bg-emerald-500 absolute bottom-1" />
                )}
              </div>
            );
          })}
        </div>
      </div>



      {/* PENALTY ALERT TOAST */}
      {penaltyToast && (
        <div className="p-4 bg-red-950 text-white border-2 border-red-500 rounded-2xl flex items-center justify-between gap-3 shadow-lg animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
            <AlertTriangle size={20} className="text-red-400 shrink-0" />
            <span>{penaltyToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setPenaltyToast(null)}
            className="text-xs text-red-300 hover:text-white underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. TAB SWITCHER: ACTIVE CHALLENGES vs ARCHIVED CHALLENGES */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setChallengesTab('active')}
            className={clsx(
              'px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer',
              challengesTab === 'active'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-surface-card hover:bg-surface-bone text-charcoal border border-hairline'
            )}
          >
            <Flame size={15} className={challengesTab === 'active' ? 'fill-white' : 'text-rose-500'} />
            <span>Active Challenges</span>
            <span
              className={clsx(
                'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold',
                challengesTab === 'active' ? 'bg-white/20 text-white' : 'bg-surface-bone text-charcoal'
              )}
            >
              {activeChallenges.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setChallengesTab('archived')}
            className={clsx(
              'px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer',
              challengesTab === 'archived'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'bg-surface-card hover:bg-surface-bone text-charcoal border border-hairline'
            )}
          >
            <Trophy size={15} className={challengesTab === 'archived' ? 'fill-white' : 'text-amber-500'} />
            <span>Archived Challenges</span>
            <span
              className={clsx(
                'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold',
                challengesTab === 'archived' ? 'bg-white/20 text-white' : 'bg-surface-bone text-charcoal'
              )}
            >
              {archivedChallenges.length}
            </span>
          </button>
        </div>

        <Button
          onClick={() => setIsCreateOpen(true)}
          variant="primary"
          size="sm"
          className="gap-1.5 text-xs shadow-xs self-start sm:self-auto"
        >
          <Plus size={14} /> <span>New Challenge</span>
        </Button>
      </div>

      {/* 3. CHALLENGES LIST */}
      {(() => {
        const displayedList = challengesTab === 'active' ? activeChallenges : archivedChallenges;

        if (displayedList.length === 0) {
          if (challengesTab === 'active') {
            return (
              <div className="text-center py-14 px-4 bg-surface-card border border-hairline rounded-3xl">
                <div className="w-16 h-16 rounded-full bg-red-50 text-primary flex items-center justify-center mx-auto mb-3">
                  <Flame size={32} />
                </div>
                <h3 className="font-display font-bold text-xl text-ink">
                  No Active Challenges Yet
                </h3>
                <p className="text-charcoal text-xs sm:text-sm mt-1 max-w-md mx-auto">
                  Test your iron willpower. Start a 7, 9, 11, or Custom Day Challenge where missing a task costs 90% of your health and completing it rewards massive EXP &amp; Hearts!
                </p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  <Button
                    onClick={() => setIsCreateOpen(true)}
                    variant="primary"
                    size="md"
                    className="gap-1.5"
                  >
                    <Plus size={16} /> Add First Challenge
                  </Button>
                  {archivedChallenges.length > 0 && (
                    <Button
                      onClick={() => setChallengesTab('archived')}
                      variant="outline"
                      size="md"
                      className="gap-1.5"
                    >
                      <Trophy size={15} /> View Archived ({archivedChallenges.length})
                    </Button>
                  )}
                </div>
              </div>
            );
          } else {
            return (
              <div className="text-center py-14 px-4 bg-surface-card border border-hairline rounded-3xl">
                <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-3">
                  <Trophy size={32} />
                </div>
                <h3 className="font-display font-bold text-xl text-ink">
                  No Archived Challenges Yet
                </h3>
                <p className="text-charcoal text-xs sm:text-sm mt-1 max-w-md mx-auto">
                  Conquer a 7, 9, 11, or Custom Day Challenge to enshrine your victory in the Archive!
                </p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  <Button
                    onClick={() => setChallengesTab('active')}
                    variant="outline"
                    size="md"
                    className="gap-1.5"
                  >
                    <Flame size={15} /> Go to Active Challenges
                  </Button>
                </div>
              </div>
            );
          }
        }

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedList.map((c) => {
            const IconComp =
              CATEGORY_ICONS.find((i) => i.id === c.icon)?.icon ||
              CATEGORY_ICONS[0].icon;
            const vibrantColor = boostVibrancy(c.color);
            const iconColor = getContrastIconColor(vibrantColor);

            const isFinished = isChallengeFinished(c);
            const isNotStartedYet = Boolean(
              c.startDate && isValid(parseISO(c.startDate)) && activeDateKey < c.startDate
            );
            const daysUntilStart = isNotStartedYet
              ? Math.max(1, differenceInCalendarDays(parseISO(c.startDate), parseISO(activeDateKey)))
              : 0;
            const dayLogs = c.dayLogs || {};
            const completedDays = Object.values(dayLogs).filter(
              (l) => l.status === 'COMPLETED'
            ).length;
            const targetDays = Math.max(1, c.targetDays || 7);
            const pct = Math.min(100, Math.round((completedDays / targetDays) * 100));

            const todayLog = dayLogs[activeDateKey];
            const isTodayCompleted = todayLog?.status === 'COMPLETED';
            const isTodayFailed = todayLog?.status === 'FAILED';
            const hasSubTasks = Array.isArray(c.tasks) && c.tasks.length > 0;
            const todayCompletedTaskIds = todayLog?.completedTaskIds || [];

            // Mini day strip preview
            const dayPills = Array.from({ length: targetDays }).map((_, idx) => {
              const d = addDays(parseISO(c.startDate), idx);
              const k = format(d, 'yyyy-MM-dd');
              const l = dayLogs[k];
              return { dayNum: idx + 1, dateKey: k, status: l?.status };
            });

            const isConquered = isChallengeConquered(c);
            const isExpiredOrFailed = !isConquered && (c.status === 'FAILED' || isChallengeExpired(c));
            const isManuallyArchived = Boolean(c.isArchived) && !isConquered && !isExpiredOrFailed;

            return (
              <div
                key={c.id}
                className={clsx(
                  'bg-surface-card border-2 rounded-3xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between',
                  isConquered && 'ring-2 ring-badge-success/40'
                )}
                style={{
                  borderColor: `${vibrantColor}45`,
                  borderTopWidth: '6px',
                  borderTopColor: vibrantColor,
                }}
              >
                <div className="space-y-4">
                  {/* TOP HEADER: BADGES + ACTIONS ROW */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-ink text-white whitespace-nowrap">
                          {targetDays} Days
                        </span>
                        {isNotStartedYet ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap flex items-center gap-1 shadow-2xs">
                            <Lock size={10} className="text-amber-700" />
                            <span>{daysUntilStart === 1 ? 'Starts Tomorrow' : `Starts in ${daysUntilStart}D`}</span>
                          </span>
                        ) : isConquered ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                            🏆 Conquered
                          </span>
                        ) : isExpiredOrFailed ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-300 whitespace-nowrap">
                            ✕ Expired / Failed
                          </span>
                        ) : isManuallyArchived ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone/20 text-charcoal border border-hairline whitespace-nowrap">
                            📦 Archived
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                            ⚠️ -90% Stake
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-auto">
                        <button
                          type="button"
                          onClick={() => toggleArchiveChallenge(c.id)}
                          className="p-1.5 text-charcoal hover:text-amber-500 hover:bg-surface-bone rounded-full transition-colors cursor-pointer"
                          title={c.isArchived || isFinished ? 'Unarchive Challenge' : 'Move to Archive'}
                        >
                          {c.isArchived || isFinished ? (
                            <ArchiveRestore size={16} />
                          ) : (
                            <Archive size={16} />
                          )}
                        </button>
                        {!isFinished && (
                          <button
                            type="button"
                            onClick={() => setEditingChallenge(c)}
                            className="p-1.5 text-charcoal hover:text-primary hover:bg-surface-bone rounded-full transition-colors cursor-pointer"
                            title="Edit Challenge & Rename Tasks"
                          >
                            <Pencil size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectedChallenge(c)}
                          className="p-1.5 text-charcoal hover:text-ink hover:bg-surface-bone rounded-full transition-colors"
                          title="View Challenge Analytics"
                        >
                          <BarChart2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setChallengeToDelete(c)}
                          className="p-1.5 text-stone hover:text-red-500 hover:bg-surface-bone rounded-full transition-colors"
                          title="Delete Challenge"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    {/* MAIN TITLE & DATES: ICON + FULL NAME (NO TRUNCATION) + DATES */}
                    <div
                      onClick={() => setInspectedChallenge(c)}
                      className="flex items-start gap-3 cursor-pointer group min-w-0 pt-1"
                    >
                      <span
                        className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs mt-0.5"
                        style={{ backgroundColor: vibrantColor, color: iconColor }}
                      >
                        <IconComp size={22} strokeWidth={2.5} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display font-bold text-base sm:text-lg text-ink tracking-tight break-words group-hover:text-primary transition-colors leading-snug">
                          {c.name}
                        </h3>
                        {c.startDate && (
                          <div className="flex items-center gap-1.5 text-[11px] text-charcoal font-medium mt-1">
                            <Calendar size={12} className="text-primary shrink-0" />
                            <span>
                              {isValid(parseISO(c.startDate))
                                ? (c.endDate && isValid(parseISO(c.endDate)) && parseISO(c.startDate).getFullYear() === parseISO(c.endDate).getFullYear()
                                    ? `${format(parseISO(c.startDate), 'dd MMM')} – ${format(parseISO(c.endDate), 'dd MMM yyyy')}`
                                    : `${format(parseISO(c.startDate), 'dd MMM yyyy')}${c.endDate && isValid(parseISO(c.endDate)) ? ` – ${format(parseISO(c.endDate), 'dd MMM yyyy')}` : ''}`)
                                : c.startDate}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* PROGRESS BAR */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-charcoal font-semibold">
                        Progress:{' '}
                        <strong className="text-ink">
                          {completedDays} / {targetDays} Days
                        </strong>
                        {isNotStartedYet && (
                          <span className="text-[11px] font-semibold text-amber-700 ml-1.5 font-sans">
                            ({daysUntilStart === 1 ? 'Starts tomorrow' : `Starts ${format(parseISO(c.startDate), 'dd MMM')}`})
                          </span>
                        )}
                      </span>
                      <span className="font-extrabold text-primary">{pct}%</span>
                    </div>
                    <div className="w-full bg-surface-bone h-2.5 rounded-full overflow-hidden border border-hairline">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: vibrantColor }}
                      />
                    </div>
                  </div>

                  {/* DAY PILLS MATRIX STRIP */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-2 py-3 -mx-1 min-h-[48px]">
                    {dayPills.map((dp) => {
                      const isDone = dp.status === 'COMPLETED';
                      const isFail = dp.status === 'FAILED';
                      const isSelectedDay = !isNotStartedYet && dp.dateKey === activeDateKey;
                      return (
                        <div
                          key={dp.dateKey}
                          onClick={() => setInspectedChallenge(c)}
                          className={clsx(
                            'w-8 h-8 rounded-xl font-mono text-[11px] font-bold flex flex-col items-center justify-center shrink-0 border cursor-pointer transition-all',
                            isDone &&
                              'bg-badge-success text-white border-badge-success shadow-2xs',
                            isFail && 'bg-red-600 text-white border-red-600 shadow-2xs',
                            !isDone &&
                              !isFail &&
                              'bg-surface-bone text-charcoal border-hairline',
                            isSelectedDay && 'ring-2 ring-ink ring-offset-2 shadow-xs'
                          )}
                          title={`Day ${dp.dayNum} (${dp.dateKey})`}
                        >
                          <span>D{dp.dayNum}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* SUB-TASKS CHECKLIST IF CONFIGURED */}
                  {hasSubTasks && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-charcoal flex items-center gap-1.5">
                          {isNotStartedYet && <Lock size={11} className="text-amber-600" />}
                          <span>
                            {isConquered
                              ? `Mandatory Tasks (All Conquered • ${c.tasks.length}/${c.tasks.length}):`
                              : isExpiredOrFailed || isFinished
                              ? `Mandatory Tasks (${c.tasks.length} Configured • Challenge Concluded):`
                              : isNotStartedYet
                              ? `Mandatory Tasks (${c.tasks.length} Configured • Locked until Day 1):`
                              : `Mandatory Daily Tasks (${todayCompletedTaskIds.length}/${c.tasks.length}):`}
                          </span>
                        </span>
                        {!isFinished && (
                          <button
                            type="button"
                            onClick={() => setEditingChallenge(c)}
                            className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                            title="Rename or edit tasks"
                          >
                            <Pencil size={10} /> Rename / Edit Tasks
                          </button>
                        )}
                      </div>
                      {c.tasks.map((task) => {
                        const isChecked =
                          !isNotStartedYet &&
                          (isTodayCompleted || todayCompletedTaskIds.includes(task.id));
                        return (
                          <div
                            key={task.id}
                            onClick={() => {
                              if (!isChecked && !isFinished && !isNotStartedYet) {
                                handleToggleSubTask(c, activeDateKey, task.id);
                              }
                            }}
                            className={clsx(
                              'flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all select-none',
                              isNotStartedYet
                                ? 'bg-surface-bone/50 border-hairline/80 text-charcoal/80 cursor-not-allowed opacity-90'
                                : isChecked
                                ? 'bg-emerald-50/70 border-emerald-300 text-charcoal cursor-default'
                                : isFinished
                                ? 'bg-surface-bone/50 border-hairline/80 text-charcoal/70 cursor-default'
                                : 'bg-surface-bone/70 border-hairline text-ink hover:bg-stone/20 cursor-pointer'
                            )}
                            title={
                              isNotStartedYet
                                ? `Challenge starts ${daysUntilStart === 1 ? 'tomorrow' : `in ${daysUntilStart} days`} (${format(parseISO(c.startDate), 'dd MMM')}). Tasks will unlock on Day 1.`
                                : isFinished
                                ? 'Challenge Concluded (Read Only)'
                                : isChecked
                                ? 'Task completed'
                                : 'Click to complete task'
                            }
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={clsx(
                                  'w-4 h-4 rounded-md flex items-center justify-center border transition-all shrink-0',
                                  isNotStartedYet
                                    ? 'border-hairline bg-surface-card text-charcoal/40'
                                    : isChecked
                                    ? 'bg-badge-success border-badge-success text-white'
                                    : 'border-hairline-strong bg-white'
                                )}
                              >
                                {isNotStartedYet ? (
                                  <Lock size={9} className="text-charcoal/50" />
                                ) : isChecked ? (
                                  <Check size={11} strokeWidth={3.5} />
                                ) : null}
                              </div>
                              <span
                                className={clsx(
                                  'font-medium truncate',
                                  !isNotStartedYet && isChecked && 'line-through text-charcoal/70'
                                )}
                              >
                                {task.text}
                              </span>
                            </div>
                            <span
                              className={clsx(
                                'text-[10px] font-mono shrink-0 ml-2 uppercase',
                                isNotStartedYet
                                  ? 'text-amber-800 font-bold'
                                  : isChecked
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-stone'
                              )}
                            >
                              {isNotStartedYet ? 'Locked' : isChecked ? 'Done' : 'Required'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* BOTTOM ACTION AREA */}
                <div className="pt-3.5 mt-4 border-t border-hairline flex items-center justify-between gap-2">
                  {challengesTab === 'archived' || isFinished ? (
                    <div className="flex items-center justify-between w-full">
                      {isChallengeConquered(c) ? (
                        <span className="text-xs font-bold text-amber-600 flex items-center gap-1.5">
                          <Trophy size={16} /> Conquered • Total +{c.totalXpEarned || (targetDays * 50)} XP
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                          <XCircle size={16} /> Challenge Expired / Failed
                        </span>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectedChallenge(c)}
                          className="text-xs font-bold text-charcoal hover:underline"
                        >
                          Analytics
                        </button>
                        {c.isArchived && (
                          <button
                            type="button"
                            onClick={() => toggleArchiveChallenge(c.id, false)}
                            className="text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                            title="Resume / Move back to Active Challenges"
                          >
                            <ArchiveRestore size={13} /> Unarchive
                          </button>
                        )}
                      </div>
                    </div>
                  ) : isTodayCompleted ? (
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold text-badge-success flex items-center gap-1.5">
                        <CheckCircle2 size={16} /> Completed (+50 XP &amp; +1 ❤️)
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectedChallenge(c)}
                        className="text-xs font-bold text-primary hover:underline"
                      >
                        Analytics
                      </button>
                    </div>
                  ) : isTodayFailed ? (
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                        <XCircle size={16} /> Failed on {activeDateKey} (-90% ❤️ Deducted)
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectedChallenge(c)}
                        className="text-xs font-bold text-primary hover:underline"
                      >
                        Analytics
                      </button>
                    </div>
                  ) : isNotStartedYet ? (
                    <div className="flex items-center justify-between w-full p-3 bg-amber-500/10 border border-amber-300/80 rounded-2xl text-xs shadow-2xs">
                      <div className="flex items-center gap-2 text-amber-900 font-semibold min-w-0">
                        <Lock size={15} className="text-amber-600 shrink-0" />
                        <span className="truncate">
                          {daysUntilStart === 1
                            ? `Starts Tomorrow (${safeFormat(c.startDate, 'dd MMM')}) • Tasks Locked for Today`
                            : `Starts in ${daysUntilStart} Days (${safeFormat(c.startDate, 'dd MMM yyyy')}) • Locked`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingChallenge(c)}
                          className="px-2.5 py-1 rounded-full bg-surface-card hover:bg-surface-bone text-amber-900 border border-amber-300 font-bold text-[11px] transition-colors cursor-pointer"
                          title="Change Start Date or Edit Parameters"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectedChallenge(c)}
                          className="text-[11px] font-bold text-primary hover:underline"
                        >
                          Analytics
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* FAIL BUTTON: NO EXCUSES, IMMEDIATE -90% HEALTH DEDUCTION */}
                      <button
                        type="button"
                        onClick={() => handleTriggerFailPenalty(c, activeDateKey)}
                        className="px-3 py-2 rounded-full bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                        title="No excuses allowed. Deducts 90% of your current Health!"
                      >
                        <ShieldAlert size={14} className="text-red-600 shrink-0" />
                        <span>Missed</span>
                        <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                          -90%
                        </span>
                      </button>

                      {/* COMPLETE TODAY BUTTON */}
                      <button
                        type="button"
                        onClick={async () => {
                          if (hasSubTasks && todayCompletedTaskIds.length < c.tasks.length) {
                            setPendingCompleteConfirm({ challenge: c, dateKey: activeDateKey });
                            return;
                          }
                          await logChallengeDay(c.id, activeDateKey, undefined, true);
                        }}
                        className="px-3.5 sm:px-4 py-2 rounded-full bg-badge-success hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer whitespace-nowrap flex-1 min-w-0"
                      >
                        <Check size={15} className="stroke-[3] shrink-0" />
                        <span className="truncate">Complete Day</span>
                        <span className="hidden sm:inline-flex items-center text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full bg-white/20 text-white shrink-0">
                          +{GAME_RULES.CHALLENGE_DAILY_XP} XP
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      );
    })()}

      {/* 4. CHALLENGE ANALYTICS OVERVIEW BAR (Positioned below tasks so tasks stay immediately accessible) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        <div className="p-4 bg-surface-card border border-hairline rounded-2xl shadow-2xs">
          <span className="text-xs text-charcoal flex items-center gap-1.5">
            <Flame size={14} className="text-primary" /> Active Challenges
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-black text-ink mt-1">
            {activeChallenges.length}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl shadow-2xs">
          <span className="text-xs text-charcoal flex items-center gap-1.5">
            <Trophy size={14} className="text-amber-500" /> Conquered
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-black text-badge-success mt-1">
            {completedChallenges.length}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl shadow-2xs">
          <span className="text-xs text-charcoal flex items-center gap-1.5">
            <Zap size={14} className="text-amber-500" /> Challenge EXP
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-black text-amber-600 mt-1">
            +{totalChallengeXp}
          </p>
        </div>

        <div className="p-4 bg-surface-card border border-hairline rounded-2xl shadow-2xs">
          <span className="text-xs text-charcoal flex items-center gap-1.5">
            <Heart size={14} className="text-red-500" /> Survival Rate
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-black text-primary mt-1">
            {overallSurvivalRate}%
          </p>
        </div>
      </div>

      {/* CREATE & EDIT CHALLENGE MODAL */}
      <CreateChallengeModal
        isOpen={isCreateOpen || Boolean(editingChallenge)}
        onClose={() => {
          setIsCreateOpen(false);
          setEditingChallenge(null);
        }}
        challengeToEdit={editingChallenge}
      />

      {/* CHALLENGE ANALYTICS MODAL */}
      <ChallengeDetailsModal
        challenge={
          inspectedChallenge
            ? challenges.find((c) => c.id === inspectedChallenge.id) ||
              inspectedChallenge
            : null
        }
        isOpen={Boolean(inspectedChallenge)}
        onClose={() => setInspectedChallenge(null)}
        onDelete={(chl) => {
          setInspectedChallenge(null);
          setChallengeToDelete(chl);
        }}
        onEdit={(chl) => {
          setInspectedChallenge(null);
          setEditingChallenge(chl);
        }}
      />

      {/* IN-APP CONFIRMATION FOR HARDCORE CHALLENGE MISS PENALTY */}
      <Modal
        isOpen={Boolean(pendingFailConfirm)}
        onClose={() => {
          if (!isActionSubmitting) setPendingFailConfirm(null);
        }}
        title="Hardcore Challenge Penalty"
        isBusy={isActionSubmitting}
        maxWidth="sm"
      >
        {pendingFailConfirm && (() => {
          const { currentHearts, deducted, remaining } = getIntegerFailDeduction(
            user?.gamification?.hearts ?? GAME_RULES.STARTING_HEARTS
          );
          return (
            <div className="space-y-4">
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5 text-red-700">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>Mark Missed for &ldquo;{pendingFailConfirm.challenge.name}&rdquo;?</span>
                </p>
                <p>
                  Date: <strong>{pendingFailConfirm.dateKey}</strong>. Deducts{' '}
                  <strong>-{deducted} ❤️</strong> ({currentHearts} → {remaining}) and{' '}
                  <strong>-{GAME_RULES.CHALLENGE_FAIL_XP_PENALTY} XP</strong>.
                </p>
                {remaining === 0 && (
                  <p className="font-bold text-red-700">
                    Warning: Hearts will reach 0 and trigger Sudden Death Reset!
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isActionSubmitting}
                  onClick={() => setPendingFailConfirm(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isActionSubmitting}
                  onClick={() => void executeConfirmFailPenalty()}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {isActionSubmitting ? 'Applying...' : 'Confirm Miss Penalty'}
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* IN-APP CONFIRMATION FOR COMPLETING ALL MANDATORY CHALLENGE TASKS */}
      <Modal
        isOpen={Boolean(pendingCompleteConfirm)}
        onClose={() => {
          if (!isActionSubmitting) setPendingCompleteConfirm(null);
        }}
        title="Complete Mandatory Tasks"
        isBusy={isActionSubmitting}
        maxWidth="sm"
      >
        {pendingCompleteConfirm && (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-charcoal leading-relaxed">
              All <strong>{pendingCompleteConfirm.challenge.tasks.length} tasks</strong> in{' '}
              <strong>&ldquo;{pendingCompleteConfirm.challenge.name}&rdquo;</strong> are mandatory.
              Check off all remaining tasks and complete today?
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={isActionSubmitting}
                onClick={() => setPendingCompleteConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isActionSubmitting}
                onClick={() => void executeConfirmCompleteDay()}
              >
                {isActionSubmitting ? 'Completing...' : 'Complete All & Finish Day'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* SECURITY MODAL FOR DELETING A CHALLENGE */}
      <SecurityModal
        isOpen={Boolean(challengeToDelete)}
        onClose={() => setChallengeToDelete(null)}
        title="Confirm Challenge Deletion"
        actionTitle={`Permanently delete challenge "${challengeToDelete?.name}"`}
        isDanger={true}
        onSuccess={async () => {
          if (challengeToDelete) {
            await deleteChallenge(challengeToDelete.id);
            setChallengeToDelete(null);
          }
        }}
      />
    </div>
  );
};
