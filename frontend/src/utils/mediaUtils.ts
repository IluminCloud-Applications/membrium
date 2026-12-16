const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov", ".m4v"];

/**
 * Checks if a URL or filename points to a video asset.
 * Strips query string / hash before checking the extension.
 */
export function isVideoUrl(urlOrFilename: string | null | undefined): boolean {
    if (!urlOrFilename) return false;
    const clean = urlOrFilename.split("?")[0].split("#")[0].toLowerCase();
    return VIDEO_EXTENSIONS.some((ext) => clean.endsWith(ext));
}

/**
 * Derives the deterministic paired WebP poster URL/filename for a video.
 * Example: `/static/uploads/module_123.mp4` -> `/static/uploads/module_123_poster.webp`
 */
export function getVideoPosterUrl(videoUrl: string | null | undefined): string | undefined {
    if (!videoUrl || !isVideoUrl(videoUrl)) return undefined;
    const [pathPart, queryPart] = videoUrl.split("?");
    const lastDot = pathPart.lastIndexOf(".");
    if (lastDot === -1) return undefined;
    const posterPath = `${pathPart.slice(0, lastDot)}_poster.webp`;
    return queryPart ? `${posterPath}?${queryPart}` : posterPath;
}
