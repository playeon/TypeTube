import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { TypeTubeError } from "./errors.js";
async function probeContentLength(url) {
    const headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    };
    try {
        const headRes = await fetch(url, { method: "HEAD", headers });
        const cl = headRes.headers.get("content-length");
        if (cl && parseInt(cl, 10) > 0) {
            return parseInt(cl, 10);
        }
    }
    catch (_) { }
    try {
        const rangeRes = await fetch(url, {
            method: "GET",
            headers: { ...headers, Range: "bytes=0-0" }
        });
        const cr = rangeRes.headers.get("content-range");
        if (cr) {
            const match = cr.match(/\/(\d+)$/);
            if (match && match[1]) {
                return parseInt(match[1], 10);
            }
        }
        const cl = rangeRes.headers.get("content-length");
        if (cl && parseInt(cl, 10) > 0) {
            return parseInt(cl, 10);
        }
    }
    catch (_) { }
    return 0;
}
export async function downloadStreamUrl(url, options = {}, stage = "downloading", outputPath) {
    const headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    };
    const totalLength = await probeContentLength(url);
    const workers = Math.max(1, Math.min(16, options.workers || 6));
    const chunkSize = Math.max(262144, options.chunkSize || 1048576 * 8);
    // Small or unknown-length downloads: single request. Stream straight to disk when an
    // output path is given so the whole file never lands in memory.
    if (totalLength <= 0 || totalLength <= chunkSize) {
        const res = await fetch(url, { headers });
        if (!res.ok) {
            throw new TypeTubeError(`Download failed with status ${res.status}`, "DOWNLOAD_FAILED", res.status);
        }
        if (outputPath) {
            await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
            if (!res.body)
                throw new TypeTubeError("Empty download response body", "DOWNLOAD_FAILED", 502);
            let downloaded = 0;
            const startTime = Date.now();
            const source = Readable.fromWeb(res.body);
            source.on("data", (c) => {
                downloaded += c.length;
                if (options.onProgress) {
                    const elapsed = Math.max(1, (Date.now() - startTime) / 1000);
                    options.onProgress({
                        downloadedBytes: downloaded,
                        totalBytes: totalLength > 0 ? totalLength : downloaded,
                        percent: totalLength > 0 ? Math.min(100, Math.round((downloaded / totalLength) * 1000) / 10) : 0,
                        speedBps: Math.round(downloaded / elapsed),
                        stage
                    });
                }
            });
            try {
                await pipeline(source, fs.createWriteStream(outputPath));
            }
            catch (e) {
                await fs.promises.unlink(outputPath).catch(() => { });
                throw new TypeTubeError(`Download failed while writing to disk: ${e instanceof Error ? e.message : String(e)}`, "DOWNLOAD_FAILED", 500);
            }
            return { size: downloaded, output: outputPath };
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (options.onProgress) {
            options.onProgress({ downloadedBytes: buf.length, totalBytes: buf.length, percent: 100, speedBps: 0, stage });
        }
        return { buffer: buf, size: buf.length };
    }
    const chunkRanges = [];
    let curr = 0;
    let idx = 0;
    while (curr < totalLength) {
        const end = Math.min(curr + chunkSize - 1, totalLength - 1);
        chunkRanges.push({ index: idx++, start: curr, end });
        curr = end + 1;
    }
    // With an output path, each chunk is written to its offset in the file and never retained,
    // so peak memory is ~ workers x chunkSize instead of the whole file.
    let fh = null;
    const chunks = outputPath ? null : new Array(chunkRanges.length);
    if (outputPath) {
        await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
        fh = await fs.promises.open(outputPath, "w");
        await fh.truncate(totalLength);
    }
    let downloadedBytes = 0;
    const startTime = Date.now();
    let queuePos = 0;
    async function workerLoop() {
        while (true) {
            const myIdx = queuePos++;
            if (myIdx >= chunkRanges.length)
                break;
            const item = chunkRanges[myIdx];
            const rangeHeader = `bytes=${item.start}-${item.end}`;
            let attempts = 0;
            let ok = false;
            while (!ok && attempts < 3) {
                attempts++;
                try {
                    const res = await fetch(url, {
                        headers: { ...headers, Range: rangeHeader }
                    });
                    if (!res.ok && res.status !== 206) {
                        throw new Error(`HTTP ${res.status}`);
                    }
                    const ab = await res.arrayBuffer();
                    const chunkBuf = Buffer.from(ab);
                    if (fh) {
                        await fh.write(chunkBuf, 0, chunkBuf.length, item.start);
                    }
                    else {
                        chunks[item.index] = chunkBuf;
                    }
                    downloadedBytes += chunkBuf.length;
                    ok = true;
                    if (options.onProgress) {
                        const elapsed = Math.max(1, (Date.now() - startTime) / 1000);
                        const speedBps = Math.round(downloadedBytes / elapsed);
                        const percent = Math.min(100, Math.round((downloadedBytes / totalLength) * 1000) / 10);
                        options.onProgress({
                            downloadedBytes,
                            totalBytes: totalLength,
                            percent,
                            speedBps,
                            stage
                        });
                    }
                }
                catch (e) {
                    if (attempts >= 3) {
                        throw new TypeTubeError(`Failed chunk ${item.start}-${item.end}: ${e instanceof Error ? e.message : String(e)}`, "CHUNK_DOWNLOAD_FAILED", 500);
                    }
                    await new Promise((r) => setTimeout(r, 500 * attempts));
                }
            }
        }
    }
    try {
        const workerPromises = Array.from({ length: workers }, () => workerLoop());
        await Promise.all(workerPromises);
    }
    catch (e) {
        if (fh) {
            await fh.close().catch(() => { });
            await fs.promises.unlink(outputPath).catch(() => { });
        }
        throw e;
    }
    if (fh) {
        await fh.close();
        return { size: totalLength, output: outputPath };
    }
    const fullBuffer = Buffer.concat(chunks);
    return { buffer: fullBuffer, size: fullBuffer.length };
}
export function selectAudioStream(media, quality) {
    const streams = media.audioStreams || [];
    if (streams.length === 0) {
        if (media.bestAudio)
            return media.bestAudio;
        throw new TypeTubeError("No audio streams available", "NO_AUDIO_STREAMS", 404);
    }
    if (quality === "lowest") {
        return [...streams].sort((a, b) => a.bitrate - b.bitrate)[0];
    }
    if (quality && quality !== "highest") {
        const qLower = quality.toLowerCase();
        const matched = streams.find((s) => (s.quality && s.quality.toLowerCase().includes(qLower)) ||
            s.mimeType.toLowerCase().includes(qLower) ||
            String(s.itag) === quality);
        if (matched)
            return matched;
    }
    return media.bestAudio || streams[0];
}
export function selectVideoStream(media, quality) {
    const streams = media.videoStreams || [];
    if (streams.length === 0) {
        if (media.bestVideo)
            return media.bestVideo;
        throw new TypeTubeError("No video streams available", "NO_VIDEO_STREAMS", 404);
    }
    if (quality === "lowest") {
        const preMuxedLow = streams.find((s) => (s.hasAudio || s.itag === 18 || s.mimeType.includes("mp4a")) && (s.height || 0) <= 360);
        if (preMuxedLow)
            return preMuxedLow;
        return [...streams].sort((a, b) => (a.height || 0) - (b.height || 0))[0];
    }
    if (quality && quality !== "highest") {
        const qLower = quality.toLowerCase();
        const is360pOrLess = qLower === "360p" ||
            qLower === "240p" ||
            qLower === "144p" ||
            (!isNaN(parseInt(qLower, 10)) && parseInt(qLower, 10) <= 360);
        if (is360pOrLess) {
            const preMuxed = streams.find((s) => (s.hasAudio || s.itag === 18 || s.mimeType.includes("mp4a")) && (s.height || 0) <= 360);
            if (preMuxed)
                return preMuxed;
        }
        const matched = streams.find((s) => (s.quality && s.quality.toLowerCase().includes(qLower)) ||
            (s.resolution && s.resolution.toLowerCase().includes(qLower)) ||
            String(s.itag) === quality);
        if (matched)
            return matched;
    }
    return media.bestVideo || streams[0];
}
export async function downloadAudio(media, options = {}) {
    const quality = typeof options.quality === "object" ? options.quality?.audio : options.quality;
    const stream = selectAudioStream(media, quality);
    if (options.output) {
        const fullPath = path.resolve(options.output);
        const { size } = await downloadStreamUrl(stream.url, options, "downloading_audio", fullPath);
        return { output: fullPath, size, mimeType: stream.mimeType, title: media.title };
    }
    const { buffer, size } = await downloadStreamUrl(stream.url, options, "downloading_audio");
    return {
        buffer,
        size,
        mimeType: stream.mimeType,
        title: media.title
    };
}
export async function downloadVideo(media, options = {}) {
    const quality = typeof options.quality === "object" ? options.quality?.video : options.quality;
    const stream = selectVideoStream(media, quality);
    if (options.output) {
        const fullPath = path.resolve(options.output);
        const { size } = await downloadStreamUrl(stream.url, options, "downloading_video", fullPath);
        return { output: fullPath, size, mimeType: stream.mimeType, title: media.title };
    }
    const { buffer, size } = await downloadStreamUrl(stream.url, options, "downloading_video");
    return {
        buffer,
        size,
        mimeType: stream.mimeType,
        title: media.title
    };
}
export async function downloadMedia(media, options = {}) {
    const qualityOpt = options.quality;
    const videoQuality = typeof qualityOpt === "object" ? qualityOpt?.video : qualityOpt;
    const audioQuality = typeof qualityOpt === "object" ? qualityOpt?.audio : undefined;
    const vQualityStr = videoQuality ? String(videoQuality).toLowerCase() : undefined;
    const isTargeting360pOrLess = vQualityStr === "360p" ||
        vQualityStr === "240p" ||
        vQualityStr === "144p" ||
        vQualityStr === "lowest" ||
        (vQualityStr && !isNaN(parseInt(vQualityStr, 10)) && parseInt(vQualityStr, 10) <= 360);
    const streams = media.videoStreams || [];
    let videoStream = null;
    const isExplicitHiFiAudio = audioQuality === "hifi" ||
        audioQuality === "ultra" ||
        audioQuality === "high" ||
        audioQuality === "highest";
    if (isTargeting360pOrLess && !isExplicitHiFiAudio) {
        const preMuxed = streams.find((v) => (v.hasAudio ||
            v.audioChannels > 0 ||
            v.itag === 18 ||
            v.itag === 22 ||
            v.mimeType.includes("mp4a")) &&
            (v.height || 0) <= 360);
        if (preMuxed)
            videoStream = preMuxed;
    }
    if (!videoStream) {
        videoStream = selectVideoStream(media, videoQuality);
    }
    const isVideoWithAudio = Boolean(videoStream.hasAudio) ||
        videoStream.mimeType.includes("audio") ||
        videoStream.mimeType.includes("mp4a") ||
        videoStream.audioChannels > 0 ||
        videoStream.itag === 18 ||
        videoStream.itag === 22;
    if (isVideoWithAudio && !isExplicitHiFiAudio) {
        return downloadVideo(media, { ...options, quality: String(videoStream.itag) });
    }
    const audioStream = selectAudioStream(media, audioQuality || "highest");
    const ffmpegCmd = options.ffmpegPath || "ffmpeg";
    const tmpDir = os.tmpdir();
    const idPrefix = `tt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const tmpVideo = path.join(tmpDir, `${idPrefix}_video.mp4`);
    const tmpAudio = path.join(tmpDir, `${idPrefix}_audio.m4a`);
    const finalOutput = options.output
        ? path.resolve(options.output)
        : path.join(tmpDir, `${idPrefix}_muxed.mp4`);
    // Stream both tracks straight to temp files (ffmpeg needs files anyway); never buffer them whole.
    const [videoRes, audioRes] = await Promise.all([
        downloadStreamUrl(videoStream.url, options, "downloading_video", tmpVideo),
        downloadStreamUrl(audioStream.url, options, "downloading_audio", tmpAudio)
    ]);
    if (options.onProgress) {
        options.onProgress({
            downloadedBytes: videoRes.size + audioRes.size,
            totalBytes: videoRes.size + audioRes.size,
            percent: 100,
            speedBps: 0,
            stage: "muxing"
        });
    }
    await new Promise((resolve, reject) => {
        const proc = spawn(ffmpegCmd, [
            "-i",
            tmpVideo,
            "-i",
            tmpAudio,
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-y",
            finalOutput
        ]);
        let errOut = "";
        proc.stderr.on("data", (chunk) => {
            errOut += chunk.toString();
        });
        proc.on("error", (err) => {
            reject(new TypeTubeError(`FFmpeg execution failed (${ffmpegCmd} not found or inaccessible). Install ffmpeg or provide ffmpegPath: ${err.message}`, "FFMPEG_NOT_FOUND", 500, err));
        });
        proc.on("close", (code) => {
            if (code === 0) {
                resolve();
            }
            else {
                reject(new TypeTubeError(`FFmpeg muxing failed with code ${code}: ${errOut}`, "MUX_FAILED", 500, { stderr: errOut }));
            }
        });
    });
    try {
        await fs.promises.unlink(tmpVideo);
        await fs.promises.unlink(tmpAudio);
    }
    catch (_) { }
    // When the caller wants a file, return the path without loading the muxed result into memory.
    if (options.output) {
        const { size } = await fs.promises.stat(finalOutput);
        return {
            output: finalOutput,
            size,
            mimeType: "video/mp4",
            title: media.title
        };
    }
    const muxedBuffer = await fs.promises.readFile(finalOutput);
    try {
        await fs.promises.unlink(finalOutput);
    }
    catch (_) { }
    return {
        buffer: muxedBuffer,
        size: muxedBuffer.length,
        mimeType: "video/mp4",
        title: media.title
    };
}
//# sourceMappingURL=downloader.js.map