/**
 * Download — resolve once, then download from the result (no re-resolving).
 *
 *   TT_KEY=<your-api-key> tsx src/client/examples/02-download.ts
 */
import { TypeTubeClient } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

const song = await client.resolve('never gonna give you up', { platform: 'youtube' });

// Download helpers are bound directly to the resolved object — resolve once,
// download as many renditions as you like.
await song.downloadAudio({
  output: './out/song.m4a',
  quality: 'highest',
  onProgress: (p) => process.stdout.write(`\r${p.stage} ${p.percent}%`),
});
console.log('\naudio saved → ./out/song.m4a');

// Muxed audio+video (ffmpeg used only when the chosen rendition needs it):
const mp4 = await song.downloadMedia({ quality: '720p', output: './out/clip.mp4' });
console.log(`video saved → ${mp4.output} (${(mp4.size / 1e6).toFixed(1)} MB)`);

// You can also skip the intermediate object entirely:
await client.downloadAudio('https://music.youtube.com/watch?v=...', { output: './out/b.m4a' });

client.close();
