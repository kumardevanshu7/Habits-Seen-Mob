import React, { useState, useEffect, useRef, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '../../stores/useAppStore';
import { GAME_RULES } from '../../constants/gamification';
import { HeartPulse, AlertTriangle, ShieldAlert, RefreshCw, Trash2 } from 'lucide-react';
import { SecurityModal } from '../security/SecurityModal';

const REVIVAL_COUNTDOWN_SECONDS = 10;

export const ZeroVitalityPurgeModal: React.FC = () => {
  const {
    user,
    currentUser,
    habits,
    challenges,
    habitBreaks,
    habitsLoaded,
    logsLoaded,
    challengesLoaded,
    habitBreaksLoaded,
    softResetAccount,
    resetEntireAccount,
  } = useAppStore();

  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const maxHearts = user?.gamification?.maxHearts || GAME_RULES.STARTING_HEARTS;
  const suddenDeathReason =
    user?.gamification?.lastHeartLossReason ||
    'Vitality (Hearts) dropped to 0 due to missed habits or failed challenges.';

  const hearts = user?.gamification?.hearts;
  const isDataHydrated =
    habitsLoaded && logsLoaded && challengesLoaded && habitBreaksLoaded;
  const isZeroLives =
    Boolean(currentUser) &&
    Boolean(user?.isOnboarded) &&
    typeof hearts === 'number' &&
    hearts <= 0;

  const [secondsLeft, setSecondsLeft] = useState(REVIVAL_COUNTDOWN_SECONDS);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCompletedPendingSync, setIsCompletedPendingSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFullWipeSecurityOpen, setIsFullWipeSecurityOpen] = useState(false);
  const [isForegroundVisible, setIsForegroundVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  const hasTriggeredRef = useRef(false);
  const deadlineRef = useRef<number | null>(null);
  const remainingMsRef = useRef<number>(REVIVAL_COUNTDOWN_SECONDS * 1000);

  // Track foreground tab / app visibility so backgrounded sessions never auto-wipe unnoticed
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsForegroundVisible(visible);
      if (!visible && deadlineRef.current !== null) {
        remainingMsRef.current = Math.max(0, deadlineRef.current - Date.now());
        deadlineRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Reset all local countdown/action state when hearts recover or modal is dismissed
  useEffect(() => {
    if (!isZeroLives) {
      remainingMsRef.current = REVIVAL_COUNTDOWN_SECONDS * 1000;
      deadlineRef.current = null;
      setSecondsLeft(REVIVAL_COUNTDOWN_SECONDS);
      setIsProcessing(false);
      setIsCompletedPendingSync(false);
      setError(null);
      hasTriggeredRef.current = false;
    }
  }, [isZeroLives]);

  // Drift-free deadline countdown; pauses automatically while unhydrated, hidden in background, busy, or authorizing full wipe
  useEffect(() => {
    if (
      !isZeroLives ||
      !isDataHydrated ||
      !isForegroundVisible ||
      isFullWipeSecurityOpen ||
      isProcessing ||
      isCompletedPendingSync ||
      Boolean(error)
    ) {
      if (deadlineRef.current !== null) {
        remainingMsRef.current = Math.max(0, deadlineRef.current - Date.now());
        deadlineRef.current = null;
      }
      return;
    }

    if (remainingMsRef.current <= 0) {
      setSecondsLeft(0);
      return;
    }

    deadlineRef.current = Date.now() + remainingMsRef.current;

    const tick = () => {
      if (deadlineRef.current === null) return;
      const msLeft = Math.max(0, deadlineRef.current - Date.now());
      remainingMsRef.current = msLeft;
      setSecondsLeft(Math.ceil(msLeft / 1000));
      if (msLeft <= 0) {
        deadlineRef.current = null;
      }
    };

    tick();
    const interval = setInterval(tick, 200);
    return () => {
      clearInterval(interval);
      if (deadlineRef.current !== null) {
        remainingMsRef.current = Math.max(0, deadlineRef.current - Date.now());
        deadlineRef.current = null;
      }
    };
  }, [
    isZeroLives,
    isDataHydrated,
    isForegroundVisible,
    isFullWipeSecurityOpen,
    isProcessing,
    isCompletedPendingSync,
    error,
  ]);

  const handleSoftReset = useCallback(async () => {
    if (hasTriggeredRef.current || !isDataHydrated) return;
    hasTriggeredRef.current = true;
    deadlineRef.current = null;
    remainingMsRef.current = 0;
    setIsProcessing(true);
    setError(null);

    try {
      await softResetAccount();
      // Keep button locked in restoring state until Firestore listener closes modal via hearts > 0
      setIsCompletedPendingSync(true);
    } catch (err: any) {
      console.error('Failed to revive account vitality:', err);
      hasTriggeredRef.current = false;
      setIsCompletedPendingSync(false);
      setError(err?.message || 'Failed to revive vitality. Please check your connection and retry.');
    } finally {
      setIsProcessing(false);
    }
  }, [isDataHydrated, softResetAccount]);

  // Separate effect for triggering when foreground countdown reaches 0
  useEffect(() => {
    if (
      isZeroLives &&
      isDataHydrated &&
      isForegroundVisible &&
      secondsLeft === 0 &&
      !hasTriggeredRef.current &&
      !isProcessing &&
      !isCompletedPendingSync &&
      !error &&
      !isFullWipeSecurityOpen
    ) {
      void handleSoftReset();
    }
  }, [
    secondsLeft,
    isZeroLives,
    isDataHydrated,
    isForegroundVisible,
    isProcessing,
    isCompletedPendingSync,
    error,
    isFullWipeSecurityOpen,
    handleSoftReset,
  ]);

  const handleRetry = () => {
    hasTriggeredRef.current = false;
    void handleSoftReset();
  };

  // Focus trap inside alertdialog when open and SecurityModal is not overlaid
  useEffect(() => {
    if (!isZeroLives || isFullWipeSecurityOpen) return;
    const container = dialogRef.current;
    if (!container) return;

    const getFocusable = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

    const firstFocusable = getFocusable()[0];
    if (firstFocusable && !container.contains(document.activeElement)) {
      firstFocusable.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const focusables = getFocusable();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isZeroLives, isFullWipeSecurityOpen, isProcessing, isCompletedPendingSync, error]);

  if (!isZeroLives) return null;

  const isBusy = isProcessing || isCompletedPendingSync;

  const modalContent = (
    <div
      ref={dialogRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="fixed inset-0 z-[9999] bg-[#0c0505] text-white flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto select-none animate-in fade-in duration-300"
    >
      {/* Background Warning Ambient Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at center, rgba(220, 38, 38, 0.2) 0%, transparent 55%, #000000 100%)',
        }}
      />
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-600 via-amber-500 to-red-600 animate-pulse" />

      {/* Main Revival Container */}
      <div className="relative z-10 w-full max-w-lg bg-[#180a0a] border-2 border-red-500/50 rounded-3xl p-6 sm:p-8 shadow-[0_0_60px_rgba(234,40,4,0.35)] text-center space-y-6">
        {/* Supportive Vitality Pulse Icon */}
        <div className="flex justify-center">
          <div className="relative">
            <div className="w-22 h-22 rounded-full bg-red-950/80 border-2 border-red-500 flex items-center justify-center text-red-400 shadow-[0_0_30px_rgba(234,40,4,0.5)]">
              <HeartPulse size={44} className="stroke-[2.2] animate-pulse" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center text-xs font-black shadow-md border-2 border-[#180a0a]">
              0
            </div>
          </div>
        </div>

        {/* Header Titles - Supportive, Non-Punitive Framing */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono font-bold uppercase tracking-wider">
            <AlertTriangle size={13} className="text-red-500 shrink-0" />
            <span>Vitality Depleted &bull; Recovery Protocol</span>
          </div>

          <h2
            id={titleId}
            className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight uppercase"
          >
            Sudden Death Reset
          </h2>
          <p
            id={descId}
            className="text-stone text-xs sm:text-sm max-w-sm mx-auto leading-relaxed"
          >
            Your hearts hit <strong className="text-red-400">0</strong>. Active habits, challenges &amp; streaks will be cleared and logged to your Sudden Death History before reviving with fresh {maxHearts}/{maxHearts} hearts.
          </p>
        </div>

        {/* Sudden Death Cause Banner */}
        <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-xl text-left">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-red-400 block">
            Trigger Reason
          </span>
          <p className="text-xs text-red-100 font-semibold mt-0.5 leading-snug">
            {suddenDeathReason}
          </p>
        </div>

        {/* 10-Second Digital Countdown Display */}
        <div className="p-5 bg-black/60 border border-red-900/60 rounded-2xl space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-widest text-red-400 block">
            {!isDataHydrated
              ? 'Syncing Active Data Before Revival...'
              : isFullWipeSecurityOpen
              ? 'Countdown Paused (Verification Open)'
              : 'Automatic Revival In'}
          </span>

          <div className="font-mono font-black text-6xl sm:text-7xl text-red-500 tracking-tight flex items-center justify-center gap-1 drop-shadow-[0_0_20px_rgba(234,40,4,0.6)]">
            <span>00:</span>
            <span>{String(secondsLeft).padStart(2, '0')}</span>
          </div>

          {/* Smooth Depleting Progress Bar */}
          <div className="w-full bg-red-950/80 rounded-full h-2.5 overflow-hidden border border-red-900/50">
            <div
              className="bg-gradient-to-r from-red-600 to-amber-500 h-full rounded-full transition-all duration-200 ease-linear"
              style={{ width: `${(secondsLeft / REVIVAL_COUNTDOWN_SECONDS) * 100}%` }}
            />
          </div>
        </div>

        {/* Consequence Description */}
        <div className="text-[11px] text-stone/80 text-left bg-red-950/20 border border-red-900/40 rounded-xl p-3 space-y-1">
          <p className="font-bold text-red-300 flex items-center gap-1.5">
            <ShieldAlert size={14} className="text-red-500 shrink-0" />
            <span>Sudden Death Protocol:</span>
          </p>
          <ul className="list-disc list-inside space-y-0.5 text-stone/90 pl-1">
            <li>
              {isDataHydrated
                ? `All active data wiped (${habits.length} habits, ${challenges.length} challenges, ${habitBreaks.length} timers) and XP reset to 0.`
                : 'Loading active habits, challenges, and timers before wipe...'}
            </li>
            <li>Reason &amp; deleted habits are permanently saved in your Sudden Death History log.</li>
            <li>Hearts restore to fresh {maxHearts}/{maxHearts} vitality so you can rebuild from Zero.</li>
          </ul>
        </div>

        {/* Error Alert with Retry Button */}
        {error && (
          <div className="p-3 bg-red-950/80 border border-red-500 rounded-xl text-left space-y-2">
            <p className="text-xs text-red-300 flex items-center gap-1.5 font-bold">
              <AlertTriangle size={14} className="text-red-400 shrink-0" />
              <span>{error}</span>
            </p>
            <button
              type="button"
              onClick={handleRetry}
              disabled={isBusy || !isDataHydrated}
              className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              Retry Revival
            </button>
          </div>
        )}

        {/* Immediate Revival Action Button */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void handleSoftReset()}
            disabled={isBusy || !isDataHydrated}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold text-sm h-12 px-6 rounded-full shadow-lg transition-all active:scale-95 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {isBusy ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                <span>Restoring Vitality...</span>
              </>
            ) : !isDataHydrated ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                <span>Syncing Data...</span>
              </>
            ) : (
              <>
                <HeartPulse size={16} />
                <span>Revive Now (Skip Countdown)</span>
              </>
            )}
          </button>

          {/* Optional Full Account Wipe behind Security Check */}
          <div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setIsFullWipeSecurityOpen(true)}
              className="text-stone/60 hover:text-red-400 text-xs font-medium underline-offset-2 hover:underline transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none"
            >
              <Trash2 size={12} />
              <span>Want a fresh start? Perform full account wipe</span>
            </button>
          </div>
        </div>
      </div>

      {/* Security Modal Guard for Full Account Wipe (rendered on top of z-[9999]) */}
      <SecurityModal
        isOpen={isFullWipeSecurityOpen}
        onClose={() => setIsFullWipeSecurityOpen(false)}
        title="Authorize Full Account Wipe"
        actionTitle="Permanently Delete All Habits, History, and Reset to Onboarding"
        isDanger
        zIndex="z-[10001]"
        onSuccess={async () => {
          if (hasTriggeredRef.current || isBusy) return;
          hasTriggeredRef.current = true;
          deadlineRef.current = null;
          setIsProcessing(true);
          try {
            await resetEntireAccount();
            setIsCompletedPendingSync(true);
          } catch (err: any) {
            console.error('Failed to wipe account:', err);
            hasTriggeredRef.current = false;
            setIsCompletedPendingSync(false);
            setError(err?.message || 'Failed to execute account wipe.');
          } finally {
            setIsProcessing(false);
          }
        }}
      />
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};
