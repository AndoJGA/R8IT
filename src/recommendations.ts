import type { FollowEntry, LibraryEntry } from './library';
import type { RatingEntry } from './rating';
import {
  getPersonAllCredits,
  getTextlessPoster,
  loadDetails,
  loadRecommendations,
  loadTrending,
  isEligibleProduction,
  isEligibleWithDetails,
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
const MAX_SHELF_ITEMS = 9;
const MIN_RECOMMENDATION_SCORE = 50;
const MAX_FOLLOWING_ITEMS = 20;

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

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
  return shuffled(Object.values(ratings)
    .filter(
      (entry) =>
        (entry.mediaType === 'movie' || entry.mediaType === 'tv') && entry.score >= MIN_RECOMMENDATION_SCORE &&
        typeof entry.tmdbId === 'number' &&
        entry.tmdbId > 0,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)
  ).slice(0, MAX_SEEDS);
}

/**
 * Builds Home hero items (Trending This Week) and personalized recommendation
 * shelves from the user's highest-rated titles, filtering out rated and watchlisted items.
 */
export async function buildHomeRecommendations(
  ratings: Record<string, RatingEntry>,
  libraryItems: Record<string, LibraryEntry>,
  followedPeople: Record<number, FollowEntry> = {},
): Promise<{ heroItems: Details[]; shelves: RecommendationShelf[]; hasPersonalizedSeeds: boolean }> {
  const excludedKeys = new Set<string>();
  Object.values(libraryItems).forEach((entry) => {
    if (entry.inWatchlist && (entry.mediaType === 'movie' || entry.mediaType === 'tv')) {
      excludedKeys.add(mediaKey(entry.mediaType, entry.tmdbId));
    }
  });
  Object.values(ratings).forEach((entry) => {
    if ((entry.mediaType === 'movie' || entry.mediaType === 'tv') && typeof entry.tmdbId === 'number') {
      excludedKeys.add(mediaKey(entry.mediaType, entry.tmdbId));
    }
  });

  const seeds = getTopRatedSeeds(ratings);
  const allFollowed = Object.values(followedPeople)
    .sort((a, b) => b.followedAt - a.followedAt)
    .slice(0, 20);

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
    ...allFollowed.map((person) =>
      loadDetails({
        id: person.personId,
        media_type: 'person',
        name: person.name,
      }),
    ),
  ]);

  const seedResults = restResults.slice(0, seeds.length);
  const followedResults = restResults.slice(seeds.length);
  let recommendationCount = 0;

  seedResults.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    const seed = seeds[index];
    const items = result.value as SearchItem[];
    const uniqueItems: SearchItem[] = [];
    for (const candidate of items) {
      if (recommendationCount >= MAX_SHELF_ITEMS) break;
      if ((candidate.media_type !== 'movie' && candidate.media_type !== 'tv') || !isEligibleProduction(candidate)) continue;
      const key = mediaKey(candidate.media_type, candidate.id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      uniqueItems.push(candidate);
      recommendationCount += 1;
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

  const followingCandidates: Array<{ item: SearchItem; person: FollowEntry }> = [];
  for (let index = 0; index < followedResults.length; index += 1) {
    const result = followedResults[index];
    if (result.status !== 'fulfilled') continue;
    const credits = getPersonAllCredits(result.value as Details);
    const eligible: boolean[] = [];
    for (let creditIndex = 0; creditIndex < credits.length; creditIndex += 4) {
      eligible.push(...await Promise.all(credits.slice(creditIndex, creditIndex + 4).map(({ item }) => isEligibleWithDetails(item))));
    }
    for (const [creditIndex, { item }] of credits.entries()) {
      if (!eligible[creditIndex]) continue;
      if ((item.media_type !== 'movie' && item.media_type !== 'tv') || !isEligibleProduction(item)) continue;
      const key = mediaKey(item.media_type, item.id);
      followingCandidates.push({ item: { ...item, popularity: (item.vote_average ?? 0) * 10 }, person: allFollowed[index] });
    }
  }
  const stableFollowing = new Map<string, { item: SearchItem; person: FollowEntry }>();
  followingCandidates.forEach((candidate) => {
    const key = mediaKey(candidate.item.media_type as 'movie' | 'tv', candidate.item.id);
    if (seenKeys.has(key)) return;
    const current = stableFollowing.get(key);
    if (!current || candidate.person.followedAt > current.person.followedAt) stableFollowing.set(key, candidate);
  });
  const followingSelection = Array.from(stableFollowing.entries())
    .sort(([keyA, a], [keyB, b]) => {
      const hash = (value: string) => Array.from(value).reduce((sum, char) => ((sum * 31) + char.charCodeAt(0)) >>> 0, 7);
      return hash(keyA) - hash(keyB) || a.person.followedAt - b.person.followedAt;
    })
    .slice(0, MAX_FOLLOWING_ITEMS);
  if (followingSelection.length) shelves.push({ id: 'following-feed', eyebrow: 'FOLLOWING', title: 'From people you follow', items: followingSelection.map(([, value]) => value.item) });

  const trendingPool =
    trendingResult.status === 'fulfilled'
      ? [...trendingResult.value]
      : [];
  const rawHeroItems = trendingPool.filter((item) => !excludedKeys.has(mediaKey(item.media_type as 'movie' | 'tv', item.id))).slice(0, 5);

  const heroDetailsSettled = await Promise.allSettled(
    rawHeroItems.map((item) => loadDetails(item)),
  );
  const heroItems: Details[] = rawHeroItems.map((item, index) => {
    const res = heroDetailsSettled[index];
    if (!res || res.status !== 'fulfilled') return item;
    const details = res.value;
    const textlessPoster = getTextlessPoster(details);
    return textlessPoster ? { ...details, poster_path: textlessPoster } : details;
  });

  const randomizedShelves = shelves.map((shelf) => ({ ...shelf, items: shuffled(shelf.items) }));

  if (trendingResult.status === 'rejected' && shelves.length === 0) {
    throw trendingResult.reason;
  }

  return {
    heroItems,
    shelves: randomizedShelves,
    hasPersonalizedSeeds: seeds.length > 0 || allFollowed.length > 0,
  };
}
