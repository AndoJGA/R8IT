import {
  computeWeightedScore,
  episodeRatingKey,
  type RatingEntry,
  type TraitKey,
  type TraitScores,
} from './rating';
import type { EpisodeGroupDetails } from './search';

export type ImportMergeMode = 'skip' | 'overwrite';

export type ParsedSheetRow = {
  /** User-facing season number from the CSV/sheet. */
  userSeason: number;
  /** User-facing episode number from the CSV/sheet. */
  userEpisode: number;
  /** TMDB canonical season number (resolved via TMDB episode group when selected). */
  tmdbSeason: number;
  /** TMDB canonical episode number (resolved via TMDB episode group when selected). */
  tmdbEpisode: number;
  isComedy: boolean;
  traits: TraitScores;
  score: number;
  targetKey: string;
  mappingNote?: string;
};

export type SheetImportParseResult = {
  rows: ParsedSheetRow[];
  isComedyDetected: boolean;
  seasons: number[];
  mappingNotes: string[];
  errors: string[];
};

const STANDARD_TRAIT_COLUMNS: TraitKey[] = ['enjoyment', 'story', 'visuals', 'audio', 'pacing'];
const COMEDY_TRAIT_COLUMNS: TraitKey[] = ['enjoyment', 'funny', 'story', 'pacing'];

/** Splits a single CSV line respecting quoted values. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

function splitRow(rawLine: string): string[] {
  if (rawLine.includes('\t')) return rawLine.split('\t');
  if (rawLine.includes(',')) return splitCsvLine(rawLine);
  return rawLine.trim().split(/\s+/);
}

function detectHeader(cells: string[]): { isHeader: boolean; isComedy: boolean } {
  const joined = cells.map((c) => c.trim().toLowerCase()).join(' ');
  if (joined.startsWith('season') && joined.includes('episode')) {
    return {
      isHeader: true,
      isComedy: joined.includes('funny'),
    };
  }
  return { isHeader: false, isComedy: false };
}

function parseNumber(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Builds a lookup table from user (season, episode) -> TMDB (season_number, episode_number)
 * using a TMDB EpisodeGroupDetails payload fetched from `/tv/episode_group/{id}`.
 */
function buildEpisodeGroupLookup(
  group: EpisodeGroupDetails | null | undefined,
): Map<string, { seasonNumber: number; episodeNumber: number }> {
  const map = new Map<string, { seasonNumber: number; episodeNumber: number }>();
  if (!group?.groups) return map;

  const sortedGroups = [...group.groups].sort((a, b) => a.order - b.order);
  sortedGroups.forEach((seasonGroup, groupIdx) => {
    const userSeason = groupIdx + 1;
    const sortedEpisodes = [...seasonGroup.episodes].sort((a, b) => a.order - b.order);
    sortedEpisodes.forEach((ep, epIdx) => {
      const userEpisode = epIdx + 1;
      map.set(`${userSeason}-${userEpisode}`, {
        seasonNumber: ep.season_number,
        episodeNumber: ep.episode_number,
      });
    });
  });

  return map;
}

/**
 * Parses an exported Google Sheets `.csv` (or tab-separated) file into
 * structured rows ready for Firestore import, optionally resolving episode
 * numbering through a TMDB episode group fetched from the API.
 */
export function parseSheetText(
  rawText: string,
  showId: number,
  episodeGroup?: EpisodeGroupDetails | null,
  forceComedy?: boolean,
): SheetImportParseResult {
  const lines = rawText.split(/\r?\n/);
  const rows: ParsedSheetRow[] = [];
  const errors: string[] = [];
  const mappingNotes: string[] = [];
  const seasonSet = new Set<number>();
  const seenKeys = new Set<string>();
  const groupLookup = buildEpisodeGroupLookup(episodeGroup);

  let currentComedy = forceComedy ?? false;
  let isComedyDetected = false;

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const cells = splitRow(rawLine);
    // Skip blank separator rows like ",,,,," or "\t\t\t\t\t"
    if (cells.every((cell) => cell.trim() === '')) return;

    const header = detectHeader(cells);
    if (header.isHeader) {
      currentComedy = forceComedy ?? header.isComedy;
      if (header.isComedy) isComedyDetected = true;
      return;
    }

    const useComedy = forceComedy ?? currentComedy;
    const expectedTraits = useComedy ? COMEDY_TRAIT_COLUMNS : STANDARD_TRAIT_COLUMNS;
    const minColumns = 2 + expectedTraits.length;

    if (cells.length < minColumns) {
      errors.push(`Line ${index + 1}: expected ${minColumns} columns, got ${cells.length}.`);
      return;
    }

    const userSeason = parseNumber(cells[0]);
    const userEpisode = parseNumber(cells[1]);
    if (userSeason === null || userEpisode === null || userSeason < 0 || userEpisode < 0) {
      errors.push(`Line ${index + 1}: invalid season or episode number.`);
      return;
    }

    const traits: TraitScores = {};
    let rowValid = true;
    for (let i = 0; i < expectedTraits.length; i += 1) {
      const value = parseNumber(cells[2 + i]);
      if (value === null || value < 0 || value > 10) {
        errors.push(`Line ${index + 1}: ${expectedTraits[i]} must be between 0 and 10.`);
        rowValid = false;
        break;
      }
      traits[expectedTraits[i]] = Math.round(value * 100) / 100;
    }
    if (!rowValid) return;

    const intSeason = Math.trunc(userSeason);
    const intEpisode = Math.trunc(userEpisode);
    const resolved = groupLookup.get(`${intSeason}-${intEpisode}`);
    const tmdbSeason = resolved?.seasonNumber ?? intSeason;
    const tmdbEpisode = resolved?.episodeNumber ?? intEpisode;

    let mappingNote: string | undefined;
    if (resolved && (tmdbSeason !== intSeason || tmdbEpisode !== intEpisode)) {
      mappingNote = `S${intSeason} E${intEpisode} -> TMDB S${tmdbSeason} E${tmdbEpisode}`;
      mappingNotes.push(mappingNote);
    }

    const targetKey = episodeRatingKey(showId, tmdbSeason, tmdbEpisode);
    if (seenKeys.has(targetKey)) {
      errors.push(`Line ${index + 1}: duplicate episode S${intSeason} E${intEpisode} in file.`);
      return;
    }
    seenKeys.add(targetKey);
    seasonSet.add(intSeason);

    const score = computeWeightedScore(useComedy, traits);
    rows.push({
      userSeason: intSeason,
      userEpisode: intEpisode,
      tmdbSeason,
      tmdbEpisode,
      isComedy: useComedy,
      traits,
      score,
      targetKey,
      ...(mappingNote ? { mappingNote } : {}),
    });
  });

  return {
    rows,
    isComedyDetected,
    seasons: Array.from(seasonSet).sort((a, b) => a - b),
    mappingNotes,
    errors,
  };
}

/** Converts a parsed CSV/sheet row into a Firestore RatingEntry. */
export function buildRatingEntryFromRow(
  row: ParsedSheetRow,
  showId: number,
  showTitle: string,
  posterPath?: string | null,
): RatingEntry {
  const subtitle =
    row.userSeason !== row.tmdbSeason || row.userEpisode !== row.tmdbEpisode
      ? `S${row.userSeason} E${row.userEpisode} (TMDB S${row.tmdbSeason} E${row.tmdbEpisode})`
      : `Season ${row.userSeason} · Episode ${row.userEpisode}`;

  return {
    targetKey: row.targetKey,
    title: showTitle,
    subtitle,
    mediaType: 'episode',
    tmdbId: showId,
    showId,
    seasonNumber: row.tmdbSeason,
    episodeNumber: row.tmdbEpisode,
    posterPath: posterPath ?? null,
    isComedy: row.isComedy,
    traits: row.traits,
    score: row.score,
    updatedAt: Date.now(),
  };
}
