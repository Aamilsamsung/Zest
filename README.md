# Zest 🎧

**Your music. No interruptions.**

Zest is an independent, responsive, ad-free music app prototype with a dark / lime identity. This first release provides real HTML audio playback using third-party demo clips; it **does not** contain Spotify's catalog, licensed commercial tracks, an account service, payment processing, or production-ready licensing controls.

## Features in the prototype

- Responsive desktop and mobile layout
- Browse curated demo mixes and search demo tracks
- Actual audio playback, seek, volume, mute, next/previous, shuffle and repeat
- Persistent queue and “Up next” panel
- Liked songs and custom playlists stored locally in the browser
- Playback errors and empty states

## Start locally

Requires Node.js 20.19+ (or 22.12+) and npm.

```bash
npm install
npm run dev
```

Open the URL printed by Vite.

```bash
npm run build
npm run preview
npm test
```

## Deploy

For Cloudflare Pages or Vercel static hosting, use:
- Build command: `npm run build`
- Output directory: `dist`

No server or secrets are required for the demo.

## Music rights and production release

The sample tracks in `src/catalog.js` link to externally hosted SoundHelix demo MP3s. Validate the provider's current terms, playback permission and bandwidth requirements before any public deployment. Demo titles, album names, moods and images are illustrative and are not an assertion of artist ownership.

**Do not scrape or redistribute Spotify's catalog or bypass YouTube/Spotify advertisements.** A public catalog requires direct artist permissions, an appropriate rights-cleared distribution partner, or music licensing covering masters, compositions, territory, downloads, lyrics, and any subscription uses. Sample audio/image URLs should be replaced with assets you have permission to use.

Before a real public launch, implement server-side identity, durable playlist storage, artist upload authorization / rights verification, moderation and takedown workflows, rate limiting, security auditing, privacy policies, accessible controls, accurate play counts, royalty reporting, and legal compliance. Offline downloads, lyrics, cross-device sync and premium features also require their own implementation and rights.

## Architecture

- React + Vite for a lightweight client app
- Lucide icons
- Native HTMLAudioElement for licensed audio
- `localStorage` for local demo collections
- No paid APIs or vendor lock-in for the initial prototype

## Roadmap

1. Replace demo catalog with approved music and normalized metadata
2. Add Supabase Auth and Postgres for real profiles/playlists
3. Implement backend streaming with signed URLs and authorized hosting
4. Add search indexing and personalized recommendations
5. Add subscription entitlements and payment webhooks **after** catalog licensing is resolved

## Branding

Zest is a working name. Perform trademark/domain clearance before commercial launch.
