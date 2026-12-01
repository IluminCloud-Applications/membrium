import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import { DeleteConfirmModal } from "@/components/modals/shared/DeleteConfirmModal";
import {
    CommentStats,
    CommentFilters,
    CommentTable,
    type CommentSortOption,
} from "@/components/comments";
import { commentService } from "@/services/comment";
import type {
    AdminCommentItem,
    CommentStatus,
    CommentsListResponse,
} from "@/types/comment";
import { commentStatusLabels } from "@/types/comment";

export function CommentsPage() {
    const [data, setData] = useState<CommentsListResponse | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [toggling, setToggling] = useState(false);

    // Filters — initialize on "pending" (em revisão)
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>("pending");
    const [courseFilter, setCourseFilter] = useState<string>("all");
    const [sortBy, setSortBy] = useState<CommentSortOption>("newest");
    const [currentPage, setCurrentPage] = useState(1);

    // Modals
    const [inspectItem, setInspectItem] = useState<AdminCommentItem | null>(null);
    const [replyText, setReplyText] = useState("");
    const [approveOnReply, setApproveOnReply] = useState(true);
    const [savingReply, setSavingReply] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<AdminCommentItem | null>(null);

    function openInspectModal(item: AdminCommentItem) {
        setInspectItem(item);
        setReplyText(item.adminReply ?? "");
        setApproveOnReply(item.status === "pending");
    }

    const loadData = useCallback(async () => {
        try {
            setIsLoading(true);
            const res = await commentService.getAll({
                status: statusFilter,
                courseId: courseFilter,
                search,
                sort: sortBy,
                page: currentPage,
            });
            setData(res);
        } catch {
            toast.error("Erro ao carregar comentários");
        } finally {
            setIsLoading(false);
        }
    }, [statusFilter, courseFilter, search, sortBy, currentPage]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadData();
        }, search ? 350 : 0);
        return () => clearTimeout(timer);
    }, [loadData, search]);

    function handleStatusFilterChange(val: string) {
        setStatusFilter(val);
        setCurrentPage(1);
    }

    function handleCourseFilterChange(val: string) {
        setCourseFilter(val);
        setCurrentPage(1);
    }

    function handleSortChange(val: CommentSortOption) {
        setSortBy(val);
        setCurrentPage(1);
    }

    async function handleToggleEnabled(checked: boolean) {
        try {
            setToggling(true);
            const res = await commentService.setEnabled(checked);
            setData((prev) => (prev ? { ...prev, enabled: res.enabled } : prev));
            toast.success(
                res.enabled
                    ? "Comentários ativados na área de membros"
                    : "Comentários desativados na área de membros"
            );
        } catch {
            toast.error("Erro ao atualizar configuração de comentários");
        } finally {
            setToggling(false);
        }
    }

    async function handleUpdateStatus(id: number, status: CommentStatus) {
        try {
            await commentService.updateStatus(id, status);
            toast.success(
                status === "approved"
                    ? "Comentário aprovado!"
                    : status === "rejected"
                      ? "Comentário rejeitado."
                      : "Comentário movido para revisão."
            );
            if (inspectItem?.id === id) {
                setInspectItem(null);
            }
            loadData();
        } catch {
            toast.error("Erro ao atualizar status do comentário");
        }
    }

    async function handleSaveReply(clear = false) {
        if (!inspectItem || savingReply) return;
        const text = clear ? "" : replyText.trim();
        if (!clear && !text) return;

        try {
            setSavingReply(true);
            await commentService.reply(
                inspectItem.id,
                text,
                !clear && inspectItem.status !== "approved" && approveOnReply
            );
            toast.success(clear ? "Resposta removida." : "Resposta enviada!");
            setInspectItem(null);
            loadData();
        } catch (err: any) {
            toast.error(err?.message || "Erro ao salvar resposta");
        } finally {
            setSavingReply(false);
        }
    }

    async function handleConfirmDelete() {
        if (!deleteTarget) return;
        try {
            await commentService.delete(deleteTarget.id);
            toast.success("Comentário excluído");
            setDeleteTarget(null);
            loadData();
        } catch {
            toast.error("Erro ao excluir comentário");
        }
    }

    const enabled = data?.enabled ?? false;
    const items = data?.items ?? [];
    const stats = data?.stats ?? { total: 0, pending: 0, approved: 0, rejected: 0 };

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Page header + Global Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                        <i className="ri-chat-3-line text-primary" />
                        Comentários
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Ative comentários nas aulas e aprove ou rejeite mensagens dos alunos.
                    </p>
                </div>

                <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 shadow-sm self-start sm:self-auto">
                    <div className="text-right">
                        <p className="text-xs font-medium text-foreground">
                            Comentários nas aulas
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {enabled ? "Visível para os alunos" : "Desativado na área de membros"}
                        </p>
                    </div>
                    <Switch
                        checked={enabled}
                        onCheckedChange={handleToggleEnabled}
                        disabled={toggling || isLoading && !data}
                    />
                </div>
            </div>

            {/* Disabled info banner */}
            {data && !enabled && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <i className="ri-information-line text-amber-600 text-lg flex-shrink-0" />
                        <p className="text-sm text-muted-foreground">
                            A função de comentários está <strong className="text-foreground">desativada</strong>. Os alunos não veem a seção de comentários nas aulas até você ativá-la.
                        </p>
                    </div>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleEnabled(true)}
                        disabled={toggling}
                        className="self-start sm:self-auto shrink-0"
                    >
                        Ativar agora
                    </Button>
                </div>
            )}

            {/* Stats Overview */}
            <CommentStats stats={stats} />

            {/* Filters */}
            <CommentFilters
                search={search}
                onSearchChange={(val) => {
                    setSearch(val);
                    setCurrentPage(1);
                }}
                statusFilter={statusFilter}
                onStatusFilterChange={handleStatusFilterChange}
                courseFilter={courseFilter}
                onCourseFilterChange={handleCourseFilterChange}
                courses={data?.courses ?? []}
                sortBy={sortBy}
                onSortChange={handleSortChange}
            />

            {/* Table */}
            <CommentTable
                data={items}
                isLoading={isLoading}
                onUpdateStatus={handleUpdateStatus}
                onDelete={(item) => setDeleteTarget(item)}
                onInspect={openInspectModal}
                onReply={openInspectModal}
            />

            {/* Empty State */}
            {!isLoading && items.length === 0 && (
                <div className="rounded-xl border bg-card p-12 text-center shadow-sm">
                    <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-3">
                        <i className="ri-chat-3-line text-2xl text-muted-foreground" />
                    </div>
                    <h3 className="text-base font-semibold">
                        {statusFilter === "pending"
                            ? "Nenhum comentário aguardando revisão"
                            : "Nenhum comentário encontrado"}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                        {statusFilter === "pending" && !search && courseFilter === "all"
                            ? "Todos os comentários já foram moderados ou ainda não há novos envios."
                            : "Tente ajustar os filtros ou a busca para encontrar outros comentários."}
                    </p>
                    {statusFilter !== "all" && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="mt-4"
                            onClick={() => handleStatusFilterChange("all")}
                        >
                            Ver todos os comentários
                        </Button>
                    )}
                </div>
            )}

            {/* Pagination */}
            {data && data.totalPages > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                        Página {data.page} de {data.totalPages} ({data.total} resultados)
                    </span>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={currentPage <= 1}
                            onClick={() => setCurrentPage((p) => p - 1)}
                        >
                            Anterior
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={currentPage >= data.totalPages}
                            onClick={() => setCurrentPage((p) => p + 1)}
                        >
                            Próxima
                        </Button>
                    </div>
                </div>
            )}

            {/* Inspect & Reply Comment Modal */}
            <Dialog open={!!inspectItem} onOpenChange={() => setInspectItem(null)}>
                <DialogContent className="sm:max-w-lg rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <i className="ri-chat-3-line text-primary" />
                            Comentário & Resposta
                        </DialogTitle>
                        <DialogDescription>
                            {inspectItem?.course.name} · {inspectItem?.lesson.title}
                        </DialogDescription>
                    </DialogHeader>

                    {inspectItem && (
                        <div className="space-y-4 py-2">
                            <div className="flex items-center justify-between text-sm">
                                <div>
                                    <p className="font-semibold">{inspectItem.student.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {inspectItem.student.email}
                                    </p>
                                </div>
                                <Badge variant="outline">
                                    {commentStatusLabels[inspectItem.status]}
                                </Badge>
                            </div>

                            <div className="rounded-xl border bg-muted/40 p-4 text-sm whitespace-pre-wrap leading-relaxed">
                                {inspectItem.content}
                            </div>

                            <div className="space-y-2 pt-1">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="admin-reply-textarea" className="text-sm font-medium flex items-center gap-1.5">
                                        <i className="ri-reply-line text-primary" />
                                        Resposta da Equipe
                                    </Label>
                                    {inspectItem.repliedBy && (
                                        <span className="text-xs text-muted-foreground">
                                            Respondido por {inspectItem.repliedBy.name}
                                        </span>
                                    )}
                                </div>
                                <Textarea
                                    id="admin-reply-textarea"
                                    placeholder="Escreva uma resposta que aparecerá abaixo do comentário na área de membros..."
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    maxLength={2000}
                                    rows={3}
                                    disabled={savingReply}
                                />
                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                    <span>Visível para os alunos na área de membros</span>
                                    <span>{replyText.length}/2000</span>
                                </div>

                                {inspectItem.status !== "approved" && (
                                    <div className="flex items-center gap-2 pt-1">
                                        <Checkbox
                                            id="approve-on-reply"
                                            checked={approveOnReply}
                                            onCheckedChange={(checked) => setApproveOnReply(Boolean(checked))}
                                            disabled={savingReply}
                                        />
                                        <Label
                                            htmlFor="approve-on-reply"
                                            className="text-xs font-normal text-muted-foreground cursor-pointer"
                                        >
                                            Aprovar comentário automaticamente ao enviar resposta
                                        </Label>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex-wrap gap-2 sm:gap-2">
                        {inspectItem?.adminReply && (
                            <Button
                                variant="ghost"
                                className="text-muted-foreground hover:text-destructive mr-auto"
                                onClick={() => handleSaveReply(true)}
                                disabled={savingReply}
                            >
                                <i className="ri-delete-bin-line mr-1" />
                                Remover resposta
                            </Button>
                        )}
                        {inspectItem && inspectItem.status !== "rejected" && (
                            <Button
                                variant="outline"
                                className="text-rose-600 hover:text-rose-700"
                                onClick={() => handleUpdateStatus(inspectItem.id, "rejected")}
                                disabled={savingReply}
                            >
                                <i className="ri-close-line mr-1" />
                                Rejeitar
                            </Button>
                        )}
                        {inspectItem && inspectItem.status !== "approved" && (
                            <Button
                                variant="outline"
                                className="text-emerald-600 hover:text-emerald-700"
                                onClick={() => handleUpdateStatus(inspectItem.id, "approved")}
                                disabled={savingReply}
                            >
                                <i className="ri-check-line mr-1" />
                                Aprovar
                            </Button>
                        )}
                        <Button
                            className="btn-brand"
                            onClick={() => handleSaveReply(false)}
                            disabled={savingReply || !replyText.trim()}
                        >
                            {savingReply ? (
                                <>
                                    <i className="ri-loader-4-line animate-spin mr-1" />
                                    Salvando...
                                </>
                            ) : (
                                <>
                                    <i className="ri-send-plane-2-line mr-1" />
                                    {inspectItem?.adminReply ? "Atualizar resposta" : "Enviar resposta"}
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation */}
            <DeleteConfirmModal
                open={!!deleteTarget}
                onOpenChange={() => setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir Comentário"
                description={`Tem certeza que deseja excluir o comentário de "${deleteTarget?.student.name}"? Esta ação não pode ser desfeita.`}
                confirmLabel="Excluir Comentário"
            />
        </div>
    );
}
