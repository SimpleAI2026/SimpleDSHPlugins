import type { CreatorAdapter, MediaTask, ModelSpec, SDKChannel } from '../types.ts';
export declare const IMAGE_ID_HINTS: RegExp;
export declare function openAiImagesPath(baseUrl: string): string;
export declare function openAiModelsPath(baseUrl: string): string;
export declare function openAiCatalog(channel: SDKChannel): ModelSpec[];
export declare function createOpenAiAdapter(localTasks: Map<string, {
    task: MediaTask;
    channelId: string;
    at: number;
}>): CreatorAdapter;
