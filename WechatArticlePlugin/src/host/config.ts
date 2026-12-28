import Schema from '@deepseek-ai/schemastery';
import type { ExposedThemeId } from '../shared/contracts.ts';
import { EXPOSED_THEME_IDS } from '../shared/themes.ts';

export interface WechatArticleConfig {
  defaultTheme: ExposedThemeId;
  outputDir: string;
  inputDirs: string[];
  linkToFootnote: boolean;
  maxSourceBytes: number;
  maxOutputBytes: number;
  maxDiagramBlocks: number;
  maxDiagramSourceBytes: number;
  maxSvgBytes: number;
  maxImageBytes: number;
  maxImagePixels: number;
  diagramScale: number;
}

export const DEFAULT_CONFIG: WechatArticleConfig = {
  defaultTheme: 'default',
  outputDir: '',
  inputDirs: [],
  linkToFootnote: true,
  maxSourceBytes: 512 * 1024,
  maxOutputBytes: 16 * 1024 * 1024,
  maxDiagramBlocks: 20,
  maxDiagramSourceBytes: 64 * 1024,
  maxSvgBytes: 2 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
  maxImagePixels: 25_000_000,
  diagramScale: 2,
};

export const Config = Schema.object({
  defaultTheme: Schema.union(['default', 'orangeheart', 'lapis']).default(DEFAULT_CONFIG.defaultTheme),
  outputDir: Schema.string().default(DEFAULT_CONFIG.outputDir),
  inputDirs: Schema.array(Schema.string()).default([]),
  linkToFootnote: Schema.boolean().default(DEFAULT_CONFIG.linkToFootnote),
  maxSourceBytes: Schema.number().min(1024).max(16 * 1024 * 1024).default(DEFAULT_CONFIG.maxSourceBytes),
  maxOutputBytes: Schema.number().min(4096).max(64 * 1024 * 1024).default(DEFAULT_CONFIG.maxOutputBytes),
  maxDiagramBlocks: Schema.number().min(1).max(100).default(DEFAULT_CONFIG.maxDiagramBlocks),
  maxDiagramSourceBytes: Schema.number().min(1024).max(1024 * 1024).default(DEFAULT_CONFIG.maxDiagramSourceBytes),
  maxSvgBytes: Schema.number().min(4096).max(16 * 1024 * 1024).default(DEFAULT_CONFIG.maxSvgBytes),
  maxImageBytes: Schema.number().min(4096).max(32 * 1024 * 1024).default(DEFAULT_CONFIG.maxImageBytes),
  maxImagePixels: Schema.number().min(10000).max(100_000_000).default(DEFAULT_CONFIG.maxImagePixels),
  diagramScale: Schema.number().min(1).max(4).default(DEFAULT_CONFIG.diagramScale),
});

export function normalizeConfig(raw?: Partial<WechatArticleConfig>): WechatArticleConfig {
  const defaultTheme = (raw?.defaultTheme ?? DEFAULT_CONFIG.defaultTheme) as string;
  if (!EXPOSED_THEME_IDS.has(defaultTheme)) {
    throw new Error(`config.defaultTheme must be one of ${[...EXPOSED_THEME_IDS].join(', ')}`);
  }
  const merged: WechatArticleConfig = {
    defaultTheme: defaultTheme as ExposedThemeId,
    outputDir: typeof raw?.outputDir === 'string' ? raw.outputDir.trim() : '',
    inputDirs: Array.isArray(raw?.inputDirs) ? raw.inputDirs.filter((d): d is string => typeof d === 'string' && d.trim().length > 0) : [],
    linkToFootnote: typeof raw?.linkToFootnote === 'boolean' ? raw.linkToFootnote : DEFAULT_CONFIG.linkToFootnote,
    maxSourceBytes: typeof raw?.maxSourceBytes === 'number' ? raw.maxSourceBytes : DEFAULT_CONFIG.maxSourceBytes,
    maxOutputBytes: typeof raw?.maxOutputBytes === 'number' ? raw.maxOutputBytes : DEFAULT_CONFIG.maxOutputBytes,
    maxDiagramBlocks: typeof raw?.maxDiagramBlocks === 'number' ? raw.maxDiagramBlocks : DEFAULT_CONFIG.maxDiagramBlocks,
    maxDiagramSourceBytes: typeof raw?.maxDiagramSourceBytes === 'number' ? raw.maxDiagramSourceBytes : DEFAULT_CONFIG.maxDiagramSourceBytes,
    maxSvgBytes: typeof raw?.maxSvgBytes === 'number' ? raw.maxSvgBytes : DEFAULT_CONFIG.maxSvgBytes,
    maxImageBytes: typeof raw?.maxImageBytes === 'number' ? raw.maxImageBytes : DEFAULT_CONFIG.maxImageBytes,
    maxImagePixels: typeof raw?.maxImagePixels === 'number' ? raw.maxImagePixels : DEFAULT_CONFIG.maxImagePixels,
    diagramScale: typeof raw?.diagramScale === 'number' ? raw.diagramScale : DEFAULT_CONFIG.diagramScale,
  };
  if (merged.maxSourceBytes < 1024 || merged.maxOutputBytes < 4096) {
    throw new Error('config.maxSourceBytes / maxOutputBytes out of allowed bounds');
  }
  return merged;
}
