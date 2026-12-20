import { apiClient } from "./apiClient";

/* ============================================
   YOUTUBE UPLOAD TYPES
   ============================================ */

export interface YouTubeUploadResult {
    index: number;
    title: string;
    success: boolean;
    video_id?: string;
    video_url?: string;
    lesson_id?: number;
    error?: string;
}

interface BulkUploadResponse {
    success: boolean;
    message: string;
    results: YouTubeUploadResult[];
}

interface SessionResponse {
    success: boolean;
    upload_url?: string;
    message?: string;
}

interface CompleteUploadResponse {
    success: boolean;
    video_id?: string;
    video_url?: string;
    lesson_id?: number;
    playlist_id?: string;
    playlist_status?: string;
    message: string;
}

export interface DirectYouTubeUploadOptions {
    lessonId?: number;
    moduleId?: number;
    playlistId?: string;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
}

/* ============================================
   YOUTUBE UPLOAD SERVICE
   ============================================ */

export const youtubeUploadService = {
    /**
     * Upload a video directly from the browser to YouTube via Resumable Upload URI.
     * 0 bytes pass through our server (only lightweight JSON session/complete calls).
     */
    async uploadDirect(
        video: File,
        title: string,
        options: DirectYouTubeUploadOptions = {},
    ): Promise<CompleteUploadResponse> {
        const contentType = video.type || "video/mp4";

        // 1. Ask backend to create a CORS-enabled resumable upload session
        const sessionRes = await apiClient.post<SessionResponse>("/youtube/upload/session", {
            title,
            content_type: contentType,
            content_length: video.size,
        });

        if (!sessionRes.success || !sessionRes.upload_url) {
            throw new Error(sessionRes.message || "Falha ao criar sessão de upload no YouTube");
        }

        // 2. PUT raw video bytes directly to YouTube (with progress & abort support)
        const videoId = await putVideoDirectToYouTube(
            sessionRes.upload_url,
            video,
            contentType,
            options,
        );

        // 3. Finalize on backend (create lesson / add to playlist / invalidate cache)
        return apiClient.post<CompleteUploadResponse>("/youtube/upload/complete", {
            video_id: videoId,
            title,
            lesson_id: options.lessonId,
            module_id: options.moduleId,
            playlist_id: options.playlistId,
        });
    },

    /** Upload a single video to YouTube via direct upload */
    uploadSingle: (video: File, title: string, lessonId?: number, onProgress?: (fraction: number) => void) => {
        return youtubeUploadService.uploadDirect(video, title, { lessonId, onProgress });
    },

    /** Upload multiple videos in bulk via server proxy (legacy fallback) */
    uploadBulk: (videos: File[], titles: string[], moduleId: number) => {
        const formData = new FormData();
        for (const video of videos) {
            formData.append("videos", video);
        }
        formData.append("titles", JSON.stringify(titles));
        formData.append("module_id", String(moduleId));

        return apiClient.request<BulkUploadResponse>("/youtube/upload/bulk", {
            method: "POST",
            body: formData,
            headers: {},
        });
    },
};

function putVideoDirectToYouTube(
    uploadUrl: string,
    file: File,
    contentType: string,
    { onProgress, signal }: DirectYouTubeUploadOptions,
): Promise<string> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", uploadUrl, true);
        xhr.withCredentials = false;
        xhr.setRequestHeader("Content-Type", contentType);

        xhr.upload.onprogress = (evt) => {
            if (onProgress && evt.lengthComputable) {
                onProgress(evt.loaded / evt.total);
            }
        };

        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress?.(1);
                try {
                    const data = JSON.parse(xhr.responseText || "{}");
                    if (!data.id) {
                        reject(new Error("YouTube não retornou o ID do vídeo"));
                        return;
                    }
                    resolve(data.id);
                } catch {
                    reject(new Error("Resposta inválida do YouTube após upload"));
                }
            } else {
                reject(
                    new Error(`Falha no upload direto para o YouTube (${xhr.status}): ${xhr.statusText}`),
                );
            }
        };

        xhr.onerror = () =>
            reject(new Error("Erro de rede ao enviar vídeo diretamente para o YouTube"));
        xhr.onabort = () =>
            reject(new DOMException("Upload cancelado", "AbortError"));

        if (signal) {
            if (signal.aborted) {
                xhr.abort();
                return;
            }
            signal.addEventListener("abort", () => xhr.abort(), { once: true });
        }

        xhr.send(file);
    });
}
