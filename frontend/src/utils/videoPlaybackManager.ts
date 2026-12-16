/**
 * Coordinates simultaneous looping video playback across the member area.
 *
 * Keeps at most MAX_ACTIVE_DESKTOP (5) videos playing on desktop or MAX_ACTIVE_MOBILE (2)
 * on mobile, prioritizing the visible videos closest to the center of the viewport.
 * All other off-screen or lower-priority videos stay paused on their WebP poster.
 */

const MAX_ACTIVE_DESKTOP = 5;
const MAX_ACTIVE_MOBILE = 2;
const DESKTOP_BREAKPOINT_PX = 640;
const RECALC_THROTTLE_MS = 80;

interface RegisteredVideo {
    id: symbol;
    element: HTMLElement;
    isVisible: boolean;
    onPlay: () => void;
    onPause: () => void;
}

const registry = new Map<symbol, RegisteredVideo>();
let listenersAttached = false;
let throttleTimer: number | null = null;
let rafId: number | null = null;

function getMaxActive(): number {
    if (typeof window === "undefined") return MAX_ACTIVE_DESKTOP;
    return window.innerWidth >= DESKTOP_BREAKPOINT_PX ? MAX_ACTIVE_DESKTOP : MAX_ACTIVE_MOBILE;
}

function isActuallyInViewport(el: HTMLElement): boolean {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return (
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth
    );
}

function distanceScoreToViewportCenter(el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const vx = window.innerWidth / 2;
    const vy = window.innerHeight / 2;
    const dx = cx - vx;
    // Weight vertical distance slightly higher so the course row in focus wins its slots
    const dy = (cy - vy) * 1.35;
    return dx * dx + dy * dy;
}

function evaluatePlayback(): void {
    const maxActive = getMaxActive();

    const visibleCandidates: { entry: RegisteredVideo; score: number }[] = [];
    for (const entry of registry.values()) {
        if (!entry.isVisible || !isActuallyInViewport(entry.element)) {
            entry.onPause();
            continue;
        }
        visibleCandidates.push({
            entry,
            score: distanceScoreToViewportCenter(entry.element),
        });
    }

    visibleCandidates.sort((a, b) => a.score - b.score);

    visibleCandidates.forEach(({ entry }, idx) => {
        if (idx < maxActive) {
            entry.onPlay();
        } else {
            entry.onPause();
        }
    });
}

function scheduleEvaluation(): void {
    if (throttleTimer !== null) return;
    throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
            rafId = null;
            evaluatePlayback();
        });
    }, RECALC_THROTTLE_MS);
}

function ensureGlobalListeners(): void {
    if (listenersAttached || typeof window === "undefined") return;
    listenersAttached = true;
    // capture: true catches both window vertical scroll and horizontal carousel scrolls
    window.addEventListener("scroll", scheduleEvaluation, { capture: true, passive: true });
    window.addEventListener("resize", scheduleEvaluation, { passive: true });
}

function maybeCleanupGlobalListeners(): void {
    if (!listenersAttached || registry.size > 0 || typeof window === "undefined") return;
    listenersAttached = false;
    window.removeEventListener("scroll", scheduleEvaluation, { capture: true });
    window.removeEventListener("resize", scheduleEvaluation);
    if (throttleTimer !== null) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
    }
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
}

export function registerManagedVideo(
    element: HTMLElement,
    onPlay: () => void,
    onPause: () => void,
): {
    setVisible: (visible: boolean) => void;
    unregister: () => void;
} {
    const id = Symbol("lazy-video");
    const entry: RegisteredVideo = {
        id,
        element,
        isVisible: false,
        onPlay,
        onPause,
    };

    registry.set(id, entry);
    ensureGlobalListeners();

    return {
        setVisible(visible: boolean) {
            if (entry.isVisible === visible) return;
            entry.isVisible = visible;
            scheduleEvaluation();
        },
        unregister() {
            registry.delete(id);
            maybeCleanupGlobalListeners();
            scheduleEvaluation();
        },
    };
}
