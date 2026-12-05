import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import {
  TypeTubeClient,
  TypeTubeError,
  NeatClient,
  canonicalPlatform,
} from '../dist/index.js';
import {
  pack,
  unpack,
  encodeNeatFrame,
  encodeErrorFrame,
  encodePongFrame,
  FRAME_HEADER_SIZE,
  NeatIntent,
  ORIGIN_GENERIC,
  readTraceId,
} from '../dist/neatpack.js';

test('NeatPack round-trips all primitive and nested types', () => {
  const sample = {
    nil: null,
    t: true,
    f: false,
    i32: -42,
    ts: 1767225600000, // safe int > int32 -> TAG_INT64 / TAG_FLOAT64 -> JS number
    big: 9007199254740993n, // > MAX_SAFE_INTEGER -> bigint
    flt: 3.14159,
    str: 'hello 🎵 world',
    bin: Buffer.from([1, 2, 3, 4]),
    arr: [1, 'two', { three: 3 }],
  };

  const packed = pack(sample);
  const unpacked = unpack(packed);

  assert.equal(unpacked.nil, null);
  assert.equal(unpacked.t, true);
  assert.equal(unpacked.f, false);
  assert.equal(unpacked.i32, -42);
  assert.equal(unpacked.ts, 1767225600000);
  assert.equal(unpacked.big, 9007199254740993n);
  assert.ok(Math.abs(unpacked.flt - 3.14159) < 1e-12);
  assert.equal(unpacked.str, 'hello 🎵 world');
  assert.deepEqual(Buffer.from(unpacked.bin), Buffer.from([1, 2, 3, 4]));
  assert.deepEqual(unpacked.arr, [1, 'two', { three: 3 }]);
});

test('canonicalPlatform maps display names, slugs, and aliases', () => {
  assert.equal(canonicalPlatform('YouTube Music'), 'youtube/music');
  assert.equal(canonicalPlatform('youtube-music'), 'youtube/music');
  assert.equal(canonicalPlatform('ytmusic'), 'youtube/music');
  assert.equal(canonicalPlatform('Spotify'), 'spotify');
  assert.equal(canonicalPlatform('auto'), undefined);
  assert.equal(canonicalPlatform('future-platform'), 'future-platform');
});

test('NeatClient & TypeTubeClient handle fragmented frames, parallel RPCs, ping, errors, and timeouts', async () => {
  const server = net.createServer((socket) => {
    let rx = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      rx = Buffer.concat([rx, chunk]);
      while (rx.length >= FRAME_HEADER_SIZE) {
        const intent = rx[4];
        const len = rx.readUInt32BE(5);
        if (rx.length < FRAME_HEADER_SIZE + len) break;
        const traceId = readTraceId(rx, 9);
        const payload = rx.subarray(FRAME_HEADER_SIZE, FRAME_HEADER_SIZE + len);
        rx = rx.subarray(FRAME_HEADER_SIZE + len);

        if (intent === NeatIntent.PING) {
          socket.write(encodePongFrame(ORIGIN_GENERIC, traceId));
        } else if (intent === NeatIntent.RPC) {
          const mLen = payload[0];
          const method = payload.subarray(1, 1 + mLen).toString('utf8');
          const body = unpack(payload.subarray(1 + mLen));

          if (method === 'youtube/music') {
            const resp = encodeNeatFrame(
              ORIGIN_GENERIC,
              NeatIntent.RPC,
              traceId,
              pack({
                success: true,
                platform: 'YouTube Music',
                id: 'abc123',
                title: `Track: ${body.q}`,
                duration: 200,
                thumbnail: 'https://example.com/t.jpg',
                thumbnails: [],
                bestAudio: null,
                audioStreams: [],
              }),
            );
            // Send intentionally fragmented (serialized per socket) to test reassembly
            const mid = Math.floor(resp.length / 2);
            const parts = [resp.subarray(0, 7), resp.subarray(7, mid), resp.subarray(mid)];
            socket._writeQueue = (socket._writeQueue || Promise.resolve()).then(async () => {
              for (const part of parts) {
                socket.write(part);
                await new Promise((r) => setTimeout(r, 5));
              }
            });
          } else if (method === 'slow') {
            // Never reply -> triggers timeout
          } else if (method === 'native-error') {
            socket.write(encodeErrorFrame(ORIGIN_GENERIC, traceId, 'BOOM', 'Native RPC error'));
          } else if (method === 'envelope-error') {
            socket.write(
              encodeNeatFrame(
                ORIGIN_GENERIC,
                NeatIntent.RPC,
                traceId,
                pack({ success: false, error: { code: 'NOT_FOUND', message: 'Missing item', status: 404 } }),
              ),
            );
          } else {
            socket.write(encodeNeatFrame(ORIGIN_GENERIC, NeatIntent.RPC, traceId, pack({ echo: method, body })));
          }
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const client = new TypeTubeClient({
    host: '127.0.0.1',
    port,
    transport: 'neat',
    apiKey: 'test-key-123',
    timeoutMs: 2000,
  });

  try {
    const pingRes = await client.ping();
    assert.equal(pingRes.pong, true);
    assert.equal(typeof pingRes.latencyMs, 'number');

    const [a, b] = await Promise.all([
      client.resolve('blinding lights', { platform: 'YouTube Music' }),
      client.resolve('starboy', { platform: 'ytmusic' }),
    ]);
    assert.equal(a.title, 'Track: blinding lights');
    assert.equal(b.title, 'Track: starboy');
    assert.equal(typeof a.downloadAudio, 'function');

    await assert.rejects(
      () => client.rpc('envelope-error'),
      (err) => err instanceof TypeTubeError && err.code === 'NOT_FOUND' && err.statusCode === 404,
    );

    await assert.rejects(
      () => client.rpc('native-error'),
      (err) => err.code === 'BOOM' && err.message === 'Native RPC error',
    );

    await assert.rejects(
      () => client.rpc('slow', {}, { timeoutMs: 80 }),
      (err) => err.code === 'RPC_TIMEOUT',
    );
  } finally {
    client.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('TypeTubeClient REST transport works with mock HTTP server', async () => {
  const httpServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname === '/') {
      res.end(JSON.stringify({ ok: true, service: 'TypeTube' }));
      return;
    }
    if (u.pathname === '/me/quota') {
      assert.equal(req.headers['x-api-key'], 'rest-key');
      res.end(JSON.stringify({ success: true, id: '1', name: 'k', tier: 'premium', status: 'active', plan: 'pro', scopes: ['*'], quota: {}, quotaStatus: {} }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ success: false, error: { code: 'NOT_FOUND', message: 'Not found', status: 404 } }));
  });

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();

  const client = new TypeTubeClient({
    baseUrl: `http://127.0.0.1:${port}`,
    transport: 'rest',
    apiKey: 'rest-key',
  });

  try {
    const p = await client.ping();
    assert.equal(p.pong, true);
    const q = await client.quota();
    assert.equal(q.tier, 'premium');
    await assert.rejects(
      () => client.rpc('missing'),
      (err) => err instanceof TypeTubeError && err.code === 'NOT_FOUND' && err.statusCode === 404,
    );
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
  }
});
