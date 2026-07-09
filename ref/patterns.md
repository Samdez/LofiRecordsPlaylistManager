# Code Patterns & Conventions

## Module Layout

One NestJS module per domain, folder-per-feature under `src/` (PascalCase folders: `Playlist/`, `Auth/`, `SpotifyAPI/`, `GoogleSheets/`, `User/`, `Stats/`). Each folder: `*.module.ts` + `*.service.ts`. Services exported from their module and injected via constructor DI.

## Error Handling: Refresh-and-Retry

Standard pattern for Spotify calls — catch, refresh tokens, retry once:

```typescript
try {
  return await this.spotifyAPIService.spotifyApi.someCall();
} catch (error) {
  await this.authService.refreshTokens();
  return await this.spotifyAPIService.spotifyApi.someCall();
}
```

Used in `PlaylistService.getUserPlaylists`, `getPlaylistTracks`, `UserService.getUser`. Top-level: `AppService.startProcess` retries whole run up to 10 times (counter param `numOfRetrys`) before throwing `HttpException(INTERNAL_SERVER_ERROR)`.

## Token Lifecycle

- Proactive refresh: `setInterval` at half of `expires_in` (`AuthService.grantAuthorization`).
- Reactive refresh: on API error (pattern above).
- Bootstrap tokens come from env (`ACCESS_TOKEN`/`REFRESH_TOKEN`), so app works without interactive OAuth after first authorization.

## Spotify Batch Limits

All track add/remove/fetch operations chunked at 100 (Spotify API max). Fetches parallelized with `Promise.all`; playlist writes sequential, threading `snapshot_id` between calls.

## Category System (domain concept)

- **Category 1** (~fresh tracks): tracks within `DAYS_IN_FIRST_CATEGORY_FOR_*` of release. Min 170.
- **Category 2** (~catalog): older tracks, 1 per album, capped 50 from compilation. Min 330.
- Shortfalls topped up from favorites/releases, subject to artist point cap.
- **Artist points**: solo track = 1.0, collaboration = 0.5 per artist; artist at `MAX_NUMBER_OF_POINTS_PER_ARTIST` blocks further tracks.

## Randomization

- Fisher-Yates in-place shuffle (`shuffleTracks`).
- `getNRandomTracksPerAlbum`: group by album → shuffle group → take N.

## Config Access

`ConfigService.get<string>('VAR')` in constructors, stored as private readonly fields. ConfigModule is global — no re-import needed.

## Feature Toggling Convention

Features disabled by commenting out call sites, not flags (see Google Sheets calls in `organizePlaylist`, HTTP bootstrap in `main.ts`). Check git history before deleting "dead" code — it may be a paused feature.

## Testing

- Jest configured for `*.spec.ts` in `src/` (package.json).
- Existing test file uses `.test.ts` suffix → not picked up. Placeholder only.
- e2e config at `test/jest-e2e.json` (NestJS starter default).

## Gotchas

- `AppController` unreachable in production (standalone context) — manual endpoints require re-enabling HTTP bootstrap in [main.ts](../src/main.ts).
- `redirectUri` hardcoded to `https://www.example.com/callback` — auth code flow expects manual copy of the code from redirect URL.
- Release cutoff date `2022-05-21` in [app.service.ts](../src/app.service.ts) is **intentional and must stay hardcoded** — permanent business rule, do not move to config or change.
- `package.json` includes junk deps `add` and `or` (accidental installs, unused).
