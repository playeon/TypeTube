/**
 * Quickstart — resolve a track and read its metadata.
 *
 *   TT_KEY=<your-api-key> tsx src/client/examples/01-quickstart.ts
 */
import { TypeTubeClient } from '../index.js';

const client = new TypeTubeClient({ auth: { api_key: process.env.TT_KEY! } });
// host/port default to 127.0.0.1:3001 over the fast raw-TCP "neat" transport.

const song = await client.resolve('blinding lights', { platform: 'youtube-music' });
//    ^ pass a URL or a search query; `platform` accepts any spelling:
//      'youtube-music' | 'youtube_music' | 'YouTube Music' | 'ytmusic' all work.

console.log(`${song.title} — ${song.artist ?? song.uploader}`);
console.log(`audio streams: ${song.audioStreams.length}, video: ${song.videoStreams?.length ?? 0}`);
console.log(`best audio: itag ${song.bestAudio?.itag} @ ${song.bestAudio?.bitrate}bps`);

client.close();
