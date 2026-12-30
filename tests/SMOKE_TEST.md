# Zest smoke test
Local evidence in TEST_RESULTS.md. All live checks remain NOT RUN.
- [ ] Validate Wrangler and Fly configs; build image, pip check, yt-dlp/FFmpeg/FFprobe versions; verify native runtime on Fly.
- [ ] Apply D1 migration on local Wrangler and production; foreign_key_check, schema/views/triggers.
- [ ] Check empty catalog; all endpoints and invalid methods, pagination, search literal wildcard, album and artist, deleted track 404.
- [ ] Test likes idempotency, conflicting clients, play event duplicate and conflicting ID.
- [ ] Protect ingestion with owner secret; reject unauthorized calls, oversized/invalid bodies, unknown hosts and non-allowlisted sources.
- [ ] Run worker with authorized fixture: pending → running → done, max 5, unique claim tokens, expired claim recovery, terminal fourth failure, same resolved source dedup.
- [ ] Verify R2 content-type, 206 and 416, allowed and denied CORS origins, public read only, missing key 404.
- [ ] Browser: home, search debounce and filters, highlight, artist and album pages, playlist order, back/forward, all songs and liked, queue.
- [ ] Play AAC, pause, previous, next, repeat off/all/one, shuffle without early repeats, seek, volume, mute, keyboard and localStorage.
- [ ] Check missing key / invalid codec / 0-duration track / deleted mid-playback / empty library / failed fetch.
- [ ] At 320, 390, 759, 760, 1024, 1440 px: no clipping/overflow, bottom tabs and player accessible; keyboard focus; screen-reader names.
- [ ] Check CSP and response headers, no secrets in static source, network inspection, no unauthorized downloads.
- [ ] Test infrastructure costs, throughput, timeouts, storage cleanup and rate limits. No release until live tests pass.
