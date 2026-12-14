import type { CreatorAdapter, MediaTask } from '../types.ts';
export declare function createKlingAdapter(localTasks: Map<string, {
    task: MediaTask;
    channelId: string;
    at: number;
}>): CreatorAdapter;
