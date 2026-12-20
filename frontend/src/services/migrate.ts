import { apiClient } from "./apiClient";

export interface MigrateVideoItem {
    lessonId: number;
    lessonTitle: string;
    status: string;
    moduleId: number;
    moduleName: string;
    courseId: number;
    courseName: string;
    videoType: string;
    videoUrl: string;
}

export interface MigrateSummary {
    total: number;
    cloudflare: number;
    youtube: number;
    vturb: number;
    custom: number;
    other: number;
}

export interface MigrateVideosResponse {
    success: boolean;
    youtubeConnected: boolean;
    youtubeChannel: string | null;
    summary: MigrateSummary;
    videos: MigrateVideoItem[];
}

export interface MigrateSingleResponse {
    success: boolean;
    lessonId: number;
    videoId: string;
    videoUrl: string;
    videoType: string;
    playlistId: string | null;
    message?: string;
}

export const migrateService = {
    listVideos: () =>
        apiClient.get<MigrateVideosResponse>("/admin/migrate/videos"),

    migrateToYoutube: (lessonId: number, playlistId?: string | null) =>
        apiClient.post<MigrateSingleResponse>(`/admin/migrate/video/${lessonId}`, {
            target: "youtube",
            playlist_id: playlistId || undefined,
        }),
};
