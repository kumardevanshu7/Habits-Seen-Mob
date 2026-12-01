import React, { useState, useEffect, useRef } from 'react';
import { Minus, Plus, Check } from 'lucide-react';
import clsx from 'clsx';
import { NumericOperator } from '../../types/habit';

interface NumericCounterControlProps {
  value: number;
  hasLogged: boolean;
  goal: number;
  unit: string;
  operator: NumericOperator;
  isCompleted: boolean;
  isLocked: boolean;
  compact?: boolean;
  onCommitValue: (nextValue: number) => void;
  onLockedAttempt: () => void;
}

function getOperatorPrefix(op: NumericOperator): string {
  switch (op) {
    case 'LESS_THAN':
      return '< ';
    case 'EXACTLY':
      return '= ';
    case 'ANY_VALUE':
      return '> 0 · ';
    case 'AT_LEAST':
    default:
      return '';
  }
}

function getQuickSteps(goal: number): number[] {
  if (goal >= 1000) return [100, 250];
  if (goal >= 200) return [25, 50];
  if (goal >= 50) return [5, 10];
  if (goal >= 20) return [5];
  return [];
}

/** Tactile counter & direct-input control for NUMERIC habits across List and Grid views. */
export const NumericCounterControl: React.FC<NumericCounterControlProps> = ({
  value,
  hasLogged,
  goal,
  unit,
  operator,
  isCompleted,
  isLocked,
  compact = false,
  onCommitValue,
  onLockedAttempt,
}) => {
  const isLessThanMode = operator === 'LESS_THAN';
  const [draftVal, setDraftVal] = useState<number>(value);
  const [isEditing, setIsEditing] = useState(false);
  const [inputText, setInputText] = useState(String(value));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftVal(value);
    if (!isEditing) {
      setInputText(String(value));
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const activeDisplayValue = isLessThanMode && !isCompleted && !hasLogged ? draftVal : isLessThanMode ? draftVal : value;
  const quickSteps = !isCompleted && !isLocked && !compact ? getQuickSteps(goal) : [];

  const handleAdjust = (delta: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    const base = isLessThanMode ? draftVal : value;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setDraftVal(next);
    if (!isLessThanMode) {
      onCommitValue(next);
    }
  };

  const handleOpenInlineEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLocked) {
      onLockedAttempt();
      return;
    }
    setInputText(String(activeDisplayValue));
    setIsEditing(true);
  };

  const handleSubmitInlineEdit = (e?: React.FormEvent | React.MouseEvent | React.FocusEvent) => {
    e?.stopPropagation();
    const parsed = Number(inputText);
    const next = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : activeDisplayValue;
    setIsEditing(false);
    setDraftVal(next);
    if (!isLessThanMode || next !== value) {
      onCommitValue(next);
    }
  };

  const containerClasses = clsx(
    'rounded-2xl border transition-all',
    compact ? 'p-1.5' : 'p-2.5 sm:p-3',
    isCompleted
      ? 'bg-emerald-50/90 border-emerald-200/90'
      : (hasLogged && value > 0) || activeDisplayValue > 0
      ? 'bg-sky-50/75 border-sky-200/90'
      : 'bg-zinc-50/90 border-zinc-200/80'
  );

  if (compact) {
    return (
      <div className={containerClasses} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={(e) => handleAdjust(-1, e)}
            disabled={activeDisplayValue <= 0 && !isLocked}
            className={clsx(
              'w-7 h-7 rounded-xl border flex items-center justify-center transition-all shrink-0',
              isLocked
                ? 'bg-white/60 border-zinc-200/60 text-zinc-400 cursor-default'
                : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100 active:scale-90 disabled:opacity-35'
            )}
            aria-label="Decrease value"
          >
            <Minus size={12} strokeWidth={2.5} />
          </button>

          {isEditing ? (
            <div className="flex items-center gap-1 min-w-0 flex-1 justify-center">
              <input
                ref={inputRef}
                type="number"
                inputMode="decimal"
                min={0}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmitInlineEdit();
                  if (e.key === 'Escape') setIsEditing(false);
                }}
                onBlur={handleSubmitInlineEdit}
                className="w-12 text-center font-mono text-xs font-extrabold text-ink bg-white border border-sky-400 rounded-lg py-0.5 px-1 focus:outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={handleOpenInlineEdit}
              className="flex-1 min-w-0 text-center px-1 py-0.5 rounded-lg hover:bg-white/80 transition-colors"
              title={isLocked ? 'Locked' : 'Tap to enter exact number'}
            >
              <div className="font-mono text-xs font-extrabold tabular-nums text-ink truncate">
                {activeDisplayValue}
                <span className="text-[10px] font-semibold text-zinc-500">
                  {operator === 'ANY_VALUE' ? '' : `/${goal}`}
                </span>
              </div>
              {unit && (
                <div className="text-[9px] font-semibold text-zinc-500 truncate leading-tight">
                  {unit}
                </div>
              )}
            </button>
          )}

          {isLessThanMode && !isCompleted ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => handleAdjust(1, e)}
                className="w-7 h-7 rounded-xl bg-white border border-zinc-200 text-zinc-800 hover:bg-zinc-100 active:scale-90 flex items-center justify-center transition-all"
                aria-label="Increase value"
              >
                <Plus size={12} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isLocked) {
                    onLockedAttempt();
                    return;
                  }
                  onCommitValue(draftVal);
                }}
                className="px-2 h-7 rounded-xl bg-zinc-900 text-white text-[10px] font-bold hover:bg-zinc-800 active:scale-95"
              >
                Log
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => handleAdjust(1, e)}
              className={clsx(
                'w-7 h-7 rounded-xl flex items-center justify-center transition-all shrink-0 shadow-2xs',
                isCompleted
                  ? 'bg-emerald-500 text-white cursor-default'
                  : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-90'
              )}
              aria-label="Increase value"
            >
              {isCompleted ? <Check size={13} strokeWidth={3} /> : <Plus size={12} strokeWidth={2.75} />}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={clsx(containerClasses, 'space-y-2')} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2.5">
        {/* Minus Stepper */}
        <button
          type="button"
          onClick={(e) => handleAdjust(-1, e)}
          disabled={activeDisplayValue <= 0 && !isLocked}
          className={clsx(
            'w-10 h-10 rounded-xl border flex items-center justify-center transition-all shrink-0',
            isLocked
              ? 'bg-white/70 border-zinc-200/70 text-zinc-400 cursor-default'
              : 'bg-white border-zinc-200 text-zinc-800 hover:bg-zinc-100 active:scale-95 shadow-2xs disabled:opacity-35'
          )}
          aria-label="Decrease numeric value"
        >
          <Minus size={16} strokeWidth={2.5} />
        </button>

        {/* Interactive Center Counter / Direct Edit */}
        {isEditing ? (
          <div className="flex items-center gap-1.5 flex-1 justify-center">
            <input
              ref={inputRef}
              type="number"
              inputMode="decimal"
              min={0}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmitInlineEdit();
                if (e.key === 'Escape') setIsEditing(false);
              }}
              className="w-24 text-center font-mono text-base font-extrabold text-ink bg-white border-2 border-sky-400 rounded-xl py-1.5 px-2 focus:outline-none shadow-2xs"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleSubmitInlineEdit}
              className="h-9 px-3 rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center gap-1 hover:bg-sky-700 active:scale-95 shadow-2xs"
            >
              <Check size={14} strokeWidth={2.75} />
              <span>Set</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleOpenInlineEdit}
            className={clsx(
              'flex-1 min-w-0 py-1 px-2.5 rounded-xl transition-colors text-center',
              !isLocked && 'hover:bg-white/80 cursor-text'
            )}
            title={isLocked ? undefined : 'Tap to enter exact count'}
          >
            <div className="flex items-baseline justify-center gap-1.5 flex-wrap">
              <span
                className={clsx(
                  'font-mono text-xl font-black tabular-nums tracking-tight',
                  isCompleted ? 'text-emerald-700' : 'text-ink'
                )}
              >
                {activeDisplayValue}
              </span>
              <span className="text-xs font-bold text-zinc-500 font-mono">
                {operator === 'ANY_VALUE'
                  ? unit || 'logged'
                  : `/ ${getOperatorPrefix(operator)}${goal} ${unit}`.trim()}
              </span>
            </div>
            {!isLocked && (
              <span className="block text-[10px] font-medium text-zinc-400 leading-tight mt-0.5">
                Tap number to type · or use − / +
              </span>
            )}
          </button>
        )}

        {/* Plus Stepper + Optional Log (for LESS_THAN) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isLessThanMode && !isCompleted ? (
            <>
              <button
                type="button"
                onClick={(e) => handleAdjust(1, e)}
                className="w-10 h-10 rounded-xl bg-white border border-zinc-200 text-zinc-800 hover:bg-zinc-100 active:scale-95 flex items-center justify-center shadow-2xs transition-all"
                aria-label="Increase numeric value"
              >
                <Plus size={16} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isLocked) {
                    onLockedAttempt();
                    return;
                  }
                  onCommitValue(draftVal);
                }}
                className="h-10 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-bold hover:bg-zinc-800 active:scale-95 shadow-xs transition-all"
              >
                Log
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={(e) => handleAdjust(1, e)}
              className={clsx(
                'w-10 h-10 rounded-xl flex items-center justify-center transition-all shadow-xs',
                isCompleted
                  ? 'bg-emerald-500 text-white cursor-default'
                  : 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95'
              )}
              aria-label="Increase numeric value"
            >
              {isCompleted ? <Check size={17} strokeWidth={3} /> : <Plus size={17} strokeWidth={2.75} />}
            </button>
          )}
        </div>
      </div>

      {/* Quick Increment Chips for large goals (>= 20) */}
      {quickSteps.length > 0 && (
        <div className="flex items-center justify-center gap-1.5 pt-0.5 flex-wrap">
          {quickSteps.map((step) => (
            <button
              key={step}
              type="button"
              onClick={(e) => handleAdjust(step, e)}
              className="px-2.5 py-1 rounded-full bg-white border border-zinc-200/90 text-[11px] font-mono font-bold text-zinc-700 hover:bg-sky-100/70 hover:text-sky-900 hover:border-sky-300 active:scale-95 transition-all"
            >
              +{step} {unit}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
