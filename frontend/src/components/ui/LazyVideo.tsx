import { useState, useRef, useEffect, useCallback } from "react";
import { useLazySection } from "./LazySectionContext";
import { getCachedVideoBlob } from "@/utils/videoCache";
import { registerManagedVideo } from "@/utils/videoPlaybackManager";

interface LazyVideoProps {
    src: string;
    poster?: string;
    alt: string;
    className?: string;
    /** Distance in pixels before the viewport to start loading (default: 200px). */
    rootMargin?: string;
    /** Fallback icon class (remix icon) for when both poster and video fail */
    fallbackIcon?: string;
    /** Optional click handler */
    onClick?: () => void;
}

/**
 * Smart lazy-loading looping video component for member cards and banners.
 *
 * Features:
 * - Instant WebP poster base layer (defines natural aspect height, zero CLS, Low-Power-Mode safe)
 * - Caches video bytes in browser Cache API so repeat visits load instantly
 * - Auto-pauses when scrolled out of viewport to save mobile CPU/battery
 * - Respects `prefers-reduced-motion: reduce` (shows static poster only)
 */
export function LazyVideo({
    src,
    poster,
    alt,
    className = "",
    rootMargin = "200px",
    fallbackIcon,
    onClick,
}: LazyVideoProps) {
    const sectionVisible = useLazySection();
    const [selfInView, setSelfInView] = useState(false);
    const [shouldPlay, setShouldPlay] = useState(false);
    const [hasRequestedVideo, setHasRequestedVideo] = useState(false);
    const [posterLoaded, setPosterLoaded] = useState(false);
    const [posterError, setPosterError] = useState(false);
    const [videoReady, setVideoReady] = useState(false);
    const [videoError, setVideoError] = useState(false);
    const [resolvedVideoSrc, setResolvedVideoSrc] = useState<string | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);

    const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const shouldLoad = sectionVisible || selfInView;

    // 1. Trigger initial load (mirrors LazyImage)
    useEffect(() => {
        if (sectionVisible) return;
        const el = containerRef.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setSelfInView(true);
                    observer.disconnect();
                }
            },
            { rootMargin, threshold: 0 },
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [rootMargin, sectionVisible]);

    // 2. Register with global playback manager (caps simultaneous videos to 5 desktop / 3 mobile closest to center)
    useEffect(() => {
        const el = containerRef.current;
        if (!el || prefersReducedMotion) return;

        const handle = registerManagedVideo(
            el,
            () => setShouldPlay(true),
            () => setShouldPlay(false),
        );

        const observer = new IntersectionObserver(
            ([entry]) => {
                handle.setVisible(entry.isIntersecting);
            },
            { threshold: 0.05 },
        );

        observer.observe(el);
        return () => {
            observer.disconnect();
            handle.unregister();
        };
    }, [prefersReducedMotion]);

    // Latch video download only when this card becomes an active playback candidate
    useEffect(() => {
        if (shouldPlay && shouldLoad && !prefersReducedMotion) {
            setHasRequestedVideo(true);
        }
    }, [shouldPlay, shouldLoad, prefersReducedMotion]);

    // 3. Resolve cached video Blob URL only after this card is actually needed for playback
    useEffect(() => {
        if (!hasRequestedVideo || prefersReducedMotion) return;

        let cancelled = false;
        let createdObjectUrl: string | null = null;

        setVideoReady(false);
        setVideoError(false);

        getCachedVideoBlob(src).then((blob) => {
            if (cancelled) return;
            if (blob) {
                createdObjectUrl = URL.createObjectURL(blob);
                setResolvedVideoSrc(createdObjectUrl);
            } else {
                setResolvedVideoSrc(src);
            }
        });

        return () => {
            cancelled = true;
            if (createdObjectUrl) {
                URL.revokeObjectURL(createdObjectUrl);
            }
        };
    }, [src, hasRequestedVideo, prefersReducedMotion]);

    // 4. Play/pause based on playback manager decision
    useEffect(() => {
        const video = videoRef.current;
        if (!video || !resolvedVideoSrc || prefersReducedMotion) return;

        if (shouldPlay) {
            video.play().catch(() => {
                // Autoplay blocked (e.g. iOS Low Power Mode): keep poster visible cleanly
            });
        } else {
            video.pause();
        }
    }, [shouldPlay, resolvedVideoSrc, prefersReducedMotion]);

    const handlePosterLoad = useCallback(() => {
        setPosterLoaded(true);
    }, []);

    const handlePosterError = useCallback(() => {
        setPosterError(true);
    }, []);

    const handleVideoCanPlay = useCallback(() => {
        setVideoReady(true);
        if (shouldPlay && videoRef.current) {
            videoRef.current.play().catch(() => {});
        }
    }, [shouldPlay]);

    const handleVideoError = useCallback(() => {
        setVideoError(true);
    }, []);

    const showSkeleton = !posterLoaded && !videoReady && !(posterError && videoError);

    return (
        <div
            ref={containerRef}
            className={`lazy-image-container ${className}`}
            onClick={onClick}
        >
            {showSkeleton && <div className="lazy-image-skeleton" />}

            {/* Instant WebP poster base layer (defines natural aspect height) */}
            {shouldLoad && poster && !posterError && (
                <img
                    src={poster}
                    alt={alt}
                    className={`lazy-image ${posterLoaded ? "lazy-image-loaded" : ""}`}
                    draggable={false}
                    onLoad={handlePosterLoad}
                    onError={handlePosterError}
                />
            )}

            {/* Looping muted video layer */}
            {shouldLoad && !prefersReducedMotion && resolvedVideoSrc && !videoError && (
                <video
                    ref={videoRef}
                    src={resolvedVideoSrc}
                    poster={poster}
                    autoPlay
                    loop
                    muted
                    playsInline
                    disablePictureInPicture
                    preload="auto"
                    onCanPlay={handleVideoCanPlay}
                    onError={handleVideoError}
                    className={`lazy-image ${poster && !posterError ? "absolute inset-0" : ""} ${
                        videoReady ? "lazy-image-loaded" : ""
                    }`}
                    style={{ pointerEvents: "none" }}
                />
            )}

            {/* Fallback icon if both poster and video fail */}
            {posterError && videoError && fallbackIcon && (
                <div className="lazy-image-fallback">
                    <i className={fallbackIcon} />
                </div>
            )}
        </div>
    );
}
