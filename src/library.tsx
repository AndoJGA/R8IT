import { createContext, useContext, useState, type ReactNode } from 'react';
import type { RatingEntry } from './rating';

type LibraryContextValue = {
  followedPeople: Record<number, boolean>;
  ratings: Record<string, RatingEntry>;
  isFollowingPerson: (personId: number) => boolean;
  toggleFollowPerson: (personId: number) => void;
  getRating: (targetKey: string) => RatingEntry | undefined;
  saveRating: (entry: RatingEntry) => void;
};

const LibraryContext = createContext<LibraryContextValue | null>(null);

/** Keeps personal follows and ratings separate from TMDB catalogue data. */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [followedPeople, setFollowedPeople] = useState<Record<number, boolean>>({});
  const [ratings, setRatings] = useState<Record<string, RatingEntry>>({});

  const isFollowingPerson = (personId: number) => Boolean(followedPeople[personId]);

  const toggleFollowPerson = (personId: number) => {
    setFollowedPeople((prev) => ({
      ...prev,
      [personId]: !prev[personId],
    }));
  };

  const getRating = (targetKey: string) => ratings[targetKey];

  const saveRating = (entry: RatingEntry) => {
    setRatings((prev) => ({
      ...prev,
      [entry.targetKey]: entry,
    }));
  };

  return (
    <LibraryContext.Provider
      value={{
        followedPeople,
        ratings,
        isFollowingPerson,
        toggleFollowPerson,
        getRating,
        saveRating,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used inside LibraryProvider.');
  }
  return ctx;
}
