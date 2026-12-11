export const PLATFORM_METHODS = Object.freeze({
    youtube: 'youtube',
    yt: 'youtube',
    youtubemusic: 'youtube/music',
    ytmusic: 'youtube/music',
    ytm: 'youtube/music',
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
    x: 'x',
    twitter: 'x',
    pinterest: 'pinterest',
    pin: 'pinterest',
    mxplayer: 'mxplayer',
    primevideo: 'primevideo',
});
export function platformKey(platform) {
    return String(platform).toLowerCase().replace(/[^a-z0-9]/g, '');
}
export function canonicalPlatform(platform) {
    if (platform === undefined || platform === null)
        return undefined;
    const key = platformKey(platform);
    if (key === '' || key === 'auto' || key === 'universal')
        return undefined;
    return PLATFORM_METHODS[key] ?? String(platform);
}
//# sourceMappingURL=platforms.js.map