# API Reference — Utility Services

## GoogleSheetsService ([src/GoogleSheets/googleSheets.service.ts](../../src/GoogleSheets/googleSheets.service.ts))

**Feature currently disabled** — calls from `organizePlaylist()` commented out (commit `42dde70` "disable google sheet feature"). Service code intact.

Auth: Google service account (`google-spreadsheet` lib). Private key loaded from env with `\\n` → newline replacement.

| Method | Signature | Notes |
|--------|-----------|-------|
| `createSheet` | `({catOneP1Tracks, catOneP2Tracks, catOneCompTracks, catOneFavTracks, catOneTempTracks, catTwoP1Tracks, catTwoP2Tracks, catTwoCompTracks, catTwoFavTracks, catTwoReleasesTracks}): Promise<void>` | New sheet titled with French-locale timestamp. Headers: `artist, trackName, album, fromPlaylist`. One `createRowsForPlaylist` call per category/source (10 total). |
| `createTracksCountSheet` | `(artistsTracksCount): Promise<void>` | Sheet `{timestamp}/ArtistsPointsCount`, headers `artist, points` |
| `createRowsForPlaylist` | `(playlistTracks, fromPlaylist, sheet): Promise<void>` | Batch row insert; throws on failure |
| `createPlaylistRow` | `(track, fromPlaylist): {artist, trackName, album, fromPlaylist}` | Artist names joined by space |

## UserService ([src/User/user.service.ts](../../src/User/user.service.ts))

| Method | Signature | Notes |
|--------|-----------|-------|
| `getUser` | `(): Promise<SpotifyApi.CurrentUsersProfileResponse>` | `initClient()` then `getMe()`; on error refreshes tokens and retries |

## StatsService ([src/Stats/stats.service.ts](../../src/Stats/stats.service.ts))

| Method | Signature | Notes |
|--------|-----------|-------|
| `orderArtistsByNumberOfTracks` | `(artistsTrackCount: ArtistTrackCount): {name: string, points: number}[]` | Sorted descending by points |

## env.helper ([src/common/helper/env.helper.ts](../../src/common/helper/env.helper.ts))

| Function | Signature | Notes |
|----------|-----------|-------|
| `getEnvPath` | `(dest: string): string` | Resolves `{NODE_ENV}.env` in `dest` (default `development.env`); falls back to `.env` if missing |

## constants ([src/constants.ts](../../src/constants.ts))

- `BASE_ENDPOINT = 'https://api.spotify.com/v1'`

## Tests

- [src/Playlist/tests/playlist.test.ts](../../src/Playlist/tests/playlist.test.ts) — placeholder only ("should filter tracks by release date", empty body). Mock data: `playlistP1.mock.json`.
- Jest config in package.json matches `.*\.spec\.ts$` — the `.test.ts` file does NOT match the pattern, so `npm test` runs nothing.
