export type Platform = 'YouTube' | 'YouTube Music' | 'Spotify' | 'Apple Music' | 'Deezer' | 'SoundCloud' | 'JioSaavn' | 'Tidal' | 'Audiomack' | 'Gaana' | 'Audius' | 'Hearthis' | 'Mixcloud' | 'X' | 'Pinterest' | (string & {});
export type PlatformScope = 'auto' | 'universal' | 'music' | 'media' | 'youtube' | 'youtube-music' | 'youtube_music' | 'spotify' | 'apple-music' | 'deezer' | 'soundcloud' | 'jiosaavn' | 'tidal' | 'audiomack' | 'gaana' | 'audius' | 'hearthis' | 'mixcloud' | 'x' | 'pinterest' | 'mxplayer' | 'primevideo' | (string & {});
export interface RequestControl {
    timeoutMs?: number;
    signal?: AbortSignal;
}
export interface Thumbnail {
    url: string;
    width?: number;
    height?: number;
}
export interface AudioStream {
    itag: number;
    bitrate: number;
    mimeType: string;
    url: string;
    quality?: string;
    isHiFi?: boolean;
}
export interface VideoStream {
    itag: number;
    quality?: string;
    resolution?: string;
    mimeType: string;
    width?: number;
    height?: number;
    url: string;
    hasAudio?: boolean;
}
export type CacheStatus = 'hit' | 'miss' | 'reset';
export interface MediaMeta {
    latencies: {
        search: string;
        extraction: string;
    };
    cache: {
        search: CacheStatus | null;
        extraction: CacheStatus;
    };
}
export interface DownloadProgress {
    downloadedBytes: number;
    totalBytes: number;
    percent: number;
    speedBps: number;
    stage?: 'downloading_video' | 'downloading_audio' | 'muxing' | 'downloading';
}
export interface MediaQualityObject {
    audio?: AudioQualityTier | string;
    video?: VideoQualityTarget | string;
}
export type QualityOption = 'highest' | 'lowest' | string | MediaQualityObject;
export interface DownloadOptions {
    quality?: QualityOption;
    workers?: number;
    chunkSize?: number;
    output?: string;
    onProgress?: (progress: DownloadProgress) => void;
}
export interface DownloadMediaOptions extends DownloadOptions {
    ffmpegPath?: string;
}
export interface DownloadResult {
    output?: string;
    buffer?: Buffer;
    size: number;
    mimeType?: string;
    title: string;
}
export interface MediaResult {
    success?: boolean;
    type?: string;
    platform: Platform;
    id: string;
    title: string;
    uploader?: string;
    artist?: string;
    artists?: string[];
    album?: string | null;
    uploaderAvatar?: string | null;
    duration: number;
    url?: string;
    thumbnail: string;
    thumbnails: Thumbnail[];
    bestAudio: AudioStream | null;
    bestVideo?: VideoStream | null;
    audioStreams: AudioStream[];
    videoStreams?: VideoStream[];
    images?: Array<{
        url: string;
        width?: number | null;
        height?: number | null;
    }>;
    meta?: MediaMeta;
    downloadAudio?: (options?: DownloadOptions) => Promise<DownloadResult>;
    downloadVideo?: (options?: DownloadOptions) => Promise<DownloadResult>;
    downloadMedia?: (options?: DownloadMediaOptions) => Promise<DownloadResult>;
    [key: string]: any;
}
export type AudioQualityTier = 'low' | 'medium' | 'high' | 'ultra' | 'hifi' | 'highest' | 'lowest';
export type VideoQualityTarget = '144p' | '240p' | '360p' | '480p' | '720p' | '1080p' | '1440p' | '2160p' | '4k' | 'highest' | 'medium' | 'lowest';
export interface ResolveOptions extends RequestControl {
    platform?: PlatformScope;
    cache?: 'hit' | 'miss' | 'reset';
    audio?: AudioQualityTier | boolean;
    video?: VideoQualityTarget | boolean;
    country?: string;
}
export interface LyricsOptions extends RequestControl {
    platform?: PlatformScope;
    translate?: string;
    cache?: 'hit' | 'miss' | 'reset';
}
export interface LyricsLine {
    text: string;
    startMs: number | null;
    endMs: number | null;
}
export interface LyricsResult {
    success?: boolean;
    platform: Platform;
    id: string;
    title?: string | null;
    artist?: string | null;
    isSynced?: boolean;
    provider?: string | null;
    lines: LyricsLine[];
    text?: string;
    [key: string]: any;
}
export interface SubtitlesOptions extends RequestControl {
    lang?: string;
    source?: 'auto' | 'manual' | 'asr';
    cache?: 'hit' | 'miss' | 'reset';
}
export interface SubtitleWord {
    text: string;
    startMs: number;
    endMs: number;
}
export interface SubtitleLine {
    text: string;
    startMs: number;
    endMs: number;
    words?: SubtitleWord[];
}
export interface SubtitlesResult {
    success?: boolean;
    id: string;
    title?: string;
    language: string;
    kind: 'manual' | 'asr';
    availableLanguages?: Array<{
        language: string;
        name?: string;
        kind: string;
    }>;
    lines: SubtitleLine[];
    text?: string;
    [key: string]: any;
}
export interface PlaylistOptions extends RequestControl {
    platform?: PlatformScope;
    cursor?: string;
    cache?: 'hit' | 'miss' | 'reset';
    country?: string;
}
export interface PlaylistTrack {
    id: string;
    title: string;
    artist?: string | null;
    artists?: string[];
    album?: string | null;
    duration?: number | null;
    thumbnail?: string | null;
    url: string;
    [key: string]: any;
}
export interface PlaylistResult {
    success?: boolean;
    platform: Platform;
    id: string;
    title: string;
    author?: string | null;
    trackCount?: number | null;
    tracks: PlaylistTrack[];
    next?: string | null;
    truncated?: boolean;
    [key: string]: any;
}
export interface BrowseOptions extends RequestControl {
    platform?: PlatformScope;
    cursor?: string;
    country?: string;
    cache?: 'hit' | 'miss' | 'reset';
}
export interface RadioOptions extends BrowseOptions {
    artist?: string;
    playlist?: string;
}
export interface QuotaResult {
    success?: boolean;
    id: string;
    name: string;
    tier: 'standard' | 'premium';
    status: string;
    plan: {
        name: string;
        expiry?: number | null;
    } | string;
    scopes: string[];
    quota: Record<string, any>;
    quotaStatus: Record<string, any>;
}
export interface AuthResult {
    authenticated: boolean;
    tier?: 'standard' | 'premium';
    plan?: {
        name: string;
        expiry?: number | null;
    } | string;
    scopes?: string[];
    srt?: string;
    token?: string;
    [key: string]: any;
}
export interface ClientAuthOptions {
    api_key?: string;
    apiKey?: string;
    token?: string;
}
export type TransportType = 'rpc' | 'neat' | 'rest';
export interface ClientOptions {
    host?: string;
    port?: number;
    baseUrl?: string;
    transport?: TransportType;
    apiKey?: string;
    token?: string;
    auth?: ClientAuthOptions;
    origin?: number;
    timeoutMs?: number;
    autoAuth?: boolean;
    /**
     * When an SRT token is rejected (HTTP 401) and an API key is available, transparently
     * re-exchange the key for a fresh token and retry the request once. Default: true.
     */
    autoRefreshToken?: boolean;
    /**
     * On a dropped neat socket, transparently reconnect and retry the request once.
     * Default: true.
     */
    autoReconnect?: boolean;
    /**
     * When the server returns 429 (rate limit / quota), wait the advertised `retryAfter`
     * seconds and retry automatically, up to `maxRateLimitRetries` times. Default: false
     * (the 429 is thrown so the caller can decide).
     */
    retryOn429?: boolean;
    /** Maximum automatic retries when `retryOn429` is enabled. Default: 2. */
    maxRateLimitRetries?: number;
    /** Cap on how long a single `retryOn429` wait may be, in seconds. Default: 60. */
    maxRetryAfterSeconds?: number;
}
//# sourceMappingURL=types.d.ts.map