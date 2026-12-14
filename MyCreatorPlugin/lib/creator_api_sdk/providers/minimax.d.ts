import type { ConnectionProbeResult, SDKChannel as NormalizedChannel, ModelSpec } from '../types.ts';
export declare const MINIMAX_CN_BASE = "https://api.minimaxi.com";
export declare const MINIMAX_GLOBAL_BASE = "https://api.minimax.io";
export declare const MINIMAX_IMAGE_MODELS: {
    id: string;
    type: string;
    parameters: {
        aspect_ratio: {
            enum: string[];
            default: string;
        };
        resolution: {
            enum: string[];
            default: string;
        };
    };
    references: {
        role: string;
        type: string;
        max_items: number;
    }[];
}[];
/** MiniMax-H3-Image：/v1/images/generations 与 /v1/images/edits */
export declare const MINIMAX_H3_IMAGE_MODELS: {
    id: string;
    type: string;
    parameters: {
        aspect_ratio: {
            enum: string[];
            default: string;
        };
        resolution: {
            enum: string[];
            default: string;
        };
    };
    references: {
        role: string;
        type: string;
        max_items: number;
    }[];
}[];
/** MiniMax-H3 视频：/v2/video_generation 与 /v2/query/video_generation/{task_id} */
export declare const MINIMAX_H3_VIDEO_MODELS: {
    id: string;
    type: string;
    parameters: {
        aspect_ratio: {
            enum: string[];
            default: string;
        };
        resolution: {
            enum: string[];
            default: string | undefined;
        };
        duration: {
            enum: number[];
            default: number | undefined;
        };
        generate_audio: {
            default: boolean;
        };
    };
    references: {
        role: string;
        type: string;
        max_items: number;
    }[];
}[];
export declare const MINIMAX_VIDEO_MODELS: {
    id: string;
    type: string;
    parameters: {
        aspect_ratio: {
            enum: string[];
            default: string;
        };
        resolution: {
            enum: string[];
            default: string;
        };
        duration: {
            enum: number[];
            default: number;
        };
    };
    references: {
        role: string;
        type: string;
        max_items: number;
    }[];
}[];
export declare function minimaxCatalog(channel: NormalizedChannel): ModelSpec[];
export declare function probeMiniMaxConnection(channel: NormalizedChannel, signal?: AbortSignal): Promise<ConnectionProbeResult>;
export declare function createMiniMaxDriver({ request, settle, localTasks, }: {
    request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
    settle: (task: any, waitSeconds: number, channel: NormalizedChannel, signal?: AbortSignal) => Promise<any>;
    localTasks: Map<string, {
        task: any;
        channelId: string;
        at: number;
    }>;
}): {
    generateImage: (channel: NormalizedChannel, input: any) => Promise<{
        inlined?: number | undefined;
        id: string;
        object: string;
        model: any;
        type: string;
        status: string;
        progress: number;
        created_at: number;
        finished_at: number;
        artifacts: any[];
        error: null;
        billing: null;
        request_id: any;
        channel_id: string;
    }>;
    generateVideo: (channel: NormalizedChannel, input: any) => Promise<any>;
    queryVideoTask: (channel: NormalizedChannel, taskId: string, signal?: AbortSignal) => Promise<{
        id: string;
        object: string;
        model: any;
        type: string;
        status: string;
        progress: number;
        created_at: number;
        finished_at: number | null;
        artifacts: any[];
        error: {
            code: string;
            message: string;
        } | null;
        billing: null;
        request_id: string;
        channel_id: string;
    }>;
};
