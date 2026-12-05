import { NeatClient } from './neat-client.js';
import { TypeTubeError } from './errors.js';
import { downloadAudio, downloadVideo, downloadMedia } from './downloader.js';
import { canonicalPlatform } from './platforms.js';
export * from './types.js';
export { TypeTubeError } from './errors.js';
export { downloadAudio, downloadVideo, downloadMedia } from './downloader.js';
export { canonicalPlatform, platformKey, PLATFORM_METHODS } from './platforms.js';
export { NeatClient } from './neat-client.js';
/** Keys used to control the request itself — never forwarded to the server. */
const CONTROL_KEYS = ['timeoutMs', 'signal'];
function isMediaResult(value) {
    return (typeof value === 'object' &&
        value !== null &&
        ('audioStreams' in value || 'videoStreams' in value || 'bestAudio' in value));
}
/** Build the data params for a call, separating server params from control opts. */
function splitOptions(options) {
    const params = {};
    const control = {};
    if (options) {
        for (const [k, v] of Object.entries(options)) {
            if (CONTROL_KEYS.includes(k)) {
                control[k] = v;
            }
            else {
                params[k] = v;
            }
        }
    }
    return { params, control };
}
/** Merge a string|object input with option params into a single param bag. */
function normalizeInput(input, params = {}) {
    const out = { ...params };
    if (typeof input === 'string') {
        const trimmed = input.trim();
        if (!trimmed) {
            throw new TypeTubeError('Input is required (url or search query)', 'INVALID_INPUT', 400);
        }
        if (/^https?:\/\//i.test(trimmed))
            out.url = trimmed;
        else
            out.q = trimmed;
    }
    else if (input && typeof input === 'object') {
        Object.assign(out, input);
    }
    return out;
}
function cleanParams(params) {
    const out = {};
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null)
            out[k] = v;
    }
    return out;
}
function buildQueryString(params) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(cleanParams(params))) {
        sp.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
/**
 * Unwrap a TypeTube response envelope.
 *
 * The server replies with flat envelopes: `{ success: true, ...fields }` on
 * success and `{ success: false, error: { code, message } }` on failure. (An
 * `{ ok, data }` shape is also tolerated for forward-compatibility.) Error
 * envelopes are turned into thrown `TypeTubeError`s so callers can rely on
 * try/catch instead of inspecting every result.
 */
function unwrapEnvelope(res) {
    if (res && typeof res === 'object') {
        if (res.success === false || res.ok === false) {
            const err = res.error ?? {};
            throw new TypeTubeError(err.message || res.message || 'Request failed', err.code || 'REQUEST_FAILED', err.status ?? res.status ?? 500, err.details);
        }
        if (res.ok === true && 'data' in res)
            return res.data;
    }
    return res;
}
export class TypeTubeClient {
    host;
    port;
    baseUrl;
    transport;
    timeoutMs;
    autoAuth;
    origin;
    authConfig;
    token;
    neat = null;
    connectPromise = null;
    /**
     * @param options Connection + auth config. Defaults to a local `neat`
     * (raw-TCP RPC) transport on `127.0.0.1:3001`.
     */
    constructor(options = {}) {
        this.transport = options.transport ?? 'neat';
        this.host = options.host ?? '127.0.0.1';
        this.port = options.port ?? 3001;
        this.timeoutMs = options.timeoutMs ?? 30_000;
        this.autoAuth = options.autoAuth ?? true;
        this.origin = options.origin;
        if (options.baseUrl) {
            this.baseUrl = options.baseUrl.replace(/\/+$/, '');
            try {
                const parsed = new URL(this.baseUrl);
                if (!options.host)
                    this.host = parsed.hostname;
                if (!options.port && parsed.port)
                    this.port = parseInt(parsed.port, 10);
            }
            catch {
                /* ignore invalid URL; fall back to host/port */
            }
        }
        else {
            this.baseUrl = `http://${this.host}:${this.port}`;
        }
        this.authConfig = {
            ...options.auth,
            ...(options.apiKey ? { apiKey: options.apiKey } : {}),
            ...(options.token ? { token: options.token } : {}),
        };
        this.token = this.authConfig.token;
    }
    /** True when the transport is usable (always true for REST). */
    get isConnected() {
        return this.transport === 'rest' || (this.neat !== null && this.neat.isConnected && !this.neat.closed);
    }
    /** Open the RPC connection (no-op for REST). Safe to call repeatedly. */
    async connect() {
        if (this.transport === 'rest')
            return;
        if (this.neat && this.neat.isConnected && !this.neat.closed)
            return;
        if (this.connectPromise)
            return this.connectPromise;
        this.connectPromise = (async () => {
            try {
                const client = new NeatClient({
                    host: this.host,
                    port: this.port,
                    protocol: 'tcp',
                    origin: this.origin,
                    timeoutMs: this.timeoutMs,
                });
                await client.ready();
                this.neat = client;
            }
            finally {
                this.connectPromise = null;
            }
        })();
        return this.connectPromise;
    }
    /** Close the RPC connection and release resources. */
    disconnect() {
        if (this.neat) {
            this.neat.close();
            this.neat = null;
        }
        this.connectPromise = null;
    }
    /** Alias for {@link disconnect}. */
    close() {
        this.disconnect();
    }
    /** Dispose support: `await using client = new TypeTubeClient()`. */
    [Symbol.dispose]() {
        this.disconnect();
    }
    /**
     * Authenticate. If an API key is configured it is exchanged for a session
     * token; otherwise an existing token is used. Called automatically by every
     * request when `autoAuth` is on, so usually you don't need to call it.
     */
    async auth(credentials) {
        if (credentials) {
            this.authConfig = { ...this.authConfig, ...credentials };
            if (credentials.token)
                this.token = credentials.token;
        }
        if (this.transport === 'neat')
            await this.connect();
        const apiKey = this.authConfig.apiKey ?? this.authConfig.api_key;
        if (apiKey)
            return this.exchangeToken(apiKey);
        if (this.token)
            return { authenticated: true, token: this.token };
        throw new TypeTubeError('API key or token is required', 'UNAUTHORIZED', 401);
    }
    /** Exchange an API key for a short-lived session token (SRT). */
    async exchangeToken(apiKey) {
        const key = apiKey ?? this.authConfig.apiKey ?? this.authConfig.api_key;
        if (!key) {
            throw new TypeTubeError('API key is required to exchange for a token', 'UNAUTHORIZED', 401);
        }
        const res = await this.request('auth/token', { apiKey: key }, { httpMethod: 'POST' });
        if (res?.token)
            this.token = res.token;
        return res;
    }
    /** Round-trip latency check. */
    async ping() {
        const start = Date.now();
        if (this.transport === 'rest') {
            await this.request('/');
            return { pong: true, latencyMs: Date.now() - start };
        }
        await this.connect();
        const latency = await this.neat.ping(this.timeoutMs);
        return { pong: true, latencyMs: latency || Date.now() - start };
    }
    /**
     * Low-level escape hatch: call any server method directly. Returns the
     * unwrapped data and throws `TypeTubeError` on an error envelope.
     */
    async rpc(method, params = {}, opts) {
        return this.request(method, params, opts);
    }
    async request(method, params = {}, opts) {
        const cleaned = cleanParams(params);
        const apiKey = this.authConfig.apiKey ?? this.authConfig.api_key;
        const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;
        if (this.transport === 'neat') {
            await this.connect();
            const payload = { ...cleaned };
            if (this.autoAuth && method !== 'auth/token') {
                if (this.token && payload.token === undefined)
                    payload.token = this.token;
                else if (apiKey && payload.apiKey === undefined && payload.api_key === undefined) {
                    payload.apiKey = apiKey;
                }
            }
            const res = await this.neat.invoke(method, payload, { timeoutMs });
            return unwrapEnvelope(res);
        }
        const target = opts?.restPath ?? method;
        const path = target.startsWith('/') ? target : `/${target}`;
        const httpMethod = opts?.httpMethod ?? 'GET';
        const headers = { Accept: 'application/json' };
        if (this.token)
            headers.Authorization = `Bearer ${this.token}`;
        else if (apiKey)
            headers['x-api-key'] = apiKey;
        let fullUrl = `${this.baseUrl}${path}`;
        const init = {
            method: httpMethod,
            headers,
            signal: opts?.signal ?? AbortSignal.timeout(timeoutMs),
        };
        if (httpMethod === 'POST') {
            headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(cleaned);
        }
        else {
            fullUrl += buildQueryString(cleaned);
        }
        const res = await fetch(fullUrl, init);
        const json = (await res.json().catch(() => ({})));
        if (!res.ok || json.ok === false || json.success === false) {
            const errObj = json.error ?? {};
            throw new TypeTubeError(errObj.message || json.message || `HTTP ${res.status}`, errObj.code || 'HTTP_ERROR', errObj.status ?? res.status, errObj.details);
        }
        return ('data' in json ? json.data : json);
    }
    /** Attach client-bound download helpers to a resolved media object. */
    attach(result) {
        if (result && typeof result === 'object') {
            Object.defineProperties(result, {
                downloadAudio: {
                    value: (o) => downloadAudio(result, o),
                    enumerable: false,
                    configurable: true,
                },
                downloadVideo: {
                    value: (o) => downloadVideo(result, o),
                    enumerable: false,
                    configurable: true,
                },
                downloadMedia: {
                    value: (o) => downloadMedia(result, o),
                    enumerable: false,
                    configurable: true,
                },
            });
        }
        return result;
    }
    // ─── Resolution ──────────────────────────────────────────────────────────
    /**
     * Resolve a track/video from any URL or search query. Pass `platform` to
     * target a specific source; otherwise the server auto-detects.
     *
     * ```ts
     * const song = await client.resolve('blinding lights', { platform: 'youtube-music' });
     * await song.downloadAudio({ output: './song.m4a' });
     * ```
     */
    async resolve(input, options) {
        const { params, control } = splitOptions(options);
        const merged = normalizeInput(input, params);
        const base = canonicalPlatform(merged.platform);
        delete merged.platform;
        const method = base ?? 'resolve';
        return this.attach(await this.request(method, merged, control));
    }
    /** Convenience: resolve by search query (forces query mode even for URL-like text). */
    async search(query, options) {
        const { params, control } = splitOptions(options);
        const base = canonicalPlatform(params.platform);
        delete params.platform;
        const method = base ?? 'resolve';
        return this.attach(await this.request(method, { ...params, q: query }, control));
    }
    /** Resolve via the universal *music* pipeline. */
    async music(input, options) {
        const { params, control } = splitOptions(options);
        return this.attach(await this.request('music', normalizeInput(input, params), control));
    }
    /** Resolve via the universal *media* pipeline. */
    async media(input, options) {
        const { params, control } = splitOptions(options);
        return this.attach(await this.request('media', normalizeInput(input, params), control));
    }
    /** Resolve a photo/image post (X, Pinterest, …). */
    async photo(input, options) {
        const { params, control } = splitOptions(options);
        const merged = normalizeInput(input, params);
        const base = canonicalPlatform(merged.platform);
        delete merged.platform;
        const method = base ?? 'photo';
        return this.attach(await this.request(method, merged, control));
    }
    // ─── Lyrics / subtitles ─────────────────────────────────────────────────
    /** Fetch (optionally time-synced) lyrics. */
    async lyrics(input, options) {
        const { params, control } = splitOptions(options);
        const merged = normalizeInput(input, params);
        const base = canonicalPlatform(merged.platform);
        delete merged.platform;
        const method = base ? `${base}/lyrics` : 'music/lyrics';
        return this.request(method, merged, control);
    }
    /** Fetch YouTube subtitles/captions. */
    async subtitles(input, options) {
        const { params, control } = splitOptions(options);
        const merged = normalizeInput(input, params);
        if (merged.id && !merged.url && !merged.q)
            merged.q = merged.id;
        return this.request('youtube/subtitles', merged, control);
    }
    // ─── Playlists ──────────────────────────────────────────────────────────
    /** Fetch a playlist/album. Pass `platform` to target a specific source. */
    async playlist(input, options) {
        const { params, control } = splitOptions(options);
        const merged = normalizeInput(input, params);
        const base = canonicalPlatform(merged.platform);
        delete merged.platform;
        const method = base ? `${base}/playlist` : 'music/playlist';
        return this.request(method, merged, control);
    }
    // ─── YouTube Music browse ───────────────────────────────────────────────
    /** YouTube Music: tracks queued up next after `id`. */
    async upNext(id, options) {
        const { params, control } = splitOptions(options);
        return this.request('youtube/music/upnext', normalizeInput(id, params), control);
    }
    /** YouTube Music: tracks related to `id`. */
    async related(id, options) {
        const { params, control } = splitOptions(options);
        return this.request('youtube/music/related', normalizeInput(id, params), control);
    }
    /** YouTube Music: an artist's catalog. */
    async artist(id, options) {
        const { params, control } = splitOptions(options);
        return this.request('youtube/music/artist', normalizeInput(id, params), control);
    }
    /** YouTube Music: an album's tracks. */
    async album(id, options) {
        const { params, control } = splitOptions(options);
        return this.request('youtube/music/album', normalizeInput(id, params), control);
    }
    /** YouTube Music: search autocomplete suggestions. */
    async suggestions(query) {
        return this.request('youtube/music/suggestions', { q: query });
    }
    // ─── Account ────────────────────────────────────────────────────────────
    /** Current API key's quota/plan summary. */
    async quota() {
        return this.request('me/quota');
    }
    // ─── Downloads ──────────────────────────────────────────────────────────
    /**
     * Download the best (or selected) audio stream. Accepts a URL/query OR an
     * already-resolved media object (avoids re-resolving).
     */
    async downloadAudio(input, options) {
        const media = isMediaResult(input) ? input : await this.resolve(input);
        return downloadAudio(media, options);
    }
    /** Download the best (or selected) video stream. Accepts a URL/query or resolved media. */
    async downloadVideo(input, options) {
        const media = isMediaResult(input) ? input : await this.resolve(input);
        return downloadVideo(media, options);
    }
    /** Download a muxed audio+video file (uses ffmpeg only when needed). Accepts a URL/query or resolved media. */
    async downloadMedia(input, options) {
        const media = isMediaResult(input) ? input : await this.resolve(input);
        return downloadMedia(media, options);
    }
}
export default TypeTubeClient;
//# sourceMappingURL=index.js.map