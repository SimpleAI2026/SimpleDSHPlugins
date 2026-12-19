import type { RequestOptions, SDKChannel } from '../types.ts';
export declare function messageOf(error: unknown): string;
export declare function redact(value: unknown, secret?: string): string;
export declare function abortableSleep(ms: number, signal?: AbortSignal): Promise<void>;
export declare function parseBody(text: string): Record<string, any> | null;
export declare function platformError(status: number, data: Record<string, any> | null, secret?: string): Error & {
    httpStatus: number;
    code: string | undefined;
    submissionUnknown: boolean;
};
export declare function compact(source: Record<string, unknown> | undefined | null): Record<string, any>;
export declare function trimBase(value: string): string;
export declare function request(channel: Pick<SDKChannel, 'name' | 'baseUrl' | 'apiKey'> & Partial<SDKChannel>, path: string, { method, body, headers: extraHeaders, idempotencyKey, timeoutMs, retries, signal, maxBodyBytes, onDispatch }?: RequestOptions): Promise<any>;
