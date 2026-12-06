import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DetailsPage, { routeFromSearchItem, type DetailRoute } from './DetailsPage';
import PosterCard from './PosterCard';
import {
  DISCOVERY_GENRES,
  loadGenreItems,
  loadTrending,
  searchTitles,
  type Category,
  type GenreSelection,
  type SearchItem,
} from './search';
import { colors, radius, spacing, typography } from './theme';

type NavRoute = DetailRoute | { kind: 'genre'; genre: GenreSelection };

type SearchPageProps = {
  isActive?: boolean;
  onSubscreenChange?: (open: boolean) => void;
  onCarouselInteracting?: (interacting: boolean) => void;
};

const categories: Category[] = ['All', 'Movies', 'Shows', 'People'];
const genreMediaCategories: Category[] = ['All', 'Movies', 'Shows'];

const genreIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  action: 'flame-outline',
  comedy: 'happy-outline',
  drama: 'heart-outline',
  scifi: 'planet-outline',
  crime: 'shield-outline',
  mystery: 'eye-outline',
  animation: 'color-palette-outline',
  documentary: 'videocam-outline',
  family: 'people-outline',
};

function filterByCategory(items: SearchItem[], category: Category) {
  return items.filter((item) => {
    if (category === 'Movies') return item.media_type === 'movie';
    if (category === 'Shows') return item.media_type === 'tv';
    if (category === 'People') return item.media_type === 'person';
    return true;
  });
}

function GenreBrowsePage({
  genre,
  onBack,
  onSelectItem,
}: {
  genre: GenreSelection;
  onBack: () => void;
  onSelectItem: (item: SearchItem) => void;
}) {
  const [items, setItems] = useState<SearchItem[]>([]);
  const [filter, setFilter] = useState<Category>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setItems([]);
    setFilter('All');
    loadGenreItems(genre)
      .then((results) => {
        if (active) setItems(results);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load this genre.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [genre, retryCount]);

  const visibleItems = genre.mediaType === 'all' ? filterByCategory(items, filter) : items;
  const eyebrow =
    genre.mediaType === 'all'
      ? 'BROWSE MOVIES & SHOWS'
      : `BROWSE ${genre.mediaType === 'movie' ? 'MOVIES' : 'SHOWS'}`;

  return (
    <View style={styles.genrePage}>
      <View style={styles.genreHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.genreBack}>
          <Ionicons name="chevron-back" size={21} color={colors.text} />
        </Pressable>
        <View style={styles.genreTitleWrap}>
          <Text style={styles.genreEyebrow}>{eyebrow}</Text>
          <Text numberOfLines={1} style={styles.genreTitle}>
            {genre.name}
          </Text>
        </View>
      </View>

      {genre.mediaType === 'all' && !loading && !error && items.length > 0 ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          style={styles.categoryScroll}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
        >
          {genreMediaCategories.map((entry) => {
            const active = filter === entry;
            return (
              <Pressable
                key={entry}
                onPress={() => setFilter(entry)}
                style={[styles.categoryPill, active && styles.categoryPillActive]}
              >
                <Text style={[styles.categoryText, active && styles.categoryTextActive]}>{entry}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {loading ? <ActivityIndicator size="large" color={colors.accent} style={styles.loader} /> : null}

      {!loading && error ? (
        <View style={styles.notice}>
          <Ionicons name="cloud-offline-outline" size={28} color={colors.accent} />
          <Text style={styles.noticeTitle}>Can’t load genre</Text>
          <Text style={styles.noticeBody}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => setRetryCount((count) => count + 1)} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !error && visibleItems.length === 0 ? (
        <View style={styles.notice}>
          <Ionicons name="film-outline" size={28} color={colors.accent} />
          <Text style={styles.noticeTitle}>No titles found</Text>
          <Text style={styles.noticeBody}>Try another category or genre.</Text>
        </View>
      ) : null}

      {!loading && !error && visibleItems.length > 0 ? (
        <ScrollView contentContainerStyle={styles.genreResults} showsVerticalScrollIndicator={false}>
          <View style={styles.grid}>
            {visibleItems.map((item) => (
              <PosterCard key={`${item.media_type}-${item.id}`} item={item} onPress={onSelectItem} />
            ))}
          </View>
          <Text style={styles.attribution}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

export default function SearchPage({
  isActive = true,
  onSubscreenChange,
  onCarouselInteracting,
}: SearchPageProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('All');
  const [items, setItems] = useState<SearchItem[]>([]);
  const [trending, setTrending] = useState<SearchItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState('');
  const [trendingRetry, setTrendingRetry] = useState(0);
  const [navStack, setNavStack] = useState<NavRoute[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
    setTrendingLoading(true);
    setTrendingError('');
    loadTrending()
      .then((results) => {
        if (active) setTrending(results);
      })
      .catch((reason: unknown) => {
        if (active) {
          setTrending([]);
          setTrendingError(reason instanceof Error ? reason.message : 'Could not load trending titles.');
        }
      })
      .finally(() => {
        if (active) setTrendingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [trendingRetry]);

  useEffect(() => {
    let active = true;
    const trimmed = query.trim();
    if (!trimmed) {
      setItems([]);
      setLoading(false);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      searchTitles(trimmed)
        .then((results) => {
          if (active) setItems(results);
        })
        .catch((reason: unknown) => {
          if (active) {
            setItems([]);
            setError(reason instanceof Error ? reason.message : 'Could not load titles.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const pushItemDetails = (item: SearchItem) => {
    setNavStack((stack) => [...stack, routeFromSearchItem(item)]);
  };

  const popNav = () => {
    setNavStack((stack) => stack.slice(0, -1));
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

  const isSearching = query.trim().length > 0;
  const activeItems = isSearching ? items : trending;
  const activeLoading = isSearching ? loading : trendingLoading;
  const activeError = isSearching ? error : trendingError;
  const visibleItems = filterByCategory(activeItems, category);
  const heading = isSearching ? 'SEARCH RESULTS' : 'TRENDING THIS WEEK';

  return (
    <View style={styles.page}>
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={23} color={colors.accent} />
        <TextInput
          accessibilityLabel="Search movies, shows, actors, and directors"
          value={query}
          onChangeText={setQuery}
          placeholder="Movies, shows, people…"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoCorrect={false}
          style={styles.input}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={19} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        {...horizontalTouchProps}
        style={styles.categoryScroll}
        contentContainerStyle={styles.categoryRow}
      >
        {categories.map((item) => {
          const active = category === item;
          return (
            <Pressable
              key={item}
              onPress={() => setCategory(item)}
              style={[styles.categoryPill, active && styles.categoryPillActive]}
            >
              <Text style={[styles.categoryText, active && styles.categoryTextActive]}>{item}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!isSearching ? (
        <View style={styles.discoveryGenres}>
          <Text style={styles.genreRailLabel}>BROWSE BY GENRE</Text>
          <ScrollView {...horizontalTouchProps} contentContainerStyle={styles.genreChipRow}>
            {DISCOVERY_GENRES.map((genre) => (
              <Pressable
                key={genre.name}
                accessibilityRole="button"
                accessibilityLabel={genre.name}
                onPress={() => setNavStack((stack) => [...stack, { kind: 'genre', genre }])}
                style={({ pressed }) => [styles.genreIconButton, pressed && styles.pressed]}
              >
                <Ionicons
                  name={genreIcons[genre.iconKey ?? ''] ?? 'film-outline'}
                  size={21}
                  color={colors.accent}
                />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.resultsHeading}>
        <Text style={styles.resultsLabel}>{heading}</Text>
        {!activeLoading && !activeError && visibleItems.length > 0 ? (
          <Text style={styles.resultsCount}>{visibleItems.length} PICKS</Text>
        ) : null}
      </View>

      <ScrollView style={styles.resultsScroll} contentContainerStyle={styles.resultsContent} showsVerticalScrollIndicator={false}>
        {activeLoading ? <ActivityIndicator size="large" color={colors.accent} style={styles.loader} /> : null}
        {!activeLoading && activeError ? (
          <View style={styles.notice}>
            <Ionicons name="cloud-offline-outline" size={28} color={colors.accent} />
            <Text style={styles.noticeTitle}>Can’t load titles</Text>
            <Text style={styles.noticeBody}>{activeError}</Text>
            {!isSearching ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setTrendingRetry((count) => count + 1)}
                style={styles.retryButton}
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {!activeLoading && !activeError && visibleItems.length === 0 ? (
          <View style={styles.notice}>
            <Ionicons name="search-outline" size={28} color={colors.accent} />
            <Text style={styles.noticeTitle}>{isSearching ? 'No matches found' : 'Nothing trending in this category'}</Text>
            <Text style={styles.noticeBody}>
              {isSearching ? 'Try a different title or choose another category.' : 'Try switching to All or search directly.'}
            </Text>
          </View>
        ) : null}
        {!activeLoading && !activeError && visibleItems.length > 0 ? (
          <View style={styles.grid}>
            {visibleItems.map((item) => (
              <PosterCard key={`${item.media_type}-${item.id}`} item={item} onPress={pushItemDetails} />
            ))}
          </View>
        ) : null}
        <Text style={styles.attribution}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  searchBox: {
    marginHorizontal: spacing.page,
    marginTop: 10,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
  },
  input: { flex: 1, minWidth: 0, color: colors.text, fontFamily: typography.bodyFamily, fontSize: 14, paddingVertical: 0 },
  categoryScroll: { height: 40, flex: 0, flexGrow: 0, flexShrink: 0 },
  categoryRow: { paddingHorizontal: spacing.page, paddingTop: 5, paddingBottom: 2, gap: 6 },
  categoryPill: {
    paddingHorizontal: 12,
    height: 29,
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  categoryPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  categoryText: { color: colors.muted, fontFamily: typography.modernBodyFamily, fontSize: 10 },
  categoryTextActive: { color: colors.accentInk, fontFamily: typography.modernBoldFamily },
  discoveryGenres: { paddingTop: 8, paddingBottom: 4 },
  genreRailLabel: {
    paddingHorizontal: spacing.page,
    color: colors.muted,
    fontFamily: typography.modernLabelFamily,
    fontSize: 9,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  genreChipRow: { paddingHorizontal: spacing.page, gap: 10 },
  genreIconButton: {
    width: 50,
    height: 50,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultsHeading: {
    paddingHorizontal: spacing.page,
    paddingTop: 10,
    paddingBottom: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultsLabel: { color: colors.text, fontFamily: typography.labelFamily, fontSize: 10, letterSpacing: 1 },
  resultsCount: { color: colors.muted, fontFamily: typography.modernLabelFamily, fontSize: 8, letterSpacing: 0.6 },
  resultsScroll: { flex: 1 },
  resultsContent: { paddingHorizontal: spacing.page, paddingBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 8, rowGap: 18 },
  loader: { marginTop: 38 },
  notice: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 42 },
  noticeTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 16, marginTop: 12 },
  noticeBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  retryButton: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  retryText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 12 },
  attribution: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 24, marginBottom: 10 },
  genrePage: { flex: 1, backgroundColor: colors.background },
  genreHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.page, paddingVertical: 14 },
  genreBack: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genreTitleWrap: { flex: 1, minWidth: 0 },
  genreEyebrow: { color: colors.accent, fontFamily: typography.modernEditorialFamily, fontSize: 10, letterSpacing: 0.5 },
  genreTitle: { color: colors.text, fontFamily: typography.modernDisplayFamily, fontSize: 28, marginTop: 2 },
  genreResults: { paddingHorizontal: spacing.page, paddingTop: 8, paddingBottom: 22 },
  pressed: { opacity: 0.78 },
});
