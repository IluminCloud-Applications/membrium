const VIDEO_CACHE_NAME = "membrium-video-cache-v1";
const MAX_CACHE_BYTES = 50 * 1024 * 1024; // 50 MB cap for device storage safety

const inflightFetches = new Map<string, Promise<Blob | null>>();

function isCacheApiAvailable(): boolean {
    return typeof window !== "undefined" && "caches" in window;
}

/**
 * Enforces an approximate size cap on the video Cache API store by evicting oldest entries.
 */
async function trimCacheIfNeeded(cache: Cache): Promise<void> {
    try {
        const keys = await cache.keys();
        if (keys.length <= 2) return;

        let totalBytes = 0;
        const entries: { req: Request; size: number }[] = [];

        for (const req of keys) {
            const res = await cache.match(req);
            if (!res) continue;
            const lenHeader = res.headers.get("Content-Length");
            const size = lenHeader ? parseInt(lenHeader, 10) : 1024 * 1024;
            totalBytes += Number.isFinite(size) ? size : 1024 * 1024;
            entries.push({ req, size });
        }

        while (totalBytes > MAX_CACHE_BYTES && entries.length > 1) {
            const oldest = entries.shift();
            if (!oldest) break;
            await cache.delete(oldest.req);
            totalBytes -= oldest.size;
        }
    } catch {
        // Ignore quota/cache errors silently
    }
}

/**
 * Fetches a video from the browser Cache API if available, otherwise downloads it,
 * stores it locally for future visits, and returns a Blob.
 * Returns null if Cache API is unavailable or fetch fails (caller should fall back to direct URL).
 */
export function getCachedVideoBlob(url: string): Promise<Blob | null> {
    if (!isCacheApiAvailable()) {
        return Promise.resolve(null);
    }

    const existing = inflightFetches.get(url);
    if (existing) {
        return existing;
    }

    const promise = (async (): Promise<Blob | null> => {
        try {
            const cache = await caches.open(VIDEO_CACHE_NAME);
            const cached = await cache.match(url);
            if (cached) {
                return await cached.blob();
            }

            const response = await fetch(url, { credentials: "same-origin" });
            if (!response.ok) return null;

            const contentType = response.headers.get("Content-Type") || "";
            if (!contentType.startsWith("video/") && !url.toLowerCase().includes(".mp4") && !url.toLowerCase().includes(".webm")) {
                return null;
            }

            const cloned = response.clone();
            const blob = await response.blob();

            // Store in Cache API in background without blocking playback
            cache.put(url, cloned).then(() => trimCacheIfNeeded(cache)).catch(() => {});

            return blob;
        } catch {
            return null;
        } finally {
            inflightFetches.delete(url);
        }
    })();

    inflightFetches.set(url, promise);
    return promise;
}
