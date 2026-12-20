import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { migrateService, type MigrateVideoItem, type MigrateSummary } from "@/services/migrate";
import { toast } from "sonner";

type RowStatus = "idle" | "migrating" | "done" | "error";

interface RowState {
    status: RowStatus;
    error?: string;
}

const PLATFORM_LABELS: Record<string, { label: string; badgeClass: string; icon: string }> = {
    cloudflare: {
        label: "Cloudflare R2",
        badgeClass: "bg-orange-500/15 text-orange-500 border-orange-500/30",
        icon: "ri-cloud-line",
    },
    youtube: {
        label: "YouTube",
        badgeClass: "bg-red-500/15 text-red-500 border-red-500/30",
        icon: "ri-youtube-fill",
    },
    vturb: {
        label: "VTurb",
        badgeClass: "bg-purple-500/15 text-purple-500 border-purple-500/30",
        icon: "ri-play-circle-line",
    },
    custom: {
        label: "Custom Embed",
        badgeClass: "bg-blue-500/15 text-blue-500 border-blue-500/30",
        icon: "ri-code-s-slash-line",
    },
};

function isEligibleForYoutubeMigration(v: MigrateVideoItem): boolean {
    if (v.videoType === "youtube" || v.videoType === "vturb" || v.videoType === "custom") {
        return false;
    }
    return /^https?:\/\//i.test(v.videoUrl);
}

export function MigratePage() {
    const [loading, setLoading] = useState(true);
    const [youtubeConnected, setYoutubeConnected] = useState(false);
    const [youtubeChannel, setYoutubeChannel] = useState<string | null>(null);
    const [videos, setVideos] = useState<MigrateVideoItem[]>([]);
    const [summary, setSummary] = useState<MigrateSummary>({
        total: 0,
        cloudflare: 0,
        youtube: 0,
        vturb: 0,
        custom: 0,
        other: 0,
    });
    const [platformFilter, setPlatformFilter] = useState<string>("all");
    const [courseFilter, setCourseFilter] = useState<string>("all");
    const [rowStates, setRowStates] = useState<Record<number, RowState>>({});
    const [bulkRunning, setBulkRunning] = useState(false);
    const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number; title: string } | null>(null);
    const stopRequestedRef = useRef(false);

    useEffect(() => {
        loadVideos();
    }, []);

    async function loadVideos() {
        setLoading(true);
        try {
            const res = await migrateService.listVideos();
            setYoutubeConnected(res.youtubeConnected);
            setYoutubeChannel(res.youtubeChannel);
            setVideos(res.videos);
            setSummary(res.summary);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Erro ao carregar vídeos");
        } finally {
            setLoading(false);
        }
    }

    const courses = useMemo(() => {
        const map = new Map<number, string>();
        for (const v of videos) {
            if (!map.has(v.courseId)) map.set(v.courseId, v.courseName);
        }
        return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
    }, [videos]);

    const filteredVideos = useMemo(() => {
        return videos.filter((v) => {
            if (platformFilter !== "all" && v.videoType !== platformFilter) return false;
            if (courseFilter !== "all" && String(v.courseId) !== courseFilter) return false;
            return true;
        });
    }, [videos, platformFilter, courseFilter]);

    const eligibleFiltered = useMemo(
        () => filteredVideos.filter(isEligibleForYoutubeMigration),
        [filteredVideos]
    );

    async function migrateOne(
        video: MigrateVideoItem,
        playlistMap?: Map<number, string>,
    ): Promise<boolean> {
        setRowStates((prev) => ({
            ...prev,
            [video.lessonId]: { status: "migrating" },
        }));

        try {
            const knownPlaylist = playlistMap?.get(video.moduleId) ?? null;
            const res = await migrateService.migrateToYoutube(video.lessonId, knownPlaylist);

            if (res.playlistId && playlistMap) {
                playlistMap.set(video.moduleId, res.playlistId);
            }

            setVideos((prev) =>
                prev.map((item) =>
                    item.lessonId === video.lessonId
                        ? { ...item, videoType: "youtube", videoUrl: res.videoUrl }
                        : item
                )
            );
            setSummary((prev) => ({
                ...prev,
                cloudflare: video.videoType === "cloudflare" ? Math.max(0, prev.cloudflare - 1) : prev.cloudflare,
                youtube: prev.youtube + 1,
            }));
            setRowStates((prev) => ({
                ...prev,
                [video.lessonId]: { status: "done" },
            }));
            return true;
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Erro ao migrar vídeo";
            setRowStates((prev) => ({
                ...prev,
                [video.lessonId]: { status: "error", error: msg },
            }));
            return false;
        }
    }

    async function handleSingleMigrate(video: MigrateVideoItem) {
        if (!youtubeConnected || bulkRunning) return;
        const ok = await migrateOne(video);
        if (ok) {
            toast.success(`"${video.lessonTitle}" migrada para o YouTube!`);
        } else {
            toast.error(`Falha ao migrar "${video.lessonTitle}"`);
        }
    }

    async function handleBulkMigrate() {
        if (!youtubeConnected || eligibleFiltered.length === 0 || bulkRunning) return;

        stopRequestedRef.current = false;
        setBulkRunning(true);
        const queue = [...eligibleFiltered];
        const playlistMap = new Map<number, string>();
        let successCount = 0;

        for (let i = 0; i < queue.length; i++) {
            if (stopRequestedRef.current) {
                toast.info("Migração interrompida pelo usuário.");
                break;
            }
            const item = queue[i];
            setBulkProgress({ current: i + 1, total: queue.length, title: item.lessonTitle });
            const ok = await migrateOne(item, playlistMap);
            if (ok) successCount++;
        }

        setBulkRunning(false);
        setBulkProgress(null);

        if (successCount > 0) {
            toast.success(`${successCount}/${queue.length} vídeo(s) migrado(s) para o YouTube.`);
        }
    }

    function handleStopBulk() {
        stopRequestedRef.current = true;
    }

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight">Migração de Vídeos</h1>
                        <Badge variant="outline" className="text-xs">
                            /admin/migrate
                        </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                        Visualize onde cada aula está hospedada e migre vídeos do Cloudflare R2 / URL direta para o YouTube.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={loadVideos}
                        disabled={loading || bulkRunning}
                    >
                        <i className="ri-refresh-line mr-1.5" />
                        Atualizar
                    </Button>

                    {bulkRunning ? (
                        <Button variant="destructive" size="sm" onClick={handleStopBulk}>
                            <i className="ri-stop-circle-line mr-1.5" />
                            Parar Migração
                        </Button>
                    ) : (
                        <Button
                            size="sm"
                            className="btn-brand"
                            disabled={!youtubeConnected || eligibleFiltered.length === 0 || loading}
                            onClick={handleBulkMigrate}
                        >
                            <i className="ri-youtube-fill mr-1.5" />
                            Migrar {eligibleFiltered.length} para o YouTube
                        </Button>
                    )}
                </div>
            </div>

            {/* YouTube Connection Banner */}
            <Card className={youtubeConnected ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}>
                <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <i className={`${youtubeConnected ? "ri-checkbox-circle-fill text-emerald-500" : "ri-alert-fill text-amber-500"} text-xl`} />
                        <div>
                            <p className="text-sm font-medium">
                                {youtubeConnected
                                    ? `YouTube conectado${youtubeChannel ? ` (${youtubeChannel})` : ""}`
                                    : "YouTube não conectado"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {youtubeConnected
                                    ? "Pronto para migrar vídeos do Cloudflare R2 para o YouTube (Não Listado) e atualizar os links das aulas automaticamente."
                                    : "Conecte uma conta do YouTube em Configurações → Integrações para liberar a migração."}
                            </p>
                        </div>
                    </div>
                    {!youtubeConnected && (
                        <Button variant="outline" size="sm" asChild>
                            <a href="/admin/configuracoes/integracoes">
                                <i className="ri-settings-3-line mr-1.5" />
                                Ir para Integrações
                            </a>
                        </Button>
                    )}
                </CardContent>
            </Card>

            {/* Bulk Progress */}
            {bulkProgress && (
                <Card className="border-primary/30 bg-primary/5">
                    <CardContent className="py-3 flex items-center gap-3">
                        <i className="ri-loader-4-line animate-spin text-primary text-lg" />
                        <div className="text-sm">
                            <span className="font-medium">
                                Migrando {bulkProgress.current} de {bulkProgress.total}:
                            </span>{" "}
                            <span className="text-muted-foreground">{bulkProgress.title}</span>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <SummaryCard label="Total de Vídeos" value={summary.total} icon="ri-video-line" />
                <SummaryCard label="Cloudflare R2" value={summary.cloudflare} icon="ri-cloud-line" accent="text-orange-500" />
                <SummaryCard label="YouTube" value={summary.youtube} icon="ri-youtube-fill" accent="text-red-500" />
                <SummaryCard label="VTurb" value={summary.vturb} icon="ri-play-circle-line" accent="text-purple-500" />
                <SummaryCard label="Custom / Outros" value={summary.custom + summary.other} icon="ri-code-s-slash-line" accent="text-blue-500" />
            </div>

            {/* Filters + Table */}
            <Card>
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <CardTitle className="text-base">
                        Vídeos Encontrados ({filteredVideos.length})
                    </CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                        <Select value={platformFilter} onValueChange={setPlatformFilter}>
                            <SelectTrigger className="w-[170px] h-9">
                                <SelectValue placeholder="Plataforma" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todas plataformas</SelectItem>
                                <SelectItem value="cloudflare">Cloudflare R2</SelectItem>
                                <SelectItem value="youtube">YouTube</SelectItem>
                                <SelectItem value="vturb">VTurb</SelectItem>
                                <SelectItem value="custom">Custom Embed</SelectItem>
                            </SelectContent>
                        </Select>

                        <Select value={courseFilter} onValueChange={setCourseFilter}>
                            <SelectTrigger className="w-[210px] h-9">
                                <SelectValue placeholder="Curso" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos os cursos</SelectItem>
                                {courses.map((c) => (
                                    <SelectItem key={c.id} value={String(c.id)}>
                                        {c.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </CardHeader>

                <CardContent>
                    {loading ? (
                        <div className="py-12 text-center text-sm text-muted-foreground">
                            <i className="ri-loader-4-line animate-spin text-xl block mb-2" />
                            Carregando vídeos...
                        </div>
                    ) : filteredVideos.length === 0 ? (
                        <div className="py-12 text-center text-sm text-muted-foreground">
                            Nenhum vídeo encontrado com os filtros selecionados.
                        </div>
                    ) : (
                        <div className="divide-y">
                            {filteredVideos.map((v) => {
                                const meta = PLATFORM_LABELS[v.videoType] ?? {
                                    label: v.videoType || "Outro",
                                    badgeClass: "bg-muted text-muted-foreground",
                                    icon: "ri-link",
                                };
                                const state = rowStates[v.lessonId];
                                const eligible = isEligibleForYoutubeMigration(v);

                                return (
                                    <div
                                        key={v.lessonId}
                                        className="py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                                    >
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-medium text-sm truncate">
                                                    {v.lessonTitle}
                                                </span>
                                                <Badge variant="outline" className={`text-[11px] ${meta.badgeClass}`}>
                                                    <i className={`${meta.icon} mr-1`} />
                                                    {meta.label}
                                                </Badge>
                                                {state?.status === "done" && (
                                                    <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 text-[11px]">
                                                        <i className="ri-check-line mr-1" />
                                                        Migrado
                                                    </Badge>
                                                )}
                                                {state?.status === "error" && (
                                                    <Badge variant="destructive" className="text-[11px]">
                                                        Erro: {state.error}
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground truncate">
                                                {v.courseName} → {v.moduleName}
                                            </p>
                                            <p className="text-[11px] font-mono text-muted-foreground/80 truncate">
                                                {v.videoUrl}
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            {eligible && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={!youtubeConnected || bulkRunning || state?.status === "migrating"}
                                                    onClick={() => handleSingleMigrate(v)}
                                                >
                                                    {state?.status === "migrating" ? (
                                                        <>
                                                            <i className="ri-loader-4-line animate-spin mr-1.5" />
                                                            Migrando...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <i className="ri-youtube-fill text-red-500 mr-1.5" />
                                                            Migrar → YouTube
                                                        </>
                                                    )}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    icon,
    accent,
}: {
    label: string;
    value: number;
    icon: string;
    accent?: string;
}) {
    return (
        <Card>
            <CardContent className="p-4 flex items-center justify-between">
                <div>
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-2xl font-bold mt-0.5">{value}</p>
                </div>
                <i className={`${icon} text-2xl ${accent ?? "text-muted-foreground"}`} />
            </CardContent>
        </Card>
    );
}
