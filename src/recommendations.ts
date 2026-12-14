import type { FollowEntry, LibraryEntry } from './library';
import type { RatingEntry } from './rating';
import {
  getPersonAllCredits,
  loadDetails,
  loadRecommendations,
  loadTrending,
  type Details,
  type SearchItem,
} from './search';

export type RecommendationShelf = {
  id: string;
  eyebrow: string;
  title: string;
  items: SearchItem[];
};

const MAX_SEEDS = 3;
const MAX_SHELF_ITEMS = 12;

function mediaKey(mediaType: 'movie' | 'tv', id: number): string {
  return `${mediaType}-${id}`;
}

/** Converts a movie or show LibraryEntry into a SearchItem for PosterCard and DetailsPage. */
export function libraryEntryToSearchItem(entry: LibraryEntry): SearchItem | null {
  if (entry.mediaType !== 'movie' && entry.mediaType !== 'tv') return null;
  return {
    id: entry.tmdbId,
    media_type: entry.mediaType,
    title: entry.mediaType === 'movie' ? entry.title : undefined,
    name: entry.mediaType === 'tv' ? entry.title : undefined,
    poster_path: entry.posterPath ?? null,
    release_date: entry.mediaType === 'movie' && entry.year ? `${entry.year}-01-01` : undefined,
    first_air_date: entry.mediaType === 'tv' && entry.year ? `${entry.year}-01-01` : undefined,
  };
}

/** Returns sorted watchlist movies and shows (most recently updated first). */
export function getWatchlistItems(libraryItems: Record<string, LibraryEntry>): SearchItem[] {
  return Object.values(libraryItems)
    .filter((entry) => entry.inWatchlist && (entry.mediaType === 'movie' || entry.mediaType === 'tv'))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(libraryEntryToSearchItem)
    .filter((item): item is SearchItem => item !== null);
}

/** Selects up to MAX_SEEDS top-rated movies/shows to drive transparent recommendations. */
export function getTopRatedSeeds(ratings: Record<string, RatingEntry>): RatingEntry[] {
  return Object.values(ratings)
    .filter(
      (entry) =>
        (entry.mediaType === 'movie' || entry.mediaType === 'tv') &&
        typeof entry.tmdbId === 'number' &&
        entry.tmdbId > 0,
    )
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, MAX_SEEDS);
}

/**
 * Builds Home hero items (Trending This Week) and personalized recommendation
 * shelves from the user's highest-rated titles, filtering out watched items.
 */
export async function buildHomeRecommendations(
  ratings: Record<string, RatingEntry>,
  libraryItems: Record<string, LibraryEntry>,
  followedPeople: Record<number, FollowEntry> = {},
): Promise<{ heroItems: Details[]; shelves: RecommendationShelf[]; hasPersonalizedSeeds: boolean }> {
  const excludedKeys = new Set<string>();
  Object.values(libraryItems).forEach((entry) => {
    if ((entry.watched || entry.inWatchlist) && (entry.mediaType === 'movie' || entry.mediaType === 'tv')) {
      excludedKeys.add(mediaKey(entry.mediaType, entry.tmdbId));
    }
  });
  Object.values(ratings).forEach((entry) => {
    if ((entry.mediaType === 'movie' || entry.mediaType === 'tv') && typeof entry.tmdbId === 'number') {
      excludedKeys.add(mediaKey(entry.mediaType, entry.tmdbId));
    }
  });

  const seeds = getTopRatedSeeds(ratings);
  const topFollowed = Object.values(followedPeople)
    .sort((a, b) => b.followedAt - a.followedAt)
    .slice(0, 2);

  const seenKeys = new Set<string>(excludedKeys);
  const shelves: RecommendationShelf[] = [];

  if (seeds.length > 0) {
    seeds.forEach((seed) => {
      if (seed.mediaType === 'movie' || seed.mediaType === 'tv') {
        seenKeys.add(mediaKey(seed.mediaType, seed.tmdbId!));
      }
    });
  }

  const [trendingResult, ...restResults] = await Promise.allSettled([
    loadTrending(),
    ...seeds.map((seed) =>
      loadRecommendations({
        id: seed.tmdbId!,
        media_type: seed.mediaType as 'movie' | 'tv',
        title: seed.mediaType === 'movie' ? seed.title : undefined,
        name: seed.mediaType === 'tv' ? seed.title : undefined,
      }),
    ),
    ...topFollowed.map((person) =>
      loadDetails({
        id: person.personId,
        media_type: 'person',
        name: person.name,
      }),
    ),
  ]);

  const seedResults = restResults.slice(0, seeds.length);
  const followedResults = restResults.slice(seeds.length);

  seedResults.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    const seed = seeds[index];
    const items = result.value as SearchItem[];
    const uniqueItems: SearchItem[] = [];
    for (const candidate of items) {
      if (candidate.media_type !== 'movie' && candidate.media_type !== 'tv') continue;
      const key = mediaKey(candidate.media_type, candidate.id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      uniqueItems.push(candidate);
      if (uniqueItems.length >= MAX_SHELF_ITEMS) break;
    }

    if (uniqueItems.length > 0) {
      shelves.push({
        id: `seed-${seed.targetKey}`,
        eyebrow: `RATED ${seed.score}/100`,
        title: `Because you liked ${seed.title}`,
        items: uniqueItems,
      });
    }
  });

  followedResults.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    const person = topFollowed[index];
    const details = result.value as Details;
    const credits = getPersonAllCredits(details);
    const uniqueItems: SearchItem[] = [];
    for (const { item } of credits) {
      if (item.media_type !== 'movie' && item.media_type !== 'tv') continue;
      const key = mediaKey(item.media_type, item.id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      uniqueItems.push(item);
      if (uniqueItems.length >= MAX_SHELF_ITEMS) break;
    }

    if (uniqueItems.length > 0) {
      shelves.push({
        id: `person-${person.personId}`,
        eyebrow: 'FOLLOWING',
        title: `Featuring ${person.name}`,
        items: uniqueItems,
      });
    }
  });

  const trendingPool =
    trendingResult.status === 'fulfilled'
      ? [...trendingResult.value]
      : [];
  for (let i = trendingPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [trendingPool[i], trendingPool[j]] = [trendingPool[j], trendingPool[i]];
  }
  const rawHeroItems = trendingPool.slice(0, 5);

  const heroDetailsSettled = await Promise.allSettled(
    rawHeroItems.map((item) => loadDetails(item)),
  );
  const heroItems: Details[] = rawHeroItems.map((item, index) => {
    const res = heroDetailsSettled[index];
    return res && res.status === 'fulfilled' ? res.value : item;
  });

  if (trendingResult.status === 'rejected' && shelves.length === 0) {
    throw trendingResult.reason;
  }

  return {
    heroItems,
    shelves,
    hasPersonalizedSeeds: seeds.length > 0 || topFollowed.length > 0,
  };
}
