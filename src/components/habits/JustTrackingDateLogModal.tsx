import React, { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Check, Clock, Hash, Minus, Plus, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import confetti from 'canvas-confetti';
import { Habit } from '../../types/habit';
import { useAppStore } from '../../stores/useAppStore';
import { evaluateHabitSuccess, getPairSlotIds } from '../../utils/streakEngine';
import { formatTimerClock } from './TimerTrackerControl';
import { ChecklistPartsGroup } from './ChecklistPartsGroup';
import { PairSlotsGroup } from './PairSlotsGroup';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface JustTrackingDateLogModalProps {
  habit: Habit;
  dateKey: string | null;
  isOpen: boolean;
  onClose: () => void;
}

/** Formats duration seconds into compact badge text (e.g. 25m, 1h15m, 45s). */
export function formatCompactTimerValue(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  if (safe === 0) return '0s';
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return m > 0 ? `${h}h${m}m` : `${h}h`;
  if (m > 0) return s > 0 && m < 10 ? `${m}m${s}s` : `${m}m`;
  return `${s}s`;
}

/** Formats duration seconds into readable label (e.g. 1h 25m or 45s). */
export function formatReadableTimerValue(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s > 0 && m < 5 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

/** Per-date entry & edit modal for Just Tracking habits (Numeric, Timer, Yes/No, Checklist, Pair). */
export const JustTrackingDateLogModal: React.FC<JustTrackingDateLogModalProps> = ({
  habit,
  dateKey,
  isOpen,
  onClose,
}) => {
  const { logs, logHabit, clearJustTrackingDateLog } = useAppStore();

  const existingLog = dateKey ? logs?.[`${habit.id}_${dateKey}`] : undefined;
  const numericCfg = habit.config?.numeric;
  const timerCfg = habit.config?.timer;
  const numericGoal = numericCfg?.goal ?? 1;
  const numericUnit = numericCfg?.unit?.trim() || '';
  const numericOp = numericCfg?.operator || 'AT_LEAST';
  const timerTarget = timerCfg?.targetSeconds ?? 1500;
  const timerOp = timerCfg?.operator || 'AT_LEAST';

  const [numericInput, setNumericInput] = useState<string>('');
  const [timerSecs, setTimerSecs] = useState<number>(0);
  const [hoursInput, setHoursInput] = useState<string>('0');
  const [minsInput, setMinsInput] = useState<string>('0');
  const [secsInput, setSecsInput] = useState<string>('00');
  const [checklistIds, setChecklistIds] = useState<string[]>([]);
  const [pairIds, setPairIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  const syncTimerInputs = (total: number) => {
    const safe = Math.max(0, Math.floor(total));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    setTimerSecs(safe);
    setHoursInput(String(h));
    setMinsInput(String(h > 0 ? m : Math.floor(safe / 60)));
    setSecsInput(String(s).padStart(2, '0'));
  };

  useEffect(() => {
    if (!isOpen || !dateKey) return;
    setErrorMsg('');

    if (habit.type === 'NUMERIC') {
      if (typeof existingLog?.valueNumeric === 'number') {
        setNumericInput(String(existingLog.valueNumeric));
      } else if (numericOp === 'LESS_THAN') {
        setNumericInput('0');
      } else {
        setNumericInput('');
      }
    } else if (habit.type === 'TIMER') {
      const initial = typeof existingLog?.valueTimerSeconds === 'number' ? existingLog.valueTimerSeconds : 0;
      syncTimerInputs(initial);
    } else if (habit.type === 'CHECKLIST') {
      setChecklistIds(existingLog?.valueChecklistCompletedItemIds || []);
    } else if (habit.type === 'PAIR') {
      setPairIds(existingLog?.valuePairCompletedSlotIds || []);
    }
  }, [isOpen, dateKey, habit.id, habit.type]);

  if (!isOpen || !dateKey) return null;

  const formattedDate = (() => {
    try {
      return format(parseISO(dateKey), 'EEE, dd MMM yyyy');
    } catch {
      return dateKey;
    }
  })();

  const parsedNum =
    numericInput.trim() === '' || !Number.isFinite(Number(numericInput))
      ? null
      : Math.max(0, Number(numericInput));

  const numericRuleLabel =
    numericOp === 'LESS_THAN'
      ? `Less than ${numericGoal}`
      : numericOp === 'EXACTLY'
      ? `Exactly ${numericGoal}`
      : numericOp === 'ANY_VALUE'
      ? 'Any amount > 0'
      : `At least ${numericGoal}`;

  const timerRuleLabel =
    timerOp === 'LESS_THAN'
      ? `Less than ${formatTimerClock(timerTarget)}`
      : timerOp === 'ANY_VALUE'
      ? 'Any duration > 0s'
      : `At least ${formatTimerClock(timerTarget)}`;

  const showHoursBox = timerTarget >= 3600 || timerSecs >= 3600;

  const updateTimerFromFields = (hStr: string, mStr: string, sStr: string) => {
    setErrorMsg('');
    setHoursInput(hStr);
    setMinsInput(mStr);
    setSecsInput(sStr);
    const h = Math.max(0, parseInt(hStr || '0', 10) || 0);
    const m = Math.max(0, parseInt(mStr || '0', 10) || 0);
    const s = Math.min(59, Math.max(0, parseInt(sStr || '0', 10) || 0));
    setTimerSecs(showHoursBox ? h * 3600 + m * 60 + s : m * 60 + s);
  };

  const applyTimerSlider = (secs: number) => {
    setErrorMsg('');
    syncTimerInputs(secs);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setErrorMsg('');

    if (habit.type === 'NUMERIC') {
      if (parsedNum === null) {
        setErrorMsg('Enter a valid number.');
        return;
      }
      if (numericOp !== 'LESS_THAN' && parsedNum <= 0) {
        setErrorMsg('Enter a value greater than 0 (or tap Clear Entry to remove).');
        return;
      }

      const evalRes = evaluateHabitSuccess(habit, { valueNumeric: parsedNum });
      setIsSaving(true);
      try {
        if (evalRes.isSuccess && existingLog?.status !== 'COMPLETED') {
          confetti({ particleCount: 40, spread: 55, origin: { y: 0.7 } });
        }
        await logHabit(habit.id, dateKey, {
          valueNumeric: parsedNum,
          allowUnlock: true,
        });
        onClose();
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (habit.type === 'TIMER') {
      if (timerOp !== 'LESS_THAN' && timerSecs <= 0) {
        setErrorMsg('Set a duration above 0s (or tap Clear Entry to remove).');
        return;
      }

      const evalRes = evaluateHabitSuccess(habit, { valueTimerSeconds: timerSecs });
      setIsSaving(true);
      try {
        if (evalRes.isSuccess && existingLog?.status !== 'COMPLETED') {
          confetti({ particleCount: 40, spread: 55, origin: { y: 0.7 } });
        }
        await logHabit(habit.id, dateKey, {
          valueTimerSeconds: timerSecs,
          allowUnlock: true,
        });
        onClose();
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (habit.type === 'CHECKLIST') {
      setIsSaving(true);
      try {
        const evalRes = evaluateHabitSuccess(habit, { valueChecklistCompletedItemIds: checklistIds });
        if (evalRes.isSuccess && existingLog?.status !== 'COMPLETED') {
          confetti({ particleCount: 40, spread: 55, origin: { y: 0.7 } });
        }
        await logHabit(habit.id, dateKey, {
          valueChecklistCompletedItemIds: checklistIds,
          allowUnlock: true,
        });
        onClose();
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (habit.type === 'PAIR') {
      setIsSaving(true);
      try {
        const validIds = getPairSlotIds(habit.config?.pair?.pairs || []);
        const filtered = pairIds.filter((id) => validIds.includes(id));
        const evalRes = evaluateHabitSuccess(habit, { valuePairCompletedSlotIds: filtered });
        if (evalRes.isSuccess && existingLog?.status !== 'COMPLETED') {
          confetti({ particleCount: 40, spread: 55, origin: { y: 0.7 } });
        }
        await logHabit(habit.id, dateKey, {
          valuePairCompletedSlotIds: filtered,
          allowUnlock: true,
        });
        onClose();
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // YES_NO
    setIsSaving(true);
    try {
      if (existingLog?.status !== 'COMPLETED') {
        confetti({ particleCount: 40, spread: 55, origin: { y: 0.7 } });
      }
      await logHabit(habit.id, dateKey, {
        valueYesNo: true,
        forceStatus: 'COMPLETED',
        allowUnlock: true,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    if (isSaving || !existingLog) return;
    setIsSaving(true);
    try {
      await clearJustTrackingDateLog(habit.id, dateKey);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const timerSliderMax = Math.max(
    timerOp === 'ANY_VALUE' ? 3600 : Math.ceil(timerTarget * 1.5),
    timerTarget + (timerTarget >= 600 ? 600 : 60),
    timerSecs,
    60
  );
  const timerSliderStep = timerSliderMax <= 120 ? 5 : timerSliderMax <= 1200 ? 15 : 60;

  const numericPreview =
    parsedNum !== null
      ? evaluateHabitSuccess(habit, { valueNumeric: parsedNum })
      : null;
  const timerPreview = evaluateHabitSuccess(habit, { valueTimerSeconds: timerSecs });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={habit.name}
      subtitle={`${formattedDate}${existingLog ? ' · Edit entry' : ' · Log entry'}`}
      maxWidth="sm"
    >
      <div className="space-y-4">
        {/* NUMERIC PROMPT */}
        {habit.type === 'NUMERIC' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <Hash size={14} className="text-primary" />
                {numericUnit ? `How many ${numericUnit}?` : `Enter ${habit.name} count`}
              </span>
              <span className="text-[11px] font-mono font-semibold text-charcoal bg-surface-bone px-2 py-0.5 rounded-full border border-hairline">
                {numericRuleLabel}{numericUnit ? ` ${numericUnit}` : ''}
              </span>
            </div>

            {typeof existingLog?.valueNumeric === 'number' && (
              <div className="text-[11px] text-charcoal bg-surface-bone/70 px-3 py-1.5 rounded-xl border border-hairline">
                Recorded: <strong className="font-mono text-ink">{existingLog.valueNumeric}</strong>{' '}
                {numericUnit}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  const next = Math.max(0, (parsedNum ?? 0) - 1);
                  setNumericInput(String(next));
                }}
                className="w-11 h-11 rounded-2xl bg-surface-bone hover:bg-stone/20 border border-hairline flex items-center justify-center text-ink active:scale-95 transition-all shrink-0 cursor-pointer"
                aria-label="Decrease value"
              >
                <Minus size={18} />
              </button>

              <div className="flex-1 relative">
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder={String(numericGoal)}
                  value={numericInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                    setNumericInput(cleaned);
                    setErrorMsg('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSave();
                    }
                  }}
                  className="w-full h-11 text-center font-mono text-xl font-extrabold text-ink bg-white border-2 border-hairline focus:border-primary focus:outline-none rounded-2xl px-3"
                />
                {numericUnit && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone pointer-events-none">
                    {numericUnit}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  const next = (parsedNum ?? 0) + 1;
                  setNumericInput(String(next));
                }}
                className="w-11 h-11 rounded-2xl bg-primary/10 hover:bg-primary/20 border border-primary/25 flex items-center justify-center text-primary active:scale-95 transition-all shrink-0 cursor-pointer"
                aria-label="Increase value"
              >
                <Plus size={18} />
              </button>
            </div>

            {/* Quick Add & Target Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {[1, 2, 5].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    const next = Number(((parsedNum ?? 0) + step).toFixed(2));
                    setNumericInput(String(next));
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-surface-bone hover:bg-stone/20 text-ink border border-hairline transition-colors cursor-pointer"
                >
                  +{step}
                </button>
              ))}
              {numericOp !== 'ANY_VALUE' && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    const preset =
                      numericOp === 'LESS_THAN' ? Math.max(0, numericGoal - 1) : numericGoal;
                    setNumericInput(String(preset));
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 transition-colors cursor-pointer ml-auto"
                >
                  {numericOp === 'LESS_THAN' ? `Safe (${Math.max(0, numericGoal - 1)})` : `Goal (${numericGoal})`}
                </button>
              )}
              {numericOp === 'LESS_THAN' && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setNumericInput('0');
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors cursor-pointer"
                >
                  Zero (0)
                </button>
              )}
            </div>

            {numericPreview && (parsedNum! > 0 || numericOp === 'LESS_THAN') && (
              <div
                className={clsx(
                  'px-3 py-1.5 rounded-xl text-xs font-semibold border',
                  numericPreview.isSuccess
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                )}
              >
                {numericPreview.isSuccess
                  ? `✓ Goal met — marks day Done (${parsedNum}${numericUnit ? ` ${numericUnit}` : ''})`
                  : numericOp === 'LESS_THAN'
                  ? `• Over limit (${parsedNum} / <${numericGoal}) — saved as partial`
                  : `• Partial progress (${parsedNum} / ${numericGoal}${numericUnit ? ` ${numericUnit}` : ''})`}
              </div>
            )}
          </div>
        )}

        {/* TIMER PROMPT */}
        {habit.type === 'TIMER' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <Clock size={14} className="text-primary" />
                How much time?
              </span>
              <span className="text-[11px] font-mono font-semibold text-charcoal bg-surface-bone px-2 py-0.5 rounded-full border border-hairline">
                {timerRuleLabel}
              </span>
            </div>

            {typeof existingLog?.valueTimerSeconds === 'number' && (
              <div className="text-[11px] text-charcoal bg-surface-bone/70 px-3 py-1.5 rounded-xl border border-hairline">
                Recorded:{' '}
                <strong className="font-mono text-ink">
                  {formatReadableTimerValue(existingLog.valueTimerSeconds)}
                </strong>
              </div>
            )}

            {/* H:M:S or M:S inputs */}
            <div className="flex items-center justify-center gap-2 p-3 bg-surface-bone/60 rounded-2xl border border-hairline">
              {showHoursBox && (
                <>
                  <div className="flex flex-col items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={hoursInput}
                      onChange={(e) =>
                        updateTimerFromFields(
                          e.target.value.replace(/[^0-9]/g, ''),
                          minsInput,
                          secsInput
                        )
                      }
                      className="w-14 h-11 text-center font-mono font-extrabold text-lg rounded-xl border border-hairline bg-white text-ink focus:outline-none focus:border-primary"
                    />
                    <span className="text-[10px] text-charcoal mt-1 font-semibold">Hr</span>
                  </div>
                  <span className="font-mono font-bold text-lg text-charcoal pb-4">:</span>
                </>
              )}
              <div className="flex flex-col items-center">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={minsInput}
                  onChange={(e) =>
                    updateTimerFromFields(
                      hoursInput,
                      e.target.value.replace(/[^0-9]/g, ''),
                      secsInput
                    )
                  }
                  className="w-16 h-11 text-center font-mono font-extrabold text-lg rounded-xl border border-hairline bg-white text-ink focus:outline-none focus:border-primary"
                />
                <span className="text-[10px] text-charcoal mt-1 font-semibold">Min</span>
              </div>
              <span className="font-mono font-bold text-lg text-charcoal pb-4">:</span>
              <div className="flex flex-col items-center">
                <input
                  type="text"
                  inputMode="numeric"
                  value={secsInput}
                  onChange={(e) =>
                    updateTimerFromFields(
                      hoursInput,
                      minsInput,
                      e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
                    )
                  }
                  className="w-16 h-11 text-center font-mono font-extrabold text-lg rounded-xl border border-hairline bg-white text-ink focus:outline-none focus:border-primary"
                />
                <span className="text-[10px] text-charcoal mt-1 font-semibold">Sec</span>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={timerSliderMax}
              step={timerSliderStep}
              value={Math.min(timerSliderMax, timerSecs)}
              onChange={(e) => applyTimerSlider(Number(e.target.value))}
              className="w-full h-2 accent-primary cursor-pointer"
            />

            <div className="flex items-center gap-1.5 flex-wrap">
              {[5, 10, 15, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => applyTimerSlider(timerSecs + mins * 60)}
                  className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-surface-bone hover:bg-stone/20 text-ink border border-hairline transition-colors cursor-pointer"
                >
                  +{mins}m
                </button>
              ))}
              {timerOp !== 'ANY_VALUE' && (
                <button
                  type="button"
                  onClick={() =>
                    applyTimerSlider(
                      timerOp === 'LESS_THAN' ? Math.max(0, Math.floor(timerTarget * 0.75)) : timerTarget
                    )
                  }
                  className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 transition-colors cursor-pointer ml-auto"
                >
                  Target ({formatTimerClock(timerTarget)})
                </button>
              )}
            </div>

            {(timerSecs > 0 || timerOp === 'LESS_THAN') && (
              <div
                className={clsx(
                  'px-3 py-1.5 rounded-xl text-xs font-semibold border',
                  timerPreview.isSuccess
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                )}
              >
                {timerPreview.isSuccess
                  ? `✓ Target met — marks day Done (${formatReadableTimerValue(timerSecs)})`
                  : timerOp === 'LESS_THAN'
                  ? `• Over limit (${formatTimerClock(timerSecs)} / <${formatTimerClock(timerTarget)})`
                  : `• Partial session (${formatTimerClock(timerSecs)} / ${formatTimerClock(timerTarget)})`}
              </div>
            )}
          </div>
        )}

        {/* CHECKLIST */}
        {habit.type === 'CHECKLIST' && (
          <ChecklistPartsGroup
            items={habit.config.checklist?.items || []}
            completedItemIds={checklistIds}
            showStarBadges={habit.config.checklist?.successCondition === 'STARRED_ONLY'}
            onToggleItem={(itemId) =>
              setChecklistIds((prev) =>
                prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
              )
            }
          />
        )}

        {/* PAIR */}
        {habit.type === 'PAIR' && (
          <PairSlotsGroup
            pairs={habit.config.pair?.pairs || []}
            completedSlotIds={pairIds}
            onToggleSlot={(slotId) =>
              setPairIds((prev) =>
                prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
              )
            }
          />
        )}

        {/* YES_NO (in Edit Dates mode) */}
        {habit.type === 'YES_NO' && (
          <div className="p-3.5 rounded-2xl bg-surface-bone/70 border border-hairline text-xs text-charcoal">
            {existingLog?.status === 'COMPLETED'
              ? 'This date is marked Done. Tap Clear Entry below to remove it.'
              : 'Mark this date as Done?'}
          </div>
        )}

        {errorMsg && <p className="text-xs font-semibold text-red-600">{errorMsg}</p>}

        {/* FOOTER ACTIONS */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
          {existingLog ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={isSaving}
              onClick={handleClear}
              className="gap-1.5"
            >
              <Trash2 size={13} />
              Clear Entry
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
          )}

          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isSaving}
            onClick={handleSave}
            className="gap-1.5 ml-auto"
          >
            <Check size={14} />
            {isSaving ? 'Saving...' : existingLog ? 'Update Entry' : 'Save Entry'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
