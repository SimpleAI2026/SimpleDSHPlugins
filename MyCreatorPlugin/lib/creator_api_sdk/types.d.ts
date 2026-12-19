import type { MediaContract } from './core/media-capabilities.ts';
export type ProviderId = 'minimax' | 'minimax-cn' | 'metaso' | 'volcengine' | 'aliyun' | 'kling' | 'zhipu' | 'vidu' | 'tencent' | 'baidu' | 'openai' | 'google' | 'siliconflow';
export type MediaKind = 'image' | 'video';
export type MediaStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type AuthScheme = 'bearer' | 'token' | 'google' | 'none';
export interface ModelSpec {
    id: string;
    channelId: string;
    channelName: string;
    driver: string;
    type: MediaKind;
    provider: string;
    sync: boolean;
    supportsCancel: boolean;
    parameters: Record<string, any>;
    references: Array<{
        role: string;
        type: string;
        max_items?: number;
    }>;
    providerOptions: Record<string, any> | null;
    requiresAdvancedInput?: boolean;
    mediaContract?: MediaContract;
}
export interface ConnectionProbeResult {
    provider: string;
    models: Array<{
        id: string;
        type: string;
    }>;
}
export interface ProviderPreset {
    id: ProviderId;
    provider: string;
    name: string;
    baseUrl: string;
    docsUrl: string;
    envVar: string;
    authScheme: AuthScheme;
    imageModel: string;
    videoModel: string;
    models: ModelSpec[];
    headers?: Record<string, string>;
}
export interface SDKChannel {
    id: string;
    name: string;
    driver: string;
    baseUrl: string;
    apiKey: string;
    models: string[];
    enabled: boolean;
    provider?: string;
    authScheme?: AuthScheme;
    headers?: Record<string, string>;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
}
export interface MediaArtifact {
    index: number;
    kind: MediaKind;
    mime_type: string;
    state: string;
    url: string;
    url_type: 'upstream' | 'inline' | 'local';
    expires_at: number | null;
    local_path?: string;
    file_id?: string;
    filename?: string;
}
export interface MediaTask {
    id: string;
    object: 'media.task';
    provider?: string;
    model: string;
    type: MediaKind;
    status: MediaStatus | string;
    progress: number;
    created_at: number;
    started_at?: number;
    finished_at: number | null;
    artifacts: MediaArtifact[];
    error: {
        code: string;
        message: string;
    } | null;
    billing?: unknown;
    request_id: string | null;
    channel_id: string;
    warnings?: Array<Record<string, unknown>>;
    queryError?: Record<string, unknown>;
    raw_status?: string;
    [key: string]: any;
}
export interface GenerateInput {
    model?: string;
    prompt: string;
    signal?: AbortSignal;
    waitSeconds?: number;
    idempotencyKey?: string;
    references?: unknown;
    providerOptions?: Record<string, any>;
    onDispatch?: () => void | Promise<void>;
    onAccepted?: (task: MediaTask) => void | Promise<void>;
    [key: string]: any;
}
export interface CreatorClientConfig {
    provider: ProviderId | string;
    apiKey: string;
    baseUrl?: string;
    timeoutMs?: number;
    pollIntervalMs?: number;
    fetch?: typeof fetch;
    headers?: Record<string, string>;
}
export interface RequestOptions {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    idempotencyKey?: string;
    timeoutMs?: number;
    retries?: number;
    signal?: AbortSignal;
    maxBodyBytes?: number;
    onDispatch?: () => void | Promise<void>;
}
export interface CreatorAdapter {
    catalog: (channel: SDKChannel) => ModelSpec[];
    generateImage?: (channel: SDKChannel, input: GenerateInput) => Promise<MediaTask>;
    generateVideo?: (channel: SDKChannel, input: GenerateInput) => Promise<MediaTask>;
    getTask?: (channel: SDKChannel, taskId: string, options?: {
        model?: string;
        type?: MediaKind;
        signal?: AbortSignal;
    }) => Promise<MediaTask>;
    cancelTask?: (channel: SDKChannel, taskId: string, options?: {
        model?: string;
        type?: MediaKind;
        signal?: AbortSignal;
    }) => Promise<MediaTask>;
    discoverModels?: (channel: SDKChannel, signal?: AbortSignal) => Promise<Array<{
        id: string;
        type: string;
    }>>;
    probeConnection?: (channel: SDKChannel, signal?: AbortSignal) => Promise<ConnectionProbeResult>;
}
export interface CreatorClient {
    readonly provider: ProviderId;
    readonly preset: ProviderPreset;
    listModels(options?: {
        type?: MediaKind;
        signal?: AbortSignal;
    }): ModelSpec[];
    discoverModels(options?: {
        signal?: AbortSignal;
    }): Promise<Array<{
        id: string;
        type: string;
    }>>;
    probeConnection(options?: {
        signal?: AbortSignal;
    }): Promise<ConnectionProbeResult>;
    validateGeneration?(kind: MediaKind, input: GenerateInput): void;
    generateImage(input: GenerateInput): Promise<MediaTask>;
    generateVideo(input: GenerateInput): Promise<MediaTask>;
    getTask(taskId: string, options?: {
        model?: string;
        type?: MediaKind;
        signal?: AbortSignal;
    }): Promise<MediaTask>;
    waitForTask(taskId: string, options?: {
        model?: string;
        type?: MediaKind;
        waitSeconds?: number;
        signal?: AbortSignal;
    }): Promise<MediaTask>;
    cancelTask(taskId: string, options?: {
        model?: string;
        type?: MediaKind;
        signal?: AbortSignal;
    }): Promise<MediaTask>;
}
