import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import DetailsPage, { routeFromSearchItem, type DetailRoute } from './DetailsPage';
import PosterCard from './PosterCard';
import RatingModal, { type RatingDraft, type RatingTarget } from './RatingModal';
import { GenreBrowsePage } from './SearchPage';
import { movieLibraryKey, showLibraryKey, useLibrary } from './library';
import { movieRatingKey, showRatingKey } from './rating';
import { computeShowRollup, episodeRatingKey } from './rating';
import {
  buildHomeRecommendations,
  getWatchlistItems,
  type RecommendationShelf,
} from './recommendations';
import {
  displayTitle,
  getTitleLogo,
  imagePath,
  loadDetails,
  loadSeason,
  yearFor,
  type Details,
  type GenreSelection,
  type SearchItem,
} from './search';
import { colors, radius, spacing, typography } from './theme';

type NavRoute = DetailRoute | { kind: 'genre'; genre: GenreSelection };
type ContinueShow = { id: number; title: string; posterPath?: string | null; rated: number; total: number; score: number | null; nextTarget: RatingTarget };

type HomePageProps = {
  isActive?: boolean;
  resetTrigger?: number;
  onSubscreenChange?: (open: boolean) => void;
  onCarouselInteracting?: (interacting: boolean) => void;
  onNavigateToSearch?: () => void;
};

function pickGreeting(name: string): string {
  const hour = new Date().getHours();
  const timeGreeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const prompts = [
    name ? `${timeGreeting}, ${name}` : timeGreeting,
    name ? `What are you feeling today, ${name}?` : 'What are you feeling today?',
    name ? `Ready for your next watch, ${name}?` : 'Ready for your next watch?',
    name ? `What's on the queue, ${name}?` : "What's on the queue tonight?",
    name ? `Pick your next favorite, ${name}` : 'Pick your next favorite',
  ];
  return prompts[Math.floor(Math.random() * prompts.length)];
}

/** Keeps w185 mounted underneath while w500 loads on top so posters never flash black. */
function ProgressivePosterImage({ path }: { path?: string | null }) {
  const [highReady, setHighReady] = useState(false);
  const lowUri = imagePath(path, 'w185');
  const highUri = imagePath(path, 'w500');

  useEffect(() => {
    setHighReady(false);
  }, [path]);

  if (!lowUri) return null;

  return (
    <>
      <Image source={{ uri: lowUri }} resizeMode="cover" style={styles.heroImage} />
      {highUri && highUri !== lowUri ? (
        <Image
          source={{ uri: highUri }}
          resizeMode="cover"
          onLoad={() => setHighReady(true)}
          style={[styles.heroImage, { opacity: highReady ? 1 : 0 }]}
        />
      ) : null}
    </>
  );
}

export default function HomePage({
  isActive = true,
  resetTrigger = 0,
  onSubscreenChange,
  onCarouselInteracting,
  onNavigateToSearch,
}: HomePageProps) {
  const { width } = useWindowDimensions();
  const {
    user,
    ratings,
    libraryItems,
    followedPeople,
    ensureSignedIn,
    getRating,
    saveRating,
    isInWatchlist,
    isWatched,
    toggleWatchlist,
    toggleWatched,
  } = useLibrary();

  const [navStack, setNavStack] = useState<NavRoute[]>([]);
  const [heroItems, setHeroItems] = useState<Details[]>([]);
  const [shelves, setShelves] = useState<RecommendationShelf[]>([]);
  const [hasPersonalizedSeeds, setHasPersonalizedSeeds] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [greetingNonce, setGreetingNonce] = useState(0);
  const [ratingTarget, setRatingTarget] = useState<RatingTarget | null>(null);
  const [ratingDrafts, setRatingDrafts] = useState<RatingDraft[]>([]);
  const [continueShows, setContinueShows] = useState<ContinueShow[]>([]);

  const heroCardWidth = Math.max(240, width - spacing.page * 2);
  const heroCardHeight = Math.round(heroCardWidth * 1.35);
  const watchlistItems = useMemo(() => getWatchlistItems(libraryItems), [libraryItems]);
  const userName = user?.displayName?.trim() || user?.email?.split('@')[0] || '';
  const greetingText = useMemo(() => pickGreeting(userName), [userName, greetingNonce]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem('r8it_rating_drafts_v1').then((raw) => {
      if (!active || !raw) return;
      try { setRatingDrafts(JSON.parse(raw) as RatingDraft[]); } catch { setRatingDrafts([]); }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const persistRatingDraft = (draft: RatingDraft | null, targetKey?: string) => {
    setRatingDrafts((previous) => {
      const key = draft?.target.targetKey ?? targetKey;
      const next = draft ? [...previous.filter((item) => item.target.targetKey !== key), draft] : previous.filter((item) => item.target.targetKey !== key);
      void AsyncStorage.setItem('r8it_rating_drafts_v1', JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const ratingsSignature = useMemo(
    () =>
      Object.values(ratings)
        .map((entry) => `${entry.targetKey}:${entry.score}:${entry.updatedAt}`)
        .sort()
        .join('|'),
    [ratings],
  );

  useEffect(() => {
    let active = true;
    const showIds = Array.from(new Set(Object.values(ratings)
      .map((entry) => entry.mediaType === 'episode' || entry.mediaType === 'season' ? entry.showId : entry.mediaType === 'tv' ? entry.tmdbId : undefined)
      .filter((id): id is number => typeof id === 'number' && id > 0)));
    Promise.all(showIds.map(async (showId) => {
      try {
        const details = await loadDetails({ id: showId, media_type: 'tv' });
        const seasons = (details.seasons ?? []).filter((season) => season.season_number > 0 && season.episode_count > 0).sort((a, b) => a.season_number - b.season_number);
        const seasonResults = await Promise.all(seasons.map(async (season) => ({ season, details: await loadSeason(showId, season.season_number).catch(() => null) })));
        const episodes = seasonResults.flatMap(({ season, details: seasonDetails }) => seasonDetails?.episodes.map((episode) => ({ seasonNumber: season.season_number, episode })) ?? []);
        if (episodes.length === 0) return null;
        const uniqueEpisodes = Array.from(new Map(episodes.map((item) => [`${item.seasonNumber}-${item.episode.episode_number}`, item])).values());
        const next = uniqueEpisodes.find(({ seasonNumber, episode }) => !ratings[episodeRatingKey(showId, seasonNumber, episode.episode_number)]);
        if (!next) return null;
        const rated = uniqueEpisodes.length - uniqueEpisodes.filter(({ seasonNumber, episode }) => !ratings[episodeRatingKey(showId, seasonNumber, episode.episode_number)]).length;
        const showRating = Object.values(ratings).find((entry) => entry.mediaType === 'tv' && entry.tmdbId === showId);
        const isComedy = Boolean(showRating?.isComedy);
        const episodeCode = `S${String(next.seasonNumber).padStart(2, '0')}E${String(next.episode.episode_number).padStart(2, '0')}`;
        return {
          id: showId,
          title: details.name ?? showRating?.title ?? `TV show ${showId}`,
          posterPath: details.poster_path ?? showRating?.posterPath,
          rated,
          total: uniqueEpisodes.length,
          score: computeShowRollup(ratings, showId),
          nextTarget: {
            targetKey: episodeRatingKey(showId, next.seasonNumber, next.episode.episode_number),
            title: next.episode.name,
            subtitle: `${details.name ?? showRating?.title ?? 'Series'} · ${episodeCode}`,
            mediaType: 'episode' as const,
            tmdbId: next.episode.id,
            showId,
            seasonNumber: next.seasonNumber,
            episodeNumber: next.episode.episode_number,
            posterPath: next.episode.still_path ?? details.poster_path,
            genres: details.genres,
          },
        };
      } catch {
        return null;
      }
    })).then((items) => { if (active) setContinueShows(items.filter((item) => item !== null) as ContinueShow[]); });
    return () => { active = false; };
  }, [ratingsSignature]);

  const followedSignature = useMemo(
    () =>
      Object.values(followedPeople)
        .map((entry) => `${entry.personId}:${entry.followedAt}`)
        .sort()
        .join('|'),
    [followedPeople],
  );

  const excludedMediaKeys = useMemo(() => {
    const keys = new Set<string>();
    Object.values(libraryItems).forEach((entry) => {
      if ((entry.watched || entry.inWatchlist) && (entry.mediaType === 'movie' || entry.mediaType === 'tv')) {
        keys.add(`${entry.mediaType}-${entry.tmdbId}`);
      }
    });
    Object.values(ratings).forEach((entry) => {
      if ((entry.mediaType === 'movie' || entry.mediaType === 'tv') && typeof entry.tmdbId === 'number') {
        keys.add(`${entry.mediaType}-${entry.tmdbId}`);
      }
    });
    return keys;
  }, [libraryItems, ratings]);

  const visibleShelves = useMemo(
    () =>
      shelves
        .map((shelf) => ({
          ...shelf,
          items: shelf.items.filter((item) => !excludedMediaKeys.has(`${item.media_type}-${item.id}`)),
        }))
        .filter((shelf) => shelf.items.length > 0),
    [shelves, excludedMediaKeys],
  );

  useEffect(() => {
    if (!resetTrigger) return;
    setNavStack([]);
  }, [resetTrigger]);

  useEffect(() => {
    onSubscreenChange?.(navStack.length > 0);
  }, [navStack.length, onSubscreenChange]);

  useEffect(() => {
    if (!isActive) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navStack.length > 0) {
        setNavStack((stack) => stack.slice(0, -1));
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [isActive, navStack.length]);

  useEffect(() => {
    let active = true;
    if (!refreshing) setLoading(true);
    setError('');
    buildHomeRecommendations(ratings, libraryItems, followedPeople)
      .then((result) => {
        if (!active) return;
        setHeroItems(result.heroItems);
        setHasPersonalizedSeeds(result.hasPersonalizedSeeds);
        setLoading(false);
        setError('');
        setShelves(result.shelves);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setHeroItems([]);
        setShelves([]);
        setError(reason instanceof Error ? reason.message : 'Could not load recommendations.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [ratingsSignature, followedSignature, retryCount]);

  const handleRefresh = () => {
    setRefreshing(true);
    setGreetingNonce((n) => n + 1);
    setRetryCount((n) => n + 1);
  };

  const horizontalTouchProps = {
    horizontal: true,
    nestedScrollEnabled: true,
    showsHorizontalScrollIndicator: false,
    onTouchStart: () => onCarouselInteracting?.(true),
    onTouchEnd: () => onCarouselInteracting?.(false),
    onTouchCancel: () => onCarouselInteracting?.(false),
    onScrollEndDrag: () => onCarouselInteracting?.(false),
    onMomentumScrollEnd: () => onCarouselInteracting?.(false),
  };

  const pushItemDetails = (item: SearchItem) => {
    setNavStack((stack) => [...stack, routeFromSearchItem(item)]);
  };

  const popNav = () => {
    setNavStack((stack) => stack.slice(0, -1));
  };

  const openRating = (target: RatingTarget) => {
    if (!ensureSignedIn()) return;
    setRatingTarget(target);
  };

  if (navStack.length > 0) {
    const currentRoute = navStack[navStack.length - 1];
    if (currentRoute.kind === 'genre') {
      return (
        <GenreBrowsePage
          genre={currentRoute.genre}
          onBack={popNav}
          onSelectItem={pushItemDetails}
        />
      );
    }

    return (
      <DetailsPage
        route={currentRoute}
        canPopToRoot={navStack.length > 1}
        onBack={popNav}
        onCloseAll={() => setNavStack([])}
        onNavigate={(nextRoute) => setNavStack((stack) => [...stack, nextRoute])}
        onSelectGenre={(genre) => setNavStack((stack) => [...stack, { kind: 'genre', genre }])}
      />
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
      >
        <View style={styles.greetingWrap}>
          <Text numberOfLines={2} style={styles.greetingText}>
            {greetingText}
          </Text>
        </View>

        {!loading && !error && heroItems.length > 0 ? (
          <View style={styles.heroSection}>
            <FlatList
              data={heroItems}
              keyExtractor={(item) => `hero-${item.media_type}-${item.id}`}
              {...horizontalTouchProps}
              initialNumToRender={5}
              maxToRenderPerBatch={5}
              windowSize={5}
              contentContainerStyle={styles.heroRow}
              renderItem={({ item }) => {
                const isShow = item.media_type === 'tv';
                const posterPath = item.poster_path ?? item.backdrop_path;
                const year = yearFor(item);
                const genres = (item.genres ?? []).slice(0, 3);
                const libraryKey = isShow ? showLibraryKey(item.id) : movieLibraryKey(item.id);
                const inWatchlist = isInWatchlist(libraryKey);
                const watched = isWatched(libraryKey);
                const userRating = getRating(isShow ? showRatingKey(item.id) : movieRatingKey(item.id));
                const libraryInput = {
                  itemKey: libraryKey,
                  mediaType: (isShow ? 'tv' : 'movie') as 'movie' | 'tv',
                  tmdbId: item.id,
                  title: displayTitle(item),
                  posterPath: item.poster_path ?? null,
                  ...(year ? { year } : {}),
                };

                return (
                  <View
                    style={[styles.heroCardShadow, { width: heroCardWidth, height: heroCardHeight }]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={displayTitle(item)}
                      onPress={() => pushItemDetails(item)}
                      style={({ pressed }) => [styles.heroCard, pressed && styles.pressed]}
                    >
                      <ProgressivePosterImage path={posterPath} />
                      <LinearGradient
                        colors={['rgba(6,14,26,0.08)', 'rgba(6,14,26,0.35)', 'rgba(6,14,26,0.92)']}
                        locations={[0, 0.55, 1]}
                        style={styles.heroGradient}
                      />

                      <View style={styles.heroTopRow}>
                        <Text style={styles.heroTypeLabel}>
                          {[isShow ? 'SERIES' : 'MOVIE', year].filter(Boolean).join(' · ')}
                        </Text>
                        {item.vote_average ? (
                          <View style={styles.heroScore}>
                            <Ionicons name="star" size={11} color={colors.accent} />
                            <Text style={styles.heroScoreText}>{(item.vote_average * 10).toFixed(1).replace(/\.0$/, '')}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.heroFooter}>
                        {getTitleLogo(item) ? (
                          <Image source={{ uri: getTitleLogo(item)!.uri }} resizeMode="contain" style={[styles.heroLogo, { aspectRatio: getTitleLogo(item)!.aspectRatio }]} />
                        ) : (
                          <Text numberOfLines={2} style={styles.heroTitle}>{displayTitle(item)}</Text>
                        )}
                        {genres.length > 0 ? (
                          <View style={styles.genreRow}>
                            {genres.map((genre) => (
                              <View key={genre.id} style={styles.genreChip}>
                                <Text style={styles.genreChipText}>{genre.name}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}

                        <View style={styles.heroActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={watched ? 'Mark unwatched' : 'Mark watched'}
                            onPress={(event) => {
                              event.stopPropagation();
                              void toggleWatched(libraryInput);
                            }}
                            style={[styles.actionBtn, watched && styles.actionBtnActive]}
                          >
                            <Ionicons
                              name={watched ? 'checkmark-circle' : 'checkmark-circle-outline'}
                              size={15}
                              color={watched ? colors.accentInk : colors.text}
                            />
                            <Text style={[styles.actionBtnText, watched && styles.actionBtnTextActive]}>
                              {watched ? 'Watched' : 'Watch'}
                            </Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                            onPress={(event) => {
                              event.stopPropagation();
                              void toggleWatchlist(libraryInput);
                            }}
                            style={[styles.actionBtn, inWatchlist && styles.actionBtnActive]}
                          >
                            <Ionicons
                              name={inWatchlist ? 'bookmark' : 'bookmark-outline'}
                              size={15}
                              color={inWatchlist ? colors.accentInk : colors.text}
                            />
                            <Text style={[styles.actionBtnText, inWatchlist && styles.actionBtnTextActive]}>
                              Watchlist
                            </Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={userRating ? `Rated ${userRating.score}` : 'Rate title'}
                            onPress={(event) => {
                              event.stopPropagation();
                              openRating({
                                targetKey: isShow ? showRatingKey(item.id) : movieRatingKey(item.id),
                                title: displayTitle(item),
                                subtitle: year || undefined,
                                mediaType: isShow ? 'tv' : 'movie',
                                tmdbId: item.id,
                                posterPath: item.poster_path ?? null,
                                genres: item.genres,
                              });
                            }}
                            style={[styles.actionBtn, userRating && styles.actionBtnActive]}
                          >
                            <Ionicons
                              name={userRating ? 'star' : 'star-outline'}
                              size={15}
                              color={userRating ? colors.accentInk : colors.accent}
                            />
                            <Text style={[styles.actionBtnText, userRating && styles.actionBtnTextActive]}>
                              {userRating ? `${userRating.score}` : 'Rate'}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    </Pressable>
                  </View>
                );
              }}
            />
          </View>
        ) : null}

        {continueShows.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionEyebrow}>YOUR SERIES PROGRESS</Text>
            <Text style={styles.sectionTitle}>Continue Rating</Text>
            <View style={styles.continueGrid}>
              {continueShows.map((show) => (
                <Pressable key={`continue-show-${show.id}`} onPress={() => setRatingTarget(show.nextTarget)} style={styles.continueCard}>
                  {show.posterPath ? <Image source={{ uri: imagePath(show.posterPath, 'w342') }} resizeMode="cover" style={styles.continuePoster} /> : <View style={[styles.continuePoster, styles.continuePosterFallback]}><Ionicons name="tv-outline" size={22} color={colors.muted} /></View>}
                  <Text numberOfLines={1} style={styles.continueTitle}>{show.title}</Text>
                  <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min(100, (show.rated / Math.max(1, show.total)) * 100)}%` }]}><LinearGradient colors={[colors.coolText, colors.accent]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.progressGradient} /></View></View>
                  <Text style={styles.continueMeta}>{show.rated}/{show.total} episodes · {show.score === null ? '—' : `${show.score}/100`}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {watchlistItems.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionEyebrow}>YOUR QUEUE</Text>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.sectionTitle}>
              Watchlist
            </Text>
            <FlatList
              data={watchlistItems}
              keyExtractor={(item) => `watchlist-${item.media_type}-${item.id}`}
              renderItem={({ item }) => (
                <PosterCard item={item} onPress={pushItemDetails} style={styles.shelfCard} />
              )}
              contentContainerStyle={styles.shelfRow}
              initialNumToRender={5}
              maxToRenderPerBatch={5}
              windowSize={5}
              removeClippedSubviews
              {...horizontalTouchProps}
            />
          </View>
        ) : null}

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.stateText}>Finding titles for you…</Text>
          </View>
        ) : null}

        {!loading && error ? (
          <View style={styles.notice}>
            <Ionicons name="cloud-offline-outline" size={26} color={colors.accent} />
            <Text style={styles.noticeTitle}>Couldn't load recommendations</Text>
            <Text style={styles.noticeBody}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setRetryCount((count) => count + 1)}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Try Again</Text>
            </Pressable>
          </View>
        ) : null}

        {!loading && !error && heroItems.length === 0 && visibleShelves.length === 0 ? (
          <View style={styles.notice}>
            <Ionicons name="film-outline" size={26} color={colors.accent} />
            <Text style={styles.noticeTitle}>Nothing to show yet</Text>
            <Text style={styles.noticeBody}>Search for movies or shows and rate them to build your feed.</Text>
            {onNavigateToSearch ? (
              <Pressable accessibilityRole="button" onPress={onNavigateToSearch} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Search Titles</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!loading && !error
          ? visibleShelves.map((shelf) => (
              <View key={shelf.id} style={styles.section}>
                <Text style={styles.sectionEyebrow}>{shelf.eyebrow}</Text>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.sectionTitle}>
                  {shelf.title}
                </Text>
                <View style={styles.shelfGrid}>
                  {shelf.items.map((item) => (
                    <PosterCard key={`${shelf.id}-${item.media_type}-${item.id}`} item={item} onPress={pushItemDetails} style={styles.gridCard} />
                  ))}
                </View>
              </View>
            ))
          : null}

        {!loading && !error && !hasPersonalizedSeeds ? (
          <View style={styles.tipCard}>
            <View style={styles.tipHeader}>
              <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
              <Text style={styles.tipTitle}>Personalize your feed</Text>
            </View>
            <Text style={styles.tipBody}>
              Rate movies or shows you've watched, or follow actors and directors, to tailor these recommendations.
            </Text>
            {onNavigateToSearch ? (
              <Pressable accessibilityRole="button" onPress={onNavigateToSearch} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Find Titles to Rate</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <RatingModal
        key={ratingTarget?.targetKey ?? 'rating-closed'}
        target={ratingTarget}
        existing={ratingTarget ? getRating(ratingTarget.targetKey) : undefined}
        onClose={() => setRatingTarget(null)}
        draft={ratingTarget ? ratingDrafts.find((draft) => draft.target.targetKey === ratingTarget.targetKey) : undefined}
        onDraftChange={(draft) => persistRatingDraft(draft, ratingTarget?.targetKey)}
        onSave={(entry) => {
          void saveRating(entry);
          persistRatingDraft(null, entry.targetKey);
          setRatingTarget(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.page + 4, paddingBottom: spacing.section * 2 },
  pressed: { opacity: 0.9 },
  greetingWrap: {
    paddingHorizontal: spacing.page,
    marginBottom: spacing.regular,
  },
  greetingText: {
    color: colors.accent,
    fontFamily: typography.boldFamily,
    fontSize: 13,
    letterSpacing: 0.4,
  },
  heroSection: { marginBottom: spacing.roomy },
  heroRow: { paddingHorizontal: spacing.page, paddingVertical: 6, gap: 12 },
  heroCardShadow: {
    borderRadius: 3,
    backgroundColor: colors.surfaceRaised,
    shadowColor: colors.line,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  heroCard: {
    flex: 1,
    borderRadius: 3,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'space-between',
    padding: spacing.roomy,
  },
  heroImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroGradient: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroTypeLabel: {
    backgroundColor: 'rgba(6,14,26,0.82)',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 9,
    paddingVertical: 4,
    color: colors.warmText,
    fontFamily: typography.labelFamily,
    fontSize: 9,
    letterSpacing: 1,
    overflow: 'hidden',
  },
  heroScore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(6,14,26,0.85)',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  heroScoreText: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 11,
  },
  heroFooter: { gap: 8 },
  heroLogo: {
    height: 52,
    maxWidth: '100%',
    alignSelf: 'flex-start',
  },
  heroTitle: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 24,
  },
  genreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  genreChip: {
    backgroundColor: 'rgba(20,36,58,0.85)',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  genreChipText: {
    color: colors.coolText,
    fontFamily: typography.bodyFamily,
    fontSize: 11,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(12,25,41,0.9)',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  actionBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  actionBtnText: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 12,
  },
  actionBtnTextActive: {
    color: colors.accentInk,
  },
  section: { marginTop: spacing.regular, marginBottom: spacing.roomy },
  continueGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 10, rowGap: spacing.regular, paddingHorizontal: spacing.page },
  continueCard: { width: '31%', gap: 5 },
  continuePoster: { width: '100%', aspectRatio: 0.68, borderRadius: radius.control, backgroundColor: colors.surfaceRaised },
  continuePosterFallback: { alignItems: 'center', justifyContent: 'center' },
  continueTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 12 },
  progressTrack: { height: 4, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, overflow: 'hidden' },
  progressGradient: { flex: 1 },
  continueMeta: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 8 },
  sectionEyebrow: {
    paddingHorizontal: spacing.page,
    color: colors.warmText,
    fontFamily: typography.labelFamily,
    fontSize: typography.caption,
    letterSpacing: 1.2,
  },
  sectionTitle: {
    paddingHorizontal: spacing.page,
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 16,
    marginTop: 2,
    marginBottom: spacing.regular,
  },
  shelfGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 10, rowGap: spacing.regular, paddingHorizontal: spacing.page },
  gridCard: { width: '31%' },
  shelfRow: { paddingHorizontal: spacing.page, gap: 12 },
  shelfCard: { width: 122 },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 12,
  },
  stateText: {
    color: colors.muted,
    fontFamily: typography.bodyFamily,
    fontSize: typography.body,
  },
  notice: {
    marginHorizontal: spacing.page,
    marginTop: spacing.regular,
    padding: spacing.roomy,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    gap: 8,
  },
  noticeTitle: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 16,
    marginTop: 4,
  },
  noticeBody: {
    color: colors.muted,
    fontFamily: typography.bodyFamily,
    fontSize: typography.body,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryButton: {
    marginTop: 8,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  primaryButtonText: {
    color: colors.accentInk,
    fontFamily: typography.boldFamily,
    fontSize: 13,
  },
  tipCard: {
    marginHorizontal: spacing.page,
    marginTop: spacing.regular,
    padding: spacing.roomy,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 8,
  },
  tipHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 15,
  },
  tipBody: {
    color: colors.secondaryText,
    fontFamily: typography.bodyFamily,
    fontSize: 14,
    lineHeight: 20,
  },
  secondaryButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: colors.accent,
    fontFamily: typography.boldFamily,
    fontSize: 12,
  },
});
