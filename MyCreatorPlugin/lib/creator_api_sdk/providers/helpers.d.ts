import type { GenerateInput, MediaArtifact, MediaKind, MediaTask, ModelSpec, SDKChannel } from '../types.ts';
export declare function modelDefinition(channel: SDKChannel, definition: Partial<ModelSpec> & {
    id: string;
    type: 'image' | 'video';
}): ModelSpec;
export declare function catalogFrom(channel: SDKChannel, definitions: Array<Partial<ModelSpec> & {
    id: string;
    type: 'image' | 'video';
}>): ModelSpec[];
export declare function prepareReferences(input: GenerateInput): Promise<{
    references: import("../core/references.ts").MediaReference[] | undefined;
    inlined: number;
}>;
export declare function referenceUrls(references: Array<{
    role?: string;
    type?: string;
    url?: string;
}> | undefined, role?: string): {
    role?: string;
    type?: string;
    url?: string;
}[];
export declare function acceptTask({ task, input, channel, localTasks, }: {
    task: MediaTask;
    input: GenerateInput;
    channel: SDKChannel;
    localTasks: Map<string, {
        task: MediaTask;
        channelId: string;
        at: number;
    }>;
}): Promise<MediaTask>;
export declare function completedTask({ id, channel, model, type, artifacts, requestId, warnings, }: {
    id: string;
    channel: SDKChannel;
    model: string;
    type: MediaKind;
    artifacts: MediaArtifact[];
    requestId?: string | null;
    warnings?: Array<Record<string, unknown>>;
}): MediaTask;
export declare function acceptedTask({ id, channel, model, type, }: {
    id: string;
    channel: SDKChannel;
    model: string;
    type: MediaKind;
}): MediaTask;
export declare function urlsToArtifacts(items: unknown, kind: MediaKind, mimeType?: string): MediaArtifact[];
