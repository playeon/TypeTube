import type { AuthResult, BrowseOptions, ClientAuthOptions, ClientOptions, DownloadMediaOptions, DownloadOptions, DownloadResult, LyricsOptions, LyricsResult, MediaResult, PlaylistOptions, PlaylistResult, QuotaResult, RequestControl, ResolveOptions, SubtitlesOptions, SubtitlesResult } from './types.js';
export * from './types.js';
export { TypeTubeError } from './errors.js';
export { downloadAudio, downloadVideo, downloadMedia } from './downloader.js';
export { canonicalPlatform, platformKey, PLATFORM_METHODS } from './platforms.js';
export { NeatClient } from './neat-client.js';
/** A resolved media object with download helpers bound to this client's result. */
export type ResolvedMedia = MediaResult & Required<Pick<MediaResult, 'downloadAudio' | 'downloadVideo' | 'downloadMedia'>>;
export declare class TypeTubeClient {
    private readonly host;
    private readonly port;
    private readonly baseUrl;
    private readonly transport;
    private readonly timeoutMs;
    private readonly autoAuth;
    private readonly origin?;
    private authConfig;
    private token?;
    private neat;
    private connectPromise;
    /**
     * @param options Connection + auth config. Defaults to a local `neat`
     * (raw-TCP RPC) transport on `127.0.0.1:3001`.
     */
    constructor(options?: ClientOptions);
    /** True when the transport is usable (always true for REST). */
    get isConnected(): boolean;
    /** Open the RPC connection (no-op for REST). Safe to call repeatedly. */
    connect(): Promise<void>;
    /** Close the RPC connection and release resources. */
    disconnect(): void;
    /** Alias for {@link disconnect}. */
    close(): void;
    /** Dispose support: `await using client = new TypeTubeClient()`. */
    [Symbol.dispose](): void;
    /**
     * Authenticate. If an API key is configured it is exchanged for a session
     * token; otherwise an existing token is used. Called automatically by every
     * request when `autoAuth` is on, so usually you don't need to call it.
     */
    auth(credentials?: ClientAuthOptions): Promise<AuthResult>;
    /** Exchange an API key for a short-lived session token (SRT). */
    exchangeToken(apiKey?: string): Promise<AuthResult>;
    /** Round-trip latency check. */
    ping(): Promise<{
        pong: boolean;
        latencyMs: number;
    }>;
    /**
     * Low-level escape hatch: call any server method directly. Returns the
     * unwrapped data and throws `TypeTubeError` on an error envelope.
     */
    rpc<T = unknown>(method: string, params?: Record<string, unknown>, opts?: {
        httpMethod?: 'GET' | 'POST';
        restPath?: string;
    } & RequestControl): Promise<T>;
    private request;
    /** Attach client-bound download helpers to a resolved media object. */
    private attach;
    /**
     * Resolve a track/video from any URL or search query. Pass `platform` to
     * target a specific source; otherwise the server auto-detects.
     *
     * ```ts
     * const song = await client.resolve('blinding lights', { platform: 'youtube-music' });
     * await song.downloadAudio({ output: './song.m4a' });
     * ```
     */
    resolve(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia>;
    /** Convenience: resolve by search query (forces query mode even for URL-like text). */
    search(query: string, options?: ResolveOptions): Promise<ResolvedMedia>;
    /** Resolve via the universal *music* pipeline. */
    music(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia>;
    /** Resolve via the universal *media* pipeline. */
    media(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia>;
    /** Resolve a photo/image post (X, Pinterest, …). */
    photo(input: string | ResolveOptions, options?: ResolveOptions): Promise<ResolvedMedia>;
    /** Fetch (optionally time-synced) lyrics. */
    lyrics(input: string | LyricsOptions, options?: LyricsOptions): Promise<LyricsResult>;
    /** Fetch YouTube subtitles/captions. */
    subtitles(input: string | SubtitlesOptions, options?: SubtitlesOptions): Promise<SubtitlesResult>;
    /** Fetch a playlist/album. Pass `platform` to target a specific source. */
    playlist(input: string | PlaylistOptions, options?: PlaylistOptions): Promise<PlaylistResult>;
    /** YouTube Music: tracks queued up next after `id`. */
    upNext(id: string, options?: BrowseOptions): Promise<Record<string, unknown>>;
    /** YouTube Music: tracks related to `id`. */
    related(id: string, options?: BrowseOptions): Promise<Record<string, unknown>>;
    /** YouTube Music: an artist's catalog. */
    artist(id: string, options?: BrowseOptions): Promise<Record<string, unknown>>;
    /** YouTube Music: an album's tracks. */
    album(id: string, options?: BrowseOptions): Promise<Record<string, unknown>>;
    /** YouTube Music: search autocomplete suggestions. */
    suggestions(query: string): Promise<Record<string, unknown>>;
    /** Current API key's quota/plan summary. */
    quota(): Promise<QuotaResult>;
    /**
     * Download the best (or selected) audio stream. Accepts a URL/query OR an
     * already-resolved media object (avoids re-resolving).
     */
    downloadAudio(input: string | MediaResult | ResolveOptions, options?: DownloadOptions): Promise<DownloadResult>;
    /** Download the best (or selected) video stream. Accepts a URL/query or resolved media. */
    downloadVideo(input: string | MediaResult | ResolveOptions, options?: DownloadOptions): Promise<DownloadResult>;
    /** Download a muxed audio+video file (uses ffmpeg only when needed). Accepts a URL/query or resolved media. */
    downloadMedia(input: string | MediaResult | ResolveOptions, options?: DownloadMediaOptions): Promise<DownloadResult>;
}
export default TypeTubeClient;
//# sourceMappingURL=index.d.ts.map