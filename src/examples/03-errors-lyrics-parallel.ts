/**
 * Error handling, lyrics, quota, per-call timeout, and parallel resolves.
 *
 *   TT_KEY=<your-api-key> tsx src/client/examples/03-errors-lyrics-parallel.ts
 */
import { TypeTubeClient, TypeTubeError } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

// 1. Errors are thrown as typed TypeTubeError — use plain try/catch.
try {
  await client.resolve('this will 404', { platform: 'spotify', cache: 'miss' });
} catch (err) {
  if (err instanceof TypeTubeError) {
    console.log(`handled ${err.code} (HTTP ${err.statusCode}): ${err.message}`);
  }
}

// 2. Lyrics (time-synced when available).
const lyrics = await client.lyrics('bohemian rhapsody', { platform: 'youtube-music' });
console.log(`lyrics: ${lyrics.lines.length} lines, synced=${lyrics.isSynced}`);

// 3. Account quota.
const quota = await client.quota();
console.log(`tier=${quota.tier} status=${quota.status}`);

// 4. Per-call timeout override (client default stays 30s).
const quick = await client.resolve('lofi beats', { platform: 'youtube', timeoutMs: 8000 });
console.log(`got "${quick.title}" within 8s`);

// 5. Fan out in parallel over one shared connection.
const queries = ['daft punk', 'the weeknd', 'tame impala'];
const tracks = await Promise.all(queries.map((q) => client.search(q, { platform: 'youtube-music' })));
tracks.forEach((t) => console.log(`• ${t.title}`));

client.close();
