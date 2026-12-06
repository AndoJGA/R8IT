# R8IT project guide

## Project direction
- R8IT is a personal movie and television tracking app built with React Native and Expo.
- Planned first features include TMDB-backed discovery, personal ratings, watchlist and watched lists, recommendations, and two calendar views.
- Streaming and downloading are out of scope for the initial version.
- Treat movies, shows, seasons, episodes, actors, and directors as distinct content types; use type-appropriate cards and detail screens.
- Keep a user's personal ratings and library state separate from TMDB catalogue data.

## Version consistency
- Use Expo SDK 58 for this project. Do not upgrade or downgrade the Expo SDK unless the user asks.
- Keep `expo`, `react`, `react-native`, and Expo modules aligned with the SDK 58 compatibility table.
- Prefer `npx expo install <package>` for Expo and native dependencies so compatible versions are selected.
- Keep the package manager and lockfile consistent once the project is scaffolded.
- Pin direct dependency versions; do not use floating `latest` versions. Update the lockfile only as part of an intentional dependency change.
- Check the installed Node.js version against Expo SDK 58's minimum before diagnosing install or tooling issues.

## Design system
- Shared colors, type sizes, spacing, and corner radii live in `src/theme.ts`; import these tokens instead of adding one-off values for common UI.
- Current palette: premium midnight blue `#060E1A` backgrounds, champagne accent `#D8BE83`, silver-blue secondary tones, and warm ivory text. Keep the 13 semantic color tokens in `src/theme.ts` and use them instead of one-off values for common UI.
- The type system includes both font sets: Bebas Neue, DM Sans, Space Mono, Playfair Display, Roboto Condensed, Lora, Sora, Manrope, IBM Plex Mono, and Source Serif 4. Assign a clear role to each in `src/theme.ts`. Keep the four navigation icons compact, simple, and consistent.
- Keep navigation icon-only with Home, Search, Calendar, and Profile. Use safe-area insets so it stays above Android's system navigation buttons.

## Credentials and data
- Never commit `.env`, API tokens, service account keys, or other credentials.
- Read client-side Expo environment variables only through the `EXPO_PUBLIC_` prefix, and assume those values are visible in the built app.
- TMDB access tokens must not be treated as safe from extraction in a public mobile build. Use a backend proxy before production distribution.
- Firebase client configuration is not an authorization boundary. Require Firebase Authentication where appropriate and enforce access through Firestore security rules.
- Use TMDB data according to its current terms and attribution requirements.
- Do not add streaming or download functionality unless the user revises the scope and a permitted provider is selected.
- Do not print or copy `.env` values into logs, documentation, source code, commits, or chat.

## App conventions
- Use TypeScript for new application code.
- Keep API access, Firebase setup, UI, and domain logic in separate modules.
- Keep a clear loading, empty, and error state for network-backed screens.
- For comedy, rate Enjoyment (30%), Funny (40%), Story (20%), and Pacing (10%). For other titles, rate Enjoyment (20%), Story (40%), Visuals (15%), Audio (15%), and Pacing (10%). Each trait is 0–10; show the weighted result out of 100 and the individual traits.
- Use the comedy formula when Comedy appears in the genre list. If genre data is missing, use the non-comedy formula.
- Keep recommendation logic understandable and based on available catalogue data and the user's own ratings; do not present guesses as facts.
- Calendar views: (1) shows the user has started and still follows; (2) a month schedule. Confirm which events belong in the month schedule before implementing its data source.
- Blur episode imagery that could spoil an episode until the user marks that episode watched.

## Working in this repository
- Read this guide and inspect the existing code before making changes; preserve established patterns unless there is a clear reason to change them.
- Keep changes focused on the requested feature and explain any assumption that changes product behavior.
- After each requested change is finished, remind the user to commit it before starting the next change.
- Do not commit or push changes unless the user explicitly asks.

## Next steps
- Deploy `firestore.rules` (and configure `firebase.json` / `.firebaserc` if using Firebase CLI) to the target Firebase project and verify Email/Password authentication so Firestore reads and writes succeed without `"Missing or insufficient permissions."` errors.
