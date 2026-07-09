# LofiRecordsPlaylistManager

NestJS 8 cron app: rewrites a main Spotify playlist daily at 3AM from six source playlists, with category rules and per-artist quotas. Runs as **standalone application context** — no HTTP server ([src/main.ts](src/main.ts)); `AppController` routes are inactive.

## Reference Docs

Read these before diving into source — they cover the whole codebase:

- [ref/architecture.md](ref/architecture.md) — module map, dependency graph, daily process flow
- [ref/api/core.md](ref/api/core.md) — AppService, PlaylistService, AuthService, SpotifyAPIService method reference
- [ref/api/utilities.md](ref/api/utilities.md) — GoogleSheets, User, Stats, env helper
- [ref/configuration.md](ref/configuration.md) — all env vars, hardcoded values, Docker/CapRover deploy
- [ref/patterns.md](ref/patterns.md) — conventions, refresh-and-retry pattern, gotchas

## Quick Facts

- **Cron**: `EVERY_DAY_AT_3AM` in [src/app.service.ts](src/app.service.ts); retries whole run up to 10×.
- **Core logic**: [src/Playlist/playlist.service.ts](src/Playlist/playlist.service.ts) — category 1 (min 170) + category 2 (min 330), total min 500 tracks, artist point cap (solo 1.0 / collab 0.5).
- **Env files**: `src/common/envs/{NODE_ENV}.env` — gitignored, must exist locally. Full var list in [ref/configuration.md](ref/configuration.md).
- **Google Sheets feature is disabled** (call sites commented out, commit `42dde70`) — service code intact, don't delete.
- **Features are toggled by commenting code**, not flags — check git history before removing "dead" code.
- **Spotify batch limit**: 100 tracks per API call, everywhere.
- **Release cutoff `2022-05-21`** in [src/app.service.ts](src/app.service.ts) is an intentional business rule — must stay hardcoded, never change it or move it to config.
- **Tests**: effectively none — the single test file uses `.test.ts`, Jest matches `.spec.ts` only.

## Commands

```bash
npm run start:dev    # watch mode
npm run build        # nest build
npm run start:prod   # node dist/main
npm run lint         # eslint --fix
```

## Keep Fresh

If you change service APIs, env vars, cron schedule, or the category rules, update the matching file in `ref/`.
