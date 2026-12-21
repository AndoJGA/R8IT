import { loadCachedJson, saveCachedJson } from './offlineCache';

const API_ROOT = 'https://api.themoviedb.org/3';
const IMAGE_ROOT = 'https://image.tmdb.org/t/p';

export type Category = 'All' | 'Movies' | 'Shows' | 'People';
export type MediaType = 'movie' | 'tv' | 'person';

export type SearchItem = {
  id: number;
  media_type: MediaType;
  title?: string;
  name?: string;
  poster_path?: string | null;
  profile_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  known_for_department?: string;
  known_for?: SearchItem[];
  backdrop_path?: string | null;
  overview?: string;
  popularity?: number;
  genre_ids?: number[];
  origin_country?: string[];
  original_language?: string;
};

export type Credit = {
  id: number;
  media_type?: MediaType;
  title?: string;
  name?: string;
  poster_path?: string | null;
  profile_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  character?: string;
  job?: string;
  department?: string;
  known_for_department?: string;
  vote_average?: number;
};

export type Creator = {
  id: number;
  name: string;
  profile_path?: string | null;
};

export type LogoImage = {
  file_path: string;
  iso_639_1: string | null;
  vote_average: number;
  aspect_ratio?: number;
  width?: number;
  height?: number;
};
export type PosterImage = { file_path: string; iso_639_1: string | null; vote_average: number };

export type Details = SearchItem & {
  overview?: string;
  biography?: string;
  tagline?: string;
  status?: string;
  runtime?: number;
  episode_run_time?: number[];
  number_of_episodes?: number;
  number_of_seasons?: number;
  last_air_date?: string;
  birthday?: string;
  place_of_birth?: string;
  genres?: { id: number; name: string }[];
  networks?: { id: number; name: string }[];
  created_by?: Creator[];
  images?: { logos?: LogoImage[]; posters?: PosterImage[] };
  credits?: { cast?: Credit[]; crew?: Credit[] };
  combined_credits?: { cast?: Credit[]; crew?: Credit[] };
  seasons?: SeasonSummary[];
};

export type SeasonSummary = { id: number; season_number: number; name: string; poster_path?: string | null; episode_count: number; air_date?: string };
export type Episode = {
  id: number;
  name: string;
  episode_number: number;
  season_number?: number;
  still_path?: string | null;
  overview?: string;
  air_date?: string;
  runtime?: number;
  vote_average?: number;
  guest_stars?: Credit[];
  crew?: Credit[];
};
export type SeasonDetails = { name: string; season_number: number; overview?: string; poster_path?: string | null; air_date?: string; episodes: Episode[] };
export type GenreSelection = {
  id: number;
  tvId?: number;
  name: string;
  mediaType: 'all' | 'movie' | 'tv';
  iconKey?: string;
};

export const DISCOVERY_GENRES: GenreSelection[] = [
  { id: 28, tvId: 10759, name: 'Action & Adventure', mediaType: 'all', iconKey: 'action' },
  { id: 35, tvId: 35, name: 'Comedy', mediaType: 'all', iconKey: 'comedy' },
  { id: 18, tvId: 18, name: 'Drama', mediaType: 'all', iconKey: 'drama' },
  { id: 878, tvId: 10765, name: 'Sci-Fi & Fantasy', mediaType: 'all', iconKey: 'scifi' },
  { id: 80, tvId: 80, name: 'Crime', mediaType: 'all', iconKey: 'crime' },
  { id: 9648, tvId: 9648, name: 'Mystery', mediaType: 'all', iconKey: 'mystery' },
  { id: 16, tvId: 16, name: 'Animation', mediaType: 'all', iconKey: 'animation' },
  { id: 99, tvId: 99, name: 'Documentary', mediaType: 'all', iconKey: 'documentary' },
  { id: 10751, tvId: 10751, name: 'Family', mediaType: 'all', iconKey: 'family' },
];

type ResultPage = { results: SearchItem[]; total_pages: number };

function getToken() {
  const token = process.env.EXPO_PUBLIC_TMDB_ACCESS_TOKEN;
  if (!token || token.startsWith('replace_')) {
    throw new Error('TMDB token is missing. Add it to the local .env file and restart Expo.');
  }
  return token;
}

const MAX_CACHE_ENTRIES = 150;
const CACHE_TTL_MS = 10 * 60 * 1000;
const responseCache = new Map<string, { data: unknown; expiresAt: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

function rememberResponse(cacheKey: string, data: unknown) {
  if (!responseCache.has(cacheKey) && responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

function hashCacheKey(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function persistentTtl(url: string): number {
  if (url.includes('/trending/')) return 30 * 60 * 1000;
  if (url.includes('/search/')) return 30 * 60 * 1000;
  if (url.includes('/discover/') || url.includes('/recommendations')) return 6 * 60 * 60 * 1000;
  return 24 * 60 * 60 * 1000;
}

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${API_ROOT}${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const cacheKey = url.toString();
  const persistentKey = `tmdb_api_${hashCacheKey(cacheKey)}`;

  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    // Refresh insertion order for LRU eviction.
    responseCache.delete(cacheKey);
    responseCache.set(cacheKey, cached);
    return cached.data as T;
  }
  if (cached) {
    responseCache.delete(cacheKey);
  }

  const inflight = inflightRequests.get(cacheKey);
  if (inflight) return inflight as Promise<T>;

  const diskCached = await loadCachedJson<{ url: string; data: T }>(persistentKey, persistentTtl(cacheKey));
  if (diskCached?.url === cacheKey) {
    rememberResponse(cacheKey, diskCached.data);
    return diskCached.data;
  }
  const staleDiskCache = await loadCachedJson<{ url: string; data: T }>(persistentKey);

  const requestPromise = (async () => {
    const response = await fetch(cacheKey, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${getToken()}` },
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error('TMDB rejected the token. Check the TMDB read token in .env.');
      if (response.status === 429) throw new Error('TMDB is busy. Please try again in a moment.');
      throw new Error(`Could not reach TMDB (${response.status}). Please try again.`);
    }
    const data = (await response.json()) as T;
    rememberResponse(cacheKey, data);
    await saveCachedJson(persistentKey, { url: cacheKey, data });
    return data;
  })();

  const requestWithOfflineFallback = requestPromise.catch((error: unknown) => {
    if (staleDiskCache?.url === cacheKey) {
      rememberResponse(cacheKey, staleDiskCache.data);
      return staleDiskCache.data;
    }
    throw error;
  });
  inflightRequests.set(cacheKey, requestWithOfflineFallback);
  try {
    return await requestWithOfflineFallback as T;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

async function checkEligibility(items: SearchItem[], concurrency = 4): Promise<boolean[]> {
  const results: boolean[] = [];
  for (let index = 0; index < items.length; index += concurrency) {
    results.push(...await Promise.all(items.slice(index, index + concurrency).map(isEligibleWithDetails)));
  }
  return results;
}

export async function searchTitles(query: string) {
  const params = { query, include_adult: 'false', language: 'en-US', page: '1' };
  const response = await get<ResultPage>('/search/multi', params);
  const candidates = response.results.filter((item) => item.media_type === 'person' ? Boolean(item.profile_path) : Boolean(item.poster_path));
  const eligible = await checkEligibility(candidates);
  return candidates.filter((item, index) => eligible[index]);
}

export async function loadDetails(item: SearchItem) {
  const append = item.media_type === 'person' ? 'combined_credits,images' : 'credits,images';
  const details = await get<Details>(`/${item.media_type}/${item.id}`, {
    append_to_response: append,
    include_image_language: 'en,null',
  });
  return { ...details, media_type: item.media_type };
}

export function getTextlessPoster(details: Details): string | null {
  const posters = details.images?.posters ?? [];
  return [...posters]
    .filter((poster) => poster.iso_639_1 === null && Boolean(poster.file_path))
    .sort((a, b) => b.vote_average - a.vote_average)[0]?.file_path ?? null;
}

export async function loadSeason(showId: number, seasonNumber: number) {
  return get<SeasonDetails>(`/tv/${showId}/season/${seasonNumber}`, { language: 'en-US' });
}

export type EpisodeGroupSummary = {
  id: string;
  name: string;
  description: string;
  episode_count: number;
  group_count: number;
  type: number;
};

export type EpisodeGroupItem = {
  id: string;
  name: string;
  order: number;
  episodes: {
    id: number;
    name: string;
    season_number: number;
    episode_number: number;
    order: number;
  }[];
};

export type EpisodeGroupDetails = {
  id: string;
  name: string;
  description: string;
  type: number;
  groups: EpisodeGroupItem[];
};

export async function loadEpisodeGroups(showId: number): Promise<EpisodeGroupSummary[]> {
  const response = await get<{ results?: EpisodeGroupSummary[] }>(`/tv/${showId}/episode_groups`, {
    language: 'en-US',
  });
  return response.results ?? [];
}

export async function loadEpisodeGroupDetails(groupId: string): Promise<EpisodeGroupDetails> {
  return get<EpisodeGroupDetails>(`/tv/episode_group/${groupId}`, { language: 'en-US' });
}

export async function loadEpisode(showId: number, seasonNumber: number, episodeNumber: number) {
  return get<Episode>(`/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`, {
    language: 'en-US',
    append_to_response: 'credits',
  });
}

export async function loadRecommendations(item: SearchItem) {
  if (item.media_type === 'person') return [];
  const response = await get<ResultPage>(`/${item.media_type}/${item.id}/recommendations`, { language: 'en-US', page: '1' });
  const candidates = response.results.filter((entry) => Boolean(entry.poster_path)).map((entry) => ({ ...entry, media_type: item.media_type }));
  const eligible = await checkEligibility(candidates);
  return candidates.filter((entry, index) => eligible[index]);
}

export async function loadTrending() {
  const response = await get<ResultPage>('/trending/all/week', { language: 'en-US', page: '1' });
  const candidates = response.results.filter(
    (entry) => (entry.media_type === 'movie' || entry.media_type === 'tv') && Boolean(entry.poster_path) && isEligibleProduction(entry),
  );
  const eligible = await checkEligibility(candidates);
  return candidates.filter((entry, index) => eligible[index]);
}

async function discoverGenreByMedia(mediaType: 'movie' | 'tv', genreId: number) {
  const response = await get<ResultPage>(`/discover/${mediaType}`, {
    with_genres: String(genreId),
    sort_by: 'popularity.desc',
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });
  const candidates = response.results.filter((entry) => Boolean(entry.poster_path)).map((entry) => ({ ...entry, media_type: mediaType }));
  const eligible = await checkEligibility(candidates);
  return candidates.filter((entry, index) => eligible[index]);
}

const EXCLUDED_TV_GENRES = new Set([10764, 10767, 10763]);
const EXCLUDED_TV_NAME = /late[\s-]?night|talk show|award(?:s)?(?: show| ceremony)?|music(?: show| program| video| awards?)|mtv|variety show|concert series/i;
const EXCLUDED_TV_NETWORK = /\bmtv(?:2)?\b/i;
const excludedShowIds = new Set<number>();
const eligibleShowIds = new Set<number>();

export function isEligibleProduction(item: SearchItem): boolean {
  if (item.media_type === 'person') return true;
  if (!item.poster_path) return false;
  if (item.media_type !== 'tv') return true;
  if (excludedShowIds.has(item.id) || item.genre_ids?.some((id) => EXCLUDED_TV_GENRES.has(id))) return false;
  return !EXCLUDED_TV_NAME.test(item.name ?? item.title ?? '');
}

export async function isEligibleWithDetails(item: SearchItem): Promise<boolean> {
  if (!isEligibleProduction(item)) return false;
  if (item.media_type !== 'tv') return true;
  if (eligibleShowIds.has(item.id)) return true;
  const cacheKey = `tv_eligibility_${item.id}`;
  const cached = await loadCachedJson<boolean>(cacheKey);
  if (cached !== null) {
    if (!cached) excludedShowIds.add(item.id);
    else eligibleShowIds.add(item.id);
    return cached;
  }
  try {
    const details = await get<Details>(`/tv/${item.id}`, { language: 'en-US' });
    const eligible = !details.genres?.some((genre) => EXCLUDED_TV_GENRES.has(genre.id)) &&
      !EXCLUDED_TV_NAME.test(details.name ?? '') &&
      !(details.networks ?? []).some((network) => EXCLUDED_TV_NETWORK.test(network.name));
    await saveCachedJson(cacheKey, eligible);
    if (!eligible) {
      excludedShowIds.add(item.id);
      return false;
    }
    eligibleShowIds.add(item.id);
    return true;
  } catch {
    return false;
  }
}

export async function loadGenreItems(genre: GenreSelection) {
  if (genre.mediaType === 'all') {
    const [movies, shows] = await Promise.all([
      discoverGenreByMedia('movie', genre.id),
      discoverGenreByMedia('tv', genre.tvId ?? genre.id),
    ]);
    return [...movies, ...shows].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  }
  return discoverGenreByMedia(genre.mediaType, genre.id);
}

export function imagePath(path?: string | null, size = 'w342') {
  return path ? `${IMAGE_ROOT}/${size}${path}` : undefined;
}

export function imageFor(item: SearchItem) {
  const path = item.media_type === 'person' ? item.profile_path : item.poster_path;
  return imagePath(path);
}

export function displayTitle(item: SearchItem) {
  return item.title ?? item.name ?? 'Untitled';
}

export function yearFor(item: SearchItem) {
  return (item.release_date ?? item.first_air_date ?? '').slice(0, 4);
}

export function categoryFor(item: SearchItem) {
  if (item.media_type === 'movie') return 'MOVIE';
  if (item.media_type === 'tv') return 'SERIES';
  return item.known_for_department === 'Directing' ? 'DIRECTOR' : 'ACTOR';
}

export function formatRuntime(minutes?: number) {
  if (!minutes || minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!hours) return `${mins}m`;
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

export function creditToSearchItem(credit: Credit): SearchItem {
  const mediaType: MediaType = credit.media_type ?? (credit.title ? 'movie' : credit.first_air_date ? 'tv' : 'person');
  return {
    id: credit.id,
    media_type: mediaType,
    title: credit.title,
    name: credit.name,
    poster_path: credit.poster_path,
    profile_path: credit.profile_path,
    release_date: credit.release_date,
    first_air_date: credit.first_air_date,
    vote_average: credit.vote_average,
    known_for_department: credit.known_for_department ?? (credit.job === 'Director' ? 'Directing' : undefined),
  };
}

export type PersonCreditItem = {
  item: SearchItem;
  roles: string[];
};

/** Combines everything a person worked on (cast + crew) and sorts highest to lowest rating. */
export function getPersonAllCredits(details: Details): PersonCreditItem[] {
  const combined = [...(details.combined_credits?.cast ?? []), ...(details.combined_credits?.crew ?? [])]
    .filter((entry) => Boolean(entry.poster_path) && isEligibleProduction(creditToSearchItem(entry)));

  const byMediaKey = new Map<string, { credit: Credit; roles: string[] }>();
  combined.forEach((credit) => {
    const item = creditToSearchItem(credit);
    if (item.media_type === 'person') return;
    const key = `${item.media_type}-${item.id}`;
    const role = credit.character || credit.job || '';
    const existing = byMediaKey.get(key);
    if (existing) {
      if (role && !existing.roles.includes(role)) existing.roles.push(role);
      if ((credit.vote_average ?? 0) > (existing.credit.vote_average ?? 0)) {
        existing.credit = credit;
      }
    } else {
      byMediaKey.set(key, { credit, roles: role ? [role] : [] });
    }
  });

  return Array.from(byMediaKey.values())
    .sort((a, b) => {
      const ratingDiff = (b.credit.vote_average ?? 0) - (a.credit.vote_average ?? 0);
      if (ratingDiff !== 0) return ratingDiff;
      const dateA = a.credit.release_date ?? a.credit.first_air_date ?? '';
      const dateB = b.credit.release_date ?? b.credit.first_air_date ?? '';
      return dateB.localeCompare(dateA);
    })
    .map(({ credit, roles }) => ({
      item: creditToSearchItem(credit),
      roles,
    }));
}

export function getTitleDirectors(details: Details): Credit[] {
  const crew = details.credits?.crew ?? [];
  return crew.filter((member) => member.job === 'Director');
}

export function getTitleLogo(details: Details): { uri: string; aspectRatio: number } | undefined {
  const logos = (details.images?.logos ?? []).filter(
    (logo) => Boolean(logo.file_path) && !logo.file_path.toLowerCase().endsWith('.svg'),
  );
  if (logos.length === 0) return undefined;

  const rank = (iso: string | null) => (iso === 'en' ? 0 : iso === null ? 1 : 2);
  const sorted = [...logos].sort((a, b) => {
    const langDiff = rank(a.iso_639_1) - rank(b.iso_639_1);
    if (langDiff !== 0) return langDiff;
    return (b.vote_average ?? 0) - (a.vote_average ?? 0);
  });

  const best = sorted[0];
  const uri = imagePath(best.file_path, 'w500');
  if (!uri) return undefined;

  const ratio =
    best.aspect_ratio && best.aspect_ratio > 0
      ? best.aspect_ratio
      : best.width && best.height && best.height > 0
        ? best.width / best.height
        : 2.6;
  return { uri, aspectRatio: Math.max(1.2, Math.min(5, ratio)) };
}
