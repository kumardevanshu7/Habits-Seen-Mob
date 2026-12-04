import { create } from 'zustand';
import {
  Category,
  Challenge,
  ChallengeDayLog,
  ChallengeTask,
  Habit,
  HabitBreak,
  HabitLog,
  HabitLogStatus,
  MissedReasonType,
  SuddenDeathRecord,
  UserProfile,
} from '../types/habit';
import {
  getTodayKey,
  isDateInThisWeek,
  isDateInThisMonth,
  isDateInThisYear,
  isHabitDueOnDate,
  getDueHabitsForDate,
} from '../utils/dateMath';
import { parseISO, addDays, format, startOfWeek, endOfWeek, subWeeks, subMonths, startOfMonth, endOfMonth } from 'date-fns';
import confetti from 'canvas-confetti';
import {
  computeHabitStreaks,
  evaluateHabitSuccess,
  calculateXpForCompletion,
  getUsedExcusesInMonth,
} from '../utils/streakEngine';
import {
  WILL_HABIT_TIERS,
  MISS_PENALTIES,
  levelFromXp,
  calculateMaxHearts,
  calculateHeartLossFromXpDrop,
  MIDNIGHT_MISSED_HABIT_XP_PENALTY,
  XP_LOSS_PER_HEART,
  GAME_RULES,
} from '../constants/gamification';
import { hashSecurityAnswer } from '../utils/cryptoUtils';
import {
  FirebaseUser,
  db,
  wipeLocalFirestoreAndCaches,
} from '../services/firebase';
import {
  getServerUserProfile,
  saveUserProfileToDb,
  addCategoryToDb,
  updateCategoryInDb,
  deleteCategoryFromDb,
  saveCategoriesOrderToDb,
  addHabitToDb,
  updateHabitInDb,
  deleteHabitFromDb,
  saveLogToDb,
  deleteLogFromDb,
  commitHabitLogBatchToDb,
  commitMidnightRolloverBatchToDb,
  migrateSecurityAnswerInDb,
  addHabitBreakToDb,
  updateHabitBreakInDb,
  deleteHabitBreakFromDb,
  addChallengeToDb,
  updateChallengeInDb,
  deleteChallengeFromDb,
  resetEntireUserDataInDb,
  purgeActiveDataForSuddenDeathInDb,
  clearSuddenDeathHistoryInDb,
} from '../services/firestoreService';

interface AppState {
  // Auth
  currentUser: FirebaseUser | null;
  authLoading: boolean;
  setCurrentUser: (user: FirebaseUser | null) => void;
  setAuthLoading: (loading: boolean) => void;

  // User Profile
  user: UserProfile | null;
  profileLoading: boolean;
  profileStatus: 'loading' | 'exists' | 'missing' | 'unknown';
  syncError: string | null;
  cloudSyncStatus: 'synced' | 'syncing' | 'offline';
  setUser: (profile: UserProfile | null) => void;
  setProfileLoading: (loading: boolean) => void;
  setProfileStatus: (status: 'loading' | 'exists' | 'missing' | 'unknown') => void;
  setSyncError: (error: string | null) => void;
  setCloudSyncMeta: (
    source: string,
    meta?: { fromCache?: boolean; hasPendingWrites?: boolean }
  ) => void;
  softResetAccount: () => Promise<void>;
  completeOnboarding: (data: {
    name: string;
    age: number;
    relationStatus: UserProfile['relationStatus'];
    gender: UserProfile['gender'];
    startingPointDate?: string;
  }) => Promise<void>;

  // Selected Date
  selectedDate: string;
  setSelectedDate: (dateKey: string) => void;

  // Categories
  categories: Category[];
  setCategories: (cats: Category[]) => void;
  reorderCategories: (ordered: Category[]) => Promise<void>;
  addCategory: (cat: Omit<Category, 'id' | 'createdAt'>) => Promise<Category>;
  updateCategory: (category: Category) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  // Habits
  habits: Habit[];
  habitsLoaded: boolean;
  setHabits: (habits: Habit[]) => void;
  reorderHabits: (ordered: Habit[]) => Promise<void>;
  addHabit: (habit: Omit<Habit, 'id' | 'createdAt' | 'updatedAt' | 'stats'>) => Promise<Habit>;
  updateHabit: (habit: Habit) => Promise<void>;
  toggleArchiveHabit: (id: string, isArchived?: boolean) => Promise<void>;
  deleteHabit: (id: string) => Promise<void>;

  // Logs
  logs: Record<string, HabitLog>;
  logsLoaded: boolean;
  setLogs: (logs: Record<string, HabitLog>) => void;
  logHabit: (
    habitId: string,
    dateKey: string,
    data: {
      valueYesNo?: boolean;
      valueNumeric?: number;
      valueTimerSeconds?: number;
      valueChecklistCompletedItemIds?: string[];
      valuePairCompletedSlotIds?: string[];
      notes?: string;
      forceStatus?: HabitLogStatus;
      allowUnlock?: boolean;
      lockDay?: boolean;
    }
  ) => Promise<void>;
  backfillPastHabitEntries: (
    habitId: string,
    entries: Array<{
      dateKey: string;
      valueYesNo?: boolean;
      valueNumeric?: number;
      valueTimerSeconds?: number;
      valueChecklistCompletedItemIds?: string[];
      valuePairCompletedSlotIds?: string[];
    }>
  ) => Promise<number>;
  clearJustTrackingDateLog: (habitId: string, dateKey: string) => Promise<void>;
  unlockHabitLog: (habitId: string, dateKey: string) => Promise<void>;
  skipHabit: (habitId: string, dateKey: string, notes?: string) => Promise<void>;
  logMissedHabit: (
    habitId: string,
    dateKey: string,
    reasonType: MissedReasonType,
    reasonText?: string
  ) => Promise<void>;

  // Timer Habit Break
  habitBreaks: HabitBreak[];
  habitBreaksLoaded: boolean;
  setHabitBreaks: (breaks: HabitBreak[]) => void;
  addHabitBreak: (data: {
    name: string;
    categoryId: string;
    icon: string;
    color: string;
    description?: string;
    templateImage?: string;
    startedAt?: string;
  }) => Promise<HabitBreak>;
  updateHabitBreak: (updated: HabitBreak) => Promise<void>;
  relapseHabitBreak: (id: string, reason?: string) => Promise<void>;
  deleteHabitBreak: (id: string) => Promise<void>;

  // Hardcore Challenges (7, 9, 11, or Custom Days with 90% Health Deduction Punishment)
  challenges: Challenge[];
  challengesLoaded: boolean;
  setChallenges: (challenges: Challenge[]) => void;
  addChallenge: (data: {
    name: string;
    icon: string;
    color: string;
    targetDays: number;
    startDate?: string;
    tasks?: ChallengeTask[];
  }) => Promise<Challenge>;
  logChallengeDay: (
    challengeId: string,
    dateKey: string,
    completedTaskIds?: string[],
    forceComplete?: boolean
  ) => Promise<void>;
  updateChallenge: (updated: Challenge) => Promise<void>;
  toggleArchiveChallenge: (id: string, forceArchived?: boolean) => Promise<void>;
  failChallengeDay: (challengeId: string, dateKey: string) => Promise<void>;
  deleteChallenge: (id: string) => Promise<void>;

  // Midnight Rollover and XP/Heart Enforcement (-1 Heart per 350 XP lost)
  checkAndEnforceMidnightRollover: () => Promise<void>;
  recalculateGamificationAudit: () => Promise<void>;

  // Security Question & Fresh Account Reset
  setSecurityQuestion: (question: string, answer: string) => Promise<void>;
  resetEntireAccount: () => Promise<void>;
  clearSuddenDeathHistory: () => Promise<void>;

  // Reset entire store state on sign out
  resetStore: () => void;
}

/** Converts an ISO timestamp string to local YYYY-MM-DD key instead of UTC slicing. */
function isoToLocalDateKey(iso?: string): string | null {
  if (!iso) return null;
  try {
    const d = parseISO(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return format(d, 'yyyy-MM-dd');
  } catch {
    return iso.slice(0, 10);
  }
}

export const DEFAULT_CATEGORY: Category = {
  id: 'cat-others',
  name: 'Others',
  icon: 'layout-grid',
  color: '#64748B',
  isDefault: true,
  createdAt: new Date().toISOString(),
};

/**
 * Recompute schedule-aware streaks and period completion stats for a habit.
 */
function buildHabitWithRecomputedStats(
  habit: Habit,
  updatedLogs: Record<string, HabitLog>,
  extraFields?: Partial<Habit>
): Habit {
  const { currentStreak, bestStreak, unlockedChallenges } = computeHabitStreaks(
    habit,
    updatedLogs
  );

  const allCompletedLogs = Object.values(updatedLogs).filter(
    (l) => l.habitId === habit.id && l.status === 'COMPLETED'
  );

  return {
    ...habit,
    ...extraFields,
    stats: {
      ...habit.stats,
      currentStreak,
      bestStreak,
      unlockedChallenges,
      timesCompletedAllTime: allCompletedLogs.length,
      timesCompletedThisYear: allCompletedLogs.filter((l) => isDateInThisYear(l.date)).length,
      timesCompletedThisMonth: allCompletedLogs.filter((l) => isDateInThisMonth(l.date)).length,
      timesCompletedThisWeek: allCompletedLogs.filter((l) => isDateInThisWeek(l.date)).length,
      totalTrackedDays: Object.values(updatedLogs).filter((l) => l.habitId === habit.id).length,
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Pure transition calculator for Daily 100% Perfect Day Bonus (+100 XP & +1 Heart)
 */
function checkPerfectDayTransition(
  habits: Habit[],
  updatedLogs: Record<string, HabitLog>,
  dateKey: string,
  perfectDaysList: string[],
  currentHearts: number,
  maxHearts: number
): {
  extraBonusXp: number;
  bonusHeartHealed: number;
  updatedPerfectDays: string[];
  justAwarded: boolean;
} {
  try {
    const parsedDate = parseISO(dateKey);
    const dueHabits = habits.filter(
      (h) => !h.isArchived && isHabitDueOnDate(h, parsedDate, updatedLogs) && h.frequency?.type !== 'JUST_TRACKING'
    );

    if (dueHabits.length === 0) {
      return {
        extraBonusXp: 0,
        bonusHeartHealed: 0,
        updatedPerfectDays: perfectDaysList,
        justAwarded: false,
      };
    }

    const allCompleted = dueHabits.every((h) => {
      const l = updatedLogs[`${h.id}_${dateKey}`];
      return l?.status === 'COMPLETED' || l?.status === 'EXCUSED';
    });

    const wasAlreadyPerfect = perfectDaysList.includes(dateKey);

    if (allCompleted && !wasAlreadyPerfect) {
      // Newly achieved 100% Perfect Day! Award +100 bonus Willpower XP & restore +1 heart
      return {
        extraBonusXp: 100,
        bonusHeartHealed: currentHearts < maxHearts ? 1 : 0,
        updatedPerfectDays: [...perfectDaysList, dateKey],
        justAwarded: true,
      };
    }

    if (!allCompleted && wasAlreadyPerfect) {
      // Habit uncompleted/unlocked on a previously perfect day: roll back the 100 XP bonus
      return {
        extraBonusXp: -100,
        bonusHeartHealed: 0,
        updatedPerfectDays: perfectDaysList.filter((d) => d !== dateKey),
        justAwarded: false,
      };
    }
  } catch (err) {
    console.error('Error checking perfect day transition:', err);
  }

  return {
    extraBonusXp: 0,
    bonusHeartHealed: 0,
    updatedPerfectDays: perfectDaysList,
    justAwarded: false,
  };
}

export const normalizeCategoryKey = (name: string) =>
  (name || '').toLowerCase().replace(/['’"`\s_-]/g, '').trim();

export const deduplicateCategories = (categories: Category[]): Category[] => {
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  const result: Category[] = [];

  // Always ensure DEFAULT_CATEGORY comes first or is preserved
  seenKeys.add(normalizeCategoryKey(DEFAULT_CATEGORY.name));
  seenIds.add(DEFAULT_CATEGORY.id);
  result.push(DEFAULT_CATEGORY);

  for (const cat of categories) {
    if (!cat || !cat.name) continue;
    if (cat.id === DEFAULT_CATEGORY.id) continue;
    const key = normalizeCategoryKey(cat.name);
    if (!key) continue;
    if (seenKeys.has(key) || seenIds.has(cat.id)) continue;
    seenKeys.add(key);
    seenIds.add(cat.id);
    result.push(cat);
  }

  return result.sort((a, b) => {
    const ordA = typeof a.order === 'number' ? a.order : 999;
    const ordB = typeof b.order === 'number' ? b.order : 999;
    return ordA - ordB;
  });
};

let isMidnightRolloverRunning = false;
let isSuddenDeathRunning = false;
let isResettingAccount = false;
const collectionMetaMap = new Map<string, { fromCache: boolean; hasPendingWrites: boolean }>();

function computeOverallSyncStatus(): 'synced' | 'syncing' | 'offline' {
  let anyPending = false;
  let allCacheOnly = collectionMetaMap.size > 0;
  for (const m of collectionMetaMap.values()) {
    if (m.hasPendingWrites) anyPending = true;
    if (!m.fromCache) allCacheOnly = false;
  }
  if (anyPending) return 'syncing';
  if (allCacheOnly) return 'offline';
  return 'synced';
}

export const useAppStore = create<AppState>()((set, get) => ({
  currentUser: null,
  authLoading: true,
  setCurrentUser: (user) => set({ currentUser: user }),
  setAuthLoading: (loading) => set({ authLoading: loading }),

  user: null,
  profileLoading: true,
  profileStatus: 'loading',
  syncError: null,
  cloudSyncStatus: 'synced',
  setUser: (profile) => {
    if (profile && profile.gamification) {
      const calculatedMax = calculateMaxHearts(profile.gamification.totalXp ?? 0);
      profile.gamification.maxHearts = calculatedMax;
      if (typeof profile.gamification.hearts !== 'number') {
        profile.gamification.hearts = calculatedMax;
      } else {
        profile.gamification.hearts = Math.min(calculatedMax, Math.max(0, profile.gamification.hearts));
      }
      const resetMs = profile.lastFactoryResetAt
        ? new Date(profile.lastFactoryResetAt).getTime()
        : 0;
      const rawHistory = Array.isArray(profile.suddenDeathHistory)
        ? profile.suddenDeathHistory
        : [];
      profile.suddenDeathHistory =
        resetMs > 0
          ? rawHistory.filter((rec) => {
              const t = rec?.occurredAt ? new Date(rec.occurredAt).getTime() : 0;
              return !t || t > resetMs;
            })
          : rawHistory;
    }
    let needsStaleCachePurge = false;
    try {
      if (profile && profile.isOnboarded) {
        const uid = get().currentUser?.uid || '';
        localStorage.setItem(
          'hs_boot_cache_v1',
          JSON.stringify({
            uid,
            isOnboarded: true,
            startingPointDate: profile.startingPointDate || '',
            name: profile.name || '',
          })
        );
        if (profile.startingPointDate) {
          localStorage.setItem(`habitseen_starting_point_${uid}`, profile.startingPointDate);
        }
      } else if (profile && !profile.isOnboarded) {
        const uid = get().currentUser?.uid || '';
        localStorage.removeItem('hs_boot_cache_v1');
        localStorage.removeItem('habitseen_starting_point_date');
        if (uid) localStorage.removeItem(`habitseen_starting_point_${uid}`);
        if (profile.lastFactoryResetAt) {
          const appliedAt = localStorage.getItem('hs_applied_factory_reset_at') || '';
          if (appliedAt !== profile.lastFactoryResetAt) {
            localStorage.setItem('hs_applied_factory_reset_at', profile.lastFactoryResetAt);
            needsStaleCachePurge = true;
          }
        }
      }
    } catch {}
    set({
      user: profile,
      profileLoading: false,
      profileStatus: profile ? 'exists' : 'missing',
      syncError: null,
      ...(profile && !profile.isOnboarded
        ? {
            habits: [],
            logs: {},
            categories: [DEFAULT_CATEGORY],
            habitBreaks: [],
            challenges: [],
          }
        : {}),
    });
    if (needsStaleCachePurge && typeof window !== 'undefined' && !isResettingAccount) {
      isResettingAccount = true;
      const stamp = profile?.lastFactoryResetAt || '';
      void wipeLocalFirestoreAndCaches().finally(() => {
        try {
          if (stamp) localStorage.setItem('hs_applied_factory_reset_at', stamp);
        } catch {}
        window.location.reload();
      });
    }
  },
  setProfileLoading: (loading) => set({ profileLoading: loading }),
  setProfileStatus: (profileStatus) => set({ profileStatus }),
  setSyncError: (syncError) => set({ syncError }),
  setCloudSyncMeta: (source, meta) => {
    if (!meta) return;
    collectionMetaMap.set(source, {
      fromCache: Boolean(meta.fromCache),
      hasPendingWrites: Boolean(meta.hasPendingWrites),
    });
    const nextStatus = computeOverallSyncStatus();
    if (get().cloudSyncStatus !== nextStatus) {
      set({ cloudSyncStatus: nextStatus });
    }
  },

  selectedDate: getTodayKey(),
  setSelectedDate: (dateKey) => set({ selectedDate: dateKey }),

  categories: [DEFAULT_CATEGORY],
  setCategories: (categories) => {
    set({ categories: deduplicateCategories(categories) });
  },

  reorderCategories: async (orderedList) => {
    const { currentUser } = get();
    const updated = orderedList.map((cat, idx) => ({
      ...cat,
      order: idx,
    }));
    set({ categories: updated });
    if (currentUser) {
      await saveCategoriesOrderToDb(currentUser.uid, updated);
    }
  },

  habits: [],
  habitsLoaded: false,
  setHabits: (incoming) => {
    const u = get().user;
    if (u && !u.isOnboarded && u.lastFactoryResetAt) {
      set({ habits: [], habitsLoaded: true });
      return;
    }
    // 1. Deduplicate by unique ID
    const byId = Array.from(new Map(incoming.map((h) => [h.id, h])).values());
    // 2. Remove accidental double-write duplicates (same name, categoryId, created within 3s)
    const cleaned: Habit[] = [];
    for (const habit of byId) {
      const isDupe = cleaned.some(
        (existing) =>
          existing.name.trim().toLowerCase() === habit.name.trim().toLowerCase() &&
          existing.categoryId === habit.categoryId &&
          Math.abs(new Date(existing.createdAt).getTime() - new Date(habit.createdAt).getTime()) < 3000 &&
          existing.id !== habit.id
      );
      if (!isDupe) {
        cleaned.push(habit);
      }
    }
    set({ habits: cleaned, habitsLoaded: true });
  },

  logs: {},
  logsLoaded: false,
  setLogs: (logs) => {
    const u = get().user;
    if (u && !u.isOnboarded && u.lastFactoryResetAt) {
      set({ logs: {}, logsLoaded: true });
      return;
    }
    set({ logs, logsLoaded: true });
  },

  habitBreaks: [],
  habitBreaksLoaded: false,
  setHabitBreaks: (incoming) => {
    const u = get().user;
    if (u && !u.isOnboarded && u.lastFactoryResetAt) {
      set({ habitBreaks: [], habitBreaksLoaded: true });
      return;
    }
    // 1. Deduplicate by unique ID
    const byId = Array.from(new Map(incoming.map((b) => [b.id, b])).values());
    // 2. Remove accidental double-write duplicates (same name, categoryId, created within 3s)
    const cleaned: HabitBreak[] = [];
    for (const brk of byId) {
      const isDupe = cleaned.some(
        (existing) =>
          existing.name.trim().toLowerCase() === brk.name.trim().toLowerCase() &&
          existing.categoryId === brk.categoryId &&
          Math.abs(new Date(existing.createdAt).getTime() - new Date(brk.createdAt).getTime()) < 3000 &&
          existing.id !== brk.id
      );
      if (!isDupe) {
        cleaned.push(brk);
      }
    }
    set({ habitBreaks: cleaned, habitBreaksLoaded: true });
  },

  challenges: [],
  challengesLoaded: false,
  setChallenges: (incoming) => {
    const u = get().user;
    if (u && !u.isOnboarded && u.lastFactoryResetAt) {
      set({ challenges: [], challengesLoaded: true });
      return;
    }
    const byId = Array.from(new Map(incoming.map((c) => [c.id, c])).values());
    set({ challenges: byId, challengesLoaded: true });
  },

  completeOnboarding: async (data) => {
    const { currentUser, user } = get();
    if (!currentUser) return;
    // Guard against overwriting an existing onboarded profile in memory
    if (user && user.isOnboarded) return;

    // Read live server doc first before writing so post-reset stale IndexedDB never leaks into new onboarding
    let existingDocData: Partial<UserProfile> | null = null;
    try {
      existingDocData = await getServerUserProfile(currentUser.uid);
      if (existingDocData?.isOnboarded) {
        set({
          user: existingDocData as UserProfile,
          profileLoading: false,
          profileStatus: 'exists',
        });
        return;
      }
    } catch (e) {
      console.warn('Could not read existing doc during onboarding check:', e);
    }

    const tier = WILL_HABIT_TIERS[0];
    const existingGamification = existingDocData?.gamification || user?.gamification;

    const newProfile: UserProfile = {
      name: data.name,
      age: data.age,
      relationStatus: data.relationStatus,
      gender: data.gender,
      startingPointDate: data.startingPointDate || getTodayKey(),
      isOnboarded: true,
      ...(existingDocData?.lastFactoryResetAt
        ? { lastFactoryResetAt: existingDocData.lastFactoryResetAt }
        : {}),
      suddenDeathHistory: [],
      gamification:
        existingGamification && typeof existingGamification.totalXp === 'number' && existingGamification.totalXp > 0
          ? existingGamification
          : {
              level: tier.level,
              levelTitle: tier.title,
              totalXp: 150, // Welcome XP
              consistencyScore: 100,
              hearts: 5,
              maxHearts: 5,
            },
    };

    // Save directly to Firestore (no localStorage)
    await saveUserProfileToDb(currentUser.uid, newProfile);
    set({ user: newProfile, profileLoading: false, profileStatus: 'exists' });

    // Also initialize default "Others" category in Firestore if empty
    await addCategoryToDb(currentUser.uid, DEFAULT_CATEGORY);
  },

  addCategory: async (catData) => {
    const { currentUser, categories } = get();
    const norm = normalizeCategoryKey(catData.name);
    const existing = categories.find((c) => normalizeCategoryKey(c.name) === norm);
    if (existing) {
      return existing; // Return existing category, prevent duplicates!
    }

    const newCat: Category = {
      ...catData,
      id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    if (currentUser) {
      await addCategoryToDb(currentUser.uid, newCat);
    }
    set((s) => ({ categories: deduplicateCategories([...s.categories, newCat]) }));
    return newCat;
  },

  updateCategory: async (updated) => {
    const { currentUser, categories } = get();
    const cleanedName = updated.name.replace(/\s+/g, ' ').trim();
    if (!cleanedName) {
      throw new Error('Please provide a category name.');
    }
    const norm = normalizeCategoryKey(cleanedName);
    const duplicate = categories.find(
      (c) => c.id !== updated.id && normalizeCategoryKey(c.name) === norm
    );
    if (duplicate) {
      throw new Error(`A category named "${cleanedName}" already exists.`);
    }
    const normalizedCategory: Category = {
      ...updated,
      name: cleanedName,
    };
    if (currentUser) {
      await updateCategoryInDb(currentUser.uid, normalizedCategory);
    }
    set((s) => ({
      categories: s.categories.map((c) => (c.id === normalizedCategory.id ? normalizedCategory : c)),
    }));
  },

  deleteCategory: async (id) => {
    const { currentUser, categories, habits } = get();
    const target = categories.find((c) => c.id === id);
    // Never allow deleting the default category
    if (!target || target.isDefault || id === 'cat-others') {
      return;
    }

    if (currentUser) {
      await deleteCategoryFromDb(currentUser.uid, id);

      // Reassign habits belonging to this category to 'cat-others' in DB
      const habitsToReassign = habits.filter((h) => h.categoryId === id);
      for (const h of habitsToReassign) {
        const reassigned: Habit = {
          ...h,
          categoryId: 'cat-others',
          updatedAt: new Date().toISOString(),
        };
        await updateHabitInDb(currentUser.uid, reassigned);
      }
    }

    set((s) => ({
      categories: s.categories.filter((c) => c.id !== id),
      habits: s.habits.map((h) =>
        h.categoryId === id ? { ...h, categoryId: 'cat-others' } : h
      ),
    }));
  },

  addHabit: async (habitData) => {
    const { currentUser, habits } = get();
    // Guard against rapid duplicate submissions
    const isRecentDuplicate = habits.some(
      (h) =>
        h.name.trim().toLowerCase() === habitData.name.trim().toLowerCase() &&
        h.categoryId === habitData.categoryId &&
        Date.now() - new Date(h.createdAt).getTime() < 3000
    );
    if (isRecentDuplicate) {
      return habits.find(
        (h) =>
          h.name.trim().toLowerCase() === habitData.name.trim().toLowerCase() &&
          h.categoryId === habitData.categoryId
      )!;
    }

    const newHabit: Habit = {
      ...habitData,
      id: `hbt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      stats: {
        currentStreak: 0,
        bestStreak: 0,
        timesCompletedThisWeek: 0,
        timesCompletedThisMonth: 0,
        timesCompletedThisYear: 0,
        timesCompletedAllTime: 0,
        totalTrackedDays: 0,
        unlockedChallenges: [],
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (currentUser) {
      await addHabitToDb(currentUser.uid, newHabit);
    }
    set((s) => ({
      habits: s.habits.some((h) => h.id === newHabit.id) ? s.habits : [...s.habits, newHabit],
    }));
    return newHabit;
  },

  updateHabit: async (updated) => {
    const state = get();
    const recomputed = buildHabitWithRecomputedStats(updated, state.logs);
    const updatedHabits = state.habits.map((h) => (h.id === updated.id ? recomputed : h));

    if (state.currentUser) {
      await updateHabitInDb(state.currentUser.uid, recomputed);
    }

    let updatedUser = state.user;
    if (state.user && state.currentUser) {
      const todayKey = getTodayKey();
      const pd = checkPerfectDayTransition(
        updatedHabits,
        state.logs,
        todayKey,
        state.user.gamification?.perfectDaysCompleted || [],
        state.user.gamification?.hearts ?? 5,
        state.user.gamification?.maxHearts ?? 5
      );
      if (pd.extraBonusXp !== 0 || pd.justAwarded) {
        const newTotalXp = Math.max(0, state.user.gamification.totalXp + pd.extraBonusXp);
        const lvlInfo = levelFromXp(newTotalXp);
        const newMaxHearts = calculateMaxHearts(newTotalXp);
        const newHearts = Math.min(newMaxHearts, (state.user.gamification.hearts ?? 5) + pd.bonusHeartHealed);
        updatedUser = {
          ...state.user,
          gamification: {
            ...state.user.gamification,
            totalXp: newTotalXp,
            level: lvlInfo.level,
            levelTitle: lvlInfo.title,
            hearts: newHearts,
            maxHearts: newMaxHearts,
            perfectDaysCompleted: pd.updatedPerfectDays,
          },
        };
        await saveUserProfileToDb(state.currentUser.uid, updatedUser);
      }
    }

    set({
      habits: updatedHabits,
      ...(updatedUser !== state.user ? { user: updatedUser } : {}),
    });
  },

  reorderHabits: async (orderedList) => {
    const { currentUser, habits } = get();
    const orderMap = new Map(orderedList.map((h, idx) => [h.id, idx]));
    const updated = habits.map((h) => {
      const newOrder = orderMap.get(h.id);
      return typeof newOrder === 'number' ? { ...h, order: newOrder } : h;
    });
    set({ habits: updated });
    if (currentUser) {
      for (const h of orderedList) {
        const idx = orderMap.get(h.id);
        if (typeof idx === 'number') {
          await updateHabitInDb(currentUser.uid, { ...h, order: idx });
        }
      }
    }
  },

  toggleArchiveHabit: async (id, forceArchived) => {
    const { currentUser, habits } = get();
    const target = habits.find((h) => h.id === id);
    if (!target) return;

    const updated: Habit = {
      ...target,
      isArchived: typeof forceArchived === 'boolean' ? forceArchived : !target.isArchived,
      updatedAt: new Date().toISOString(),
    };

    if (currentUser) {
      await updateHabitInDb(currentUser.uid, updated);
    }
    set((s) => ({
      habits: s.habits.map((h) => (h.id === id ? updated : h)),
    }));
  },

  deleteHabit: async (id) => {
    const { currentUser, habits, logs, user } = get();
    const targetHabit = habits.find((h) => h.id === id);
    if (!targetHabit) return;

    // 1. Sum all positive XP earned from this habit's logs (negative miss penalties must not shield earned points)
    const habitLogs = Object.values(logs).filter((l) => l.habitId === id);
    const earnedLogXp = habitLogs.reduce(
      (sum, l) => sum + (l.xpEarned && l.xpEarned > 0 ? l.xpEarned : 0),
      0
    );

    const remainingHabits = habits.filter((h) => h.id !== id);
    const filteredLogs = Object.fromEntries(
      Object.entries(logs).filter(([_, l]) => l.habitId !== id)
    );

    // 2. Remove any Perfect Day bonus dates that had no remaining due habits after deleting this habit
    const currentPerfectDays = user?.gamification?.perfectDaysCompleted || [];
    const survivingPerfectDays = currentPerfectDays.filter((dKey) => {
      try {
        const dueRemaining = getDueHabitsForDate(remainingHabits, parseISO(dKey), filteredLogs);
        return (
          dueRemaining.length > 0 &&
          dueRemaining.every((h) => {
            const l = filteredLogs[`${h.id}_${dKey}`];
            return l?.status === 'COMPLETED' || l?.status === 'EXCUSED';
          })
        );
      } catch {
        return true;
      }
    });
    const removedPerfectDaysCount = Math.max(0, currentPerfectDays.length - survivingPerfectDays.length);
    const totalXpToDeduct = earnedLogXp + removedPerfectDaysCount * GAME_RULES.PERFECT_DAY_XP_BONUS;

    // 3. Revert earned XP and adjust Level & Max Hearts cleanly
    let updatedUser = user;
    if (user && (totalXpToDeduct > 0 || removedPerfectDaysCount > 0)) {
      const newTotalXp = Math.max(0, (user.gamification?.totalXp || 0) - totalXpToDeduct);
      const lvlInfo = levelFromXp(newTotalXp);
      const oldMaxHearts = user.gamification?.maxHearts ?? GAME_RULES.STARTING_HEARTS;
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const currentHearts = user.gamification?.hearts ?? GAME_RULES.STARTING_HEARTS;
      const capacityDrop = Math.max(0, oldMaxHearts - newMaxHearts);
      const newHearts = Math.max(
        currentHearts <= 0 ? 0 : 1,
        Math.min(newMaxHearts, Math.round(currentHearts - capacityDrop))
      );

      updatedUser = {
        ...user,
        gamification: {
          ...user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          maxHearts: newMaxHearts,
          hearts: newHearts,
          perfectDaysCompleted: survivingPerfectDays,
        },
      };
    }

    const prevHabits = habits;
    const prevLogs = logs;
    const prevUser = user;

    set({
      habits: remainingHabits,
      logs: filteredLogs,
      user: updatedUser,
    });

    // 4. Persist user profile XP rollback & delete habit/logs from Firestore (with clean local rollback on error)
    if (currentUser) {
      try {
        if (updatedUser && updatedUser !== prevUser) {
          await saveUserProfileToDb(currentUser.uid, updatedUser);
        }
        await deleteHabitFromDb(currentUser.uid, id);
      } catch (err) {
        set({
          habits: prevHabits,
          logs: prevLogs,
          user: prevUser,
        });
        throw err;
      }
    }
  },

  logHabit: async (habitId, dateKey, data) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit || !state.currentUser) return;

    const logKey = `${habitId}_${dateKey}`;
    const existingLog = state.logs[logKey] || {};

    const todayKey = getTodayKey();
    const isPastDate = dateKey < todayKey;
    const isFutureDate = dateKey > todayKey;

    const isJustTracking = habit.frequency?.type === 'JUST_TRACKING';

    // 1. Strict Future Gate: Future dates cannot be logged or completed
    if (isFutureDate) {
      console.warn('Cannot log habits on future dates:', dateKey);
      return;
    }

    // 2. Strict Past Gate: Standard habits lock at midnight. Only JUST_TRACKING or 1-time backfill allows retroactive logging.
    if (isPastDate && !isJustTracking) {
      console.warn('Past dates are locked permanently at midnight for standard habits:', dateKey);
      return;
    }

    // 2b. Manual Lock Gate: Once user hits Complete & Lock for this day, prevent edits without allowUnlock
    if (existingLog.isManualLocked && !data.allowUnlock) {
      return;
    }

    // 3. Safeguard: Once a "Just Tracking" habit is completed for this day, keep locked unless explicit allowUnlock edit is requested
    if (
      existingLog.status === 'COMPLETED' &&
      habit.frequency?.type === 'JUST_TRACKING' &&
      !data.allowUnlock &&
      (data.valueYesNo === false || (data.forceStatus && data.forceStatus !== 'COMPLETED'))
    ) {
      return;
    }

    // 4. Once COMPLETED, cannot unmark without explicit allowUnlock: true
    if (
      existingLog.status === 'COMPLETED' &&
      (data.valueYesNo === false || (data.forceStatus && data.forceStatus !== 'COMPLETED')) &&
      !data.allowUnlock
    ) {
      return;
    }

    const mergedCandidate = {
      ...existingLog,
      ...data,
      date: dateKey,
      habitId,
    };

    const { isSuccess: evaluatedSuccess } = evaluateHabitSuccess(habit, mergedCandidate);
    const status: HabitLogStatus = data.forceStatus ?? (evaluatedSuccess ? 'COMPLETED' : 'PARTIAL');
    const isSuccess = status === 'COMPLETED';

    // 5. Never downgrade an already COMPLETED day (including PAIR/CHECKLIST partial toggles) without allowUnlock
    if (existingLog.status === 'COMPLETED' && !isSuccess && !data.allowUnlock) {
      return;
    }

    // XP calculation: calculate delta to prevent duplicate or missing XP on re-complete/edit
    let newXp = 0;
    if (isSuccess) {
      const fullXp = calculateXpForCompletion(habit, habit.stats.currentStreak);
      if (habit.type === 'CHECKLIST') {
        const totalItems = habit.config.checklist?.items?.length || 1;
        const completedCount = mergedCandidate.valueChecklistCompletedItemIds?.length || 0;
        const ratio = totalItems > 0 ? Math.min(1, Math.max(0, completedCount / totalItems)) : 1;
        newXp = Math.round(fullXp * ratio);
      } else {
        newXp = fullXp;
      }
    }
    const oldXp = existingLog.xpEarned || 0;
    const xpDelta = newXp - oldXp;
    const shouldLock = Boolean(data.lockDay || (existingLog.isManualLocked && !data.allowUnlock));

    const newLog: HabitLog = {
      date: dateKey,
      habitId,
      status,
      valueYesNo: data.valueYesNo ?? existingLog.valueYesNo,
      valueNumeric: data.valueNumeric ?? existingLog.valueNumeric,
      valueTimerSeconds: data.valueTimerSeconds ?? existingLog.valueTimerSeconds,
      valueChecklistCompletedItemIds:
        data.valueChecklistCompletedItemIds ?? existingLog.valueChecklistCompletedItemIds,
      valuePairCompletedSlotIds:
        data.valuePairCompletedSlotIds ?? existingLog.valuePairCompletedSlotIds,
      ...(shouldLock ? { isManualLocked: true } : {}),
      ...(existingLog.isRetroactiveBackfill ? { isRetroactiveBackfill: true } : {}),
      notes: data.notes ?? existingLog.notes,
      xpEarned: newXp,
      loggedAt: new Date().toISOString(),
    };

    const updatedLogs = {
      ...state.logs,
      [logKey]: newLog,
    };

    const updatedHabit = buildHabitWithRecomputedStats(habit, updatedLogs);

    // 100% PERFECT DAY BONUS ALGORITHM
    const currentPerfectDays = state.user?.gamification?.perfectDaysCompleted || [];
    const currentHearts = state.user?.gamification?.hearts ?? 5;
    const maxHearts = state.user?.gamification?.maxHearts ?? 5;

    const {
      extraBonusXp,
      bonusHeartHealed,
      updatedPerfectDays,
      justAwarded,
    } = state.user
      ? checkPerfectDayTransition(
          state.habits,
          updatedLogs,
          dateKey,
          currentPerfectDays,
          currentHearts,
          maxHearts
        )
      : {
          extraBonusXp: 0,
          bonusHeartHealed: 0,
          updatedPerfectDays: currentPerfectDays,
          justAwarded: false,
        };

    if (justAwarded) {
      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.5 },
        colors: ['#10B981', '#F59E0B', '#3B82F6', '#EC4899'],
      });
    }

    const totalXpDelta = xpDelta + extraBonusXp;
    const revertedMissHearts =
      isSuccess && existingLog.missedReasonType
        ? MISS_PENALTIES[existingLog.missedReasonType]?.heartsLost || 0
        : 0;
    const totalHeartChange = bonusHeartHealed + revertedMissHearts;
    const perfectDaysChanged =
      updatedPerfectDays.length !== currentPerfectDays.length ||
      updatedPerfectDays.some((d, i) => d !== currentPerfectDays[i]);

    let updatedUser: UserProfile | undefined;
    if (state.user && (totalXpDelta !== 0 || totalHeartChange > 0 || perfectDaysChanged)) {
      const newTotalXp = Math.max(0, state.user.gamification.totalXp + totalXpDelta);
      const lvlInfo = levelFromXp(newTotalXp);
      const oldMaxHearts = state.user.gamification.maxHearts ?? 5;
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const heartCapacityGain = Math.max(0, newMaxHearts - oldMaxHearts);
      const newHearts = Math.min(newMaxHearts, currentHearts + heartCapacityGain + totalHeartChange);

      updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          hearts: newHearts,
          maxHearts: newMaxHearts,
          perfectDaysCompleted: updatedPerfectDays,
        },
      };
    }

    // Capture pre-mutation snapshot for clean rollback on network/batch failure
    const prevLogs = state.logs;
    const prevHabits = state.habits;
    const prevUser = state.user;

    // Apply optimistic state immediately so rapid taps never race with Firestore
    set((s) => ({
      logs: {
        ...s.logs,
        [logKey]: newLog,
      },
      habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
      ...(updatedUser ? { user: updatedUser } : {}),
    }));

    try {
      await commitHabitLogBatchToDb(state.currentUser.uid, {
        logKey,
        log: newLog,
        habit: updatedHabit,
        ...(updatedUser ? { user: updatedUser } : {}),
      });
    } catch (err) {
      set({ logs: prevLogs, habits: prevHabits, user: prevUser });
      throw err;
    }
  },

  unlockHabitLog: async (habitId, dateKey) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit || !state.currentUser) return;

    const todayKey = getTodayKey();
    if (dateKey > todayKey || (dateKey < todayKey && habit.frequency?.type !== 'JUST_TRACKING')) {
      throw new Error('Locked dates cannot be unlocked.');
    }

    const logKey = `${habitId}_${dateKey}`;
    const existingLog = state.logs[logKey];
    if (!existingLog) return;

    // Reverse XP & direct hearts lost from this missed/excused/completed log cleanly
    const revertedXpDelta = -(existingLog.xpEarned || 0);
    const revertedHeartsDelta = existingLog.missedReasonType
      ? MISS_PENALTIES[existingLog.missedReasonType]?.heartsLost || 0
      : 0;

    const remainingLogs = { ...state.logs };
    delete remainingLogs[logKey];

    const updatedHabit = buildHabitWithRecomputedStats(habit, remainingLogs);

    const currentPerfectDays = state.user?.gamification?.perfectDaysCompleted || [];
    const currentHearts = state.user?.gamification?.hearts ?? 5;
    const maxHearts = state.user?.gamification?.maxHearts ?? 5;
    const pd = state.user
      ? checkPerfectDayTransition(
          state.habits,
          remainingLogs,
          dateKey,
          currentPerfectDays,
          currentHearts,
          maxHearts
        )
      : { extraBonusXp: 0, bonusHeartHealed: 0, updatedPerfectDays: currentPerfectDays };

    let updatedUser = state.user;
    if (state.user) {
      const totalXpDelta = revertedXpDelta + pd.extraBonusXp;
      const newTotalXp = Math.max(0, (state.user.gamification?.totalXp || 0) + totalXpDelta);
      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const newHearts = Math.max(
        0,
        Math.min(newMaxHearts, currentHearts + revertedHeartsDelta + pd.bonusHeartHealed)
      );
      updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          hearts: newHearts,
          maxHearts: newMaxHearts,
          perfectDaysCompleted: pd.updatedPerfectDays,
        },
      };
    }

    const prevLogs = state.logs;
    const prevHabits = state.habits;
    const prevUser = state.user;

    set((s) => {
      const nextLogs = { ...s.logs };
      delete nextLogs[logKey];
      return {
        logs: nextLogs,
        habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
        ...(updatedUser ? { user: updatedUser } : {}),
      };
    });

    try {
      await commitHabitLogBatchToDb(state.currentUser.uid, {
        logKey,
        deleteLog: true,
        habit: updatedHabit,
        ...(updatedUser && updatedUser !== prevUser ? { user: updatedUser } : {}),
      });
    } catch (err) {
      set({ logs: prevLogs, habits: prevHabits, user: prevUser });
      throw err;
    }
  },

  backfillPastHabitEntries: async (habitId, entries) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit || !state.currentUser) return 0;

    // Strictly one-time per habit
    if (habit.pastBackfillUsedAt) {
      console.warn('One-time past entry backfill already used for habit:', habitId);
      return 0;
    }

    const todayKey = getTodayKey();
    const updatedLogs: Record<string, HabitLog> = { ...state.logs };
    const newlySaved: Array<{ logKey: string; log: HabitLog }> = [];
    let totalXpDelta = 0;

    for (const entry of entries) {
      if (!entry.dateKey || entry.dateKey >= todayKey) continue;
      const logKey = `${habitId}_${entry.dateKey}`;
      const existing = updatedLogs[logKey];
      if (existing && (existing.status === 'COMPLETED' || existing.status === 'EXCUSED' || existing.status === 'SKIPPED' || existing.isRetroactiveBackfill)) {
        continue;
      }

      const candidate: Partial<HabitLog> = {
        ...(existing || {}),
        date: entry.dateKey,
        habitId,
        valueYesNo: entry.valueYesNo,
        valueNumeric: entry.valueNumeric,
        valueTimerSeconds: entry.valueTimerSeconds,
        valueChecklistCompletedItemIds: entry.valueChecklistCompletedItemIds,
        valuePairCompletedSlotIds: entry.valuePairCompletedSlotIds,
      };

      const { isSuccess } = evaluateHabitSuccess(habit, candidate);
      if (!isSuccess) continue;

      const earnedXp = calculateXpForCompletion(habit, habit.stats.currentStreak);
      totalXpDelta += earnedXp - (existing?.xpEarned || 0);

      const newLog: HabitLog = {
        date: entry.dateKey,
        habitId,
        status: 'COMPLETED',
        ...(entry.valueYesNo !== undefined ? { valueYesNo: entry.valueYesNo } : {}),
        ...(entry.valueNumeric !== undefined ? { valueNumeric: entry.valueNumeric } : {}),
        ...(entry.valueTimerSeconds !== undefined ? { valueTimerSeconds: entry.valueTimerSeconds } : {}),
        ...(entry.valueChecklistCompletedItemIds !== undefined
          ? { valueChecklistCompletedItemIds: entry.valueChecklistCompletedItemIds }
          : {}),
        ...(entry.valuePairCompletedSlotIds !== undefined
          ? { valuePairCompletedSlotIds: entry.valuePairCompletedSlotIds }
          : {}),
        isManualLocked: true,
        isRetroactiveBackfill: true,
        notes: 'Logged via one-time past entry',
        xpEarned: earnedXp,
        loggedAt: new Date().toISOString(),
      };

      updatedLogs[logKey] = newLog;
      newlySaved.push({ logKey, log: newLog });
    }

    if (newlySaved.length === 0) return 0;

    const updatedHabit = buildHabitWithRecomputedStats(habit, updatedLogs, {
      pastBackfillUsedAt: new Date().toISOString(),
    });
    const updatedHabitsList = state.habits.map((h) => (h.id === habitId ? updatedHabit : h));

    let updatedUser: UserProfile | undefined;
    if (state.user) {
      const uniqueDates = Array.from(new Set(newlySaved.map((n) => n.log.date))).sort();
      let perfectDayXpDelta = 0;
      let bonusHeartsTotal = 0;
      let runningPerfectDays = [...(state.user.gamification.perfectDaysCompleted || [])];
      const baseMaxHearts = calculateMaxHearts(Math.max(0, state.user.gamification.totalXp + totalXpDelta));
      let runningHearts = state.user.gamification.hearts ?? 5;

      for (const dKey of uniqueDates) {
        const pd = checkPerfectDayTransition(
          updatedHabitsList,
          updatedLogs,
          dKey,
          runningPerfectDays,
          runningHearts,
          baseMaxHearts
        );
        if (pd.extraBonusXp !== 0 || pd.justAwarded) {
          perfectDayXpDelta += pd.extraBonusXp;
          bonusHeartsTotal += pd.bonusHeartHealed;
          runningHearts = Math.min(baseMaxHearts, runningHearts + pd.bonusHeartHealed);
          runningPerfectDays = pd.updatedPerfectDays;
        }
      }

      const combinedXpDelta = totalXpDelta + perfectDayXpDelta;
      const newTotalXp = Math.max(0, state.user.gamification.totalXp + combinedXpDelta);
      const lvlInfo = levelFromXp(newTotalXp);
      const oldMaxHearts = state.user.gamification.maxHearts ?? 5;
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const heartCapacityGain = Math.max(0, newMaxHearts - oldMaxHearts);
      const newHearts = Math.min(
        newMaxHearts,
        (state.user.gamification.hearts ?? 5) + heartCapacityGain + bonusHeartsTotal
      );

      const allUpdatedLogsArr = Object.values(updatedLogs);
      const validCount = allUpdatedLogsArr.filter(
        (l) => l.status === 'COMPLETED' || l.status === 'EXCUSED'
      ).length;
      const newConsistency =
        allUpdatedLogsArr.length > 0
          ? Math.round((validCount / allUpdatedLogsArr.length) * 100)
          : state.user.gamification.consistencyScore ?? 100;

      updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          hearts: newHearts,
          maxHearts: newMaxHearts,
          consistencyScore: newConsistency,
          perfectDaysCompleted: runningPerfectDays,
        },
      };
    }

    set((s) => ({
      logs: {
        ...s.logs,
        ...Object.fromEntries(newlySaved.map(({ logKey, log }) => [logKey, log])),
      },
      habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
      ...(updatedUser ? { user: updatedUser } : {}),
    }));

    for (const { logKey, log } of newlySaved) {
      await saveLogToDb(state.currentUser.uid, logKey, log);
    }
    await updateHabitInDb(state.currentUser.uid, updatedHabit);
    if (updatedUser) {
      await saveUserProfileToDb(state.currentUser.uid, updatedUser);
    }

    return newlySaved.length;
  },

  clearJustTrackingDateLog: async (habitId, dateKey) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!state.currentUser || !habit || habit.frequency?.type !== 'JUST_TRACKING') return;

    const logKey = `${habitId}_${dateKey}`;
    const existingLog = state.logs[logKey];
    if (!existingLog) return;

    const updatedLogs = { ...state.logs };
    delete updatedLogs[logKey];

    const updatedHabit = buildHabitWithRecomputedStats(habit, updatedLogs);

    const oldXp = existingLog.xpEarned || 0;
    const currentPerfectDays = state.user?.gamification?.perfectDaysCompleted || [];
    const currentHearts = state.user?.gamification?.hearts ?? 5;
    const maxHearts = state.user?.gamification?.maxHearts ?? 5;

    const { extraBonusXp, updatedPerfectDays } = state.user
      ? checkPerfectDayTransition(
          state.habits,
          updatedLogs,
          dateKey,
          currentPerfectDays,
          currentHearts,
          maxHearts
        )
      : { extraBonusXp: 0, updatedPerfectDays: currentPerfectDays };

    const xpDelta = -oldXp + extraBonusXp;
    let updatedUser: UserProfile | undefined;
    if (state.user) {
      const newTotalXp = Math.max(0, state.user.gamification.totalXp + xpDelta);
      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const newHearts = Math.min(newMaxHearts, state.user.gamification.hearts ?? 5);
      const allUpdatedArr = Object.values(updatedLogs);
      const validCount = allUpdatedArr.filter(
        (l) => l.status === 'COMPLETED' || l.status === 'EXCUSED'
      ).length;
      const newConsistency =
        allUpdatedArr.length > 0 ? Math.round((validCount / allUpdatedArr.length) * 100) : 100;

      updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          hearts: newHearts,
          maxHearts: newMaxHearts,
          consistencyScore: newConsistency,
          perfectDaysCompleted: updatedPerfectDays,
        },
      };
    }

    set((s) => ({
      logs: updatedLogs,
      habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
      ...(updatedUser ? { user: updatedUser } : {}),
    }));

    await deleteLogFromDb(state.currentUser.uid, logKey);
    await updateHabitInDb(state.currentUser.uid, updatedHabit);
    if (updatedUser) {
      await saveUserProfileToDb(state.currentUser.uid, updatedUser);
    }
  },

  skipHabit: async (habitId, dateKey, notes) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!state.currentUser || !habit) return;

    const todayKey = getTodayKey();
    if (dateKey > todayKey || (dateKey < todayKey && habit.frequency?.type !== 'JUST_TRACKING')) {
      throw new Error('Locked dates cannot be skipped.');
    }

    const logKey = `${habitId}_${dateKey}`;
    const existingLog = state.logs[logKey];
    if (existingLog?.status === 'COMPLETED' || existingLog?.isManualLocked) {
      throw new Error('Completed or locked habit logs cannot be skipped.');
    }
    const oldXp = existingLog?.xpEarned || 0;
    const xpDelta = -oldXp;

    const newLog: HabitLog = {
      date: dateKey,
      habitId,
      status: 'SKIPPED',
      notes,
      xpEarned: 0,
      loggedAt: new Date().toISOString(),
    };

    await saveLogToDb(state.currentUser.uid, logKey, newLog);

    const updatedLogs = {
      ...state.logs,
      [logKey]: newLog,
    };

    // Recompute streak and stats after skip
    const { currentStreak, bestStreak, unlockedChallenges } = computeHabitStreaks(
      habit,
      updatedLogs
    );

    const allCompletedLogs = Object.values(updatedLogs).filter(
      (l) => l.habitId === habitId && l.status === 'COMPLETED'
    );

    const timesCompletedThisWeek = allCompletedLogs.filter((l) =>
      isDateInThisWeek(l.date)
    ).length;
    const timesCompletedThisMonth = allCompletedLogs.filter((l) =>
      isDateInThisMonth(l.date)
    ).length;
    const timesCompletedThisYear = allCompletedLogs.filter((l) =>
      isDateInThisYear(l.date)
    ).length;
    const timesCompletedAllTime = allCompletedLogs.length;

    const updatedHabit: Habit = {
      ...habit,
      stats: {
        ...habit.stats,
        currentStreak,
        bestStreak,
        unlockedChallenges,
        timesCompletedAllTime,
        timesCompletedThisYear,
        timesCompletedThisMonth,
        timesCompletedThisWeek,
        totalTrackedDays: Object.values(updatedLogs).filter(
          (l) => l.habitId === habitId
        ).length,
      },
      updatedAt: new Date().toISOString(),
    };

    await updateHabitInDb(state.currentUser.uid, updatedHabit);

    // Revert previously earned XP and rollback perfect day bonus if user is skipping a previously completed habit
    const currentPerfectDays = state.user?.gamification?.perfectDaysCompleted || [];
    const currentHearts = state.user?.gamification?.hearts ?? 5;
    const maxHearts = state.user?.gamification?.maxHearts ?? 5;

    const {
      extraBonusXp,
      updatedPerfectDays,
    } = state.user
      ? checkPerfectDayTransition(
          state.habits,
          updatedLogs,
          dateKey,
          currentPerfectDays,
          currentHearts,
          maxHearts
        )
      : { extraBonusXp: 0, updatedPerfectDays: currentPerfectDays };

    const totalXpDelta = xpDelta + extraBonusXp;
    const perfectDaysChanged = updatedPerfectDays.length !== currentPerfectDays.length ||
      updatedPerfectDays.some((d, i) => d !== currentPerfectDays[i]);

    if (state.user && (totalXpDelta !== 0 || perfectDaysChanged)) {
      const newTotalXp = Math.max(0, state.user.gamification.totalXp + totalXpDelta);
      const lvlInfo = levelFromXp(newTotalXp);
      const newLevel = lvlInfo.level;
      const newLevelTitle = lvlInfo.title;

      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const newHearts = Math.min(newMaxHearts, currentHearts);

      const updatedUser: UserProfile = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: newLevel,
          levelTitle: newLevelTitle,
          hearts: newHearts,
          maxHearts: newMaxHearts,
          perfectDaysCompleted: updatedPerfectDays,
        },
      };

      await saveUserProfileToDb(state.currentUser.uid, updatedUser);
      set((s) => ({ user: updatedUser }));
    }

    set((s) => ({
      logs: {
        ...s.logs,
        [logKey]: newLog,
      },
      habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
    }));
  },

  logMissedHabit: async (habitId, dateKey, reasonType, reasonText) => {
    const state = get();
    const habit = state.habits.find((h) => h.id === habitId);
    if (!state.currentUser || !habit) return;
    if (habit.frequency?.type === 'JUST_TRACKING') return; // Just Tracking habits are never missed or penalized

    // Store-level date gate matching logHabit
    const todayKey = getTodayKey();
    if (dateKey > todayKey) {
      throw new Error(`Future date (${dateKey}) cannot be marked in advance.`);
    }
    if (dateKey < todayKey) {
      throw new Error(`Past date (${dateKey}) is permanently locked at midnight.`);
    }

    const logKey = `${habitId}_${dateKey}`;
    const existingLog = state.logs[logKey];
    if (existingLog?.status === 'COMPLETED' || existingLog?.isManualLocked) {
      throw new Error('Completed or locked habit logs cannot be marked as missed.');
    }
    const oldXp = existingLog?.xpEarned || 0;
    const prevDirectHeartLoss = existingLog?.missedReasonType
      ? MISS_PENALTIES[existingLog.missedReasonType]?.heartsLost || 0
      : 0;

    // Monthly cap check for genuine excuses (max 3 per month per habit)
    const monthKey = dateKey.substring(0, 7);
    const alreadyExcusedSameDay =
      existingLog?.missedReasonType === 'GENUINE_REASON' || existingLog?.status === 'EXCUSED';
    if (reasonType === 'GENUINE_REASON' && !alreadyExcusedSameDay) {
      const usedExcusesThisMonth = getUsedExcusesInMonth(habitId, monthKey, state.logs);
      if (usedExcusesThisMonth >= MISS_PENALTIES.GENUINE_REASON.maxPerMonth) {
        throw new Error('Monthly excuse limit of 3 reached for this habit. Please choose another option.');
      }
    }

    const penaltyConfig = MISS_PENALTIES[reasonType];
    const status: HabitLogStatus =
      reasonType === 'GENUINE_REASON'
        ? 'EXCUSED'
        : reasonType === 'FORGOT_ACCIDENTAL'
        ? 'MISSED'
        : 'FAILED';
    const xpEarned = -penaltyConfig.xpPenalty;
    const directHeartDelta = penaltyConfig.heartsLost - prevDirectHeartLoss;

    const xpDelta = xpEarned - oldXp;

    const newLog: HabitLog = {
      date: dateKey,
      habitId,
      status,
      missedReasonType: reasonType,
      missedReasonText: reasonText,
      notes: reasonText,
      xpEarned,
      loggedAt: new Date().toISOString(),
    };

    const updatedLogs = {
      ...state.logs,
      [logKey]: newLog,
    };

    const updatedHabit = buildHabitWithRecomputedStats(habit, updatedLogs);

    let updatedUser: UserProfile | undefined;
    if (state.user) {
      const currentPerfectDays = state.user.gamification.perfectDaysCompleted || [];
      const currentHearts = state.user.gamification.hearts ?? GAME_RULES.STARTING_HEARTS;
      const maxHearts = state.user.gamification.maxHearts ?? GAME_RULES.STARTING_HEARTS;

      const {
        extraBonusXp,
        bonusHeartHealed,
        updatedPerfectDays,
        justAwarded,
      } = checkPerfectDayTransition(
        state.habits,
        updatedLogs,
        dateKey,
        currentPerfectDays,
        currentHearts,
        maxHearts
      );

      if (justAwarded) {
        confetti({
          particleCount: 100,
          spread: 80,
          origin: { y: 0.5 },
          colors: ['#10B981', '#F59E0B', '#3B82F6', '#EC4899'],
        });
      }

      // Single heart-loss rule per miss: apply delta of direct penalty hearts, plus overflow if XP loss crosses threshold without double-charging
      const netXpDrop = directHeartDelta === 0 ? Math.max(0, -(xpDelta + extraBonusXp)) : 0;
      const { heartsToDeduct: xpHeartLoss, newLossAccumulator } = calculateHeartLossFromXpDrop(
        netXpDrop,
        state.user.gamification.xpLossTowardsHeart || 0
      );
      const totalHeartDeduction = directHeartDelta + xpHeartLoss;
      const newHearts = Math.max(0, Math.round(currentHearts - totalHeartDeduction + bonusHeartHealed));
      const newTotalXp = Math.max(0, state.user.gamification.totalXp + xpDelta + extraBonusXp);

      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);

      const missReasonSummary =
        totalHeartDeduction > 0
          ? `Missed "${habit.name}" (${dateKey})${reasonText ? `: ${reasonText}` : ''}`
          : state.user.gamification.lastHeartLossReason;

      updatedUser = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          hearts: Math.min(newMaxHearts, newHearts),
          maxHearts: newMaxHearts,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          xpLossTowardsHeart: newLossAccumulator,
          perfectDaysCompleted: updatedPerfectDays,
          ...(missReasonSummary ? { lastHeartLossReason: missReasonSummary } : {}),
        },
      };
    }

    const prevLogs = state.logs;
    const prevHabits = state.habits;
    const prevUser = state.user;

    set((s) => ({
      logs: {
        ...s.logs,
        [logKey]: newLog,
      },
      habits: s.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
      ...(updatedUser ? { user: updatedUser } : {}),
    }));

    try {
      await commitHabitLogBatchToDb(state.currentUser.uid, {
        logKey,
        log: newLog,
        habit: updatedHabit,
        ...(updatedUser ? { user: updatedUser } : {}),
      });
    } catch (err) {
      set({ logs: prevLogs, habits: prevHabits, user: prevUser });
      throw err;
    }
  },

  addHabitBreak: async (data) => {
    const { currentUser, habitBreaks } = get();
    // Guard against rapid duplicate submissions
    const isRecentDuplicate = habitBreaks.some(
      (b) =>
        b.name.trim().toLowerCase() === data.name.trim().toLowerCase() &&
        b.categoryId === data.categoryId &&
        Date.now() - new Date(b.createdAt).getTime() < 3000
    );
    if (isRecentDuplicate) {
      return habitBreaks.find(
        (b) =>
          b.name.trim().toLowerCase() === data.name.trim().toLowerCase() &&
          b.categoryId === data.categoryId
      )!;
    }

    const newBreak: HabitBreak = {
      id: `brk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: data.name,
      categoryId: data.categoryId,
      icon: data.icon,
      color: data.color,
      description: data.description,
      templateImage: data.templateImage,
      startedAt: data.startedAt || new Date().toISOString(),
      bestStreakSeconds: 0,
      unlockedMilestones: [],
      relapseHistory: [],
      createdAt: new Date().toISOString(),
    };

    if (currentUser) {
      await addHabitBreakToDb(currentUser.uid, newBreak);
    }
    set((s) => ({
      habitBreaks: s.habitBreaks.some((b) => b.id === newBreak.id) ? s.habitBreaks : [...s.habitBreaks, newBreak],
    }));
    return newBreak;
  },

  relapseHabitBreak: async (id, reason) => {
    const { currentUser, habitBreaks } = get();
    const target = habitBreaks.find((b) => b.id === id);
    if (!target || !currentUser) return;

    const elapsedSeconds = Math.max(
      0,
      Math.floor((Date.now() - new Date(target.startedAt).getTime()) / 1000)
    );
    const bestStreakSeconds = Math.max(target.bestStreakSeconds, elapsedSeconds);

    const updated: HabitBreak = {
      ...target,
      bestStreakSeconds,
      startedAt: new Date().toISOString(),
      relapseHistory: [
        ...target.relapseHistory,
        {
          id: `rel-${Date.now()}`,
          endedAt: new Date().toISOString(),
          durationSeconds: elapsedSeconds,
          reason,
        },
      ],
    };

    await updateHabitBreakInDb(currentUser.uid, updated);
    set((s) => ({
      habitBreaks: s.habitBreaks.map((b) => (b.id === id ? updated : b)),
    }));
  },

  updateHabitBreak: async (updated) => {
    const { currentUser } = get();
    if (currentUser) {
      await updateHabitBreakInDb(currentUser.uid, updated);
    }
    set((s) => ({
      habitBreaks: s.habitBreaks.map((b) => (b.id === updated.id ? updated : b)),
    }));
  },

  deleteHabitBreak: async (id) => {
    const { currentUser } = get();
    if (currentUser) {
      await deleteHabitBreakFromDb(currentUser.uid, id);
    }
    set((s) => ({
      habitBreaks: s.habitBreaks.filter((b) => b.id !== id),
    }));
  },

  addChallenge: async (data) => {
    const { currentUser } = get();
    const todayKey = getTodayKey();
    const requestedStartDate = data.startDate || todayKey;
    // Defense-in-depth: clamp past start date to today to prevent immediate mass penalties
    const startDate = requestedStartDate < todayKey ? todayKey : requestedStartDate;
    const daysCount = Math.max(1, Number(data.targetDays) || 7);
    const endDate = format(addDays(parseISO(startDate), daysCount - 1), 'yyyy-MM-dd');

    const newChallenge: Challenge = {
      id: `chl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: data.name.trim(),
      icon: data.icon || 'flame',
      color: data.color || '#EA2804',
      targetDays: daysCount,
      startDate,
      endDate,
      tasks: data.tasks && data.tasks.length > 0 ? data.tasks : [],
      dayLogs: {},
      status: 'ACTIVE',
      rulesAccepted: true,
      totalXpEarned: 0,
      totalHeartsLost: 0,
      totalHeartsGained: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (currentUser) {
      await addChallengeToDb(currentUser.uid, newChallenge);
    }
    set((s) => ({
      challenges: s.challenges.some((c) => c.id === newChallenge.id)
        ? s.challenges
        : [newChallenge, ...s.challenges],
    }));
    return newChallenge;
  },

  logChallengeDay: async (challengeId, dateKey, completedTaskIds, forceComplete) => {
    const state = get();
    const challenge = state.challenges.find((c) => c.id === challengeId);
    if (!challenge || !state.currentUser) return;

    // Safety guard: cannot log a challenge day before start date or after end date
    if (challenge.startDate && dateKey < challenge.startDate) {
      console.warn(`[Challenges] Cannot log before start date: ${dateKey} < ${challenge.startDate}`);
      return;
    }
    if (challenge.endDate && dateKey > challenge.endDate) {
      console.warn(`[Challenges] Cannot log after end date: ${dateKey} > ${challenge.endDate}`);
      return;
    }

    const existingLogs = challenge.dayLogs || {};
    const prevLog = existingLogs[dateKey];
    const wasAlreadyCompleted = prevLog?.status === 'COMPLETED';

    const hasSubTasks = Array.isArray(challenge.tasks) && challenge.tasks.length > 0;
    const effectiveTaskIds =
      completedTaskIds ??
      (forceComplete && hasSubTasks ? challenge.tasks.map((t) => t.id) : prevLog?.completedTaskIds || []);

    const isAllTasksDone = hasSubTasks
      ? effectiveTaskIds.length >= challenge.tasks.length || Boolean(forceComplete)
      : true;

    if (!isAllTasksDone) {
      // Partial task check-in on a multi-task challenge (or unchecking a task)
      const xpRevert = wasAlreadyCompleted ? 50 : 0;
      const heartRevert = wasAlreadyCompleted ? 1 : 0;

      const partialLog: ChallengeDayLog = {
        date: dateKey,
        status: 'PARTIAL',
        completedTaskIds: effectiveTaskIds,
        xpEarned: 0,
        heartsDelta: 0,
        loggedAt: new Date().toISOString(),
      };
      const updatedChallenge: Challenge = {
        ...challenge,
        dayLogs: {
          ...existingLogs,
          [dateKey]: partialLog,
        },
        status: 'ACTIVE',
        totalXpEarned: Math.max(0, (challenge.totalXpEarned || 0) - xpRevert),
        totalHeartsGained: Math.max(0, (challenge.totalHeartsGained || 0) - heartRevert),
        updatedAt: new Date().toISOString(),
      };
      await updateChallengeInDb(state.currentUser.uid, updatedChallenge);

      if (state.user && (xpRevert > 0 || heartRevert > 0)) {
        const newTotalXp = Math.max(0, (state.user.gamification.totalXp || 0) - xpRevert);
        const lvlInfo = levelFromXp(newTotalXp);
        const newMaxHearts = calculateMaxHearts(newTotalXp);
        const currentHearts = state.user.gamification.hearts ?? GAME_RULES.STARTING_HEARTS;
        const newHearts = Math.max(
          currentHearts <= 0 ? 0 : 1,
          Math.min(newMaxHearts, Math.round(currentHearts - heartRevert))
        );

        const updatedUser: UserProfile = {
          ...state.user,
          gamification: {
            ...state.user.gamification,
            totalXp: newTotalXp,
            level: lvlInfo.level,
            levelTitle: lvlInfo.title,
            hearts: newHearts,
            maxHearts: newMaxHearts,
          },
        };
        await saveUserProfileToDb(state.currentUser.uid, updatedUser);
        set({ user: updatedUser });
      }

      set((s) => ({
        challenges: s.challenges.map((c) => (c.id === challengeId ? updatedChallenge : c)),
      }));
      return;
    }

    // Daily Completion Reward from GAME_RULES
    const dailyXp = GAME_RULES.CHALLENGE_DAILY_XP;
    const dailyHeartHeal = GAME_RULES.CHALLENGE_DAILY_HEART_HEAL;

    const newDayLog: ChallengeDayLog = {
      date: dateKey,
      status: 'COMPLETED',
      completedTaskIds: effectiveTaskIds,
      xpEarned: dailyXp,
      heartsDelta: dailyHeartHeal,
      loggedAt: new Date().toISOString(),
    };

    const nextDayLogs: Record<string, ChallengeDayLog> = {
      ...existingLogs,
      [dateKey]: newDayLog,
    };

    const completedDaysCount = Object.values(nextDayLogs).filter(
      (l) => l.status === 'COMPLETED'
    ).length;

    const isChallengeNowConquered =
      completedDaysCount >= challenge.targetDays && challenge.status !== 'COMPLETED';

    // Full Challenge Victory Bonus from GAME_RULES
    const victoryBonusXp = isChallengeNowConquered
      ? challenge.targetDays * GAME_RULES.CHALLENGE_VICTORY_BONUS_MULTIPLIER
      : 0;
    const victoryHeartHeal = isChallengeNowConquered
      ? GAME_RULES.CHALLENGE_VICTORY_HEART_HEAL
      : 0;

    const xpGain = (wasAlreadyCompleted ? 0 : dailyXp) + victoryBonusXp;
    const heartGain = (wasAlreadyCompleted ? 0 : dailyHeartHeal) + victoryHeartHeal;

    const updatedChallenge: Challenge = {
      ...challenge,
      dayLogs: nextDayLogs,
      status: isChallengeNowConquered || challenge.status === 'COMPLETED' || completedDaysCount >= challenge.targetDays ? 'COMPLETED' : 'ACTIVE',
      completedAt: isChallengeNowConquered
        ? new Date().toISOString()
        : challenge.completedAt,
      totalXpEarned: (challenge.totalXpEarned || 0) + xpGain,
      totalHeartsGained: (challenge.totalHeartsGained || 0) + heartGain,
      updatedAt: new Date().toISOString(),
    };

    await updateChallengeInDb(state.currentUser.uid, updatedChallenge);

    if (state.user && (xpGain > 0 || heartGain > 0)) {
      const newTotalXp = Math.max(0, (state.user.gamification.totalXp || 0) + xpGain);
      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const currentHearts = state.user.gamification.hearts ?? GAME_RULES.STARTING_HEARTS;
      const newHearts = isChallengeNowConquered
        ? newMaxHearts
        : Math.min(newMaxHearts, Math.round(currentHearts + heartGain));

      const updatedUser: UserProfile = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          hearts: newHearts,
          maxHearts: newMaxHearts,
        },
      };

      await saveUserProfileToDb(state.currentUser.uid, updatedUser);
      set({ user: updatedUser });
    }

    confetti({
      particleCount: isChallengeNowConquered ? 120 : 55,
      spread: isChallengeNowConquered ? 90 : 65,
      origin: { y: 0.6 },
    });

    set((s) => ({
      challenges: s.challenges.map((c) => (c.id === challengeId ? updatedChallenge : c)),
    }));
  },

  updateChallenge: async (updated: Challenge) => {
    const { currentUser } = get();
    if (currentUser) {
      await updateChallengeInDb(currentUser.uid, updated);
    }
    set((s) => ({
      challenges: s.challenges.map((c) => (c.id === updated.id ? updated : c)),
    }));
  },

  failChallengeDay: async (challengeId, dateKey) => {
    const state = get();
    const challenge = state.challenges.find((c) => c.id === challengeId);
    if (!challenge || !state.currentUser) return;

    // Safety guard: cannot fail a challenge day before start date or after end date
    if (challenge.startDate && dateKey < challenge.startDate) {
      console.warn(`[Challenges] Cannot fail before start date: ${dateKey} < ${challenge.startDate}`);
      return;
    }
    if (challenge.endDate && dateKey > challenge.endDate) {
      console.warn(`[Challenges] Cannot fail after end date: ${dateKey} > ${challenge.endDate}`);
      return;
    }

    const existingLogs = challenge.dayLogs || {};
    if (existingLogs[dateKey]?.status === 'FAILED') return;

    // 90% HEALTH DEDUCTION PUNISHMENT (strict integer hearts; 0 only when 1 heart remains)
    const currentHearts = Math.max(0, Math.round(state.user?.gamification?.hearts ?? GAME_RULES.STARTING_HEARTS));
    const deductedHearts =
      currentHearts <= 1
        ? currentHearts
        : Math.min(
            currentHearts - 1,
            Math.max(1, Math.floor(currentHearts * (GAME_RULES.CHALLENGE_FAIL_HEALTH_DEDUCTION_PCT / 100)))
          );
    const remainingHearts = Math.max(0, currentHearts - deductedHearts);
    const xpPenalty = GAME_RULES.CHALLENGE_FAIL_XP_PENALTY;

    const failedLog: ChallengeDayLog = {
      date: dateKey,
      status: 'FAILED',
      completedTaskIds: [],
      xpEarned: -xpPenalty,
      heartsDelta: -deductedHearts,
      loggedAt: new Date().toISOString(),
    };

    const nextDayLogs: Record<string, ChallengeDayLog> = {
      ...existingLogs,
      [dateKey]: failedLog,
    };

    const updatedChallenge: Challenge = {
      ...challenge,
      dayLogs: nextDayLogs,
      totalHeartsLost: Number(((challenge.totalHeartsLost || 0) + deductedHearts).toFixed(1)),
      updatedAt: new Date().toISOString(),
    };

    await updateChallengeInDb(state.currentUser.uid, updatedChallenge);

    if (state.user) {
      const newTotalXp = Math.max(0, (state.user.gamification.totalXp || 0) - xpPenalty);
      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);

      const updatedUser: UserProfile = {
        ...state.user,
        gamification: {
          ...state.user.gamification,
          hearts: Math.min(newMaxHearts, remainingHearts),
          maxHearts: newMaxHearts,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          lastHeartLossReason: `Failed hardcore challenge "${challenge.name}" on ${dateKey} (-90% Health)`,
        },
      };

      await saveUserProfileToDb(state.currentUser.uid, updatedUser);
      set({ user: updatedUser });
    }

    set((s) => ({
      challenges: s.challenges.map((c) => (c.id === challengeId ? updatedChallenge : c)),
    }));
  },

  deleteChallenge: async (id) => {
    const { currentUser, challenges, user } = get();
    const challengeToDelete = challenges.find((c) => c.id === id);

    if (currentUser) {
      await deleteChallengeFromDb(currentUser.uid, id);
    }

    let updatedUser = user;
    if (challengeToDelete && user && currentUser) {
      const xpToDeduct = challengeToDelete.totalXpEarned || 0;
      const heartsToDeduct = challengeToDelete.totalHeartsGained || 0;

      if (xpToDeduct > 0 || heartsToDeduct > 0) {
        const newTotalXp = Math.max(0, (user.gamification?.totalXp || 0) - xpToDeduct);
        const lvlInfo = levelFromXp(newTotalXp);
        const newMaxHearts = calculateMaxHearts(newTotalXp);
        const currentHearts = user.gamification?.hearts ?? GAME_RULES.STARTING_HEARTS;
        const newHearts = Math.max(
          currentHearts <= 0 ? 0 : 1,
          Math.min(newMaxHearts, Math.round(currentHearts - heartsToDeduct))
        );

        updatedUser = {
          ...user,
          gamification: {
            ...user.gamification,
            totalXp: newTotalXp,
            level: lvlInfo.level,
            levelTitle: lvlInfo.title,
            maxHearts: newMaxHearts,
            hearts: newHearts,
          },
        };
        await saveUserProfileToDb(currentUser.uid, updatedUser);
      }
    }

    set({
      challenges: challenges.filter((c) => c.id !== id),
      user: updatedUser,
    });
  },

  toggleArchiveChallenge: async (id, forceArchived) => {
    const { currentUser, challenges } = get();
    const target = challenges.find((c) => c.id === id);
    if (!target || !currentUser) return;

    const nextArchived = typeof forceArchived === 'boolean' ? forceArchived : !target.isArchived;
    const updated: Challenge = {
      ...target,
      isArchived: nextArchived,
      updatedAt: new Date().toISOString(),
    };

    await updateChallengeInDb(currentUser.uid, updated);
    set((s) => ({
      challenges: s.challenges.map((c) => (c.id === id ? updated : c)),
    }));
  },

  checkAndEnforceMidnightRollover: async () => {
    if (isMidnightRolloverRunning) return;
    const state = get();
    const { currentUser, user, habits, logs, habitsLoaded, logsLoaded, challengesLoaded } = state;
    // Wait until all initial snapshots have hydrated from server (never run auto-penalties on stale offline cache!)
    const logsMeta = collectionMetaMap.get('logs');
    const habitsMeta = collectionMetaMap.get('habits');
    if (
      !currentUser ||
      !user ||
      !user.isOnboarded ||
      !habitsLoaded ||
      !logsLoaded ||
      !challengesLoaded ||
      logsMeta?.fromCache === true ||
      habitsMeta?.fromCache === true ||
      habits.length === 0
    ) {
      return;
    }

    isMidnightRolloverRunning = true;
    try {
    const today = getTodayKey();
    const todayDate = parseISO(today);
    const lastDeathKey = isoToLocalDateKey(user.gamification?.lastDeathAt);

    // Also scan challenges: any challenge that finished all target days or past its endDate is completed
    let challengesUpdated = false;
    const updatedChallenges = state.challenges.map((c) => {
      if (c.status !== 'COMPLETED' && c.status !== 'FAILED' && !c.isArchived) {
        const completedCount = Object.values(c.dayLogs || {}).filter((l) => l.status === 'COMPLETED').length;
        const target = Math.max(1, c.targetDays || 7);
        const hasPassedEnd = c.endDate ? today > c.endDate : false;
        if (completedCount >= target) {
          challengesUpdated = true;
          const finishedC: Challenge = {
            ...c,
            status: 'COMPLETED',
            completedAt: c.completedAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          updateChallengeInDb(currentUser.uid, finishedC);
          return finishedC;
        } else if (hasPassedEnd) {
          challengesUpdated = true;
          const failedC: Challenge = {
            ...c,
            status: 'FAILED',
            updatedAt: new Date().toISOString(),
          };
          updateChallengeInDb(currentUser.uid, failedC);
          return failedC;
        }
      }
      return c;
    });

    if (challengesUpdated) {
      set({ challenges: updatedChallenges });
    }

    // Scan up to the last 7 past days for missed uncompleted scheduled habits
    const newlyMissedLogs: Record<string, HabitLog> = {};
    const affectedHabitIds = new Set<string>();
    const missedDayIndices = new Set<number>();
    let totalXpLost = 0;

    for (let i = 1; i <= 7; i++) {
      const pastD = addDays(todayDate, -i);
      const pastKey = format(pastD, 'yyyy-MM-dd');

      for (const h of habits) {
        // Skip archived, "Just Tracking", and flexible-period (evaluated at period end below) habits
        if (
          h.isArchived ||
          h.frequency?.type === 'JUST_TRACKING' ||
          h.frequency?.type === 'DAYS_PER_PERIOD'
        ) {
          continue;
        }
        // Never penalize dates before the habit was created/scheduled or before last Sudden Death (using local date keys!)
        const createdKey = isoToLocalDateKey(h.createdAt);
        const effectiveStart = h.schedule?.startDate || createdKey;
        if (effectiveStart && pastKey < effectiveStart) continue;
        if (lastDeathKey && pastKey <= lastDeathKey) continue;
        if (h.schedule?.endDate && pastKey > h.schedule.endDate) continue;

        const isDue = isHabitDueOnDate(h, pastD, logs);
        if (!isDue) continue;

        const logKey = `${h.id}_${pastKey}`;
        const existingLog = logs[logKey] || newlyMissedLogs[logKey];

        // Untouched LESS_THAN (limit) days mean 0 consumed (do not penalize no-log at midnight);
        // only fail if user explicitly logged a value that remained PARTIAL / over limit.
        const isLessThanLimit =
          (h.type === 'NUMERIC' && h.config.numeric?.operator === 'LESS_THAN') ||
          (h.type === 'TIMER' && h.config.timer?.operator === 'LESS_THAN');
        if (isLessThanLimit && !existingLog) {
          continue;
        }

        // If no log exists or it was left incomplete (PARTIAL) when the day ended at midnight:
        if (!existingLog || existingLog.status === 'PARTIAL') {
          const missedLog: HabitLog = {
            date: pastKey,
            habitId: h.id,
            status: 'MISSED',
            missedReasonType: 'FORGOT_ACCIDENTAL',
            missedReasonText: 'Day ended at midnight without completion',
            notes: 'Auto-enforced at midnight',
            xpEarned: -MIDNIGHT_MISSED_HABIT_XP_PENALTY,
            loggedAt: new Date().toISOString(),
          };

          newlyMissedLogs[logKey] = missedLog;
          affectedHabitIds.add(h.id);
          missedDayIndices.add(i);
          totalXpLost += MIDNIGHT_MISSED_HABIT_XP_PENALTY;
        }
      }
    }

    // Evaluate ended periods once for DAYS_PER_PERIOD (e.g. 3x/week) so non-chosen days never trigger false daily penalties
    for (const h of habits) {
      if (h.isArchived || h.frequency?.type !== 'DAYS_PER_PERIOD' || !h.frequency.daysPerPeriod) {
        continue;
      }
      const { targetCount, period } = h.frequency.daysPerPeriod;
      if (period === 'YEAR') continue;
      const prevAnchor = period === 'MONTH' ? subMonths(todayDate, 1) : subWeeks(todayDate, 1);
      const pStart = period === 'MONTH' ? startOfMonth(prevAnchor) : startOfWeek(prevAnchor, { weekStartsOn: 1 });
      const pEnd = period === 'MONTH' ? endOfMonth(prevAnchor) : endOfWeek(prevAnchor, { weekStartsOn: 1 });
      const pStartKey = format(pStart, 'yyyy-MM-dd');
      const pEndKey = format(pEnd, 'yyyy-MM-dd');

      if (pEndKey >= today) continue;
      const createdKey = isoToLocalDateKey(h.createdAt);
      const effectiveStart = h.schedule?.startDate || createdKey;
      // Only enforce ended period if habit started at or before the start of that period & after last death
      if (effectiveStart && effectiveStart > pStartKey) continue;
      if (lastDeathKey && pEndKey <= lastDeathKey) continue;
      if (h.schedule?.endDate && pStartKey > h.schedule.endDate) continue;

      const logKey = `${h.id}_${pEndKey}`;
      if (logs[logKey] || newlyMissedLogs[logKey]) continue;

      const completedInPeriod = Object.values(logs).filter(
        (l) =>
          l.habitId === h.id &&
          (l.status === 'COMPLETED' || l.status === 'EXCUSED') &&
          l.date >= pStartKey &&
          l.date <= pEndKey
      ).length;

      if (completedInPeriod < targetCount) {
        const missedLog: HabitLog = {
          date: pEndKey,
          habitId: h.id,
          status: 'MISSED',
          missedReasonType: 'FORGOT_ACCIDENTAL',
          missedReasonText: `Completed ${completedInPeriod}/${targetCount} target in ended ${period.toLowerCase()}`,
          notes: 'Period shortfall at period end',
          xpEarned: -MIDNIGHT_MISSED_HABIT_XP_PENALTY,
          loggedAt: new Date().toISOString(),
        };
        newlyMissedLogs[logKey] = missedLog;
        affectedHabitIds.add(h.id);
        totalXpLost += MIDNIGHT_MISSED_HABIT_XP_PENALTY;
      }
    }

    if (Object.keys(newlyMissedLogs).length === 0) {
      return;
    }

    const mergedLogs = { ...logs, ...newlyMissedLogs };

    // Update affected habits' streaks and stats
    const updatedAffectedHabits: Habit[] = [];
    const updatedHabits = habits.map((h) => {
      if (!affectedHabitIds.has(h.id)) return h;
      const updatedH = buildHabitWithRecomputedStats(h, mergedLogs);
      updatedAffectedHabits.push(updatedH);
      return updatedH;
    });

    // Cap catch-up penalty on multi-day absence so opening the app after travel never surprises with instant Sudden Death
    const effectiveXpLost =
      missedDayIndices.size > 1
        ? Math.min(totalXpLost, GAME_RULES.MAX_ROLLOVER_CATCHUP_XP_PENALTY)
        : totalXpLost;

    const { heartsToDeduct, newLossAccumulator } = calculateHeartLossFromXpDrop(
      effectiveXpLost,
      user.gamification.xpLossTowardsHeart || 0
    );

    const currentHearts = user.gamification.hearts ?? GAME_RULES.STARTING_HEARTS;
    const rawNewHearts = Math.max(0, currentHearts - heartsToDeduct);
    const newHearts =
      missedDayIndices.size > 1 && currentHearts >= 2 ? Math.max(1, rawNewHearts) : rawNewHearts;
    const newTotalXp = Math.max(0, (user.gamification.totalXp || 0) - effectiveXpLost);
    const lvlInfo = levelFromXp(newTotalXp);
    const newMaxHearts = calculateMaxHearts(newTotalXp);

    const affectedNames = habits
      .filter((h) => affectedHabitIds.has(h.id))
      .map((h) => h.name);
    const midnightReason =
      heartsToDeduct > 0 && affectedNames.length > 0
        ? `Missed scheduled habit(s) at midnight: ${affectedNames.join(', ')}`
        : user.gamification.lastHeartLossReason;

    const updatedUser: UserProfile = {
      ...user,
      gamification: {
        ...user.gamification,
        totalXp: newTotalXp,
        level: lvlInfo.level,
        levelTitle: lvlInfo.title,
        hearts: Math.min(newMaxHearts, newHearts),
        maxHearts: newMaxHearts,
        xpLossTowardsHeart: newLossAccumulator,
        ...(midnightReason ? { lastHeartLossReason: midnightReason } : {}),
      },
    };

    const prevLogs = state.logs;
    const prevHabits = state.habits;
    const prevUser = state.user;

    set({
      logs: mergedLogs,
      habits: updatedHabits,
      user: updatedUser,
    });

    try {
      await commitMidnightRolloverBatchToDb(
        currentUser.uid,
        newlyMissedLogs,
        updatedAffectedHabits,
        updatedUser
      );
    } catch (err) {
      set({ logs: prevLogs, habits: prevHabits, user: prevUser });
      throw err;
    }
    } finally {
      isMidnightRolloverRunning = false;
    }
  },

  recalculateGamificationAudit: async () => {
    const {
      currentUser,
      user,
      habits,
      logs,
      challenges,
      habitsLoaded,
      logsLoaded,
      challengesLoaded,
    } = get();
    const logsMeta = collectionMetaMap.get('logs');
    const habitsMeta = collectionMetaMap.get('habits');
    const challengesMeta = collectionMetaMap.get('challenges');
    if (
      !currentUser ||
      !user ||
      !user.isOnboarded ||
      !user.gamification ||
      !habitsLoaded ||
      !logsLoaded ||
      !challengesLoaded ||
      logsMeta?.fromCache === true ||
      habitsMeta?.fromCache === true ||
      challengesMeta?.fromCache === true
    ) {
      return;
    }

    // 1. Valid active non-Just-Tracking habit IDs
    const validHabitIds = new Set(
      habits.filter((h) => h.frequency?.type !== 'JUST_TRACKING').map((h) => h.id)
    );

    // 2. Sum XP from legitimate logs belonging to active habits
    const validLogs = Object.values(logs).filter((l) => validHabitIds.has(l.habitId));
    const logsXp = validLogs.reduce((sum, l) => sum + (l.xpEarned || 0), 0);

    // 3. Sum XP and hearts from active/completed challenges
    const validChallengesXp = challenges.reduce((sum, c) => sum + (c.totalXpEarned || 0), 0);

    // 4. Welcome base XP
    const baseWelcomeXp = GAME_RULES.WELCOME_XP;

    // 5. Perfect days bonus
    const perfectDays = user.gamification?.perfectDaysCompleted || [];
    const perfectDaysBonusXp = perfectDays.length * GAME_RULES.PERFECT_DAY_XP_BONUS;

    // Computed total legitimate XP
    const calculatedLegitXp = Math.max(0, baseWelcomeXp + logsXp + validChallengesXp + perfectDaysBonusXp);

    // If current user totalXp is inflated compared to legitimate XP (orphaned XP from deleted test habits/challenges)
    if (user.gamification.totalXp > calculatedLegitXp) {
      const newTotalXp = calculatedLegitXp;
      const lvlInfo = levelFromXp(newTotalXp);
      const newMaxHearts = calculateMaxHearts(newTotalXp);
      const currentHearts = user.gamification.hearts ?? GAME_RULES.STARTING_HEARTS;
      const newHearts = Math.max(0, Math.min(newMaxHearts, Math.round(currentHearts)));

      const updatedUser: UserProfile = {
        ...user,
        gamification: {
          ...user.gamification,
          totalXp: newTotalXp,
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          maxHearts: newMaxHearts,
          hearts: newHearts,
        },
      };

      await saveUserProfileToDb(currentUser.uid, updatedUser);
      set({ user: updatedUser });
      console.log(`[Gamification Audit] Successfully synced orphaned XP from ${user.gamification.totalXp} to ${newTotalXp}, hearts to ${newHearts}`);
    }
  },

  setSecurityQuestion: async (question, answer) => {
    const { currentUser, user } = get();
    if (!currentUser || !user) return;
    const normalizedAnswer = answer.trim().toLowerCase();
    const { hash, salt } = await hashSecurityAnswer(normalizedAnswer);
    const trimmedQuestion = question.trim();
    await migrateSecurityAnswerInDb(currentUser.uid, trimmedQuestion, hash, salt);
    set((state) => ({
      user: state.user
        ? {
            ...state.user,
            security: {
              question: trimmedQuestion,
              answerHash: hash,
              salt,
            },
          }
        : null,
    }));
  },

  softResetAccount: async () => {
    if (isSuddenDeathRunning || isResettingAccount) return;
    const {
      currentUser,
      user,
      habits,
      categories,
      habitBreaks,
      challenges,
      habitsLoaded,
      logsLoaded,
      challengesLoaded,
      habitBreaksLoaded,
    } = get();
    if (!currentUser || !user || !user.isOnboarded) return;
    // Wait until Firestore snapshots finish hydrating so we never record empty counts mid-load
    if (!habitsLoaded || !logsLoaded || !challengesLoaded || !habitBreaksLoaded) return;
    // Guard against race conditions: only trigger if hearts <= 0
    if ((user.gamification?.hearts ?? 5) > 0) return;

    // Prevent phantom duplicate empty Sudden Death entries within 30s of an already recorded death
    const lastDeathMs = user.gamification?.lastDeathAt
      ? new Date(user.gamification.lastDeathAt).getTime()
      : 0;
    if (
      lastDeathMs > 0 &&
      Date.now() - lastDeathMs < 30_000 &&
      habits.length === 0 &&
      challenges.length === 0 &&
      habitBreaks.length === 0
    ) {
      return;
    }

    isSuddenDeathRunning = true;
    try {
      const now = new Date().toISOString();
      const xpLost = user.gamification?.totalXp ?? 0;
      const catMap = new Map(categories.map((c) => [c.id, c.name]));

      const wipedHabits = habits.map((h) => ({
        name: h.name,
        categoryName: catMap.get(h.categoryId),
        streakLost: h.stats?.currentStreak || 0,
      }));

      const reason =
        user.gamification?.lastHeartLossReason ||
        'Vitality (Hearts) dropped to 0 due to missed habits or failed challenges.';

      const deathRecord: SuddenDeathRecord = {
        id: `death-${Date.now()}`,
        occurredAt: now,
        reason,
        wipedHabits,
        wipedHabitBreaksCount: habitBreaks.length,
        wipedChallengesCount: challenges.length,
        xpLost,
      };

      const existingHistory = Array.isArray(user.suddenDeathHistory)
        ? user.suddenDeathHistory
        : [];

      const lvlInfo = levelFromXp(0);
      const maxH = calculateMaxHearts(0);
      const updatedUser: UserProfile = {
        ...user,
        isOnboarded: true,
        suddenDeathHistory: [deathRecord, ...existingHistory].slice(0, 50),
        gamification: {
          level: lvlInfo.level,
          levelTitle: lvlInfo.title,
          totalXp: 0,
          consistencyScore: 0,
          hearts: maxH,
          maxHearts: maxH,
          xpLossTowardsHeart: 0,
          perfectDaysCompleted: [],
          lastDeathAt: now,
        },
      };

      await purgeActiveDataForSuddenDeathInDb(currentUser.uid, updatedUser, DEFAULT_CATEGORY);
      set({
        habits: [],
        logs: {},
        categories: [DEFAULT_CATEGORY],
        habitBreaks: [],
        challenges: [],
        user: updatedUser,
      });
    } finally {
      isSuddenDeathRunning = false;
    }
  },

  resetEntireAccount: async () => {
    if (isResettingAccount || isSuddenDeathRunning) return;
    const { currentUser, user } = get();
    if (!currentUser) {
      throw new Error('No signed-in user account found.');
    }
    isResettingAccount = true;
    try {
      const resetAt = new Date().toISOString();
      await resetEntireUserDataInDb(currentUser.uid);

      set({
        habits: [],
        habitsLoaded: true,
        logs: {},
        logsLoaded: true,
        categories: [DEFAULT_CATEGORY],
        habitBreaks: [],
        habitBreaksLoaded: true,
        challenges: [],
        challengesLoaded: true,
        cloudSyncStatus: 'synced',
        user: user
          ? {
              name: '',
              age: 18,
              relationStatus: 'prefer_not_to_say',
              gender: 'other',
              isOnboarded: false,
              lastFactoryResetAt: resetAt,
              suddenDeathHistory: [],
              gamification: {
                level: 1,
                levelTitle: 'Will Habit Initiate',
                totalXp: 0,
                consistencyScore: 0,
                hearts: 5,
                maxHearts: 5,
                xpLossTowardsHeart: 0,
                perfectDaysCompleted: [],
              },
            }
          : null,
      });

      // Completely wipe IndexedDB persistence + local caches so nothing pre-reset can ever linger after update/reload
      await wipeLocalFirestoreAndCaches();
      try {
        localStorage.setItem('hs_applied_factory_reset_at', resetAt);
      } catch {}

      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    } catch (err) {
      isResettingAccount = false;
      throw err;
    }
  },

  clearSuddenDeathHistory: async () => {
    const { currentUser, user } = get();
    if (!currentUser) return;
    await clearSuddenDeathHistoryInDb(currentUser.uid);
    set({
      user: user ? { ...user, suddenDeathHistory: [] } : null,
    });
  },

  resetStore: () => {
    const prevUid = get().currentUser?.uid || '';
    collectionMetaMap.clear();
    try {
      localStorage.removeItem('hs_boot_cache_v1');
      localStorage.removeItem('habitseen_starting_point_date');
      if (prevUid) localStorage.removeItem(`habitseen_starting_point_${prevUid}`);
    } catch {}
    set({
      currentUser: null,
      authLoading: false,
      user: null,
      profileLoading: false,
      profileStatus: 'loading',
      syncError: null,
      cloudSyncStatus: 'synced',
      categories: [DEFAULT_CATEGORY],
      habits: [],
      habitsLoaded: false,
      logs: {},
      logsLoaded: false,
      habitBreaks: [],
      habitBreaksLoaded: false,
      challenges: [],
      challengesLoaded: false,
    });
  },
}));
