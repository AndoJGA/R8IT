import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from './theme';
import { categoryFor, displayTitle, imageFor, loadGenreItems, searchTitles, yearFor, type Category, type GenreSelection, type SearchItem } from './search';

const categories: Category[] = ['All', 'Movies', 'Shows', 'People'];

function Poster({ item, onImageReady }: { item: SearchItem; onImageReady?: () => void }) {
  const [failed, setFailed] = useState(false);
  const imageReported = useRef(false);
  const uri = imageFor(item);
  const title = displayTitle(item);
  const reportImageReady = () => {
    if (!imageReported.current) {
      imageReported.current = true;
      onImageReady?.();
    }
  };
  if (!uri || failed) return null;
  return (
    <View style={styles.card}>
      <View style={styles.art}>
        <Image source={{ uri }} resizeMode="cover" onLoad={reportImageReady} onError={() => { setFailed(true); reportImageReady(); }} style={styles.image} />
        {item.media_type !== 'person' && item.vote_average ? (
          <View style={styles.score}><Ionicons name="star" size={8} color={colors.accent} /><Text style={styles.scoreText}>{item.vote_average.toFixed(1)}</Text></View>
        ) : null}
        {item.media_type !== 'person' ? <Text style={styles.mediaType}>{item.media_type === 'movie' ? 'MOVIE' : 'SHOW'}</Text> : null}
        {yearFor(item) ? <Text style={styles.year}>{yearFor(item)}</Text> : null}
        {item.media_type === 'person' ? <Text numberOfLines={1} ellipsizeMode="tail" style={styles.personName}>{title}</Text> : null}
      </View>
    </View>
  );
}

function GenreBrowsePage({ genre, onBack }: { genre: GenreSelection; onBack: () => void }) {
  const [items, setItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [imagesRemaining, setImagesRemaining] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setItems([]); setImagesRemaining(null);
    loadGenreItems(genre).then((results) => { if (active) { setItems(results); setImagesRemaining(results.length); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load this genre.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [genre]);
  const waitingForImages = imagesRemaining !== null && imagesRemaining > 0;
  return (
    <View style={styles.genrePage}>
      <View style={styles.genreHeader}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.genreBack}><Ionicons name="chevron-back" size={21} color={colors.text} /></Pressable>
        <View><Text style={styles.genreEyebrow}>BROWSE GENRE</Text><Text style={styles.genreTitle}>{genre.name}</Text></View>
      </View>
      {loading || waitingForImages ? <ActivityIndicator size="large" color={colors.accent} style={loading ? styles.loader : styles.genreImageLoader} /> : null}
      {error ? <Text style={styles.genreError}>{error}</Text> : null}
      {!loading && !waitingForImages && !error && items.length === 0 ? <Text style={styles.genreError}>No titles found in this genre.</Text> : null}
      {!loading && !error && items.length > 0 ? <ScrollView pointerEvents={waitingForImages ? 'none' : 'auto'} style={waitingForImages ? styles.hiddenGenreResults : undefined} contentContainerStyle={styles.genreResults} showsVerticalScrollIndicator={false}><View style={styles.grid}>{items.map((item) => <Poster key={`${item.media_type}-${item.id}`} item={item} onImageReady={() => setImagesRemaining((count) => count === null ? 0 : Math.max(0, count - 1))} />)}</View></ScrollView> : null}
    </View>
  );
}

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('All');
  const [items, setItems] = useState<SearchItem[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<GenreSelection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
        .then((results) => { if (active) setItems(results); })
        .catch((reason: unknown) => { if (active) { setItems([]); setError(reason instanceof Error ? reason.message : 'Could not load titles.'); } })
        .finally(() => { if (active) setLoading(false); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  const visibleItems = items.filter((item) => {
    if (category === 'Movies') return item.media_type === 'movie';
    if (category === 'Shows') return item.media_type === 'tv';
    if (category === 'People') return item.media_type === 'person';
    return true;
  });
  if (selectedGenre) return <GenreBrowsePage genre={selectedGenre} onBack={() => setSelectedGenre(null)} />;

  const heading = 'SEARCH RESULTS';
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
        {query ? <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={19} color={colors.muted} /></Pressable> : null}
      </View>

      <ScrollView horizontal style={styles.categoryScroll} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
        {categories.map((item) => {
          const active = category === item;
          return <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryPill, active && styles.categoryPillActive]}><Text style={[styles.categoryText, active && styles.categoryTextActive]}>{item}</Text></Pressable>;
        })}
      </ScrollView>

      <View style={styles.resultsHeading}>
        <Text style={styles.resultsLabel}>{heading}</Text>
        {!loading && !error && visibleItems.length > 0 ? <Text style={styles.resultsCount}>{visibleItems.length} PICKS</Text> : null}
      </View>

      <ScrollView style={styles.resultsScroll} contentContainerStyle={styles.resultsContent} showsVerticalScrollIndicator={false}>
        {loading ? <ActivityIndicator size="large" color={colors.accent} style={styles.loader} /> : null}
        {!loading && error ? <View style={styles.notice}><Ionicons name="cloud-offline-outline" size={28} color={colors.accent} /><Text style={styles.noticeTitle}>Can’t load titles</Text><Text style={styles.noticeBody}>{error}</Text></View> : null}
        {!loading && !error && visibleItems.length === 0 ? <View style={styles.notice}><Ionicons name="search-outline" size={28} color={colors.accent} /><Text style={styles.noticeTitle}>{query.trim() ? 'No matches found' : 'Search to get started'}</Text><Text style={styles.noticeBody}>{query.trim() ? 'Try a different title or choose another category.' : 'Find movies, shows, actors, and directors.'}</Text></View> : null}
        {!loading && !error && visibleItems.length > 0 ? <View style={styles.grid}>{visibleItems.map((item) => <Poster key={`${item.media_type}-${item.id}`} item={item} />)}</View> : null}
        <Text style={styles.attribution}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  searchBox: { marginHorizontal: spacing.page, marginTop: 10, height: 44, borderRadius: radius.control, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12 },
  input: { flex: 1, minWidth: 0, color: colors.text, fontFamily: typography.bodyFamily, fontSize: 14, paddingVertical: 0 },
  categoryScroll: { height: 40, flex: 0, flexGrow: 0, flexShrink: 0 },
  categoryRow: { paddingHorizontal: spacing.page, paddingTop: 5, paddingBottom: 2, gap: 6 },
  categoryPill: { paddingHorizontal: 12, height: 29, justifyContent: 'center', borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  categoryPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  categoryText: { color: colors.muted, fontFamily: typography.modernBodyFamily, fontSize: 10 },
  categoryTextActive: { color: colors.accentInk, fontFamily: typography.modernBoldFamily },
  resultsHeading: { paddingHorizontal: spacing.page, paddingTop: 6, paddingBottom: 7, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resultsLabel: { color: colors.text, fontFamily: typography.labelFamily, fontSize: 10, letterSpacing: 1 },
  resultsCount: { color: colors.muted, fontFamily: typography.modernLabelFamily, fontSize: 8, letterSpacing: 0.6 },
  resultsScroll: { flex: 1 },
  resultsContent: { paddingHorizontal: spacing.page, paddingBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 8, rowGap: 18 },
  card: { width: '31%' },
  art: { width: '100%', aspectRatio: 0.68, backgroundColor: colors.surfaceRaised, borderRadius: 12, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  score: { position: 'absolute', top: 7, left: 7, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(6,14,26,0.9)', borderRadius: 7, paddingHorizontal: 5, paddingVertical: 3 },
  scoreText: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 8 },
  mediaType: { position: 'absolute', top: 7, right: 7, color: colors.text, fontFamily: typography.labelFamily, fontSize: 6, backgroundColor: 'rgba(6,14,26,0.9)', overflow: 'hidden', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 4, letterSpacing: 0.4 },
  year: { position: 'absolute', bottom: 7, right: 7, color: colors.text, fontFamily: typography.labelFamily, fontSize: 7, backgroundColor: 'rgba(6,14,26,0.9)', overflow: 'hidden', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 3 },
  personName: { position: 'absolute', left: 8, right: 8, bottom: 10, color: colors.text, fontFamily: typography.displayFamily, fontSize: 13, letterSpacing: 0.2, textTransform: 'uppercase', textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  loader: { marginTop: 38 },
  notice: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 42 },
  noticeTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 16, marginTop: 12 },
  noticeBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  attribution: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 24, marginBottom: 10 },
  genrePage: { flex: 1, backgroundColor: colors.background },
  genreHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.page, paddingVertical: 14 },
  genreBack: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  genreEyebrow: { color: colors.accent, fontFamily: typography.modernEditorialFamily, fontSize: 10, letterSpacing: 0.5 },
  genreTitle: { color: colors.text, fontFamily: typography.modernDisplayFamily, fontSize: 30, marginTop: 2 },
  genreResults: { paddingHorizontal: spacing.page, paddingBottom: 22 },
  hiddenGenreResults: { opacity: 0 },
  genreImageLoader: { position: 'absolute', zIndex: 2, top: '50%', alignSelf: 'center' },
  genreError: { color: colors.warmText, textAlign: 'center', fontFamily: typography.bodyFamily, padding: spacing.page },
});
