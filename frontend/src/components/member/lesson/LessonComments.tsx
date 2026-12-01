import { useState, useEffect } from "react";
import { toast } from "sonner";
import { memberService } from "@/services/member";
import type { MemberLessonComment } from "@/types/member";

interface LessonCommentsProps {
    lessonId: number;
    studentName: string;
    isPreview?: boolean;
    hasPreviousContent?: boolean;
}

function getInitials(name: string): string {
    const parts = (name || "A").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRelativeDate(isoDate: string | null): string {
    if (!isoDate) return "agora";
    const date = new Date(isoDate.endsWith("Z") ? isoDate : `${isoDate}Z`);
    const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

    if (diffSec < 60) return "agora";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `há ${diffMin} min`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `há ${diffHours} h`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `há ${diffDays} ${diffDays === 1 ? "dia" : "dias"}`;

    return date.toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

export function LessonComments({
    lessonId,
    studentName,
    isPreview = false,
    hasPreviousContent = false,
}: LessonCommentsProps) {
    const [enabled, setEnabled] = useState(false);
    const [loading, setLoading] = useState(true);
    const [comments, setComments] = useState<MemberLessonComment[]>([]);
    const [content, setContent] = useState("");
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        memberService
            .getLessonComments(lessonId, isPreview)
            .then((res) => {
                if (cancelled) return;
                setEnabled(Boolean(res.enabled));
                setComments(res.comments || []);
            })
            .catch(() => {
                if (!cancelled) setEnabled(false);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [lessonId, isPreview]);

    if (loading || !enabled) return null;

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        const trimmed = content.trim();
        if (!trimmed || submitting || isPreview) return;

        try {
            setSubmitting(true);
            const created = await memberService.createLessonComment(lessonId, trimmed);
            setComments((prev) => [created, ...prev]);
            setContent("");
            toast.success("Comentário publicado!");
        } catch (err: any) {
            toast.error(err?.message || "Não foi possível enviar o comentário.");
        } finally {
            setSubmitting(false);
        }
    }

    async function handleDelete(commentId: number) {
        if (isPreview) return;
        try {
            await memberService.deleteLessonComment(commentId);
            setComments((prev) => prev.filter((c) => c.id !== commentId));
            toast.success("Comentário removido.");
        } catch {
            toast.error("Erro ao remover comentário.");
        }
    }

    return (
        <div className="lesson-content-area lesson-comments-wrapper">
            <div className="lesson-section">
                {hasPreviousContent && <div className="lesson-section-divider" />}

                <p className="lesson-section-label">
                    <i className="ri-chat-3-line" />
                    Comentários ({comments.length})
                </p>

                {/* New comment form */}
                <form className="lesson-comment-form" onSubmit={handleSubmit}>
                    <div className="lesson-comment-avatar">
                        {getInitials(studentName)}
                    </div>
                    <div className="lesson-comment-input-wrap">
                        <textarea
                            className="lesson-comment-textarea"
                            placeholder={
                                isPreview
                                    ? "Modo visualização — comentários desabilitados no preview"
                                    : "Escreva um comentário ou dúvida sobre esta aula..."
                            }
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            maxLength={2000}
                            rows={2}
                            disabled={isPreview || submitting}
                        />
                        <div className="lesson-comment-form-footer">
                            <span className="lesson-comment-char-count">
                                {content.length}/2000
                            </span>
                            <button
                                type="submit"
                                className="lesson-comment-submit"
                                disabled={isPreview || submitting || !content.trim()}
                            >
                                {submitting ? (
                                    <>
                                        <i className="ri-loader-4-line animate-spin" />
                                        Enviando...
                                    </>
                                ) : (
                                    <>
                                        <i className="ri-send-plane-2-line" />
                                        Comentar
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </form>

                {/* Comments list */}
                {comments.length === 0 ? (
                    <p className="lesson-comments-empty">
                        Seja o primeiro a comentar nesta aula.
                    </p>
                ) : (
                    <div className="lesson-comments-list">
                        {comments.map((comment) => (
                            <div key={comment.id} className="lesson-comment-item">
                                <div className="lesson-comment-avatar">
                                    {getInitials(comment.studentName)}
                                </div>
                                <div className="lesson-comment-body">
                                    <div className="lesson-comment-meta">
                                        <span className="lesson-comment-author">
                                            {comment.studentName}
                                        </span>
                                        <span className="lesson-comment-dot">·</span>
                                        <span className="lesson-comment-time">
                                            {formatRelativeDate(comment.createdAt)}
                                        </span>
                                        {comment.isOwn && !isPreview && (
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(comment.id)}
                                                className="lesson-comment-delete"
                                                title="Excluir comentário"
                                            >
                                                <i className="ri-delete-bin-line" />
                                            </button>
                                        )}
                                    </div>
                                    <p className="lesson-comment-text">{comment.content}</p>

                                    {comment.reply && (
                                        <div className="lesson-comment-reply">
                                            <div className="lesson-comment-reply-header">
                                                <span className="lesson-comment-reply-badge">
                                                    <i className="ri-shield-check-line" />
                                                    {comment.reply.authorName || "Equipe"}
                                                </span>
                                                <span className="lesson-comment-dot">·</span>
                                                <span className="lesson-comment-time">
                                                    {formatRelativeDate(comment.reply.repliedAt)}
                                                </span>
                                            </div>
                                            <p className="lesson-comment-reply-text">
                                                {comment.reply.content}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
