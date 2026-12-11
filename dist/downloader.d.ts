import type { MediaResult, AudioStream, VideoStream, DownloadOptions, DownloadMediaOptions, DownloadResult, DownloadProgress } from "./types.js";
export declare function downloadStreamUrl(url: string, options?: DownloadOptions, stage?: DownloadProgress["stage"], outputPath?: string): Promise<{
    buffer?: Buffer;
    size: number;
    output?: string;
}>;
export declare function selectAudioStream(media: MediaResult, quality?: string): AudioStream;
export declare function selectVideoStream(media: MediaResult, quality?: string): VideoStream;
export declare function downloadAudio(media: MediaResult, options?: DownloadOptions): Promise<DownloadResult>;
export declare function downloadVideo(media: MediaResult, options?: DownloadOptions): Promise<DownloadResult>;
export declare function downloadMedia(media: MediaResult, options?: DownloadMediaOptions): Promise<DownloadResult>;
//# sourceMappingURL=downloader.d.ts.map