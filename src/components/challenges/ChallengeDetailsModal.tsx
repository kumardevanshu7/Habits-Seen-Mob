import React from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Challenge } from '../../types/habit';
import { CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import { getChallengeReward, GAME_RULES } from '../../constants/gamification';
import { safeFormat } from '../../utils/challengeState';
import {
  Flame,
  Trophy,
  Heart,
  Zap,
  Calendar,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Target,
  Trash2,
  Award,
  TrendingUp,
  Pencil,
} from 'lucide-react';
import { addDays, format, parseISO, isSameDay, isValid } from 'date-fns';
import clsx from 'clsx';

interface ChallengeDetailsModalProps {
  challenge: Challenge | null;
  isOpen: boolean;
  onClose: () => void;
  onDelete?: (challenge: Challenge) => void;
  onEdit?: (challenge: Challenge) => void;
}

export const ChallengeDetailsModal: React.FC<ChallengeDetailsModalProps> = ({
  challenge,
  isOpen,
  onClose,
  onDelete,
  onEdit,
}) => {
  if (!challenge) return null;

  const IconComp =
    CATEGORY_ICONS.find((i) => i.id === challenge.icon)?.icon || CATEGORY_ICONS[0].icon;
  const vibrantColor = boostVibrancy(challenge.color);
  const iconColor = getContrastIconColor(vibrantColor);

  const dayLogs = challenge.dayLogs || {};
  const logValues = Object.values(dayLogs);
  const completedCount = logValues.filter((l) => l.status === 'COMPLETED').length;
  const failedCount = logValues.filter((l) => l.status === 'FAILED').length;
  const targetDays = Math.max(1, challenge.targetDays || 7);
  const completionPct = Math.min(100, Math.round((completedCount / targetDays) * 100));
  const daysRemaining = Math.max(0, targetDays - completedCount);

  // Compute current & best streak inside this challenge
  let currentStreak = 0;
  let bestStreak = 0;
  let running = 0;

  const parsedStartDate = challenge.startDate && isValid(parseISO(challenge.startDate))
    ? parseISO(challenge.startDate)
    : new Date();

  const challengeDays = Array.from({ length: targetDays }).map((_, i) => {
    const d = addDays(parsedStartDate, i);
    const key = format(d, 'yyyy-MM-dd');
    const log = dayLogs[key];
    if (log?.status === 'COMPLETED') {
      running++;
      if (running > bestStreak) bestStreak = running;
    } else if (log?.status === 'FAILED') {
      running = 0;
    }
    return {
      dayNumber: i + 1,
      dateObj: d,
      dateKey: key,
      log,
    };
  });
  currentStreak = running;

  const disciplineIntegrity =
    completedCount + failedCount > 0
      ? Math.round((completedCount / (completedCount + failedCount)) * 100)
      : 100;

  const { totalPossibleXp, dailyXp } = getChallengeReward(challenge);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={challenge.name}
      subtitle={`${targetDays}-Day Challenge • ${
        challenge.startDate && isValid(parseISO(challenge.startDate))
          ? format(parseISO(challenge.startDate), 'dd MMM')
          : 'Active'
      }${
        challenge.endDate && isValid(parseISO(challenge.endDate))
          ? ` – ${format(parseISO(challenge.endDate), 'dd MMM yyyy')}`
          : ''
      }`}
      maxWidth="xl"
    >
      <div className="space-y-5">
        {/* 1. HEADER SUMMARY CARD */}
        <div
          className="p-3.5 sm:p-4 rounded-2xl border-2 space-y-3 shadow-xs"
          style={{
            borderColor: `${vibrantColor}60`,
            backgroundColor: `${vibrantColor}12`,
          }}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm"
                style={{ backgroundColor: vibrantColor, color: iconColor }}
              >
                <IconComp size={22} strokeWidth={2.5} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-ink text-white">
                    {targetDays}-Day
                  </span>
                  {challenge.status === 'COMPLETED' ? (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-badge-success text-white">
                      🏆 Completed
                    </span>
                  ) : challenge.status === 'FAILED' ? (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-red-600 text-white">
                      Failed
                    </span>
                  ) : (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                      -90% Hearts Risk
                    </span>
                  )}
                </div>
                <h3 className="font-display font-bold text-base sm:text-lg text-ink mt-1 break-words leading-snug">
                  {challenge.name}
                </h3>
              </div>
            </div>

            {onDelete && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => onDelete(challenge)}
                className="gap-1 shrink-0 h-8 px-2.5 text-xs"
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between pt-2.5 border-t border-black/10 text-xs">
            <span className="font-semibold text-charcoal uppercase tracking-wider text-[11px]">
              Overall Progress
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-charcoal font-mono">
                {completedCount}/{targetDays} days
              </span>
              <span className="font-mono text-lg font-black text-ink">
                {completionPct}%
              </span>
            </div>
          </div>
        </div>

        {/* 2. KEY METRICS */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-badge-success" /> Days Done
            </span>
            <p className="font-mono text-2xl font-black text-badge-success mt-1">
              {completedCount}{' '}
              <span className="text-xs font-sans text-charcoal">/ {targetDays}</span>
            </p>
          </div>

          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <Target size={14} className="text-primary" /> Days Left
            </span>
            <p className="font-mono text-2xl font-black text-ink mt-1">
              {daysRemaining}{' '}
              <span className="text-xs font-sans text-charcoal">days</span>
            </p>
          </div>

          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <Flame size={14} className="text-orange-500" /> Best Streak
            </span>
            <p className="font-mono text-2xl font-black text-orange-600 mt-1">
              {bestStreak}{' '}
              <span className="text-xs font-sans text-charcoal">
                (Now: {currentStreak}d)
              </span>
            </p>
          </div>

          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <Zap size={14} className="text-amber-500" /> XP Earned
            </span>
            <p className="font-mono text-2xl font-black text-amber-600 mt-1">
              +{challenge.totalXpEarned || completedCount * dailyXp}{' '}
              <span className="text-xs font-sans text-charcoal">XP</span>
            </p>
          </div>

          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <Heart size={14} className="text-red-500" /> Hearts
            </span>
            <div className="flex items-center gap-2 mt-1 font-mono text-sm font-bold">
              <span className="text-emerald-600">
                +{challenge.totalHeartsGained || completedCount} ❤️
              </span>
              <span className="text-stone">/</span>
              <span className="text-red-600">
                -{challenge.totalHeartsLost || 0} ❤️
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-surface-card border border-hairline rounded-2xl">
            <span className="text-xs text-charcoal flex items-center gap-1.5">
              <TrendingUp size={14} className="text-blue-600" /> Success Rate
            </span>
            <p className="font-mono text-2xl font-black text-blue-600 mt-1">
              {disciplineIntegrity}%
            </p>
          </div>
        </div>

        {/* 3. PROGRESS BAR */}
        <div className="p-4 bg-surface-card border border-hairline rounded-3xl space-y-3 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                <Award size={15} />
              </span>
              <div>
                <h4 className="font-display font-bold text-sm text-ink leading-tight">
                  Progress
                </h4>
                <span className="text-[11px] text-charcoal font-medium">
                  {completedCount} of {targetDays} days ({completionPct}%)
                </span>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-3 py-1 rounded-full bg-amber-500/10 text-amber-800 border border-amber-300/70 w-fit self-start sm:self-auto">
              <Zap size={12} className="fill-amber-500 text-amber-500 shrink-0" />
              <span>+{totalPossibleXp} XP</span>
              <span className="text-amber-400">•</span>
              <Heart size={12} className="fill-red-500 text-red-500 shrink-0" />
              <span>Full Heal</span>
            </div>
          </div>

          <div className="w-full bg-surface-bone h-3 rounded-full overflow-hidden border border-hairline/80">
            <div
              className="h-full rounded-full transition-all duration-500 shadow-2xs"
              style={{
                width: `${completionPct}%`,
                backgroundColor: vibrantColor,
              }}
            />
          </div>

          <div className="space-y-2 pt-1 border-t border-hairline/60">
            <div className="flex items-center justify-between text-xs text-charcoal">
              <span>
                Start:{' '}
                <strong className="text-ink font-mono font-bold">
                  {safeFormat(challenge.startDate, 'dd MMM yyyy')}
                </strong>
              </span>
              <span>
                End:{' '}
                <strong className="text-ink font-mono font-bold">
                  {safeFormat(challenge.endDate, 'dd MMM yyyy')}
                </strong>
              </span>
            </div>

            <div
              className={clsx(
                'p-2 rounded-xl text-xs font-semibold text-center border flex items-center justify-center gap-1.5',
                failedCount === 0
                  ? 'bg-emerald-500/10 text-emerald-800 border-emerald-300/60'
                  : 'bg-red-500/10 text-red-800 border-red-300/60'
              )}
            >
              <span>
                {failedCount === 0
                  ? '🔥 Perfect Streak Active'
                  : `⚠️ ${failedCount} day(s) missed (-${GAME_RULES.CHALLENGE_FAIL_HEALTH_DEDUCTION_PCT}% ❤️ each)`}
              </span>
            </div>
          </div>
        </div>

        {/* 4. DAILY LOG */}
        <div className="p-4 bg-surface-card border border-hairline rounded-2xl space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-xs font-bold uppercase tracking-wider text-charcoal flex items-center gap-1.5">
              <Calendar size={14} className="text-primary" /> Daily Log ({targetDays} Days)
            </h4>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-badge-success">
                <CheckCircle2 size={12} /> Done ({completedCount})
              </span>
              <span className="flex items-center gap-1 text-red-600">
                <XCircle size={12} /> Failed ({failedCount})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2 max-h-64 overflow-y-auto p-1">
            {challengeDays.map((d) => {
              const isDone = d.log?.status === 'COMPLETED';
              const isFailed = d.log?.status === 'FAILED';
              const isToday = isSameDay(d.dateObj, new Date());

              return (
                <div
                  key={d.dateKey}
                  className={clsx(
                    'p-2 rounded-xl text-center flex flex-col items-center justify-center gap-0.5 transition-all min-w-0',
                    isDone &&
                      'bg-emerald-50 text-emerald-900 font-bold shadow-2xs',
                    isFailed &&
                      'bg-red-50 text-red-900 font-bold shadow-2xs',
                    !isDone &&
                      !isFailed &&
                      'bg-surface-bone/70 text-charcoal',
                    isToday
                      ? 'border-2 border-primary'
                      : isDone
                      ? 'border border-emerald-400'
                      : isFailed
                      ? 'border border-red-400'
                      : 'border border-hairline'
                  )}
                >
                  <span className="text-[10px] font-mono uppercase opacity-75 whitespace-nowrap">
                    Day {d.dayNumber}
                  </span>
                  <span className="font-mono text-xs font-black whitespace-nowrap">
                    {format(d.dateObj, 'dd MMM')}
                  </span>
                  <span className="text-[10px] mt-0.5 whitespace-nowrap">
                    {isDone
                      ? `✓ +${GAME_RULES.CHALLENGE_DAILY_XP} XP`
                      : isFailed
                      ? `✕ -${GAME_RULES.CHALLENGE_FAIL_HEALTH_DEDUCTION_PCT}% ❤️`
                      : isToday
                      ? '● Today'
                      : '○ Pending'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. RULES REMINDER (Clean Bullet Points) */}
        <div className="p-3.5 bg-red-50/70 border border-red-200 rounded-2xl text-xs text-red-900 space-y-1.5">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle size={15} className="text-red-600 shrink-0" />
            <span>Challenge Rules</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-red-800/90 leading-snug">
            <li>Finish all tasks daily</li>
            <li>Missing a day costs {GAME_RULES.CHALLENGE_FAIL_HEALTH_DEDUCTION_PCT}% Hearts</li>
            <li>No excuses or skips</li>
          </ul>
        </div>

        {/* Clean Single-Row Footer Actions */}
        <div className={clsx('pt-3 border-t border-hairline grid gap-2.5', onEdit ? 'grid-cols-2' : 'grid-cols-1')}>
          {onEdit && (
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                onClose();
                onEdit(challenge);
              }}
              className="w-full justify-center gap-1.5 text-xs font-bold"
            >
              <Pencil size={14} /> Edit Tasks
            </Button>
          )}
          <Button variant="dark" size="md" onClick={onClose} className="w-full justify-center text-xs font-bold">
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
