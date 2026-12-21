export type TraitKey = 'enjoyment' | 'funny' | 'story' | 'visuals' | 'audio' | 'pacing';

export type TraitDefinition = {
  key: TraitKey;
  label: string;
  weight: number;
};

export type TraitScores = Partial<Record<TraitKey, number>>;

export type RatingEntry = {
  targetKey: string;
  title: string;
  subtitle?: string;
  mediaType?: 'movie' | 'tv' | 'season' | 'episode';
  tmdbId?: number;
  showId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  posterPath?: string | null;
  isComedy: boolean;
  traits: TraitScores;
  score: number;
  updatedAt: number;
};

export const COMEDY_TRAITS: TraitDefinition[] = [
  { key: 'enjoyment', label: 'Enjoyment', weight: 0.3 },
  { key: 'funny', label: 'Funny', weight: 0.4 },
  { key: 'story', label: 'Story', weight: 0.2 },
  { key: 'pacing', label: 'Pacing', weight: 0.1 },
];

export const STANDARD_TRAITS: TraitDefinition[] = [
  { key: 'enjoyment', label: 'Enjoyment', weight: 0.2 },
  { key: 'story', label: 'Story', weight: 0.4 },
  { key: 'visuals', label: 'Visuals', weight: 0.15 },
  { key: 'audio', label: 'Audio', weight: 0.15 },
  { key: 'pacing', label: 'Pacing', weight: 0.1 },
];

export function isComedyGenre(genres?: { id?: number; name: string }[]): boolean {
  return Boolean(genres?.some((genre) => genre.name.toLowerCase() === 'comedy' || genre.id === 35));
}

export function getTraitDefinitions(isComedy: boolean): TraitDefinition[] {
  return isComedy ? COMEDY_TRAITS : STANDARD_TRAITS;
}

export function createInitialTraits(isComedy: boolean, existing?: TraitScores): TraitScores {
  const definitions = getTraitDefinitions(isComedy);
  const next: TraitScores = {};
  definitions.forEach((trait) => {
    const raw = existing?.[trait.key];
    next[trait.key] = typeof raw === 'number' ? clampTrait(raw) : 7;
  });
  return next;
}

export function clampTrait(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(10, Math.round(value * 100) / 100));
}

/** Computes the weighted score out of 100 from 0-10 trait values. */
export function computeWeightedScore(isComedy: boolean, traits: TraitScores): number {
  const definitions = getTraitDefinitions(isComedy);
  const weightedOutOfTen = definitions.reduce((sum, trait) => {
    const value = clampTrait(traits[trait.key] ?? 0);
    return sum + value * trait.weight;
  }, 0);
  return Math.round(weightedOutOfTen * 100) / 10;
}

export function movieRatingKey(movieId: number) {
  return `movie-${movieId}`;
}

export function showRatingKey(showId: number) {
  return `tv-${showId}`;
}

export function episodeRatingKey(showId: number, seasonNumber: number, episodeNumber: number) {
  return `episode-${showId}-s${seasonNumber}-e${episodeNumber}`;
}

export function seasonRatingKey(showId: number, seasonNumber: number) {
  return `season-${showId}-s${seasonNumber}`;
}

/**
 * Computes the average score (0-100) for a season from its rated episodes.
 * Returns null if no episodes in that season are rated.
 */
export function computeSeasonRollup(
  ratings: Record<string, RatingEntry>,
  showId: number,
  seasonNumber: number,
): number | null {
  const episodes = Object.values(ratings).filter(
    (entry) =>
      entry.mediaType === 'episode' &&
      entry.showId === showId &&
      entry.seasonNumber === seasonNumber,
  );
  if (episodes.length === 0) return null;
  const sum = episodes.reduce((acc, ep) => acc + ep.score, 0);
  return Math.round((sum / episodes.length) * 10) / 10;
}

export function computeSeasonEpisodeRollup(
  ratings: Record<string, RatingEntry>,
  showId: number,
  seasonNumber: number,
  episodeNumbers?: number[],
): number | null {
  const allowed = episodeNumbers ? new Set(episodeNumbers) : null;
  const episodes = Object.values(ratings).filter((entry) =>
    entry.mediaType === 'episode' && entry.showId === showId && entry.seasonNumber === seasonNumber &&
    (!allowed || (typeof entry.episodeNumber === 'number' && allowed.has(entry.episodeNumber))),
  );
  if (episodes.length === 0) return null;
  return Math.round((episodes.reduce((sum, entry) => sum + entry.score, 0) / episodes.length) * 10) / 10;
}

/**
 * Computes the average score (0-100) for a TV show from episode ratings only.
 */
export function computeShowRollup(
  ratings: Record<string, RatingEntry>,
  showId: number,
): number | null {
  const episodes = Object.values(ratings).filter((entry) => entry.mediaType === 'episode' && entry.showId === showId);
  if (episodes.length === 0) return null;
  return Math.round((episodes.reduce((sum, item) => sum + item.score, 0) / episodes.length) * 10) / 10;
}
