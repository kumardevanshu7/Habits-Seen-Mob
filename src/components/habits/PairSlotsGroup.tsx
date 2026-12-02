import React from 'react';
import { HabitPair } from '../../types/habit';
import { Check } from 'lucide-react';
import clsx from 'clsx';

interface PairSlotsGroupProps {
  pairs: HabitPair[];
  completedSlotIds: string[];
  onToggleSlot?: (slotId: string) => void;
  readOnly?: boolean;
  compact?: boolean;
}

/**
 * Renders a 50/50 split bar for a 2-part Pair habit (or divided chunks grid if >2 slots).
 * Completing all divided parts completes the parent habit.
 */
export const PairSlotsGroup: React.FC<PairSlotsGroupProps> = ({
  pairs,
  completedSlotIds,
  onToggleSlot,
  readOnly = false,
  compact = false,
}) => {
  const completedSet = new Set(completedSlotIds);

  const flatChunks = pairs.flatMap((pair) => [
    { id: `${pair.id}:left`, title: pair.leftTitle },
    { id: `${pair.id}:right`, title: pair.rightTitle },
  ]);

  if (flatChunks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-200 px-3 py-2 text-xs text-zinc-400 text-center">
        No pairs configured
      </div>
    );
  }

  if (flatChunks.length === 2) {
    return (
      <div className="grid grid-cols-2 rounded-2xl border-2 border-zinc-200 overflow-hidden divide-x-2 divide-zinc-200 bg-zinc-50">
        {flatChunks.map((chunk, idx) => {
          const done = completedSet.has(chunk.id);
          const displayTitle = chunk.title?.trim() || `Part ${idx + 1}`;
          return (
            <button
              key={chunk.id}
              type="button"
              disabled={readOnly}
              aria-pressed={done}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSlot?.(chunk.id);
              }}
              className={clsx(
                'flex items-center justify-between gap-2 text-left transition-all select-none min-w-0',
                compact ? 'px-2.5 py-2.5' : 'px-3.5 py-3',
                !readOnly && 'cursor-pointer active:scale-[0.98]',
                done
                  ? 'bg-emerald-500 text-white'
                  : clsx('bg-zinc-50 text-zinc-800', !readOnly && 'hover:bg-emerald-50/60')
              )}
              title={done ? `${displayTitle} (Done · 50%)` : `Tap to complete 50%: ${displayTitle}`}
            >
              <div className="min-w-0 flex-1">
                <span
                  className={clsx(
                    'block font-semibold leading-tight break-words',
                    compact ? 'text-xs' : 'text-xs sm:text-sm',
                    done && 'font-bold'
                  )}
                >
                  {displayTitle}
                </span>
                <span
                  className={clsx(
                    'block text-[9px] font-mono font-bold mt-0.5',
                    done ? 'text-emerald-100' : 'text-zinc-400'
                  )}
                >
                  50%
                </span>
              </div>

              <span
                className={clsx(
                  'rounded-full flex items-center justify-center shrink-0 transition-all border',
                  compact ? 'w-5 h-5' : 'w-6 h-6',
                  done
                    ? 'bg-white text-emerald-600 border-white shadow-2xs'
                    : 'bg-white text-transparent border-zinc-300'
                )}
              >
                <Check size={compact ? 11 : 13} strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={clsx(
        'grid gap-2',
        flatChunks.length >= 6 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'
      )}
    >
      {flatChunks.map((chunk, idx) => {
        const done = completedSet.has(chunk.id);
        const displayTitle = chunk.title?.trim() || `Part ${idx + 1}`;
        return (
          <button
            key={chunk.id}
            type="button"
            disabled={readOnly}
            aria-pressed={done}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSlot?.(chunk.id);
            }}
            className={clsx(
              'rounded-2xl border-2 flex items-center justify-between gap-1.5 text-left transition-all select-none min-w-0',
              compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
              !readOnly && 'cursor-pointer active:scale-[0.98]',
              done
                ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                : clsx(
                    'bg-zinc-50 border-zinc-200 text-zinc-800',
                    !readOnly && 'hover:bg-emerald-50/60 hover:border-emerald-300'
                  )
            )}
          >
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span
                className={clsx(
                  'text-[10px] font-mono font-bold w-4 h-4 rounded-full flex items-center justify-center shrink-0',
                  done ? 'bg-white/25 text-white' : 'bg-zinc-200/80 text-zinc-600'
                )}
              >
                {idx + 1}
              </span>
              <span
                className={clsx(
                  'font-semibold leading-tight break-words min-w-0 flex-1',
                  compact ? 'text-xs' : 'text-xs sm:text-sm',
                  done && 'font-bold'
                )}
              >
                {displayTitle}
              </span>
            </div>

            <span
              className={clsx(
                'rounded-full flex items-center justify-center shrink-0 transition-all border',
                compact ? 'w-5 h-5' : 'w-5 h-5 sm:w-6 sm:h-6',
                done
                  ? 'bg-white text-emerald-600 border-white shadow-2xs'
                  : 'bg-white text-transparent border-zinc-300'
              )}
            >
              <Check size={compact ? 11 : 12} strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
};
