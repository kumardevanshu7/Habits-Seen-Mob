import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { CustomSelect } from '../ui/CustomSelect';
import { useAppStore } from '../../stores/useAppStore';
import {
  HabitType,
  NumericOperator,
  TimerOperator,
  FrequencyType,
  ChecklistItem,
  HabitPair,
  HabitConfig,
  HabitFrequency,
  HabitSchedule,
  Habit,
} from '../../types/habit';
import { getPairSlotIds } from '../../utils/streakEngine';
import {
  calculateDaysBetween,
  getTodayKey,
  formatSecondsToHMS,
  parseHMSToSeconds,
} from '../../utils/dateMath';
import { CreateCategoryModal } from '../categories/CreateCategoryModal';
import { CATEGORY_ICONS } from '../../constants/iconsAndColors';
import { boostVibrancy, getContrastIconColor } from '../../utils/colorUtils';
import {
  Plus,
  Trash2,
  Star,
  CheckSquare,
  Clock,
  Hash,
  ToggleLeft,
  Calendar,
  Check,
  Flame,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Info,
  Link2,
  Edit2,
} from 'lucide-react';
import clsx from 'clsx';
import { format, parseISO } from 'date-fns';
import { JustTrackingDateLogModal, formatReadableTimerValue } from '../habits/JustTrackingDateLogModal';

interface CreateHabitModalProps {
  isOpen: boolean;
  onClose: () => void;
  habitToEdit?: Habit | null;
  initialFrequencyType?: FrequencyType;
  initialDate?: string;
}

export const CreateHabitModal: React.FC<CreateHabitModalProps> = ({
  isOpen,
  onClose,
  habitToEdit,
  initialFrequencyType,
  initialDate,
}) => {
  const {
    categories,
    addHabit,
    updateHabit,
    logHabit,
    habits,
    logs,
    challenges,
    selectedDate,
  } = useAppStore();

  // Wizard Step: 1 = Category, 2 = Habit & Target, 3 = Schedule & Priority
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  // Category State
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    categories[0]?.id || 'cat-others'
  );
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);

  // Habit Core
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<HabitType>('YES_NO');

  // 1. Numeric Fields
  const [numericOp, setNumericOp] = useState<NumericOperator>('AT_LEAST');
  const [numericGoalInput, setNumericGoalInput] = useState<string>('8');
  const [numericUnit, setNumericUnit] = useState('glasses');

  // 2. Timer Fields (00:00:00 Hours, Minutes, Seconds)
  const [timerOp, setTimerOp] = useState<TimerOperator>('AT_LEAST');
  const [timerHours, setTimerHours] = useState<string>('00');
  const [timerMinutes, setTimerMinutes] = useState<string>('25');
  const [timerSecs, setTimerSecs] = useState<string>('00');

  // 3. Checklist Fields
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([
    { id: 'item-1', text: 'Brush teeth & drink water', isStarred: true },
    { id: 'item-2', text: '10 minutes deep stretching', isStarred: false },
  ]);
  const [newItemText, setNewItemText] = useState('');
  const [checklistCondition, setChecklistCondition] = useState<
    'ALL_MANDATORY' | 'CUSTOM_MIN_ITEMS' | 'STARRED_ONLY'
  >('ALL_MANDATORY');
  const [customMinCount, setCustomMinCount] = useState<number>(1);

  // 4. Pair Habit Fields (Left o—|—o Right)
  const [pairs, setPairs] = useState<HabitPair[]>([
    { id: 'pair-1', leftTitle: '', rightTitle: '' },
  ]);

  // Frequency ("How often do you want to do it")
  const [frequencyType, setFrequencyType] = useState<FrequencyType>(
    initialFrequencyType || 'EVERYDAY'
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]); // Mon-Fri default
  const [daysOfMonthStr, setDaysOfMonthStr] = useState<string>('1, 15, 30');
  const [daysOfYearStr, setDaysOfYearStr] = useState<string>('01-01, 12-25');
  const [periodCountInput, setPeriodCountInput] = useState<string>('3');
  const [periodType, setPeriodType] = useState<'WEEK' | 'MONTH' | 'YEAR'>('WEEK');
  const [intervalDaysInput, setIntervalDaysInput] = useState<string>('2');

  // Schedule & Continuous Priority Number (0 to 100)
  const [startDate, setStartDate] = useState<string>(initialDate || selectedDate || getTodayKey());
  const [endDate, setEndDate] = useState<string>('');
  const [markInitialDateCompleted, setMarkInitialDateCompleted] = useState<boolean>(false);
  const [priorityInput, setPriorityInput] = useState<string>('50'); // Default 50 out of 100
  const priority = priorityInput === '' ? 0 : Math.min(100, Math.max(0, Number(priorityInput) || 0));

  // Error validation & loading
  const [nameError, setNameError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = React.useRef(false);

  // Per-date editor state when editing a Just Tracking habit
  const [showPerDateEditor, setShowPerDateEditor] = useState(false);
  const [perDatePicker, setPerDatePicker] = useState<string>(() => getTodayKey());
  const [editingDateModalKey, setEditingDateModalKey] = useState<string | null>(null);

  // Sync state whenever habitToEdit changes or modal is opened
  useEffect(() => {
    if (isOpen) {
      setShowPerDateEditor(false);
      setEditingDateModalKey(null);
      setPerDatePicker(getTodayKey());
      setScheduleError('');
    }
    if (habitToEdit && isOpen) {
      setSelectedCategoryId(habitToEdit.categoryId || categories[0]?.id || 'cat-others');
      setName(habitToEdit.name || '');
      setDescription(habitToEdit.description || '');
      setType(habitToEdit.type || 'YES_NO');

      // 1. Numeric
      if (habitToEdit.config?.numeric) {
        setNumericOp(habitToEdit.config.numeric.operator || 'AT_LEAST');
        setNumericGoalInput(String(habitToEdit.config.numeric.goal ?? 8));
        setNumericUnit(habitToEdit.config.numeric.unit || 'glasses');
      } else {
        setNumericOp('AT_LEAST');
        setNumericGoalInput('8');
        setNumericUnit('glasses');
      }

      // 2. Timer (00:00:00)
      if (habitToEdit.config?.timer) {
        const hms = formatSecondsToHMS(habitToEdit.config.timer.targetSeconds || 1500);
        setTimerOp(habitToEdit.config.timer.operator || 'AT_LEAST');
        setTimerHours(String(hms.hours).padStart(2, '0'));
        setTimerMinutes(String(hms.minutes).padStart(2, '0'));
        setTimerSecs(String(hms.seconds).padStart(2, '0'));
      } else {
        setTimerOp('AT_LEAST');
        setTimerHours('00');
        setTimerMinutes('25');
        setTimerSecs('00');
      }

      // 3. Checklist
      if (habitToEdit.config?.checklist) {
        setChecklistItems(habitToEdit.config.checklist.items || []);
        setChecklistCondition(habitToEdit.config.checklist.successCondition || 'ALL_MANDATORY');
        setCustomMinCount(habitToEdit.config.checklist.customMinCount || 1);
      } else {
        setChecklistItems([
          { id: 'item-1', text: 'Brush teeth & drink water', isStarred: true },
          { id: 'item-2', text: '10 minutes deep stretching', isStarred: false },
        ]);
        setChecklistCondition('ALL_MANDATORY');
        setCustomMinCount(1);
      }

      // 4. Pair
      if (habitToEdit.config?.pair?.pairs?.length) {
        setPairs(habitToEdit.config.pair.pairs);
      } else {
        setPairs([{ id: 'pair-1', leftTitle: '', rightTitle: '' }]);
      }

      // Frequency
      setFrequencyType(habitToEdit.frequency?.type || 'EVERYDAY');
      setDaysOfWeek(habitToEdit.frequency?.daysOfWeek || [1, 2, 3, 4, 5]);
      setDaysOfMonthStr(habitToEdit.frequency?.daysOfMonth?.join(', ') || '1, 15, 30');
      setDaysOfYearStr(habitToEdit.frequency?.daysOfYear?.join(', ') || '01-01, 12-25');
      setPeriodCountInput(String(habitToEdit.frequency?.daysPerPeriod?.targetCount || 3));
      setPeriodType(habitToEdit.frequency?.daysPerPeriod?.period || 'WEEK');
      setIntervalDaysInput(String(habitToEdit.frequency?.repeatEveryDays || 2));

      // Schedule & Priority
      setStartDate(habitToEdit.schedule?.startDate || getTodayKey());
      setEndDate(habitToEdit.schedule?.endDate || '');
      setPriorityInput(
        typeof habitToEdit.schedule?.priority === 'number'
          ? String(habitToEdit.schedule.priority)
          : '50'
      );
      setNameError('');
      setWizardStep(2); // Start directly at habit details when editing
    } else if (!habitToEdit && isOpen) {
      setSelectedCategoryId(categories[0]?.id || 'cat-others');
      setName('');
      setDescription('');
      setType('YES_NO');
      setNumericOp('AT_LEAST');
      setNumericGoalInput('8');
      setNumericUnit('glasses');
      setTimerOp('AT_LEAST');
      setTimerHours('00');
      setTimerMinutes('25');
      setTimerSecs('00');
      setChecklistItems([
        { id: `item-${Date.now()}-1`, text: '', isStarred: false },
        { id: `item-${Date.now()}-2`, text: '', isStarred: false },
        { id: `item-${Date.now()}-3`, text: '', isStarred: false },
      ]);
      setChecklistCondition('ALL_MANDATORY');
      setCustomMinCount(1);
      setPairs([{ id: 'pair-1', leftTitle: '', rightTitle: '' }]);
      setFrequencyType(initialFrequencyType || 'EVERYDAY');
      setDaysOfWeek([1, 2, 3, 4, 5]);
      setDaysOfMonthStr('1, 15, 30');
      setDaysOfYearStr('01-01, 12-25');
      setPeriodCountInput('3');
      setPeriodType('WEEK');
      setIntervalDaysInput('2');
      const initialStartDate = initialDate || selectedDate || getTodayKey();
      setStartDate(initialStartDate);
      setEndDate('');
      setMarkInitialDateCompleted(false);
      setNewItemText('');
      setPriorityInput('50');
      setNameError('');
      setWizardStep(1); // Start at category when creating new habit
    }
  }, [habitToEdit, isOpen, categories, initialFrequencyType, initialDate, selectedDate]);

  // Checklist Helpers
  const addChecklistItem = () => {
    if (!newItemText.trim()) return;
    setChecklistItems([
      ...checklistItems,
      {
        id: `item-${Date.now()}`,
        text: newItemText.trim(),
        isStarred: false,
      },
    ]);
    setNewItemText('');
  };

  const removeChecklistItem = (id: string) => {
    setChecklistItems(checklistItems.filter((it) => it.id !== id));
  };

  const toggleStarItem = (id: string) => {
    setChecklistItems(
      checklistItems.map((it) =>
        it.id === id ? { ...it, isStarred: !it.isStarred } : it
      )
    );
  };

  // Gather previous tasks from other checklist habits & challenges
  const previousChecklistTasks = useMemo(() => {
    const set = new Set<string>();
    const list: string[] = [];

    // 1. From other habits
    habits.forEach((h) => {
      if (h.id === habitToEdit?.id) return;
      h.config?.checklist?.items?.forEach((item) => {
        const trimmed = item.text.trim();
        if (trimmed && !set.has(trimmed.toLowerCase())) {
          set.add(trimmed.toLowerCase());
          list.push(trimmed);
        }
      });
    });

    // 2. From challenges
    challenges.forEach((c) => {
      c.tasks?.forEach((t) => {
        const trimmed = t.text.trim();
        if (trimmed && !set.has(trimmed.toLowerCase())) {
          set.add(trimmed.toLowerCase());
          list.push(trimmed);
        }
      });
    });

    return list;
  }, [habits, challenges, habitToEdit]);

  const availablePreviousChecklistTasks = useMemo(() => {
    const current = new Set(checklistItems.map((it) => it.text.trim().toLowerCase()));
    return previousChecklistTasks.filter((t) => !current.has(t.toLowerCase()));
  }, [previousChecklistTasks, checklistItems]);

  const handleAddPreviousChecklistTask = (taskText: string) => {
    setChecklistItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        text: taskText,
        isStarred: false,
      },
    ]);
  };

  const handleAddAllPreviousChecklistTasks = () => {
    const toAdd = availablePreviousChecklistTasks.map((text, idx) => ({
      id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
      text,
      isStarred: false,
    }));
    setChecklistItems((prev) => [...prev, ...toAdd]);
  };

  const toggleDayOfWeek = (day: number) => {
    if (daysOfWeek.includes(day)) {
      setDaysOfWeek(daysOfWeek.filter((d) => d !== day));
    } else {
      setDaysOfWeek([...daysOfWeek, day].sort());
    }
  };

  const totalDays = calculateDaysBetween(startDate, endDate);

  const validateStep2 = (): boolean => {
    const primaryPair = pairs[0] || { id: 'pair-1', leftTitle: '', rightTitle: '' };
    const singlePair = {
      id: primaryPair.id || 'pair-1',
      leftTitle: primaryPair.leftTitle.trim(),
      rightTitle: primaryPair.rightTitle.trim(),
    };

    if (type === 'PAIR' && (!singlePair.leftTitle || !singlePair.rightTitle)) {
      setWizardStep(2);
      setNameError('Enter both Left and Right side names for this Pair');
      return false;
    }

    const cleanedChecklist = checklistItems
      .map((it) => ({ ...it, text: it.text.trim() }))
      .filter((it) => it.text.length > 0);
    if (type === 'CHECKLIST' && cleanedChecklist.length === 0) {
      setWizardStep(2);
      setNameError('Enter at least 1 part for this multi-part habit');
      return false;
    }

    const resolvedName =
      name.trim() ||
      (type === 'PAIR' && singlePair.leftTitle && singlePair.rightTitle
        ? `${singlePair.leftTitle} ↔ ${singlePair.rightTitle}`
        : '');
    if (!resolvedName) {
      setWizardStep(2);
      setNameError('Please enter a habit name');
      return false;
    }

    if (type === 'NUMERIC' && numericOp !== 'ANY_VALUE') {
      const parsedGoal = parseFloat(numericGoalInput);
      if (!numericGoalInput.trim() || !Number.isFinite(parsedGoal) || parsedGoal <= 0) {
        setWizardStep(2);
        setNameError('Enter a goal target greater than 0');
        return false;
      }
    }

    if (type === 'TIMER' && timerOp !== 'ANY_VALUE') {
      const totalSecs = parseHMSToSeconds(
        Number(timerHours) || 0,
        Number(timerMinutes) || 0,
        Number(timerSecs) || 0
      );
      if (totalSecs <= 0) {
        setWizardStep(2);
        setNameError('Set a target duration greater than 0 seconds');
        return false;
      }
    }

    setNameError('');
    return true;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    if (!validateStep2()) return;

    const primaryPair = pairs[0] || { id: 'pair-1', leftTitle: '', rightTitle: '' };
    const singlePair = {
      id: primaryPair.id || 'pair-1',
      leftTitle: primaryPair.leftTitle.trim(),
      rightTitle: primaryPair.rightTitle.trim(),
    };
    const cleanedPairs = singlePair.leftTitle || singlePair.rightTitle ? [singlePair] : [];

    const cleanedChecklistItems = checklistItems
      .map((it) => ({ ...it, text: it.text.trim() }))
      .filter((it) => it.text.length > 0);

    const resolvedName =
      name.trim() ||
      (type === 'PAIR' && cleanedPairs[0]
        ? `${cleanedPairs[0].leftTitle} ↔ ${cleanedPairs[0].rightTitle}`
        : '');

    // Validate Step 3 Schedule fields cleanly on Step 3
    if (frequencyType === 'SPECIFIC_DAYS_OF_WEEK' && daysOfWeek.length === 0) {
      setWizardStep(3);
      setScheduleError('Select at least 1 day of the week');
      return;
    }
    const parsedDaysOfMonth = daysOfMonthStr
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n >= 1 && n <= 31);
    if (frequencyType === 'SPECIFIC_DAYS_OF_MONTH' && parsedDaysOfMonth.length === 0) {
      setWizardStep(3);
      setScheduleError('Enter valid day numbers between 1 and 31 (e.g. 1, 15, 30)');
      return;
    }
    const parsedDaysOfYear = daysOfYearStr
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s));
    if (frequencyType === 'SPECIFIC_DAYS_OF_YEAR' && parsedDaysOfYear.length === 0) {
      setWizardStep(3);
      setScheduleError('Enter valid MM-DD dates (e.g. 01-01, 12-25)');
      return;
    }
    if (frequencyType === 'DAYS_PER_PERIOD') {
      const parsedPeriodCount = parseInt(periodCountInput, 10);
      const maxForPeriod = periodType === 'WEEK' ? 7 : periodType === 'MONTH' ? 31 : 366;
      if (!Number.isFinite(parsedPeriodCount) || parsedPeriodCount < 1 || parsedPeriodCount > maxForPeriod) {
        setWizardStep(3);
        setScheduleError(`Enter between 1 and ${maxForPeriod} days per ${periodType.toLowerCase()}`);
        return;
      }
    }
    if (frequencyType === 'INTERVAL_REPEAT') {
      const parsedInterval = parseInt(intervalDaysInput, 10);
      if (!Number.isFinite(parsedInterval) || parsedInterval < 1) {
        setWizardStep(3);
        setScheduleError('Enter a repeat interval of at least 1 day');
        return;
      }
    }
    if (endDate && startDate && endDate < startDate) {
      setWizardStep(3);
      setScheduleError('End date cannot be earlier than start date');
      return;
    }

    setNameError('');
    setScheduleError('');
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      // 1. Cleanly construct config without any undefined fields
      const config: HabitConfig = {};
      if (type === 'NUMERIC') {
        const parsedGoal = parseFloat(numericGoalInput);
        config.numeric = {
          operator: numericOp,
          goal: numericOp === 'ANY_VALUE'
            ? (Number.isFinite(parsedGoal) && parsedGoal > 0 ? parsedGoal : 1)
            : Number.isFinite(parsedGoal) && parsedGoal > 0
            ? parsedGoal
            : 1,
          unit: numericUnit.trim() || 'units',
          suffix: 'a day',
        };
      } else if (type === 'TIMER') {
        const rawSecs = parseHMSToSeconds(
          Number(timerHours) || 0,
          Number(timerMinutes) || 0,
          Number(timerSecs) || 0
        );
        config.timer = {
          operator: timerOp,
          targetSeconds: rawSecs > 0 ? rawSecs : 60,
        };
      } else if (type === 'CHECKLIST') {
        config.checklist = {
          items: cleanedChecklistItems,
          successCondition: checklistCondition,
          customMinCount: Math.min(cleanedChecklistItems.length, Math.max(1, Number(customMinCount) || 1)),
        };
      } else if (type === 'PAIR') {
        config.pair = {
          pairs: cleanedPairs,
        };
      }

      // 2. Cleanly construct frequency without undefined fields (strictly separate Just Tracking from scheduled habits)
      const effectiveFrequencyType: FrequencyType = isJustTrackingFlow
        ? 'JUST_TRACKING'
        : frequencyType === 'JUST_TRACKING'
        ? 'EVERYDAY'
        : frequencyType;
      const frequency: HabitFrequency = { type: effectiveFrequencyType };
      if (effectiveFrequencyType === 'SPECIFIC_DAYS_OF_WEEK') {
        frequency.daysOfWeek = daysOfWeek;
      } else if (effectiveFrequencyType === 'SPECIFIC_DAYS_OF_MONTH') {
        frequency.daysOfMonth = parsedDaysOfMonth;
      } else if (effectiveFrequencyType === 'SPECIFIC_DAYS_OF_YEAR') {
        frequency.daysOfYear = parsedDaysOfYear;
      } else if (effectiveFrequencyType === 'DAYS_PER_PERIOD') {
        const parsedPeriodCount = parseInt(periodCountInput, 10);
        frequency.daysPerPeriod = {
          targetCount: Number.isFinite(parsedPeriodCount) && parsedPeriodCount >= 1 ? parsedPeriodCount : 1,
          period: periodType,
        };
      } else if (effectiveFrequencyType === 'INTERVAL_REPEAT') {
        const parsedInterval = parseInt(intervalDaysInput, 10);
        frequency.repeatEveryDays = Number.isFinite(parsedInterval) && parsedInterval >= 1 ? parsedInterval : 1;
      }

      // 3. Cleanly construct schedule with priority number (0 to 100)
      const schedule: HabitSchedule = {
        totalDays: totalDays > 0 ? totalDays : 0,
        priority: Math.min(100, Math.max(0, Number(priority) || 0)),
      };
      if (startDate) {
        schedule.startDate = startDate;
      }
      if (endDate) {
        schedule.endDate = endDate;
      }

      if (habitToEdit) {
        await updateHabit({
          ...habitToEdit,
          name: resolvedName,
          description: description.trim(),
          categoryId: selectedCategoryId,
          type,
          config,
          frequency,
          schedule,
        });
      } else {
        const createdHabit = await addHabit({
          name: resolvedName,
          description: description.trim(),
          categoryId: selectedCategoryId,
          type,
          config,
          frequency,
          schedule,
        });

        if (markInitialDateCompleted && createdHabit?.id) {
          const targetDateKey = startDate || selectedDate || getTodayKey();
          await logHabit(createdHabit.id, targetDateKey, {
            valueYesNo: true,
            valueNumeric: type === 'NUMERIC' ? (parseFloat(numericGoalInput) || 1) : undefined,
            valueTimerSeconds:
              type === 'TIMER'
                ? parseHMSToSeconds(
                    Number(timerHours) || 0,
                    Number(timerMinutes) || 0,
                    Number(timerSecs) || 0
                  ) || 60
                : undefined,
            valueChecklistCompletedItemIds:
              type === 'CHECKLIST' ? cleanedChecklistItems.map((it) => it.id) : undefined,
            valuePairCompletedSlotIds:
              type === 'PAIR' ? getPairSlotIds(cleanedPairs) : undefined,
            forceStatus: 'COMPLETED',
          });
        }
      }

      onClose();
    } catch (err: any) {
      console.error('Failed to save habit:', err);
      setNameError(err.message || 'Failed to save habit');
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  };

  const DAYS_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Current selected category object
  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) || categories[0] || {
      id: 'cat-others',
      name: 'Others',
      icon: 'layout-grid',
      color: '#2563EB',
    };
  const ActiveCategoryIcon =
    CATEGORY_ICONS.find((i) => i.id === activeCategory?.icon)?.icon ||
    CATEGORY_ICONS[0].icon;
  const activeVibrantColor = boostVibrancy(activeCategory?.color);

  // Formatted preview of 00:00:00 duration
  const timerTotalSeconds = parseHMSToSeconds(
    Number(timerHours) || 0,
    Number(timerMinutes) || 0,
    Number(timerSecs) || 0
  );
  const formattedTimerPreview = formatSecondsToHMS(timerTotalSeconds).formatted;

  const liveHabitToEdit = habitToEdit
    ? habits.find((h) => h.id === habitToEdit.id) || habitToEdit
    : null;
  const isJustTrackingFlow = Boolean(
    liveHabitToEdit
      ? liveHabitToEdit.frequency?.type === 'JUST_TRACKING'
      : initialFrequencyType === 'JUST_TRACKING'
  );
  const isEditingJustTracking = Boolean(liveHabitToEdit && isJustTrackingFlow);
  const recentJustTrackingLogs = useMemo(() => {
    if (!liveHabitToEdit) return [];
    return Object.values(logs || {})
      .filter((l) => l && l.habitId === liveHabitToEdit.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 10);
  }, [liveHabitToEdit, logs]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          isJustTrackingFlow
            ? habitToEdit
              ? 'Edit Just Tracking'
              : 'New Just Tracking'
            : habitToEdit
            ? 'Edit Habit'
            : 'Create New Habit'
        }
        subtitle={
          isJustTrackingFlow
            ? habitToEdit
              ? 'Update goal, category, or per-date logs'
              : 'Flexible habit — zero penalties, log anytime'
            : habitToEdit
            ? 'Update goal, schedule, or priority'
            : 'Set your goal and schedule'
        }
        maxWidth="xl"
        isBusy={isSubmitting}
      >
        <form onSubmit={handleSubmit} className="space-y-5 w-full min-w-0">
          {/* PER-DATE ENTRY EDITOR WHEN EDITING A JUST TRACKING HABIT */}
          {isEditingJustTracking && liveHabitToEdit && (
            <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                    <Calendar size={13} className="text-purple-700 shrink-0" />
                    Per-Date Entries
                  </span>
                  <span className="text-[11px] text-purple-900/75 block">
                    Pick any date or tap a record below to change its value.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPerDateEditor((prev) => !prev)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white hover:bg-purple-100 text-purple-800 border border-purple-200 transition-colors shrink-0 cursor-pointer"
                >
                  {showPerDateEditor ? 'Hide' : 'Edit Dates'}
                </button>
              </div>

              {showPerDateEditor && (
                <div className="space-y-2.5 pt-2 border-t border-purple-200/60">
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      max={getTodayKey()}
                      value={perDatePicker}
                      onChange={(e) => setPerDatePicker(e.target.value)}
                      className="flex-1 min-w-0 text-xs font-mono font-bold px-3 py-2 rounded-xl border border-purple-200 bg-white text-ink focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => perDatePicker && setEditingDateModalKey(perDatePicker)}
                      className="gap-1 shrink-0"
                    >
                      <Edit2 size={12} />
                      Edit Date
                    </Button>
                  </div>

                  {recentJustTrackingLogs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {recentJustTrackingLogs.map((l) => {
                        const dateLabel = (() => {
                          try {
                            return format(parseISO(l.date), 'dd MMM');
                          } catch {
                            return l.date;
                          }
                        })();
                        const valText =
                          liveHabitToEdit.type === 'NUMERIC'
                            ? `${l.valueNumeric ?? 0}${
                                liveHabitToEdit.config?.numeric?.unit
                                  ? ` ${liveHabitToEdit.config.numeric.unit}`
                                  : ''
                              }`
                            : liveHabitToEdit.type === 'TIMER'
                            ? formatReadableTimerValue(l.valueTimerSeconds ?? 0)
                            : l.status === 'COMPLETED'
                            ? 'Done'
                            : 'Partial';
                        return (
                          <button
                            key={l.date}
                            type="button"
                            onClick={() => setEditingDateModalKey(l.date)}
                            className={clsx(
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors cursor-pointer',
                              l.status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            )}
                          >
                            <span>{dateLabel}:</span>
                            <span>{valText}</span>
                            <Edit2 size={10} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3-STEP WIZARD PROGRESS BAR (CLEAN, NO DUPLICATE NUMBERS) */}
          <div className="flex items-center gap-2 p-1 bg-surface-bone rounded-2xl border border-hairline">
            <button
              type="button"
              onClick={() => setWizardStep(1)}
              className={clsx(
                'flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-2',
                wizardStep === 1
                  ? 'bg-ink text-white shadow-xs'
                  : 'text-charcoal hover:text-ink'
              )}
            >
              <span
                className={clsx(
                  'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                  wizardStep === 1 ? 'bg-white/20 text-white' : 'bg-stone/30 text-charcoal'
                )}
              >
                1
              </span>
              <span>Category</span>
            </button>

            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className={clsx(
                'flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 truncate',
                wizardStep === 2
                  ? 'bg-ink text-white shadow-xs'
                  : 'text-charcoal hover:text-ink'
              )}
            >
              <span
                className={clsx(
                  'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                  wizardStep === 2 ? 'bg-white/20 text-white' : 'bg-stone/30 text-charcoal'
                )}
              >
                2
              </span>
              <span>Target</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!validateStep2()) return;
                setWizardStep(3);
              }}
              className={clsx(
                'flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 truncate',
                wizardStep === 3
                  ? 'bg-ink text-white shadow-xs'
                  : 'text-charcoal hover:text-ink'
              )}
            >
              <span
                className={clsx(
                  'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                  wizardStep === 3 ? 'bg-white/20 text-white' : 'bg-stone/30 text-charcoal'
                )}
              >
                3
              </span>
              <span>Schedule</span>
            </button>
          </div>

          {/* ============================================================ */}
          {/* STEP 1: CATEGORY SELECTION (BRIGHT, VIVID, CRISP CONTRAST) */}
          {/* ============================================================ */}
          {wizardStep === 1 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display font-bold text-base text-ink">
                    Select Habit Category
                  </h4>
                  <p className="text-xs text-charcoal">
                    Choose a domain for this habit, or create your own custom domain
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(true)}
                  className="text-xs font-bold text-primary hover:text-primary-deep bg-primary/10 border border-primary/20 px-3.5 py-1.5 rounded-full flex items-center gap-1.5 transition-colors"
                >
                  <Plus size={14} /> Create Category
                </button>
              </div>

              {/* Category Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {Array.from(new Map(categories.map((c) => [c.name.trim().toLowerCase(), c])).values()).map((cat) => {
                  const Icon =
                    CATEGORY_ICONS.find((i) => i.id === cat.icon)?.icon ||
                    CATEGORY_ICONS[0].icon;
                  const isSelected = selectedCategoryId === cat.id;
                  const vibrantColor = boostVibrancy(cat.color);
                  const iconColor = getContrastIconColor(vibrantColor);

                  return (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={clsx(
                        'flex items-center gap-3 p-3.5 rounded-2xl border-2 transition-all text-left shadow-xs',
                        isSelected
                          ? 'ring-3 ring-ink scale-[1.02] shadow-sm font-bold'
                          : 'hover:bg-surface-bone bg-surface-card'
                      )}
                      style={{
                        borderColor: vibrantColor,
                        backgroundColor: isSelected ? `${vibrantColor}22` : '#FFFFFF',
                      }}
                    >
                      {/* VIBRANT ICON CIRCLE WITH WCAG CONTRAST */}
                      <span
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-sm"
                        style={{
                          backgroundColor: vibrantColor,
                          color: iconColor,
                        }}
                      >
                        <Icon size={20} strokeWidth={2.5} />
                      </span>

                      <div className="truncate flex-1">
                        <p className="truncate text-sm font-bold text-ink">
                          {cat.name}
                        </p>
                        <span className="text-[11px] font-mono text-charcoal">
                          {cat.isDefault ? 'Default domain' : 'Custom domain'}
                        </span>
                      </div>

                      {/* CHECKMARK INDICATOR */}
                      {isSelected && (
                        <div
                          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                          style={{
                            backgroundColor: vibrantColor,
                            color: iconColor,
                          }}
                        >
                          <Check size={14} strokeWidth={3} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Badge Preview Banner */}
              <div
                className="p-3.5 rounded-2xl border-2 flex items-center justify-between shadow-2xs"
                style={{
                  borderColor: activeVibrantColor,
                  backgroundColor: `${activeVibrantColor}15`,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-xs"
                    style={{
                      backgroundColor: activeVibrantColor,
                      color: getContrastIconColor(activeVibrantColor),
                    }}
                  >
                    <ActiveCategoryIcon size={16} strokeWidth={2.5} />
                  </span>
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-charcoal block">
                      Active Selection
                    </span>
                    <span className="text-sm font-bold text-ink">
                      {activeCategory?.name}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setWizardStep(2)}
                  className="gap-1.5"
                >
                  Continue to Habit Target <ArrowRight size={14} />
                </Button>
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 2: HABIT TYPE & CONFIGURATION */}
          {/* ============================================================ */}
          {wizardStep === 2 && (
            <div className="space-y-4 w-full min-w-0 animate-in fade-in duration-200">
              {/* HABIT MODE SELECTOR: NORMAL HABIT VS DIVIDED HABIT (50/50 OR 3-6 CHUNKS) */}
              <div className="w-full min-w-0">
                <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-2 ml-0.5">
                  Choose Habit Mode
                </label>
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      if (type === 'PAIR' || type === 'CHECKLIST') setType('YES_NO');
                      if (nameError) setNameError('');
                    }}
                    className={clsx(
                      'p-2.5 sm:p-3 rounded-2xl border-2 text-left transition-all flex items-start gap-2 sm:gap-2.5 cursor-pointer min-w-0',
                      type !== 'PAIR' && type !== 'CHECKLIST'
                        ? 'border-primary bg-primary/10 text-ink ring-2 ring-primary/25 shadow-xs'
                        : 'border-hairline bg-surface-card hover:bg-surface-bone text-charcoal'
                    )}
                  >
                    <div
                      className={clsx(
                        'w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        type !== 'PAIR' && type !== 'CHECKLIST'
                          ? 'bg-primary text-white'
                          : 'bg-surface-bone text-charcoal'
                      )}
                    >
                      <ToggleLeft size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs sm:text-sm font-bold text-ink leading-tight">
                        Normal Habit
                      </span>
                      <span className="block text-[10px] sm:text-[11px] text-charcoal/80 leading-snug mt-0.5">
                        Single goal (Yes/No, Count, Timer)
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (type !== 'PAIR' && type !== 'CHECKLIST') {
                        setType('PAIR');
                      }
                      if (nameError) setNameError('');
                    }}
                    className={clsx(
                      'p-2.5 sm:p-3 rounded-2xl border-2 text-left transition-all flex items-start gap-2 sm:gap-2.5 cursor-pointer min-w-0',
                      type === 'PAIR' || type === 'CHECKLIST'
                        ? 'border-purple-600 bg-purple-50 text-ink ring-2 ring-purple-500/25 shadow-xs'
                        : 'border-hairline bg-surface-card hover:bg-surface-bone text-charcoal'
                    )}
                  >
                    <div
                      className={clsx(
                        'w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        type === 'PAIR' || type === 'CHECKLIST'
                          ? 'bg-purple-600 text-white'
                          : 'bg-surface-bone text-charcoal'
                      )}
                    >
                      <Link2 size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs sm:text-sm font-bold text-ink leading-tight">
                        Pair / Split
                      </span>
                      <span className="block text-[10px] sm:text-[11px] text-charcoal/80 leading-snug mt-0.5">
                        2 (50/50) or 3–6 parts
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* NORMAL HABIT TARGET TYPE (YES/NO, NUMERIC, TIMER) */}
              {type !== 'PAIR' && type !== 'CHECKLIST' && (
                <div className="w-full min-w-0">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-2 ml-0.5">
                    Habit Type
                  </label>
                  <div className="grid grid-cols-3 gap-2 sm:gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setType('YES_NO')}
                      className={clsx(
                        'flex flex-col items-center justify-center p-2.5 sm:p-3 rounded-2xl border-2 transition-all text-center gap-1 min-w-0',
                        type === 'YES_NO'
                          ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/30 shadow-xs font-bold'
                          : 'border-hairline bg-surface-card hover:bg-surface-bone text-charcoal'
                      )}
                    >
                      <ToggleLeft size={20} />
                      <span className="text-[11px] sm:text-xs font-semibold leading-tight">Yes or No</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setType('NUMERIC')}
                      className={clsx(
                        'flex flex-col items-center justify-center p-2.5 sm:p-3 rounded-2xl border-2 transition-all text-center gap-1 min-w-0',
                        type === 'NUMERIC'
                          ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/30 shadow-xs font-bold'
                          : 'border-hairline bg-surface-card hover:bg-surface-bone text-charcoal'
                      )}
                    >
                      <Hash size={20} />
                      <span className="text-[11px] sm:text-xs font-semibold leading-tight">Numeric</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setType('TIMER')}
                      className={clsx(
                        'flex flex-col items-center justify-center p-2.5 sm:p-3 rounded-2xl border-2 transition-all text-center gap-1 min-w-0',
                        type === 'TIMER'
                          ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/30 shadow-xs font-bold'
                          : 'border-hairline bg-surface-card hover:bg-surface-bone text-charcoal'
                      )}
                    >
                      <Clock size={20} />
                      <span className="text-[11px] sm:text-xs font-semibold leading-tight">Timer</span>
                    </button>
                  </div>
                </div>
              )}

              {/* HABIT NAME & INPUTS */}
              <div className="space-y-4 p-3.5 sm:p-4 bg-surface-card rounded-2xl border border-hairline shadow-2xs w-full min-w-0">
                {/* DIVIDED HABIT CHUNK COUNT SELECTOR (2 = 50/50 PAIR, OR 3, 4, 5, 6 CHUNKS) */}
                {(type === 'PAIR' || type === 'CHECKLIST') && (
                  <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="text-xs font-bold text-purple-950 block">
                          How many parts to divide into?
                        </span>
                        <span className="text-[11px] text-purple-800/80">
                          {type === 'PAIR'
                            ? '2 Parts (50/50) — dono complete karne par yeh habit pura hoga'
                            : `${checklistItems.length} Parts — sabhi complete karne par yeh habit pura hoga`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[2, 3, 4, 5, 6].map((cnt) => {
                        const isSelected =
                          (cnt === 2 && type === 'PAIR') ||
                          (cnt >= 3 && type === 'CHECKLIST' && checklistItems.length === cnt);
                        return (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => {
                              setNameError('');
                              if (cnt === 2) {
                                // Switch to 50/50 Pair preserving first 2 chunk labels
                                if (type === 'CHECKLIST') {
                                  setPairs([
                                    {
                                      id: pairs[0]?.id || 'pair-1',
                                      leftTitle: checklistItems[0]?.text || pairs[0]?.leftTitle || '',
                                      rightTitle: checklistItems[1]?.text || pairs[0]?.rightTitle || '',
                                    },
                                  ]);
                                }
                                setType('PAIR');
                              } else {
                                // Switch to 3-6 Chunks preserving existing labels cleanly
                                setChecklistCondition('ALL_MANDATORY');
                                setChecklistItems((prev) => {
                                  const seedFirst =
                                    type === 'PAIR'
                                      ? [
                                          { id: `item-${Date.now()}-1`, text: pairs[0]?.leftTitle || '', isStarred: false },
                                          { id: `item-${Date.now()}-2`, text: pairs[0]?.rightTitle || '', isStarred: false },
                                        ]
                                      : prev;
                                  if (seedFirst.length >= cnt) {
                                    return seedFirst.slice(0, cnt);
                                  }
                                  const extra = Array.from({ length: cnt - seedFirst.length }, (_, i) => ({
                                    id: `item-${Date.now()}-${seedFirst.length + i + 1}`,
                                    text: '',
                                    isStarred: false,
                                  }));
                                  return [...seedFirst, ...extra];
                                });
                                setType('CHECKLIST');
                              }
                            }}
                            className={clsx(
                              'px-3 py-1.5 rounded-full text-xs font-bold transition-all border cursor-pointer',
                              isSelected
                                ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                                : 'bg-white text-charcoal border-hairline hover:bg-purple-50'
                            )}
                          >
                            {cnt === 2 ? '2 (50/50)' : `${cnt} Parts`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <Input
                  label={
                    type === 'PAIR'
                      ? 'Habit Title (Optional — auto-fills from 2 parts)'
                      : type === 'CHECKLIST'
                      ? `Habit Title (${checklistItems.length} Parts)`
                      : 'Habit Name'
                  }
                  placeholder={
                    type === 'PAIR'
                      ? 'e.g. Daily Skincare, Routine'
                      : type === 'CHECKLIST'
                      ? 'e.g. Morning Routine'
                      : type === 'YES_NO'
                      ? 'e.g. Cold Shower, No Social Media'
                      : type === 'NUMERIC'
                      ? 'e.g. Daily Water Intake, Read Pages'
                      : 'e.g. Deep Meditation, Focused Coding'
                  }
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  error={nameError}
                  required={type !== 'PAIR'}
                  autoFocus
                />

                {/* 1. NUMERIC TYPE CONFIG */}
                {type === 'NUMERIC' && (
                  <div className="pt-2 border-t border-hairline space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <CustomSelect<NumericOperator>
                        label="Evaluation Rule"
                        value={numericOp}
                        options={[
                          { value: 'AT_LEAST', label: 'At least (≥)' },
                          { value: 'LESS_THAN', label: 'Less than (<)' },
                          { value: 'EXACTLY', label: 'Exactly (=)' },
                          { value: 'ANY_VALUE', label: 'Any value (> 0)' },
                        ]}
                        onChange={(val) => setNumericOp(val)}
                      />

                      <Input
                        label={numericOp === 'ANY_VALUE' ? 'Default Value (Optional)' : 'Goal Target'}
                        type="text"
                        inputMode="decimal"
                        placeholder={numericOp === 'ANY_VALUE' ? '1' : 'e.g. 8'}
                        value={numericGoalInput}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9.]/g, '');
                          const parts = raw.split('.');
                          const normalized =
                            parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                          setNumericGoalInput(normalized);
                          if (nameError) setNameError('');
                        }}
                        required={numericOp !== 'ANY_VALUE'}
                      />

                      <div className="min-w-0">
                        <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-1.5 ml-0.5">
                          Unit & Frequency
                        </label>
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="text"
                            placeholder="glasses / pages / km"
                            value={numericUnit}
                            onChange={(e) => setNumericUnit(e.target.value)}
                            className="flex-1 min-w-0 w-full bg-surface-card text-ink text-sm px-4 py-2.5 h-11 rounded-full border border-hairline focus:outline-none focus:ring-2 focus:ring-primary"
                            required
                          />
                          <span className="text-xs font-bold uppercase text-primary whitespace-nowrap bg-primary/10 px-3 py-2.5 rounded-full border border-primary/20 shrink-0">
                            a day
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. TIMER TYPE CONFIG (00:00:00 HH:MM:SS DURATION) */}
                {type === 'TIMER' && (
                  <div className="pt-2 border-t border-hairline space-y-3.5 w-full min-w-0">
                    <CustomSelect<TimerOperator>
                      label="Evaluation Rule"
                      value={timerOp}
                      options={[
                        { value: 'AT_LEAST', label: 'At least (≥)' },
                        { value: 'LESS_THAN', label: 'Less than (<)' },
                        { value: 'ANY_VALUE', label: 'Any value (> 0)' },
                      ]}
                      onChange={(val) => setTimerOp(val)}
                    />

                    <div className="w-full min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 ml-0.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                          Target Duration (HH:MM:SS)
                        </label>
                        <span className="font-mono text-xs font-extrabold text-primary bg-primary/10 px-2.5 py-0.5 rounded-full border border-primary/20 shrink-0">
                          Target: {formattedTimerPreview}
                        </span>
                      </div>

                      {/* 3 Coordinated HH : MM : SS Inputs */}
                      <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full">
                        <div className="p-2.5 sm:p-3 bg-surface-bone rounded-2xl border border-hairline text-center min-w-0">
                          <span className="text-[10px] font-bold text-charcoal uppercase block mb-1">
                            Hours
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={timerHours}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              if (val === '') {
                                setTimerHours('');
                                return;
                              }
                              const num = parseInt(val, 10);
                              setTimerHours(String(Math.min(23, num)));
                            }}
                            onBlur={() => {
                              const num = parseInt(timerHours, 10) || 0;
                              setTimerHours(String(Math.max(0, num)).padStart(2, '0'));
                            }}
                            placeholder="00"
                            className="w-full text-center font-mono font-bold text-lg sm:text-xl py-1 bg-transparent text-ink focus:outline-none"
                          />
                        </div>

                        <div className="p-2.5 sm:p-3 bg-surface-bone rounded-2xl border border-hairline text-center min-w-0">
                          <span className="text-[10px] font-bold text-charcoal uppercase block mb-1">
                            Minutes
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={timerMinutes}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              if (val === '') {
                                setTimerMinutes('');
                                return;
                              }
                              const num = parseInt(val, 10);
                              setTimerMinutes(String(Math.min(59, num)));
                            }}
                            onBlur={() => {
                              const num = parseInt(timerMinutes, 10) || 0;
                              setTimerMinutes(
                                String(Math.max(0, Math.min(59, num))).padStart(2, '0')
                              );
                            }}
                            placeholder="25"
                            className="w-full text-center font-mono font-bold text-lg sm:text-xl py-1 bg-transparent text-ink focus:outline-none"
                          />
                        </div>

                        <div className="p-2.5 sm:p-3 bg-surface-bone rounded-2xl border border-hairline text-center min-w-0">
                          <span className="text-[10px] font-bold text-charcoal uppercase block mb-1">
                            Seconds
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={timerSecs}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              if (val === '') {
                                setTimerSecs('');
                                return;
                              }
                              const num = parseInt(val, 10);
                              setTimerSecs(String(Math.min(59, num)));
                            }}
                            onBlur={() => {
                              const num = parseInt(timerSecs, 10) || 0;
                              setTimerSecs(
                                String(Math.max(0, Math.min(59, num))).padStart(2, '0')
                              );
                            }}
                            placeholder="00"
                            className="w-full text-center font-mono font-bold text-lg sm:text-xl py-1 bg-transparent text-ink focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Quick Presets (Wrapped cleanly for narrow mobile widths) */}
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2.5 w-full">
                        <span className="text-[11px] font-semibold text-charcoal mr-0.5">
                          Quick Presets:
                        </span>
                        {[
                          { label: '15m', full: '00:15:00', h: 0, m: 15, s: 0 },
                          { label: '25m', full: '00:25:00', h: 0, m: 25, s: 0 },
                          { label: '45m', full: '00:45:00', h: 0, m: 45, s: 0 },
                          { label: '1h', full: '01:00:00', h: 1, m: 0, s: 0 },
                          { label: '2h', full: '02:00:00', h: 2, m: 0, s: 0 },
                        ].map((preset) => (
                          <button
                            type="button"
                            key={preset.label}
                            title={preset.full}
                            onClick={() => {
                              setTimerHours(String(preset.h).padStart(2, '0'));
                              setTimerMinutes(String(preset.m).padStart(2, '0'));
                              setTimerSecs(String(preset.s).padStart(2, '0'));
                            }}
                            className={clsx(
                              'px-2.5 py-1 text-xs font-mono font-bold rounded-full border transition-all whitespace-nowrap',
                              Number(timerHours) === preset.h &&
                                Number(timerMinutes) === preset.m &&
                                Number(timerSecs) === preset.s
                                ? 'bg-ink text-white border-ink shadow-2xs'
                                : 'bg-surface-bone text-charcoal hover:text-ink border-hairline hover:bg-stone/20'
                            )}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. MULTI-CHUNK CONFIG (3, 4, 5, 6+ CHUNKS) */}
                {type === 'CHECKLIST' && (
                  <div className="pt-2 border-t border-hairline space-y-3">
                    {/* Directly Editable Multi-Chunk Inputs */}
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {checklistItems.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 p-2 bg-surface-bone rounded-xl border border-hairline"
                        >
                          <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-800 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            placeholder={
                              idx === 0
                                ? 'Part #1 (e.g. Cleanser)'
                                : idx === 1
                                ? 'Part #2 (e.g. Moisturizer)'
                                : idx === 2
                                ? 'Part #3 (e.g. Sunscreen)'
                                : `Part #${idx + 1}`
                            }
                            value={item.text}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (nameError) setNameError('');
                              setChecklistItems((prev) =>
                                prev.map((it) => (it.id === item.id ? { ...it, text: val } : it))
                              );
                            }}
                            className="flex-1 min-w-0 bg-white text-ink text-xs sm:text-sm font-medium px-3 py-1.5 rounded-lg border border-hairline focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                          {checklistItems.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeChecklistItem(item.id)}
                              className="p-1 text-stone hover:text-red-500 rounded-full transition-colors shrink-0"
                              title="Remove chunk"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Add another part..."
                        value={newItemText}
                        onChange={(e) => setNewItemText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addChecklistItem();
                          }
                        }}
                        className="flex-1 bg-surface-bone text-ink text-sm px-4 py-2 rounded-full border border-hairline focus:outline-none"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (newItemText.trim()) {
                            addChecklistItem();
                          } else {
                            setChecklistItems((prev) => [
                              ...prev,
                              {
                                id: `item-${Date.now()}`,
                                text: '',
                                isStarred: false,
                              },
                            ]);
                          }
                        }}
                      >
                        <Plus size={14} /> Add Part
                      </Button>
                    </div>

                    {/* QUICK-ADD FROM PREVIOUS TASKS */}
                    {availablePreviousChecklistTasks.length > 0 && (
                      <div className="pt-2 border-t border-hairline space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-charcoal flex items-center gap-1.5">
                            <Sparkles size={13} className="text-amber-500 shrink-0" />
                            <span>Quick Add Previous Tasks ({availablePreviousChecklistTasks.length})</span>
                          </span>
                          {availablePreviousChecklistTasks.length > 1 && (
                            <button
                              type="button"
                              onClick={handleAddAllPreviousChecklistTasks}
                              className="text-[10px] font-bold text-primary hover:underline cursor-pointer"
                            >
                              + Add All
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar py-0.5">
                          {availablePreviousChecklistTasks.map((prevText) => (
                            <button
                              key={prevText}
                              type="button"
                              onClick={() => handleAddPreviousChecklistTask(prevText)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-bone hover:bg-primary/10 text-charcoal hover:text-primary border border-hairline hover:border-primary/30 text-[11px] font-medium transition-all active:scale-95 text-left shrink-0 cursor-pointer"
                              title={`Tap to add "${prevText}"`}
                            >
                              <Plus size={11} className="text-primary shrink-0" />
                              <span className="truncate max-w-[200px]">{prevText}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 4. 50/50 DIVIDED PAIR HABIT BUILDER (STRICTLY 2 HALVES) */}
                {type === 'PAIR' && (
                  <div className="pt-2 border-t border-hairline space-y-3.5">
                    {/* Quick 50/50 Presets */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-charcoal block ml-0.5">
                        Quick 50/50 Templates
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { left: 'Morning Routine', right: 'Night Routine' },
                          { left: 'AM Skincare', right: 'PM Skincare' },
                          { left: 'Wake Up Water', right: 'Before Bed Read' },
                          { left: 'Study Session', right: 'Quick Revision' },
                        ].map((preset) => (
                          <button
                            key={`${preset.left}-${preset.right}`}
                            type="button"
                            onClick={() => {
                              setNameError('');
                              setPairs([
                                {
                                  id: pairs[0]?.id || 'pair-1',
                                  leftTitle: preset.left,
                                  rightTitle: preset.right,
                                },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-bone hover:bg-purple-50 text-charcoal hover:text-purple-800 border border-hairline hover:border-purple-300 text-[11px] font-semibold transition-all cursor-pointer"
                          >
                            <span>{preset.left}</span>
                            <span className="text-purple-500 font-bold">|</span>
                            <span>{preset.right}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 50% | 50% Split Inputs */}
                    {(() => {
                      const activePair = pairs[0] || { id: 'pair-1', leftTitle: '', rightTitle: '' };
                      return (
                        <div className="p-3 rounded-2xl bg-surface-bone/70 border border-hairline space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-charcoal">
                            <span>First Half (50%)</span>
                            <span>Second Half (50%)</span>
                          </div>

                          <div className="grid grid-cols-2 rounded-xl border-2 border-zinc-200 overflow-hidden divide-x-2 divide-zinc-200 bg-white">
                            <input
                              type="text"
                              placeholder="e.g. Morning Routine"
                              value={activePair.leftTitle}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (nameError) setNameError('');
                                setPairs([{ ...activePair, leftTitle: val }]);
                              }}
                              className="min-w-0 bg-white text-ink text-xs sm:text-sm font-medium px-3 py-2.5 focus:outline-none focus:bg-purple-50/40"
                            />

                            <input
                              type="text"
                              placeholder="e.g. Night Routine"
                              value={activePair.rightTitle}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (nameError) setNameError('');
                                setPairs([{ ...activePair, rightTitle: val }]);
                              }}
                              className="min-w-0 bg-white text-ink text-xs sm:text-sm font-medium px-3 py-2.5 focus:outline-none focus:bg-purple-50/40"
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* DESCRIPTION / MOTIVATION NOTE */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal mb-1.5 ml-1">
                    Description / Motivation Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Why is this habit critical for your self-mastery?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-surface-bone text-ink text-sm p-3 rounded-2xl border border-hairline focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  />
                </div>
              </div>

              {/* Step 2 Bottom Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-hairline">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setWizardStep(1)}
                  className="gap-1.5"
                >
                  <ArrowLeft size={14} /> Back
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    if (!validateStep2()) return;
                    setWizardStep(3);
                  }}
                  className="gap-1.5"
                >
                  Next <ArrowRight size={14} />
                </Button>
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 3: SCHEDULE & STRICT 0 TO 100 NUMERIC PRIORITY */}
          {/* ============================================================ */}
          {wizardStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* 1. FREQUENCY SELECTOR (Strictly hidden for dedicated Just Tracking flow) */}
              <div className="p-4 bg-surface-card rounded-2xl border border-hairline space-y-3">
                {isJustTrackingFlow ? (
                  <div className="p-3.5 bg-purple-50 border border-purple-200 rounded-xl space-y-1 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 text-purple-800 font-bold text-xs">
                      <Sparkles size={14} className="text-purple-600 shrink-0" />
                      <span>Just Tracking Mode</span>
                    </div>
                    <p className="text-[11px] text-purple-900/80 leading-relaxed">
                      Flexible habit — log anytime and edit any date&apos;s value whenever needed. Skipped days never break streaks or lose hearts.
                    </p>
                  </div>
                ) : (
                  <CustomSelect<FrequencyType>
                    label="How often do you want to do it?"
                    value={frequencyType}
                    options={[
                      { value: 'EVERYDAY', label: 'Everyday' },
                      { value: 'SPECIFIC_DAYS_OF_WEEK', label: 'Specific days of the week (Sun - Mon)' },
                      { value: 'SPECIFIC_DAYS_OF_MONTH', label: 'Specific days of a month' },
                      { value: 'SPECIFIC_DAYS_OF_YEAR', label: 'Specific days of the year' },
                      { value: 'DAYS_PER_PERIOD', label: 'Some days per period' },
                      { value: 'INTERVAL_REPEAT', label: 'Repeat every X days' },
                    ]}
                    onChange={(val) => {
                      setFrequencyType(val);
                      if (scheduleError) setScheduleError('');
                    }}
                  />
                )}

                {/* Sub-frequencies */}
                {frequencyType === 'SPECIFIC_DAYS_OF_WEEK' && (
                  <div className="pt-2">
                    <label className="block text-xs font-semibold text-charcoal mb-2">
                      Choose Days of the Week
                    </label>
                    <div className="grid grid-cols-7 gap-1.5">
                      {DAYS_NAMES.map((dayName, idx) => {
                        const isDayActive = daysOfWeek.includes(idx);
                        return (
                          <button
                            type="button"
                            key={idx}
                            onClick={() => toggleDayOfWeek(idx)}
                            className={clsx(
                              'h-10 rounded-xl text-xs font-bold transition-all border',
                              isDayActive
                                ? 'bg-primary text-white border-primary shadow-xs'
                                : 'bg-surface-bone text-charcoal border-hairline hover:bg-stone/20'
                            )}
                          >
                            {dayName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {frequencyType === 'SPECIFIC_DAYS_OF_MONTH' && (
                  <Input
                    label="Days of Month (comma separated 1-31)"
                    placeholder="e.g. 1, 15, 30"
                    value={daysOfMonthStr}
                    onChange={(e) => {
                      setDaysOfMonthStr(e.target.value);
                      if (scheduleError) setScheduleError('');
                    }}
                  />
                )}

                {frequencyType === 'SPECIFIC_DAYS_OF_YEAR' && (
                  <Input
                    label="Days of Year (MM-DD comma separated)"
                    placeholder="e.g. 01-01, 12-25"
                    value={daysOfYearStr}
                    onChange={(e) => {
                      setDaysOfYearStr(e.target.value);
                      if (scheduleError) setScheduleError('');
                    }}
                  />
                )}

                {frequencyType === 'DAYS_PER_PERIOD' && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Input
                      label="Target Days"
                      type="text"
                      inputMode="numeric"
                      value={periodCountInput}
                      onChange={(e) => {
                        setPeriodCountInput(e.target.value.replace(/\D/g, ''));
                        if (scheduleError) setScheduleError('');
                      }}
                    />
                    <CustomSelect<'WEEK' | 'MONTH' | 'YEAR'>
                      label="Period"
                      value={periodType}
                      options={[
                        { value: 'WEEK', label: 'Per Week' },
                        { value: 'MONTH', label: 'Per Month' },
                        { value: 'YEAR', label: 'Per Year' },
                      ]}
                      onChange={(val) => {
                        setPeriodType(val);
                        if (scheduleError) setScheduleError('');
                      }}
                    />
                  </div>
                )}

                {frequencyType === 'INTERVAL_REPEAT' && (
                  <Input
                    label="Repeat Interval (Days)"
                    type="text"
                    inputMode="numeric"
                    value={intervalDaysInput}
                    onChange={(e) => {
                      setIntervalDaysInput(e.target.value.replace(/\D/g, ''));
                      if (scheduleError) setScheduleError('');
                    }}
                  />
                )}
              </div>

              {/* 2. START DATE & END DATE */}
              <div className="p-4 bg-surface-card rounded-2xl border border-hairline space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Input
                      label={frequencyType === 'JUST_TRACKING' ? 'Start Date (Optional / Past Date Allowed)' : 'Start Date'}
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        const newStart = e.target.value;
                        setStartDate(newStart);
                        if (endDate && newStart && endDate < newStart) {
                          setEndDate('');
                        }
                      }}
                      required={frequencyType !== 'JUST_TRACKING'}
                    />
                    {startDate && startDate < getTodayKey() && frequencyType !== 'JUST_TRACKING' && (
                      <div className="mt-1.5 p-2 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-1.5">
                        <Info size={13} className="shrink-0 mt-0.5 text-amber-600" />
                        <span>
                          <strong>Initial Past Date Allowed:</strong> You can set an earlier date when creating this task. After creation, past dates lock unless 1-time backfill is used.
                        </span>
                      </div>
                    )}
                    {frequencyType === 'JUST_TRACKING' && (
                      <div className="mt-2 space-y-1">
                        <label className="flex items-center gap-2 text-xs text-ink cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={markInitialDateCompleted}
                            onChange={(e) => setMarkInitialDateCompleted(e.target.checked)}
                            className="rounded border-hairline text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                          />
                          <span className="font-medium">
                            Mark as done on initial date ({startDate || 'today'})
                          </span>
                        </label>
                        {startDate && (
                          <button
                            type="button"
                            onClick={() => setStartDate('')}
                            className="text-[11px] text-primary hover:underline block pt-0.5"
                          >
                            Clear start date (track anytime without start date)
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <Input
                      label="End Date (Optional)"
                      type="date"
                      min={startDate || getTodayKey()}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </div>
                </div>

                {totalDays > 0 && (
                  <div className="p-2.5 bg-surface-bone rounded-xl border border-hairline flex items-center justify-between text-xs">
                    <span className="text-charcoal flex items-center gap-1.5 font-medium">
                      <Calendar size={14} className="text-primary" /> Active Duration Cycle:
                    </span>
                    <span className="font-mono font-bold text-ink">
                      {totalDays} days total
                    </span>
                  </div>
                )}
              </div>

              {/* 3. STRICT 0-100 NUMERIC PRIORITY (EXACT FIX FOR 3RD PIC) */}
              <div className="p-4 bg-surface-card rounded-2xl border border-hairline space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wider text-charcoal ml-1 block">
                      Priority Number (0 to 100)
                    </label>
                    <span className="text-[11px] text-charcoal ml-1">
                      Tasks with higher priority scores appear at the very top of your dashboard
                    </span>
                  </div>

                  <span className="font-mono text-xs font-extrabold text-primary bg-primary/10 px-3 py-1 rounded-full border border-primary/20">
                    Priority: {priority} / 100
                  </span>
                </div>

                {/* Slider + Number Input */}
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={priorityInput}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^0-9]/g, '');
                      if (!cleaned) {
                        setPriorityInput('');
                        return;
                      }
                      const num = parseInt(cleaned, 10);
                      setPriorityInput(String(Math.min(100, Math.max(0, isNaN(num) ? 0 : num))));
                    }}
                    onBlur={() => {
                      setPriorityInput((prev) => (prev === '' ? '0' : String(Math.min(100, Math.max(0, Number(prev) || 0)))));
                    }}
                    className="w-20 text-center font-mono font-extrabold text-lg py-2 rounded-xl border-2 border-hairline bg-surface-bone text-ink focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shrink-0"
                  />

                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={priority}
                    onChange={(e) => setPriorityInput(String(Number(e.target.value)))}
                    className="flex-1 min-w-0 accent-primary h-2 cursor-pointer bg-stone/20 rounded-lg"
                  />
                </div>

                {/* Pure Numeric Preset Pills (Strictly numbers, no enum words!) */}
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-charcoal">
                    Quick Presets:
                  </span>
                  {[10, 25, 50, 75, 100].map((presetNum) => (
                    <button
                      type="button"
                      key={presetNum}
                      onClick={() => setPriorityInput(String(presetNum))}
                      className={clsx(
                        'px-3 py-1 rounded-full text-xs font-mono font-bold border transition-all',
                        priority === presetNum
                          ? 'bg-ink text-white border-ink shadow-2xs scale-105'
                          : 'bg-surface-bone text-charcoal hover:text-ink border-hairline hover:bg-stone/20'
                      )}
                    >
                      {presetNum}
                    </button>
                  ))}
                </div>
              </div>

              {scheduleError && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700"
                >
                  {scheduleError}
                </div>
              )}

              {/* Step 3 Action Buttons (Pic 6 - Un-congested) */}
              <div className="flex items-center justify-between pt-3 border-t border-hairline gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setWizardStep(2)}
                  className="gap-1.5"
                >
                  <ArrowLeft size={14} /> Back
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isSubmitting}
                  className="px-5 shadow-xs"
                >
                  {habitToEdit
                    ? isSubmitting
                      ? 'Saving...'
                      : 'Save Changes'
                    : isSubmitting
                    ? 'Creating...'
                    : 'Create Habit'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Embedded Create Category Modal */}
      <CreateCategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onCategoryCreated={(newCat) => {
          setSelectedCategoryId(newCat.id);
          setIsCategoryModalOpen(false);
        }}
      />

      {liveHabitToEdit && (
        <JustTrackingDateLogModal
          habit={liveHabitToEdit}
          dateKey={editingDateModalKey}
          isOpen={Boolean(editingDateModalKey)}
          onClose={() => setEditingDateModalKey(null)}
        />
      )}
    </>
  );
};
