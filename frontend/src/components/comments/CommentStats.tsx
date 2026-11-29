import type { CommentStatsData } from "@/types/comment";

interface CommentStatsProps {
    stats: CommentStatsData;
}

export function CommentStats({ stats }: CommentStatsProps) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center gap-4">
                <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                    <i className="ri-time-line text-amber-600 text-lg" />
                </div>
                <div>
                    <p className="text-xs text-muted-foreground font-medium">
                        Em Revisão
                    </p>
                    <p className="text-xl font-bold text-amber-600">
                        {stats.pending.toLocaleString("pt-BR")}
                    </p>
                </div>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center gap-4">
                <div className="h-10 w-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                    <i className="ri-checkbox-circle-line text-emerald-600 text-lg" />
                </div>
                <div>
                    <p className="text-xs text-muted-foreground font-medium">
                        Aprovados
                    </p>
                    <p className="text-xl font-bold text-emerald-600">
                        {stats.approved.toLocaleString("pt-BR")}
                    </p>
                </div>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center gap-4">
                <div className="h-10 w-10 rounded-lg bg-rose-500/10 flex items-center justify-center">
                    <i className="ri-close-circle-line text-rose-600 text-lg" />
                </div>
                <div>
                    <p className="text-xs text-muted-foreground font-medium">
                        Rejeitados
                    </p>
                    <p className="text-xl font-bold text-rose-600">
                        {stats.rejected.toLocaleString("pt-BR")}
                    </p>
                </div>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center gap-4">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <i className="ri-chat-3-line text-primary text-lg" />
                </div>
                <div>
                    <p className="text-xs text-muted-foreground font-medium">
                        Total
                    </p>
                    <p className="text-xl font-bold">
                        {stats.total.toLocaleString("pt-BR")}
                    </p>
                </div>
            </div>
        </div>
    );
}
