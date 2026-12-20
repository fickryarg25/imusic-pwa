# iMusic — Apple Music-Style Hi-Res & Streaming iPhone PWA

**iMusic** is a 100% client-side Progressive Web App (PWA) for iPhone combining **Apple Music's signature UI** (`#FA243C` coral-red accent, dynamic Liquid Mesh Now Playing background, frosted glass mini-player & tab bar, synced karaoke lyrics) with **PixelMusic's core architecture** — built exclusively around **Lock-Screen background-capable audio sources**.

Install once via iPhone **Safari → Share → Add to Home Screen** — **\$0 Apple Developer fee, no Xcode required, and zero 7-day certificate renewals**.

## Highlights
- **100% Lock-Screen Background Audio Sources:**
  - **Audius** (free full-track streaming, trending, search, genres — zero API key)
  - **Live Radio** (45,000+ global & Indonesian HTTPS Safari-compatible stations)
  - **Podcasts** (iTunes directory + RSS audio streams)
  - **Cloudflare R2 Personal Cloud** (stream your own FLAC/ALAC/MP3 library from a 10 GB free R2 bucket with \$0 egress)
  - **Local Hi-Res Files** (import FLAC, ALAC, WAV, AIFF, MP3, M4A from iPhone Files / iCloud Drive into offline OPFS storage)
  - **Navidrome / Subsonic & Jellyfin** (optional self-hosted server sync + offline downloads)
- **Apple Music Signature Experience:**
  - Dynamic **Liquid Mesh** animated Now Playing background extracted live from album art
  - **Synced Karaoke Lyrics** via LRCLIB + embedded tags + tap-to-seek + millisecond sync offset + built-in Romanization + 9:16 Share Lyric Card PNG generator
  - **Dual-Mode Audio Engine:** Direct iOS Lock-Screen background mode (default) + opt-in **Studio 10-Band EQ**, Bass Boost, ReplayGain / Sound Check, and Crossfade
  - **Offline NLP Smart Mix Curator** (zero LLM API cost — supports English & Bahasa Indonesia prompts like `"chill late night lofi"` or `"lagu semangat olahraga"`)
  - **iMusic Replay** listening stats, **Audio Bookmarks**, **MusicBrainz** tag matcher, **ListenBrainz** scrobbling, Duplicate Detector, and full JSON Backup/Restore

## Local Development

```bash
npm install
npm run dev      # Start dev server (http://localhost:5173)
npm test         # Run unit test suite (Vitest)
npm run build    # Type-check & build production PWA bundle to dist/
```

## Deploy Free with HTTPS on Cloudflare Pages (for iPhone Install)

iOS requires **HTTPS** to install a PWA to your Home Screen.

### Option A — One-Command CLI Deploy
```bash
npm run build
npx wrangler pages deploy dist --project-name imusic
```

### Option B — Automatic Git Deploy
1. Push this folder to a GitHub repository.
2. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Set Build command to `npm run build` and Build output directory to `dist`.
4. Cloudflare automatically serves your PWA over HTTPS (`https://imusic.pages.dev`) **plus** deploys `functions/api/proxy.ts` at `/api/proxy` for Podcast RSS & iTunes artwork CORS.

### Install on iPhone
1. Open your `https://*.pages.dev` URL in **Safari** on iPhone.
2. Tap the **Share** button → **Add to Home Screen** → **Add**.
3. Launch **iMusic** from your Home Screen — enjoy full-screen standalone playback and Lock Screen / Dynamic Island controls!
