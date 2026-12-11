import { gunzipSync } from 'node:zlib';
import { NeatClient } from './neat-client.js';
import { unpack } from './neatpack.js';
import { TypeTubeError, type RateLimitInfo } from './errors.js';
import { downloadAudio, downloadVideo, downloadMedia } from './downloader.js';
import { canonicalPlatform } from './platforms.js';
import type {
  AuthResult,
  BrowseOptions,
  RadioOptions,
  ClientAuthOptions,
  ClientOptions,
  DownloadMediaOptions,
  DownloadOptions,
  DownloadResult,
  LyricsOptions,
  LyricsResult,
  MediaResult,
  PlaylistOptions,
  PlaylistResult,
  QuotaResult,
  RequestControl,
  ResolveOptions,
  SubtitlesOptions,
  SubtitlesResult,
  TransportType,
} from './types.js';

export * from './types.js';
export { TypeTubeError, type RateLimitInfo } from './errors.js';
export { downloadAudio, downloadVideo, downloadMedia } from './downloader.js';
export { canonicalPlatform, platformKey, PLATFORM_METHODS } from './platforms.js';
export { NeatClient } from './neat-client.js';

const CONTROL_KEYS = ['timeoutMs', 'signal'] as const;

export type ResolvedMedia = MediaResult &
  Required<Pick<MediaResult, 'downloadAudio' | 'downloadVideo' | 'downloadMedia'>>;

function isMediaResult(value: unknown): value is MediaResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('audioStreams' in value || 'videoStreams' in value || 'bestAudio' in value)
  );
}

function splitOptions(options?: Record<string, unknown>): {
  params: Record<string, unknown>;
  control: RequestControl;
} {
  const params: Record<string, unknown> = {};
  const control: RequestControl = {};
  if (options) {
    for (const [k, v] of Object.entries(options)) {
      if ((CONTROL_KEYS as readonly string[]).includes(k)) {
        (control as Record<string, unknown>)[k] = v;
      } else {
        params[k] = v;
      }
    }
  }
  return { params, control };
}

function normalizeInput(
  input: string | object,
  params: Record<string, unknown> = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...params };
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      throw new TypeTubeError('Input is required (url or search query)', 'INVALID_INPUT', 400);
    }
    if (/^https?:\/\//i.test(trimmed)) out.url = trimmed;
    else out.q = trimmed;
  } else if (input && typeof input === 'object') {
    Object.assign(out, input);
  }
  return out;
}

function cleanParams(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

function buildQueryString(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(cleanParams(params))) {
    sp.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

function parseRateLimitHeaders(headers: Headers, envelopeRetryAfter?: unknown): RateLimitInfo | null {
  const num = (raw: string | null): number | undefined => {
    if (raw == null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };
  const info: RateLimitInfo = {
    limit: num(headers.get('x-ratelimit-limit')),
    remaining: num(headers.get('x-ratelimit-remaining')),
    reset: num(headers.get('x-ratelimit-reset')),
    retryAfter: num(headers.get('retry-after')) ?? (typeof envelopeRetryAfter === 'number' ? envelopeRetryAfter : undefined),
  };
  const hasAny = Object.values(info).some((v) => v !== undefined);
  return hasAny ? info : null;
}

function isConnectionDropError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (code === 'ECONNRESET' || code === 'EPIPE' || code === 'ECONNREFUSED') return true;
  const msg = String((err as { message?: string } | null)?.message ?? '');
  return /client is closed|connection closed|socket hang up|write failed/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function unwrapEnvelope<T>(res: any): T {
  if (res && typeof res === 'object' && (res._gz instanceof Uint8Array || Buffer.isBuffer(res._gz))) {
    res = unpack(gunzipSync(res._gz));
  }
  if (res && typeof res === 'object') {
    if (res.success === false || res.ok === false) {
      const err = res.error ?? {};
      const error = new TypeTubeError(
        err.message || res.message || 'Request failed',
        err.code || 'REQUEST_FAILED',
        err.status ?? res.status ?? 500,
        err.details,
      );
      const retryAfter = err.retryAfter ?? res.retryAfter;
      if (typeof retryAfter === 'number') {
        error.retryAfter = retryAfter;
        error.rateLimit = { retryAfter };
      }
      throw error;
    }
    if (res.ok === true && 'data' in res) return res.data as T;
  }
  return res as T;
}

export class TypeTubeClient {
  private readonly host: string;
  private readonly port: number;
  private readonly baseUrl: string;
  private readonly transport: 'rpc' | 'rest';
  private readonly timeoutMs: number;
  private readonly autoAuth: boolean;
  private readonly autoRefreshToken: boolean;
  private readonly autoReconnect: boolean;
  private readonly retryOn429: boolean;
  private readonly maxRateLimitRetries: number;
  private readonly maxRetryAfterSeconds: number;
  private readonly origin?: number;
  private authConfig: ClientAuthOptions;
  private token?: string;
  private neat: NeatClient | null = null;
  private connectPromise: Promise<void> | null = null;

  constructor(options: ClientOptions = {}) {
    this.transport = options.transport === 'rest' ? 'rest' : 'rpc';
    this.host = options.host ?? 'api.typetube.xyz';
    this.port = options.port ?? 5678;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.autoAuth = options.autoAuth ?? true;
    this.autoRefreshToken = options.autoRefreshToken ?? true;
    this.autoReconnect = options.autoReconnect ?? true;
    this.retryOn429 = options.retryOn429 ?? false;
    this.maxRateLimitRetries = options.maxRateLimitRetries ?? 2;
    this.maxRetryAfterSeconds = options.maxRetryAfterSeconds ?? 60;
    this.origin = options.origin;

    if (options.baseUrl) {
      this.baseUrl = options.baseUrl.replace(/\/+$/, '');
      try {
        const parsed = new URL(this.baseUrl);
        if (!options.host) this.host = parsed.hostname;
        if (!options.port && parsed.port) this.port = parseInt(parsed.port, 10);
      } catch {

      }
    } else if (!options.host && !options.port) {
      this.baseUrl = 'https://api.typetube.xyz';
    } else if (this.port === 443) {
      this.baseUrl = `https://${this.host}`;
    } else {
      this.baseUrl = `http://${this.host}:${this.port}`;
    }

    this.authConfig = {
      ...options.auth,
      ...(options.apiKey ? { apiKey: options.apiKey } : {}),
      ...(options.token ? { token: options.token } : {}),
    };
    this.token = this.authConfig.token;
  }

  get isConnected(): boolean {
    return this.transport === 'rest' || (this.neat !== null && this.neat.isConnected && !this.neat.closed);
  }

  async connect(): Promise<void> {
    if (this.transport === 'rest') return;
    if (this.neat && this.neat.isConnected && !this.neat.closed) return;
    if (this.connectPromise) return this.connectPromise;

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
      } finally {
        this.connectPromise = null;
      }
    })();

    return this.connectPromise;
  }

  disconnect(): void {
    if (this.neat) {
      this.neat.close();
      this.neat = null;
    }
    this.connectPromise = null;
  }

  close(): void {
    this.disconnect();
  }

  [Symbol.dispose](): void {
    this.disconnect();
  }

  async auth(credentials?: ClientAuthOptions): Promise<AuthResult> {
    if (credentials) {
      this.authConfig = { ...this.authConfig, ...credentials };
      if (credentials.token) this.token = credentials.token;
    }
    if (this.transport === 'rpc') await this.connect();

    const apiKey = this.authConfig.apiKey ?? this.authConfig.api_key;
    if (apiKey) return this.exchangeToken(apiKey);
    if (this.token) return { authenticated: true, token: this.token };
    throw new TypeTubeError('API key or token is required', 'UNAUTHORIZED', 401);
  }

  async exchangeToken(apiKey?: string): Promise<AuthResult> {
    const key = apiKey ?? this.authConfig.apiKey ?? this.authConfig.api_key;
    if (!key) {
      throw new TypeTubeError('API key is required to exchange for a token', 'UNAUTHORIZED', 401);
    }
    const res = await this.request<AuthResult>('auth/token', { apiKey: key }, { httpMethod: 'POST' });
    if (res?.token) this.token = res.token;
    return res;
  }

  async ping(): Promise<{ pong: boolean; latencyMs: number }> {
    const start = Date.now();
    if (this.transport === 'rest') {
      await this.request('/');
      return { pong: true, latencyMs: Date.now() - start };
    }
    await this.connect();
    const latency = await this.neat!.ping(this.timeoutMs);
    return { pong: true, latencyMs: latency || Date.now() - start };
  }

  async rpc<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    opts?: { httpMethod?: 'GET' | 'POST'; restPath?: string } & RequestControl,
  ): Promise<T> {
    return this.request<T>(method, params, opts);
  }

  private async request<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    opts?: { httpMethod?: 'GET' | 'POST'; restPath?: string } & RequestControl,
  ): Promise<T> {
    const isAuthCall = method === 'auth/token';
    const apiKey = this.authConfig.apiKey ?? this.authConfig.api_key;
    let refreshedToken = false;
    let reconnected = false;
    let rateLimitRetries = 0;

    for (;;) {
      try {
        return await this.performRequest<T>(method, params, opts);
      } catch (err) {
        // 1) Expired/invalid SRT token -> re-exchange the API key once and retry.
        if (
          !isAuthCall &&
          this.autoRefreshToken &&
          !refreshedToken &&
          !!this.token &&
          !!apiKey &&
          err instanceof TypeTubeError &&
          err.statusCode === 401
        ) {
          refreshedToken = true;
          this.token = undefined;
          try {
            await this.exchangeToken(apiKey);
          } catch {
            throw err; // refresh failed -> surface the original auth error
          }
          continue;
        }

        // 2) Dropped neat socket -> reconnect once and retry.
        if (
          this.transport === 'rpc' &&
          this.autoReconnect &&
          !reconnected &&
          !isAuthCall &&
          isConnectionDropError(err)
        ) {
          reconnected = true;
          this.disconnect();
          try {
            await this.connect();
          } catch {
            throw err;
          }
          continue;
        }

        // 3) Rate limited -> optionally wait out retryAfter and retry.
        if (
          this.retryOn429 &&
          err instanceof TypeTubeError &&
          err.statusCode === 429 &&
          rateLimitRetries < this.maxRateLimitRetries
        ) {
          const waitSec = Math.min(err.retryAfter ?? 1, this.maxRetryAfterSeconds);
          rateLimitRetries++;
          await sleep(Math.max(0, waitSec) * 1000);
          continue;
        }

        throw err;
      }
    }
  }

  private async performRequest<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    opts?: { httpMethod?: 'GET' | 'POST'; restPath?: string } & RequestControl,
  ): Promise<T> {
    const cleaned = cleanParams(params);
    const apiKey = this.authConfig.apiKey ?? this.authConfig.api_key;
    const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;

    if (this.transport === 'rpc') {
      await this.connect();
      const payload: Record<string, unknown> = { ...cleaned, _gz: 1 };
      if (this.autoAuth && method !== 'auth/token') {
        if (this.token && payload.token === undefined) payload.token = this.token;
        else if (apiKey && payload.apiKey === undefined && payload.api_key === undefined) {
          payload.apiKey = apiKey;
        }
      }
      const res = await this.neat!.invoke<any>(method, payload, { timeoutMs });
      return unwrapEnvelope<T>(res);
    }

    const target = opts?.restPath ?? method;
    const path = target.startsWith('/') ? target : `/${target}`;
    const httpMethod = opts?.httpMethod ?? 'GET';
    const headers: Record<string, string> = {
      Accept: 'application/x-neatpack, application/json',
      'Accept-Encoding': 'gzip',
      'X-TypeTube-Format': 'neatpack',
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    else if (apiKey) headers['x-api-key'] = apiKey;

    let fullUrl = `${this.baseUrl}${path}`;
    const init: RequestInit = {
      method: httpMethod,
      headers,
      signal: opts?.signal ?? AbortSignal.timeout(timeoutMs),
    };

    if (httpMethod === 'POST') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(cleaned);
    } else {
      fullUrl += buildQueryString(cleaned);
    }

    const res = await fetch(fullUrl, init);
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    let json: Record<string, any> = {};
    if (contentType.includes('application/x-neatpack')) {
      let rawBuf = Buffer.from(await res.arrayBuffer());
      if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        rawBuf = gunzipSync(rawBuf);
      }
      const decoded = unpack(rawBuf);
      if (decoded && typeof decoded === 'object') json = decoded as Record<string, any>;
    } else {
      json = (await res.json().catch(() => ({}))) as Record<string, any>;
    }
    if (!res.ok || json.ok === false || json.success === false) {
      const errObj = json.error ?? {};
      const error = new TypeTubeError(
        errObj.message || json.message || `HTTP ${res.status}`,
        errObj.code || 'HTTP_ERROR',
        errObj.status ?? res.status,
        errObj.details,
      );
      const rateLimit = parseRateLimitHeaders(res.headers, errObj.retryAfter);
      if (rateLimit) {
        error.rateLimit = rateLimit;
        if (typeof rateLimit.retryAfter === 'number') error.retryAfter = rateLimit.retryAfter;
      }
      throw error;
    }
    return ('data' in json ? json.data : json) as T;
  }

  private attach(result: MediaResult): ResolvedMedia {
    if (result && typeof result === 'object') {
      Object.defineProperties(result, {
        downloadAudio: {
          value: (o?: DownloadOptions) => downloadAudio(result, o),
          enumerable: false,
          configurable: true,
        },
        downloadVideo: {
          value: (o?: DownloadOptions) => downloadVideo(result, o),
          enumerable: false,
          configurable: true,
        },
        downloadMedia: {
          value: (o?: DownloadMediaOptions) => downloadMedia(result, o),
          enumerable: false,
          configurable: true,
        },
      });
    }
    return result as ResolvedMedia;
  }

  async resolve(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    const base = canonicalPlatform(merged.platform as string | undefined);
    delete merged.platform;
    const method = base ?? 'resolve';
    return this.attach(await this.request<MediaResult>(method, merged, control));
  }

  async search(query: string, options?: ResolveOptions): Promise<ResolvedMedia> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const base = canonicalPlatform(params.platform as string | undefined);
    delete params.platform;
    const method = base ?? 'resolve';
    return this.attach(await this.request<MediaResult>(method, { ...params, q: query }, control));
  }

  async music(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    return this.attach(await this.request<MediaResult>('music', normalizeInput(input, params), control));
  }

  async media(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    return this.attach(await this.request<MediaResult>('media', normalizeInput(input, params), control));
  }

  async photo(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    const base = canonicalPlatform(merged.platform as string | undefined);
    delete merged.platform;
    const method = base ?? 'photo';
    return this.attach(await this.request<MediaResult>(method, merged, control));
  }

  async lyrics(input: string | LyricsOptions, options?: LyricsOptions): Promise<LyricsResult> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    const base = canonicalPlatform(merged.platform as string | undefined);
    delete merged.platform;
    const method = base ? `${base}/lyrics` : 'music/lyrics';
    return this.request<LyricsResult>(method, merged, control);
  }

  async subtitles(input: string | SubtitlesOptions, options?: SubtitlesOptions): Promise<SubtitlesResult> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    if (merged.id && !merged.url && !merged.q) merged.q = merged.id;
    return this.request<SubtitlesResult>('youtube/subtitles', merged, control);
  }

  async playlist(input: string | PlaylistOptions, options?: PlaylistOptions): Promise<PlaylistResult> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    const base = canonicalPlatform(merged.platform as string | undefined);
    delete merged.platform;
    const method = base ? `${base}/playlist` : 'music/playlist';
    return this.request<PlaylistResult>(method, merged, control);
  }

  async mediaPlaylist(input: string | PlaylistOptions, options?: PlaylistOptions): Promise<PlaylistResult> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(input, params);
    delete merged.platform;
    return this.request<PlaylistResult>('media/playlist', merged, control);
  }

  async upNext(id: string, options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    const merged = normalizeInput(id, params);
    const base = canonicalPlatform(merged.platform as string | undefined);
    delete merged.platform;
    const method = base === 'youtube' ? 'youtube/upnext' : 'youtube/music/upnext';
    return this.request(method, merged, control);
  }

  async related(id: string, options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    return this.request('youtube/music/related', normalizeInput(id, params), control);
  }

  async radio(input: string | RadioOptions, options?: RadioOptions): Promise<Record<string, unknown>> {
    const opts = typeof input === 'string' ? options : input;
    const { params, control } = splitOptions(opts as Record<string, unknown>);
    delete params.platform;
    if (typeof input === 'string') {
      const s = input.trim();
      if (!s) throw new TypeTubeError('Artist, playlist, or cursor is required', 'INVALID_INPUT', 400);
      if (/^(PL|OLAK|RD|UU|FL|LP|LL)/.test(s) || s.includes('list=')) params.playlist = s;
      else params.artist = s;
    }
    return this.request('youtube/music/radio', params, control);
  }

  async artist(id: string, options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    return this.request('youtube/music/artist', normalizeInput(id, params), control);
  }

  async album(id: string, options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    return this.request('youtube/music/album', normalizeInput(id, params), control);
  }

  async charts(options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    delete params.platform;
    return this.request('youtube/music/charts', params, control);
  }

  async newReleases(options?: BrowseOptions): Promise<Record<string, unknown>> {
    const { params, control } = splitOptions(options as Record<string, unknown>);
    delete params.platform;
    return this.request('youtube/music/new-releases', params, control);
  }

  async moods(idOrOptions?: string | BrowseOptions, options?: BrowseOptions): Promise<Record<string, unknown>> {
    const opts = typeof idOrOptions === 'string' ? options : idOrOptions;
    const { params, control } = splitOptions(opts as Record<string, unknown>);
    delete params.platform;
    if (typeof idOrOptions === 'string') params.id = idOrOptions;
    return this.request('youtube/music/moods', params, control);
  }

  async suggestions(query: string): Promise<Record<string, unknown>> {
    return this.request('youtube/music/suggestions', { q: query });
  }

  async quota(): Promise<QuotaResult> {
    return this.request<QuotaResult>('me/quota');
  }

  async downloadAudio(
    input: string | MediaResult | ResolveOptions,
    options?: DownloadOptions,
  ): Promise<DownloadResult> {
    const media = isMediaResult(input) ? input : await this.resolve(input as string | ResolveOptions);
    return downloadAudio(media, options);
  }

  async downloadVideo(
    input: string | MediaResult | ResolveOptions,
    options?: DownloadOptions,
  ): Promise<DownloadResult> {
    const media = isMediaResult(input) ? input : await this.resolve(input as string | ResolveOptions);
    return downloadVideo(media, options);
  }

  async downloadMedia(
    input: string | MediaResult | ResolveOptions,
    options?: DownloadMediaOptions,
  ): Promise<DownloadResult> {
    const media = isMediaResult(input) ? input : await this.resolve(input as string | ResolveOptions);
    return downloadMedia(media, options);
  }
}

export default TypeTubeClient;
