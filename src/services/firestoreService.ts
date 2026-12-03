import {
  doc,
  setDoc,
  collection,
  onSnapshot,
  deleteDoc,
  writeBatch,
  query,
  where,
  getDocs,
  getDocsFromServer,
  getDoc,
  getDocFromServer,
  waitForPendingWrites,
  deleteField,
  updateDoc,
  CollectionReference,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  Category,
  Challenge,
  Habit,
  HabitBreak,
  HabitLog,
  UserProfile,
} from '../types/habit';
import { cleanFirestoreData } from '../utils/firestoreCleaner';
import { GAME_RULES } from '../constants/gamification';

export interface ProfileSnapshotMeta {
  exists: boolean;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface CollectionSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export const getServerUserProfile = async (
  userId: string
): Promise<UserProfile | null> => {
  const ref = doc(db, 'users', userId);
  try {
    const snap = await getDocFromServer(ref);
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch {
    const fallbackSnap = await getDoc(ref);
    return fallbackSnap.exists() ? (fallbackSnap.data() as UserProfile) : null;
  }
};

// 1. User Profile Sync
export const subscribeUserProfile = (
  userId: string,
  onUpdate: (profile: UserProfile | null, meta: ProfileSnapshotMeta) => void,
  onError?: (error: Error) => void,
  onReady?: () => void
) => {
  const ref = doc(db, 'users', userId);
  let hasFired = false;
  const timeoutId = setTimeout(() => {
    if (!hasFired) {
      onReady?.();
    }
  }, 2500);

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      hasFired = true;
      clearTimeout(timeoutId);
      const exists = snap.exists();
      const fromCache = snap.metadata.fromCache;
      const hasPendingWrites = snap.metadata.hasPendingWrites;
      if (exists) {
        onUpdate(snap.data() as UserProfile, { exists: true, fromCache, hasPendingWrites });
      } else if (!fromCache) {
        // Document genuinely doesn't exist on server (not an initial offline cache miss)
        onUpdate(null, { exists: false, fromCache: false, hasPendingWrites });
      } else {
        // Offline cache miss
        onReady?.();
      }
    },
    (error) => {
      clearTimeout(timeoutId);
      console.error('subscribeUserProfile error:', error);
      onError?.(error);
    }
  );
};

export const saveUserProfileToDb = async (
  userId: string,
  profile: Partial<UserProfile>
) => {
  const ref = doc(db, 'users', userId);
  const cleaned = cleanFirestoreData({
    ...profile,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(ref, cleaned, { merge: true });
};

export const clearSuddenDeathHistoryInDb = async (userId: string) => {
  const ref = doc(db, 'users', userId);
  await setDoc(
    ref,
    {
      suddenDeathHistory: [],
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
};

export const clearUserSecurityInDb = async (userId: string) => {
  const ref = doc(db, 'users', userId);
  await updateDoc(ref, {
    security: deleteField(),
    updatedAt: new Date().toISOString(),
  });
};

export const migrateSecurityAnswerInDb = async (
  userId: string,
  question: string,
  answerHash: string,
  salt: string
) => {
  const ref = doc(db, 'users', userId);
  await updateDoc(ref, {
    'security.question': question,
    'security.answerHash': answerHash,
    'security.salt': salt,
    'security.answer': deleteField(),
    updatedAt: new Date().toISOString(),
  });
};

// 2. Categories Sync
export const subscribeCategories = (
  userId: string,
  onUpdate: (categories: Category[], meta?: CollectionSyncMeta) => void,
  onError?: (error: Error) => void
) => {
  const colRef = collection(db, 'users', userId, 'categories');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const list: Category[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as Category);
      });
      onUpdate(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.error('subscribeCategories error:', error);
      onError?.(error);
    }
  );
};

export const addCategoryToDb = async (userId: string, category: Category) => {
  const ref = doc(db, 'users', userId, 'categories', category.id);
  await setDoc(ref, cleanFirestoreData(category));
};

export const updateCategoryInDb = async (userId: string, category: Category) => {
  const ref = doc(db, 'users', userId, 'categories', category.id);
  await setDoc(ref, cleanFirestoreData(category), { merge: true });
};

export const saveCategoriesOrderToDb = async (userId: string, categories: Category[]) => {
  const batch = writeBatch(db);
  categories.forEach((cat, index) => {
    const ref = doc(db, 'users', userId, 'categories', cat.id);
    batch.set(ref, cleanFirestoreData({ ...cat, order: index }), { merge: true });
  });
  await batch.commit();
};

export const deleteCategoryFromDb = async (userId: string, categoryId: string) => {
  const ref = doc(db, 'users', userId, 'categories', categoryId);
  await deleteDoc(ref);
};

// 3. Habits Sync
export const subscribeHabits = (
  userId: string,
  onUpdate: (habits: Habit[], meta?: CollectionSyncMeta) => void,
  onError?: (error: Error) => void
) => {
  const colRef = collection(db, 'users', userId, 'habits');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const list: Habit[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as Habit);
      });
      onUpdate(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.error('subscribeHabits error:', error);
      onError?.(error);
    }
  );
};

export const addHabitToDb = async (userId: string, habit: Habit) => {
  const ref = doc(db, 'users', userId, 'habits', habit.id);
  const cleaned = cleanFirestoreData(habit);
  await setDoc(ref, cleaned);
};

export const updateHabitInDb = async (userId: string, habit: Habit) => {
  const ref = doc(db, 'users', userId, 'habits', habit.id);
  const cleaned = cleanFirestoreData({
    ...habit,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(ref, cleaned);
};

export const deleteHabitLogsFromDb = async (userId: string, habitId: string) => {
  try {
    const colRef = collection(db, 'users', userId, 'logs');
    const q = query(colRef, where('habitId', '==', habitId));
    const snap = await getDocs(q);
    if (!snap.empty) {
      // Chunk in batches of 400 to respect Firestore's 500-operation writeBatch limit
      const docs = snap.docs;
      const CHUNK_SIZE = 400;
      for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
        const chunk = docs.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((docSnap) => {
          batch.delete(docSnap.ref);
        });
        await batch.commit();
      }
    }
  } catch (err) {
    console.error('deleteHabitLogsFromDb error:', err);
    throw err;
  }
};

export const deleteHabitFromDb = async (userId: string, habitId: string) => {
  await deleteHabitLogsFromDb(userId, habitId);
  const ref = doc(db, 'users', userId, 'habits', habitId);
  await deleteDoc(ref);
};

// 4. Daily Logs Sync
export const subscribeLogs = (
  userId: string,
  onUpdate: (logs: Record<string, HabitLog>, meta?: CollectionSyncMeta) => void,
  onError?: (error: Error) => void
) => {
  const colRef = collection(db, 'users', userId, 'logs');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const map: Record<string, HabitLog> = {};
      snap.forEach((d) => {
        map[d.id] = d.data() as HabitLog;
      });
      onUpdate(map, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.error('subscribeLogs error:', error);
      onError?.(error);
    }
  );
};

export const saveLogToDb = async (
  userId: string,
  logKey: string,
  log: HabitLog
) => {
  const ref = doc(db, 'users', userId, 'logs', logKey);
  const cleaned = cleanFirestoreData(log);
  await setDoc(ref, cleaned);
};

export const deleteLogFromDb = async (userId: string, logKey: string) => {
  const ref = doc(db, 'users', userId, 'logs', logKey);
  await deleteDoc(ref);
};

/**
 * Atomically commits a habit log change (upsert or delete), updated habit stats,
 * and optional user profile update in a single Firestore WriteBatch.
 */
export const commitHabitLogBatchToDb = async (
  userId: string,
  params: {
    logKey: string;
    log?: HabitLog;
    deleteLog?: boolean;
    habit?: Habit;
    user?: UserProfile;
  }
) => {
  const batch = writeBatch(db);
  const now = new Date().toISOString();
  const logRef = doc(db, 'users', userId, 'logs', params.logKey);
  if (params.deleteLog) {
    batch.delete(logRef);
  } else if (params.log) {
    batch.set(logRef, cleanFirestoreData(params.log));
  }
  if (params.habit) {
    const habitRef = doc(db, 'users', userId, 'habits', params.habit.id);
    batch.set(habitRef, cleanFirestoreData({ ...params.habit, updatedAt: now }));
  }
  if (params.user) {
    const userRef = doc(db, 'users', userId);
    batch.set(userRef, cleanFirestoreData({ ...params.user, updatedAt: now }), { merge: true });
  }
  await batch.commit();
};

/**
 * Atomically writes all midnight-rollover missed logs, affected habit stats, and user profile penalty.
 */
export const commitMidnightRolloverBatchToDb = async (
  userId: string,
  newlyMissedLogs: Record<string, HabitLog>,
  updatedHabits: Habit[],
  updatedUser: UserProfile
) => {
  const logEntries = Object.entries(newlyMissedLogs);
  const CHUNK_SIZE = 350;
  for (let i = 0; i < logEntries.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    logEntries.slice(i, i + CHUNK_SIZE).forEach(([logKey, mLog]) => {
      batch.set(doc(db, 'users', userId, 'logs', logKey), cleanFirestoreData(mLog));
    });
    await batch.commit();
  }

  const metaBatch = writeBatch(db);
  const now = new Date().toISOString();
  updatedHabits.forEach((h) => {
    metaBatch.set(
      doc(db, 'users', userId, 'habits', h.id),
      cleanFirestoreData({ ...h, updatedAt: now })
    );
  });
  metaBatch.set(
    doc(db, 'users', userId),
    cleanFirestoreData({ ...updatedUser, updatedAt: now }),
    { merge: true }
  );
  await metaBatch.commit();
};

// 5. Timer Habit Break Sync (Sobriety Chronometers)
export const subscribeHabitBreaks = (
  userId: string,
  onUpdate: (breaks: HabitBreak[], meta?: CollectionSyncMeta) => void,
  onError?: (error: Error) => void
) => {
  const colRef = collection(db, 'users', userId, 'habitBreaks');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const list: HabitBreak[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as HabitBreak);
      });
      onUpdate(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.error('subscribeHabitBreaks error:', error);
      onError?.(error);
    }
  );
};

export const addHabitBreakToDb = async (
  userId: string,
  habitBreak: HabitBreak
) => {
  const ref = doc(db, 'users', userId, 'habitBreaks', habitBreak.id);
  const cleaned = cleanFirestoreData(habitBreak);
  await setDoc(ref, cleaned);
};

export const updateHabitBreakInDb = async (
  userId: string,
  habitBreak: HabitBreak
) => {
  const ref = doc(db, 'users', userId, 'habitBreaks', habitBreak.id);
  const cleaned = cleanFirestoreData(habitBreak);
  await setDoc(ref, cleaned);
};

export const deleteHabitBreakFromDb = async (
  userId: string,
  breakId: string
) => {
  const ref = doc(db, 'users', userId, 'habitBreaks', breakId);
  await deleteDoc(ref);
};

// 5.5 Hardcore Challenges Sync
export const subscribeChallenges = (
  userId: string,
  onUpdate: (challenges: Challenge[], meta?: CollectionSyncMeta) => void,
  onError?: (error: Error) => void
) => {
  const colRef = collection(db, 'users', userId, 'challenges');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const list: Challenge[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as Challenge);
      });
      onUpdate(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.error('subscribeChallenges error:', error);
      onError?.(error);
    }
  );
};

export const addChallengeToDb = async (
  userId: string,
  challenge: Challenge
) => {
  const ref = doc(db, 'users', userId, 'challenges', challenge.id);
  const cleaned = cleanFirestoreData(challenge);
  await setDoc(ref, cleaned);
};

export const updateChallengeInDb = async (
  userId: string,
  challenge: Challenge
) => {
  const ref = doc(db, 'users', userId, 'challenges', challenge.id);
  const cleaned = cleanFirestoreData({
    ...challenge,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(ref, cleaned);
};

export const deleteChallengeFromDb = async (
  userId: string,
  challengeId: string
) => {
  const ref = doc(db, 'users', userId, 'challenges', challengeId);
  await deleteDoc(ref);
};

// Helper: Delete entire collection in safe chunks of 400 to respect Firestore 500-operation limit.
// Uses getDocsFromServer when requireServer=true so stale offline cache can never skip server records.
export const deleteCollectionInChunks = async (
  colRef: CollectionReference,
  chunkSize: number = 400,
  requireServer: boolean = false
) => {
  const snap = requireServer ? await getDocsFromServer(colRef) : await getDocs(colRef);
  if (!snap.empty) {
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += chunkSize) {
      const chunk = docs.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
};

// 6. Complete User Data Reset (Fresh Start — Server-Authoritative)
export const resetEntireUserDataInDb = async (userId: string) => {
  // Require server reachability first so Factory Reset never claims success while offline
  const collectionsToWipe = ['habits', 'logs', 'categories', 'habitBreaks', 'challenges'] as const;
  try {
    for (const subCol of collectionsToWipe) {
      await deleteCollectionInChunks(collection(db, 'users', userId, subCol), 400, true);
    }

    // Verify server collections are genuinely empty after batch deletes
    for (const subCol of collectionsToWipe) {
      const remaining = await getDocsFromServer(collection(db, 'users', userId, subCol));
      if (!remaining.empty) {
        await deleteCollectionInChunks(collection(db, 'users', userId, subCol), 400, true);
      }
    }
  } catch (err: any) {
    throw new Error(
      err?.code === 'unavailable' || String(err?.message || '').toLowerCase().includes('offline')
        ? 'Internet connection required to erase all data from Firebase Cloud. Please reconnect and try again.'
        : err?.message || 'Failed to erase data from Firebase Cloud.'
    );
  }

  // Replace user profile document completely (no merge!) so stale Sudden Death logs & security can never linger
  const userRef = doc(db, 'users', userId);
  const resetAt = new Date().toISOString();
  await setDoc(userRef, {
    isOnboarded: false,
    lastFactoryResetAt: resetAt,
    suddenDeathHistory: [],
    gamification: {
      level: 1,
      levelTitle: GAME_RULES.DEFAULT_LEVEL_TITLE,
      totalXp: 0,
      consistencyScore: 0,
      hearts: GAME_RULES.STARTING_HEARTS,
      maxHearts: GAME_RULES.STARTING_HEARTS,
      xpLossTowardsHeart: 0,
      perfectDaysCompleted: [],
    },
    updatedAt: resetAt,
  });

  // Ensure all deletes + reset profile doc have reached Firebase server before wiping local IndexedDB
  await waitForPendingWrites(db);
};

// 7. Sudden Death Purge: wipes active habits, logs, breaks, challenges & custom categories while saving Sudden Death History on UserProfile
export const purgeActiveDataForSuddenDeathInDb = async (
  userId: string,
  updatedUser: UserProfile,
  defaultCategory?: Category
) => {
  const subCols = ['habits', 'logs', 'categories', 'habitBreaks', 'challenges'] as const;
  for (const subCol of subCols) {
    const colRef = collection(db, 'users', userId, subCol);
    try {
      await deleteCollectionInChunks(colRef, 400, true);
    } catch {
      // Fallback to cached docs if offline during sudden death purge
      await deleteCollectionInChunks(colRef, 400, false);
    }
  }

  if (defaultCategory) {
    await setDoc(
      doc(db, 'users', userId, 'categories', defaultCategory.id),
      cleanFirestoreData(defaultCategory)
    );
  }

  await setDoc(
    doc(db, 'users', userId),
    cleanFirestoreData({
      ...updatedUser,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
};

