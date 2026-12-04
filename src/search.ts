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
};

export type Details = SearchItem & {
  overview?: string;
  biography?: string;
  tagline?: string;
  runtime?: number;
  episode_run_time?: number[];
  number_of_episodes?: number;
  number_of_seasons?: number;
  birthday?: string;
  place_of_birth?: string;
  genres?: { id: number; name: string }[];
  images?: { logos?: { file_path: string; iso_639_1: string | null; vote_average: number }[] };
  credits?: { cast?: Credit[]; crew?: Credit[] };
  combined_credits?: { cast?: Credit[]; crew?: Credit[] };
  seasons?: SeasonSummary[];
};

export type SeasonSummary = { id: number; season_number: number; name: string; poster_path?: string | null; episode_count: number; air_date?: string };
export type Episode = { id: number; name: string; episode_number: number; still_path?: string | null; overview?: string; air_date?: string; runtime?: number; vote_average?: number };
export type SeasonDetails = { name: string; season_number: number; overview?: string; poster_path?: string | null; episodes: Episode[] };
export type GenreSelection = { id: number; name: string; mediaType: 'movie' | 'tv' };

type ResultPage = { results: SearchItem[]; total_pages: number };

function getToken() {
  const token = process.env.EXPO_PUBLIC_TMDB_ACCESS_TOKEN;
  if (!token || token.startsWith('replace_')) {
    throw new Error('TMDB token is missing. Add it to the local .env file and restart Expo.');
  }
  return token;
}

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${API_ROOT}${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url.toString(), {
    headers: { Accept: 'application/json', Authorization: `Bearer ${getToken()}` },
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('TMDB rejected the token. Check the TMDB read token in .env.');
    if (response.status === 429) throw new Error('TMDB is busy. Please try again in a moment.');
    throw new Error(`Could not reach TMDB (${response.status}). Please try again.`);
  }
  return response.json() as Promise<T>;
}

export async function searchTitles(query: string) {
  const params = { query, include_adult: 'false', language: 'en-US', page: '1' };
  const response = await get<ResultPage>('/search/multi', params);
  return response.results
    .filter((item) => item.media_type === 'person' ? Boolean(item.profile_path) : Boolean(item.poster_path));
}

export async function loadDetails(item: SearchItem) {
  const append = item.media_type === 'person' ? 'combined_credits,images' : 'credits,images';
  return get<Details>(`/${item.media_type}/${item.id}`, {
    append_to_response: append,
    include_image_language: 'en,null',
  });
}

export async function loadSeason(showId: number, seasonNumber: number) {
  return get<SeasonDetails>(`/tv/${showId}/season/${seasonNumber}`, { language: 'en-US' });
}

export async function loadRecommendations(item: SearchItem) {
  if (item.media_type === 'person') return [];
  const response = await get<ResultPage>(`/${item.media_type}/${item.id}/recommendations`, { language: 'en-US', page: '1' });
  return response.results
    .filter((entry) => Boolean(entry.poster_path))
    .map((entry) => ({ ...entry, media_type: item.media_type }));
}

export async function loadGenreItems(genre: GenreSelection) {
  const response = await get<ResultPage>(`/discover/${genre.mediaType}`, {
    with_genres: String(genre.id),
    sort_by: 'popularity.desc',
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });
  return response.results.filter((entry) => Boolean(entry.poster_path)).map((entry) => ({ ...entry, media_type: genre.mediaType }));
}

export function imagePath(path?: string | null, size = 'w500') {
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
