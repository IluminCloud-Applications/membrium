import { apiClient } from "./apiClient";
import type { CommentStatus, CommentsListResponse } from "@/types/comment";

export interface GetCommentsParams {
    status?: string;
    courseId?: string;
    search?: string;
    sort?: "newest" | "oldest";
    page?: number;
    perPage?: number;
}

export const commentService = {
    getAll: (params: GetCommentsParams = {}) => {
        const qs = new URLSearchParams();
        if (params.status) qs.set("status", params.status);
        if (params.courseId && params.courseId !== "all") qs.set("course_id", params.courseId);
        if (params.search) qs.set("search", params.search);
        if (params.sort) qs.set("sort", params.sort);
        if (params.page) qs.set("page", String(params.page));
        if (params.perPage) qs.set("per_page", String(params.perPage));
        const query = qs.toString();
        return apiClient.get<CommentsListResponse>(`/comments${query ? `?${query}` : ""}`);
    },

    setEnabled: (enabled: boolean) =>
        apiClient.put<{ success: boolean; enabled: boolean }>("/comments/settings", { enabled }),

    updateStatus: (commentId: number, status: CommentStatus) =>
        apiClient.patch<{ success: boolean; id: number; status: CommentStatus }>(
            `/comments/${commentId}/status`,
            { status }
        ),

    reply: (commentId: number, reply: string, approve = false) =>
        apiClient.put<{
            success: boolean;
            id: number;
            status: CommentStatus;
            adminReply: string | null;
            repliedAt: string | null;
            repliedBy: { id: number; name: string } | null;
        }>(`/comments/${commentId}/reply`, { reply, approve }),

    delete: (commentId: number) =>
        apiClient.delete<{ success: boolean }>(`/comments/${commentId}`),
};
