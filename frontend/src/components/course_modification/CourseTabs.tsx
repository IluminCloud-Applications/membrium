import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ModulesTab } from "./ModulesTab";
import { CoverTab } from "./CoverTab";
import { MenuTab } from "./MenuTab";
import type { CourseModule, CourseCover, CourseMenuItem } from "@/types/course-modification";

interface CourseTabsProps {
    modules: CourseModule[];
    cover: CourseCover;
    menuItems: CourseMenuItem[];
    category?: string;
    hasPrincipalCover?: boolean;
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
    onCoverChange: (type: "desktop" | "mobile", file: File | null) => void;
    onCoverDelete: (type: "desktop" | "mobile") => void;
    onAddMenuItem: () => void;
    onEditMenuItem: (item: CourseMenuItem) => void;
    onDeleteMenuItem: (item: CourseMenuItem) => void;
    onBulkUpload?: (moduleId: number, platform: "youtube" | "cloudflare") => void;
    onBulkVturb?: (moduleId: number) => void;
    onAutoDescription?: () => void;
    youtubeConnected?: boolean;
    cloudflareEnabled?: boolean;
    vturbEnabled?: boolean;
}

export function CourseTabs({
    modules,
    cover,
    menuItems,
    category,
    hasPrincipalCover,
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
    onCoverChange,
    onCoverDelete,
    onAddMenuItem,
    onEditMenuItem,
    onDeleteMenuItem,
    onBulkUpload,
    onBulkVturb,
    onAutoDescription,
    youtubeConnected,
    cloudflareEnabled,
    vturbEnabled,
}: CourseTabsProps) {
    // Controlled tab state — persists across refetches (e.g. after cover upload)
    const [activeTab, setActiveTab] = useState("modules");

    return (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3 h-11">
                <TabsTrigger value="modules" className="gap-2 text-sm">
                    <i className="ri-folder-3-line" />
                    Módulos
                </TabsTrigger>
                <TabsTrigger value="cover" className="gap-2 text-sm">
                    <i className="ri-image-2-line" />
                    Cover
                </TabsTrigger>
                <TabsTrigger value="menu" className="gap-2 text-sm">
                    <i className="ri-menu-add-line" />
                    Menu
                </TabsTrigger>
            </TabsList>

            <TabsContent value="modules" className="mt-6">
                <ModulesTab
                    modules={modules}
                    onAddModule={onAddModule}
                    onEditModule={onEditModule}
                    onDeleteModule={onDeleteModule}
                    onAddLesson={onAddLesson}
                    onEditLesson={onEditLesson}
                    onDeleteLesson={onDeleteLesson}
                    onToggleLessonStatus={onToggleLessonStatus}
                    onReorderModules={onReorderModules}
                    onReorderLessons={onReorderLessons}
                    onMoveLesson={onMoveLesson}
                    onBulkUpload={onBulkUpload}
                    onBulkVturb={onBulkVturb}
                    onAutoDescription={onAutoDescription}
                    youtubeConnected={youtubeConnected}
                    cloudflareEnabled={cloudflareEnabled}
                    vturbEnabled={vturbEnabled}
                />
            </TabsContent>

            <TabsContent value="cover" className="mt-6">
                <CoverTab
                    cover={cover}
                    category={category}
                    hasPrincipalCover={hasPrincipalCover}
                    onCoverChange={onCoverChange}
                    onCoverDelete={onCoverDelete}
                />
            </TabsContent>

            <TabsContent value="menu" className="mt-6">
                <MenuTab
                    menuItems={menuItems}
                    onAddItem={onAddMenuItem}
                    onEditItem={onEditMenuItem}
                    onDeleteItem={onDeleteMenuItem}
                />
            </TabsContent>
        </Tabs>
    );
}
