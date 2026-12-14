import type { LibraryEntry } from './library';
import { loadDetails, loadSeason, type Details, type SearchItem } from './search';

export type CalendarEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  mediaType: 'movie' | 'tv';
  posterPath: string | null;
  item: SearchItem;
};

export type MonthPosterItem = {
  key: string;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string | null;
  episodeCount: number;
  releaseDay?: string;
  item: SearchItem;
};

type ShowDetailsWithNext = Details & {
  next_episode_to_air?: {
    air_date?: string;
    episode_number?: number;
    season_number?: number;
    name?: string;
  } | null;
};

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Loads upcoming (not yet aired/released) episodes for ongoing/followed shows
 * and upcoming release dates for watchlist movies.
 */
export async function loadCalendarData(
  libraryItems: Record<string, LibraryEntry>,
): Promise<{ events: CalendarEvent[] }> {
  const today = todayDateString();
  const showIds = new Set<number>();
  const watchlistMovieIds = new Set<number>();

  Object.values(libraryItems).forEach((entry) => {
    if (entry.mediaType === 'tv' && (entry.inWatchlist || entry.watched)) {
      showIds.add(entry.tmdbId);
    } else if (entry.mediaType === 'episode' && typeof entry.showId === 'number' && entry.showId > 0) {
      showIds.add(entry.showId);
    } else if (entry.mediaType === 'movie' && entry.inWatchlist) {
      watchlistMovieIds.add(entry.tmdbId);
    }
  });

  const [showResults, movieResults] = await Promise.all([
    Promise.allSettled(
      Array.from(showIds).map((id) =>
        loadDetails({ id, media_type: 'tv' }) as Promise<ShowDetailsWithNext>,
      ),
    ),
    Promise.allSettled(
      Array.from(watchlistMovieIds).map((id) =>
        loadDetails({ id, media_type: 'movie' }),
      ),
    ),
  ]);

  const events: CalendarEvent[] = [];
  const seasonFetches: Promise<void>[] = [];

  showResults.forEach((result) => {
    if (result.status !== 'fulfilled') return;
    const details = result.value;
    const status = (details.status ?? '').toLowerCase();
    if (status === 'ended' || status === 'canceled') return;

    const title = details.name ?? details.title ?? 'Untitled Show';
    const item: SearchItem = {
      id: details.id,
      media_type: 'tv',
      name: title,
      poster_path: details.poster_path ?? null,
      first_air_date: details.first_air_date,
      vote_average: details.vote_average,
    };

    const seasonNumber =
      details.next_episode_to_air?.season_number ?? details.number_of_seasons ?? 0;

    if (seasonNumber > 0) {
      seasonFetches.push(
        loadSeason(details.id, seasonNumber)
          .then((season) => {
            let addedFromSeason = false;
            season.episodes.forEach((ep) => {
              if (!ep.air_date || ep.air_date < today) return;
              addedFromSeason = true;
              events.push({
                id: `tv-${details.id}-s${seasonNumber}-e${ep.episode_number}`,
                date: ep.air_date,
                title,
                mediaType: 'tv',
                posterPath: details.poster_path ?? null,
                item,
              });
            });
            if (!addedFromSeason && details.next_episode_to_air?.air_date && details.next_episode_to_air.air_date >= today) {
              events.push({
                id: `tv-${details.id}-${details.next_episode_to_air.air_date}`,
                date: details.next_episode_to_air.air_date,
                title,
                mediaType: 'tv',
                posterPath: details.poster_path ?? null,
                item,
              });
            }
          })
          .catch(() => {
            if (details.next_episode_to_air?.air_date && details.next_episode_to_air.air_date >= today) {
              events.push({
                id: `tv-${details.id}-${details.next_episode_to_air.air_date}`,
                date: details.next_episode_to_air.air_date,
                title,
                mediaType: 'tv',
                posterPath: details.poster_path ?? null,
                item,
              });
            }
          }),
      );
    } else if (details.next_episode_to_air?.air_date && details.next_episode_to_air.air_date >= today) {
      events.push({
        id: `tv-${details.id}-${details.next_episode_to_air.air_date}`,
        date: details.next_episode_to_air.air_date,
        title,
        mediaType: 'tv',
        posterPath: details.poster_path ?? null,
        item,
      });
    }
  });

  await Promise.all(seasonFetches);

  movieResults.forEach((result) => {
    if (result.status !== 'fulfilled') return;
    const details = result.value;
    const releaseDate = details.release_date;
    if (!releaseDate || releaseDate < today) return;
    const title = details.title ?? details.name ?? 'Untitled Movie';
    events.push({
      id: `movie-${details.id}-${releaseDate}`,
      date: releaseDate,
      title,
      mediaType: 'movie',
      posterPath: details.poster_path ?? null,
      item: {
        id: details.id,
        media_type: 'movie',
        title,
        poster_path: details.poster_path ?? null,
        release_date: releaseDate,
        vote_average: details.vote_average,
      },
    });
  });

  events.sort((a, b) => a.date.localeCompare(b.date));
  return { events };
}

export function groupMonthPosters(events: CalendarEvent[]): MonthPosterItem[] {
  const byKey = new Map<string, MonthPosterItem>();
  events.forEach((event) => {
    const key = `${event.mediaType}-${event.item.id}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.episodeCount += 1;
    } else {
      byKey.set(key, {
        key,
        mediaType: event.mediaType,
        title: event.title,
        posterPath: event.posterPath,
        episodeCount: event.mediaType === 'tv' ? 1 : 0,
        releaseDay: event.mediaType === 'movie' ? event.date.slice(8, 10) : undefined,
        item: event.item,
      });
    }
  });
  return Array.from(byKey.values());
}

export function formatDateKey(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function getMonthDaysGrid(year: number, monthIndex: number): (number | null)[] {
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}
