import { useState, useEffect, useCallback, useMemo } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
    integrationsService,
    type CloudflareR2UnusedVideo,
} from "@/services/integrations";
import { toast } from "sonner";

interface CleanR2ModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCleaned?: () => void;
}

function formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const val = bytes / Math.pow(1024, i);
    return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(iso: string | null): string {
    if (!iso) return "";
    try {
        return new Date(iso).toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
        });
    } catch {
        return "";
    }
}

export function CleanR2Modal({ open, onOpenChange, onCleaned }: CleanR2ModalProps) {
    const [scanning, setScanning] = useState(false);
    const [cleaning, setCleaning] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [bucket, setBucket] = useState("");
    const [totalObjects, setTotalObjects] = useState(0);
    const [unused, setUnused] = useState<CloudflareR2UnusedVideo[]>([]);
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

    const scanUnused = useCallback(async () => {
        setScanning(true);
        setError(null);
        try {
            const res = await integrationsService.getUnusedCloudflareR2Videos();
            setBucket(res.bucket);
            setTotalObjects(res.total_objects);
            setUnused(res.unused);
            setSelectedKeys(new Set(res.unused.map((item) => item.key)));
        } catch (err) {
            const message = err instanceof Error ? err.message : "Erro ao verificar vídeos no Cloudflare R2.";
            setError(message);
        } finally {
            setScanning(false);
        }
    }, []);

    useEffect(() => {
        if (open) {
            scanUnused();
        }
    }, [open, scanUnused]);

    const allSelected = unused.length > 0 && selectedKeys.size === unused.length;

    const selectedSize = useMemo(
        () => unused.reduce((acc, item) => (selectedKeys.has(item.key) ? acc + item.size : acc), 0),
        [unused, selectedKeys],
    );

    function toggleAll(checked: boolean) {
        if (checked) {
            setSelectedKeys(new Set(unused.map((item) => item.key)));
        } else {
            setSelectedKeys(new Set());
        }
    }

    function toggleKey(key: string, checked: boolean) {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            if (checked) next.add(key);
            else next.delete(key);
            return next;
        });
    }

    async function handleClean() {
        const keys = Array.from(selectedKeys);
        if (keys.length === 0) return;

        setCleaning(true);
        try {
            const res = await integrationsService.cleanCloudflareR2Videos(keys);
            if (res.errors && res.errors.length > 0) {
                toast.warning(
                    `${res.deleted_count} vídeo(s) removido(s), mas ${res.errors.length} falharam.`
                );
            } else {
                toast.success(
                    `${res.deleted_count} ${res.deleted_count === 1 ? "vídeo removido" : "vídeos removidos"} do R2 (${formatBytes(selectedSize)} liberados).`
                );
            }
            onCleaned?.();
            onOpenChange(false);
        } catch (err) {
            const message = err instanceof Error ? err.message : "Erro ao limpar vídeos do Cloudflare R2.";
            toast.error(message);
        } finally {
            setCleaning(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !cleaning && onOpenChange(v)}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <i className="ri-cloud-off-line text-amber-500" />
                        Limpar Vídeos Não Utilizados (Cloudflare R2)
                    </DialogTitle>
                    <DialogDescription>
                        Verifica a pasta <code className="text-xs bg-muted px-1 py-0.5 rounded">videos/</code>
                        {bucket ? ` do bucket "${bucket}"` : ""} e identifica arquivos que não estão vinculados a nenhuma aula.
                    </DialogDescription>
                </DialogHeader>

                {scanning ? (
                    <div className="flex flex-col items-center justify-center py-10 gap-3 text-muted-foreground">
                        <i className="ri-loader-4-line animate-spin text-2xl text-primary" />
                        <p className="text-sm">Analisando vídeos no Cloudflare R2...</p>
                    </div>
                ) : error ? (
                    <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive space-y-3">
                        <p>{error}</p>
                        <Button type="button" variant="outline" size="sm" onClick={scanUnused}>
                            <i className="ri-refresh-line mr-1.5" />
                            Tentar novamente
                        </Button>
                    </div>
                ) : unused.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-green-500/10 text-green-600 dark:text-green-400">
                            <i className="ri-check-double-line text-xl" />
                        </div>
                        <p className="text-sm font-medium">Nenhum vídeo não utilizado encontrado!</p>
                        <p className="text-xs text-muted-foreground">
                            {totalObjects === 0
                                ? "A pasta videos/ do bucket está vazia."
                                : `Todos os ${totalObjects} ${totalObjects === 1 ? "vídeo" : "vídeos"} na pasta videos/ estão em uso nas aulas.`}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                            <span>
                                <strong>{unused.length}</strong>{" "}
                                {unused.length === 1 ? "vídeo órfão encontrado" : "vídeos órfãos encontrados"}
                            </span>
                            <span className="font-medium text-amber-700 dark:text-amber-400">
                                {formatBytes(selectedSize)} selecionados
                            </span>
                        </div>

                        <div className="flex items-center gap-2 px-1">
                            <Checkbox
                                id="r2-select-all"
                                checked={allSelected}
                                onCheckedChange={(checked) => toggleAll(checked === true)}
                            />
                            <Label htmlFor="r2-select-all" className="cursor-pointer text-xs font-medium text-muted-foreground">
                                Selecionar todos ({unused.length})
                            </Label>
                        </div>

                        <div className="max-h-60 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                            {unused.map((item) => {
                                const checked = selectedKeys.has(item.key);
                                return (
                                    <label
                                        key={item.key}
                                        className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/40 cursor-pointer"
                                    >
                                        <Checkbox
                                            checked={checked}
                                            onCheckedChange={(c) => toggleKey(item.key, c === true)}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium text-xs">{item.filename}</p>
                                            <p className="text-[11px] text-muted-foreground truncate">
                                                {formatBytes(item.size)}
                                                {item.last_modified ? ` · ${formatDate(item.last_modified)}` : ""}
                                            </p>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>

                        <p className="text-xs text-destructive font-medium">
                            Esta ação excluirá permanentemente os arquivos selecionados do Cloudflare R2 e não pode ser desfeita.
                        </p>
                    </div>
                )}

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={cleaning}
                    >
                        {unused.length === 0 ? "Fechar" : "Cancelar"}
                    </Button>
                    {unused.length > 0 && !scanning && !error && (
                        <Button
                            type="button"
                            onClick={handleClean}
                            disabled={cleaning || selectedKeys.size === 0}
                            className="bg-amber-600 text-white hover:bg-amber-700"
                        >
                            {cleaning ? (
                                <>
                                    <i className="ri-loader-4-line animate-spin mr-1.5" />
                                    Limpando...
                                </>
                            ) : (
                                <>
                                    <i className="ri-delete-bin-line mr-1.5" />
                                    Limpar {selectedKeys.size}{" "}
                                    {selectedKeys.size === 1 ? "vídeo" : "vídeos"}
                                </>
                            )}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
