/// <reference types="expo/types" />

/** Expo replaces EXPO_PUBLIC_* references with local .env values at bundle time. */
declare const process: {
  env: {
    EXPO_PUBLIC_TMDB_ACCESS_TOKEN?: string;
  };
};
