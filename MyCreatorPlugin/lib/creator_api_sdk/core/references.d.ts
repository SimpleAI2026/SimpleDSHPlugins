export interface MediaReference {
    role: string;
    type: string;
    url?: string;
    file_id?: string;
    asset_id?: string;
    mime_type?: string;
}
export declare function referenceError(code: string, message: string): Error & {
    code: string;
    submissionUnknown: boolean;
};
export declare function isNonPublicHost(hostname: string): boolean;
export declare function isNonPublicUrl(value: string): boolean;
/** Lexical validation for vendor-side public URI handling, never a Host network authorization. */
export declare function assertPublicReferenceUrl(value: string): URL;
export declare function parseImageDataUrl(value: string): {
    mimeType: string;
    base64: string;
    byteLength: number;
};
export declare function toReferences(list: unknown, signal?: AbortSignal): MediaReference[] | undefined;
export declare function inlineReferences(references: unknown, signal?: AbortSignal): Promise<{
    references: MediaReference[] | undefined;
    inlined: number;
}>;
