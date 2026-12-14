import type { MediaArtifact, MediaKind, MediaStatus, MediaTask } from '../types.ts';
export declare const PENDING_STATUSES: Set<string>;
export declare function normalizeStatus(value: unknown): MediaStatus;
export declare function createTask({ id, provider, channelId, model, type, status, artifacts, error, requestId, rawStatus, }: {
    id: string;
    provider: string;
    channelId: string;
    model: string;
    type: MediaKind;
    status?: MediaStatus | string;
    artifacts?: MediaArtifact[];
    error?: {
        code: string;
        message: string;
    } | null;
    requestId?: string | null;
    rawStatus?: string;
}): MediaTask;
export declare function artifactFromUrl({ index, kind, url, mimeType, fileId, filename, }: {
    index?: number;
    kind: MediaKind;
    url: string;
    mimeType?: string;
    fileId?: string;
    filename?: string;
}): MediaArtifact;
export declare function dataArtifact(data: string, kind: MediaKind, mimeType: string, index?: number): MediaArtifact;
export declare function requireTaskId(data: any, provider: string): string;
export declare function taskError(data: any, fallback: string): {
    code: string;
    message: string;
};
