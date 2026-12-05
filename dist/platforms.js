/**
 * Platform resolution.
 *
 * TypeTube exposes platforms under three different vocabularies: human display
 * names ("YouTube Music"), scope slugs ("youtube-music") and the actual RPC
 * method paths the server registers ("youtube/music"). This module collapses
 * all of them into the single canonical RPC base the server understands, so
 * callers can pass whatever feels natural.
 *
 * Unknown values are passed through verbatim (forward-compatible: a platform
 * added to the server later keeps working before this table is updated).
 */
/** Canonical RPC method base for every alias we accept. */
export const PLATFORM_METHODS = Object.freeze({
    // YouTube
    youtube: 'youtube',
    yt: 'youtube',
    // YouTube Music  (server registers this as a nested path, not a flat slug)
    youtubemusic: 'youtube/music',
    ytmusic: 'youtube/music',
    ytm: 'youtube/music',
    // Streaming / music platforms
    spotify: 'spotify',
    applemusic: 'apple-music',
    apple: 'apple-music',
    itunes: 'apple-music',
    deezer: 'deezer',
    soundcloud: 'soundcloud',
    sc: 'soundcloud',
    jiosaavn: 'jiosaavn',
    saavn: 'jiosaavn',
    tidal: 'tidal',
    audiomack: 'audiomack',
    gaana: 'gaana',
    audius: 'audius',
    hearthis: 'hearthis',
    mixcloud: 'mixcloud',
    // Media platforms
    x: 'x',
    twitter: 'x',
    pinterest: 'pinterest',
    pin: 'pinterest',
    mxplayer: 'mxplayer',
    primevideo: 'primevideo',
});
/** Normalize any alias to a lookup key: lowercase, strip non-alphanumerics. */
export function platformKey(platform) {
    return String(platform).toLowerCase().replace(/[^a-z0-9]/g, '');
}
/**
 * Resolve a user-supplied platform into its canonical RPC base.
 *
 * Returns `undefined` for "auto"/"universal"/empty (meaning: use the universal
 * route). Known aliases map to their registered path; unknown values pass
 * through unchanged.
 */
export function canonicalPlatform(platform) {
    if (platform === undefined || platform === null)
        return undefined;
    const key = platformKey(platform);
    if (key === '' || key === 'auto' || key === 'universal')
        return undefined;
    return PLATFORM_METHODS[key] ?? String(platform);
}
//# sourceMappingURL=platforms.js.map