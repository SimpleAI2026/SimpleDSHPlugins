import type { ProviderId, ProviderPreset } from './types.ts';
export declare const PROVIDER_PRESETS: Partial<Record<ProviderId, ProviderPreset>>;
export declare function getProviderPreset(id: string): ProviderPreset;
export declare function listProviderPresets(): ProviderPreset[];
