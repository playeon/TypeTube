
import { TypeTubeClient } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

const song = await client.resolve('never gonna give you up', { platform: 'youtube' });

await song.downloadAudio({
  output: './out/song.m4a',
  quality: 'highest',
  onProgress: (p) => process.stdout.write(`\r${p.stage} ${p.percent}%`),
});
console.log('\naudio saved → ./out/song.m4a');

const mp4 = await song.downloadMedia({ quality: '720p', output: './out/clip.mp4' });
console.log(`video saved → ${mp4.output} (${(mp4.size / 1e6).toFixed(1)} MB)`);

await client.downloadAudio('https://music.youtube.com/watch?v=...', { output: './out/b.m4a' });

client.close();
