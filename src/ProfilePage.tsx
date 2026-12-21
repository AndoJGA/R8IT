import Image from './CachedImage';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DetailsPage, { type DetailRoute } from './DetailsPage';
import ImportModal from './ImportModal';
import RatingModal, { type RatingTarget } from './RatingModal';
import { formatFirebaseAuthError } from './firebase';
import { showLibraryKey, useLibrary, type LibraryEntry } from './library';
import { getTraitDefinitions, type RatingEntry, type TraitKey, type TraitScores } from './rating';
import { imagePath, loadDetails } from './search';
import { colors, radius, spacing, typography } from './theme';

type ProfileSection = 'Watchlist' | 'Ratings' | 'Following' | 'Favorites';
type FavoriteCard = { key: string; entry: LibraryEntry; category: 'movie' | 'tv' | 'season' | 'episode'; label: string; entriesToRemove: LibraryEntry[] };

const sections: ProfileSection[] = ['Watchlist', 'Ratings', 'Following', 'Favorites'];

function AuthScreen() {
  const { firebaseReady, signInWithEmail, signUpWithEmail, resetPassword } = useLibrary();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async () => {
    if (!firebaseReady) {
      setError('Firebase configuration is missing in .env.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, displayName);
      }
    } catch (reason: unknown) {
      setError(formatFirebaseAuthError(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!firebaseReady) {
      setError('Firebase configuration is missing in .env.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address above first.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await resetPassword(email);
      setNotice('Password reset email sent. Check your inbox.');
    } catch (reason: unknown) {
      setError(formatFirebaseAuthError(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.authContainer}
    >
      <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.authBadge}>
          <Ionicons name="person-outline" size={28} color={colors.accent} />
        </View>
        <Text style={styles.authKicker}>R8IT · ACCOUNT</Text>
        <Text style={styles.authTitle}>{mode === 'signin' ? 'WELCOME BACK' : 'CREATE ACCOUNT'}</Text>
        <Text style={styles.authSubtitle}>
          Sign in to sync your ratings, watchlist, favorites, and followed people across sessions.
        </Text>

        <View style={styles.modeSwitch}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode('signin');
              setError('');
            }}
            style={[styles.modePill, mode === 'signin' && styles.modePillActive]}
          >
            <Text style={[styles.modeText, mode === 'signin' && styles.modeTextActive]}>Sign In</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode('signup');
              setError('');
            }}
            style={[styles.modePill, mode === 'signup' && styles.modePillActive]}
          >
            <Text style={[styles.modeText, mode === 'signup' && styles.modeTextActive]}>Create Account</Text>
          </Pressable>
        </View>

        <View style={styles.formStack}>
          {mode === 'signup' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>DISPLAY NAME (OPTIONAL)</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                style={styles.input}
              />
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>EMAIL</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>PASSWORD</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={colors.muted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          {mode === 'signin' ? (
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void handleForgotPassword()}
              style={styles.forgotBtn}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.warmText} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {notice ? (
            <View style={styles.noticeBox}>
              <Ionicons name="checkmark-circle-outline" size={16} color={colors.accent} />
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => void handleSubmit()}
            style={({ pressed }) => [styles.submitBtn, (pressed || submitting) && styles.pressed]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.accentInk} />
            ) : (
              <Text style={styles.submitText}>{mode === 'signin' ? 'Sign In' : 'Create Account'}</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function EmptySection({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  return (
    <View style={styles.emptyBox}>
      <Ionicons name={icon} size={28} color={colors.accent} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

function LibraryRow({
  item,
  actionLabel,
  actionIcon,
  onAction,
}: {
  item: LibraryEntry;
  actionLabel: string;
  actionIcon: keyof typeof Ionicons.glyphMap;
  onAction: () => void;
}) {
  const posterUri = imagePath(item.posterPath, 'w185');
  const typeLabel = item.mediaType === 'movie' ? 'MOVIE' : item.mediaType === 'tv' ? 'SHOW' : 'EPISODE';

  return (
    <View style={styles.itemRow}>
      <View style={item.mediaType === 'episode' ? styles.episodeThumb : styles.posterThumb}>
        {posterUri ? (
          <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.fillImage} />
        ) : (
          <Ionicons name="film-outline" size={18} color={colors.muted} />
        )}
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowKicker}>{[typeLabel, item.year].filter(Boolean).join(' · ')}</Text>
        <Text numberOfLines={2} style={styles.rowTitle}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text numberOfLines={1} style={styles.rowSubtitle}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${actionLabel} ${item.title}`}
        onPress={onAction}
        style={({ pressed }) => [styles.rowActionBtn, pressed && styles.pressed]}
      >
        <Ionicons name={actionIcon} size={14} color={colors.accent} />
        <Text style={styles.rowActionText}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

export default function ProfilePage() {
  const {
    user,
    authLoading,
    syncError,
    clearSyncError,
    followedPeople,
    ratings,
    libraryItems,
    toggleFollowPerson,
    toggleWatchlist,
    toggleFavorite,
    saveRating,
    deleteRating,
    signOutUser,
  } = useLibrary();

  const [section, setSection] = useState<ProfileSection>('Watchlist');
  const [signingOut, setSigningOut] = useState(false);
  const [editingRating, setEditingRating] = useState<RatingEntry | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [ratingSort, setRatingSort] = useState<'score' | 'recent' | 'enjoyment' | 'story' | 'visuals' | 'audio' | 'pacing' | 'funny'>('score');
  const [ratingFilter, setRatingFilter] = useState<'titles' | 'movie' | 'tv' | 'season' | 'episode' | 'all'>('titles');
  const [favoriteFilter, setFavoriteFilter] = useState<'all' | 'movie' | 'tv' | 'season' | 'episode'>('all');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showFavoriteFilterMenu, setShowFavoriteFilterMenu] = useState(false);
  const [detailStack, setDetailStack] = useState<DetailRoute[]>([]);
  const [favoriteShowPosters, setFavoriteShowPosters] = useState<Record<number, string | null>>({});

  useEffect(() => {
    if (detailStack.length === 0) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setDetailStack((stack) => stack.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [detailStack.length]);

  useEffect(() => {
    let active = true;
    const showIds = Array.from(new Set([
      ...Object.values(libraryItems).filter((entry) => entry.favorite && entry.mediaType === 'episode' && typeof entry.showId === 'number').map((entry) => entry.showId as number),
      ...Object.values(ratings).filter((entry) => entry.mediaType === 'episode' && typeof entry.showId === 'number').map((entry) => entry.showId as number),
    ])).filter((id) => favoriteShowPosters[id] === undefined);
    if (showIds.length === 0) return;
    Promise.all(showIds.map(async (id) => {
      try { const details = await loadDetails({ id, media_type: 'tv' }); return [id, details.poster_path ?? null] as const; }
      catch { return [id, null] as const; }
    })).then((entries) => { if (active) setFavoriteShowPosters((previous) => ({ ...previous, ...Object.fromEntries(entries) })); });
    return () => { active = false; };
  }, [libraryItems, ratings, favoriteShowPosters]);

  const pushItemRoute = (mediaType: 'movie' | 'tv' | 'person', id: number, name: string, posterPath?: string | null) => {
    const kind = mediaType === 'tv' ? 'show' : mediaType;
    setDetailStack((prev) => [
      ...prev,
      {
        kind,
        item: {
          id,
          media_type: mediaType,
          ...(mediaType === 'movie' ? { title: name } : { name }),
          ...(mediaType === 'person' ? { profile_path: posterPath ?? null } : { poster_path: posterPath ?? null }),
        },
      },
    ]);
  };

  if (authLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const watchlistItems = Object.values(libraryItems)
    .filter((entry) => entry.inWatchlist)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const favoriteItems = Object.values(libraryItems)
    .filter((entry) => entry.favorite)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const favoriteEpisodeGroups = new Map<number, LibraryEntry[]>();
  favoriteItems.forEach((entry) => {
    if (entry.mediaType !== 'episode' || !entry.showId) return;
    const group = favoriteEpisodeGroups.get(entry.showId) ?? [];
    group.push(entry);
    favoriteEpisodeGroups.set(entry.showId, group);
  });

  const favoriteCards: FavoriteCard[] = (() => {
    const cards: FavoriteCard[] = favoriteItems
      .filter((entry) => entry.mediaType === 'movie' || entry.mediaType === 'season')
      .map((entry) => ({
        key: entry.itemKey,
        entry,
        category: entry.mediaType as 'movie' | 'season',
        label: entry.mediaType === 'season' ? `SEASON ${entry.seasonNumber ?? ''}`.trim() : 'MOVIE',
        entriesToRemove: [entry],
      }));
    const showIds = new Set<number>([
      ...favoriteItems.filter((entry) => entry.mediaType === 'tv').map((entry) => entry.tmdbId),
      ...favoriteEpisodeGroups.keys(),
    ]);
    showIds.forEach((showId) => {
      const showFavorite = favoriteItems.find((entry) => entry.mediaType === 'tv' && entry.tmdbId === showId);
      const episodes = favoriteEpisodeGroups.get(showId) ?? [];
      if (favoriteFilter === 'episode' && episodes.length === 0) return;
      const sample = showFavorite ?? episodes[0];
      if (!sample) return;
      const ratedShow = Object.values(ratings).find((entry) => entry.mediaType === 'tv' && entry.tmdbId === showId);
      const entry: LibraryEntry = {
        itemKey: showFavorite?.itemKey ?? `favorite-tv-${showId}`,
        mediaType: 'tv',
        tmdbId: showId,
        title: showFavorite?.title ?? sample.subtitle?.split(' · ')[0] ?? sample.title,
        posterPath: showFavorite?.posterPath ?? libraryItems[showLibraryKey(showId)]?.posterPath ?? ratedShow?.posterPath ?? favoriteShowPosters[showId] ?? sample.posterPath,
        inWatchlist: false,
        favorite: true,
        updatedAt: Math.max(showFavorite?.updatedAt ?? 0, ...episodes.map((episode) => episode.updatedAt)),
      };
      cards.push({
        key: `favorite-show-${showId}`,
        entry,
        category: favoriteFilter === 'episode' ? 'episode' : 'tv',
        label: episodes.length > 0 ? `${favoriteFilter === 'episode' ? 'EPISODES' : 'SHOW'} · ${episodes.length}` : 'SHOW',
        entriesToRemove: [...(showFavorite ? [showFavorite] : []), ...episodes],
      });
    });
    return cards.filter((card) => favoriteFilter === 'all' || card.category === favoriteFilter);
  })();

  const openFavorite = (item: LibraryEntry) => {
    if (item.mediaType === 'movie') {
      pushItemRoute('movie', item.tmdbId, item.title, item.posterPath);
    } else if (item.mediaType === 'tv') {
      pushItemRoute('tv', item.tmdbId, item.title, item.posterPath);
    } else if (item.mediaType === 'season' && item.showId && typeof item.seasonNumber === 'number') {
      setDetailStack((prev) => [...prev, {
        kind: 'season',
        showId: item.showId!,
        showTitle: item.title,
        season: {
          id: item.tmdbId,
          season_number: item.seasonNumber!,
          name: item.subtitle ?? `Season ${item.seasonNumber}`,
          poster_path: item.posterPath,
          episode_count: 1,
        },
      }]);
    } else if (item.mediaType === 'episode' && item.showId && typeof item.seasonNumber === 'number' && typeof item.episodeNumber === 'number') {
      const showTitle = item.subtitle?.split(' · ')[0] ?? item.title;
      setDetailStack((prev) => [...prev, {
        kind: 'episode',
        showId: item.showId!,
        showTitle,
        seasonNumber: item.seasonNumber!,
        episode: { id: item.tmdbId, name: item.title, episode_number: item.episodeNumber!, season_number: item.seasonNumber, still_path: item.posterPath },
      }]);
    }
  };

  const sortLabels: Record<typeof ratingSort, string> = {
    score: 'Overall',
    recent: 'Recent',
    enjoyment: 'Enjoyment',
    story: 'Story',
    visuals: 'Visuals',
    audio: 'Audio',
    pacing: 'Pacing',
    funny: 'Funny',
  };

  const filterLabels: Record<typeof ratingFilter, string> = {
    titles: 'Movies & Shows',
    movie: 'Movies',
    tv: 'Shows',
    season: 'Seasons',
    episode: 'Episodes',
    all: 'All Types',
  };

  // Group episode ratings under their parent TV show so rated shows always appear
  // in Ratings even when only 1 episode has been rated.
  const groupedShowRatings: RatingEntry[] = [];
  const episodeGroups = new Map<number, RatingEntry[]>();
  const rawRatings = Object.values(ratings);

  rawRatings.forEach((entry) => {
    if (entry.mediaType === 'episode' && typeof entry.showId === 'number' && entry.showId > 0) {
      const list = episodeGroups.get(entry.showId) ?? [];
      list.push(entry);
      episodeGroups.set(entry.showId, list);
    }
  });

  episodeGroups.forEach((episodes, showId) => {
    const avgScore = Math.round((episodes.reduce((sum, e) => sum + e.score, 0) / episodes.length) * 10) / 10;
    const traitKeys: TraitKey[] = ['enjoyment', 'funny', 'story', 'visuals', 'audio', 'pacing'];
    const avgTraits: TraitScores = {};
    traitKeys.forEach((key) => {
      const vals = episodes.map((e) => e.traits[key]).filter((v): v is number => typeof v === 'number');
      if (vals.length > 0) {
        avgTraits[key] = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100;
      }
    });
    const latest = episodes.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b));
    const explicitShow = rawRatings.find((entry) => entry.mediaType === 'tv' && entry.tmdbId === showId);
    groupedShowRatings.push({
      ...(explicitShow ?? {} as RatingEntry),
      targetKey: explicitShow?.targetKey ?? `tv-${showId}`,
      title: explicitShow?.title ?? latest.title,
      subtitle: `${episodes.length} episode${episodes.length === 1 ? '' : 's'} rated`,
      mediaType: 'tv',
      tmdbId: showId,
      showId,
      posterPath: explicitShow?.posterPath ?? favoriteShowPosters[showId] ?? latest.posterPath ?? null,
      isComedy: explicitShow?.isComedy ?? latest.isComedy,
      traits: explicitShow?.traits ?? avgTraits,
      score: explicitShow?.score ?? avgScore,
      updatedAt: Math.max(explicitShow?.updatedAt ?? 0, latest.updatedAt),
    });
  });

  const episodeShowIds = new Set(episodeGroups.keys());
  const showRatings = [
    ...groupedShowRatings,
    ...rawRatings.filter((entry) => entry.mediaType === 'tv' && entry.tmdbId && !episodeShowIds.has(entry.tmdbId)),
  ];
  const movieRatings = rawRatings.filter((entry) => entry.mediaType === 'movie');
  const seasonRatings = rawRatings.filter((entry) => entry.mediaType === 'season');
  const episodeGroupRatings = groupedShowRatings;
  const combinedRatings = [...movieRatings, ...showRatings, ...seasonRatings];

  const ratingEntries = combinedRatings
    .filter((entry) => {
      if (ratingFilter === 'titles') return entry.mediaType === 'movie' || entry.mediaType === 'tv';
      if (ratingFilter === 'all') return true;
      if (ratingFilter === 'episode') return episodeGroupRatings.some((group) => group.targetKey === entry.targetKey);
      return entry.mediaType === ratingFilter;
    })
    .sort((a, b) => {
      if (ratingSort === 'recent') return b.updatedAt - a.updatedAt;
      if (ratingSort === 'score') return b.score - a.score;
      return (b.traits[ratingSort] ?? -1) - (a.traits[ratingSort] ?? -1);
    });
  const followedList = Object.values(followedPeople).sort((a, b) => b.followedAt - a.followedAt);

  const editingTarget: RatingTarget | null = editingRating
    ? {
        targetKey: editingRating.targetKey,
        title: editingRating.title,
        subtitle: editingRating.subtitle,
        mediaType: editingRating.mediaType,
        tmdbId: editingRating.tmdbId,
        showId: editingRating.showId,
        seasonNumber: editingRating.seasonNumber,
        episodeNumber: editingRating.episodeNumber,
        posterPath: editingRating.posterPath,
        genres: editingRating.isComedy ? [{ id: 35, name: 'Comedy' }] : [],
      }
    : null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <View style={styles.page}>
      <View style={styles.profileHeader}>
        <View style={styles.avatarCircle}>
          <Ionicons name="person" size={24} color={colors.accent} />
        </View>
        <View style={styles.profileIdentity}>
          <Text numberOfLines={1} style={styles.profileName}>
            {user.displayName || user.email?.split('@')[0] || 'R8IT Member'}
          </Text>
          {user.email ? (
            <Text numberOfLines={1} style={styles.profileEmail}>
              {user.email}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setImportOpen(true)}
          style={({ pressed }) => [styles.signOutBtn, pressed && styles.pressed]}
        >
          <Ionicons name="cloud-upload-outline" size={16} color={colors.accent} />
          <Text style={styles.signOutText}>Import</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => void handleSignOut()}
          style={({ pressed }) => [styles.signOutBtn, (pressed || signingOut) && styles.pressed]}
        >
          <Ionicons name="log-out-outline" size={16} color={colors.secondaryText} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
      </View>

      {syncError ? (
        <Pressable accessibilityRole="button" onPress={clearSyncError} style={styles.syncBanner}>
          <Ionicons name="alert-circle-outline" size={15} color={colors.warmText} />
          <Text numberOfLines={2} style={styles.syncBannerText}>
            {syncError}
          </Text>
          <Ionicons name="close" size={14} color={colors.muted} />
        </Pressable>
      ) : null}

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{watchlistItems.length}</Text>
          <Text style={styles.statLabel}>WATCHLIST</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{ratingEntries.length}</Text>
          <Text style={styles.statLabel}>RATED</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{followedList.length}</Text>
          <Text style={styles.statLabel}>FOLLOWING</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        nestedScrollEnabled
        style={styles.tabScroll}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabRow}
      >
        {sections.map((entry) => {
          const active = section === entry;
          return (
            <Pressable
              key={entry}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setSection(entry)}
              style={[styles.tabPill, active && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{entry}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {section === 'Watchlist' ? (
          watchlistItems.length === 0 ? (
            <EmptySection
              icon="bookmark-outline"
              title="Watchlist is empty"
              body="Tap Watchlist on any movie or show detail screen to save it here."
            />
          ) : (
            <View style={styles.posterGrid}>
              {watchlistItems.map((item) => {
                const uri = imagePath(item.posterPath, 'w185');
                return (
                  <View key={item.itemKey} style={styles.gridCell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.title}
                      onPress={() => {
                        const mediaType = item.mediaType === 'movie' ? 'movie' : 'tv';
                        const targetId = item.mediaType === 'movie' || item.mediaType === 'tv' ? item.tmdbId : (item.showId ?? item.tmdbId);
                        pushItemRoute(mediaType, targetId, item.title, item.posterPath);
                      }}
                      style={({ pressed }) => [styles.gridPoster, pressed && styles.pressed]}
                    >
                      {uri ? (
                        <Image source={{ uri }} resizeMode="cover" style={styles.fillImage} />
                      ) : (
                        <View style={styles.gridPlaceholder}>
                          <Ionicons name="film-outline" size={20} color={colors.muted} />
                        </View>
                      )}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.title} from watchlist`}
                      onPress={() => void toggleWatchlist(item)}
                      style={styles.bookmarkOverlay}
                    >
                      <Ionicons name="bookmark" size={12} color={colors.accent} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )
        ) : null}

        {section === 'Ratings' ? (
          <>
            <View style={styles.controlsRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setShowSortMenu((v) => !v);
                  setShowFilterMenu(false);
                }}
                style={[styles.controlBtn, showSortMenu && styles.controlBtnActive]}
              >
                <Ionicons name="swap-vertical-outline" size={14} color={colors.accent} />
                <Text style={styles.controlBtnText}>Sort: {sortLabels[ratingSort]}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setShowFilterMenu((v) => !v);
                  setShowSortMenu(false);
                }}
                style={[styles.controlBtn, showFilterMenu && styles.controlBtnActive]}
              >
                <Ionicons name="filter-outline" size={14} color={colors.accent} />
                <Text style={styles.controlBtnText}>Filter: {filterLabels[ratingFilter]}</Text>
              </Pressable>
            </View>

            {showSortMenu ? (
              <View style={styles.menuWrap}>
                {(Object.keys(sortLabels) as (keyof typeof sortLabels)[]).map((key) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    onPress={() => {
                      setRatingSort(key);
                      setShowSortMenu(false);
                    }}
                    style={[styles.menuChip, ratingSort === key && styles.menuChipActive]}
                  >
                    <Text style={[styles.menuChipText, ratingSort === key && styles.menuChipTextActive]}>
                      {sortLabels[key]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {showFilterMenu ? (
              <View style={styles.menuWrap}>
                {(Object.keys(filterLabels) as (keyof typeof filterLabels)[]).map((key) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    onPress={() => {
                      setRatingFilter(key);
                      setShowFilterMenu(false);
                    }}
                    style={[styles.menuChip, ratingFilter === key && styles.menuChipActive]}
                  >
                    <Text style={[styles.menuChipText, ratingFilter === key && styles.menuChipTextActive]}>
                      {filterLabels[key]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {ratingEntries.length === 0 ? (
              <EmptySection
                icon="star-outline"
                title="No matching ratings"
                body="Try changing the filter or rate a movie or show to see it here."
              />
            ) : (
              <View style={styles.posterGrid}>
                {ratingEntries.map((entry) => {
                  const uri = imagePath(entry.posterPath, 'w185');
                  const overallText = entry.score.toFixed(1).replace(/\.0$/, '');
                  const isTraitSort = ratingSort !== 'score' && ratingSort !== 'recent';
                  const traitRaw = isTraitSort ? entry.traits[ratingSort] : undefined;
                  const traitText =
                    typeof traitRaw === 'number' ? (traitRaw * 10).toFixed(1).replace(/\.0$/, '') : null;
                  const displayScore = traitText ? `${overallText}(${traitText})` : overallText;
                  const episodeCount = entry.subtitle?.match(/(\d+) episodes? rated/i)?.[1];
                  const typeLabel = entry.mediaType === 'movie'
                    ? 'MOVIE'
                    : entry.mediaType === 'season'
                      ? `SEASON ${entry.seasonNumber ?? ''}`.trim()
                      : entry.mediaType === 'episode'
                        ? `EP ${entry.episodeNumber ?? ''}`.trim()
                        : episodeCount
                          ? `SHOW · ${episodeCount} EPS`
                          : 'SHOW';
                  return (
                    <View key={entry.targetKey} style={styles.gridCell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${entry.title}, rated ${displayScore}`}
                        onPress={() => {
                          if (entry.mediaType === 'movie' && entry.tmdbId) {
                            pushItemRoute('movie', entry.tmdbId, entry.title, entry.posterPath);
                          } else if (entry.showId || entry.tmdbId) {
                            pushItemRoute('tv', entry.showId ?? entry.tmdbId!, entry.title, entry.posterPath);
                          } else {
                            setEditingRating(entry);
                          }
                        }}
                        style={({ pressed }) => [styles.gridPoster, pressed && styles.pressed]}
                      >
                        {uri ? (
                          <Image source={{ uri }} resizeMode="cover" style={styles.fillImage} />
                        ) : (
                          <View style={styles.gridPlaceholder}>
                            <Ionicons name="star-outline" size={20} color={colors.muted} />
                          </View>
                        )}
                        <View style={styles.gridScoreBadge}>
                          <Text style={styles.gridScoreText}>{displayScore}</Text>
                        </View>
                        <View style={styles.typeBadge}><Text style={styles.typeBadgeText}>{typeLabel}</Text></View>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {section === 'Following' ? (
          followedList.length === 0 ? (
            <EmptySection
              icon="people-outline"
              title="Not following anyone yet"
              body="Tap Follow on any actor or director detail page to keep track of them."
            />
          ) : (
            <View style={styles.posterGrid}>
              {followedList.map((person) => {
                const avatarUri = imagePath(person.profilePath, 'w185');
                return (
                  <View key={person.personId} style={styles.gridCell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={person.name}
                      onPress={() => pushItemRoute('person', person.personId, person.name, person.profilePath)}
                      style={({ pressed }) => [styles.gridPoster, pressed && styles.pressed]}
                    >
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} resizeMode="cover" style={styles.fillImage} />
                      ) : (
                        <View style={styles.gridPlaceholder}>
                          <Ionicons name="person-outline" size={20} color={colors.muted} />
                        </View>
                      )}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Unfollow ${person.name}`}
                      onPress={() => void toggleFollowPerson(person)}
                      style={styles.bookmarkOverlay}
                    >
                      <Ionicons name="checkmark" size={12} color={colors.accent} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )
        ) : null}

        {section === 'Favorites' ? (
          favoriteCards.length === 0 ? (
            <EmptySection icon="heart-outline" title="No favorites yet" body="Favorite a movie, show, season, or episode from its detail screen." />
          ) : (
            <>
              <View style={styles.controlsRow}>
                <Pressable accessibilityRole="button" onPress={() => setShowFavoriteFilterMenu((value) => !value)} style={[styles.controlBtn, showFavoriteFilterMenu && styles.controlBtnActive]}>
                  <Ionicons name="filter-outline" size={14} color={colors.accent} />
                  <Text style={styles.controlBtnText}>Filter: {favoriteFilter === 'all' ? 'All Types' : favoriteFilter === 'tv' ? 'Shows' : `${favoriteFilter[0].toUpperCase()}${favoriteFilter.slice(1)}s`}</Text>
                </Pressable>
              </View>
              {showFavoriteFilterMenu ? (
                <View style={styles.menuWrap}>
                  {(['all', 'movie', 'tv', 'season', 'episode'] as const).map((filter) => {
                    const label = filter === 'all' ? 'All Types' : filter === 'tv' ? 'Shows' : `${filter[0].toUpperCase()}${filter.slice(1)}s`;
                    return <Pressable key={filter} accessibilityRole="button" onPress={() => { setFavoriteFilter(filter); setShowFavoriteFilterMenu(false); }} style={[styles.menuChip, favoriteFilter === filter && styles.menuChipActive]}><Text style={[styles.menuChipText, favoriteFilter === filter && styles.menuChipTextActive]}>{label}</Text></Pressable>;
                  })}
                </View>
              ) : null}
              <View style={styles.posterGrid}>
              {favoriteCards.map((card) => {
                const item = card.entry;
                const uri = imagePath(item.posterPath, 'w185');
                return (
                  <View key={card.key} style={styles.gridCell}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.title}`} onPress={() => openFavorite(item)} style={({ pressed }) => [styles.gridPoster, pressed && styles.pressed]}>
                      {uri ? <Image source={{ uri }} resizeMode="cover" style={styles.fillImage} /> : <View style={styles.gridPlaceholder}><Ionicons name="heart-outline" size={20} color={colors.muted} /></View>}
                      <View style={styles.typeBadge}><Text style={styles.typeBadgeText}>{card.label}</Text></View>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title} from favorites`} onPress={() => card.entriesToRemove.forEach((favorite) => void toggleFavorite(favorite))} style={styles.bookmarkOverlay}>
                      <Ionicons name="heart" size={12} color={colors.accent} />
                    </Pressable>
                  </View>
                );
              })}
              </View>
            </>
          )
        ) : null}
      </ScrollView>

      {detailStack.length > 0 ? (
        <View style={StyleSheet.absoluteFill}>
          <DetailsPage
            route={detailStack[detailStack.length - 1]}
            canPopToRoot={detailStack.length > 1}
            onBack={() => setDetailStack((prev) => prev.slice(0, -1))}
            onCloseAll={() => setDetailStack([])}
            onNavigate={(route) => setDetailStack((prev) => [...prev, route])}
            onSelectGenre={() => setDetailStack([])}
          />
        </View>
      ) : null}

      <ImportModal visible={importOpen} onClose={() => setImportOpen(false)} />

      <RatingModal
        target={editingTarget}
        existing={editingRating ?? undefined}
        onClose={() => setEditingRating(null)}
        onSave={(entry) => void saveRating(entry)}
        onDelete={(targetKey) => void deleteRating(targetKey)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  authContainer: { flex: 1, backgroundColor: colors.background },
  authScroll: { padding: spacing.page, paddingTop: 32, paddingBottom: 36 },
  authBadge: {
    width: 60,
    height: 60,
    borderRadius: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  authKicker: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1.2 },
  authTitle: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 36, marginTop: 6, letterSpacing: 0.8 },
  authSubtitle: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 13, lineHeight: 19, marginTop: 6 },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 4,
    marginTop: 22,
  },
  modePill: { flex: 1, height: 36, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  modePillActive: { backgroundColor: colors.accent },
  modeText: { color: colors.muted, fontFamily: typography.boldFamily, fontSize: 12 },
  modeTextActive: { color: colors.accentInk },
  formStack: { marginTop: 18, gap: 14 },
  fieldGroup: { gap: 6 },
  fieldLabel: { color: colors.secondaryText, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 0.9 },
  input: {
    height: 46,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 14,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
  },
  forgotText: {
    color: colors.accent,
    fontFamily: typography.boldFamily,
    fontSize: 12,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 7,
    backgroundColor: 'rgba(216,190,131,0.12)',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  noticeText: {
    flex: 1,
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 13,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  errorText: { flex: 1, color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 12 },
  submitBtn: {
    height: 48,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 14 },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: 14,
    paddingBottom: 12,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 7,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileIdentity: { flex: 1, minWidth: 0 },
  profileName: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 17 },
  profileEmail: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, marginTop: 2 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  signOutText: { color: colors.secondaryText, fontFamily: typography.boldFamily, fontSize: 11 },
  syncBanner: {
    marginHorizontal: spacing.page,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncBannerText: { flex: 1, color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 11 },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.page, marginBottom: 12 },
  statCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  statNumber: { color: colors.accent, fontFamily: typography.displayFamily, fontSize: 22, lineHeight: 24 },
  statLabel: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 7, letterSpacing: 0.7, marginTop: 2 },
  tabScroll: { height: 42, flex: 0, flexGrow: 0, flexShrink: 0 },
  tabRow: { paddingHorizontal: spacing.page, gap: 7, alignItems: 'center' },
  tabPill: {
    paddingHorizontal: 14,
    height: 31,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontFamily: typography.modernBodyFamily, fontSize: 11 },
  tabTextActive: { color: colors.accentInk, fontFamily: typography.modernBoldFamily },
  listContent: { padding: spacing.page, paddingBottom: 28 },
  listStack: { gap: 10 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  posterThumb: {
    width: 48,
    aspectRatio: 0.68,
    borderRadius: 5,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeThumb: {
    width: 72,
    aspectRatio: 16 / 9,
    borderRadius: 5,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatar: {
    width: 48,
    height: 48,
    borderRadius: 7,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillImage: { width: '100%', height: '100%' },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowKicker: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: 8, letterSpacing: 0.8 },
  rowTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 14 },
  rowSubtitle: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11 },
  rowActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowActionText: { color: colors.accent, fontFamily: typography.boldFamily, fontSize: 11 },
  deleteText: { color: colors.muted, fontFamily: typography.boldFamily, fontSize: 11 },
  ratingCard: {
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 10,
  },
  ratingTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scoreBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  scoreBadgeValue: { color: colors.accent, fontFamily: typography.displayFamily, fontSize: 22, lineHeight: 24 },
  scoreBadgeMax: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 8 },
  traitSummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  traitChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
  },
  traitChipText: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 10 },
  ratingActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  emptyBox: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  emptyTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 16, marginTop: 12 },
  emptyBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  pressed: { opacity: 0.78 },
  posterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  gridCell: {
    width: '23%',
    position: 'relative',
  },
  gridPoster: {
    width: '100%',
    aspectRatio: 0.68,
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  gridPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkOverlay: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: 'rgba(6,14,26,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridScoreBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: 'rgba(6,14,26,0.88)',
  },
  typeBadge: { position: 'absolute', left: 4, bottom: 4, paddingHorizontal: 5, paddingVertical: 3, borderRadius: 5, backgroundColor: 'rgba(6,14,26,0.9)' },
  typeBadgeText: { color: colors.secondaryText, fontFamily: typography.labelFamily, fontSize: 7, letterSpacing: 0.3 },
  gridScoreText: {
    color: colors.accent,
    fontFamily: typography.boldFamily,
    fontSize: 9,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  controlBtn: {
    flex: 1,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  controlBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.navActive,
  },
  controlBtnText: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 11,
  },
  menuWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  menuChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  menuChipActive: {
    backgroundColor: colors.navActive,
    borderColor: colors.accent,
  },
  menuChipText: {
    color: colors.muted,
    fontFamily: typography.boldFamily,
    fontSize: 11,
  },
  menuChipTextActive: {
    color: colors.accent,
  },
});
