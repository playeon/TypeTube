
import { TypeTubeClient, TypeTubeError } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

try {
  await client.resolve('this will 404', { platform: 'spotify', cache: 'miss' });
} catch (err) {
  if (err instanceof TypeTubeError) {
    console.log(`handled ${err.code} (HTTP ${err.statusCode}): ${err.message}`);
  }
}

const lyrics = await client.lyrics('bohemian rhapsody', { platform: 'youtube-music' });
console.log(`lyrics: ${lyrics.lines.length} lines, synced=${lyrics.isSynced}`);

const quota = await client.quota();
console.log(`tier=${quota.tier} status=${quota.status}`);

const quick = await client.resolve('lofi beats', { platform: 'youtube', timeoutMs: 8000 });
console.log(`got "${quick.title}" within 8s`);

const queries = ['daft punk', 'the weeknd', 'tame impala'];
const tracks = await Promise.all(queries.map((q) => client.search(q, { platform: 'youtube-music' })));
tracks.forEach((t) => console.log(`• ${t.title}`));

client.close();
