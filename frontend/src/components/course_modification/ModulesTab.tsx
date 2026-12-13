import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ModuleCard } from "./ModuleCard";
import type { CourseModule } from "@/types/course-modification";

interface ModulesTabProps {
    modules: CourseModule[];
    onAddModule: () => void;
    onEditModule: (mod: CourseModule) => void;
    onDeleteModule: (mod: CourseModule) => void;
    onAddLesson: (moduleId: number) => void;
    onEditLesson: (moduleId: number, lessonId: number) => void;
    onDeleteLesson: (moduleId: number, lessonId: number) => void;
    onToggleLessonStatus?: (lessonId: number, status: 'draft' | 'published') => void;
    onReorderModules?: (orderedIds: number[]) => void;
    onReorderLessons?: (moduleId: number, orderedIds: number[]) => void;
    onMoveLesson?: (
        lessonId: number,
        sourceModuleId: number,
        targetModuleId: number,
        targetOrder: number[],
        sourceOrder: number[],
    ) => void;
    onBulkUpload?: (moduleId: number, platform: "youtube" | "cloudflare") => void;
    onBulkVturb?: (moduleId: number) => void;
    onAutoDescription?: () => void;
    youtubeConnected?: boolean;
    cloudflareEnabled?: boolean;
    vturbEnabled?: boolean;
}

export function ModulesTab({
    modules,
    onAddModule,
    onEditModule,
    onDeleteModule,
    onAddLesson,
    onEditLesson,
    onDeleteLesson,
    onToggleLessonStatus,
    onReorderModules,
    onReorderLessons,
    onMoveLesson,
    onBulkUpload,
    onBulkVturb,
    onAutoDescription,
    youtubeConnected,
    cloudflareEnabled,
    vturbEnabled,
}: ModulesTabProps) {
    type DragState =
        | { type: "module"; moduleId: number }
        | { type: "lesson"; lessonId: number; sourceModuleId: number };

    const [dragOverId, setDragOverId] = useState<number | null>(null);
    const [dragOverLessonId, setDragOverLessonId] = useState<number | null>(null);
    const dragStateRef = useRef<DragState | null>(null);

    function handleDragStart(e: React.DragEvent, moduleId: number) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(moduleId));
        dragStateRef.current = { type: "module", moduleId };
    }

    function handleDragOver(e: React.DragEvent, moduleId: number) {
        const state = dragStateRef.current;
        if (!state) return;
        e.preventDefault();
        if (state.type === "module" && state.moduleId !== moduleId) {
            setDragOverId(moduleId);
        } else if (state.type === "lesson" && state.sourceModuleId !== moduleId) {
            setDragOverId(moduleId);
            setDragOverLessonId(null);
        }
    }

    function handleDrop(e: React.DragEvent, targetModuleId: number) {
        e.preventDefault();
        const state = dragStateRef.current;
        if (!state) { cleanup(); return; }

        if (state.type === "module") {
            const sourceId = state.moduleId;
            if (sourceId === targetModuleId) { cleanup(); return; }
            const ids = modules.map((m) => m.id);
            const fromIndex = ids.indexOf(sourceId);
            const toIndex = ids.indexOf(targetModuleId);
            if (fromIndex === -1 || toIndex === -1) { cleanup(); return; }

            const reordered = [...ids];
            reordered.splice(fromIndex, 1);
            reordered.splice(toIndex, 0, sourceId);
            onReorderModules?.(reordered);
        } else if (state.type === "lesson") {
            const { lessonId, sourceModuleId } = state;
            if (sourceModuleId !== targetModuleId) {
                const sourceMod = modules.find((m) => m.id === sourceModuleId);
                const targetMod = modules.find((m) => m.id === targetModuleId);
                if (sourceMod && targetMod) {
                    const targetOrder = [...targetMod.lessons.map((l) => l.id), lessonId];
                    const sourceOrder = sourceMod.lessons.filter((l) => l.id !== lessonId).map((l) => l.id);
                    onMoveLesson?.(lessonId, sourceModuleId, targetModuleId, targetOrder, sourceOrder);
                }
            }
        }
        cleanup();
    }

    function handleLessonDragStart(e: React.DragEvent, moduleId: number, lessonId: number) {
        e.stopPropagation(); // prevent module drag
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(lessonId));
        dragStateRef.current = { type: "lesson", lessonId, sourceModuleId: moduleId };
    }

    function handleLessonDragOver(e: React.DragEvent, targetLessonId: number) {
        if (dragStateRef.current?.type !== "lesson") return;
        e.preventDefault();
        e.stopPropagation();
        if (dragStateRef.current.lessonId !== targetLessonId) {
            setDragOverLessonId(targetLessonId);
            setDragOverId(null);
        }
    }

    function handleLessonDrop(e: React.DragEvent, targetModuleId: number, targetLessonId: number) {
        const state = dragStateRef.current;
        if (!state || state.type !== "lesson") return;
        e.preventDefault();
        e.stopPropagation();

        const { lessonId, sourceModuleId } = state;
        if (lessonId === targetLessonId) { cleanup(); return; }

        if (sourceModuleId === targetModuleId) {
            const mod = modules.find((m) => m.id === targetModuleId);
            if (mod) {
                const ids = mod.lessons.map((l) => l.id);
                const from = ids.indexOf(lessonId);
                const to = ids.indexOf(targetLessonId);
                if (from !== -1 && to !== -1) {
                    const reordered = [...ids];
                    reordered.splice(from, 1);
                    reordered.splice(to, 0, lessonId);
                    onReorderLessons?.(targetModuleId, reordered);
                }
            }
        } else {
            const sourceMod = modules.find((m) => m.id === sourceModuleId);
            const targetMod = modules.find((m) => m.id === targetModuleId);
            if (sourceMod && targetMod) {
                const targetIds = targetMod.lessons.map((l) => l.id);
                const toIndex = targetIds.indexOf(targetLessonId);
                const targetOrder = [...targetIds];
                if (toIndex === -1) targetOrder.push(lessonId);
                else targetOrder.splice(toIndex, 0, lessonId);
                const sourceOrder = sourceMod.lessons.filter((l) => l.id !== lessonId).map((l) => l.id);
                onMoveLesson?.(lessonId, sourceModuleId, targetModuleId, targetOrder, sourceOrder);
            }
        }
        cleanup();
    }

    function cleanup() {
        dragStateRef.current = null;
        setDragOverId(null);
        setDragOverLessonId(null);
    }

    if (modules.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <div className="h-16 w-16 rounded-2xl bg-primary/8 flex items-center justify-center mb-4">
                    <i className="ri-folder-3-line text-primary text-3xl" />
                </div>
                <h3 className="font-semibold text-foreground mb-1">Nenhum módulo criado</h3>
                <p className="text-sm mb-4 text-center max-w-sm">
                    Comece criando o primeiro módulo para organizar as aulas do seu curso.
                </p>
                <Button onClick={onAddModule} className="btn-brand gap-2 rounded-lg">
                    <i className="ri-add-line" />
                    Criar Primeiro Módulo
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                {onAutoDescription && (
                    <Button
                        variant="outline"
                        onClick={onAutoDescription}
                        className="gap-2 rounded-lg border-primary/30 text-primary hover:bg-primary/5 h-9 text-sm"
                    >
                        <i className="ri-magic-line" />
                        Descrição Automática
                    </Button>
                )}
                <Button onClick={onAddModule} className="btn-brand gap-2 rounded-lg h-9 text-sm ml-auto">
                    <i className="ri-folder-add-line" />
                    Adicionar Módulo
                </Button>
            </div>


            <div className="space-y-4">
                {modules.map((mod, index) => (
                    <div
                        key={mod.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, mod.id)}
                        onDragOver={(e) => handleDragOver(e, mod.id)}
                        onDrop={(e) => handleDrop(e, mod.id)}
                        onDragEnd={cleanup}
                        className={`transition-all duration-150 ${
                            dragOverId === mod.id ? "border-2 border-primary/40 rounded-xl" : ""
                        }`}
                    >
                        <ModuleCard
                            module={mod}
                            index={index}
                            onEdit={() => onEditModule(mod)}
                            onDelete={() => onDeleteModule(mod)}
                            onAddLesson={() => onAddLesson(mod.id)}
                            onEditLesson={(lessonId) => onEditLesson(mod.id, lessonId)}
                            onDeleteLesson={(lessonId) => onDeleteLesson(mod.id, lessonId)}
                            onToggleLessonStatus={onToggleLessonStatus}
                            dragOverLessonId={dragOverLessonId}
                            onLessonDragStart={(e, lessonId) => handleLessonDragStart(e, mod.id, lessonId)}
                            onLessonDragOver={handleLessonDragOver}
                            onLessonDrop={(e, lessonId) => handleLessonDrop(e, mod.id, lessonId)}
                            onLessonDragEnd={cleanup}
                            onBulkUpload={onBulkUpload ? (platform) => onBulkUpload(mod.id, platform) : undefined}
                            onBulkVturb={onBulkVturb ? () => onBulkVturb(mod.id) : undefined}
                            youtubeConnected={youtubeConnected}
                            cloudflareEnabled={cloudflareEnabled}
                            vturbEnabled={vturbEnabled}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}
