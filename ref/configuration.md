# Configuration

## Env File Resolution

`ConfigModule.forRoot({ envFilePath, isGlobal: true })` in [app.module.ts](../src/app.module.ts). Path from `getEnvPath('src/common/envs')`:

- `{NODE_ENV}.env` (e.g. `production.env`), default `development.env`
- fallback: `.env` in same dir

**Note**: `src/common/envs/` is gitignored — env files must be provisioned per environment.

## Environment Variables

### Spotify credentials
| Variable | Used by |
|----------|---------|
| `CLIENT_ID` | SpotifyAPIService |
| `CLIENT_SECRET` | SpotifyAPIService |
| `ACCESS_TOKEN` | SpotifyAPIService |
| `REFRESH_TOKEN` | SpotifyAPIService |
| `SPOTIFY_ACCESS_CODE` | AuthService (one-time OAuth code exchange) |
| `SPOTIFY_USER_ID` | PlaylistService (`getUserPlaylists()` only — unused by the cron flow, optional at boot) |

### Playlist IDs
| Variable | Role |
|----------|------|
| `MAIN_PLAYLIST_ID` | Target playlist, rewritten daily |
| `PROMOTION_ONE_PLAYLIST_ID` | Source: promotion 1 |
| `PROMOTION_TWO_PLAYLIST_ID` | Source: promotion 2 |
| `COMPILATION_PLAYLIST_ID` | Source: compilations |
| `FAVORITES_PLAYLIST_ID` | Source: favorites (category top-up) |
| `RELEASES_PLAYLIST_ID` | Source: releases (category top-up; filtered to pre-2022-05-21) |
| `TEMPORARY_PLAYLIST_ID` | Tracks always included, excluded from other sources |

### Tuning
| Variable | Role |
|----------|------|
| `DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_ONE` | Category 1 window (promotion 1) |
| `DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_TWO` | Category 1 window (promotion 2) |
| `DAYS_IN_FIRST_CATEGORY_FOR_COMPILATION` | Category 1 window (compilation) |
| `TRACKS_FROM_FAVORITES_IN_CATEGORY_TWO` | Favorites quota for category 2 |
| `MAX_NUMBER_OF_POINTS_PER_ARTIST` | Artist point cap (0.5/collab, 1.0/solo) |

### Google Sheets (feature disabled)
`GOOGLE_SHEETS_TYPE`, `GOOGLE_SHEETS_PROJECT_ID`, `GOOGLE_SHEETS_PRIVATE_KEY_ID`, `GOOGLE_SHEETS_PRIVATE_KEY` (escaped `\n`), `GOOGLE_SHEETS_CLIENT_EMAIL`, `GOOGLE_SHEET_ID`

## Hardcoded Values (not env)

| Value | Where | Meaning |
|-------|-------|---------|
| `2022-05-21` | [app.service.ts](../src/app.service.ts) | Releases playlist cutoff date — **intentional business rule, must stay hardcoded, never change or move to env** |
| 170 / 330 / 500 | [playlist.service.ts](../src/Playlist/playlist.service.ts) | Category 1 min / category 2 min / total min |
| 100 | playlist.service.ts | Spotify batch limit |
| `EVERY_DAY_AT_3AM` | app.service.ts | Cron schedule |
| `https://www.example.com/callback` | spotifyApi.service.ts | OAuth redirect URI |

## Deployment

- **Docker**: [dockerfile](../dockerfile) — `node:18.12.0-alpine`, `npm install` + `nest build`, runs `node dist/main.js`. `EXPOSE 3000` is vestigial (no HTTP server).
- **Coolify**: deploys from GitHub `main` on push (webhook), Nixpacks build (`npm start`) — config lives in the Coolify dashboard, not the repo.
- **Runtime mode**: standalone application context — no port binding, cron only ([main.ts](../src/main.ts)).

## Scripts

| Command | Action |
|---------|--------|
| `npm run start:dev` | Watch mode |
| `npm run start:prod` | Run built `dist/main` |
| `npm run build` | `nest build` |
| `npm test` | Jest (matches `*.spec.ts` only — currently no matching tests) |
| `npm run lint` | ESLint --fix |
