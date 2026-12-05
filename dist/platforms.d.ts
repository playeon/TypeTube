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
export declare const PLATFORM_METHODS: Readonly<Record<string, string>>;
/** Normalize any alias to a lookup key: lowercase, strip non-alphanumerics. */
export declare function platformKey(platform: string): string;
/**
 * Resolve a user-supplied platform into its canonical RPC base.
 *
 * Returns `undefined` for "auto"/"universal"/empty (meaning: use the universal
 * route). Known aliases map to their registered path; unknown values pass
 * through unchanged.
 */
export declare function canonicalPlatform(platform?: string | null): string | undefined;
//# sourceMappingURL=platforms.d.ts.map