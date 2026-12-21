import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FollowEntry, LibraryEntry } from './library';
import type { RatingEntry } from './rating';

const CACHE_PREFIX = 'r8it_cache_v1_';
const PENDING_QUEUE_KEY = 'r8it_pending_mutations_v1';
const API_CACHE_PREFIX = `${CACHE_PREFIX}tmdb_api_`;
let apiCacheWrites = 0;
let pendingQueueTail: Promise<void> = Promise.resolve();

async function withPendingQueueLock<T>(operation: () => Promise<T>): Promise<T> {
  const previous = pendingQueueTail;
  let release: () => void = () => {};
  pendingQueueTail = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

export type PendingMutation =
  | { id: string; kind: 'saveRating'; uid: string; updatedAt: number; payload: RatingEntry }
  | { id: string; kind: 'deleteRating'; uid: string; updatedAt: number; targetKey: string }
  | { id: string; kind: 'setLibrary'; uid: string; updatedAt: number; payload: LibraryEntry }
  | { id: string; kind: 'deleteLibrary'; uid: string; updatedAt: number; itemKey: string }
  | { id: string; kind: 'setFollow'; uid: string; updatedAt: number; payload: FollowEntry }
  | { id: string; kind: 'deleteFollow'; uid: string; updatedAt: number; personId: number };

export type CachedUserSnapshot = {
  ratings: Record<string, RatingEntry>;
  libraryItems: Record<string, LibraryEntry>;
  followedPeople: Record<number, FollowEntry>;
  savedAt: number;
};

export async function loadCachedJson<T>(key: string, maxAgeMs?: number): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value: T; savedAt: number };
    if (maxAgeMs && Date.now() - parsed.savedAt > maxAgeMs) {
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export async function saveCachedJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ value, savedAt: Date.now() }),
    );
    if (key.startsWith('tmdb_api_') && apiCacheWrites++ % 30 === 0) {
      const keys = (await AsyncStorage.getAllKeys()).filter((storedKey) => storedKey.startsWith(API_CACHE_PREFIX));
      if (keys.length > 180) {
        const records = await AsyncStorage.multiGet(keys);
        const oldest = records
          .map(([storedKey, raw]) => {
            try {
              const savedAt = (JSON.parse(raw ?? 'null') as { savedAt?: number } | null)?.savedAt ?? 0;
              return { storedKey, savedAt };
            } catch {
              return { storedKey, savedAt: 0 };
            }
          })
          .sort((a, b) => a.savedAt - b.savedAt)
          .slice(0, keys.length - 150)
          .map(({ storedKey }) => storedKey);
        if (oldest.length) await AsyncStorage.multiRemove(oldest);
      }
    }
  } catch {
    // Non-fatal: app continues with in-memory state.
  }
}

export async function loadUserSnapshot(uid: string): Promise<CachedUserSnapshot | null> {
  return loadCachedJson<CachedUserSnapshot>(`user_${uid}`);
}

export async function saveUserSnapshot(uid: string, snapshot: Omit<CachedUserSnapshot, 'savedAt'>): Promise<void> {
  await saveCachedJson<CachedUserSnapshot>(`user_${uid}`, {
    ...snapshot,
    savedAt: Date.now(),
  });
}

export async function loadPendingMutations(): Promise<PendingMutation[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingMutation[]) : [];
  } catch {
    return [];
  }
}

export async function enqueuePendingMutation(mutation: PendingMutation): Promise<void> {
  await withPendingQueueLock(async () => {
  const existing = await loadPendingMutations();
  // Deduplicate mutations targeting the same logical entity, keeping the newest timestamp.
  const entityKey = (m: PendingMutation): string => {
    switch (m.kind) {
      case 'saveRating':
        return `${m.uid}:rating:${m.payload.targetKey}`;
      case 'deleteRating':
        return `${m.uid}:rating:${m.targetKey}`;
      case 'setLibrary':
        return `${m.uid}:library:${m.payload.itemKey}`;
      case 'deleteLibrary':
        return `${m.uid}:library:${m.itemKey}`;
      case 'setFollow':
        return `${m.uid}:follow:${m.payload.personId}`;
      case 'deleteFollow':
        return `${m.uid}:follow:${m.personId}`;
    }
  };

  const target = entityKey(mutation);
  const filtered = existing.filter((item) => entityKey(item) !== target || item.updatedAt > mutation.updatedAt);
  if (filtered.length === existing.length && existing.some((item) => entityKey(item) === target && item.updatedAt > mutation.updatedAt)) {
    return;
  }
  filtered.push(mutation);
  try {
    await AsyncStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(filtered));
  } catch {
    // Non-fatal.
  }
  });
}

export async function savePendingMutations(mutations: PendingMutation[]): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(mutations));
  } catch {
    // Non-fatal.
  }
}

export async function removePendingMutation(id: string): Promise<void> {
  await withPendingQueueLock(async () => {
    const existing = await loadPendingMutations();
    await savePendingMutations(existing.filter((mutation) => mutation.id !== id));
  });
}
