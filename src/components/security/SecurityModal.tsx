import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useAppStore } from '../../stores/useAppStore';
import { ShieldCheck, ShieldAlert, Lock, AlertTriangle, KeyRound, Info } from 'lucide-react';
import clsx from 'clsx';
import { verifySecurityAnswer, hashSecurityAnswer, hasSecurityGuard, normalizeSecurityAnswer } from '../../utils/cryptoUtils';
import { migrateSecurityAnswerInDb } from '../../services/firestoreService';
import { reauthenticateCurrentUser } from '../../services/firebase';

interface SecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  actionTitle: string; // e.g. "Edit Habit: Drink Water" or "Delete Habit" or "Reset All Account Data"
  isDanger?: boolean;
  onSuccess: () => void | Promise<void>;
  onOpenProfileSetup?: () => void;
  zIndex?: string;
}

export const SecurityModal: React.FC<SecurityModalProps> = ({
  isOpen,
  onClose,
  title = 'Security Verification',
  actionTitle,
  isDanger = false,
  onSuccess,
  onOpenProfileSetup,
  zIndex,
}) => {
  const { user, currentUser } = useAppStore();
  const [answer, setAnswer] = useState('');
  const [typedConfirm, setTypedConfirm] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');

  useEffect(() => {
    if (isOpen) {
      setAnswer('');
      setTypedConfirm('');
      setError('');
      setIsVerifying(false);
      setRecoveryMode(false);
      setAccountPassword('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setTimeout(() => setLockoutSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [lockoutSeconds]);

  if (!isOpen) return null;

  const security = user?.security;
  const hasSecurityQuestion = hasSecurityGuard(user);
  const providerIds = currentUser?.providerData?.map((p) => p.providerId) || [];
  const hasEmailPasswordLogin = providerIds.includes('password');
  const canRecoverViaLogin = Boolean(
    currentUser && !currentUser.isAnonymous && (hasEmailPasswordLogin || providerIds.includes('google.com'))
  );

  const handleRecoveryVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsVerifying(true);
    try {
      await reauthenticateCurrentUser(hasEmailPasswordLogin ? accountPassword : undefined);
      setFailedAttempts(0);
      setLockoutSeconds(0);
      await onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Security recovery error:', err);
      setError(err?.message || 'Account re-verification failed. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recoveryMode) {
      await handleRecoveryVerify(e);
      return;
    }
    if (lockoutSeconds > 0) {
      setError(`Too many wrong attempts. Please wait ${lockoutSeconds}s or recover via account login.`);
      return;
    }
    setError('');

    if (!hasSecurityQuestion) {
      await handleProceedWithoutGuard();
      return;
    }

    const trimmedInput = answer.trim();
    if (!trimmedInput) {
      setError('Please enter your security answer');
      return;
    }

    setIsVerifying(true);
    try {
      let isMatch = false;

      if (security?.answerHash && security?.salt) {
        isMatch = await verifySecurityAnswer(trimmedInput, security.answerHash, security.salt);
      } else if (security?.answer) {
        // Legacy plain text verification + auto migration deleting plaintext answer field
        isMatch = normalizeSecurityAnswer(trimmedInput) === normalizeSecurityAnswer(security.answer);
        if (isMatch && currentUser && security.question) {
          try {
            const { hash, salt } = await hashSecurityAnswer(trimmedInput);
            await migrateSecurityAnswerInDb(currentUser.uid, security.question, hash, salt);
          } catch (migrateErr) {
            console.warn('Auto migration of security answer failed:', migrateErr);
          }
        }
      }

      if (!isMatch) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setLockoutSeconds(30);
          setError('Too many wrong attempts. Locked for 30s — or tap Forgot answer below.');
        } else {
          setError(`Incorrect answer (${nextFails}/5 attempts). Please check your answer and try again.`);
        }
        setIsVerifying(false);
        return;
      }

      setFailedAttempts(0);
      await onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Security action failed:', err);
      setError(err?.message || 'Action failed');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleProceedWithoutGuard = async () => {
    if (isDanger && typedConfirm.trim().toUpperCase() !== 'CONFIRM') {
      setError('Please type "CONFIRM" in the box below to authorize this destructive action.');
      return;
    }

    setIsVerifying(true);
    setError('');
    try {
      await onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Action failed:', err);
      setError(err?.message || 'Action failed');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle="Accidental-Action Guard: Protects your account against unintended actions"
      maxWidth="md"
      zIndex={zIndex}
      isBusy={isVerifying}
    >
      <form onSubmit={handleVerify} className="space-y-4 pt-1">
        {/* ACTION SUMMARY BADGE */}
        <div
          className={clsx(
            'p-3.5 rounded-2xl border flex items-start gap-3 shadow-2xs',
            isDanger
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-surface-bone border-hairline text-ink'
          )}
        >
          {isDanger ? (
            <AlertTriangle size={20} className="text-red-600 shrink-0 mt-0.5" />
          ) : (
            <KeyRound size={20} className="text-primary shrink-0 mt-0.5" />
          )}
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider block opacity-70">
              Guarded Action:
            </span>
            <p className="text-xs sm:text-sm font-bold leading-tight">{actionTitle}</p>
          </div>
        </div>

        {/* CLARIFICATION NOTE */}
        <div className="flex items-start gap-2 p-2.5 bg-surface-bone/60 rounded-xl text-[11px] text-charcoal border border-hairline/60">
          <Info size={14} className="text-charcoal shrink-0 mt-0.5" />
          <span>This confirmation guard protects against accidental edits, deletions, and resets.</span>
        </div>

        {hasSecurityQuestion && recoveryMode ? (
          <>
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-900 space-y-1.5">
              <p className="font-bold">Verify Identity via Account Login</p>
              <p className="text-blue-800 leading-relaxed">
                {hasEmailPasswordLogin
                  ? 'Enter your HabitSeen account password to authorize this action without your security answer.'
                  : 'Confirm with your Google account popup to authorize this action.'}
              </p>
            </div>

            {hasEmailPasswordLogin && (
              <Input
                label="Account Password"
                type="password"
                placeholder="Enter your login password"
                value={accountPassword}
                onChange={(e) => {
                  setAccountPassword(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
                required
              />
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2 animate-in fade-in">
                <ShieldAlert size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-hairline">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRecoveryMode(false);
                  setError('');
                }}
                disabled={isVerifying}
              >
                Back
              </Button>
              <Button
                type="submit"
                variant={isDanger ? 'danger' : 'primary'}
                size="md"
                disabled={isVerifying}
                className="gap-1.5"
              >
                {isVerifying
                  ? 'Verifying...'
                  : hasEmailPasswordLogin
                  ? 'Verify Password & Authorize'
                  : 'Continue with Google'}
              </Button>
            </div>
          </>
        ) : hasSecurityQuestion ? (
          <>
            {/* QUESTION DISPLAY */}
            <div className="p-4 bg-surface-card rounded-2xl border border-hairline space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-charcoal block">
                Your Security Question:
              </span>
              <p className="text-sm sm:text-base font-bold text-ink flex items-center gap-2">
                <Lock size={16} className="text-primary shrink-0" />
                <span>{security?.question}</span>
              </p>
            </div>

            {/* ANSWER INPUT */}
            <div className="space-y-1">
              <Input
                label="Your Secret Answer"
                placeholder="Type your answer here..."
                type="text"
                autoComplete="off"
                disabled={isVerifying || lockoutSeconds > 0}
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
                required
              />
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] text-stone">
                  Case-insensitive &bull; PBKDF2 Web Crypto
                </p>
                {canRecoverViaLogin && (
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={() => {
                      setRecoveryMode(true);
                      setError('');
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Forgot answer?
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2 animate-in fade-in">
                <ShieldAlert size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* ACTIONS */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-hairline">
              <Button type="button" variant="ghost" onClick={onClose} disabled={isVerifying}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={isDanger ? 'danger' : 'primary'}
                size="md"
                disabled={isVerifying || lockoutSeconds > 0}
                className="gap-1.5"
              >
                {lockoutSeconds > 0 ? (
                  `Wait ${lockoutSeconds}s...`
                ) : isVerifying ? (
                  'Verifying...'
                ) : (
                  <>
                    <ShieldCheck size={16} /> Confirm &amp; Authorize
                  </>
                )}
              </Button>
            </div>
          </>
        ) : (
          /* NO SECURITY QUESTION CONFIGURED YET */
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldAlert size={16} className="text-amber-600" /> No Security Question Set Up Yet
              </p>
              <p className="text-amber-800 leading-relaxed">
                You haven't set up a security question yet in your Profile. Setting one up prevents unauthorized edits, deletions, or data resets.
              </p>
            </div>

            {isDanger && (
              <div className="p-3 bg-red-50/80 border border-red-200 rounded-xl space-y-2">
                <span className="text-xs font-bold text-red-950 block">
                  Destructive Confirmation Required:
                </span>
                <Input
                  label='Type "CONFIRM" to proceed with this action'
                  placeholder="CONFIRM"
                  value={typedConfirm}
                  onChange={(e) => {
                    setTypedConfirm(e.target.value);
                    if (error) setError('');
                  }}
                  required
                />
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2 animate-in fade-in">
                <ShieldAlert size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-hairline">
              <Button type="button" variant="ghost" onClick={onClose} disabled={isVerifying}>
                Cancel
              </Button>
              {onOpenProfileSetup && (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={isVerifying}
                  onClick={() => {
                    onClose();
                    onOpenProfileSetup();
                  }}
                  className="gap-1.5"
                >
                  Configure in Profile
                </Button>
              )}
              <Button
                type="button"
                variant={isDanger ? 'danger' : 'primary'}
                size="md"
                disabled={isVerifying || (isDanger && typedConfirm.trim().toUpperCase() !== 'CONFIRM')}
                onClick={handleProceedWithoutGuard}
              >
                {isVerifying ? 'Processing...' : 'Proceed Without Guard'}
              </Button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
};
