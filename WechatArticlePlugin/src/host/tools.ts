import path from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { defineTool, type GenericCallView, type GenericResultView, type ToolResult } from '@deepseek-ai/dsh-tools';
import type { ExposedThemeId, ThemeParams } from '../shared/contracts.ts';
import { EXPOSED_THEMES, validateThemeId, validateThemeParams } from '../shared/themes.ts';
import type { WechatArticleConfig } from './config.ts';
import { WxError } from './errors.ts';
import { assertSymlinkFreeWithinRoot, isInsideAnyRoot, readMarkdownFile, writeNewFileCreateIfAbsent } from './fs-boundary.ts';
import { renderArticleOnHost } from './renderer.ts';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export const WRITE_TOOL_NAME = 'wechat_article_convert';

const genericOutputSchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    ok: { type: 'boolean', required: true },
  },
} as const;

function toJsonResult(value: Record<string, unknown>): { ok: boolean } & Record<string, JsonValue> {
  return JSON.parse(JSON.stringify(value)) as { ok: boolean } & Record<string, JsonValue>;
}

function renderJson(_args: unknown, value: unknown) {
  return [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }];
}

function presentCallView(title: string): GenericCallView {
  return { card: 'generic', kind: 'execute', title };
}

function presentResultView(title: string, result: ToolResult): GenericResultView {
  return { card: 'generic', title: result.isError ? `${title}（失败）` : title };
}

function sanitizeOutputFilename(raw: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._\u4e00-\u9fff-]/g, '-');
  if (!base || base === '.' || base === '..') return `wechat-article-${Date.now()}.html`;
  return base.toLowerCase().endsWith('.html') ? base : `${base}.html`;
}

export function registerWechatTools(ctx: Context, config: WechatArticleConfig): () => void {
  const disposers: Array<() => void> = [];
  const register = (tool: unknown) => {
    const toolsSvc = (ctx as unknown as { tools?: { register(t: unknown): () => void } }).tools;
    if (!toolsSvc || typeof toolsSvc.register !== 'function') return;
    disposers.push(toolsSvc.register(tool));
  };

  // Pre-execute approval gate: ONLY wechat_article_convert returns { kind: 'ask' }; check/themes/others call next()
  const disposeGate = (ctx as unknown as {
    on(event: 'tools/pre-execute', listener: (exec: { name: string; args?: Record<string, unknown> }, next: () => Promise<unknown>) => Promise<unknown>): () => void;
  }).on('tools/pre-execute', async (exec, next) => {
    if (exec.name !== WRITE_TOOL_NAME) {
      return next();
    }
    const outputFile = typeof exec.args?.outputFileName === 'string' ? exec.args.outputFileName : '(auto-named .html)';
    return {
      kind: 'ask' as const,
      reason: `WeChat Article tool "wechat_article_convert" will write a new HTML file ("${outputFile}"). Existing files are never overwritten.`,
      displayReason: {
        en: `Allow wechat_article_convert to write new HTML output file "${outputFile}"?`,
        'zh-CN': `是否允许 wechat_article_convert 生成新的公众号 HTML 文件「${outputFile}」？（不会覆盖已有文件）`,
      },
    };
  });
  disposers.push(disposeGate);

  const getLocalWorkdir = (exec: { host?: unknown; workingDirectory?: string }): string | null => {
    if (exec.host !== undefined && exec.host !== null) {
      throw new WxError('HOST_UNSUPPORTED', 'Remote execution host cannot map local WeChat Article paths');
    }
    if (typeof exec.workingDirectory === 'string' && exec.workingDirectory.trim()) {
      return path.resolve(exec.workingDirectory.trim());
    }
    return process.cwd();
  };

  const resolveInputMarkdown = async (
    args: Record<string, unknown>,
    exec: { host?: unknown; workingDirectory?: string },
  ): Promise<{ markdown: string; sourcePath?: string; imageBaseDir?: string }> => {
    const hasMarkdown = typeof args.markdown === 'string' && args.markdown.length > 0;
    const hasSourcePath = typeof args.sourcePath === 'string' && args.sourcePath.trim().length > 0;
    if (hasMarkdown === hasSourcePath) {
      throw new WxError('INVALID_INPUT', 'Provide exactly one of "markdown" or "sourcePath"');
    }
    if (hasMarkdown) {
      return { markdown: String(args.markdown) };
    }
    const workdir = getLocalWorkdir(exec);
    const allowedInputs = [workdir, ...config.inputDirs].filter((d): d is string => Boolean(d));
    const rawPath = String(args.sourcePath).trim();
    const resolved = path.isAbsolute(rawPath) ? rawPath : path.resolve(workdir!, rawPath);
    const contained = await isInsideAnyRoot(resolved, allowedInputs);
    if (!contained) {
      throw new WxError('PATH_OUTSIDE_SCOPE', 'sourcePath must be inside session workingDirectory or configured inputDirs');
    }
    const file = await readMarkdownFile(contained, config.maxSourceBytes);
    return {
      markdown: file.content,
      sourcePath: file.realPath,
      imageBaseDir: path.dirname(file.realPath),
    };
  };

  register(defineTool({
    name: 'wechat_article_themes',
    description: 'List available audited WeChat Official Account themes and supported theme parameters.',
    parameters: {},
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: () => presentCallView('查看公众号排版主题'),
    presentResult: (_args, result) => presentResultView('查看公众号排版主题', result),
    execute: async () => {
      return toJsonResult({
        ok: true,
        defaultTheme: config.defaultTheme,
        themes: EXPOSED_THEMES,
      });
    },
  }));

  register(defineTool({
    name: 'wechat_article_check',
    description: 'Parse and run compatibility diagnostics on a Markdown article for WeChat Official Account without writing any files.',
    parameters: {
      markdown: { type: 'string', description: 'Inline Markdown content (mutually exclusive with sourcePath)' },
      sourcePath: { type: 'string', description: 'Path to local Markdown file inside workingDirectory or inputDirs' },
      themeId: { type: 'string', description: 'Theme ID: default | orangeheart | lapis' },
      primaryColor: { type: 'string', description: 'Optional 6-digit hex primary color override (e.g. #4870ac)' },
      fontSize: { type: 'number', description: 'Optional font size in px (13-20)' },
      linkToFootnote: { type: 'boolean', description: 'Convert external links to footnotes (default true)' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`公众号排版检查${args?.sourcePath ? ` · ${String(args.sourcePath)}` : ''}`),
    presentResult: (_args, result) => presentResultView('公众号排版检查', result),
    execute: async (args, exec) => {
      const input = await resolveInputMarkdown(args, exec as { host?: unknown; workingDirectory?: string });
      const themeId = validateThemeId(typeof args.themeId === 'string' ? args.themeId : config.defaultTheme);
      const themeParams = validateThemeParams({
        primaryColor: typeof args.primaryColor === 'string' ? args.primaryColor : undefined,
        fontSize: typeof args.fontSize === 'number' ? args.fontSize : undefined,
      });
      const rendered = await renderArticleOnHost(
        {
          markdown: input.markdown,
          sourcePath: input.sourcePath,
          themeId,
          themeParams,
          linkToFootnote: typeof args.linkToFootnote === 'boolean' ? args.linkToFootnote : config.linkToFootnote,
        },
        config,
        { signal: exec.signal, authorizedImageBaseDir: input.imageBaseDir },
      );
      return toJsonResult({
        ok: true,
        title: rendered.title,
        sourcePath: input.sourcePath ?? null,
        themeId: rendered.themeId,
        diagramStatus: rendered.diagramStatus,
        selfContained: rendered.selfContained,
        diagnostics: rendered.diagnostics,
        assets: rendered.assets,
        compatProfileVersion: rendered.compatProfileVersion,
      });
    },
  }));

  register(defineTool({
    name: WRITE_TOOL_NAME,
    description: 'Convert Markdown into a WeChat-compatible HTML file (always writes a new file, never overwrites existing files, requires per-call user approval). Note: Mermaid diagrams require Client panel rendering and are returned as requires_client_render.',
    parameters: {
      markdown: { type: 'string', description: 'Inline Markdown content (mutually exclusive with sourcePath)' },
      sourcePath: { type: 'string', description: 'Path to local Markdown file inside workingDirectory or inputDirs' },
      themeId: { type: 'string', description: 'Theme ID: default | orangeheart | lapis' },
      primaryColor: { type: 'string', description: 'Optional 6-digit hex primary color override' },
      fontSize: { type: 'number', description: 'Optional font size in px (13-20)' },
      linkToFootnote: { type: 'boolean', description: 'Convert external links to footnotes (default true)' },
      outputFileName: { type: 'string', description: 'Optional output .html filename inside authorized output directory' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`转换为公众号 HTML${args?.outputFileName ? ` · ${String(args.outputFileName)}` : ''}`),
    presentResult: (_args, result) => presentResultView('转换为公众号 HTML', result),
    execute: async (args, exec) => {
      if (exec.signal.aborted) throw new WxError('CANCELLED', 'Cancelled');
      const workdir = getLocalWorkdir(exec as { host?: unknown; workingDirectory?: string });
      const input = await resolveInputMarkdown(args, exec as { host?: unknown; workingDirectory?: string });
      const themeId: ExposedThemeId = validateThemeId(typeof args.themeId === 'string' ? args.themeId : config.defaultTheme);
      const themeParams: ThemeParams = validateThemeParams({
        primaryColor: typeof args.primaryColor === 'string' ? args.primaryColor : undefined,
        fontSize: typeof args.fontSize === 'number' ? args.fontSize : undefined,
      });

      const rendered = await renderArticleOnHost(
        {
          markdown: input.markdown,
          sourcePath: input.sourcePath,
          themeId,
          themeParams,
          linkToFootnote: typeof args.linkToFootnote === 'boolean' ? args.linkToFootnote : config.linkToFootnote,
        },
        config,
        { signal: exec.signal, authorizedImageBaseDir: input.imageBaseDir },
      );

      if (exec.signal.aborted) throw new WxError('CANCELLED', 'Cancelled before writing output');

      const outRoot = config.outputDir
        ? path.resolve(config.outputDir)
        : path.join(workdir!, 'wechat-articles');

      const defaultName = input.sourcePath
        ? `${path.basename(input.sourcePath, path.extname(input.sourcePath))}-${Date.now()}.html`
        : `wechat-article-${Date.now()}.html`;
      const fileName = typeof args.outputFileName === 'string' && args.outputFileName.trim()
        ? sanitizeOutputFilename(args.outputFileName.trim())
        : defaultName;

      // Ensure output directory exists and verify symlink-free containment
      const fsMod = await import('node:fs/promises');
      await fsMod.mkdir(outRoot, { recursive: true });
      const safeOutPath = await assertSymlinkFreeWithinRoot(outRoot, fileName);

      const written = await writeNewFileCreateIfAbsent(safeOutPath, rendered.documentHtml);

      return toJsonResult({
        ok: true,
        outputPath: written.path,
        outputBytes: written.bytes,
        sourcePath: input.sourcePath ?? null,
        title: rendered.title,
        themeId: rendered.themeId,
        renderer: 'host',
        diagramStatus: rendered.diagramStatus,
        selfContained: rendered.selfContained,
        diagnostics: rendered.diagnostics,
        assets: rendered.assets,
        compatProfileVersion: rendered.compatProfileVersion,
        truncated: false,
      });
    },
  }));

  return () => {
    for (const d of disposers.splice(0)) {
      try { d(); } catch {}
    }
  };
}
