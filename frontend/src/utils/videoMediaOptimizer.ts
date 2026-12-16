import { fetchFile } from "@ffmpeg/util";
import { getFFmpeg } from "./videoFaststart";

export type VideoMediaPreset = "module" | "cover-desktop" | "cover-mobile";

export interface OptimizedVideoResult {
    videoFile: File;
    posterFile: File | null;
    durationSeconds: number;
    wasTrimmed: boolean;
}

const MAX_RAW_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const MAX_ACCEPTED_DURATION_SECONDS = 15;
const TARGET_LOOP_DURATION_SECONDS = 5;
const FALLBACK_PASSTHROUGH_BYTES = 3 * 1024 * 1024; // 3 MB

const PRESET_CONFIG: Record<VideoMediaPreset, { maxWidth: number; crf: string }> = {
    module: { maxWidth: 480, crf: "28" },
    "cover-mobile": { maxWidth: 1080, crf: "26" },
    "cover-desktop": { maxWidth: 1920, crf: "26" },
};

interface VideoProbeResult {
    duration: number;
    width: number;
    height: number;
    posterFile: File | null;
}

/**
 * Probes local video metadata and extracts a WebP poster from the opening frame.
 */
function probeVideoAndExtractPoster(file: File, maxPosterWidth: number): Promise<VideoProbeResult> {
    return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const video = document.createElement("video");
        video.preload = "auto";
        video.muted = true;
        video.playsInline = true;

        let settled = false;
        const cleanup = () => {
            clearTimeout(timer);
            video.removeAttribute("src");
            video.load();
            URL.revokeObjectURL(objectUrl);
        };

        const finish = (result: VideoProbeResult) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(result);
        };

        const fail = (err: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
        };

        const timer = window.setTimeout(
            () => fail(new Error("Tempo esgotado ao ler o vídeo selecionado.")),
            10000,
        );

        video.onerror = () => fail(new Error("Não foi possível decodificar este arquivo de vídeo."));

        video.onloadedmetadata = () => {
            const duration = Number.isFinite(video.duration) ? video.duration : 0;
            if (duration <= 0) {
                fail(new Error("Vídeo inválido ou sem duração detectável."));
                return;
            }
            if (duration > MAX_ACCEPTED_DURATION_SECONDS) {
                fail(
                    new Error(
                        `O vídeo tem ${Math.round(duration)}s. Use um loop curto de até ${TARGET_LOOP_DURATION_SECONDS}s (máx. ${MAX_ACCEPTED_DURATION_SECONDS}s).`,
                    ),
                );
                return;
            }
            try {
                video.currentTime = Math.min(0.1, duration * 0.1);
            } catch {
                finish({
                    duration,
                    width: video.videoWidth || 0,
                    height: video.videoHeight || 0,
                    posterFile: null,
                });
            }
        };

        video.onseeked = () => {
            const duration = Number.isFinite(video.duration) ? video.duration : 0;
            const vw = video.videoWidth;
            const vh = video.videoHeight;

            if (!vw || !vh) {
                finish({ duration, width: 0, height: 0, posterFile: null });
                return;
            }

            try {
                const scale = vw > maxPosterWidth ? maxPosterWidth / vw : 1;
                const width = Math.max(2, Math.round((vw * scale) / 2) * 2);
                const height = Math.max(2, Math.round((vh * scale) / 2) * 2);

                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    finish({ duration, width: vw, height: vh, posterFile: null });
                    return;
                }

                ctx.drawImage(video, 0, 0, width, height);
                canvas.toBlob(
                    (webpBlob) => {
                        if (webpBlob) {
                            finish({
                                duration,
                                width: vw,
                                height: vh,
                                posterFile: new File([webpBlob], "poster.webp", { type: "image/webp" }),
                            });
                            return;
                        }
                        finish({ duration, width: vw, height: vh, posterFile: null });
                    },
                    "image/webp",
                    0.78,
                );
            } catch {
                finish({ duration, width: vw, height: vh, posterFile: null });
            }
        };

        video.src = objectUrl;
    });
}

/**
 * Validates, extracts a WebP poster, and compresses a short looping video in the browser
 * (480p for module cards, 720p/1280p for covers, muted, 24fps, H.264 +faststart).
 */
export async function optimizeMediaVideo(
    file: File,
    preset: VideoMediaPreset,
    onProgress?: (percent: number) => void,
): Promise<OptimizedVideoResult> {
    if (file.size > MAX_RAW_VIDEO_BYTES) {
        throw new Error("O vídeo bruto deve ter no máximo 50 MB.");
    }

    const { maxWidth, crf } = PRESET_CONFIG[preset];
    onProgress?.(5);

    const probe = await probeVideoAndExtractPoster(file, maxWidth);
    const wasTrimmed = probe.duration > TARGET_LOOP_DURATION_SECONDS;
    onProgress?.(15);

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
    const inputName = `media_in_${id}.${ext}`;
    const outputName = `media_out_${id}.mp4`;

    let ffmpeg: Awaited<ReturnType<typeof getFFmpeg>> | null = null;
    const progressHandler = ({ progress }: { progress: number }) => {
        const clamped = Math.min(0.99, Math.max(0, progress));
        onProgress?.(Math.round(15 + clamped * 80));
    };

    try {
        ffmpeg = await getFFmpeg();
        ffmpeg.on("progress", progressHandler);

        await ffmpeg.writeFile(inputName, await fetchFile(file));

        const args = [
            "-i",
            inputName,
            ...(wasTrimmed ? ["-t", String(TARGET_LOOP_DURATION_SECONDS)] : []),
            "-an",
            "-vf",
            `scale='min(${maxWidth},iw)':-2,fps=24`,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            crf,
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-y",
            outputName,
        ];

        const exitCode = await ffmpeg.exec(args);
        if (exitCode !== 0) {
            throw new Error(`Falha na compressão (código ${exitCode}).`);
        }

        const outData = await ffmpeg.readFile(outputName);
        const rawBytes = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
        const copy = new Uint8Array(rawBytes.byteLength);
        copy.set(rawBytes);

        const baseName = file.name.replace(/\.[^.]+$/, "");
        const videoFile = new File([copy.buffer], `${baseName}.mp4`, {
            type: "video/mp4",
            lastModified: Date.now(),
        });

        onProgress?.(100);
        return {
            videoFile,
            posterFile: probe.posterFile,
            durationSeconds: Math.min(probe.duration, TARGET_LOOP_DURATION_SECONDS),
            wasTrimmed,
        };
    } catch (err) {
        // Graceful fallback if the original MP4 is already small enough
        const isMp4 = file.type === "video/mp4" || file.name.toLowerCase().endsWith(".mp4");
        if (isMp4 && file.size <= FALLBACK_PASSTHROUGH_BYTES && !wasTrimmed) {
            onProgress?.(100);
            return {
                videoFile: file,
                posterFile: probe.posterFile,
                durationSeconds: probe.duration,
                wasTrimmed: false,
            };
        }
        throw err instanceof Error ? err : new Error("Erro ao otimizar o vídeo no navegador.");
    } finally {
        if (ffmpeg) {
            ffmpeg.off("progress", progressHandler);
            await ffmpeg.deleteFile(inputName).catch(() => {});
            await ffmpeg.deleteFile(outputName).catch(() => {});
        }
    }
}
