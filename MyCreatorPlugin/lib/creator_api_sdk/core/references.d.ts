export interface MediaReference {
    role: string;
    type: string;
    url?: string;
    file_id?: string;
    asset_id?: string;
}
export declare function toReferences(list: unknown): MediaReference[] | undefined;
export declare function isNonPublicHost(hostname: string): boolean;
export declare function isNonPublicUrl(value: string): boolean;
export declare function inlineReferences(references: MediaReference[] | undefined, signal?: AbortSignal): Promise<{
    references: MediaReference[] | undefined;
    inlined: number;
}>;
