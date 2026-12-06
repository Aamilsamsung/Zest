# Zest

**Your music. No interruptions.** An independent music web app with guest listening, a persistent player and optional cloud accounts. All features are free.

## Music sources

| Provider | Availability | Decision |
| --- | --- | --- |
| [Audius API](https://docs.audius.co/developers/api/stream-url/) | Independent releases across many genres. Use the public API and official full-length stream endpoint. The standard free key plan lists 10 requests/sec and 500,000 requests/month. | Main discovery source. Zest filters gated, unlisted, unavailable and preview items, and leaves delivery and access enforcement to Audius. |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kimiko_Ishizaka_-_Bach_-_Well-Tempered_Clavier,_Book_1_-_01_Prelude_No._1_in_C_major,_BWV_846.ogg) | Three full-length public-domain piano recordings by Kimiko Ishizaka, composed by J. S. Bach. | Independent open recordings shelf and searchable artist/album. Each track links to its recording and CC0 dedication. |
| [Jamendo](https://devportal.jamendo.com/api_terms_of_use) | Independent Creative Commons catalog with per-track conditions. API use is free for noncommercial use and commercial licensing is separately quoted. | Evaluated. Rights and API terms would need review before any integration. |
| [Spotify SDK](https://developer.spotify.com/documentation/web-playback-sdk/reference) | Mainstream catalog through Spotify's player with Spotify Premium authentication and platform use restrictions. | Incompatible with free anonymous full-length playback. |

The exact current number of eligible public Audius tracks is dynamic. Audius supplies original artist/album metadata and artwork where present. Language shortcuts are keyword searches, and results vary for Hindi, Malayalam, Kannada, Tamil, English, Telugu and Punjabi. Major-label coverage and verified language tagging require a separate agreement or provider. Zest does not upload or mirror Audius audio or cache Audius audio. The CC0 recordings can be explicitly saved for offline playback. For infringement reports, Settings links to the Audius copyright process. An optional Zest rights contact can be set with `VITE_COPYRIGHT_EMAIL`.

## Run locally

Use Node.js 22+ and npm.

```sh
npm ci
npm test
npm run dev
npm run build
npm run preview
```

GitHub Pages production uses the tracked workflow and repository Actions variables named as in `.env.example`. The workflow builds using the Pages base path, deploys and runs Chrome and Edge smoke tests.

Guest playback and device-only libraries work without configuration. To enable cloud accounts, copy `.env.example` to `.env.local`, apply the SQL migration in `supabase/migrations/` to a dedicated Supabase project, and fill in the project URL and client publishable key. Keep service-role keys, OAuth secrets and SMTP credentials on the provider dashboards. Guest and signed-in libraries have independent data.

## Deploy

- Build with `npm ci && npm run build`; publish `dist` on a static HTTPS host at the domain root. Vercel and Cloudflare Pages can use their Vite presets. Render uses the same command and publish directory.
- Set the public Supabase environment variables in the host's build settings. In Supabase Authentication → URL Configuration, use the production origin as Site URL and allow the exact production and local callback URLs at the site root.
- For public email verification, configure a custom SMTP provider in Supabase. Its built-in sender is restricted to project team addresses. For Google, create an OAuth web client, register the Supabase callback URL with Google, configure the Google provider in Supabase, then set `VITE_GOOGLE_AUTH=true` and rebuild.
- Add a public Audius key with `VITE_AUDIUS_API_KEY` if required by the provider or for your app's quota. The UI debounces requests and handles upstream throttling.
- The service worker caches the application shell and hashed build assets. Only explicit CC0 downloads are saved in a separate media cache. Audius streams always use the network.

## Features and limits

- Songs, artists and albums are searchable. Discover uses genre, artist and mood overlap with local or cloud preferences, likes, recent plays and time of day. It needs no paid AI.
- Play, pause, seek, volume, speed, queue reorder and removal, auto-advance, three repeat modes, shuffle, position recovery, keyboard controls, Media Session where available, mini player and fullscreen Now Playing. Space toggles play. Alt + Left or Right selects the prior or next track away from form controls.
- Guest playlists and likes use device storage. Signed-in accounts use Supabase row-level access policies. Public playlists are readable by anyone with the link. Owners can add collaborator profile IDs. Collaborators can update the song list with an optimistic concurrency check. Track moves also have keyboard-accessible arrow buttons. Cloud data reloads after signing in and when the browser tab regains focus. Simultaneous edits to the same preference category can overwrite each other.
- History counts playback starts. Statistics display track starts, unique tracks, top artists and recent activity. History can be disabled and cleared, and account deletion removes the signed-in user's library and owned playlists.
- Mobile lock-screen controls and continued playback are browser/OS dependent. Licensed synchronized lyrics, gapless/crossfade transitions, offline Audius audio, selectable audio quality and a mainstream rights-cleared catalog are pending. Subscription and payment development is deferred.
