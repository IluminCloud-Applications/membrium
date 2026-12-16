import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { CourseCover } from "@/types/course-modification";
import { isVideoUrl, getVideoPosterUrl } from "@/utils/mediaUtils";
import { optimizeMediaVideo, type VideoMediaPreset } from "@/utils/videoMediaOptimizer";
import { toast } from "sonner";

interface CoverTabProps {
    cover: CourseCover;
    category?: string;
    hasPrincipalCover?: boolean;
    onCoverChange: (type: "desktop" | "mobile", file: File | null, posterFile?: File | null) => void;
    onCoverDelete: (type: "desktop" | "mobile") => void;
}

export function CoverTab({
    cover,
    category,
    hasPrincipalCover,
    onCoverChange,
    onCoverDelete,
}: CoverTabProps) {
    const desktopRef = useRef<HTMLInputElement>(null);
    const mobileRef = useRef<HTMLInputElement>(null);

    const showWarning = category !== "principal" && hasPrincipalCover;

    return (
        <div className="space-y-6">
            {/* Info or Warning */}
            {showWarning ? (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                        <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center flex-shrink-0">
                            <i className="ri-alert-line text-amber-600 text-lg" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-400">Banner já configurado</h4>
                            <p className="text-sm text-amber-700/80 dark:text-amber-300/80 mt-0.5">
                                O banner já foi configurado no curso principal. Se você prosseguir, aparecerão 2 covers na área de membros.
                            </p>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="rounded-xl border bg-card p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                        <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                            <i className="ri-information-line text-blue-600 text-lg" />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold">Sobre o Cover</h4>
                            <p className="text-sm text-muted-foreground mt-0.5">
                                O cover é a mídia de apresentação (imagem ou vídeo em loop de até 5s) que aparece acima dos módulos do curso.
                                Você pode definir um cover diferente para desktop e mobile para melhor experiência.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Desktop + Mobile covers — stretch so both cards have the same height */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <CoverUpload
                    label="Cover Desktop"
                    recommendation="Recomendado: 16:9 (1920×1080) ou vídeo 1080p até 5s"
                    icon="ri-computer-line"
                    aspectRatio="16/9"
                    videoPreset="cover-desktop"
                    coverUrl={cover.desktop}
                    inputRef={desktopRef}
                    onFileChange={(file, poster) => onCoverChange("desktop", file, poster)}
                    onDelete={() => onCoverDelete("desktop")}
                />

                <CoverUpload
                    label="Cover Mobile"
                    recommendation="Recomendado: 9:16 (1080×1920) ou vídeo 1080p até 5s"
                    icon="ri-smartphone-line"
                    aspectRatio="9/16"
                    maxWidth="200px"
                    videoPreset="cover-mobile"
                    coverUrl={cover.mobile}
                    inputRef={mobileRef}
                    onFileChange={(file, poster) => onCoverChange("mobile", file, poster)}
                    onDelete={() => onCoverDelete("mobile")}
                />
            </div>
        </div>
    );
}

/* ---- Individual cover upload card ---- */

interface CoverUploadProps {
    label: string;
    recommendation: string;
    icon: string;
    aspectRatio?: string;
    maxWidth?: string;
    videoPreset: VideoMediaPreset;
    coverUrl: string | null;
    inputRef: React.RefObject<HTMLInputElement | null>;
    onFileChange: (file: File | null, posterFile?: File | null) => void;
    onDelete: () => void;
}

function CoverUpload({
    label,
    recommendation,
    icon,
    aspectRatio = "16/9",
    maxWidth,
    videoPreset,
    coverUrl,
    inputRef,
    onFileChange,
    onDelete,
}: CoverUploadProps) {
    const [optimizingProgress, setOptimizingProgress] = useState<number | null>(null);

    async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0] ?? null;
        if (!file) return;

        if (file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
            setOptimizingProgress(0);
            try {
                const optimized = await optimizeMediaVideo(file, videoPreset, (pct) => {
                    setOptimizingProgress(pct);
                });
                if (optimized.wasTrimmed) {
                    toast.info("Vídeo ajustado para loop de 5s.");
                }
                onFileChange(optimized.videoFile, optimized.posterFile);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Erro ao processar vídeo.");
            } finally {
                setOptimizingProgress(null);
                if (inputRef.current) inputRef.current.value = "";
            }
            return;
        }

        onFileChange(file, null);
    }

    const isVideo = isVideoUrl(coverUrl);

    return (
        <div className="rounded-xl border bg-card p-5 shadow-sm flex flex-col h-full">
            <div className="flex items-center gap-2 mb-4">
                <i className={`${icon} text-primary text-lg`} />
                <Label className="text-sm font-semibold">{label}</Label>
            </div>

            {/* Content area grows to fill — centers portrait formats vertically */}
            <div
                className="flex-1 flex items-center justify-center"
            >
                <div style={maxWidth ? { maxWidth, width: "100%" } : { width: "100%" }}>
                {optimizingProgress !== null ? (
                    <div
                        className="w-full border-2 border-dashed border-primary/40 rounded-lg p-4 flex flex-col items-center justify-center gap-2 bg-muted/40"
                        style={{ aspectRatio }}
                    >
                        <i className="ri-loader-4-line animate-spin text-2xl text-primary" />
                        <p className="text-xs font-medium text-primary">Otimizando vídeo... {optimizingProgress}%</p>
                        <div className="h-1.5 w-3/4 rounded-full bg-muted overflow-hidden">
                            <div
                                className="h-full bg-primary transition-all duration-200"
                                style={{ width: `${optimizingProgress}%` }}
                            />
                        </div>
                    </div>
                ) : coverUrl ? (
                    <div className="space-y-3">
                        <div
                            className="rounded-lg overflow-hidden border bg-muted"
                            style={{ aspectRatio }}
                        >
                            {isVideo ? (
                                <video
                                    src={coverUrl}
                                    poster={getVideoPosterUrl(coverUrl)}
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <img
                                    src={coverUrl}
                                    alt={label}
                                    className="w-full h-full object-cover"
                                />
                            )}
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => inputRef.current?.click()}
                                className="flex-1 gap-1.5"
                            >
                                <i className="ri-image-edit-line" />
                                Alterar
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={onDelete}
                                className="gap-1.5 text-destructive hover:text-destructive"
                            >
                                <i className="ri-delete-bin-line" />
                                Remover
                            </Button>
                        </div>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className="w-full border-2 border-dashed border-muted-foreground/25 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-primary/50 hover:bg-primary/2 transition-all cursor-pointer"
                        style={{ aspectRatio }}
                    >
                        <i className="ri-upload-cloud-2-line text-3xl text-muted-foreground" />
                        <p className="text-sm font-medium text-muted-foreground">
                            Clique para enviar
                        </p>
                        <p className="text-xs text-muted-foreground/70">{recommendation}</p>
                    </button>
                )}
                </div>
            </div>

            <input
                ref={inputRef}
                type="file"
                accept="image/*,video/mp4,video/webm,video/quicktime"
                onChange={handleChange}
                className="hidden"
            />
        </div>
    );
}

