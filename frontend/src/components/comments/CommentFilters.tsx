import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import type { CommentCourseOption } from "@/types/comment";

export type CommentSortOption = "newest" | "oldest";

interface CommentFiltersProps {
    search: string;
    onSearchChange: (value: string) => void;
    statusFilter: string;
    onStatusFilterChange: (value: string) => void;
    courseFilter: string;
    onCourseFilterChange: (value: string) => void;
    courses: CommentCourseOption[];
    sortBy: CommentSortOption;
    onSortChange: (value: CommentSortOption) => void;
}

export function CommentFilters({
    search,
    onSearchChange,
    statusFilter,
    onStatusFilterChange,
    courseFilter,
    onCourseFilterChange,
    courses,
    sortBy,
    onSortChange,
}: CommentFiltersProps) {
    return (
        <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative flex-1 min-w-[220px]">
                <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm" />
                <Input
                    placeholder="Buscar por comentário, aluno ou aula..."
                    value={search}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="pl-9 h-9"
                />
            </div>

            {/* Status filter (defaults to pending) */}
            <Select value={statusFilter} onValueChange={onStatusFilterChange}>
                <SelectTrigger className="w-[165px] h-9">
                    <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                    <SelectItem value="pending" className="rounded-lg">
                        Em revisão
                    </SelectItem>
                    <SelectItem value="all" className="rounded-lg">
                        Todos
                    </SelectItem>
                    <SelectItem value="approved" className="rounded-lg">
                        Aprovados
                    </SelectItem>
                    <SelectItem value="rejected" className="rounded-lg">
                        Rejeitados
                    </SelectItem>
                </SelectContent>
            </Select>

            {/* Course filter */}
            <Select value={courseFilter} onValueChange={onCourseFilterChange}>
                <SelectTrigger className="w-[200px] h-9">
                    <SelectValue placeholder="Curso" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                    <SelectItem value="all" className="rounded-lg">
                        Todos os cursos
                    </SelectItem>
                    {courses.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)} className="rounded-lg">
                            {c.name}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>

            {/* Sort */}
            <Select value={sortBy} onValueChange={(v) => onSortChange(v as CommentSortOption)}>
                <SelectTrigger className="w-[160px] h-9">
                    <SelectValue placeholder="Ordenar" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                    <SelectItem value="newest" className="rounded-lg">
                        Mais recentes
                    </SelectItem>
                    <SelectItem value="oldest" className="rounded-lg">
                        Mais antigos
                    </SelectItem>
                </SelectContent>
            </Select>
        </div>
    );
}
