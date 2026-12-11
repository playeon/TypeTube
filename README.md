# TypeTube

**TypeTube** is a high-speed media and music extraction platform supporting **18 audio, video, and social platforms** through a single unified SDK.

Resolve direct stream URLs (up to **4K video** and **HiFi / 272kbps Opus audio**), search across platforms, fetch synced or translated lyrics and word-timed subtitles, browse playlists/artists/albums/charts, and download files at multi-gigabit speeds with **zero external dependencies**.

> **Need an API key?** Message [@TypeTubeBot](https://t.me/TypeTubeBot) on Telegram to generate a free key, view plans and quotas, or ask the built-in AI support assistant.

## Installation

```bash
npm install typetube
```

Requires **Node.js 18+**. Ships with full TypeScript types and zero third-party runtime dependencies.

## Quick Start

```ts
import { TypeTubeClient } from 'typetube';

const client = new TypeTubeClient({
  apiKey: process.env.TYPETUBE_API_KEY!,
});

const song = await client.resolve('blinding lights', {
  platform: 'youtube-music',
});

await song.downloadAudio({ output: './song.m4a' });

client.close();
```

## Key Benefits

- **Multi-Gigabit Download Engine:** Streams directly to disk using parallel range workers (`workers: 6` and `8 MB` chunks by default) with bounded memory, reaching up to **3+ Gbps** out of the box without loading large files into RAM.
- **Fast Resolution:** Persistent connections and response caching keep typical resolutions around ~20-200 ms, even under concurrent workloads.
- **18 Platforms, One API:** Switch platforms with a single `platform` option using display names, slugs, or common aliases (`'YouTube Music'`, `'youtube-music'`, `'youtube_music'`, `'ytmusic'` all work identically).
- **Zero External Dependencies:** Built purely on standard Node.js APIs. Small install footprint, no native compilation, and no supply-chain bloat.
- **Resolve Once, Download Directly:** `resolve()`, `music()`, and `media()` return objects with `downloadAudio()`, `downloadVideo()`, and `downloadMedia()` attached, avoiding extra round trips.
- **Resilient by Default:** Automatically refreshes expired session tokens, reconnects dropped sockets, and supports opt-in rate-limit backoff (`retryOn429: true`).
- **Predictable Error Handling:** Every failure throws a typed `TypeTubeError` containing `.code`, `.statusCode`, and `.details` for clean `try / catch` handling.

## Supported Platforms (18)

| Category | Platforms |
|---|---|
| **Video & Social** | YouTube (`youtube`), X / Twitter (`x`), Pinterest (`pinterest`), MX Player (`mxplayer`), Prime Video (`primevideo`) |
| **Music & Audio** | YouTube Music (`youtube-music`), Spotify (`spotify`), Apple Music (`apple-music`), Deezer (`deezer`), SoundCloud (`soundcloud`), Tidal (`tidal`), JioSaavn (`jiosaavn`), Gaana (`gaana`), Audiomack (`audiomack`), Audius (`audius`), Hearthis (`hearthis`), Mixcloud (`mixcloud`) |

## Configuration

```ts
const client = new TypeTubeClient({
  apiKey: process.env.TYPETUBE_API_KEY!,
  transport: 'rpc',           // 'rpc' (default, lowest latency) | 'rest' (HTTPS)
  timeoutMs: 30_000,          // per-request timeout in ms

  // Resilience options
  autoRefreshToken: true,     // refresh expired session tokens automatically
  autoReconnect: true,        // reconnect automatically on dropped connections
  retryOn429: false,          // wait and retry when rate-limited
  maxRateLimitRetries: 2,     // max retry attempts on 429
  maxRetryAfterSeconds: 60,   // max wait duration per 429 retry
});
```

## API Overview

### Resolve & Search

| Method | Description |
|---|---|
| `resolve(input, opts?)` | Auto-detects any supported URL or search query and returns stream URLs + download helpers. |
| `search(query, opts?)` | Searches by query string across any supported platform. |
| `music(input, opts?)` | Audio-first music resolution pipeline. |
| `media(input, opts?)` | Video + audio resolution pipeline. |
| `photo(input, opts?)` | High-resolution image and photo extraction (Pinterest, X). |

### Lyrics, Subtitles & Discovery

| Method | Description |
|---|---|
| `lyrics(input, opts?)` | Returns synced lyrics when available. Pass `translate` for a target language. |
| `subtitles(input, opts?)` | Returns word-timed YouTube captions (`lang`, `source`). |
| `playlist(input, opts?)` | Fetches music playlists and albums with pagination cursor support. |
| `mediaPlaylist(input, opts?)` | Fetches video and media playlists. |
| `upNext(id, opts?)` / `related(id, opts?)` | Returns up-next and related track recommendations. |
| `radio(input, opts?)` | Generates radio queues from a track, artist, or playlist. |
| `artist(id, opts?)` / `album(id, opts?)` | Fetches full artist profiles and album tracklists. |
| `charts(opts?)` / `newReleases(opts?)` / `moods(idOrOpts?, opts?)` / `suggestions(query)` | Browse charts, new releases, moods/genres, and search autocomplete suggestions. |
| `quota()` | Returns your API key's current plan and remaining usage quota. |

### Streaming Downloads & Muxing

| Method | Description |
|---|---|
| `downloadAudio(input, opts?)` | Downloads best audio (accepts a URL, search query, or resolved media object). |
| `downloadVideo(input, opts?)` | Downloads best video (supports `quality: 'highest' \| '1080p' \| '720p' \| ...`). |
| `downloadMedia(input, opts?)` | Downloads and muxes video + audio using `ffmpeg` (`opts.ffmpegPath` to override). |

```ts
const track = await client.music('never gonna give you up');

// Stream to disk with live progress
await track.downloadAudio({
  output: './track.m4a',
  onProgress: (p) => {
    process.stdout.write(
      `\r${p.stage} ${p.percent.toFixed(1)}% (${(p.speedBps / 1e6).toFixed(2)} MB/s)`
    );
  },
});

// Or download into memory by omitting `output`
const { buffer, size, mimeType, title } = await client.downloadVideo(
  'https://youtu.be/dQw4w9WgXcQ'
);
```

## Error Handling

```ts
import { TypeTubeClient, TypeTubeError } from 'typetube';

try {
  await client.resolve('https://example.com/unsupported');
} catch (err) {
  if (err instanceof TypeTubeError) {
    console.error(err.code, err.statusCode, err.message);

    if (err.isRateLimited) {
      // err.retryAfter: seconds to wait before retrying
      // err.rateLimit:  { limit, remaining, reset, retryAfter }
    }
  }
}
```

## Examples

Runnable TypeScript examples are included in [`src/examples/`](./src/examples):

- [`01-quickstart.ts`](./src/examples/01-quickstart.ts): Connect, resolve, and basic usage
- [`02-download.ts`](./src/examples/02-download.ts): Streaming audio and video downloads to disk
- [`03-errors-lyrics-parallel.ts`](./src/examples/03-errors-lyrics-parallel.ts): Error handling, lyrics, and parallel requests

## Build & Test

```bash
npm install
npm run build      # Compile TypeScript to dist/
npm run typecheck  # Run strict typechecking
npm test           # Run test suite
```

## Note

TypeTube uses YouTube as its primary platform and audio/video source. For metadata-only or DRM-protected platforms such as Spotify and Apple Music, TypeTube matches track metadata to publicly available sources and does not attempt to bypass or evade FairPlay or any DRM protections.
