import type { CreatorAdapter, MediaTask } from '../types.ts';
export declare function createVolcengineAdapter(localTasks: Map<string, {
    task: MediaTask;
    channelId: string;
    at: number;
}>): CreatorAdapter;
