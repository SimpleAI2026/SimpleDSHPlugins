export type MediaKind = 'image' | 'video';
export type MediaScene = 'text' | 'reference' | 'first' | 'last' | 'pair' | 'mixed';
export type ImageRole = 'reference' | 'first_frame' | 'last_frame';
export type ReferenceCarrier = 'public_url' | 'data_url' | 'bytes' | 'provider_id';
interface ParameterRule {
    enum?: (string | number | boolean)[];
    default?: string | number | boolean;
    minimum?: number;
    maximum?: number;
}
export interface ImageLimits {
    acceptedMimeTypes?: readonly string[];
    maxBytes?: number;
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    minAspectRatio?: number;
    maxAspectRatio?: number;
}
export interface MediaContract {
    provider: string;
    docsUrl?: string;
    checkedOn?: string;
    route?: string;
    status: 'verified' | 'unverified' | 'requires_configuration';
    carrierStatus?: 'verified' | 'unverified';
    scenes?: MediaScene[];
    carriers: ReferenceCarrier[];
    pairCarriers?: ReferenceCarrier[];
    providerUri?: 'mm_file:' | 'asset:' | 'oss:' | 'gemini-files:';
    providerFileId?: boolean;
    permitAudioVideo?: boolean;
    maxImages?: number;
    maxBodyBytes?: number;
    image?: ImageLimits;
}
export interface CapabilityModel {
    id: string;
    type: string;
    channelId: string;
    provider?: string;
    driver?: string;
    parameters?: Record<string, ParameterRule>;
    references?: Array<{
        role?: string;
        type?: string;
        max_items?: number;
    }>;
    requiresAdvancedInput?: boolean;
    mediaContract?: MediaContract;
}
export interface MediaReferenceShape {
    role?: string;
    type?: string;
    url?: string;
    file_id?: string;
    asset_id?: string;
    stagedId?: string;
    sourceSubmissionId?: string;
}
export interface MediaIssue {
    code: string;
    key: string;
    count?: number;
    index?: number;
}
/** Shared source of evidence and input restrictions; the adapter still owns the wire representation. */
export declare function mediaContractFor(model: CapabilityModel, context?: {
    provider?: string;
    baseUrl?: string;
}): MediaContract;
export declare function sceneOf(references: readonly MediaReferenceShape[]): MediaScene;
export declare function referenceControls(model: CapabilityModel | null): {
    maxRefs: number;
    first: boolean;
    last: boolean;
    maxImages: number | undefined;
    image: ImageLimits | undefined;
    maxBodyBytes: number | undefined;
};
export declare function mediaInputIssue(model: CapabilityModel, references: readonly MediaReferenceShape[], { allowAdvanced }?: {
    allowAdvanced?: boolean;
}): MediaIssue | null;
export declare const MEDIA_CONTROLS: readonly ["aspectRatio", "resolution", "duration", "generateAudio"];
export type MediaControl = typeof MEDIA_CONTROLS[number];
type ParamValue = string | number | boolean;
export type MediaParameters = Partial<Record<MediaControl, ParamValue>>;
interface Control {
    field: string;
    options: ParamValue[];
    defaultValue?: ParamValue;
    fixed?: ParamValue;
    automatic?: boolean;
}
export declare function canonicalValue<T extends ParamValue>(values: readonly T[], value: unknown): T | undefined;
export declare function resolveMediaParameters(model: CapabilityModel | null, scene: MediaScene, desired: MediaParameters): {
    controls: Partial<Record<"aspectRatio" | "resolution" | "duration" | "generateAudio", Control>>;
    values: Partial<Record<"aspectRatio" | "resolution" | "duration" | "generateAudio", ParamValue>>;
    params: Record<string, ParamValue>;
};
export {};
