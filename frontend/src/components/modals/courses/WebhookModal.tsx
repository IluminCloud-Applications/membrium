import { useState, useEffect } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { WebhookPlatformList } from "./WebhookPlatformList";
import { WebhookLinkView } from "./WebhookLinkView";
import { apiClient } from "@/services/apiClient";
import type { Course, CourseCategory } from "@/types/course";

export interface WebhookPlatform {
    id: string;
    name: string;
    logo: string;
}

interface PlatformsResponse {
    platforms: WebhookPlatform[];
    base_url: string;
}

export interface WebhookTarget {
    name: string;
    uuid?: string;
    category?: CourseCategory;
}

interface WebhookModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    course: WebhookTarget | Course | null;
}

export function WebhookModal({ open, onOpenChange, course }: WebhookModalProps) {
    const [platforms, setPlatforms] = useState<WebhookPlatform[]>([]);
    const [selectedPlatform, setSelectedPlatform] = useState<WebhookPlatform | null>(null);
    const [baseUrl, setBaseUrl] = useState("");
    const [requirePrincipal, setRequirePrincipal] = useState(false);

    const isOrderBump = course?.category === "order_bump";

    useEffect(() => {
        if (open) {
            setRequirePrincipal(course?.category === "order_bump");
            apiClient.get<PlatformsResponse>("/webhook/platforms")
                .then((data) => {
                    setPlatforms(data.platforms);
                    setBaseUrl(data.base_url);
                })
                .catch((err) => console.error("Erro ao carregar plataformas:", err));
        } else {
            setSelectedPlatform(null);
            setRequirePrincipal(false);
        }
    }, [open, course?.category]);

    const httpsBaseUrl = baseUrl.replace(/^http:\/\//, "https://");
    const baseWebhookUrl = selectedPlatform && course
        ? `${httpsBaseUrl}/webhook/${selectedPlatform.id}/${course.uuid}`
        : "";
    const webhookUrl = baseWebhookUrl && isOrderBump && requirePrincipal
        ? `${baseWebhookUrl}${baseWebhookUrl.includes("?") ? "&" : "?"}require_principal=true`
        : baseWebhookUrl;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <i className="ri-webhook-line text-primary" />
                        {selectedPlatform ? selectedPlatform.name : "Configurar Webhook"}
                    </DialogTitle>
                    <DialogDescription>
                        {selectedPlatform
                            ? `Copie o link abaixo e cole na plataforma ${selectedPlatform.name}`
                            : <>Selecione a plataforma para integrar com <strong>{course?.name}</strong></>
                        }
                    </DialogDescription>
                </DialogHeader>

                {selectedPlatform ? (
                    <WebhookLinkView
                        platform={selectedPlatform}
                        webhookUrl={webhookUrl}
                        isOrderBump={isOrderBump}
                        requirePrincipal={requirePrincipal}
                        onRequirePrincipalChange={setRequirePrincipal}
                        onBack={() => setSelectedPlatform(null)}
                    />
                ) : (
                    <WebhookPlatformList
                        platforms={platforms}
                        onSelect={setSelectedPlatform}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}
