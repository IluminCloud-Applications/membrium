import { useState, useRef, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { QuillEditor } from "@/components/shared/QuillEditor";
import { Textarea } from "@/components/ui/textarea";
import type { LessonFormData, VideoPlatform } from "@/types/course-modification";
import { integrationsService } from "@/services/integrations";
import { youtubeUploadService } from "@/services/youtubeUpload";
import { VTurbPicker } from "./VTurbPicker";
import { useFileDrop } from "@/hooks/useFileDrop";

interface LessonFormLeftProps {
    form: LessonFormData;
    onChange: (field: keyof LessonFormData, value: unknown) => void;
}

export function LessonFormLeft({ form, onChange }: LessonFormLeftProps) {
    const [youtubeConnected, setYoutubeConnected] = useState(false);
    const [vturbEnabled, setVturbEnabled] = useState(false);
    const [cloudflareEnabled, setCloudflareEnabled] = useState(false);
    const [uploadingVideo, setUploadingVideo] = useState(false);
    const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        async function checkStatus() {
            try {
                const [ytStatus, integrations] = await Promise.all([
                    integrationsService.getYouTubeStatus(),
                    integrationsService.getAll(),
                ]);
                setYoutubeConnected(ytStatus.connected);
                setVturbEnabled(integrations.vturb?.enabled ?? false);
                setCloudflareEnabled(integrations.cloudflare_r2?.enabled ?? false);
            } catch { /* ignore */ }
        }
        checkStatus();
    }, []);

    async function uploadYouTubeFile(file: File) {
        const title = form.title.trim() || file.name.replace(/\.[^/.]+$/, "");
        setUploadingVideo(true);
        setUploadFeedback(null);

        try {
            const res = await youtubeUploadService.uploadSingle(file, title);
            if (res.success && res.video_url) {
                onChange("videoUrl", res.video_url);
                onChange("videoPlatform", "youtube");
                setUploadFeedback("✓ Vídeo enviado para o YouTube!");
            } else {
                setUploadFeedback(`✗ ${res.message}`);
            }
        } catch {
            setUploadFeedback("✗ Erro ao enviar vídeo.");
        } finally {
            setUploadingVideo(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
            setTimeout(() => setUploadFeedback(null), 5000);
        }
    }

    async function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        await uploadYouTubeFile(file);
    }

    // If a lesson was saved as cloudflare (e.g. external CDN URL) while R2 integration is disabled,
    // display it under the direct "url" option so the Select stays valid and editable.
    const effectivePlatform: VideoPlatform =
        form.videoPlatform === "cloudflare" && !cloudflareEnabled ? "url" : form.videoPlatform;

    return (
        <div className="space-y-5">
            {/* Section header */}
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <i className="ri-information-line text-primary" />
                Informações da Aula
            </h4>

            {/* Title */}
            <div className="space-y-2">
                <Label htmlFor="lesson-title">
                    Título <span className="text-destructive">*</span>
                </Label>
                <Input
                    id="lesson-title"
                    placeholder="Ex: Aula 1 - Bem-vindo"
                    value={form.title}
                    onChange={(e) => onChange("title", e.target.value)}
                    required
                />
            </div>

            {/* Description with Quill */}
            <div className="space-y-2">
                <Label>Descrição</Label>
                <QuillEditor
                    defaultValue={form.description}
                    onChange={(html) => onChange("description", html)}
                    placeholder="Descreva o conteúdo da aula..."
                />
            </div>

            {/* Video platform */}
            <div className="space-y-2">
                <Label>Plataforma de Vídeo</Label>
                <Select
                    value={effectivePlatform}
                    onValueChange={(val: VideoPlatform) => onChange("videoPlatform", val)}
                >
                    <SelectTrigger>
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="none">
                            <span className="flex items-center gap-2">
                                <i className="ri-file-pdf-2-line text-rose-500" />
                                Sem Vídeo (apenas PDF/Material)
                            </span>
                        </SelectItem>
                        <SelectItem value="youtube">
                            <span className="flex items-center gap-2">
                                <i className="ri-youtube-line text-red-500" />
                                YouTube (recomendado)
                            </span>
                        </SelectItem>
                        {vturbEnabled && (
                            <SelectItem value="vturb">
                                <span className="flex items-center gap-2">
                                    <i className="ri-play-circle-line text-orange-500" />
                                    VTurb
                                </span>
                            </SelectItem>
                        )}
                        {cloudflareEnabled && (
                            <SelectItem value="cloudflare">
                                <span className="flex items-center gap-2">
                                    <i className="ri-cloud-line text-orange-600" />
                                    Cloudflare R2
                                </span>
                            </SelectItem>
                        )}
                        <SelectItem value="url">
                            <span className="flex items-center gap-2">
                                <i className="ri-link text-emerald-500" />
                                URL do Vídeo (CDN / MP4)
                            </span>
                        </SelectItem>
                        <SelectItem value="custom">
                            <span className="flex items-center gap-2">
                                <i className="ri-code-s-slash-line text-blue-500" />
                                Custom Embed
                            </span>
                        </SelectItem>
                    </SelectContent>
                </Select>
                {effectivePlatform === "none" && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <i className="ri-information-line" />
                        O PDF/material anexado será exibido diretamente na página da aula.
                    </p>
                )}
            </div>

            {/* Video URL / VTurb picker / Custom code */}
            {effectivePlatform === "youtube" && (
                <YouTubePlatformFields
                    form={form}
                    onChange={onChange}
                    youtubeConnected={youtubeConnected}
                    uploadingVideo={uploadingVideo}
                    uploadFeedback={uploadFeedback}
                    fileInputRef={fileInputRef}
                    onUpload={handleVideoUpload}
                    onDropVideo={uploadYouTubeFile}
                />
            )}

            {effectivePlatform === "vturb" && (
                <VTurbPicker
                    vturbVideoId={form.vturbVideoId}
                    onChange={(id) => onChange("vturbVideoId", id)}
                />
            )}

            {effectivePlatform === "cloudflare" && (
                <CloudflarePlatformFields form={form} onChange={onChange} />
            )}

            {effectivePlatform === "url" && (
                <DirectUrlPlatformFields form={form} onChange={onChange} />
            )}

            {effectivePlatform === "custom" && (
                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="lesson-custom-code">Código Embed</Label>
                        <Textarea
                            id="lesson-custom-code"
                            placeholder="..."
                            value={form.customVideoCode}
                            onChange={(e) => onChange("customVideoCode", e.target.value)}
                            rows={4}
                            className="font-mono text-xs resize-none"
                        />
                        <p className="text-xs text-muted-foreground">
                            Cole o código HTML do seu vídeo embed.
                        </p>
                    </div>
                </div>
            )}
        </div>
    );
}

/* ---- Cloudflare platform fields ---- */

interface CloudflarePlatformFieldsProps {
    form: LessonFormData;
    onChange: (field: keyof LessonFormData, value: unknown) => void;
}

function CloudflarePlatformFields({ form, onChange }: CloudflarePlatformFieldsProps) {
    const fileRef = useRef<HTMLInputElement>(null);
    const file = form.cloudflareFile;
    const existingUrl = form.cloudflareUrl;

    function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
        const f = e.target.files?.[0];
        if (!f) return;
        onChange("cloudflareFile", f);
    }

    function handleClear() {
        onChange("cloudflareFile", null);
        if (fileRef.current) fileRef.current.value = "";
    }

    const { isDragging, dropProps } = useFileDrop({
        onDropFiles: (files) => {
            const video = files.find((f) => f.type.startsWith("video/")) ?? files[0];
            if (video) onChange("cloudflareFile", video);
        },
    });

    // If a lesson was saved as cloudflare (e.g. external CDN URL) while R2 integration is disabled,
    // display it under the direct "url" option so the Select stays valid and editable.
    const effectivePlatform: VideoPlatform =
        form.videoPlatform === "cloudflare" && !cloudflareEnabled ? "url" : form.videoPlatform;

    return (
        <div className="space-y-3" {...dropProps}>
            <Label>Vídeo</Label>
            <input
                ref={fileRef}
                type="file"
                accept="video/*"
                onChange={handlePick}
                className="hidden"
            />

            {file ? (
                <div
                    className={`flex items-center gap-3 rounded-lg border p-3 transition-all ${
                        isDragging
                            ? "border-primary border-dashed bg-primary/10 ring-2 ring-primary/20"
                            : "bg-muted/30"
                    }`}
                >
                    <i className={`${isDragging ? "ri-download-2-line text-primary" : "ri-film-line text-orange-600"} text-xl flex-shrink-0`} />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                            {isDragging ? "Solte o vídeo para substituir" : file.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {(file.size / (1024 * 1024)).toFixed(1)} MB · será enviado ao R2 ao criar a aula
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleClear}
                        className="text-muted-foreground hover:text-destructive transition-colors"
                    >
                        <i className="ri-close-line text-lg" />
                    </button>
                </div>
            ) : (
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileRef.current?.click()}
                    className={`w-full gap-2 border-dashed transition-all ${
                        isDragging
                            ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/20"
                            : ""
                    }`}
                >
                    <i className={isDragging ? "ri-download-2-line text-primary" : "ri-upload-cloud-2-line text-orange-600"} />
                    {isDragging
                        ? "Solte o vídeo aqui"
                        : existingUrl
                          ? "Trocar vídeo (clique ou arraste)"
                          : "Selecionar ou arrastar vídeo"}
                </Button>
            )}

            {!file && (
                <div className="space-y-1.5">
                    <Label htmlFor="lesson-cloudflare-url" className="text-xs text-muted-foreground">
                        ou cole a URL do vídeo (R2 / CDN)
                    </Label>
                    <div className="relative">
                        <i className="ri-link absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm" />
                        <Input
                            id="lesson-cloudflare-url"
                            type="url"
                            placeholder="https://pub-xxx.r2.dev/video.mp4"
                            value={existingUrl}
                            onChange={(e) => onChange("cloudflareUrl", e.target.value)}
                            className="pl-9"
                        />
                    </div>
                </div>
            )}

            <p className="text-[11px] text-muted-foreground">
                O vídeo é enviado diretamente para o seu bucket R2 em segundo plano, permitindo continuar criando outras aulas.
            </p>
        </div>
    );
}

/* ---- Direct CDN / MP4 URL platform fields ---- */

interface DirectUrlPlatformFieldsProps {
    form: LessonFormData;
    onChange: (field: keyof LessonFormData, value: unknown) => void;
}

function DirectUrlPlatformFields({ form, onChange }: DirectUrlPlatformFieldsProps) {
    const value = form.videoUrl || form.cloudflareUrl;

    function handleUrlChange(val: string) {
        onChange("videoUrl", val);
        if (form.videoPlatform === "cloudflare") {
            onChange("cloudflareUrl", val);
        }
    }

    return (
        <div className="space-y-3">
            <div className="space-y-2">
                <Label htmlFor="lesson-direct-video-url">URL do Vídeo</Label>
                <div className="relative">
                    <i className="ri-link absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm" />
                    <Input
                        id="lesson-direct-video-url"
                        type="url"
                        placeholder="https://cdn.exemplo.com/aula.mp4"
                        value={value}
                        onChange={(e) => handleUrlChange(e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
                Cole a URL direta do vídeo hospedado em uma CDN externa (Cloudflare R2, Bunny, S3, etc.). Suporta MP4, HLS (.m3u8) e WebM.
            </p>
        </div>
    );
}

/* ---- YouTube platform fields ---- */

interface YouTubePlatformFieldsProps {
    form: LessonFormData;
    onChange: (field: keyof LessonFormData, value: unknown) => void;
    youtubeConnected: boolean;
    uploadingVideo: boolean;
    uploadFeedback: string | null;
    fileInputRef: React.RefObject<HTMLInputElement | null>;
    onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onDropVideo: (file: File) => void;
}

function YouTubePlatformFields({
    form, onChange, youtubeConnected, uploadingVideo, uploadFeedback, fileInputRef, onUpload, onDropVideo,
}: YouTubePlatformFieldsProps) {
    const { isDragging, dropProps } = useFileDrop({
        disabled: uploadingVideo,
        onDropFiles: (files) => {
            const video = files.find((f) => f.type.startsWith("video/")) ?? files[0];
            if (video) onDropVideo(video);
        },
    });

    // If a lesson was saved as cloudflare (e.g. external CDN URL) while R2 integration is disabled,
    // display it under the direct "url" option so the Select stays valid and editable.
    const effectivePlatform: VideoPlatform =
        form.videoPlatform === "cloudflare" && !cloudflareEnabled ? "url" : form.videoPlatform;

    return (
        <div className="space-y-3">
            <div className="space-y-2">
                <Label htmlFor="lesson-video-url">URL do Vídeo</Label>
                <div className="relative">
                    <i className="ri-youtube-line absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm" />
                    <Input
                        id="lesson-video-url"
                        type="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={form.videoUrl}
                        onChange={(e) => onChange("videoUrl", e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>

            {youtubeConnected && (
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                            ou envie direto para o YouTube:
                        </span>
                    </div>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/*"
                        onChange={onUpload}
                        className="hidden"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingVideo}
                        {...dropProps}
                        className={`w-full gap-2 border-dashed text-xs transition-all ${
                            isDragging
                                ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/20"
                                : ""
                        }`}
                    >
                        {uploadingVideo ? (
                            <>
                                <i className="ri-loader-4-line animate-spin" />
                                Enviando para YouTube...
                            </>
                        ) : isDragging ? (
                            <>
                                <i className="ri-download-2-line" />
                                Solte o vídeo aqui
                            </>
                        ) : (
                            <>
                                <i className="ri-upload-cloud-2-line" />
                                Upload para YouTube (clique ou arraste)
                            </>
                        )}
                    </Button>
                    {uploadFeedback && (
                        <p className={`text-xs animate-fade-in ${uploadFeedback.startsWith("✓")
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-500"
                            }`}>
                            {uploadFeedback}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
