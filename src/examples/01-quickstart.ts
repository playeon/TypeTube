
import { TypeTubeClient } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });

const song = await client.resolve('blinding lights', { platform: 'youtube-music' });

console.log(`${song.title} — ${song.artist ?? song.uploader}`);
console.log(`audio streams: ${song.audioStreams.length}, video: ${song.videoStreams?.length ?? 0}`);
console.log(`best audio: itag ${song.bestAudio?.itag} @ ${song.bestAudio?.bitrate}bps`);

client.close();
