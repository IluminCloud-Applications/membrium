import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { AdminCommentItem, CommentStatus } from "@/types/comment";
import { commentStatusLabels } from "@/types/comment";

interface CommentTableProps {
    data: AdminCommentItem[];
    isLoading: boolean;
    onUpdateStatus: (id: number, status: CommentStatus) => void;
    onDelete: (item: AdminCommentItem) => void;
    onInspect: (item: AdminCommentItem) => void;
    onReply: (item: AdminCommentItem) => void;
}

const STATUS_BADGE_CLASSES: Record<CommentStatus, string> = {
    pending: "bg-amber-500/10 text-amber-600 border-amber-500/20 hover:bg-amber-500/15",
    approved: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 hover:bg-emerald-500/15",
    rejected: "bg-rose-500/10 text-rose-600 border-rose-500/20 hover:bg-rose-500/15",
};

const STATUS_ICONS: Record<CommentStatus, string> = {
    pending: "ri-time-line",
    approved: "ri-check-line",
    rejected: "ri-close-line",
};

export function CommentTable({
    data,
    isLoading,
    onUpdateStatus,
    onDelete,
    onInspect,
    onReply,
}: CommentTableProps) {
    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <i className="ri-loader-4-line text-3xl animate-spin mb-4" />
                <p>Carregando comentários...</p>
            </div>
        );
    }

    if (data.length === 0) {
        return null;
    }

    const formatDate = (dateStr: string | null) => {
        if (!dateStr) return "-";
        const d = new Date(dateStr.endsWith("Z") ? dateStr : `${dateStr}Z`);
        return format(d, "dd MMM, yyyy HH:mm", { locale: ptBR });
    };

    return (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden p-2">
            <Table>
                <TableHeader>
                    <TableRow className="hover:bg-transparent">
                        <TableHead className="font-semibold pl-6 px-4">Aluno</TableHead>
                        <TableHead className="font-semibold px-4">Curso / Aula</TableHead>
                        <TableHead className="font-semibold px-4">Comentário</TableHead>
                        <TableHead className="font-semibold px-4">Data</TableHead>
                        <TableHead className="font-semibold px-4">Status</TableHead>
                        <TableHead className="font-semibold text-right pr-6 px-4">Ações</TableHead>
                    </TableRow>
                </TableHeader>

                <TableBody>
                    {data.map((item) => (
                        <TableRow key={item.id} className="group">
                            {/* Student */}
                            <TableCell className="pl-6 px-4">
                                <div className="min-w-0">
                                    <p className="font-medium truncate max-w-[180px]">
                                        {item.student.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                                        {item.student.email}
                                    </p>
                                </div>
                            </TableCell>

                            {/* Course / Lesson */}
                            <TableCell className="px-4">
                                <div className="min-w-0">
                                    <p className="font-medium text-sm truncate max-w-[200px]">
                                        {item.course.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                                        {item.lesson.title}
                                    </p>
                                </div>
                            </TableCell>

                            {/* Comment content */}
                            <TableCell className="px-4">
                                <button
                                    type="button"
                                    onClick={() => onInspect(item)}
                                    className="text-left group/text max-w-[340px] block"
                                    title="Clique para ver o comentário completo e responder"
                                >
                                    <p className="text-sm text-foreground/90 line-clamp-2 group-hover/text:text-primary transition-colors">
                                        {item.content}
                                    </p>
                                    {item.adminReply && (
                                        <p className="mt-1 flex items-center gap-1 text-xs text-primary/90 truncate">
                                            <i className="ri-reply-line shrink-0" />
                                            <span className="truncate">
                                                Respondido: {item.adminReply}
                                            </span>
                                        </p>
                                    )}
                                </button>
                            </TableCell>

                            {/* Date */}
                            <TableCell className="px-4 text-xs text-muted-foreground whitespace-nowrap">
                                {formatDate(item.createdAt)}
                            </TableCell>

                            {/* Status */}
                            <TableCell className="px-4">
                                <Badge
                                    variant="outline"
                                    className={`gap-1 font-medium ${STATUS_BADGE_CLASSES[item.status]}`}
                                >
                                    <i className={STATUS_ICONS[item.status]} />
                                    {commentStatusLabels[item.status]}
                                </Badge>
                            </TableCell>

                            {/* Actions */}
                            <TableCell className="text-right pr-6 px-4">
                                <div className="flex items-center justify-end gap-1">
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className={`h-8 w-8 ${
                                                    item.adminReply
                                                        ? "text-primary hover:text-primary hover:bg-primary/10"
                                                        : "text-muted-foreground hover:text-primary hover:bg-primary/10"
                                                }`}
                                                onClick={() => onReply(item)}
                                            >
                                                <i className="ri-reply-line text-base" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            {item.adminReply ? "Editar resposta" : "Responder comentário"}
                                        </TooltipContent>
                                    </Tooltip>

                                    {item.status !== "approved" && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                                                    onClick={() => onUpdateStatus(item.id, "approved")}
                                                >
                                                    <i className="ri-check-line text-base" />
                                                </Button>
                                            </TooltipTrigger>
                                            <TooltipContent>Aprovar comentário</TooltipContent>
                                        </Tooltip>
                                    )}

                                    {item.status !== "rejected" && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                                                    onClick={() => onUpdateStatus(item.id, "rejected")}
                                                >
                                                    <i className="ri-close-line text-base" />
                                                </Button>
                                            </TooltipTrigger>
                                            <TooltipContent>Rejeitar comentário</TooltipContent>
                                        </Tooltip>
                                    )}

                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                                <i className="ri-more-2-fill" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="rounded-xl">
                                            <DropdownMenuItem
                                                onClick={() => onInspect(item)}
                                                className="rounded-lg gap-2"
                                            >
                                                <i className="ri-eye-line" />
                                                Ver completo
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={() => onReply(item)}
                                                className="rounded-lg gap-2 text-primary"
                                            >
                                                <i className="ri-reply-line" />
                                                {item.adminReply ? "Editar resposta" : "Responder"}
                                            </DropdownMenuItem>
                                            {item.status !== "approved" && (
                                                <DropdownMenuItem
                                                    onClick={() => onUpdateStatus(item.id, "approved")}
                                                    className="rounded-lg gap-2 text-emerald-600"
                                                >
                                                    <i className="ri-check-line" />
                                                    Aprovar
                                                </DropdownMenuItem>
                                            )}
                                            {item.status !== "rejected" && (
                                                <DropdownMenuItem
                                                    onClick={() => onUpdateStatus(item.id, "rejected")}
                                                    className="rounded-lg gap-2 text-rose-600"
                                                >
                                                    <i className="ri-close-line" />
                                                    Rejeitar
                                                </DropdownMenuItem>
                                            )}
                                            {item.status !== "pending" && (
                                                <DropdownMenuItem
                                                    onClick={() => onUpdateStatus(item.id, "pending")}
                                                    className="rounded-lg gap-2 text-amber-600"
                                                >
                                                    <i className="ri-time-line" />
                                                    Mover para revisão
                                                </DropdownMenuItem>
                                            )}
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                                onClick={() => onDelete(item)}
                                                className="rounded-lg gap-2 text-destructive focus:text-destructive"
                                            >
                                                <i className="ri-delete-bin-line" />
                                                Excluir
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}
