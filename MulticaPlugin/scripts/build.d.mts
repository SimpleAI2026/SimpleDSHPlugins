export interface BuildArtifacts {
  hostCode: string;
  clientCode: string;
  shared: Record<string, string>;
}

export const PLATFORM_EXTERNALS: string[];
export function mergeClientSources(options?: { upstreamRoot?: string; overlayRoot?: string; targetRoot?: string }): string;
export function buildArtifacts(options?: { write?: boolean }): Promise<BuildArtifacts>;
export function checkArtifacts(): Promise<void>;
