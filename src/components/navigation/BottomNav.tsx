import React from 'react';
import { Home, Calendar, BarChart2, Plus, Sparkles } from 'lucide-react';
import clsx from 'clsx';

interface BottomNavProps {
  activeTab: 'habits' | 'challenges' | 'tracking' | 'analytics';
  onSelectTab: (tab: 'habits' | 'challenges' | 'tracking' | 'analytics') => void;
  onOpenCreateHabit: () => void;
  isJustTrackingMode?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenCreateHabit,
  isJustTrackingMode = false,
}) => {
  return (
    <nav
      aria-label="Mobile Navigation"
      style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-1/2 -translate-x-1/2 z-50 bg-[#111115] text-white rounded-2xl px-3 py-2 flex items-center gap-1.5 shadow-2xl border border-white/10"
    >
        {/* 1. Habits (Home) */}
        <button
          type="button"
          aria-label="Habits View"
          aria-current={activeTab === 'habits' ? 'page' : undefined}
          onClick={() => onSelectTab('habits')}
          className={clsx(
            'p-2.5 rounded-xl transition-all duration-200 flex items-center justify-center cursor-pointer',
            activeTab === 'habits'
              ? 'bg-white text-black shadow-md scale-105'
              : 'text-zinc-400 hover:text-white hover:bg-white/10'
          )}
          title="Habits Home"
        >
          <Home size={19} strokeWidth={activeTab === 'habits' ? 2.5 : 2} />
        </button>

        {/* 2. Just Tracking (Dedicated Page) */}
        <button
          type="button"
          aria-label="Just Tracking View"
          aria-current={activeTab === 'tracking' ? 'page' : undefined}
          onClick={() => onSelectTab('tracking')}
          className={clsx(
            'p-2.5 rounded-xl transition-all duration-200 flex items-center justify-center cursor-pointer',
            activeTab === 'tracking'
              ? 'bg-white text-black shadow-md scale-105'
              : 'text-zinc-400 hover:text-white hover:bg-white/10'
          )}
          title="Just Tracking"
        >
          <Sparkles size={19} strokeWidth={activeTab === 'tracking' ? 2.5 : 2} />
        </button>

        {/* 3. Challenges / Calendar */}
        <button
          type="button"
          aria-label="Challenges View"
          aria-current={activeTab === 'challenges' ? 'page' : undefined}
          onClick={() => onSelectTab('challenges')}
          className={clsx(
            'p-2.5 rounded-xl transition-all duration-200 flex items-center justify-center cursor-pointer',
            activeTab === 'challenges'
              ? 'bg-white text-black shadow-md scale-105'
              : 'text-zinc-400 hover:text-white hover:bg-white/10'
          )}
          title="Challenges"
        >
          <Calendar size={19} strokeWidth={activeTab === 'challenges' ? 2.5 : 2} />
        </button>

        {/* 4. Analytics / Charts */}
        <button
          type="button"
          aria-label="Analytics View"
          aria-current={activeTab === 'analytics' ? 'page' : undefined}
          onClick={() => onSelectTab('analytics')}
          className={clsx(
            'p-2.5 rounded-xl transition-all duration-200 flex items-center justify-center cursor-pointer',
            activeTab === 'analytics'
              ? 'bg-white text-black shadow-md scale-105'
              : 'text-zinc-400 hover:text-white hover:bg-white/10'
          )}
          title="Analytics"
        >
          <BarChart2 size={19} strokeWidth={activeTab === 'analytics' ? 2.5 : 2} />
        </button>

        {/* DIVIDER */}
        <div className="w-px h-5 bg-white/20 mx-0.5" />

        {/* 6. CENTER ADD ACTION BUTTON (Context-aware: Just Tracking vs Habit) */}
        <button
          type="button"
          aria-label={isJustTrackingMode ? 'Add Just Tracking' : 'Add Habit'}
          onClick={onOpenCreateHabit}
          className={clsx(
            'p-2 rounded-xl border transition-all duration-200 flex items-center justify-center cursor-pointer active:scale-95',
            isJustTrackingMode
              ? 'border-purple-400/70 bg-purple-600/40 text-purple-100 hover:bg-purple-500 hover:text-white'
              : 'border-white/20 bg-white/10 hover:bg-white hover:text-black'
          )}
          title={isJustTrackingMode ? 'Add Just Tracking' : 'Add Habit'}
        >
          <Plus size={20} strokeWidth={2.5} />
        </button>
    </nav>
  );
};
