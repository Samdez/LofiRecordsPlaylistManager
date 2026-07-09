# API Reference — Core Services

## AppService ([src/app.service.ts](../../src/app.service.ts))

Orchestrates the daily run.

| Method | Signature | Notes |
|--------|-----------|-------|
| `onModuleInit` | `(): void` | Validates all required env vars at boot, throws with the missing keys listed |
| `startProcess` | `(): Promise<void>` | `@Cron(CronExpression.EVERY_DAY_AT_3AM)`. Overlap guard (`isRunning` flag) — skips if previous run still active. Delegates to `runProcess`. |
| `runProcess` (private) | `(numOfRetrys = 0): Promise<void>` | Fetches all 6 playlists, filters releases before `2022-05-21`, calls `organizePlaylist()`. Max 10 awaited retries, then logs the failure (no throw from cron context). |

Reads config: `PROMOTION_ONE_PLAYLIST_ID`, `PROMOTION_TWO_PLAYLIST_ID`, `COMPILATION_PLAYLIST_ID`, `FAVORITES_PLAYLIST_ID`, `RELEASES_PLAYLIST_ID`, `TEMPORARY_PLAYLIST_ID`.

## PlaylistService ([src/Playlist/playlist.service.ts](../../src/Playlist/playlist.service.ts))

Core business logic. Injects `ConfigService`, `AuthService`, `SpotifyAPIService`, `GoogleSheetsService`, `StatsService`.

```typescript
interface ArtistTrackCount {
  [artistId: string]: { points: number; name: string };
}
```

### Fetching

| Method | Signature | Notes |
|--------|-----------|-------|
| `getUserPlaylists` | `(): Promise<SpotifyApi.PlaylistObjectSimplified>` | Refreshes tokens + retries on error |
| `getPlaylist` | `(): Promise<SpotifyApi.PlaylistObjectFull>` | Fetches `MAIN_PLAYLIST_ID` |
| `getPlaylistTracks` | `(playlistId: string): Promise<PlaylistTrackObject[]>` | Error-handling wrapper around `getTracks` |
| `getTracks` | `(playlistId: string): Promise<PlaylistTrackObject[]>` | All tracks, 100-per-batch, parallel `Promise.all` |

### Organization

| Method | Signature | Notes |
|--------|-----------|-------|
| `organizePlaylist` | `(promotionOneTracks, promotionTwoTracks, compilationTracks, favoritesTracks, releasesTracks, temporaryTracks, numOfRetrys = 0): Promise<void>` | Main orchestration. Dedupes sources (P1 > P2 > compilation, favorites > releases), validates ≥500 unique tracks. Retries max 5×, then throws — never publishes an invalid playlist. |
| `dedupeTracks` | `(tracks): PlaylistTrackObject[]` | Removes duplicate URIs within a playlist (keeps first) |
| `getCategoryOneTracks` | `(p1, p2, comp): [tracks, tracks, tracks]` | Tuple of category-1 tracks per source |
| `getCategoryTwoTracks` | `(p1, p2, comp): [tracks, tracks, tracks]` | 1 track per album, max 50 from compilation |
| `getCategoryOneTracksFromPlaylistTwo` | `(tracks): PlaylistTrackObject[]` | Filter by `DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_TWO`, 6 random per album |
| `updateMainPlaylist` | `(tracksUris: string[]): Promise<void>` | Caps at 500 tracks (intentional, logs drops), snapshots current playlist, replaces via `setPlaylistTracks`, restores previous list on failure |
| `setPlaylistTracks` | `(playlistId, tracksUris): Promise<void>` | `replaceTracksInPlaylist` for first 100 (atomic clear+set), then 100-track add batches |
| `addTracksFromFavoritesAndReleases` | `({...}): Promise<{favTracksToAddToCatOne, favTracksToAddToCatTwo, releasesTrackToAddToCatTwo, artistsTrackCount}>` | Fills category minimums under artist point limits |
| `createOrUpdateArtistTrackCount` | `(playlist, artistTrackCount?, counter?): [ArtistTrackCount, PlaylistTrackObject[]]` | 0.5 pt collaboration, 1.0 pt solo; drops tracks whose artist hits `MAX_NUMBER_OF_POINTS_PER_ARTIST` |

### Utilities

| Method | Signature | Notes |
|--------|-----------|-------|
| `filterOutTracks` | `(tracks, tracksToExclude): PlaylistTrackObject[]` | Excludes by track ID |
| `filterTracksPerDaysSinceReleaseDate` | `(tracks, days, limit: 'before'\|'after'): PlaylistTrackObject[]` | Release-date window filter |
| `getNRandomTracksPerAlbum` | `(tracks, n): PlaylistTrackObject[]` | Group by album, shuffle, take N |
| `shuffleTracks` | `(playlist): PlaylistTrackObject[]` | In-place Fisher-Yates |
| `parseTrack` | `(track, fromPlaylist): {name, artists, releaseDate, fromPlaylist}` | Metadata extraction |

Hardcoded values: category 1 min = **170**, category 2 min = **330**, playlist min = **500**, batch size = **100**.

## AuthService ([src/Auth/auth.service.ts](../../src/Auth/auth.service.ts))

Spotify OAuth2 flow + refresh.

| Method | Signature | Notes |
|--------|-----------|-------|
| `getCode` | `(): Promise<void>` | Logs authorization URL. Scopes: `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-private`, `playlist-modify-public` |
| `grantAuthorization` | `(): Promise<void>` | Exchanges `SPOTIFY_ACCESS_CODE` for tokens; auto-refresh `setInterval` at `(expires_in / 2) * 1000` ms |
| `refreshTokens` | `(): Promise<void>` | `refreshAccessToken()`, updates both tokens |

## SpotifyAPIService ([src/SpotifyAPI/spotifyApi.service.ts](../../src/SpotifyAPI/spotifyApi.service.ts))

Client wrapper. Public property `spotifyApi: CustomSpotifyWebApi` (spotify-web-api-node).

| Method | Signature | Notes |
|--------|-----------|-------|
| `initClient` | `(): void` | New client from `CLIENT_ID`/`CLIENT_SECRET`; hardcoded `redirectUri: 'https://www.example.com/callback'`; tokens from config or existing client |

## AppController ([src/app.controller.ts](../../src/app.controller.ts))

**Inactive** — app runs as standalone context, no HTTP server. Routes exist for manual use if HTTP bootstrap re-enabled in [main.ts](../../src/main.ts):

| Route | Method | Action |
|-------|--------|--------|
| `GET /` | `startProcess()` | Trigger run manually |
| `GET /me` | `getMe()` | User profile |
| `GET /authorize` | `authorize()` | Start OAuth flow |
| `GET /code` | `getCode()` | Log auth URL |
| `GET /playlists` | `getPlaylists()` | List user playlists |
