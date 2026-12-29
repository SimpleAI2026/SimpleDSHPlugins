import type { Context } from '@deepseek-ai/cordis';
import { defineTool, type GenericCallView, type GenericResultView, type ToolResult } from '@deepseek-ai/dsh-tools';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
import type { TreeNode } from '../shared/contracts.ts';
import type { KnowledgeService } from './service.ts';

export const WRITE_TOOL_NAMES = new Set(['kb_create', 'kb_append', 'kb_update']);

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

function flattenTree(nodes: TreeNode[], prefix = '', maxDepth = 3, depth = 0, out: Array<{ path: string; kind: string }> = []) {
  for (const node of nodes) {
    if (prefix && !node.path.startsWith(prefix) && !prefix.startsWith(node.path)) continue;
    if (!prefix || node.path.startsWith(prefix)) {
      out.push({ path: node.path, kind: node.kind });
    }
    if (node.children && depth < maxDepth) {
      flattenTree(node.children, prefix, maxDepth, depth + 1, out);
    }
    if (out.length >= 200) break;
  }
  return out;
}

export function registerKnowledgeTools(ctx: Context, service: KnowledgeService): () => void {
  const disposers: Array<() => void> = [];
  const register = (tool: unknown) => {
    const toolsSvc = (ctx as unknown as { tools?: { register(t: unknown): () => void } }).tools;
    if (!toolsSvc || typeof toolsSvc.register !== 'function') return;
    disposers.push(toolsSvc.register(tool));
  };

  // Pre-execute approval gate: ONLY the 3 write tools return { kind: 'ask' }; all others delegate via next()
  const disposeGate = (ctx as unknown as {
    on(event: 'tools/pre-execute', listener: (exec: { name: string; args?: Record<string, unknown> }, next: () => Promise<unknown>) => Promise<unknown>): () => void;
  }).on('tools/pre-execute', async (exec, next) => {
    if (!WRITE_TOOL_NAMES.has(exec.name)) {
      return next();
    }
    const targetPath = typeof exec.args?.path === 'string' ? exec.args.path : '(unknown)';
    const vaultId = typeof exec.args?.vaultId === 'string' ? exec.args.vaultId : '(default)';
    return {
      kind: 'ask' as const,
      reason: `Notes write tool "${exec.name}" wants to modify "${targetPath}" in vault "${vaultId}".`,
      displayReason: {
        en: `Allow ${exec.name} to write "${targetPath}" in vault "${vaultId}"?`,
        'zh-CN': `是否允许 ${exec.name} 写入知识库「${vaultId}」中的笔记「${targetPath}」？`,
      },
    };
  });
  disposers.push(disposeGate);

  const resolveVaultId = async (requested?: unknown): Promise<string> => {
    await service.ready();
    const { vaults, preferences } = await service.listVaults();
    if (typeof requested === 'string' && requested.trim()) {
      const found = vaults.find((v) => v.id === requested.trim());
      if (!found) throw new Error(`Vault not found: ${requested}`);
      return found.id;
    }
    if (preferences.activeVaultId) return preferences.activeVaultId;
    if (vaults[0]) return vaults[0].id;
    throw new Error('No knowledge vault is registered. Add a vault in the Notes panel first.');
  };

  register(defineTool({
    name: 'kb_list',
    description: 'List notes and folders inside a registered local Notes vault. Never accepts absolute paths.',
    parameters: {
      vaultId: { type: 'string', description: 'Registered vault ID (optional; defaults to active vault)' },
      directory: { type: 'string', description: 'Optional vault-relative folder prefix' },
      maxDepth: { type: 'number', description: 'Max folder depth (default 3)' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`知识库列出笔记${args?.directory ? ` · ${String(args.directory)}` : ''}`),
    presentResult: (_args, result) => presentResultView('知识库列出笔记', result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { tree, revision } = await service.getTree(vaultId, exec.signal, { fullMetadata: true });
      const prefix = typeof args.directory === 'string' ? args.directory.replace(/^\/+|\/+$/g, '') : '';
      const maxDepth = typeof args.maxDepth === 'number' ? Math.min(Math.max(1, args.maxDepth), 10) : 3;
      const entries = flattenTree(tree, prefix, maxDepth);
      return toJsonResult({ ok: true, vaultId, revision, count: entries.length, truncated: entries.length >= 200, entries });
    },
  }));

  register(defineTool({
    name: 'kb_search',
    description: 'Full-text and tag search across notes in a registered Notes vault.',
    parameters: {
      vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
      query: { type: 'string', description: 'Search query (optional if tags provided)' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Optional tag filter' },
      limit: { type: 'number', description: 'Max hits (default 20, max 50)' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`知识库搜索 · ${String(args?.query ?? '')}`),
    presentResult: (_args, result) => presentResultView('知识库搜索', result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const query = typeof args.query === 'string' ? args.query : '';
      const tags = Array.isArray(args.tags) ? args.tags.filter((t): t is string => typeof t === 'string') : undefined;
      const limit = typeof args.limit === 'number' ? Math.min(Math.max(1, args.limit), 50) : 20;
      const { hits, revision } = await service.search(vaultId, query, tags, limit, exec.signal);
      return toJsonResult({ ok: true, vaultId, revision, count: hits.length, hits });
    },
  }));

  register(defineTool({
    name: 'kb_read',
    description: 'Read a Markdown note from a registered vault, returning its content, version token, headings, tags, and links.',
    parameters: {
      vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
      path: { type: 'string', required: true, description: 'Vault-relative path to the note (e.g. notes/intro.md)' },
      startLine: { type: 'number', description: 'Optional 1-based start line' },
      endLine: { type: 'number', description: 'Optional 1-based end line' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`读取笔记 · ${String(args?.path ?? '')}`),
    presentResult: (_args, result) => presentResultView('读取笔记', result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { note, revision } = await service.readNote(vaultId, String(args.path ?? ''), exec.signal);
      let content = note.content;
      const lines = content.split(/\r?\n/);
      const start = typeof args.startLine === 'number' ? Math.max(1, Math.floor(args.startLine)) : 1;
      const end = typeof args.endLine === 'number' ? Math.min(lines.length, Math.floor(args.endLine)) : lines.length;
      if (start > 1 || end < lines.length) {
        content = lines.slice(start - 1, end).join('\n');
      }
      return toJsonResult({
        ok: true,
        vaultId,
        revision,
        path: note.path,
        title: note.title,
        version: note.version,
        totalLines: lines.length,
        tags: note.tags,
        headings: note.headings,
        content,
      });
    },
  }));

  register(defineTool({
    name: 'kb_backlinks',
    description: 'List resolved backlinks pointing to a note inside a registered vault.',
    parameters: {
      vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
      path: { type: 'string', required: true, description: 'Vault-relative path to the target note' },
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`查看反向链接 · ${String(args?.path ?? '')}`),
    presentResult: (_args, result) => presentResultView('查看反向链接', result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { items, revision } = await service.backlinks(vaultId, String(args.path ?? ''), exec.signal);
      return toJsonResult({ ok: true, vaultId, revision, path: String(args.path ?? ''), count: items.length, backlinks: items });
    },
  }));

  if (service.config.agentWriteEnabled) {
    register(defineTool({
      name: 'kb_create',
      description: 'Create a new Markdown note in a registered vault (never overwrites existing notes). Requires per-call user approval.',
      parameters: {
        vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
        path: { type: 'string', required: true, description: 'Vault-relative path for the new note' },
        content: { type: 'string', required: true, description: 'Markdown content of the new note' },
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`新建笔记 · ${String(args?.path ?? '')}`),
      presentResult: (_args, result) => presentResultView('新建笔记', result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error('Cancelled');
        const vaultId = await resolveVaultId(args.vaultId);
        const res = await service.createNote(vaultId, String(args.path ?? ''), String(args.content ?? ''));
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      },
    }));

    register(defineTool({
      name: 'kb_append',
      description: 'Append Markdown text to an existing note using expectedVersion to prevent overwriting external edits. Requires per-call user approval.',
      parameters: {
        vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
        path: { type: 'string', required: true, description: 'Vault-relative note path' },
        appendText: { type: 'string', required: true, description: 'Markdown text to append' },
        expectedVersion: { type: 'string', required: true, description: 'Version token obtained from kb_read' },
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`追加笔记 · ${String(args?.path ?? '')}`),
      presentResult: (_args, result) => presentResultView('追加笔记', result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error('Cancelled');
        const vaultId = await resolveVaultId(args.vaultId);
        const targetPath = String(args.path ?? '');
        const expectedVersion = String(args.expectedVersion ?? '');
        const { note } = await service.readNote(vaultId, targetPath, exec.signal);
        if (note.version !== expectedVersion) {
          throw new Error(`STALE_VERSION: note changed externally (expected ${expectedVersion}, current ${note.version}). Call kb_read first.`);
        }
        const sep = note.content.length > 0 && !note.content.endsWith('\n') ? '\n' : '';
        const nextContent = `${note.content}${sep}${String(args.appendText ?? '')}`;
        const res = await service.saveNote(vaultId, targetPath, nextContent, expectedVersion);
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      },
    }));

    register(defineTool({
      name: 'kb_update',
      description: 'Replace content of an existing note using expectedVersion from kb_read to prevent silent overwrites. Requires per-call user approval.',
      parameters: {
        vaultId: { type: 'string', description: 'Registered vault ID (optional)' },
        path: { type: 'string', required: true, description: 'Vault-relative note path' },
        content: { type: 'string', required: true, description: 'Full replacement Markdown content' },
        expectedVersion: { type: 'string', required: true, description: 'Version token obtained from kb_read' },
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`更新笔记 · ${String(args?.path ?? '')}`),
      presentResult: (_args, result) => presentResultView('更新笔记', result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error('Cancelled');
        const vaultId = await resolveVaultId(args.vaultId);
        const res = await service.saveNote(
          vaultId,
          String(args.path ?? ''),
          String(args.content ?? ''),
          String(args.expectedVersion ?? ''),
        );
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      },
    }));
  }

  return () => {
    for (const d of disposers.splice(0)) {
      try { d(); } catch {}
    }
  };
}
