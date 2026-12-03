import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore, deduplicateCategories } from '../../stores/useAppStore';
import { HabitBreak, RelapseRecord } from '../../types/habit';
import { CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { CustomSelect } from '../ui/CustomSelect';
import { Modal } from '../ui/Modal';
import { IconPicker } from '../ui/IconPicker';
import {
  ShieldAlert,
  Plus,
  RotateCcw,
  Trophy,
  History,
  Trash2,
  Clock,
  AlertTriangle,
  FileText,
  Calendar,
  CheckCircle2,
  Zap,
  Check,
  Image,
  Sparkles,
  Search,
} from 'lucide-react';
import { format } from 'date-fns';
import clsx from 'clsx';
import confetti from 'canvas-confetti';
import { SecurityModal } from '../security/SecurityModal';
import {
  getTemplatePicList,
  getTemplatePicUrl,
  getTemplateCategoryMeta,
  TEMPLATE_PIC_CATEGORIES,
  TemplatePic,
  TemplatePicCategoryId,
} from '../../utils/templatePics';

export const HabitBreakHub: React.FC = () => {
  const { user, habitBreaks, categories, addHabitBreak, relapseHabitBreak, deleteHabitBreak } =
    useAppStore();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [relapseModalBreakId, setRelapseModalBreakId] = useState<string | null>(null);
  const [relapseReason, setRelapseReason] = useState('');
  const [relapseError, setRelapseError] = useState('');
  const [viewingHistoryBreakId, setViewingHistoryBreakId] = useState<string | null>(null);
  const [breakToDelete, setBreakToDelete] = useState<HabitBreak | null>(null);
  const [isRelapsing, setIsRelapsing] = useState(false);

  const relapseModalBreak = habitBreaks.find((b) => b.id === relapseModalBreakId) || null;
  const viewingHistoryBreak = habitBreaks.find((b) => b.id === viewingHistoryBreakId) || null;

  // Form State (memoized + age-gated for 18+ self-control templates)
  const includeAdultTemplates = user?.age === undefined || user.age >= 18;
  const templateList = useMemo(
    () => getTemplatePicList({ includeAdult: includeAdultTemplates }),
    [includeAdultTemplates]
  );
  const [templateSearch, setTemplateSearch] = useState('');
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<'all' | TemplatePicCategoryId>('all');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-others');
  const [visualMode, setVisualMode] = useState<'template' | 'icon'>('template');
  const [selectedTemplate, setSelectedTemplate] = useState<string>(templateList[0]?.id || '');
  const [icon, setIcon] = useState('shield-check');
  const [color, setColor] = useState('#FF5C5C');
  const [startMode, setStartMode] = useState<'now' | 'custom'>('now');
  const [customStartDate, setCustomStartDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [customStartTime, setCustomStartTime] = useState(() => format(new Date(), 'HH:mm'));
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = React.useRef(false);

  // Auto-fill habit name with clean short name when template image is selected
  const handleSelectTemplate = (tpl: TemplatePic) => {
    setSelectedTemplate(tpl.id);
    if (
      !name.trim() ||
      templateList.some(
        (t) =>
          t.name.toLowerCase() === name.trim().toLowerCase() ||
          t.fullName.toLowerCase() === name.trim().toLowerCase()
      )
    ) {
      setName(tpl.name);
    }
    if (error) setError('');
  };

  // Sync default date/time when modal opens
  useEffect(() => {
    if (isAddModalOpen) {
      const now = new Date();
      setCustomStartDate(format(now, 'yyyy-MM-dd'));
      setCustomStartTime(format(now, 'HH:mm'));
      setStartMode('now');
      setVisualMode('template');
      setTemplateSearch('');
      setSelectedTemplateCategory('all');
      setCategoryId(categories[0]?.id || 'cat-others');
      setError('');
      if (templateList.length > 0 && !selectedTemplate) {
        setSelectedTemplate(templateList[0].id);
      }
    }
  }, [isAddModalOpen, categories]);

  // Global ticker for live elapsed timers (updates every 1s)
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    if (!name.trim()) {
      setError('Please provide a habit name to quit');
      return;
    }
    setError('');
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      let computedStartedAt = new Date().toISOString();
      if (startMode === 'custom' && customStartDate) {
        const timePart = customStartTime || '00:00';
        const parsed = new Date(`${customStartDate}T${timePart}:00`);
        const now = new Date();
        if (isNaN(parsed.getTime())) {
          setError('Invalid start date and time.');
          submittingRef.current = false;
          setIsSubmitting(false);
          return;
        }
        if (parsed.getTime() > now.getTime() + 60 * 1000) {
          setError('Start date cannot be in the future.');
          submittingRef.current = false;
          setIsSubmitting(false);
          return;
        }
        const fiveYearsAgo = new Date();
        fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
        if (parsed.getTime() < fiveYearsAgo.getTime()) {
          setError('Start date cannot be more than 5 years in the past.');
          submittingRef.current = false;
          setIsSubmitting(false);
          return;
        }
        computedStartedAt = parsed.toISOString();
      }

      await addHabitBreak({
        name: name.trim(),
        description: description.trim(),
        categoryId,
        icon,
        color,
        templateImage: visualMode === 'template' && selectedTemplate ? selectedTemplate : undefined,
        startedAt: computedStartedAt,
      });

      confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });

      setName('');
      setDescription('');
      setSelectedTemplate(templateList[0]?.id || '');
      setVisualMode('template');
      setStartMode('now');
      setIsAddModalOpen(false);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to start break timer');
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  };

  const handleConfirmRelapse = async () => {
    if (!relapseModalBreakId || isRelapsing) return;
    setIsRelapsing(true);
    setRelapseError('');
    try {
      await relapseHabitBreak(relapseModalBreakId, relapseReason.trim());
      setRelapseReason('');
      setRelapseModalBreakId(null);
    } catch (err: any) {
      console.error('Failed to log relapse:', err);
      setRelapseError(err?.message || 'Failed to record relapse. Please try again.');
    } finally {
      setIsRelapsing(false);
    }
  };

  // Format Elapsed Time (Days, Hours, Mins, Secs)
  const formatElapsedTime = (startedAt: string) => {
    const startMs = new Date(startedAt).getTime();
    if (isNaN(startMs)) {
      return { days: 0, hours: 0, mins: 0, secs: 0, totalSeconds: 0, isScheduledFuture: false };
    }
    const diffMs = Date.now() - startMs;
    const isScheduledFuture = diffMs < 0;
    const elapsedSeconds = Math.max(0, Math.floor(Math.abs(diffMs) / 1000));

    const days = Math.floor(elapsedSeconds / 86400);
    const hours = Math.floor((elapsedSeconds % 86400) / 3600);
    const mins = Math.floor((elapsedSeconds % 3600) / 60);
    const secs = elapsedSeconds % 60;

    return { days, hours, mins, secs, totalSeconds: elapsedSeconds, isScheduledFuture };
  };

  const formatDurationReadable = (totalSecs: number) => {
    const d = Math.floor(totalSecs / 86400);
    const h = Math.floor((totalSecs % 86400) / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const parts = [];
    if (d > 0) parts.push(`${d}d`);
    if (h > 0 || d > 0) parts.push(`${h}h`);
    parts.push(`${m}m`);
    return parts.join(' ');
  };

  return (
    <div className="space-y-6">
      {/* HEADER BANNER */}
      <div className="p-6 bg-surface-dark text-white rounded-3xl border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 bg-white/10 px-3 py-1 rounded-full text-xs font-semibold text-rose-300 mb-2">
            <ShieldAlert size={14} /> Persistent Sobriety / Abstinence Engine
          </div>
          <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Timer Habit Break
          </h2>
          <p className="text-white/70 text-xs sm:text-sm mt-1 max-w-lg">
            A real-time persistent chronometer for habits you want to quit forever. Tracks continuous abstinence 24/7 even when the app is closed.
          </p>
        </div>

        <Button
          onClick={() => setIsAddModalOpen(true)}
          variant="primary"
          size="lg"
          className="self-start sm:self-auto gap-2"
        >
          <Plus size={18} /> Start New Break Timer
        </Button>
      </div>

      {/* Medical Safety Disclaimer */}
      <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
        <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
        <p>
          <strong className="font-semibold text-amber-950">Medical Notice:</strong> If you are quitting alcohol, benzodiazepines, or substances with dangerous acute withdrawal symptoms, consult a qualified healthcare professional before stopping abruptly. Behavioral tracking is not a substitute for supervised medical care.
        </p>
      </div>

      {/* ACTIVE BREAK TIMERS LIST */}
      {habitBreaks.length === 0 ? (
        <div className="text-center py-12 px-4 bg-surface-card border border-hairline rounded-3xl">
          <div className="w-16 h-16 rounded-full bg-surface-bone flex items-center justify-center text-charcoal mx-auto mb-3">
            <Clock size={32} />
          </div>
          <h3 className="font-display font-bold text-xl text-ink">No Active Habit Breaks</h3>
          <p className="text-charcoal text-xs sm:text-sm mt-1 max-w-sm mx-auto">
            Choose any destructive habit you want to break (Smoking, Sugar, Doomscrolling, Alcohol) and launch your clean streak timer now!
          </p>
          <Button
            onClick={() => setIsAddModalOpen(true)}
            variant="outline"
            size="md"
            className="mt-4 gap-1.5"
          >
            <Plus size={16} /> Add First Habit to Break
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 pb-20 md:pb-8">
          {habitBreaks.map((b) => {
            const time = formatElapsedTime(b.startedAt);
            const liveTotalSecs = time.isScheduledFuture ? 0 : time.totalSeconds;
            const effectiveBestStreak = Math.max(b.bestStreakSeconds || 0, liveTotalSecs);
            const bestTime = {
              days: Math.floor(effectiveBestStreak / 86400),
              hours: Math.floor((effectiveBestStreak % 86400) / 3600),
            };

            const IconComp =
              CATEGORY_ICONS.find((i) => i.id === b.icon)?.icon || CATEGORY_ICONS[0].icon;
            const effectiveColor = b.color || '#FF5C5C';
            const templateImgUrl = b.templateImage ? getTemplatePicUrl(b.templateImage) : undefined;

            return (
              <div
                key={b.id}
                className="bg-surface-card border-2 rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between relative group overflow-hidden"
                style={{
                  borderColor: `${effectiveColor}40`,
                }}
              >
                {/* TOP ACCENT LINE */}
                <div
                  className="absolute top-0 inset-x-0 h-1 z-10"
                  style={{ backgroundColor: effectiveColor }}
                />

                <div className="min-w-0">
                  {/* 1:1 SQUARE ROUNDED PICTURE / VISUAL */}
                  <div className="w-full aspect-square rounded-xl sm:rounded-2xl overflow-hidden relative shadow-2xs bg-surface-bone border border-hairline/60">
                    {templateImgUrl ? (
                      <img
                        src={templateImgUrl}
                        alt={b.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 select-none"
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex flex-col items-center justify-center p-3"
                        style={{ backgroundColor: `${effectiveColor}15` }}
                      >
                        <span
                          className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shadow-xs"
                          style={{
                            backgroundColor: boostVibrancy(effectiveColor),
                            color: getContrastIconColor(boostVibrancy(effectiveColor)),
                          }}
                        >
                          <IconComp size={24} strokeWidth={2.5} />
                        </span>
                      </div>
                    )}

                    {/* TOP RIGHT: DELETE TRASH BUTTON */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setBreakToDelete(b);
                      }}
                      className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-black/45 hover:bg-red-600 text-white flex items-center justify-center backdrop-blur-xs transition-colors shadow-2xs cursor-pointer z-10 active:scale-90"
                      title="Delete break timer"
                    >
                      <Trash2 size={12} />
                    </button>

                    {/* STATUS OVERLAY PILL */}
                    <div className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 z-10">
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-mono font-bold px-1.5 sm:px-2 py-0.5 rounded-full shadow-2xs backdrop-blur-md',
                          time.isScheduledFuture
                            ? 'bg-amber-950/80 text-amber-200 border border-amber-500/30'
                            : 'bg-black/60 text-emerald-300 border border-emerald-500/30'
                        )}
                      >
                        <span
                          className={clsx(
                            'w-1.5 h-1.5 rounded-full',
                            time.isScheduledFuture ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'
                          )}
                        />
                        <span>{time.isScheduledFuture ? 'Scheduled' : 'Active'}</span>
                      </span>
                    </div>
                  </div>

                  {/* HABIT TITLE & DESCRIPTION */}
                  <div className="mt-2 min-w-0">
                    <h3
                      className="font-display font-black text-xs sm:text-sm md:text-base text-ink tracking-tight truncate"
                      title={b.name}
                    >
                      {b.name}
                    </h3>
                    {b.description ? (
                      <p className="text-[10px] sm:text-[11px] text-charcoal truncate mt-0.5" title={b.description}>
                        {b.description}
                      </p>
                    ) : (
                      <p className="text-[9px] sm:text-[10px] text-charcoal/70 font-mono mt-0.5">
                        Started {format(new Date(b.startedAt), 'dd MMM yyyy')}
                      </p>
                    )}
                  </div>

                  {/* CUTE COMPACT CHRONOMETER (100% IMMUNE TO MOBILE OVERFLOW) */}
                  <div className="my-1.5 sm:my-2 p-1.5 sm:p-2 bg-canvas/90 dark:bg-stone-900/60 rounded-xl sm:rounded-2xl border border-hairline/80 text-center shadow-2xs overflow-hidden">
                    {time.isScheduledFuture ? (
                      <div className="py-0.5">
                        <span className="text-[9px] sm:text-[10px] font-mono font-bold text-amber-700 block truncate">
                          ⏳ Starts in {time.days}d {time.hours}h
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1 font-mono text-[11px] sm:text-xs md:text-sm font-black text-ink select-none tracking-tight">
                        {time.days > 0 && (
                          <div className="bg-surface-card px-1 py-0.5 rounded-md border border-hairline/80 shadow-2xs shrink-0 flex items-center">
                            <span>{time.days}</span>
                            <span className="text-[8px] sm:text-[9px] font-sans font-normal text-charcoal ml-0.5">d</span>
                          </div>
                        )}
                        <div className="bg-surface-card px-1.5 py-0.5 rounded-md border border-hairline/80 shadow-2xs inline-flex items-center gap-0.5">
                          <span>{time.hours.toString().padStart(2, '0')}</span>
                          <span className="text-primary font-bold animate-pulse text-[9px]">:</span>
                          <span>{time.mins.toString().padStart(2, '0')}</span>
                          <span className="text-primary font-bold animate-pulse text-[9px]">:</span>
                          <span className="text-primary font-extrabold">{time.secs.toString().padStart(2, '0')}</span>
                        </div>
                      </div>
                    )}

                    {/* BEST STREAK MINI PILL */}
                    <div className="flex items-center justify-center gap-1 text-[9px] sm:text-[10px] text-charcoal font-medium mt-1 truncate">
                      <Trophy size={10} className="text-amber-500 shrink-0" />
                      <span className="truncate">
                        Best: <strong>{bestTime.days > 0 ? `${bestTime.days}d ` : ''}{bestTime.hours}h</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* ACTIONS (RELAPSE & HISTORY) */}
                <div className="pt-1.5 sm:pt-2 border-t border-hairline/80 flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRelapseModalBreakId(b.id)}
                    className="flex-1 min-w-0 py-1.5 px-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 rounded-xl text-[10px] sm:text-[11px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95 shadow-2xs cursor-pointer truncate"
                    title="Reset timer after a slip"
                  >
                    <RotateCcw size={11} className="shrink-0" />
                    <span className="truncate">Relapse</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewingHistoryBreakId(b.id)}
                    className="py-1.5 px-2 bg-surface-bone hover:bg-stone/20 text-charcoal hover:text-ink rounded-xl text-[10px] sm:text-[11px] font-bold flex items-center justify-center gap-1 border border-hairline shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0"
                    title="Relapse reflection history"
                  >
                    <History size={11} className="shrink-0" />
                    <span>{b.relapseHistory?.length || 0}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE BREAK MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        isBusy={isSubmitting}
        title="Quit Habit Timer"
        subtitle="Track your clean streak"
        maxWidth="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4 w-full min-w-0">
          {/* LIVE 1:1 CARD PREVIEW */}
          <div className="p-3 bg-surface-bone rounded-2xl border border-hairline flex items-center gap-3">
            <div className="w-16 h-16 aspect-square rounded-2xl overflow-hidden relative shrink-0 shadow-2xs border border-hairline bg-surface-card">
              {visualMode === 'template' && selectedTemplate ? (
                <img
                  src={getTemplatePicUrl(selectedTemplate)}
                  alt="Preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{ backgroundColor: `${color}20` }}
                >
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-2xs"
                    style={{ backgroundColor: color }}
                  >
                    {(() => {
                      const Comp = CATEGORY_ICONS.find((i) => i.id === icon)?.icon || CATEGORY_ICONS[0].icon;
                      return <Comp size={18} />;
                    })()}
                  </span>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-charcoal block">
                ✨ Habit Card Preview
              </span>
              <p className="font-display font-black text-sm text-ink truncate mt-0.5">
                {name.trim() || 'Your Habit to Quit'}
              </p>
              <p className="text-[10px] font-mono font-bold text-primary mt-0.5">
                ● Chronometer: 00d : 00h : 00m : 01s
              </p>
            </div>
          </div>

          <Input
            label="What habit are you quitting?"
            placeholder="e.g. Cigarettes, Sugar & Sodas, Instagram Scrolling"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            error={error}
            autoFocus
            required
          />

          <CustomSelect
            label="Category"
            value={categoryId}
            options={deduplicateCategories(categories).map((c) => ({
              value: c.id,
              label: c.name,
            }))}
            onChange={(val) => {
              setCategoryId(val);
              const matchedCat = categories.find((c) => c.id === val);
              if (matchedCat?.color) setColor(matchedCat.color);
            }}
          />

          {/* START DATE & CUSTOM TIME SELECTOR */}
          <div className="p-3.5 sm:p-5 bg-surface-card rounded-2xl border border-hairline space-y-3.5 w-full min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal">
                  Start Date & Time
                </label>
                <p className="text-[11px] text-charcoal/75 mt-0.5">
                  Start now or pick an earlier time
                </p>
              </div>

              <div className="grid grid-cols-2 sm:inline-flex items-center bg-surface-bone p-1 rounded-full border border-hairline w-full sm:w-auto shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCustomStartDate(format(now, 'yyyy-MM-dd'));
                    setCustomStartTime(format(now, 'HH:mm'));
                    setStartMode('now');
                  }}
                  className={clsx(
                    'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap',
                    startMode === 'now'
                      ? 'bg-ink text-white shadow-2xs'
                      : 'text-charcoal hover:text-ink'
                  )}
                >
                  <Zap size={13} className={startMode === 'now' ? 'text-amber-300' : 'text-charcoal'} />
                  <span>Right Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStartMode('custom')}
                  className={clsx(
                    'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap',
                    startMode === 'custom'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'text-charcoal hover:text-ink'
                  )}
                >
                  <Calendar size={13} className={startMode === 'custom' ? 'text-white' : 'text-charcoal'} />
                  <span>Custom Time</span>
                </button>
              </div>
            </div>

            {startMode === 'now' ? (
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-surface-bone border border-hairline text-charcoal text-xs">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                  <Zap size={14} />
                </div>
                <div className="min-w-0">
                  <span className="font-semibold text-ink">Streak starts right now:</span>{' '}
                  <span className="font-mono font-bold text-ink/85">
                    {format(new Date(), 'h:mm a, d MMM yyyy')}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-1 animate-in fade-in duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-charcoal mb-1.5 ml-0.5 flex items-center gap-1.5">
                      <Calendar size={12} className="text-primary" /> Start Date
                    </label>
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => {
                        setCustomStartDate(e.target.value);
                        setStartMode('custom');
                      }}
                      className="w-full bg-surface-bone text-ink text-sm font-mono font-bold px-3.5 py-2.5 h-11 rounded-xl border border-hairline focus:outline-none focus:ring-2 focus:ring-primary transition-all"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-charcoal mb-1.5 ml-0.5 flex items-center gap-1.5">
                      <Clock size={12} className="text-primary" /> Start Time
                    </label>
                    <input
                      type="time"
                      value={customStartTime}
                      onChange={(e) => {
                        setCustomStartTime(e.target.value);
                        setStartMode('custom');
                      }}
                      className="w-full bg-surface-bone text-ink text-sm font-mono font-bold px-3.5 py-2.5 h-11 rounded-xl border border-hairline focus:outline-none focus:ring-2 focus:ring-primary transition-all"
                      required
                    />
                  </div>
                </div>
                <p className="text-[11px] text-stone ml-1">
                  Helpful if you began your abstinence period earlier today or on a past date.
                </p>
              </div>
            )}
          </div>

          {/* VISUAL APPEARANCE: TEMPLATE JUNK PIC OR ICON */}
          <div className="p-3.5 sm:p-4 bg-surface-card rounded-2xl border border-hairline space-y-3 w-full min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-charcoal flex items-center gap-1.5">
                <Image size={14} className="text-primary shrink-0" /> Visual Appearance
              </label>
              <div className="grid grid-cols-2 sm:inline-flex items-center bg-surface-bone p-1 rounded-full border border-hairline text-xs font-bold w-full sm:w-auto shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setVisualMode('template')}
                  className={clsx(
                    'px-3 py-1.5 rounded-full transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap',
                    visualMode === 'template'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'text-charcoal hover:text-ink'
                  )}
                >
                  <Sparkles size={12} />
                  <span>Template Pics ({templateList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVisualMode('icon')}
                  className={clsx(
                    'px-3 py-1.5 rounded-full transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap',
                    visualMode === 'icon'
                      ? 'bg-ink text-white shadow-2xs'
                      : 'text-charcoal hover:text-ink'
                  )}
                >
                  <span>Icon</span>
                </button>
              </div>
            </div>

            {visualMode === 'template' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-charcoal">
                    Pick a 1:1 cute template picture:
                  </p>
                  <span className="text-[10px] font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
                    {templateList.length} Options
                  </span>
                </div>

                {/* TEMPLATE SEARCH BAR */}
                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal/60 pointer-events-none" />
                  <input
                    type="text"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Search e.g. pasta, chocolate, cold drink, nail, snap, loan..."
                    className="w-full bg-surface-bone text-ink text-xs pl-8 pr-7 py-2 rounded-xl border border-hairline focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-charcoal/50"
                  />
                  {templateSearch && (
                    <button
                      type="button"
                      onClick={() => setTemplateSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-charcoal hover:text-ink text-xs font-bold w-4 h-4 rounded-full flex items-center justify-center bg-stone/20"
                    >
                      ×
                    </button>
                  )}
                </div>

                {/* CLEAR TEMPLATE CATEGORY FILTER PILLS */}
                <div className="flex flex-wrap items-center gap-1.5 w-full pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedTemplateCategory('all')}
                    className={clsx(
                      'px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer',
                      selectedTemplateCategory === 'all'
                        ? 'bg-ink text-white border-ink shadow-2xs'
                        : 'bg-surface-bone text-charcoal border-hairline hover:border-charcoal/40'
                    )}
                  >
                    All ({templateList.length})
                  </button>
                  {TEMPLATE_PIC_CATEGORIES.map((cat) => {
                    const count = templateList.filter((tpl) => tpl.category === cat.id).length;
                    if (count === 0) return null;
                    const isActive = selectedTemplateCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedTemplateCategory(cat.id)}
                        className={clsx(
                          'px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1',
                          isActive
                            ? 'bg-primary text-white border-primary shadow-2xs'
                            : 'bg-surface-bone text-charcoal border-hairline hover:border-charcoal/40'
                        )}
                      >
                        <span>{cat.emoji}</span>
                        <span>{cat.shortLabel}</span>
                        <span className={clsx('text-[10px] opacity-80', isActive ? 'text-white' : 'text-stone')}>
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const query = templateSearch.toLowerCase().trim();
                  const filtered = templateList.filter((tpl) => {
                    const matchesCategory =
                      selectedTemplateCategory === 'all' || tpl.category === selectedTemplateCategory;
                    if (!matchesCategory) return false;
                    if (!query) return true;

                    const catMeta = getTemplateCategoryMeta(tpl.category);
                    return (
                      tpl.name.toLowerCase().includes(query) ||
                      tpl.fullName.toLowerCase().includes(query) ||
                      catMeta.label.toLowerCase().includes(query) ||
                      tpl.keywords.some((kw) => kw.toLowerCase().includes(query))
                    );
                  });

                  if (filtered.length === 0) {
                    return (
                      <div className="py-8 text-center bg-surface-bone/60 rounded-2xl border border-hairline">
                        <p className="text-xs text-charcoal">
                          No templates matching {templateSearch ? `"${templateSearch}"` : 'this filter'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setTemplateSearch('');
                            setSelectedTemplateCategory('all');
                          }}
                          className="mt-2 text-[11px] font-bold text-primary hover:underline"
                        >
                          Show all ({templateList.length} available)
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-72 sm:max-h-80 overflow-y-auto p-1">
                      {filtered.map((tpl) => {
                        const isSelected = selectedTemplate === tpl.id;
                        const catMeta = getTemplateCategoryMeta(tpl.category);
                        return (
                          <div
                            key={tpl.id}
                            onClick={() => handleSelectTemplate(tpl)}
                            className={clsx(
                              'aspect-square rounded-2xl overflow-hidden border-2 relative cursor-pointer group transition-all select-none',
                              isSelected
                                ? 'border-primary ring-2 ring-primary ring-offset-2 scale-[1.02] shadow-sm'
                                : 'border-hairline hover:border-charcoal/40 bg-surface-bone'
                            )}
                            title={`${tpl.name} • ${catMeta.label}`}
                          >
                            <img
                              src={tpl.url}
                              alt={tpl.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-[10px] leading-none shadow-2xs border border-black/5">
                              {catMeta.emoji}
                            </span>
                            {isSelected && (
                              <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shadow-xs z-10">
                                <Check size={12} strokeWidth={3} />
                              </div>
                            )}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent p-1.5 text-center">
                              <span className="text-[10px] font-bold text-white leading-tight line-clamp-1 block px-0.5 truncate drop-shadow-xs">
                                {tpl.name}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="space-y-3">
                <IconPicker
                  selectedIcon={icon}
                  onSelectIcon={(newIcon) => setIcon(newIcon)}
                  label="Select Protective Badge Icon"
                  accentColor={color}
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-1.5 ml-1">
              Why are you quitting? (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. To reclaim my energy, focus on my career, and protect my health."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-surface-card text-ink text-sm p-3 rounded-2xl border border-hairline focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-hairline">
            <Button type="button" variant="ghost" onClick={() => setIsAddModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Starting...' : 'Start Persistent Timer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* RELAPSE TRIGGER REFLECTION MODAL */}
      <Modal
        isOpen={Boolean(relapseModalBreak)}
        onClose={() => setRelapseModalBreakId(null)}
        isBusy={isRelapsing}
        title="Reset & Learn (Relapse Reflection)"
        subtitle="A slip is data, not defeat. Your past streak will be preserved in your Relapse Log."
        maxWidth="md"
      >
        <div className="space-y-4">
          {relapseError && (
            <div className="p-3 bg-red-100 border border-red-300 rounded-xl text-xs text-red-800 font-medium">
              {relapseError}
            </div>
          )}
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-2.5 text-xs text-red-800">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-red-600" />
            <p>
              Your past streak duration will be securely archived into your <strong>Relapse History Log</strong>. Your best clean record will remain intact, and the timer will restart from now.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-1.5 ml-1">
              What triggered this relapse? (Reflection Journal Note)
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Stress after late work, emotional fatigue, peer pressure..."
              value={relapseReason}
              onChange={(e) => setRelapseReason(e.target.value)}
              className="w-full bg-surface-card text-ink text-sm p-3 rounded-2xl border border-hairline focus:outline-none resize-none"
              autoFocus
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-hairline">
            <Button variant="ghost" onClick={() => setRelapseModalBreakId(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmRelapse} disabled={isRelapsing}>
              {isRelapsing ? 'Logging...' : 'Log Relapse & Restart Timer'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* DEDICATED RELAPSE HISTORY & JOURNEY LOG MODAL */}
      <Modal
        isOpen={Boolean(viewingHistoryBreak)}
        onClose={() => setViewingHistoryBreakId(null)}
        title={`${viewingHistoryBreak?.name || 'Habit Break'} — Relapse Journey Log`}
        subtitle="Full chronological record of past streaks and trigger reflections"
        maxWidth="lg"
      >
        <div className="space-y-4">
          {viewingHistoryBreak && (viewingHistoryBreak.relapseHistory || []).length === 0 ? (
            <div className="text-center py-10 px-4 bg-surface-card rounded-2xl border border-hairline">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-badge-success flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 size={32} />
              </div>
              <h4 className="font-display font-bold text-lg text-ink">Zero Relapses!</h4>
              <p className="text-xs sm:text-sm text-charcoal mt-1 max-w-sm mx-auto">
                You are currently on your first unbroken streak. Keep your momentum strong!
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {(viewingHistoryBreak?.relapseHistory || [])
                .slice()
                .reverse()
                .map((rel: RelapseRecord, idx: number) => {
                  const endedDate = new Date(rel.endedAt);
                  const readableDuration = formatDurationReadable(rel.durationSeconds);

                  return (
                    <div
                      key={rel.id || idx}
                      className="p-4 bg-surface-card border border-hairline rounded-2xl shadow-2xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-hairline/60 pb-2">
                        <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                          <History size={14} className="text-primary" />
                          Relapse #{(viewingHistoryBreak?.relapseHistory?.length || 0) - idx}
                        </span>
                        <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded-full">
                          Lasted {readableDuration}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-charcoal">
                        <Calendar size={13} />
                        <span>{format(endedDate, 'dd MMMM yyyy, hh:mm a')}</span>
                      </div>

                      {rel.reason ? (
                        <div className="p-3 bg-surface-bone rounded-xl text-xs text-body border border-hairline/60">
                          <strong className="text-ink block mb-0.5">Trigger / Reflection:</strong>
                          <p>{rel.reason}</p>
                        </div>
                      ) : (
                        <p className="text-xs text-stone italic">No trigger note recorded.</p>
                      )}
                    </div>
                  );
                })}
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-hairline">
            <Button variant="dark" onClick={() => setViewingHistoryBreakId(null)}>
              Close Relapse Log
            </Button>
          </div>
        </div>
      </Modal>

      {/* SECURITY VERIFICATION MODAL FOR DELETING BREAK TIMER */}
      <SecurityModal
        isOpen={Boolean(breakToDelete)}
        onClose={() => setBreakToDelete(null)}
        title="Confirm Deletion of Habit Break"
        actionTitle={`Permanently delete abstinence timer for "${breakToDelete?.name}" and all relapse history`}
        isDanger={true}
        onSuccess={async () => {
          if (breakToDelete) {
            await deleteHabitBreak(breakToDelete.id);
            setBreakToDelete(null);
          }
        }}
      />
    </div>
  );
};
