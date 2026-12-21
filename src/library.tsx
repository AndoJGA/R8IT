import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { formatFirebaseAuthError, getFirebaseAuth, getFirebaseDb, isFirebaseConfigured } from './firebase';
import type { RatingEntry } from './rating';
import { enqueuePendingMutation, loadPendingMutations, loadUserSnapshot, removePendingMutation, saveUserSnapshot, type PendingMutation } from './offlineCache';
import { colors, radius, spacing, typography } from './theme';

export type FollowPersonInput = {
  personId: number;
  name: string;
  profilePath?: string | null;
  department?: string;
};

export type FollowEntry = {
  personId: number;
  name: string;
  profilePath?: string | null;
  department?: string;
  followedAt: number;
};

export type LibraryMediaType = 'movie' | 'tv' | 'season' | 'episode';

export type LibraryItemInput = {
  itemKey: string;
  mediaType: LibraryMediaType;
  tmdbId: number;
  showId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  title: string;
  subtitle?: string;
  posterPath?: string | null;
  year?: string;
};

export type LibraryEntry = LibraryItemInput & {
  inWatchlist: boolean;
  favorite?: boolean;
  updatedAt: number;
};

export function movieLibraryKey(movieId: number) {
  return `movie-${movieId}`;
}

export function showLibraryKey(showId: number) {
  return `tv-${showId}`;
}

export function episodeLibraryKey(showId: number, seasonNumber: number, episodeNumber: number) {
  return `episode-${showId}-s${seasonNumber}-e${episodeNumber}`;
}

export function seasonLibraryKey(showId: number, seasonNumber: number) {
  return `season-${showId}-s${seasonNumber}`;
}

type LibraryContextValue = {
  user: User | null;
  authLoading: boolean;
  firebaseReady: boolean;
  syncError: string;
  clearSyncError: () => void;
  ensureSignedIn: () => boolean;
  followedPeople: Record<number, FollowEntry>;
  ratings: Record<string, RatingEntry>;
  libraryItems: Record<string, LibraryEntry>;
  isFollowingPerson: (personId: number) => boolean;
  toggleFollowPerson: (person: FollowPersonInput) => Promise<void>;
  getRating: (targetKey: string) => RatingEntry | undefined;
  saveRating: (entry: RatingEntry) => Promise<void>;
  deleteRating: (targetKey: string) => Promise<void>;
  getLibraryItem: (itemKey: string) => LibraryEntry | undefined;
  isInWatchlist: (itemKey: string) => boolean;
  isFavorite: (itemKey: string) => boolean;
  toggleFavorite: (item: LibraryItemInput) => Promise<void>;
  toggleWatchlist: (item: LibraryItemInput) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
};

const LibraryContext = createContext<LibraryContextValue | null>(null);

function clampText(value: string, maxLen: number) {
  return value.trim().slice(0, maxLen);
}

/** Keeps personal auth, follows, ratings, and library state separate from TMDB catalogue data. */
export function LibraryProvider({
  children,
  onNavigateToProfile,
}: {
  children: ReactNode;
  onNavigateToProfile?: () => void;
}) {
  const firebaseReady = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(firebaseReady);
  const [syncError, setSyncError] = useState('');
  const [authPromptVisible, setAuthPromptVisible] = useState(false);

  const [followedPeople, setFollowedPeople] = useState<Record<number, FollowEntry>>({});
  const [ratings, setRatings] = useState<Record<string, RatingEntry>>({});
  const [libraryItems, setLibraryItems] = useState<Record<string, LibraryEntry>>({});
  const flushingRef = useRef(false);
  const hydratedUidRef = useRef<string | null>(null);
  const serverSnapshotCollectionsRef = useRef(new Set<string>());

  useEffect(() => {
    if (!user || hydratedUidRef.current !== user.uid) return;
    void saveUserSnapshot(user.uid, { ratings, libraryItems, followedPeople });
  }, [user?.uid, ratings, libraryItems, followedPeople]);

  useEffect(() => {
    if (!firebaseReady || !user) return;
    let active = true;
    hydratedUidRef.current = null;
    void loadUserSnapshot(user.uid).then((snapshot) => {
      if (!active) return;
      hydratedUidRef.current = user.uid;
      if (!serverSnapshotCollectionsRef.current.has(`${user.uid}:ratings`)) setRatings(snapshot?.ratings ?? {});
      if (!serverSnapshotCollectionsRef.current.has(`${user.uid}:library`)) setLibraryItems(snapshot?.libraryItems ?? {});
      if (!serverSnapshotCollectionsRef.current.has(`${user.uid}:follows`)) setFollowedPeople(snapshot?.followedPeople ?? {});
    });

    const flushQueuedWrites = async (connected: boolean) => {
      if (!active || !connected || flushingRef.current) return;
      flushingRef.current = true;
      try {
        const queued = await loadPendingMutations();
        for (const mutation of queued) {
          if (!active || mutation.uid !== user.uid) continue;
          try {
            const db = getFirebaseDb();
            const versionRef = mutation.kind === 'saveRating'
              ? doc(db, 'users', user.uid, 'ratings', mutation.payload.targetKey)
              : mutation.kind === 'deleteRating'
                ? doc(db, 'users', user.uid, 'ratings', mutation.targetKey)
                : mutation.kind === 'setLibrary'
                  ? doc(db, 'users', user.uid, 'library', mutation.payload.itemKey)
                  : mutation.kind === 'deleteLibrary'
                    ? doc(db, 'users', user.uid, 'library', mutation.itemKey)
                    : mutation.kind === 'setFollow'
                      ? doc(db, 'users', user.uid, 'follows', String(mutation.payload.personId))
                      : doc(db, 'users', user.uid, 'follows', String(mutation.personId));
            const serverSnapshot = await getDoc(versionRef);
            const serverData = serverSnapshot.data() as { updatedAt?: number; followedAt?: number } | undefined;
            const serverVersion = serverData?.updatedAt ?? serverData?.followedAt ?? 0;
            if (serverSnapshot.exists() && serverVersion > mutation.updatedAt) {
              await removePendingMutation(mutation.id);
              continue;
            }
            switch (mutation.kind) {
              case 'saveRating':
                await setDoc(doc(db, 'users', user.uid, 'ratings', mutation.payload.targetKey), mutation.payload);
                break;
              case 'deleteRating':
                await deleteDoc(doc(db, 'users', user.uid, 'ratings', mutation.targetKey));
                break;
              case 'setLibrary':
                await setDoc(doc(db, 'users', user.uid, 'library', mutation.payload.itemKey), mutation.payload);
                break;
              case 'deleteLibrary':
                await deleteDoc(doc(db, 'users', user.uid, 'library', mutation.itemKey));
                break;
              case 'setFollow':
                await setDoc(doc(db, 'users', user.uid, 'follows', String(mutation.payload.personId)), mutation.payload);
                break;
              case 'deleteFollow':
                await deleteDoc(doc(db, 'users', user.uid, 'follows', String(mutation.personId)));
                break;
            }
            await removePendingMutation(mutation.id);
          } catch {
            // Keep the failed mutation queued for the next connectivity event.
            break;
          }
        }
        const remaining = await loadPendingMutations();
        if (!remaining.some((mutation) => mutation.uid === user.uid)) setSyncError('');
      } finally {
        flushingRef.current = false;
      }
    };

    const unsubscribe = NetInfo.addEventListener((state) => {
      void flushQueuedWrites(state.isConnected === true && state.isInternetReachable !== false);
    });
    const retryTimer = setInterval(() => {
      void NetInfo.fetch().then((state) => flushQueuedWrites(state.isConnected === true && state.isInternetReachable !== false));
    }, 30_000);
    void NetInfo.fetch().then((state) => flushQueuedWrites(state.isConnected === true && state.isInternetReachable !== false));
    return () => {
      active = false;
      unsubscribe();
      clearInterval(retryTimer);
    };
  }, [firebaseReady, user?.uid]);

  useEffect(() => {
    if (!firebaseReady) {
      setAuthLoading(false);
      setSyncError('Firebase configuration is missing. Check your local .env file.');
      return;
    }

    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthLoading(false);
        if (!nextUser) {
          setFollowedPeople({});
          setRatings({});
          setLibraryItems({});
        }
      },
      (error) => {
        setAuthLoading(false);
        setSyncError(formatFirebaseAuthError(error));
      },
    );

    return unsubscribe;
  }, [firebaseReady]);

  useEffect(() => {
    if (!firebaseReady || !user) return;

    const db = getFirebaseDb();
    const uid = user.uid;

    const unsubRatings = onSnapshot(
      collection(db, 'users', uid, 'ratings'),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.metadata.fromCache) serverSnapshotCollectionsRef.current.add(`${uid}:ratings`);
        const next: Record<string, RatingEntry> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as RatingEntry;
          next[docSnap.id] = { ...data, targetKey: docSnap.id };
        });
        setRatings(snapshot.metadata.fromCache ? (previous) => ({ ...previous, ...next }) : next);
      },
      (error) => setSyncError(error.message || 'Could not sync ratings.'),
    );

    const unsubFollows = onSnapshot(
      collection(db, 'users', uid, 'follows'),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.metadata.fromCache) serverSnapshotCollectionsRef.current.add(`${uid}:follows`);
        const next: Record<number, FollowEntry> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as FollowEntry;
          if (typeof data.personId === 'number') {
            next[data.personId] = data;
          }
        });
        setFollowedPeople(snapshot.metadata.fromCache ? (previous) => ({ ...previous, ...next }) : next);
      },
      (error) => setSyncError(error.message || 'Could not sync followed people.'),
    );

    const unsubLibrary = onSnapshot(
      collection(db, 'users', uid, 'library'),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.metadata.fromCache) serverSnapshotCollectionsRef.current.add(`${uid}:library`);
        const next: Record<string, LibraryEntry> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LibraryEntry;
          next[docSnap.id] = { ...data, itemKey: docSnap.id };
        });
        setLibraryItems(snapshot.metadata.fromCache ? (previous) => ({ ...previous, ...next }) : next);
      },
      (error) => setSyncError(error.message || 'Could not sync library.'),
    );

    return () => {
      unsubRatings();
      unsubFollows();
      unsubLibrary();
    };
  }, [firebaseReady, user]);

  const requireSignedInUid = (): string | null => {
    if (!firebaseReady) {
      setSyncError('Firebase is not configured yet.');
      return null;
    }
    if (!user) {
      setAuthPromptVisible(true);
      return null;
    }
    return user.uid;
  };

  const ensureSignedIn = () => requireSignedInUid() !== null;

  const performQueuedMutation = async (mutation: PendingMutation, remoteWrite: () => Promise<void>, errorMessage: string, onRejected?: () => void) => {
    await enqueuePendingMutation(mutation);
    try {
      await remoteWrite();
      await removePendingMutation(mutation.id);
      setSyncError('');
    } catch (error) {
      const network = await NetInfo.fetch();
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      const retryableCodes = new Set(['unavailable', 'deadline-exceeded', 'cancelled', 'unknown', 'internal', 'resource-exhausted']);
      if (network.isConnected === true && network.isInternetReachable !== false && code && !retryableCodes.has(code)) {
        await removePendingMutation(mutation.id);
        onRejected?.();
        setSyncError(error instanceof Error ? error.message : errorMessage);
      } else {
        setSyncError(`${error instanceof Error ? error.message : errorMessage} Saved on this device and will sync when online.`);
      }
    }
  };

  const isFollowingPerson = (personId: number) => Boolean(followedPeople[personId]);

  const toggleFollowPerson = async (person: FollowPersonInput) => {
    const uid = requireSignedInUid();
    if (!uid) return;

    const db = getFirebaseDb();
    const ref = doc(db, 'users', uid, 'follows', String(person.personId));
    const updatedAt = Date.now();
    if (followedPeople[person.personId]) {
      setFollowedPeople((previous) => {
        const next = { ...previous };
        delete next[person.personId];
        return next;
      });
      const previous = followedPeople[person.personId];
      await performQueuedMutation({ id: `follow:${person.personId}:${updatedAt}`, kind: 'deleteFollow', uid, personId: Math.trunc(person.personId), updatedAt }, () => deleteDoc(ref), 'Could not update follow status.', () => setFollowedPeople((current) => ({ ...current, [person.personId]: previous })));
    } else {
      const payload: FollowEntry = {
          personId: Math.trunc(person.personId),
          name: clampText(person.name || 'Person', 120),
          followedAt: updatedAt,
          ...(person.profilePath !== undefined ? { profilePath: person.profilePath ? clampText(person.profilePath, 200) : null } : {}),
          ...(person.department ? { department: clampText(person.department, 80) } : {}),
        };
      setFollowedPeople((previous) => ({ ...previous, [payload.personId]: payload }));
      await performQueuedMutation({ id: `follow:${person.personId}:${updatedAt}`, kind: 'setFollow', uid, payload, updatedAt }, () => setDoc(ref, payload), 'Could not update follow status.', () => setFollowedPeople((current) => {
        const next = { ...current };
        delete next[person.personId];
        return next;
      }));
    }
  };

  const getRating = (targetKey: string) => ratings[targetKey];

  const saveRating = async (entry: RatingEntry) => {
    if (entry.mediaType === 'tv' || entry.mediaType === 'season') return;
    const uid = requireSignedInUid();
    if (!uid) return;

    const db = getFirebaseDb();
    const ref = doc(db, 'users', uid, 'ratings', entry.targetKey);
    const payload: RatingEntry = {
      targetKey: clampText(entry.targetKey, 64),
      title: clampText(entry.title || 'Untitled', 200),
      isComedy: Boolean(entry.isComedy),
      traits: entry.traits,
      score: Math.max(0, Math.min(100, Math.round(entry.score * 10) / 10)),
      updatedAt: entry.updatedAt || Date.now(),
      ...(entry.subtitle ? { subtitle: clampText(entry.subtitle, 200) } : {}),
      ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
      ...(typeof entry.tmdbId === 'number' && entry.tmdbId > 0 ? { tmdbId: Math.trunc(entry.tmdbId) } : {}),
      ...(typeof entry.showId === 'number' && entry.showId > 0 ? { showId: Math.trunc(entry.showId) } : {}),
      ...(typeof entry.seasonNumber === 'number' && entry.seasonNumber >= 0
        ? { seasonNumber: Math.trunc(entry.seasonNumber) }
        : {}),
      ...(typeof entry.episodeNumber === 'number' && entry.episodeNumber >= 0
        ? { episodeNumber: Math.trunc(entry.episodeNumber) }
        : {}),
      ...(entry.posterPath !== undefined
        ? { posterPath: entry.posterPath ? clampText(entry.posterPath, 200) : null }
        : {}),
    };

    const previousRating = ratings[payload.targetKey];
    setRatings((previous) => ({ ...previous, [payload.targetKey]: payload }));
    await performQueuedMutation({ id: `rating:${payload.targetKey}:${payload.updatedAt}`, kind: 'saveRating', uid, payload, updatedAt: payload.updatedAt }, () => setDoc(ref, payload), 'Could not save rating.', () => setRatings((current) => {
      const next = { ...current };
      if (previousRating) next[payload.targetKey] = previousRating;
      else delete next[payload.targetKey];
      return next;
    }));
      // A rating clears the watchlist flag while preserving an independent favorite.
      if (
        (entry.mediaType === 'movie' || entry.mediaType === 'episode') &&
        typeof entry.tmdbId === 'number' &&
        entry.tmdbId > 0
      ) {
        const existingLibrary = libraryItems[entry.targetKey];
        if (existingLibrary?.favorite) {
          const nextLibrary: LibraryEntry = {
            itemKey: existingLibrary.itemKey,
            mediaType: existingLibrary.mediaType,
            tmdbId: existingLibrary.tmdbId,
            title: existingLibrary.title,
            inWatchlist: false,
            favorite: true,
            updatedAt: Date.now(),
            ...(existingLibrary.showId !== undefined ? { showId: existingLibrary.showId } : {}),
            ...(existingLibrary.seasonNumber !== undefined ? { seasonNumber: existingLibrary.seasonNumber } : {}),
            ...(existingLibrary.episodeNumber !== undefined ? { episodeNumber: existingLibrary.episodeNumber } : {}),
            ...(existingLibrary.subtitle ? { subtitle: existingLibrary.subtitle } : {}),
            ...(existingLibrary.posterPath !== undefined ? { posterPath: existingLibrary.posterPath } : {}),
            ...(existingLibrary.year ? { year: existingLibrary.year } : {}),
          };
          setLibraryItems((previous) => ({ ...previous, [entry.targetKey]: nextLibrary }));
          await performQueuedMutation({ id: `library:${entry.targetKey}:${nextLibrary.updatedAt}`, kind: 'setLibrary', uid, payload: nextLibrary, updatedAt: nextLibrary.updatedAt }, () => setDoc(doc(db, 'users', uid, 'library', entry.targetKey), nextLibrary), 'Could not update your library.', () => setLibraryItems((previous) => ({ ...previous, [entry.targetKey]: existingLibrary })));
        } else if (existingLibrary?.inWatchlist) {
          setLibraryItems((previous) => {
            const next = { ...previous };
            delete next[entry.targetKey];
            return next;
          });
          const updatedAt = Date.now();
          await performQueuedMutation({ id: `library:${entry.targetKey}:${updatedAt}`, kind: 'deleteLibrary', uid, itemKey: entry.targetKey, updatedAt }, () => deleteDoc(doc(db, 'users', uid, 'library', entry.targetKey)), 'Could not update your library.', () => setLibraryItems((previous) => ({ ...previous, [entry.targetKey]: existingLibrary })));
        }
      }
  };

  const deleteRating = async (targetKey: string) => {
    const uid = requireSignedInUid();
    if (!uid) return;

    const previousRating = ratings[targetKey];
    setRatings((previous) => {
      const next = { ...previous };
      delete next[targetKey];
      return next;
    });
    const updatedAt = Date.now();
    await performQueuedMutation({ id: `rating:${targetKey}:${updatedAt}`, kind: 'deleteRating', uid, targetKey, updatedAt }, () => deleteDoc(doc(getFirebaseDb(), 'users', uid, 'ratings', targetKey)), 'Could not remove rating.', () => {
      if (previousRating) setRatings((current) => ({ ...current, [targetKey]: previousRating }));
    });
  };

  const getLibraryItem = (itemKey: string) => libraryItems[itemKey];
  const isInWatchlist = (itemKey: string) => Boolean(libraryItems[itemKey]?.inWatchlist);
  const isFavorite = (itemKey: string) => Boolean(libraryItems[itemKey]?.favorite);

  const updateLibraryFlags = async (item: LibraryItemInput, nextFlags: { inWatchlist: boolean; favorite: boolean }) => {
    const uid = requireSignedInUid();
    if (!uid) return;

    const db = getFirebaseDb();
    const ref = doc(db, 'users', uid, 'library', item.itemKey);
    const previousItem = libraryItems[item.itemKey];
    const updatedAt = Date.now();
    if (!nextFlags.inWatchlist && !nextFlags.favorite) {
      setLibraryItems((previous) => {
        const next = { ...previous };
        delete next[item.itemKey];
        return next;
      });
      await performQueuedMutation({ id: `library:${item.itemKey}:${updatedAt}`, kind: 'deleteLibrary', uid, itemKey: item.itemKey, updatedAt }, () => deleteDoc(ref), 'Could not update your library.', () => {
        if (previousItem) setLibraryItems((previous) => ({ ...previous, [item.itemKey]: previousItem }));
      });
    } else {
      const payload: LibraryEntry = {
          itemKey: clampText(item.itemKey, 64),
          mediaType: item.mediaType,
          tmdbId: Math.trunc(item.tmdbId),
          title: clampText(item.title || 'Untitled', 200),
          inWatchlist: nextFlags.inWatchlist,
          favorite: nextFlags.favorite,
          updatedAt,
          ...(typeof item.showId === 'number' && item.showId > 0 ? { showId: Math.trunc(item.showId) } : {}),
          ...(typeof item.seasonNumber === 'number' && item.seasonNumber >= 0
            ? { seasonNumber: Math.trunc(item.seasonNumber) }
            : {}),
          ...(typeof item.episodeNumber === 'number' && item.episodeNumber >= 0
            ? { episodeNumber: Math.trunc(item.episodeNumber) }
            : {}),
          ...(item.subtitle ? { subtitle: clampText(item.subtitle, 200) } : {}),
          ...(item.posterPath !== undefined
            ? { posterPath: item.posterPath ? clampText(item.posterPath, 200) : null }
            : {}),
          ...(item.year ? { year: clampText(item.year, 16) } : {}),
      };
      setLibraryItems((previous) => ({ ...previous, [payload.itemKey]: payload }));
      await performQueuedMutation({ id: `library:${payload.itemKey}:${updatedAt}`, kind: 'setLibrary', uid, payload, updatedAt }, () => setDoc(ref, payload), 'Could not update your library.', () => setLibraryItems((previous) => {
        const next = { ...previous };
        if (previousItem) next[item.itemKey] = previousItem;
        else delete next[item.itemKey];
        return next;
      }));
    }
  };

  const toggleWatchlist = async (item: LibraryItemInput) => {
    const current = libraryItems[item.itemKey];
    await updateLibraryFlags(item, {
      inWatchlist: !current?.inWatchlist,
      favorite: Boolean(current?.favorite),
    });
  };

  const toggleFavorite = async (item: LibraryItemInput) => {
    const current = libraryItems[item.itemKey];
    await updateLibraryFlags(item, {
      inWatchlist: Boolean(current?.inWatchlist),
      favorite: !current?.favorite,
    });
  };

  const signInWithEmail = async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    await signInWithEmailAndPassword(auth, email.trim(), password);
    setSyncError('');
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    const auth = getFirebaseAuth();
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = displayName?.trim() ? clampText(displayName, 120) : '';
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName });
    }
    const db = getFirebaseDb();
    await setDoc(doc(db, 'users', credential.user.uid), {
      displayName: cleanName || null,
      updatedAt: Date.now(),
    });
    setSyncError('');
  };

  const resetPassword = async (email: string) => {
    const auth = getFirebaseAuth();
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  };

  const signOutUser = async () => {
    const auth = getFirebaseAuth();
    await signOut(auth);
    setSyncError('');
  };

  return (
    <LibraryContext.Provider
      value={{
        user,
        authLoading,
        firebaseReady,
        syncError,
        clearSyncError: () => setSyncError(''),
        ensureSignedIn,
        followedPeople,
        ratings,
        libraryItems,
        isFollowingPerson,
        toggleFollowPerson,
        getRating,
        saveRating,
        deleteRating,
        getLibraryItem,
        isInWatchlist,
        isFavorite,
        toggleWatchlist,
        toggleFavorite,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        signOutUser,
      }}
    >
      {children}

      <Modal
        visible={authPromptVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAuthPromptVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="person-circle-outline" size={30} color={colors.accent} />
            </View>
            <Text style={styles.modalTitle}>SIGN IN TO SAVE</Text>
            <Text style={styles.modalBody}>
              Sign in or create an account on the Profile tab to save your ratings, watchlist, favorites, and followed people.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAuthPromptVisible(false)}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalSecondaryText}>Not now</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAuthPromptVisible(false);
                  onNavigateToProfile?.();
                }}
                style={styles.modalPrimaryBtn}
              >
                <Text style={styles.modalPrimaryText}>Go to Profile</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used inside LibraryProvider.');
  }
  return ctx;
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,14,26,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.page,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.page,
    alignItems: 'center',
  },
  modalIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 7,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 24, letterSpacing: 0.8 },
  modalBody: {
    color: colors.muted,
    fontFamily: typography.bodyFamily,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' },
  modalSecondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSecondaryText: { color: colors.secondaryText, fontFamily: typography.boldFamily, fontSize: 13 },
  modalPrimaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 13 },
});
