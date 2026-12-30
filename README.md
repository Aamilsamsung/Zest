# Zest Music

Owner-controlled streaming library. Static HTML/CSS/vanilla JS, Cloudflare Pages Functions, D1, R2 public-read custom domain, scheduled Worker and Fly.io Linux ingestion container. No frontend build step. No listener login. The design is original, using familiar music-player conventions.

## Quick local run (no hosting account or billing)
Install Node.js 24+ and FFmpeg. From this directory:
```sh
npm test
npm run dev -- --fixtures
```
Open http://127.0.0.1:8788. The fixtures are generated **silent** AAC files and synthetic metadata, not songs. One fixture intentionally points to a missing file. Without `--fixtures` a fresh local database is empty. Local data persists in tests/local.sqlite. The local Node server is only a development/test adapter for the actual Pages Functions and real SQLite; it is not a production stack replacement. Do not expose the local server publicly. To use genuine audio, add recordings you own or are licensed to distribute via the production catalog. See ingestion below.

Browser test (optional development dependency):
```sh
npm install --no-save playwright
npx playwright install chromium
npm run test:browser
```
Set CHROMIUM_PATH to an installed compatible Chromium executable if you prefer. Python validation: install ingestor/requirements.txt plus httpx, then `python tests/test_ingestor.py`. These tests don't contact YouTube or R2.

## Repository
- public/: HTML, CSS, JS, static headers.
- functions/api/: six Pages APIs and shared validation.
- migrations/: D1 schema, views, play count trigger and indexes.
- worker/: ten-minute scheduler, atomic claims, leases, retry backoff.
- ingestor/: FastAPI Docker service, yt-dlp, FFmpeg, FFprobe, boto3.
- config/: R2 CORS.
- tests/: local adapter, integration and browser tests, smoke checklist.

## Deployment (not run; review cost before executing)
You need Cloudflare and Fly.io accounts, a domain in Cloudflare DNS, Node/npm, Wrangler, Fly CLI, Docker and an approved hosting budget. Fly compute may be billable, R2/Workers/D1 have quotas and charges. No cloud service has been created by this package. Standard Workers cannot run native yt-dlp/FFmpeg processes; the scheduler calls the Fly container over HTTPS.

1. Authenticate `npx wrangler login` and `fly auth login`. Install Wrangler using `npm install -g wrangler` or use npx.
2. Create production D1: `npx wrangler d1 create zest-music-db`. Replace YOUR_D1_DATABASE_ID in both Wrangler files. Set YOUR_DOMAIN (without protocol) in both configs and public/_headers. Set the real Pages project name/origin if different. Use a separate database/bucket for previews; do not deploy previews against production bindings.
3. Apply local then production migrations:
   ```sh
   npx wrangler d1 migrations apply zest-music-db --local
   npx wrangler d1 migrations apply zest-music-db --remote
   ```
4. Enable R2 in Cloudflare, review pricing, and create `npx wrangler r2 bucket create YOUR_BUCKET`. In R2 dashboard → YOUR_BUCKET → Settings → Custom Domains, connect `audio.YOUR_DOMAIN`. Disable r2.dev public URL. The custom domain grants public reads; CORS does not make public objects private. Leave caching/range behavior unmodified until verified.
5. Set the exact production Pages origin in config/r2-cors.json. Do not add localhost to your production bucket unless deliberately testing.
   ```sh
   npx wrangler r2 bucket cors set YOUR_BUCKET --file config/r2-cors.json
   npx wrangler r2 bucket cors list YOUR_BUCKET
   ```
   Verify a user-owned object larger than 1024 bytes:
   ```sh
   curl -i -H 'Range: bytes=0-1023' -H 'Origin: https://zest-music.pages.dev' https://audio.YOUR_DOMAIN/PATH_TO_AUTHORIZED_OBJECT
   ```
   Expect 206, Content-Range, Content-Length 1024, correct audio/mp4 MIME, allowed origin.
6. Create bucket-scoped Object Read & Write R2 S3 API credentials. Keep them outside Git. Generate independent 32-byte random secrets for the Worker/container and the owner API (e.g. `openssl rand -hex 32`). Replace YOUR_FLY_APP in Fly config and Worker URL. Create Fly app:
   ```sh
   cd ingestor
   fly apps create YOUR_FLY_APP
   fly config validate
   ```
   Set secrets via Fly CLI, using shell variables loaded privately (never commit or paste real secrets into scripts):
   ```sh
   fly secrets set INGEST_SECRET="$INGEST_SECRET" R2_ACCOUNT_ID="$R2_ACCOUNT_ID" R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" R2_BUCKET="YOUR_BUCKET" AUTHORIZED_VIDEO_IDS="$AUTHORIZED_VIDEO_IDS" --stage --app YOUR_FLY_APP
   ```
   AUTHORIZED_VIDEO_IDS is a comma-separated list of individual YouTube video IDs whose audio and artwork you have verified rights to download and distribute. Empty list disables media ingestion. A search expression resolves metadata only and cannot download unless its result is on this allowlist. Do not use copyrighted recordings without rights. Review provider terms as well. No cookies, access bypass, or DRM workarounds are implemented.
   ```sh
   fly deploy --ha=false --app YOUR_FLY_APP
   fly machine list --app YOUR_FLY_APP
   curl https://YOUR_FLY_APP.fly.dev/health
   cd ..
   ```
   One machine recommended. 4 shared vCPUs / 4 GiB proposed, not benchmarked; review estimated costs and root disk capacity. Fly CLI validation and proxy timeout must be tested. yt-dlp may require an updated supported JS runtime or upstream extractor compatibility; do not bypass upstream restrictions.
7. Deploy scheduled Worker:
   ```sh
   npx wrangler secret put INGEST_SECRET --config worker/wrangler.toml
   npx wrangler deploy --config worker/wrangler.toml
   npx wrangler tail --config worker/wrangler.toml
   ```
   Use the same container secret. Every 10 min, up to five running jobs globally, unique attempt token per job, a 15-min lease, 8-min fetch deadline, backoffs 10/20/40 min; fourth failed attempt is terminal (permanent rejection may fail earlier).
8. Create Pages project and owner secret before public exposure:
   ```sh
   npx wrangler pages project create zest-music --production-branch main
   npx wrangler pages secret put INGEST_ADMIN_SECRET --project-name zest-music
   npx wrangler pages deploy public --project-name zest-music --branch main
   ```
   Run commands from repository root. No build command. Owner API fails closed when no secret configured. Add rate limiting and, optionally, Cloudflare Access before launch. No secret is embedded or entered in the player. Authentication could later be added via functions/api/_middleware.js, with real user IDs replacing anonymous browser IDs.
9. Submit a source from the private CLI (a pre-approved ID, not an arbitrary protected recording):
   ```sh
   export BASE_URL=https://zest-music.pages.dev
   curl -X POST "$BASE_URL/api/ingest" -H "Authorization: Bearer $INGEST_ADMIN_SECRET" -H 'Content-Type: application/json' -d '{"source_url":"https://www.youtube.com/watch?v=YOUR_APPROVED_VIDEO_ID","authorized":true}'
   curl "$BASE_URL/api/ingest/queue" -H "Authorization: Bearer $INGEST_ADMIN_SECRET"
   ```
   Wait for status done, refresh the app, verify actual playback, seek, and next track.
10. For owner-managed existing files, upload the authorized M4A to R2 with audio/mp4 MIME and insert corresponding ready track metadata in D1 using a parameterized tool or a reviewed SQL migration. Use ASCII keys and a unique source_url. Playlists are owner-managed via D1; the public API is read-only for playlists.

## API
GET /api/tracks (page, limit, q, artist, album, sort, liked, playlist_id, id, view=home|albums|artists)
GET /api/playlists (page, limit, q, sort, id, include_track_ids=true); use tracks?playlist_id=ID for paginated contents.
POST /api/like {track_id, liked}; POST /api/play {track_id,event_id} with X-Client-ID.
POST /api/ingest {source_url,authorized:true}; GET /api/ingest/queue protected by owner bearer credential.
All return structured JSON. Play events are idempotent, and likes are browser-specific; anonymous statistics may be manipulated. The frontend caps collection playback at 1,000 tracks and keeps explicit queue in memory. Browser back/forward use hash routes. Prefs/likes in localStorage. Mobile device volume may need hardware buttons.

## Licensing, limitations, and launch gates
Publicly accessible video does not imply permission to download/redistribute recordings or thumbnails. Only authorized audio is permitted. This is not a Spotify copy and does not include any commercial catalog. The allowlist is operator-managed; verify rights before adding IDs.
- Local tests prove API/SQL logic and mock-ingestor queue behavior, not real D1, R2, Fly or YouTube integration. Browser test is included but was blocked by missing Chromium binary in the build environment.
- Real byte-range behavior is verified locally using silent test files; Cloudflare R2 range and CORS must still be verified.
- Uploads are not atomic with D1; schedule reviewed cleanup of unreferenced attempt keys. SDK threads may exceed the media deadline and orphan objects; root filesystem limits and five conversions must be benchmarked.
- AAC playback depends on browser codec support; unavailable objects are skipped. Current track availability is rechecked every 15 seconds while active; already buffered public media is not forcibly revoked.
- Search uses SQLite LIKE default ASCII case folding; server pages results. No cross-device identity, edit-playlist UI, or guaranteed offline playback.
- Dependencies are version ranges; pin tested lock versions before production. Deploy only after completing tests/SMOKE_TEST.md.

Official deployment references:
https://developers.cloudflare.com/pages/functions/wrangler-configuration/
https://developers.cloudflare.com/pages/functions/get-started/
https://developers.cloudflare.com/r2/buckets/cors/
https://fly.io/docs/reference/configuration/

## Render free web service (alternative frontend/API hosting)
Use the render-deploy branch, Node runtime, free plan, build `npm run test:render`, start `npm start`, health path `/healthz`. Render provides PORT. No managed Render database or disk is needed. Without cloud credentials the UI is available but catalog APIs return SETUP_REQUIRED; this is not a working streaming catalog. Configure Render Environment with CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_D1_TOKEN (account-scoped D1 Write permission), AUDIO_BASE_URL (HTTPS R2 custom-domain origin), and optionally INGEST_ADMIN_SECRET. Set PUBLIC_ORIGIN to the actual HTTPS service origin if RENDER_EXTERNAL_URL is unavailable. Apply the original D1 migration and set R2 CORS AllowedOrigins to the Render origin. Keep all secrets server-side. Worker and Fly container still require independent provisioning/configuration; no paid infrastructure is automatically created. Free web services sleep and have workspace-wide usage limits. Do not use ephemeral local disk for production.
