import Image from './CachedImage';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DetailsPage, { routeFromSearchItem, type DetailRoute } from './DetailsPage';
import { GenreBrowsePage } from './SearchPage';
import {
  formatDateKey,
  getMonthDaysGrid,
  groupMonthPosters,
  loadCalendarData,
  type CalendarEvent,
} from './calendar';
import { useLibrary } from './library';
import { imagePath, type GenreSelection, type SearchItem } from './search';
import { colors, radius, spacing, typography } from './theme';

type NavRoute = DetailRoute | { kind: 'genre'; genre: GenreSelection };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

type CalendarPageProps = {
  isActive?: boolean;
  resetTrigger?: number;
  onSubscreenChange?: (open: boolean) => void;
};

export default function CalendarPage({
  isActive = true,
  resetTrigger = 0,
  onSubscreenChange,
}: CalendarPageProps) {
  const { libraryItems } = useLibrary();
  const [navStack, setNavStack] = useState<NavRoute[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const today = useMemo(() => new Date(), []);
  const [monthYear, setMonthYear] = useState(() => ({
    year: today.getFullYear(),
    month: today.getMonth(),
  }));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const librarySignature = useMemo(
    () =>
      Object.values(libraryItems)
        .map((entry) => `${entry.itemKey}:${entry.inWatchlist}`)
        .sort()
        .join('|'),
    [libraryItems],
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
    setLoading(true);
    setError('');
    loadCalendarData(libraryItems)
      .then((result) => {
        if (!active) return;
        setEvents(result.events);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setEvents([]);
        setError(reason instanceof Error ? reason.message : 'Could not load calendar.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [librarySignature, retryCount]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((event) => {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    });
    return map;
  }, [events]);

  const monthPrefix = `${monthYear.year}-${String(monthYear.month + 1).padStart(2, '0')}`;
  const monthEvents = useMemo(
    () => events.filter((event) => event.date.startsWith(monthPrefix)),
    [events, monthPrefix],
  );

  const activeEvents = selectedDate ? (eventsByDate.get(selectedDate) ?? []) : monthEvents;
  const posterItems = useMemo(() => groupMonthPosters(activeEvents), [activeEvents]);
  const monthGrid = useMemo(
    () => getMonthDaysGrid(monthYear.year, monthYear.month),
    [monthYear.year, monthYear.month],
  );

  const shiftMonth = (delta: number) => {
    setSelectedDate(null);
    setMonthYear((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const pushItemDetails = (item: SearchItem) => {
    setNavStack((stack) => [...stack, routeFromSearchItem(item)]);
  };

  const popNav = () => {
    setNavStack((stack) => stack.slice(0, -1));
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
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.stateText}>Loading your calendar…</Text>
        </View>
      ) : null}

      {!loading && error ? (
        <View style={styles.notice}>
          <Ionicons name="cloud-offline-outline" size={26} color={colors.accent} />
          <Text style={styles.noticeTitle}>Couldn't load calendar</Text>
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

      {!loading && !error ? (
        <View style={styles.scheduleWrap}>
          <View style={styles.monthHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              onPress={() => shiftMonth(-1)}
              style={styles.monthBtn}
            >
              <Ionicons name="chevron-back" size={18} color={colors.text} />
            </Pressable>
            <Text style={styles.monthTitle}>
              {MONTHS[monthYear.month]} {monthYear.year}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next month"
              onPress={() => shiftMonth(1)}
              style={styles.monthBtn}
            >
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((day) => (
              <Text key={day} style={styles.weekdayLabel}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {monthGrid.map((day, index) => {
              if (day === null) {
                return <View key={`empty-${index}`} style={styles.dayCell} />;
              }
              const dateKey = formatDateKey(monthYear.year, monthYear.month, day);
              const hasEvents = eventsByDate.has(dateKey);
              const isSelected = selectedDate === dateKey;
              return (
                <Pressable
                  key={dateKey}
                  accessibilityRole="button"
                  onPress={() => setSelectedDate(isSelected ? null : dateKey)}
                  style={[styles.dayCell, isSelected && styles.dayCellSelected]}
                >
                  <Text style={[styles.dayNumber, isSelected && styles.dayNumberSelected]}>{day}</Text>
                  {hasEvents ? <View style={[styles.eventDot, isSelected && styles.eventDotSelected]} /> : null}
                </Pressable>
              );
            })}
          </View>

          {posterItems.length === 0 ? (
            <Text style={styles.noEventsText}>
              {selectedDate
                ? `No upcoming episodes or releases on ${selectedDate}.`
                : 'No upcoming episodes or releases this month.'}
            </Text>
          ) : (
            <View style={styles.posterGrid}>
              {posterItems.map((entry) => {
                const posterUri = imagePath(entry.posterPath, 'w342');
                const topLabel =
                  entry.mediaType === 'tv'
                    ? `${entry.episodeCount} ${entry.episodeCount === 1 ? 'EP' : 'EPS'}`
                    : 'MOVIE';
                return (
                  <Pressable
                    key={entry.key}
                    accessibilityRole="button"
                    accessibilityLabel={entry.title}
                    onPress={() => pushItemDetails(entry.item)}
                    style={({ pressed }) => [styles.posterCard, pressed && styles.pressed]}
                  >
                    {posterUri ? (
                      <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.posterImage} />
                    ) : (
                      <View style={[styles.posterImage, styles.posterPlaceholder]}>
                        <Ionicons name="film-outline" size={22} color={colors.muted} />
                      </View>
                    )}
                    <View style={styles.posterBadge}>
                      <Text style={styles.posterBadgeText}>{topLabel}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.page + 4, paddingBottom: spacing.section * 2 },
  pressed: { opacity: 0.85 },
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
  scheduleWrap: { paddingHorizontal: spacing.page },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  monthBtn: {
    width: 34,
    height: 34,
    borderRadius: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    color: colors.text,
    fontFamily: typography.boldFamily,
    fontSize: 16,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayLabel: {
    width: '14.285%',
    textAlign: 'center',
    color: colors.muted,
    fontFamily: typography.labelFamily,
    fontSize: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: spacing.roomy,
  },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    gap: 3,
  },
  dayCellSelected: {
    backgroundColor: colors.accent,
  },
  dayNumber: {
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 13,
  },
  dayNumberSelected: {
    color: colors.accentInk,
    fontFamily: typography.boldFamily,
  },
  eventDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  eventDotSelected: {
    backgroundColor: colors.accentInk,
  },
  noEventsText: {
    color: colors.muted,
    fontFamily: typography.bodyFamily,
    fontSize: typography.body,
    textAlign: 'center',
    paddingVertical: 18,
  },
  posterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  posterCard: {
    width: '31%',
    aspectRatio: 0.68,
    borderRadius: 9,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  posterImage: { width: '100%', height: '100%' },
  posterPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    backgroundColor: 'rgba(6,14,26,0.9)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  posterBadgeText: {
    color: colors.accent,
    fontFamily: typography.labelFamily,
    fontSize: 9,
    letterSpacing: 0.6,
  },
});
