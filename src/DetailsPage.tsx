import Image from './CachedImage';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import PosterCard from './PosterCard';
import RatingModal, { type RatingTarget } from './RatingModal';
import { episodeLibraryKey, movieLibraryKey, seasonLibraryKey, showLibraryKey, useLibrary } from './library';
import { computeSeasonEpisodeRollup, computeShowRollup, episodeRatingKey, movieRatingKey, showRatingKey } from './rating';
import {
  categoryFor,
  displayTitle,
  formatRuntime,
  getPersonAllCredits,
  getTitleDirectors,
  getTitleLogo,
  imageFor,
  imagePath,
  loadDetails,
  loadEpisode,
  loadRecommendations,
  loadSeason,
  yearFor,
  type Details,
  type Episode,
  type GenreSelection,
  type SearchItem,
  type SeasonDetails,
  type SeasonSummary,
} from './search';
import { colors, radius, spacing, typography } from './theme';

export type DetailRoute =
  | { kind: 'movie'; item: SearchItem }
  | { kind: 'show'; item: SearchItem }
  | { kind: 'season'; showId: number; showTitle: string; season: SeasonSummary; showGenres?: { id: number; name: string }[] }
  | {
      kind: 'episode';
      showId: number;
      showTitle: string;
      seasonNumber: number;
      episode: Episode;
      showGenres?: { id: number; name: string }[];
    }
  | { kind: 'person'; item: SearchItem };

export function routeFromSearchItem(item: SearchItem): DetailRoute {
  if (item.media_type === 'movie') return { kind: 'movie', item };
  if (item.media_type === 'tv') return { kind: 'show', item };
  return { kind: 'person', item };
}

type DetailsPageProps = {
  route: DetailRoute;
  canPopToRoot: boolean;
  onBack: () => void;
  onCloseAll: () => void;
  onNavigate: (route: DetailRoute) => void;
  onSelectGenre: (genre: GenreSelection) => void;
};

function routeId(route: DetailRoute) {
  switch (route.kind) {
    case 'movie':
    case 'show':
    case 'person':
      return `${route.kind}-${route.item.id}`;
    case 'season':
      return `season-${route.showId}-${route.season.season_number}`;
    case 'episode':
      return `episode-${route.showId}-${route.seasonNumber}-${route.episode.episode_number}`;
  }
}

function routeEyebrow(route: DetailRoute, details?: Details | null) {
  if (route.kind === 'season') return 'SEASON';
  if (route.kind === 'episode') return `S${String(route.seasonNumber).padStart(2, '0')} · EPISODE ${String(route.episode.episode_number).padStart(2, '0')}`;
  return categoryFor(details ?? route.item);
}

function TopBar({
  eyebrow,
  canPopToRoot,
  onBack,
  onCloseAll,
}: {
  eyebrow: string;
  canPopToRoot: boolean;
  onBack: () => void;
  onCloseAll: () => void;
}) {
  return (
    <View style={styles.topBar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.iconBtn}>
        <Ionicons name="chevron-back" size={20} color={colors.text} />
      </Pressable>
      <View style={styles.eyebrowPill}>
        <Text style={styles.eyebrowText}>{eyebrow}</Text>
      </View>
      {canPopToRoot ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Close details" onPress={onCloseAll} style={styles.iconBtn}>
          <Ionicons name="close" size={19} color={colors.text} />
        </Pressable>
      ) : (
        <View style={styles.topSpacer} />
      )}
    </View>
  );
}

function StateNotice({
  icon,
  title,
  message,
  onRetry,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={28} color={colors.accent} />
      <Text style={styles.noticeTitle}>{title}</Text>
      <Text style={styles.noticeBody}>{message}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Section({
  title,
  right,
  flush = false,
  children,
}: {
  title: string;
  right?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.section, !flush && styles.sectionPadded]}>
      <View style={[styles.sectionHeader, flush && styles.sectionHeaderPadded]}>
        <Text style={styles.sectionLabel}>{title}</Text>
        {right ? <Text style={styles.sectionMeta}>{right}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function PersonRail({
  title,
  people,
  onPressPerson,
}: {
  title: string;
  people: { id: number; name: string; profile_path?: string | null; role?: string; department?: string }[];
  onPressPerson: (person: SearchItem) => void;
}) {
  if (people.length === 0) return null;
  return (
    <Section title={title} right={`${people.length}`} flush>
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
      >
        {people.map((person, index) => {
          const uri = imagePath(person.profile_path, 'w185');
          return (
            <Pressable
              key={`${person.id}-${index}`}
              accessibilityRole="button"
              accessibilityLabel={person.name}
              onPress={() =>
                onPressPerson({
                  id: person.id,
                  media_type: 'person',
                  name: person.name,
                  profile_path: person.profile_path,
                  known_for_department: person.department,
                })
              }
              style={({ pressed }) => [styles.personTile, pressed && styles.pressed]}
            >
              <View style={styles.personAvatar}>
                {uri ? (
                  <Image source={{ uri }} resizeMode="cover" style={styles.fillImage} />
                ) : (
                  <Ionicons name="person-outline" size={22} color={colors.muted} />
                )}
              </View>
              <Text numberOfLines={1} style={styles.personTileName}>
                {person.name}
              </Text>
              {person.role ? (
                <Text numberOfLines={1} style={styles.personTileRole}>
                  {person.role}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </Section>
  );
}

function MediaRail({
  title,
  items,
  onPressItem,
  subtitles,
}: {
  title: string;
  items: SearchItem[];
  onPressItem: (item: SearchItem) => void;
  subtitles?: Record<string, string | undefined>;
}) {
  if (items.length === 0) return null;
  return (
    <Section title={title} right={`${items.length} TITLES`} flush>
      <FlatList
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        data={items}
        keyExtractor={(entry) => `${entry.media_type}-${entry.id}`}
        contentContainerStyle={styles.rail}
        renderItem={({ item: entry }) => {
          const key = `${entry.media_type}-${entry.id}`;
          return (
            <PosterCard
              item={entry}
              onPress={onPressItem}
              subtitle={subtitles?.[key] ?? displayTitle(entry)}
              style={styles.railCard}
            />
          );
        }}
      />
    </Section>
  );
}

function GenrePills({
  genres,
  mediaType,
  onSelectGenre,
}: {
  genres?: { id: number; name: string }[];
  mediaType: 'movie' | 'tv';
  onSelectGenre: (genre: GenreSelection) => void;
}) {
  if (!genres || genres.length === 0) return null;
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.genrePillRow}
    >
      {genres.map((genre) => (
        <Pressable
          key={genre.id}
          accessibilityRole="button"
          onPress={() => onSelectGenre({ id: genre.id, name: genre.name, mediaType })}
          style={({ pressed }) => [styles.genreChip, pressed && styles.pressed]}
        >
          <Text style={styles.genreChipText}>{genre.name}</Text>
          <Ionicons name="chevron-forward" size={12} color={colors.accent} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

function RateButton({
  score,
  compact = false,
  iconOnly = false,
  label = 'Rate',
  onPress,
}: {
  score?: number;
  compact?: boolean;
  iconOnly?: boolean;
  label?: string;
  onPress: () => void;
}) {
  const rated = typeof score === 'number';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rated ? `Edit rating (${score} out of 100)` : label}
      onPress={(event) => { event.stopPropagation(); onPress(); }}
      style={({ pressed }) => [
        iconOnly ? styles.iconActionBtn : compact ? styles.compactRateBtn : styles.actionBtn,
        rated ? styles.rateBtnActive : styles.rateBtnIdle,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={rated ? 'star' : 'star-outline'} size={compact ? 12 : 15} color={rated ? colors.accentInk : colors.accent} />
      {iconOnly ? null : (
        <Text style={[compact ? styles.compactRateText : styles.actionBtnText, rated && styles.rateBtnTextActive]}>
          {rated ? (compact ? `${score}` : `Rated · ${score}/100`) : label}
        </Text>
      )}
    </Pressable>
  );
}

function TogglePillButton({
  active,
  activeIcon,
  idleIcon,
  activeLabel,
  idleLabel,
  compact = false,
  iconOnly = false,
  onPress,
}: {
  active: boolean;
  activeIcon: keyof typeof Ionicons.glyphMap;
  idleIcon: keyof typeof Ionicons.glyphMap;
  activeLabel: string;
  idleLabel: string;
  compact?: boolean;
  iconOnly?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? activeLabel : idleLabel}
      onPress={onPress}
      style={({ pressed }) => [
        iconOnly ? styles.iconActionBtn : compact ? styles.compactRateBtn : styles.actionBtn,
        active ? styles.rateBtnActive : styles.rateBtnIdle,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={active ? activeIcon : idleIcon} size={compact ? 12 : 15} color={active ? colors.accentInk : colors.accent} />
      {iconOnly || (compact && !activeLabel) ? null : (
        <Text style={[compact ? styles.compactRateText : styles.actionBtnText, active && styles.rateBtnTextActive]}>
          {active ? activeLabel : idleLabel}
        </Text>
      )}
    </Pressable>
  );
}

function FavoriteButton({ active, onPress }: { active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? 'Remove from favorites' : 'Add to favorites'}
      onPress={(event) => { event.stopPropagation(); onPress(); }}
      style={({ pressed }) => [styles.compactRateBtn, pressed && styles.pressed]}
    >
      <Ionicons name={active ? 'heart' : 'heart-outline'} size={14} color={active ? colors.accent : colors.muted} />
    </Pressable>
  );
}

function MovieOrShowDetail({
  route,
  details,
  recommendations,
  onNavigate,
  onSelectGenre,
  onRate,
}: {
  route: Extract<DetailRoute, { kind: 'movie' | 'show' }>;
  details: Details;
  recommendations: SearchItem[];
  onNavigate: (route: DetailRoute) => void;
  onSelectGenre: (genre: GenreSelection) => void;
  onRate: (target: RatingTarget) => void;
}) {
  const { ratings, getRating, isInWatchlist, isFavorite, toggleWatchlist, toggleFavorite } = useLibrary();
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [details.id]);

  const isShow = route.kind === 'show';
  const backdropUri = imagePath(details.backdrop_path ?? details.poster_path, 'w780');
  const posterUri = imageFor(details);
  const titleLogo = getTitleLogo(details);
  const year = yearFor(details);
  const titleRating = getRating(isShow ? showRatingKey(details.id) : movieRatingKey(details.id));
  const displayedRating = isShow ? computeShowRollup(ratings, details.id) : titleRating?.score;
  const libraryKey = isShow ? showLibraryKey(details.id) : movieLibraryKey(details.id);
  const inWatchlist = isInWatchlist(libraryKey);
  const favorite = isFavorite(libraryKey);
  const libraryInput = {
    itemKey: libraryKey,
    mediaType: (isShow ? 'tv' : 'movie') as 'movie' | 'tv',
    tmdbId: details.id,
    title: displayTitle(details),
    posterPath: details.poster_path ?? null,
    ...(year ? { year } : {}),
  };
  const runtimeMinutes = isShow ? details.episode_run_time?.[0] : details.runtime;
  const runtimeLabel = formatRuntime(runtimeMinutes);
  const metaParts = [
    year,
    runtimeLabel ? (isShow ? `${runtimeLabel}/ep` : runtimeLabel) : '',
    isShow && details.number_of_seasons ? `${details.number_of_seasons} ${details.number_of_seasons === 1 ? 'Season' : 'Seasons'}` : '',
    isShow && details.number_of_episodes ? `${details.number_of_episodes} Eps` : '',
    details.status && isShow ? details.status : '',
  ].filter(Boolean);

  const directors = isShow
    ? (details.created_by ?? []).map((creator) => ({
        id: creator.id,
        name: creator.name,
        profile_path: creator.profile_path,
        role: 'Creator',
        department: 'Directing',
      }))
    : getTitleDirectors(details).map((director) => ({
        id: director.id,
        name: director.name ?? 'Director',
        profile_path: director.profile_path,
        role: 'Director',
        department: 'Directing',
      }));

  const cast = (details.credits?.cast ?? []).slice(0, 16).map((member) => ({
    id: member.id,
    name: member.name ?? 'Actor',
    profile_path: member.profile_path,
    role: member.character,
    department: 'Acting',
  }));

  const seasons = (details.seasons ?? []).filter((season) => season.episode_count > 0);

  return (
    <>
      <View style={styles.heroWrap}>
        {backdropUri ? <Image source={{ uri: backdropUri }} resizeMode="cover" style={styles.backdrop} /> : null}
        <LinearGradient colors={['rgba(6,14,26,0.2)', 'rgba(6,14,26,0.72)', colors.background]} style={styles.heroGradient} />
        <View style={styles.heroHeader}>
          {posterUri ? <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.heroPoster} /> : null}
          <View style={styles.heroInfo}>
            {titleLogo && !logoFailed ? (
              <Image
                source={{ uri: titleLogo.uri }}
                resizeMode="contain"
                onError={() => setLogoFailed(true)}
                accessibilityLabel={displayTitle(details)}
                style={[styles.titleLogo, { width: Math.min(210, Math.round(56 * titleLogo.aspectRatio)) }]}
              />
            ) : (
              <Text style={styles.heroTitle}>{displayTitle(details)}</Text>
            )}
            {details.tagline ? <Text style={styles.tagline}>{details.tagline}</Text> : null}
            {metaParts.length > 0 ? <Text style={styles.metaLine}>{metaParts.join(' · ')}</Text> : null}
            <View style={styles.heroSingleActionRow}>
              {details.vote_average ? (
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={11} color={colors.accent} />
                  <Text style={styles.ratingPillText}>{Math.round(details.vote_average * 10)}</Text>
                </View>
              ) : null}
              <TogglePillButton
                iconOnly
                active={inWatchlist || Boolean(titleRating) || (isShow && displayedRating !== null)}
                activeIcon="bookmark"
                idleIcon="bookmark-outline"
                activeLabel={inWatchlist ? 'Remove from watchlist' : 'Rated title'}
                idleLabel="Add to watchlist"
                onPress={() => void toggleWatchlist(libraryInput)}
              />
              <TogglePillButton
                iconOnly
                active={favorite}
                activeIcon="heart"
                idleIcon="heart-outline"
                activeLabel="Remove from favorites"
                idleLabel="Add to favorites"
                onPress={() => void toggleFavorite(libraryInput)}
              />
              {isShow ? (
                displayedRating !== null ? <View style={styles.ratingPill}><Ionicons name="star" size={11} color={colors.accent} /><Text style={styles.ratingPillText}>YOUR RATING {displayedRating}/100</Text></View> : null
              ) : (
                <RateButton
                  iconOnly
                  score={displayedRating ?? undefined}
                  label="Rate Movie"
                  onPress={() => onRate({
                    targetKey: movieRatingKey(details.id),
                    title: displayTitle(details),
                    subtitle: year || undefined,
                    mediaType: 'movie',
                    tmdbId: details.id,
                    posterPath: details.poster_path ?? null,
                    genres: details.genres,
                  })}
                />
              )}
            </View>
          </View>
        </View>
      </View>

      <GenrePills genres={details.genres} mediaType={isShow ? 'tv' : 'movie'} onSelectGenre={onSelectGenre} />

      {details.overview ? (
        <Section title="OVERVIEW">
          <Text style={styles.bodyText}>{details.overview}</Text>
        </Section>
      ) : null}

      <PersonRail
        title={isShow ? 'CREATED BY' : 'DIRECTED BY'}
        people={directors}
        onPressPerson={(person) => onNavigate({ kind: 'person', item: person })}
      />

      {isShow && seasons.length > 0 ? (
        <Section title="SEASONS" right={`${seasons.length}`}>
          <View style={styles.listStack}>
            {seasons.map((season) => {
              const seasonPoster = imagePath(season.poster_path ?? details.poster_path, 'w185');
              const seasonYear = season.air_date?.slice(0, 4);
              const seasonScore = computeSeasonEpisodeRollup(ratings, details.id, season.season_number);
              return (
                <Pressable
                  key={season.id}
                  accessibilityRole="button"
                  onPress={() =>
                    onNavigate({
                      kind: 'season',
                      showId: details.id,
                      showTitle: displayTitle(details),
                      season,
                      showGenres: details.genres,
                    })
                  }
                  style={({ pressed }) => [styles.seasonRow, pressed && styles.pressed]}
                >
                  <View style={styles.seasonThumb}>
                    {seasonPoster ? (
                      <Image source={{ uri: seasonPoster }} resizeMode="cover" style={styles.fillImage} />
                    ) : (
                      <Ionicons name="layers-outline" size={20} color={colors.muted} />
                    )}
                  </View>
                  <View style={styles.rowBody}>
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {season.name}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {[seasonYear, `${season.episode_count} ${season.episode_count === 1 ? 'episode' : 'episodes'}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {seasonScore !== null ? <Text style={styles.rowMeta}>Your rating · {seasonScore}/100</Text> : null}
                  </View>
                  <FavoriteButton
                    active={isFavorite(seasonLibraryKey(details.id, season.season_number))}
                    onPress={() => void toggleFavorite({
                      itemKey: seasonLibraryKey(details.id, season.season_number),
                      mediaType: 'season',
                      tmdbId: season.id,
                      showId: details.id,
                      seasonNumber: season.season_number,
                      title: displayTitle(details),
                      subtitle: season.name,
                      posterPath: season.poster_path ?? details.poster_path ?? null,
                    })}
                  />
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              );
            })}
          </View>
        </Section>
      ) : null}

      <PersonRail
        title="CAST"
        people={cast}
        onPressPerson={(person) => onNavigate({ kind: 'person', item: person })}
      />

      <MediaRail
        title="RECOMMENDED"
        items={recommendations}
        onPressItem={(entry) => onNavigate(routeFromSearchItem(entry))}
      />
    </>
  );
}

function PersonDetail({
  details,
  onNavigate,
}: {
  details: Details;
  onNavigate: (route: DetailRoute) => void;
}) {
  const { isFollowingPerson, toggleFollowPerson } = useLibrary();
  const [expandedBio, setExpandedBio] = useState(false);
  const following = isFollowingPerson(details.id);
  const portraitUri = imageFor(details);
  const isDirector = details.known_for_department === 'Directing';
  const allCredits = getPersonAllCredits(details);

  const items: SearchItem[] = [];
  const subtitles: Record<string, string | undefined> = {};
  allCredits.forEach(({ item, roles }) => {
    const key = `${item.media_type}-${item.id}`;
    items.push(item);
    subtitles[key] = roles.length > 0 ? `${displayTitle(item)} · ${roles.join(' / ')}` : displayTitle(item);
  });

  const birthMeta = [
    details.birthday ? `Born ${details.birthday}` : '',
    details.place_of_birth ?? '',
  ].filter(Boolean);

  return (
    <>
      <View style={styles.personHeader}>
        <View style={styles.personPortraitWrap}>
          {portraitUri ? (
            <Image source={{ uri: portraitUri }} resizeMode="cover" style={styles.fillImage} />
          ) : (
            <Ionicons name="person-outline" size={38} color={colors.muted} />
          )}
        </View>
        <View style={styles.heroInfo}>
          <Text style={styles.heroTitle}>{displayTitle(details)}</Text>
          <View style={styles.heroActionRow}>
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>{isDirector ? 'DIRECTOR' : 'ACTOR'}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={following ? `Unfollow ${displayTitle(details)}` : `Follow ${displayTitle(details)}`}
              onPress={() =>
                void toggleFollowPerson({
                  personId: details.id,
                  name: displayTitle(details),
                  profilePath: details.profile_path ?? null,
                  ...(details.known_for_department ? { department: details.known_for_department } : {}),
                })
              }
              style={({ pressed }) => [
                styles.actionBtn,
                following ? styles.followBtnActive : styles.followBtnIdle,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={following ? 'checkmark-circle' : 'person-add-outline'}
                size={14}
                color={following ? colors.accentInk : colors.accent}
              />
              <Text style={[styles.actionBtnText, following && styles.followBtnTextActive]}>
                {following ? 'Following' : 'Follow'}
              </Text>
            </Pressable>
          </View>
          {birthMeta.length > 0 ? <Text style={styles.metaLine}>{birthMeta.join(' · ')}</Text> : null}
        </View>
      </View>

      {details.biography ? (
        <Section title="BIOGRAPHY">
          <Text numberOfLines={expandedBio ? undefined : 6} style={styles.bodyText}>
            {details.biography}
          </Text>
          {details.biography.length > 260 ? (
            <Pressable accessibilityRole="button" onPress={() => setExpandedBio((prev) => !prev)} style={styles.readMoreBtn}>
              <Text style={styles.readMoreText}>{expandedBio ? 'Show less' : 'Read full biography'}</Text>
            </Pressable>
          ) : null}
        </Section>
      ) : null}

      <MediaRail
        title="FILMOGRAPHY"
        items={items}
        subtitles={subtitles}
        onPressItem={(entry) => onNavigate(routeFromSearchItem(entry))}
      />

      {items.length === 0 ? (
        <StateNotice
          icon="film-outline"
          title="No credits listed"
          message="TMDB did not return poster-backed credits for this person."
        />
      ) : null}
    </>
  );
}

function SeasonDetail({
  route,
  season,
  onNavigate,
  onRate,
}: {
  route: Extract<DetailRoute, { kind: 'season' }>;
  season: SeasonDetails;
  onNavigate: (route: DetailRoute) => void;
  onRate: (target: RatingTarget) => void;
}) {
  const { ratings, getRating, isFavorite, toggleFavorite } = useLibrary();
  const seasonKey = seasonLibraryKey(route.showId, season.season_number);
  const posterUri = imagePath(season.poster_path ?? route.season.poster_path, 'w342');
  const seasonYear = (season.air_date ?? route.season.air_date ?? '').slice(0, 4);
  const seasonScore = computeSeasonEpisodeRollup(ratings, route.showId, season.season_number, season.episodes.map((episode) => episode.episode_number));

  return (
    <>
      <View style={styles.personHeader}>
        <View style={styles.seasonHeroPoster}>
          {posterUri ? (
            <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.fillImage} />
          ) : (
            <Ionicons name="layers-outline" size={32} color={colors.muted} />
          )}
        </View>
        <View style={styles.heroInfo}>
          <Text style={styles.showKicker}>{route.showTitle.toUpperCase()}</Text>
          <Text style={styles.heroTitle}>{season.name}</Text>
          <Text style={styles.metaLine}>
            {[seasonYear, `${season.episodes.length} ${season.episodes.length === 1 ? 'episode' : 'episodes'}`]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {seasonScore !== null ? <Text style={styles.metaLine}>Your calculated rating · {seasonScore}/100</Text> : null}
          <FavoriteButton
            active={isFavorite(seasonKey)}
            onPress={() => void toggleFavorite({
              itemKey: seasonKey,
              mediaType: 'season',
              tmdbId: route.season.id,
              showId: route.showId,
              seasonNumber: season.season_number,
              title: route.showTitle,
              subtitle: season.name,
              posterPath: season.poster_path ?? route.season.poster_path ?? null,
            })}
          />
        </View>
      </View>

      {season.overview ? (
        <Section title="SEASON OVERVIEW">
          <Text style={styles.bodyText}>{season.overview}</Text>
        </Section>
      ) : null}

      <Section title="EPISODES">
        {season.episodes.length === 0 ? (
          <StateNotice icon="tv-outline" title="No episodes yet" message="TMDB has not listed episodes for this season." />
        ) : (
          <View style={styles.listStack}>
            {season.episodes.map((episode) => {
              const stillUri = imagePath(episode.still_path, 'w300');
              const targetKey = episodeRatingKey(route.showId, season.season_number, episode.episode_number);
              const epLibraryKey = episodeLibraryKey(route.showId, season.season_number, episode.episode_number);
              const epFavorite = isFavorite(epLibraryKey);
              const existingRating = getRating(targetKey);
              const episodeCode = `S${String(season.season_number).padStart(2, '0')}E${String(episode.episode_number).padStart(2, '0')}`;
              return (
                <Pressable
                  key={episode.id}
                  accessibilityRole="button"
                  onPress={() =>
                    onNavigate({
                      kind: 'episode',
                      showId: route.showId,
                      showTitle: route.showTitle,
                      seasonNumber: season.season_number,
                      episode,
                      showGenres: route.showGenres,
                    })
                  }
                  style={({ pressed }) => [styles.episodeRow, pressed && styles.pressed]}
                >
                  <View style={styles.episodeStillWrap}>
                    {stillUri ? (
                      <Image source={{ uri: stillUri }} resizeMode="cover" style={styles.fillImage} />
                    ) : (
                      <Ionicons name="film-outline" size={18} color={colors.muted} />
                    )}
                  </View>
                  <View style={styles.episodeInfoColumn}>
                    <Text style={styles.episodeNumber}>EP {episode.episode_number}</Text>
                    <Text numberOfLines={2} style={styles.rowTitle}>
                      {episode.name}
                    </Text>
                    <Text style={styles.rowMeta}>{episode.runtime ? `${episode.runtime} min` : 'Runtime unavailable'}</Text>
                    <View style={styles.episodeRowActions}>
                    <FavoriteButton
                      active={epFavorite}
                      onPress={() => void toggleFavorite({
                        itemKey: epLibraryKey,
                        mediaType: 'episode',
                        tmdbId: episode.id,
                        showId: route.showId,
                        seasonNumber: season.season_number,
                        episodeNumber: episode.episode_number,
                        title: episode.name,
                        subtitle: `${route.showTitle} · ${episodeCode}`,
                        posterPath: episode.still_path ?? null,
                      })}
                    />
                    <RateButton
                      compact
                      score={existingRating?.score}
                      label="Rate"
                      onPress={() =>
                        onRate({
                          targetKey,
                          title: episode.name,
                          subtitle: `${route.showTitle} · ${episodeCode}`,
                          mediaType: 'episode',
                          tmdbId: episode.id,
                          showId: route.showId,
                          seasonNumber: season.season_number,
                          episodeNumber: episode.episode_number,
                          posterPath: episode.still_path ?? null,
                          genres: route.showGenres,
                        })
                      }
                    />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </Section>
    </>
  );
}

function EpisodeDetail({
  route,
  episode,
  onNavigate,
  onRate,
}: {
  route: Extract<DetailRoute, { kind: 'episode' }>;
  episode: Episode;
  onNavigate: (route: DetailRoute) => void;
  onRate: (target: RatingTarget) => void;
}) {
  const { getRating, isFavorite, toggleFavorite } = useLibrary();
  const stillUri = imagePath(episode.still_path, 'w780');
  const runtime = formatRuntime(episode.runtime);
  const epLibraryKey = episodeLibraryKey(route.showId, route.seasonNumber, episode.episode_number);
  const favorite = isFavorite(epLibraryKey);
  const targetKey = episodeRatingKey(route.showId, route.seasonNumber, episode.episode_number);
  const existingRating = getRating(targetKey);
  const episodeCode = `S${String(route.seasonNumber).padStart(2, '0')}E${String(episode.episode_number).padStart(2, '0')}`;

  const directors = (episode.crew ?? [])
    .filter((member) => member.job === 'Director')
    .map((member) => ({
      id: member.id,
      name: member.name ?? 'Director',
      profile_path: member.profile_path,
      role: 'Director',
      department: 'Directing',
    }));

  const guestStars = (episode.guest_stars ?? []).slice(0, 16).map((guest) => ({
    id: guest.id,
    name: guest.name ?? 'Actor',
    profile_path: guest.profile_path,
    role: guest.character,
    department: 'Acting',
  }));

  return (
    <>
      <View style={styles.episodeHeroStill}>
        {stillUri ? (
          <>
            <Image
              source={{ uri: stillUri }}
              resizeMode="cover"
              style={styles.fillImage}
            />
            <LinearGradient colors={['rgba(6,14,26,0.1)', 'rgba(6,14,26,0.85)']} style={styles.heroGradient} />
          </>
        ) : (
          <View style={styles.stillFallback}>
            <Ionicons name="tv-outline" size={34} color={colors.muted} />
          </View>
        )}
      </View>

      <View style={styles.episodeHeaderBlock}>
        <Text style={styles.showKicker}>
          {route.showTitle.toUpperCase()} · {episodeCode}
        </Text>
        <Text style={styles.heroTitle}>{episode.name}</Text>
        <View style={styles.episodeMetaRow}>
          {episode.air_date ? <Text style={styles.metaLine}>{episode.air_date}</Text> : null}
          {runtime ? <Text style={styles.metaLine}>{runtime}</Text> : null}
          {episode.vote_average ? (
            <View style={styles.ratingPill}>
              <Ionicons name="star" size={11} color={colors.accent} />
              <Text style={styles.ratingPillText}>TMDB {episode.vote_average.toFixed(1)}</Text>
            </View>
          ) : null}
          <FavoriteButton
            active={favorite}
            onPress={() => void toggleFavorite({
              itemKey: epLibraryKey,
              mediaType: 'episode',
              tmdbId: episode.id,
              showId: route.showId,
              seasonNumber: route.seasonNumber,
              episodeNumber: episode.episode_number,
              title: episode.name,
              subtitle: `${route.showTitle} · ${episodeCode}`,
              posterPath: episode.still_path ?? null,
            })}
          />
          <RateButton
            score={existingRating?.score}
            label="Rate Episode"
            onPress={() =>
              onRate({
                targetKey,
                title: episode.name,
                subtitle: `${route.showTitle} · ${episodeCode}`,
                mediaType: 'episode',
                tmdbId: episode.id,
                showId: route.showId,
                seasonNumber: route.seasonNumber,
                episodeNumber: episode.episode_number,
                posterPath: episode.still_path ?? null,
                genres: route.showGenres,
              })
            }
          />
        </View>
      </View>

      {episode.overview ? (
        <Section title="OVERVIEW">
          <Text style={styles.bodyText}>{episode.overview}</Text>
        </Section>
      ) : (
        <Section title="OVERVIEW">
          <Text style={styles.mutedBody}>No episode overview is available yet.</Text>
        </Section>
      )}

      <PersonRail
        title="EPISODE DIRECTORS"
        people={directors}
        onPressPerson={(person) => onNavigate({ kind: 'person', item: person })}
      />

      <PersonRail
        title="GUEST STARS"
        people={guestStars}
        onPressPerson={(person) => onNavigate({ kind: 'person', item: person })}
      />
    </>
  );
}

export default function DetailsPage({
  route,
  canPopToRoot,
  onBack,
  onCloseAll,
  onNavigate,
  onSelectGenre,
}: DetailsPageProps) {
  const { ensureSignedIn, getRating, saveRating, deleteRating, syncError, clearSyncError } = useLibrary();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [details, setDetails] = useState<Details | null>(null);
  const [recommendations, setRecommendations] = useState<SearchItem[]>([]);
  const [season, setSeason] = useState<SeasonDetails | null>(null);
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [ratingTarget, setRatingTarget] = useState<RatingTarget | null>(null);

  const openRating = (target: RatingTarget) => {
    if (!ensureSignedIn()) return;
    setRatingTarget(target);
  };

  const key = routeId(route);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setDetails(null);
    setRecommendations([]);
    setSeason(null);
    setEpisode(null);

    const run = async () => {
      if (route.kind === 'movie' || route.kind === 'show' || route.kind === 'person') {
        const [loadedDetails, loadedRecs] = await Promise.all([
          loadDetails(route.item),
          route.kind === 'person' ? Promise.resolve([]) : loadRecommendations(route.item).catch(() => []),
        ]);
        if (!active) return;
        setDetails(loadedDetails);
        setRecommendations(loadedRecs);
      } else if (route.kind === 'season') {
        const loadedSeason = await loadSeason(route.showId, route.season.season_number);
        if (!active) return;
        setSeason(loadedSeason);
      } else {
        const loadedEpisode = await loadEpisode(route.showId, route.seasonNumber, route.episode.episode_number);
        if (!active) return;
        setEpisode(loadedEpisode);
      }
    };

    run()
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [key, retryCount]);

  return (
    <View style={styles.page}>
      <TopBar
        eyebrow={routeEyebrow(route, details)}
        canPopToRoot={canPopToRoot}
        onBack={onBack}
        onCloseAll={onCloseAll}
      />

      {syncError ? (
        <Pressable accessibilityRole="button" onPress={clearSyncError} style={styles.syncBanner}>
          <Ionicons name="alert-circle-outline" size={15} color={colors.warmText} />
          <Text numberOfLines={2} style={styles.syncBannerText}>
            {syncError}
          </Text>
          <Ionicons name="close" size={14} color={colors.muted} />
        </Pressable>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : error ? (
        <StateNotice
          icon="cloud-offline-outline"
          title="Can’t load details"
          message={error}
          onRetry={() => setRetryCount((count) => count + 1)}
        />
      ) : (
        <ScrollView nestedScrollEnabled contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {(route.kind === 'movie' || route.kind === 'show') && details ? (
            <MovieOrShowDetail
              route={route}
              details={details}
              recommendations={recommendations}
              onNavigate={onNavigate}
              onSelectGenre={onSelectGenre}
              onRate={openRating}
            />
          ) : null}

          {route.kind === 'person' && details ? (
            <PersonDetail details={details} onNavigate={onNavigate} />
          ) : null}

          {route.kind === 'season' && season ? (
            <SeasonDetail route={route} season={season} onNavigate={onNavigate} onRate={openRating} />
          ) : null}

          {route.kind === 'episode' && episode ? (
            <EpisodeDetail route={route} episode={episode} onNavigate={onNavigate} onRate={openRating} />
          ) : null}

          <Text style={styles.attribution}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
        </ScrollView>
      )}

      <RatingModal
        target={ratingTarget}
        existing={ratingTarget ? getRating(ratingTarget.targetKey) : undefined}
        onClose={() => setRatingTarget(null)}
        onSave={(entry) => void saveRating(entry)}
        onDelete={(targetKey) => void deleteRating(targetKey)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSpacer: { width: 38, height: 38 },
  eyebrowPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  eyebrowText: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 28 },
  heroWrap: { position: 'relative', minHeight: 240, justifyContent: 'flex-end', marginBottom: spacing.regular },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' },
  heroGradient: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 14,
    paddingHorizontal: spacing.page,
    paddingTop: 56,
    paddingBottom: 12,
  },
  heroPoster: {
    width: 104,
    aspectRatio: 0.68,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  heroInfo: { flex: 1, minWidth: 0, gap: 6 },
  heroTitle: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 32, lineHeight: 34, letterSpacing: 0.5 },
  titleLogo: { height: 56, maxWidth: '100%', alignSelf: 'flex-start' },
  tagline: { color: colors.highlight, fontFamily: typography.serifFamily, fontSize: 13 },
  metaLine: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 17 },
  heroActionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2 },
  heroSingleActionRow: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: 8, marginTop: 2 },
  iconActionBtn: {
    width: 34,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  ratingPillText: { color: colors.text, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 0.5 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  actionBtnText: { color: colors.accent, fontFamily: typography.boldFamily, fontSize: 11 },
  rateBtnIdle: { backgroundColor: colors.surface, borderColor: colors.accent },
  rateBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  rateBtnTextActive: { color: colors.accentInk },
  followBtnIdle: { backgroundColor: colors.surface, borderColor: colors.accent },
  followBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  followBtnTextActive: { color: colors.accentInk },
  compactRateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  compactRateText: { color: colors.accent, fontFamily: typography.boldFamily, fontSize: 10 },
  genrePillRow: { paddingHorizontal: spacing.page, gap: 8, paddingVertical: 6 },
  genreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  genreChipText: { color: colors.secondaryText, fontFamily: typography.modernBodyFamily, fontSize: 11 },
  section: { marginTop: spacing.section },
  sectionPadded: { paddingHorizontal: spacing.page },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionHeaderPadded: { paddingHorizontal: spacing.page },
  sectionLabel: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1.1 },
  sectionMeta: { color: colors.muted, fontFamily: typography.modernLabelFamily, fontSize: 9, letterSpacing: 0.6 },
  bodyText: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: typography.body, lineHeight: 21 },
  mutedBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: typography.body, lineHeight: 20 },
  rail: { gap: 12, paddingHorizontal: spacing.page },
  railCard: { width: 112 },
  personTile: { width: 92, alignItems: 'center' },
  personAvatar: {
    width: 62,
    aspectRatio: 0.68,
    borderRadius: 7,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  fillImage: { width: '100%', height: '100%' },
  personTileName: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 11, textAlign: 'center' },
  personTileRole: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 10, textAlign: 'center', marginTop: 2 },
  listStack: { gap: 10 },
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  seasonThumb: {
    width: 50,
    aspectRatio: 0.68,
    borderRadius: 5,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 14 },
  rowMeta: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12 },
  personHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: spacing.page,
    paddingTop: 10,
  },
  personPortraitWrap: {
    width: 104,
    aspectRatio: 0.74,
    borderRadius: radius.card,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonHeroPoster: {
    width: 96,
    aspectRatio: 0.68,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.navActive,
    borderWidth: 1,
    borderColor: colors.line,
  },
  roleTagText: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 1 },
  readMoreBtn: { alignSelf: 'flex-start', marginTop: 8 },
  readMoreText: { color: colors.accent, fontFamily: typography.boldFamily, fontSize: 12 },
  showKicker: { color: colors.warmText, fontFamily: typography.compactFamily, fontSize: 10, letterSpacing: 1 },
  episodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  episodeStillWrap: {
    width: 56,
    aspectRatio: 0.68,
    borderRadius: 5,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spoilerBadge: {
    position: 'absolute',
    padding: 5,
    borderRadius: 5,
    backgroundColor: 'rgba(6,14,26,0.82)',
    borderWidth: 1,
    borderColor: colors.line,
  },
  episodeNumber: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 0.8 },
  episodeRowActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  episodeInfoColumn: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
  syncBanner: {
    marginHorizontal: spacing.page,
    marginBottom: 6,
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
  episodeHeroStill: {
    marginHorizontal: spacing.page,
    marginTop: 8,
    aspectRatio: 16 / 9,
    borderRadius: radius.card,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stillFallback: { alignItems: 'center', justifyContent: 'center' },
  spoilerOverlay: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(6,14,26,0.88)',
    borderWidth: 1,
    borderColor: colors.line,
  },
  spoilerOverlayText: { color: colors.highlight, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 0.7 },
  episodeHeaderBlock: { paddingHorizontal: spacing.page, marginTop: 16, gap: 6 },
  episodeMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 2 },
  notice: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 48 },
  noticeTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 16, marginTop: 12 },
  noticeBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  retryText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 12 },
  attribution: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 28, paddingHorizontal: spacing.page },
  pressed: { opacity: 0.78 },
});
