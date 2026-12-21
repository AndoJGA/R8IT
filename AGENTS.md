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

## Development Roadmap

### Phase 1: Google Sheets Data Integration
- Import existing personal ratings, trait categories, watched status, and watchlist data from Google Sheets (tab-separated episode blocks grouped by season, matching `0–10` traits: `Enjoyment(20%)`, `Story(40%)`, `Visuals(15%)`, `Audio(15%)`, `Pacing(10%)`, plus the Comedy variant where applicable).
- Map spreadsheet rows accurately to Firestore models under `users/{uid}/ratings/{targetKey}` and `users/{uid}/library/{itemKey}`, preserving individual trait scores and computing weighted `0–100` scores.
- Avoid duplicate entries by using deterministic document keys and support safe re-imports/updates without overwriting existing data incorrectly.
- Add an anime season/episode mapping layer to resolve TMDB mismatches (e.g., Attack on Titan finale episodes listed as Specials/Season 0 instead of `S4 E29–E30`, and Jujutsu Kaisen seasons merged into 1 season instead of 3).
- Ensure the import process is reliable and does not compromise existing application data.

### Phase 2: Performance, Optimization & Offline Syncing
- **Scrolling performance:** Fix progressive slowdown after ~2 minutes of scrolling by addressing memory leaks, excessive image loading, unnecessary re-renders, and inefficient list rendering (list virtualization, lazy loading, image recycling).
- **Explore & Search optimization:** Add efficient caching to avoid re-downloading content and images, use appropriately sized lightweight images, avoid loading unnecessary content, and prevent accumulated search results from degrading performance.
- **App size reduction:** Reduce app size (~79 MB vs. IMDb ~36 MB) by removing unused old fonts, unused color tokens, unnecessary dependencies/libraries, and unoptimized bundled assets without sacrificing functionality.
- **Offline support & syncing:** Cache TMDB data and personal library/ratings locally (`AsyncStorage`), queue offline mutations (ratings, watchlist, favorites, follows), and sync automatically to Firestore when back online using `updatedAt` timestamps for conflict resolution.

### Phase 3: Rating System & Core Functionality
- **Rating interface (`RatingModal`):** Display rating categories and their input boxes horizontally instead of vertically; fix keyboard behavior so it does not cover input fields; ensure the device back button closes the keyboard or rating modal appropriately; reject ratings below `0` or above `10` with validation instead of silently clamping.
- **Rating calculations:** Automatically roll up episode ratings to update season and TV show overall ratings without double-counting, keeping manual and calculated ratings consistent. Align `isComedyGenre` so Comedy anywhere in the genre list triggers the comedy formula.
- **Watched status link:** Automatically mark movies, TV shows, and episodes as watched when rated. Remove the separate Watched button (unrated = unwatched).
- **Display personal ratings:** Show the user's personal rating beside the TMDB rating on movie and episode details with distinct font and color. Display poster ratings on a `100`-point scale (e.g., `85/100` instead of `8.5/10`).
- **Schema updates:** Update `firestore.rules` and TypeScript models to support season-level entries and any new rating/library metadata fields.

### Phase 4: Personal Page & Collections
- **Standardize collection layouts:** Apply a uniform 4-posters-per-row grid with no titles/descriptions underneath to Watchlist, Watched, Ratings, and Following. Every poster is clickable to open its details page, with consistent spacing and dimensions.
- **Watchlist improvements:** Display a bookmark button on top of each poster, automatically remove titles from Watchlist when rated, and keep bookmark state consistent across the app.
- **Ratings sorting & filtering:** Add separate Sort and Filter buttons to Ratings. Support sorting by overall score and individual categories (Enjoyment, Story, etc.). Default to movies and TV shows instead of individual episodes; keep season and episode ratings accessible through their TV show details pages.

### Phase 5: Content Discovery & Home Page
- **Progressive initial loading:** Load Trending content first on app launch, then load remaining sections progressively in the background without repeated loading interruptions.
- **Following feed:** Showcase only actual movies and TV shows that followed people worked on (exclude late-night, award shows, music productions). Display up to 20 randomly selected eligible titles combined, kept stable across refreshes, and only replacing titles when needed to maintain the selection.
- **Similar content recommendations:** Recommend both movies and TV shows sourced from titles rated `4/10` (`40/100`) or higher. Display exactly 3 rows × 3 recommendations (9 total), randomized for relevance with no duplicates across rows.
- **Continue Rating:** Store incomplete rating drafts locally (`AsyncStorage`) so season/episode/title details load when resuming. Display them in a dedicated Continue Rating section on the Home Page and remove each item once its rating is completed.
- **Trending posters:** Prefer textless posters whenever available, displaying the content logo, title, and image separately with a consistent visual structure.

### Phase 6: Seasons, Episodes & Favorites
- **Episode list redesign:** On the Seasons page, display each episode card with a portrait-oriented image on the left and episode number, title, runtime, and user rating stacked vertically on the right. Make the entire card clickable to open episode details.
- **Favorites system:** Add a dedicated Favorite button for movies, TV shows, seasons, and episodes. Allow favoriting seasons and episodes independently of their parent TV shows, keeping favorite state consistent everywhere the content appears.

### Phase 7: Content Filtering
- Consistently exclude late-night television shows, music productions, MTV/award shows, and other irrelevant non-movie/non-TV-show productions across Trending, Following, Recommendations, Explore, and Search.

### Phase 8: Visual Consistency & Final Polish
- **Border-radius standardization:** Restrict all corner-radius values across the entire app (cards, buttons, posters, images, inputs, profile elements, and `src/theme.ts`) to only: `3px`, `5px`, `7px`, `9px`, and `11px`.
- **People section:** Change profile images on details pages from circular containers to rounded-square shapes following the standardized border-radius system.
