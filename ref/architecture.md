# Architecture

## Overview

**LofiRecordsPlaylistManager** is a NestJS 8 application that automatically reorganizes a main Spotify playlist every day at 3AM. It pulls tracks from six source playlists (two promotion playlists, a compilation playlist, favorites, releases, and a temporary playlist), applies category rules and per-artist point limits, then rewrites the main playlist.

The app runs as a **standalone application context** (no HTTP server): `main.ts` calls `NestFactory.createApplicationContext(AppModule)` — the HTTP bootstrap is commented out. `AppController` routes exist in the code but are not reachable while running in this mode. Deployed via Docker/CapRover (see [configuration.md](configuration.md)).

## Module Map

```
AppModule
├── ConfigModule (global, env file via getEnvPath)
├── ScheduleModule (cron)
├── AuthModule        → Spotify OAuth2 + token refresh
├── UserModule        → current user profile
├── PlaylistModule    → core playlist organization logic
│   ├── SpotifyAPIModule
│   ├── AuthModule
│   ├── GoogleSheetsModule (feature currently disabled — calls commented out)
│   └── StatsModule
└── SpotifyAPIModule  → spotify-web-api-node client wrapper
```

## Dependency Graph

```
AppController (inactive in standalone mode)
├── AppService (cron: EVERY_DAY_AT_3AM)
│   ├── PlaylistService
│   │   ├── SpotifyAPIService
│   │   ├── AuthService → SpotifyAPIService
│   │   ├── GoogleSheetsService (disabled)
│   │   └── StatsService
│   └── SpotifyAPIService
├── UserService → AuthService, SpotifyAPIService
├── PlaylistService
└── AuthService
```

## Daily Process Flow

1. **Cron fires** — `AppService.startProcess()` at `EVERY_DAY_AT_3AM` ([app.service.ts:17](../src/app.service.ts)).
2. **Init Spotify client** — `SpotifyAPIService.initClient()` with tokens from config.
3. **Fetch 6 playlists** — promotion 1, promotion 2, compilation, favorites, releases, temporary (playlist IDs from env).
4. **Filter releases** — only tracks released before hardcoded cutoff `2022-05-21`.
5. **Organize** — `PlaylistService.organizePlaylist()`:
   - filter out temporary tracks from all sources (duplicate prevention)
   - shuffle compilation/favorites/releases (Fisher-Yates)
   - build Category 1 (min 170 tracks) and Category 2 (min 330 tracks) by release-date windows
   - top up categories from favorites/releases while respecting `MAX_NUMBER_OF_POINTS_PER_ARTIST` (0.5 pt collaboration, 1.0 pt solo track)
   - validate: no duplicates, ≥500 total tracks; retry on failure
6. **Rewrite main playlist** — `updateMainPlaylist()` clears then re-adds in 100-track batches (5 batches max), tracking Spotify snapshot IDs.
7. **Retry** — whole process retries up to 10 times, then throws `HttpException` (500).

## Key Design Points

- **Why standalone context**: app is a scheduled job, not an API. HTTP layer disabled deliberately (commit `995d25b`).
- **Why artist points**: prevents any single artist from dominating the main playlist. Collaborations cost half a point.
- **Why 100-track batches**: Spotify API limit per add/remove call.
- **Token strategy**: access token refreshed on-error (retry pattern) and proactively at half of `expires_in` via `setInterval` in `AuthService.grantAuthorization()`.
- **Google Sheets reporting**: writes per-category track listings + artist point counts to a sheet; currently disabled (commit `42dde70`).

## Related Docs

- [API reference — core services](api/core.md)
- [API reference — utilities](api/utilities.md)
- [Configuration & env vars](configuration.md)
- [Code patterns](patterns.md)
