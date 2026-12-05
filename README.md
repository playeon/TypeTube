# TypeTube SDK

A zero-dependency TypeScript & JavaScript client for the TypeTube API. Defaults to the fast raw-TCP **neat** transport (pure Node.js `node:net` + NeatPack); set `transport: 'rest'` for plain HTTP.

```ts
import { TypeTubeClient } from 'typetube-sdk';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

const song = await client.resolve('blinding lights', { platform: 'youtube-music' });
await song.downloadAudio({ output: './song.m4a' });
client.close();
```

## Highlights

- **Zero external dependencies.** Pure TypeScript/JavaScript implementation using Node.js built-ins (`node:net`, `fetch`) — no native addons or `neatjs` required.
- **One vocabulary for platforms.** `platform` accepts display names, slugs, or aliases interchangeably — `'YouTube Music'`, `'youtube-music'`, `'youtube_music'`, `'ytmusic'` all resolve to the same endpoint.
- **Errors are thrown.** Every failure is a typed `TypeTubeError` with `.code`, `.statusCode`, `.details` — use `try/catch`, no envelope-poking.
- **Resolve once, download many.** `resolve()`/`music()`/`media()` return an object with `downloadAudio`/`downloadVideo`/`downloadMedia` bound to it.
- **Accepts resolved media too.** `client.downloadAudio(song)` skips a redundant resolve; `client.downloadAudio('https://…')` still works.
- **Per-call `timeoutMs`**, `search()` helper, input validation, and `Symbol.dispose` support (`using client = new TypeTubeClient()`).

## API

| Method | Purpose |
|---|---|
| `resolve(input, opts?)` | Resolve any URL/query (auto or `platform`-targeted) |
| `search(query, opts?)` | Resolve, forcing query mode |
| `music` / `media` / `photo` | Universal pipelines |
| `lyrics(input, opts?)` | Lyrics (synced when available) |
| `subtitles(input, opts?)` | YouTube captions |
| `playlist(input, opts?)` | Playlists / albums |
| `upNext` / `related` / `artist` / `album` / `suggestions` | YouTube Music browse |
| `quota()` | API key quota/plan |
| `downloadAudio` / `downloadVideo` / `downloadMedia` | Download (URL, query, or resolved media) |
| `rpc(method, params, opts?)` | Low-level escape hatch |
| `ping` / `connect` / `disconnect` / `close` | Connection control |

## Build & Test

```bash
npm install
npm run build
npm test
```
