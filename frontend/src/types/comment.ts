export type CommentStatus = "pending" | "approved" | "rejected";

export interface AdminCommentItem {
    id: number;
    content: string;
    status: CommentStatus;
    createdAt: string | null;
    reviewedAt: string | null;
    adminReply: string | null;
    repliedAt: string | null;
    repliedBy: {
        id: number;
        name: string;
    } | null;
    student: {
        id: number;
        name: string;
        email: string;
    };
    lesson: {
        id: number;
        title: string;
    };
    module: {
        id: number;
        name: string;
    };
    course: {
        id: number;
        name: string;
    };
}

export interface CommentStatsData {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
}

export interface CommentCourseOption {
    id: number;
    name: string;
}

export interface CommentsListResponse {
    enabled: boolean;
    items: AdminCommentItem[];
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
    stats: CommentStatsData;
    courses: CommentCourseOption[];
}

export const commentStatusLabels: Record<CommentStatus, string> = {
    pending: "Em revisão",
    approved: "Aprovado",
    rejected: "Rejeitado",
};
