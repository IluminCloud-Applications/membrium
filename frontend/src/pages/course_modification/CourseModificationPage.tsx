import { useState, useMemo, useEffect } from "react";
import { useParams } from "react-router-dom";
import { CourseHeader, CourseTabs } from "@/components/course_modification";
import { ModuleModal } from "@/components/modals/course_modification/ModuleModal";
import { LessonModal } from "@/components/modals/course_modification/LessonModal";
import { MenuItemModal } from "@/components/modals/course_modification/MenuItemModal";
import { BulkUploadModal } from "@/components/modals/course_modification/BulkUploadModal";
import { VTurbBulkModal } from "@/components/modals/course_modification/VTurbBulkModal";
import { AutoDescriptionModal } from "@/components/modals/course_modification/AutoDescriptionModal";
import { PublishLessonsModal } from "@/components/modals/course_modification/PublishLessonsModal";
import { DeleteConfirmModal } from "@/components/modals/shared/DeleteConfirmModal";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type {
    CourseModule, CourseMenuItem, Lesson,
    ModuleFormData, LessonFormData, MenuItemFormData,
} from "@/types/course-modification";
import { courseModificationService } from "@/services/courseModification";
import { integrationsService } from "@/services/integrations";
import { useLessonUploadQueue, LessonUploadQueueWidget } from "@/components/course_modification/LessonUploadQueueWidget";
import { useCourseModification } from "./useCourseModification";
import { toast } from "sonner";

export function CourseModificationPage() {
    const { id } = useParams<{ id: string }>();
    const courseId = id ? Number(id) : undefined;
    const { course, loading, error, refetch } = useCourseModification(courseId);

    // Modal states
    const [moduleModalOpen, setModuleModalOpen] = useState(false);
    const [editingModule, setEditingModule] = useState<CourseModule | null>(null);
    const [lessonModalOpen, setLessonModalOpen] = useState(false);
    const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
    const [activeModuleId, setActiveModuleId] = useState<number | null>(null);
    const [menuModalOpen, setMenuModalOpen] = useState(false);
    const [editingMenuItem, setEditingMenuItem] = useState<CourseMenuItem | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<{
        type: "module" | "lesson" | "menuItem";
        label: string;
        moduleId?: number;
        lessonId?: number;
        menuItemId?: number;
        isCloudflare?: boolean;
    } | null>(null);
    const [deleteR2Video, setDeleteR2Video] = useState(true);

    // Upload state — YouTube + Cloudflare R2 + VTurb
    const [youtubeConnected, setYoutubeConnected] = useState(false);
    const [cloudflareEnabled, setCloudflareEnabled] = useState(false);
    const [vturbEnabled, setVturbEnabled] = useState(false);
    const [bulkUploadOpen, setBulkUploadOpen] = useState(false);
    const [bulkUploadModuleId, setBulkUploadModuleId] = useState<number | null>(null);
    const [bulkUploadPlatform, setBulkUploadPlatform] = useState<"youtube" | "cloudflare">("youtube");
    const [vturbBulkOpen, setVturbBulkOpen] = useState(false);
    const [vturbBulkModuleId, setVturbBulkModuleId] = useState<number | null>(null);
    const [lessonSubmitting, setLessonSubmitting] = useState(false);
    const [autoDescriptionOpen, setAutoDescriptionOpen] = useState(false);
    const [publishLessonsOpen, setPublishLessonsOpen] = useState(false);

    const { jobs: uploadJobs, enqueue: enqueueLessonUpload, cancelJob: cancelUploadJob, clearFinished: clearFinishedUploads } =
        useLessonUploadQueue(refetch);

    // Check connection statuses
    useEffect(() => {
        async function checkConnections() {
            try {
                const [yt, integrations] = await Promise.all([
                    integrationsService.getYouTubeStatus(),
                    integrationsService.getAll(),
                ]);
                setYoutubeConnected(yt.connected);
                setCloudflareEnabled(integrations.cloudflare_r2?.enabled ?? false);
                setVturbEnabled(integrations.vturb?.enabled ?? false);
            } catch {
                setYoutubeConnected(false);
                setCloudflareEnabled(false);
                setVturbEnabled(false);
            }
        }
        checkConnections();
    }, []);

    const totalLessons = useMemo(
        () => course?.modules.reduce((sum, m) => sum + m.lessons.length, 0) ?? 0,
        [course?.modules]
    );

    /** Aulas em rascunho em todos os módulos do curso */
    const draftLessons = useMemo<Lesson[]>(
        () => course?.modules.flatMap((m) => m.lessons.filter((l) => l.status === 'draft')) ?? [],
        [course?.modules]
    );

    /* ---- Module handlers ---- */
    function handleAddModule() { setEditingModule(null); setModuleModalOpen(true); }
    function handleEditModule(mod: CourseModule) { setEditingModule(mod); setModuleModalOpen(true); }
    function handleDeleteModule(mod: CourseModule) {
        setDeleteTarget({ type: "module", label: mod.name, moduleId: mod.id });
    }

    async function handleModuleSubmit(data: ModuleFormData) {
        const formData = new FormData();
        formData.append("name", data.name);
        formData.append("unlock_after_days", String(data.unlockAfterDays || 0));
        if (data.imageFile) formData.append("image", data.imageFile);
        if (data.posterFile) formData.append("poster", data.posterFile);
        if (!data.imagePreview && editingModule?.image) formData.append("image_removed", "true");

        try {
            if (editingModule) await courseModificationService.updateModule(editingModule.id, formData);
            else if (courseId) await courseModificationService.createModule(courseId, formData);
            await refetch();
        } catch (err) { console.error("Erro ao salvar módulo:", err); }
        setModuleModalOpen(false);
        setEditingModule(null);
    }

    /* ---- Lesson handlers ---- */
    function handleAddLesson(moduleId: number) {
        setActiveModuleId(moduleId); setEditingLesson(null); setLessonModalOpen(true);
    }
    function handleEditLesson(moduleId: number, lessonId: number) {
        setActiveModuleId(moduleId);
        const lesson = course?.modules.find(m => m.id === moduleId)?.lessons.find(l => l.id === lessonId) ?? null;
        setEditingLesson(lesson);
        setLessonModalOpen(true);
    }
    function handleDeleteLesson(moduleId: number, lessonId: number) {
        const lesson = course?.modules.find(m => m.id === moduleId)?.lessons.find(l => l.id === lessonId);
        const isCloudflare = lesson?.videoPlatform === "cloudflare" && Boolean(lesson?.videoUrl);
        setDeleteR2Video(true);
        setDeleteTarget({
            type: "lesson",
            label: lesson?.title ?? "Aula",
            moduleId,
            lessonId,
            isCloudflare,
        });
    }

    async function handleToggleLessonStatus(lessonId: number, status: 'draft' | 'published') {
        const toastId = toast.loading(status === "published" ? "Publicando aula..." : "Movendo para rascunho...");
        try {
            await courseModificationService.updateLessonStatus(lessonId, status);
            await refetch();
            toast.success(status === "published" ? "Aula publicada com sucesso!" : "Aula movida para rascunho!", { id: toastId });
        } catch (err) {
            console.error("Erro ao alterar status da aula:", err);
            toast.error("Erro ao alterar status da aula", { id: toastId });
        }
    }

    async function handleLessonSubmit(data: LessonFormData) {
        // Queue new lessons (and edits with a new Cloudflare video upload) so the modal closes immediately
        const isCloudflareUpload = data.videoPlatform === "cloudflare" && Boolean(data.cloudflareFile);
        if (!editingLesson && activeModuleId) {
            enqueueLessonUpload({
                title: data.title,
                moduleId: activeModuleId,
                data,
            });
            setLessonModalOpen(false);
            setEditingLesson(null);
            setActiveModuleId(null);
            return;
        }

        if (editingLesson && isCloudflareUpload) {
            const removedAttachmentIds = editingLesson.attachments
                .filter((att) => !data.existingAttachments.some((ea) => ea.id === att.id))
                .map((att) => att.id);
            enqueueLessonUpload({
                title: data.title,
                moduleId: activeModuleId ?? 0,
                lessonId: editingLesson.id,
                removedAttachmentIds,
                data,
            });
            setLessonModalOpen(false);
            setEditingLesson(null);
            setActiveModuleId(null);
            return;
        }

        // Fast synchronous path for editing an existing lesson without a new video upload
        if (lessonSubmitting) return;
        setLessonSubmitting(true);

        const formData = new FormData();
        formData.append("title", data.title);
        formData.append("description", data.description);
        // Direct CDN/MP4 URL is stored and handled as "cloudflare" on the backend
        const backendPlatform = data.videoPlatform === "url" ? "cloudflare" : data.videoPlatform;
        formData.append("video_platform", backendPlatform);
        if (data.videoPlatform === "custom") {
            formData.append("video_url", data.customVideoCode);
        } else if (data.videoPlatform === "vturb") {
            formData.append("video_url", data.vturbVideoId);
        } else if (data.videoPlatform === "cloudflare") {
            formData.append("video_url", data.cloudflareUrl.trim());
        } else if (data.videoPlatform === "url") {
            formData.append("video_url", (data.videoUrl || data.cloudflareUrl).trim());
        } else if (data.videoPlatform === "none") {
            formData.append("video_url", "");
        } else {
            formData.append("video_url", data.videoUrl);
        }
        formData.append("has_cta", String(data.hasCta));
        if (data.hasCta) {
            formData.append("cta_text", data.ctaText);
            formData.append("cta_url", data.ctaUrl);
            formData.append("cta_delay", String(data.ctaDelay));
        }
        for (const file of data.attachments) formData.append("documents", file);

        try {
            if (editingLesson) {
                const removedAttachments = editingLesson.attachments.filter(
                    (att) => !data.existingAttachments.some((ea) => ea.id === att.id)
                );
                for (const att of removedAttachments) {
                    try {
                        await courseModificationService.deleteLessonFile(editingLesson.id, att.id);
                    } catch (err) {
                        console.error(`Erro ao deletar anexo ${att.id}:`, err);
                    }
                }
                await courseModificationService.updateLesson(editingLesson.id, formData);
            }
            await refetch();
        } catch (err) {
            console.error("Erro ao salvar aula:", err);
            toast.error("Erro ao salvar aula");
        } finally {
            setLessonSubmitting(false);
        }
        setLessonModalOpen(false);
        setEditingLesson(null);
        setActiveModuleId(null);
    }

    /* ---- Cover handlers ---- */
    async function handleCoverChange(type: "desktop" | "mobile", file: File | null, posterFile?: File | null) {
        if (!courseId || !file) return;
        const formData = new FormData();
        formData.append(type, file);
        if (posterFile) formData.append(`${type}_poster`, posterFile);
        try { await courseModificationService.updateCover(courseId, formData); await refetch(); }
        catch (err) { console.error("Erro ao salvar capa:", err); }
    }
    async function handleCoverDelete(type: "desktop" | "mobile") {
        if (!courseId) return;
        const formData = new FormData();
        formData.append(`${type}_removed`, "true");
        try { await courseModificationService.updateCover(courseId, formData); await refetch(); }
        catch (err) { console.error("Erro ao remover capa:", err); }
    }

    /* ---- Reorder handlers ---- */
    async function handleReorderModules(orderedIds: number[]) {
        try { await courseModificationService.reorderModules(orderedIds); await refetch(); }
        catch (err) { console.error("Erro ao reordenar módulos:", err); }
    }
    async function handleReorderLessons(_moduleId: number, orderedIds: number[]) {
        try { await courseModificationService.reorderLessons(orderedIds); await refetch(); }
        catch (err) { console.error("Erro ao reordenar aulas:", err); }
    }
    async function handleMoveLesson(
        lessonId: number,
        _sourceModuleId: number,
        targetModuleId: number,
        targetOrder: number[],
        sourceOrder: number[],
    ) {
        try {
            await courseModificationService.moveLesson(lessonId, targetModuleId, targetOrder, sourceOrder);
            await refetch();
            toast.success("Aula movida para o novo módulo!");
        } catch (err) {
            console.error("Erro ao mover aula:", err);
            toast.error("Erro ao mover aula de módulo");
        }
    }

    /* ---- Menu handlers ---- */
    function handleAddMenuItem() { setEditingMenuItem(null); setMenuModalOpen(true); }
    function handleEditMenuItem(item: CourseMenuItem) { setEditingMenuItem(item); setMenuModalOpen(true); }
    function handleDeleteMenuItem(item: CourseMenuItem) {
        setDeleteTarget({ type: "menuItem", label: item.name, menuItemId: item.id });
    }

    async function handleMenuItemSubmit(data: MenuItemFormData) {
        if (!course || !courseId) return;
        let items = [...(course.menuItems || [])];

        if (editingMenuItem) {
            items = items.map(i =>
                i.id === editingMenuItem.id ? { ...i, name: data.name, url: data.url, icon: data.icon } : i
            );
        } else {
            items.push({ id: Date.now(), name: data.name, url: data.url, icon: data.icon, order: items.length + 1 });
        }

        try {
            await courseModificationService.updateMenu(courseId, items.map((i, idx) => ({
                name: i.name, url: i.url, icon: i.icon, order: idx + 1,
            })));
            await refetch();
        } catch (err) { console.error("Erro ao salvar menu:", err); }
        setMenuModalOpen(false);
        setEditingMenuItem(null);
    }

    /* ---- Bulk Upload ---- */
    function handleBulkUpload(moduleId: number, platform: "youtube" | "cloudflare" = "youtube") {
        setBulkUploadModuleId(moduleId);
        setBulkUploadPlatform(platform);
        setBulkUploadOpen(true);
    }

    function handleBulkUploadComplete() {
        refetch();
        toast.success("Upload em massa concluído!");
    }

    /* ---- VTurb Bulk ---- */
    function handleBulkVturb(moduleId: number) {
        setVturbBulkModuleId(moduleId);
        setVturbBulkOpen(true);
    }

    function handleBulkVturbComplete() {
        refetch();
        toast.success("Aulas do VTurb criadas com sucesso!");
    }

    /* ---- Delete confirm ---- */
    async function handleConfirmDelete() {
        if (!deleteTarget || !courseId) return;
        try {
            if (deleteTarget.type === "module" && deleteTarget.moduleId) {
                await courseModificationService.deleteModule(deleteTarget.moduleId);
            } else if (deleteTarget.type === "lesson" && deleteTarget.lessonId) {
                const shouldDeleteR2 = Boolean(deleteTarget.isCloudflare && deleteR2Video);
                const res = await courseModificationService.deleteLesson(deleteTarget.lessonId, shouldDeleteR2);
                if (shouldDeleteR2) {
                    if (res.r2_deleted) {
                        toast.success("Aula e vídeo do Cloudflare R2 excluídos com sucesso!");
                    } else if (res.r2_error) {
                        toast.warning(`Aula excluída, mas não foi possível apagar o vídeo do R2: ${res.r2_error}`);
                    }
                }
            } else if (deleteTarget.type === "menuItem" && course) {
                const items = course.menuItems.filter(i => i.id !== deleteTarget.menuItemId);
                await courseModificationService.updateMenu(courseId, items.map((i, idx) => ({
                    name: i.name, url: i.url, icon: i.icon, order: idx + 1,
                })));
            }
            await refetch();
        } catch (err) { console.error("Erro ao deletar:", err); }
        setDeleteTarget(null);
    }

    const deleteMessages: Record<string, { title: string; description: string; label: string }> = {
        module: { title: "Excluir Módulo", description: `Tem certeza que deseja excluir "${deleteTarget?.label}"?`, label: "Excluir Módulo" },
        lesson: { title: "Excluir Aula", description: `Tem certeza que deseja excluir "${deleteTarget?.label}"?`, label: "Excluir Aula" },
        menuItem: { title: "Excluir Link", description: `Tem certeza que deseja excluir "${deleteTarget?.label}"?`, label: "Excluir Link" },
    };
    const currentDelete = deleteTarget ? deleteMessages[deleteTarget.type] : null;

    if (loading) return <div className="flex items-center justify-center py-20"><i className="ri-loader-4-line animate-spin text-2xl text-primary" /></div>;
    if (error || !course) return <div className="flex items-center justify-center py-20 text-destructive">{error || "Curso não encontrado"}</div>;

    // Get module name for bulk upload modal
    const bulkUploadModuleName = bulkUploadModuleId
        ? course.modules.find(m => m.id === bulkUploadModuleId)?.name ?? "Módulo"
        : "Módulo";

    return (
        <div className="space-y-6 animate-fade-in">
            <CourseHeader
                courseName={course.name}
                courseId={courseId}
                modulesCount={course.modules.length}
                lessonsCount={totalLessons}
                isPublished={course.isPublished}
                draftLessonsCount={draftLessons.length}
                onPublished={refetch}
                onPublishLessons={() => setPublishLessonsOpen(true)}
            />
            <CourseTabs
                modules={course.modules} cover={course.cover} menuItems={course.menuItems}
                category={course.category}
                hasPrincipalCover={course.hasPrincipalCover}
                onAddModule={handleAddModule} onEditModule={handleEditModule} onDeleteModule={handleDeleteModule}
                onAddLesson={handleAddLesson} onEditLesson={handleEditLesson} onDeleteLesson={handleDeleteLesson}
                onToggleLessonStatus={handleToggleLessonStatus}
                onReorderModules={handleReorderModules} onReorderLessons={handleReorderLessons} onMoveLesson={handleMoveLesson}
                onCoverChange={handleCoverChange} onCoverDelete={handleCoverDelete}
                onAddMenuItem={handleAddMenuItem} onEditMenuItem={handleEditMenuItem} onDeleteMenuItem={handleDeleteMenuItem}
                onBulkUpload={handleBulkUpload}
                onBulkVturb={handleBulkVturb}
                onAutoDescription={() => setAutoDescriptionOpen(true)}
                youtubeConnected={youtubeConnected}
                cloudflareEnabled={cloudflareEnabled}
                vturbEnabled={vturbEnabled}
                />
            <ModuleModal open={moduleModalOpen} onOpenChange={setModuleModalOpen} editModule={editingModule} onSubmit={handleModuleSubmit} />
            <LessonModal open={lessonModalOpen} onOpenChange={setLessonModalOpen} editLesson={editingLesson} onSubmit={handleLessonSubmit} isLoading={lessonSubmitting} />
            <MenuItemModal open={menuModalOpen} onOpenChange={setMenuModalOpen} editItem={editingMenuItem} onSubmit={handleMenuItemSubmit} />
            <DeleteConfirmModal open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)} onConfirm={handleConfirmDelete}
                title={currentDelete?.title} description={currentDelete?.description} confirmLabel={currentDelete?.label}>
                {deleteTarget?.type === "lesson" && deleteTarget.isCloudflare && (
                    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3">
                        <Checkbox
                            id="delete-r2-video"
                            checked={deleteR2Video}
                            onCheckedChange={(checked) => setDeleteR2Video(checked === true)}
                            className="mt-0.5"
                        />
                        <div className="grid gap-1 leading-none">
                            <Label htmlFor="delete-r2-video" className="cursor-pointer text-sm font-medium">
                                Apagar também o vídeo do Cloudflare R2
                            </Label>
                            <p className="text-xs text-muted-foreground">
                                Remove permanentemente o arquivo de vídeo armazenado no seu bucket R2.
                            </p>
                        </div>
                    </div>
                )}
            </DeleteConfirmModal>

            {/* Bulk Upload Modal — YouTube / Cloudflare */}
            {bulkUploadModuleId && (
                <BulkUploadModal
                    open={bulkUploadOpen}
                    onOpenChange={setBulkUploadOpen}
                    moduleId={bulkUploadModuleId}
                    moduleName={bulkUploadModuleName}
                    platform={bulkUploadPlatform}
                    onComplete={handleBulkUploadComplete}
                />
            )}

            {/* VTurb Bulk Modal */}
            {vturbBulkModuleId && (
                <VTurbBulkModal
                    open={vturbBulkOpen}
                    onOpenChange={setVturbBulkOpen}
                    moduleId={vturbBulkModuleId}
                    moduleName={
                        course.modules.find((m) => m.id === vturbBulkModuleId)?.name ?? "Módulo"
                    }
                    onComplete={handleBulkVturbComplete}
                />
            )}

            {/* Auto Description Modal */}
            <AutoDescriptionModal
                open={autoDescriptionOpen}
                onOpenChange={setAutoDescriptionOpen}
                courseId={courseId!}
                onComplete={refetch}
            />

            {/* Publish Lessons Modal */}
            {courseId && (
                <PublishLessonsModal
                    open={publishLessonsOpen}
                    onOpenChange={setPublishLessonsOpen}
                    courseId={courseId}
                    draftLessons={draftLessons}
                    modules={course.modules}
                    onSuccess={refetch}
                />
            )}

            {/* Floating Lesson Upload Queue */}
            <LessonUploadQueueWidget
                jobs={uploadJobs}
                onCancel={cancelUploadJob}
                onClearFinished={clearFinishedUploads}
            />
        </div>
    );
}
