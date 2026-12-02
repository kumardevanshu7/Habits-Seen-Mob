import React, { useState } from 'react';
import { Button } from '../ui/Button';
import { AuthModal } from './AuthModal';
import { InstallPromptBanner } from '../pwa/InstallPromptBanner';
import { BrandLegalModal, BrandLegalTab } from '../brand/BrandLegalModal';
import { GAME_RULES } from '../../constants/gamification';
import {
  ShieldAlert,
  Award,
  ArrowRight,
  Sparkles,
  Target,
  Flame,
} from 'lucide-react';

export const LandingPage: React.FC = () => {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<BrandLegalTab>('privacy');

  const handleOpenAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen min-h-dvh bg-canvas text-ink flex flex-col selection:bg-primary selection:text-white">
      {/* PWA 1-TAP INSTALLATION PROMPT */}
      <InstallPromptBanner />

      {/* 1. TOP NAVBAR */}
      <header className="sticky top-0 z-40 bg-canvas/90 backdrop-blur-md border-b border-hairline safe-top pt-4 sm:pt-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img
              src="/android-chrome-192x192.png"
              alt="HabitSeen Logo"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain shadow-xs shrink-0"
            />
            <span className="font-display font-bold text-lg sm:text-xl text-ink tracking-tight truncate">
              HabitSeen
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenAuth('login')}
              className="text-xs sm:text-sm font-semibold px-2.5 sm:px-3.5"
            >
              Sign In
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleOpenAuth('signup')}
              className="text-xs sm:text-sm px-3 sm:px-4 whitespace-nowrap"
            >
              Get Started Free
            </Button>
          </div>
        </div>
      </header>

      {/* 2. HERO SECTION */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-16 text-center">
        <div className="inline-flex items-center gap-2 bg-surface-card border border-hairline px-4 py-1.5 rounded-full text-xs font-semibold text-charcoal shadow-2xs mb-6 animate-in fade-in">
          <Sparkles size={14} className="text-primary" />
          <span>Next-Generation Behavioral Intelligence & Sobriety Chronometer</span>
        </div>

        <h1 className="font-display font-extrabold text-4xl sm:text-6xl md:text-7xl text-ink tracking-tight leading-[1.05] max-w-4xl mx-auto">
          Master your routines. Break destructive loops.
        </h1>

        <p className="text-charcoal text-base sm:text-xl max-w-2xl mx-auto mt-6 leading-relaxed">
          The all-in-one habit system featuring <strong className="text-ink">5 behavioral modes</strong>, real-time <strong className="text-ink">abstinence stopwatches</strong>, and the gamified <strong className="text-ink">&ldquo;Will Habit&rdquo;</strong> leveling engine.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 mt-8">
          <Button
            variant="primary"
            size="lg"
            onClick={() => handleOpenAuth('signup')}
            className="w-full sm:w-auto text-base gap-2 px-8 shadow-md"
          >
            Start Your Journey <ArrowRight size={18} />
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={() => handleOpenAuth('login')}
            className="w-full sm:w-auto text-base"
          >
            Sign In to Existing Account
          </Button>
        </div>

        <p className="text-xs text-stone mt-3">
          100% Free &bull; Cloud Firestore Real-time Sync &bull; Zero Mock Data
        </p>
      </section>

      {/* 3. CORE ARCHITECTURAL PILLARS (CARDS) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="text-center max-w-xl mx-auto mb-12">
          <h2 className="font-display font-bold text-2xl sm:text-4xl text-ink tracking-tight">
            Designed for serious self-mastery
          </h2>
          <p className="text-charcoal text-sm mt-2">
            Every feature is calibrated to eliminate resistance and build unwavering consistency.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Card 1: 4 Habit Types + Just Tracking */}
          <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs hover:shadow-md transition-all">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center mb-5">
              <Target size={26} />
            </div>
            <h3 className="font-display font-bold text-lg text-ink">
              5 Behavioral Modes
            </h3>
            <p className="text-charcoal text-xs sm:text-sm mt-2 leading-relaxed">
              Track simple <strong>Yes/No</strong> habits, <strong>Numeric</strong> targets, <strong>Timers</strong>, <strong>50/50 Pairs</strong>, and <strong>Multi-Part Checklists</strong>. Prefer flexibility? Use <strong>Just Tracking</strong> to log &amp; edit any date freely with zero heart penalties.
            </p>
          </div>

          {/* Card 2: Hardcore Challenges */}
          <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs hover:shadow-md transition-all">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center mb-5">
              <Flame size={26} />
            </div>
            <h3 className="font-display font-bold text-lg text-ink">
              Hardcore Challenges
            </h3>
            <p className="text-charcoal text-xs sm:text-sm mt-2 leading-relaxed">
              Lock in high-stakes 7, 9, 11, or Custom Days sprints. Miss a day, and face the strict <strong>-90% health penalty</strong>. Survive all required completions to earn permanent trophies and massive XP bonuses.
            </p>
          </div>

          {/* Card 3: Will Habit Gamification */}
          <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs hover:shadow-md transition-all">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-5">
              <Award size={26} />
            </div>
            <h3 className="font-display font-bold text-lg text-ink">
              "Will Habit" Gamification
            </h3>
            <p className="text-charcoal text-xs sm:text-sm mt-2 leading-relaxed">
              Earn XP points based on difficulty, priority, and streak multipliers. Level up from <em>{GAME_RULES.DEFAULT_LEVEL_TITLE}</em> to <em>Legendary Monk</em> with Duolingo-style hearts vitality protection.
            </p>
          </div>

          {/* Card 4: Timer Habit Break */}
          <div className="bg-surface-card border border-hairline rounded-3xl p-6 shadow-xs hover:shadow-md transition-all">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 flex items-center justify-center mb-5">
              <ShieldAlert size={26} />
            </div>
            <h3 className="font-display font-bold text-lg text-ink">
              Sobriety Break Timers
            </h3>
            <p className="text-charcoal text-xs sm:text-sm mt-2 leading-relaxed">
              Quitting smoking, doomscrolling, alcohol, or junk food? Real-time timestamp chronometers calculate continuous clean time 24/7—even when the app or phone is powered off.
            </p>
          </div>
        </div>
      </section>

      {/* 4. STREAK CHALLENGE SHOWCASE (10 MILESTONES) */}
      <section className="bg-surface-bone border-y border-hairline py-14 my-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-primary">
                GAMIFIED RETENTION
              </span>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-ink tracking-tight mt-1">
                The 10 Streak Challenge Milestones
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-charcoal max-w-md">
              From Day 1 (The Spark) to Day 500 (Legendary Monk), your consistency is recognized with permanent trophies.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { days: '1D', title: 'The Spark' },
              { days: '7D', title: 'One-Week Strong' },
              { days: '10D', title: 'Double Digits' },
              { days: '15D', title: 'Fortitude' },
              { days: '30D', title: 'Monthly Master' },
              { days: '60D', title: 'Transformer' },
              { days: '100D', title: 'Centurion of Will' },
              { days: '200D', title: 'Unwavering' },
              { days: '365D', title: 'Year of Triumph' },
              { days: '500D', title: 'Legendary Monk' },
            ].map((m) => (
              <div
                key={m.days}
                className="bg-surface-card border border-hairline p-3 rounded-2xl text-center shadow-2xs"
              >
                <div className="font-mono text-base font-bold text-primary mb-0.5">
                  {m.days}
                </div>
                <div className="text-xs font-medium text-ink truncate">{m.title}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. FOOTER */}
      <footer className="mt-auto bg-zinc-950 text-white pt-10 pb-16 safe-bottom border-t border-zinc-800/80 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col items-center justify-center text-center space-y-6">
          <div className="flex items-center gap-2.5">
            <img
              src="/android-chrome-192x192.png"
              alt="HabitSeen Logo"
              className="w-8 h-8 rounded-xl object-contain shadow-xs"
            />
            <span className="font-display font-black text-xl tracking-tight text-white">HabitSeen</span>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-full">
              Discipline OS
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-xs text-zinc-400">
            <button
              type="button"
              onClick={() => {
                setLegalTab('privacy');
                setLegalModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-850 hover:text-white border border-zinc-800/80 transition-all cursor-pointer font-medium"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalTab('terms');
                setLegalModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-850 hover:text-white border border-zinc-800/80 transition-all cursor-pointer font-medium"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalTab('explore');
                setLegalModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-850 hover:text-white border border-zinc-800/80 transition-all cursor-pointer font-medium"
            >
              Arigato Labs
            </button>
          </div>

          <p className="text-xs text-zinc-500 font-mono">
            &copy; 2026 HabitSeen by Arigato Labs. Designed with precision & purpose.
          </p>
        </div>
      </footer>

      {/* AUTH MODAL */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        defaultMode={authMode}
      />

      {/* BRAND & LEGAL MODAL */}
      <BrandLegalModal
        isOpen={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
        initialTab={legalTab}
      />
    </div>
  );
};
