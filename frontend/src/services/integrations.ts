import { apiClient } from "./apiClient";

/* ============================================
   INTEGRATION TYPES
   ============================================ */

export interface BrevoSettings {
    enabled: boolean;
    api_key: string;
    sender_name: string;
    sender_email: string;
    email_subject: string;
    email_template: string;
    template_mode: "simple" | "html";
    forgot_email_subject: string;
    forgot_email_template: string;
    forgot_template_mode: "simple" | "html";
}

export interface EvolutionSettings {
    enabled: boolean;
    url: string;
    api_key: string;
    version: string;
    instance: string;
    message_template: string;
    template_mode: "simple" | "html";
}

export interface YouTubeSettings {
    enabled: boolean;
    client_id: string;
    client_secret: string;
    connected: boolean;
    channel_name: string;
    channel_id: string;
}

export interface VTurbSettings {
    enabled: boolean;
    api_key: string;
    org_id: string;
}

export interface VTurbVideo {
    id: string;
    name: string;
    pitch_time: number;
    duration: number;
    created_at: string;
}

export interface ProxySettings {
    enabled: boolean;
    url: string;
}

export interface ChatwootSettings {
    enabled: boolean;
    base_url: string;
    account_id: string;
    inbox_id: string;
    api_key: string;
    embed_enabled: boolean;
    embed_script: string;
}

export interface AssemblyAISettings {
    enabled: boolean;
    api_key: string;
}

export interface CloudflareR2Settings {
    enabled: boolean;
    account_id: string;
    access_key_id: string;
    secret_access_key: string;
    bucket: string;
    custom_domain: string;
    api_token: string;
}

export interface CloudflareR2PresignResponse {
    success: boolean;
    upload_url: string;
    public_url: string;
    key: string;
    headers: Record<string, string>;
    expires_in: number;
    bucket: string;
    message?: string;
}

export interface CloudflareR2UnusedVideo {
    key: string;
    filename: string;
    size: number;
    last_modified: string | null;
    public_url: string | null;
}

export interface CloudflareR2UnusedResponse {
    success: boolean;
    bucket: string;
    total_objects: number;
    unused: CloudflareR2UnusedVideo[];
    unused_count: number;
    unused_size: number;
    message?: string;
}

export interface CloudflareR2CleanResponse {
    success: boolean;
    deleted_count: number;
    errors: string[];
    message?: string;
}

interface VTurbVideosResponse {
    success: boolean;
    videos: VTurbVideo[];
    message?: string;
}

export interface IntegrationsData {
    brevo: BrevoSettings;
    evolution: EvolutionSettings;
    youtube: YouTubeSettings;
    vturb: VTurbSettings;
    proxy: ProxySettings;
    chatwoot: ChatwootSettings;

    assemblyai: AssemblyAISettings;
    cloudflare_r2: CloudflareR2Settings;
}

interface ApiResponse {
    success: boolean;
    message: string;
}

interface DetectVersionResponse {
    success: boolean;
    version?: string;
    message?: string;
}

export interface EvolutionInstance {
    name: string;
    status: string;
    phone: string;
    token?: string;
}

interface FetchInstancesResponse {
    success: boolean;
    instances?: EvolutionInstance[];
    message?: string;
}

interface YouTubeAuthUrlResponse {
    success: boolean;
    auth_url?: string;
    message?: string;
}

interface YouTubeCallbackResponse {
    success: boolean;
    message: string;
    channel_name?: string;
    channel_id?: string;
}

interface YouTubeStatusResponse {
    connected: boolean;
    channel_name: string;
    channel_id: string;
}

/* ============================================
   INTEGRATIONS SERVICE
   ============================================ */

export const integrationsService = {
    /** Get all integrations */
    getAll: () =>
        apiClient.get<IntegrationsData>("/settings/integrations"),

    /** Update Brevo settings */
    updateBrevo: (data: Partial<BrevoSettings>) =>
        apiClient.post<ApiResponse>("/settings/brevo", data),

    /** Update Evolution API settings */
    updateEvolution: (data: Partial<EvolutionSettings>) =>
        apiClient.post<ApiResponse>("/settings/evolution", data),

    /** Detect Evolution API version */
    detectEvolutionVersion: (url: string, api_key: string) =>
        apiClient.post<DetectVersionResponse>("/settings/evolution/detect-version", { url, api_key }),

    /** Fetch available WhatsApp instances */
    fetchEvolutionInstances: (url: string, api_key: string, version?: string) =>
        apiClient.post<FetchInstancesResponse>("/settings/evolution/instances", { url, api_key, version }),

    /** Update YouTube settings */
    updateYouTube: (data: Partial<YouTubeSettings>) =>
        apiClient.post<ApiResponse>("/settings/youtube", data),

    /** Get YouTube OAuth URL */
    getYouTubeAuthUrl: (redirect_uri: string) =>
        apiClient.post<YouTubeAuthUrlResponse>("/youtube/auth-url", { redirect_uri }),

    /** Exchange YouTube auth code for tokens */
    youTubeCallback: (code: string, redirect_uri: string) =>
        apiClient.post<YouTubeCallbackResponse>("/youtube/callback", { code, redirect_uri }),

    /** Get YouTube connection status */
    getYouTubeStatus: () =>
        apiClient.get<YouTubeStatusResponse>("/youtube/status"),

    /** Disconnect YouTube channel */
    disconnectYouTube: () =>
        apiClient.post<ApiResponse>("/youtube/disconnect", {}),

    /** Update VTurb settings */
    updateVTurb: (data: Partial<VTurbSettings>) =>
        apiClient.post<ApiResponse>("/settings/vturb", data),

    /** Update Proxy settings */
    updateProxy: (data: Partial<ProxySettings>) =>
        apiClient.post<ApiResponse>("/settings/proxy", data),

    /** List VTurb videos via backend proxy */
    listVTurbVideos: (search?: string) =>
        apiClient.get<VTurbVideosResponse>(`/settings/vturb/videos${search ? `?q=${encodeURIComponent(search)}` : ""}`),

    /** Update Chatwoot settings */
    updateChatwoot: (data: Partial<ChatwootSettings>) =>
        apiClient.post<ApiResponse>("/settings/chatwoot", data),

    /** Get public Chatwoot embed config (for member area, no auth required) */
    getChatwootEmbed: () =>
        apiClient.get<{ embed_enabled: boolean; embed_script: string }>("/chatwoot/embed"),

    /** Update AssemblyAI settings */
    updateAssemblyAI: (data: Partial<AssemblyAISettings>) =>
        apiClient.post<ApiResponse>("/settings/assemblyai", data),

    /** Update Cloudflare R2 settings */
    updateCloudflareR2: (data: Partial<CloudflareR2Settings>) =>
        apiClient.post<ApiResponse>("/settings/cloudflare-r2", data),

    /** Test Cloudflare R2 credentials (HEAD bucket) */
    testCloudflareR2: (data: {
        account_id: string;
        access_key_id: string;
        secret_access_key: string;
        bucket: string;
    }) =>
        apiClient.post<ApiResponse>("/settings/cloudflare-r2/test", data),

    /** Request a presigned PUT URL for direct browser-to-R2 upload */
    presignCloudflareR2Upload: (filename: string, content_type: string) =>
        apiClient.post<CloudflareR2PresignResponse>("/settings/cloudflare-r2/presign", {
            filename,
            content_type,
        }),

    /** List unused videos in Cloudflare R2's videos/ folder */
    getUnusedCloudflareR2Videos: () =>
        apiClient.get<CloudflareR2UnusedResponse>("/settings/cloudflare-r2/unused"),

    /** Delete selected unused videos from Cloudflare R2 */
    cleanCloudflareR2Videos: (keys: string[]) =>
        apiClient.post<CloudflareR2CleanResponse>("/settings/cloudflare-r2/clean", { keys }),

};

