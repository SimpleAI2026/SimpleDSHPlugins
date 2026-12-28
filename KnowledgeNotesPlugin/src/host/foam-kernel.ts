import path from 'node:path';
import {
  AlwaysIncludeMatcher,
  FoamGraph,
  FoamTags,
  FoamWorkspace,
  MarkdownResourceProvider,
  URI,
  computeWikilinkRenameEdits,
  createMarkdownParser,
  searchWorkspace,
  type IDataStore,
  type Resource,
} from 'foam-core';
import MiniSearch from 'minisearch';
import type {
  BacklinkItem,
  NoteLinkRef,
  RenamePlanItem,
  SearchHit,
  TreeNode,
  VaultOverview,
} from '../shared/contracts.ts';
import { KbError } from './errors.ts';
import { VaultFs, normalizeRelativeLink } from './vault-fs.ts';

interface IndexedNoteMeta {
  relPath: string;
  uri: URI;
  title: string;
  content: string;
  lines: string[];
  tags: string[];
  headings: Array<{ level: number; text: string; line: number }>;
  links: NoteLinkRef[];
  frontmatterWarning?: string;
}

interface SearchDoc {
  id: string;
  title: string;
  path: string;
  body: string;
  tags: string;
}

const CJK_CHAR = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;

export function tokenizeForSearch(text: string): string[] {
  const tokens: string[] = [];
  const lower = text.toLowerCase();
  // Latin / numeric words
  const wordMatches = lower.match(/[a-z0-9_-]{2,}/g);
  if (wordMatches) tokens.push(...wordMatches);
  // CJK single chars + bigrams for Chinese substring search
  let cjkRun = '';
  const flushRun = () => {
    if (cjkRun.length === 0) return;
    if (cjkRun.length === 1) {
      tokens.push(cjkRun);
    } else {
      for (let i = 0; i < cjkRun.length - 1; i++) {
        tokens.push(cjkRun.slice(i, i + 2));
      }
    }
    cjkRun = '';
  };
  for (const ch of lower) {
    if (CJK_CHAR.test(ch)) {
      cjkRun += ch;
    } else {
      flushRun();
    }
  }
  flushRun();
  return tokens;
}

function stripCodeBlocksAndInlineCode(content: string): Array<{ line: number; text: string }> {
  const lines = content.split(/\r?\n/);
  const result: Array<{ line: number; text: string }> = [];
  let inFence = false;
  let fenceChar = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trimStart();
    if (!inFence && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      inFence = true;
      fenceChar = trimmed.slice(0, 3);
      continue;
    }
    if (inFence) {
      if (trimmed.startsWith(fenceChar)) inFence = false;
      continue;
    }
    // Strip inline code spans and HTML comments
    const stripped = line.replace(/`[^`]*`/g, '').replace(/<!--.*?-->/g, '');
    result.push({ line: i + 1, text: stripped });
  }
  return result;
}

function extractHeadings(content: string): Array<{ level: number; text: string; line: number }> {
  const headings: Array<{ level: number; text: string; line: number }> = [];
  for (const { line, text } of stripCodeBlocksAndInlineCode(content)) {
    const match = text.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (match) {
      headings.push({ level: match[1]!.length, text: match[2]!.trim(), line });
    }
  }
  return headings;
}

function extractRelativeMarkdownLinks(fromRelPath: string, content: string): Array<{
  raw: string;
  target: string;
  alias?: string;
  heading?: string;
  line: number;
  normalizedPath?: string;
}> {
  const found: Array<{ raw: string; target: string; alias?: string; heading?: string; line: number; normalizedPath?: string }> = [];
  // Match [label](target) but NOT ![alt](img)
  const linkRe = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const { line, text } of stripCodeBlocksAndInlineCode(content)) {
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(text)) !== null) {
      const label = m[1]!;
      const rawTarget = m[2]!;
      if (/^(?:https?:|mailto:|tel:|data:|javascript:|#)/i.test(rawTarget)) continue;
      const [pathPart, heading] = rawTarget.split('#');
      if (!pathPart || !pathPart.toLowerCase().endsWith('.md')) continue;
      let normalizedPath: string | undefined;
      try {
        normalizedPath = normalizeRelativeLink(fromRelPath, pathPart);
      } catch {
        normalizedPath = undefined;
      }
      found.push({
        raw: m[0],
        target: pathPart,
        alias: label,
        heading: heading || undefined,
        line,
        normalizedPath,
      });
    }
  }
  return found;
}

function extractTitle(relPath: string, content: string, resource?: Resource): string {
  const headings = extractHeadings(content);
  const h1 = headings.find((h) => h.level === 1);
  if (h1) return h1.text;
  if (resource?.title && resource.title.trim().length > 0) return resource.title.trim();
  return path.posix.basename(relPath, '.md');
}

export class VaultIndex {
  readonly vaultId: string;
  readonly vaultFs: VaultFs;
  revision = 0;
  private workspace: FoamWorkspace | null = null;
  private graph: FoamGraph | null = null;
  private foamTags: FoamTags | null = null;
  private miniSearch: MiniSearch<SearchDoc> | null = null;
  private notes = new Map<string, IndexedNoteMeta>();
  private abnormalFiles: Array<{ path: string; reason: string }> = [];
  private building: Promise<void> | null = null;
  private buildAbort: AbortController | null = null;
  private rootUri: URI | null = null;

  constructor(vaultId: string, vaultFs: VaultFs) {
    this.vaultId = vaultId;
    this.vaultFs = vaultFs;
  }

  isIndexed(): boolean {
    return this.workspace !== null && this.miniSearch !== null;
  }

  cancelBuild(): void {
    this.buildAbort?.abort();
    this.buildAbort = null;
  }

  dispose(): void {
    this.cancelBuild();
    this.workspace?.dispose?.();
    this.graph?.dispose?.();
    this.foamTags?.dispose?.();
    this.workspace = null;
    this.graph = null;
    this.foamTags = null;
    this.miniSearch = null;
    this.notes.clear();
    this.abnormalFiles = [];
  }

  async ensureIndexed(signal?: AbortSignal): Promise<void> {
    if (this.isIndexed()) return;
    if (!this.building) {
      this.building = this.rebuild(signal).finally(() => {
        this.building = null;
      });
    }
    if (!signal) {
      await this.building;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new KbError('CANCELLED', 'Index wait cancelled'));
        return;
      }
      const onAbort = () => reject(new KbError('CANCELLED', 'Index wait cancelled'));
      signal.addEventListener('abort', onAbort, { once: true });
      this.building!.then(
        () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  }

  async rebuild(externalSignal?: AbortSignal): Promise<void> {
    this.cancelBuild();
    const controller = new AbortController();
    this.buildAbort = controller;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const canonicalRoot = await this.vaultFs.ensureAvailable();
      const rootUri = URI.file(canonicalRoot);
      this.rootUri = rootUri;

      const scanned = await this.vaultFs.scanMarkdownFiles(controller.signal);
      if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');

      const validNotes = scanned.filter((e) => e.kind === 'note');
      const abnormal: Array<{ path: string; reason: string }> = scanned
        .filter((e) => e.kind === 'abnormal')
        .map((e) => ({ path: e.relPath, reason: e.reason ?? 'Abnormal file' }));

      const contentMap = new Map<string, string>();
      const uriMap = new Map<string, URI>();

      // Read notes with bounded concurrency (16, well below Foam's default 256)
      const CONCURRENCY = 16;
      for (let i = 0; i < validNotes.length; i += CONCURRENCY) {
        if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
        const batch = validNotes.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (entry) => {
            try {
              const read = await this.vaultFs.readNote(entry.relPath, controller.signal);
              contentMap.set(entry.relPath, read.content);
              uriMap.set(entry.relPath, URI.file(path.join(canonicalRoot, ...entry.relPath.split('/'))));
            } catch (err) {
              if (err instanceof KbError && err.code === 'CANCELLED') throw err;
              abnormal.push({
                path: entry.relPath,
                reason: err instanceof Error ? err.message : 'Unreadable file',
              });
            }
          }),
        );
      }

      if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');

      // Abort-aware read-only IDataStore backed by pre-validated vault content
      const uriToRel = new Map<string, string>();
      for (const [rel, u] of uriMap.entries()) uriToRel.set(u.toFsPath(), rel);

      const dataStore: IDataStore = {
        list: async () => {
          if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
          return [...uriMap.values()];
        },
        read: async (uri: URI) => {
          if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
          const rel = uriToRel.get(uri.toFsPath());
          return rel ? (contentMap.get(rel) ?? null) : null;
        },
        write: async () => {
          throw new KbError('INVALID_INPUT', 'Direct Foam IDataStore writes are disabled; use VaultFs versioned writes');
        },
        delete: async () => {
          throw new KbError('INVALID_INPUT', 'Direct Foam IDataStore deletes are disabled');
        },
        move: async () => {
          throw new KbError('INVALID_INPUT', 'Direct Foam IDataStore moves are disabled');
        },
        exists: async (uri: URI) => uriToRel.has(uri.toFsPath()),
      };

      const parser = createMarkdownParser([]);
      const provider = new MarkdownResourceProvider(dataStore, parser, ['.md']);
      const matcher = new AlwaysIncludeMatcher();

      const workspace = await FoamWorkspace.fromProviders([rootUri], [provider], dataStore, matcher, '.md', 16);
      if (controller.signal.aborted) {
        workspace.dispose();
        throw new KbError('CANCELLED', 'Index build cancelled');
      }

      const graph = await FoamGraph.fromWorkspaceInBatches(workspace, {
        batchSize: 50,
        pause: async () => {
          if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
          await new Promise((r) => setTimeout(r, 0));
        },
      });
      if (controller.signal.aborted) {
        graph.dispose();
        workspace.dispose();
        throw new KbError('CANCELLED', 'Index build cancelled');
      }

      const foamTags = FoamTags.fromWorkspace(workspace);

      // Build MiniSearch index + normalized note metadata with explicit disambiguation
      const miniSearch = new MiniSearch<SearchDoc>({
        fields: ['title', 'path', 'body', 'tags'],
        storeFields: ['title', 'path'],
        tokenize: tokenizeForSearch,
        searchOptions: {
          combineWith: 'AND',
          boost: { title: 4, tags: 2, path: 1.5, body: 1 },
          prefix: true,
        },
      });

      const nextNotes = new Map<string, IndexedNoteMeta>();
      const searchDocs: SearchDoc[] = [];

      const relByFsPath = new Map<string, string>();
      for (const [rel, u] of uriMap.entries()) relByFsPath.set(u.toFsPath(), rel);

      for (const [relPath, content] of contentMap.entries()) {
        if (controller.signal.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
        const uri = uriMap.get(relPath)!;
        const resource = workspace.find(uri);
        const title = extractTitle(relPath, content, resource ?? undefined);
        const headings = extractHeadings(content);
        const lines = content.split(/\r?\n/);

        // Tags from Foam resource (filtered to non-pure-numeric)
        const tagSet = new Set<string>();
        if (resource?.tags) {
          for (const t of resource.tags) {
            const label = t.label.trim();
            if (label && !/^\d+$/.test(label)) tagSet.add(label);
          }
        }
        const tags = [...tagSet].sort();

        // Links: Foam wikilinks (with explicit disambiguation!) + Markdown relative links
        const links: NoteLinkRef[] = [];
        if (resource?.links) {
          for (const link of resource.links) {
            if (link.type !== 'wikilink') continue;
            const rawText = link.rawText ?? '';
            // Parse [[target#heading|alias]]
            const inner = rawText.replace(/^\[\[/, '').replace(/\]\]$/, '');
            const [targetAndHeading, alias] = inner.split('|');
            const [rawTarget, heading] = (targetAndHeading ?? '').split('#');
            const target = (rawTarget ?? '').trim();
            if (!target) continue;

            const line = (link.range?.start?.line ?? 0) + 1;
            const resolved = this.resolveWikilinkTarget(workspace, relByFsPath, contentMap, target);
            links.push({
              raw: rawText,
              kind: 'wikilink',
              target,
              alias: alias?.trim() || undefined,
              heading: heading?.trim() || undefined,
              line,
              resolvedPath: resolved.resolvedPath,
              ambiguousCandidates: resolved.ambiguousCandidates,
              broken: !resolved.resolvedPath && !resolved.ambiguousCandidates,
            });
          }
        }

        // Relative Markdown links
        for (const mdLink of extractRelativeMarkdownLinks(relPath, content)) {
          const exists = mdLink.normalizedPath ? contentMap.has(mdLink.normalizedPath) : false;
          links.push({
            raw: mdLink.raw,
            kind: 'markdown',
            target: mdLink.target,
            alias: mdLink.alias,
            heading: mdLink.heading,
            line: mdLink.line,
            resolvedPath: exists ? mdLink.normalizedPath : undefined,
            broken: !exists,
          });
        }

        nextNotes.set(relPath, {
          relPath,
          uri,
          title,
          content,
          lines,
          tags,
          headings,
          links,
        });

        searchDocs.push({
          id: relPath,
          title,
          path: relPath,
          body: content,
          tags: tags.join(' '),
        });
      }

      miniSearch.addAll(searchDocs);

      // Swap atomically
      this.workspace?.dispose?.();
      this.graph?.dispose?.();
      this.foamTags?.dispose?.();
      this.workspace = workspace;
      this.graph = graph;
      this.foamTags = foamTags;
      this.miniSearch = miniSearch;
      this.notes = nextNotes;
      this.abnormalFiles = abnormal;
      this.revision += 1;
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (this.buildAbort === controller) this.buildAbort = null;
    }
  }

  private resolveWikilinkTarget(
    workspace: FoamWorkspace,
    relByFsPath: Map<string, string>,
    contentMap: Map<string, string>,
    target: string,
  ): { resolvedPath?: string; ambiguousCandidates?: string[] } {
    const clean = target.replace(/\.md$/i, '');
    if (clean.includes('/')) {
      const exactRel = `${clean}.md`;
      if (contentMap.has(exactRel)) return { resolvedPath: exactRel };
      const lower = exactRel.toLowerCase();
      const ciMatches = [...contentMap.keys()].filter((p) => p.toLowerCase() === lower);
      if (ciMatches.length === 1) return { resolvedPath: ciMatches[0] };
      if (ciMatches.length > 1) return { ambiguousCandidates: ciMatches.sort() };
      return {};
    }

    // Use Foam's listByIdentifier to detect ambiguity explicitly
    const foamMatches = workspace.listByIdentifier(clean);
    const matchedRels = new Set<string>();
    for (const r of foamMatches) {
      const rel = relByFsPath.get(r.uri.toFsPath());
      if (rel) matchedRels.add(rel);
    }

    // Also verify basename exact / case-insensitive matches across vault
    const exactBase: string[] = [];
    const ciBase: string[] = [];
    const cleanLower = clean.toLowerCase();
    for (const rel of contentMap.keys()) {
      const base = path.posix.basename(rel, '.md');
      if (base === clean) exactBase.push(rel);
      else if (base.toLowerCase() === cleanLower) ciBase.push(rel);
    }

    if (exactBase.length === 1) return { resolvedPath: exactBase[0] };
    if (exactBase.length > 1) return { ambiguousCandidates: exactBase.sort() };
    if (ciBase.length === 1) return { resolvedPath: ciBase[0] };
    if (ciBase.length > 1) return { ambiguousCandidates: ciBase.sort() };
    if (matchedRels.size === 1) return { resolvedPath: [...matchedRels][0] };
    if (matchedRels.size > 1) return { ambiguousCandidates: [...matchedRels].sort() };
    return {};
  }

  getNoteMeta(relPath: string): IndexedNoteMeta | undefined {
    return this.notes.get(relPath);
  }

  getTree(): TreeNode[] {
    const rootChildren: TreeNode[] = [];
    const folderMap = new Map<string, TreeNode>();

    const ensureFolder = (folderPath: string): TreeNode => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const node: TreeNode = {
        name: path.posix.basename(folderPath),
        path: folderPath,
        kind: 'folder',
        children: [],
      };
      folderMap.set(folderPath, node);
      const parent = path.posix.dirname(folderPath);
      if (parent === '.') {
        rootChildren.push(node);
      } else {
        ensureFolder(parent).children!.push(node);
      }
      return node;
    };

    const addLeaf = (relPath: string, kind: 'note' | 'abnormal', reason?: string) => {
      const leaf: TreeNode = {
        name: path.posix.basename(relPath),
        path: relPath,
        kind,
        reason,
      };
      const parent = path.posix.dirname(relPath);
      if (parent === '.') {
        rootChildren.push(leaf);
      } else {
        ensureFolder(parent).children!.push(leaf);
      }
    };

    for (const relPath of [...this.notes.keys()].sort()) addLeaf(relPath, 'note');
    for (const ab of this.abnormalFiles) addLeaf(ab.path, 'abnormal', ab.reason);

    const sortTree = (nodes: TreeNode[]) => {
      nodes.sort((a, b) => {
        if (a.kind === 'folder' && b.kind !== 'folder') return -1;
        if (a.kind !== 'folder' && b.kind === 'folder') return 1;
        return a.name.localeCompare(b.name);
      });
      for (const n of nodes) if (n.children) sortTree(n.children);
    };
    sortTree(rootChildren);
    return rootChildren;
  }

  getBacklinks(targetRelPath: string): BacklinkItem[] {
    const items: BacklinkItem[] = [];
    for (const note of this.notes.values()) {
      for (const link of note.links) {
        // Ambiguous links are excluded from authoritative backlinks
        if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) continue;
        if (link.resolvedPath === targetRelPath) {
          const lineText = note.lines[link.line - 1] ?? '';
          items.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            line: link.line,
            excerpt: lineText.trim().slice(0, 160),
            kind: link.kind,
          });
        }
      }
    }
    items.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath) || a.line - b.line);
    return items;
  }

  getOverview(): VaultOverview {
    let linkCount = 0;
    const tagCounts = new Map<string, number>();
    const hasLink = new Set<string>();
    const brokenLinks: VaultOverview['brokenLinks'] = [];

    for (const note of this.notes.values()) {
      for (const tag of note.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) continue;
        if (link.resolvedPath) {
          linkCount += 1;
          hasLink.add(note.relPath);
          hasLink.add(link.resolvedPath);
        } else if (link.broken) {
          brokenLinks.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            target: link.target,
            line: link.line,
            kind: link.kind,
          });
        }
      }
    }

    const orphanNotes = [...this.notes.values()]
      .filter((n) => !hasLink.has(n.relPath))
      .map((n) => ({ path: n.relPath, title: n.title }))
      .sort((a, b) => a.path.localeCompare(b.path));

    const tags = [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    brokenLinks.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath) || a.line - b.line);

    return {
      vaultId: this.vaultId,
      revision: this.revision,
      noteCount: this.notes.size,
      linkCount,
      tagCount: tags.length,
      tags,
      orphanNotes,
      brokenLinks,
      abnormalFiles: [...this.abnormalFiles],
    };
  }

  quickOpen(query: string, limit = 20): SearchHit[] {
    if (!this.workspace) return [];
    const trimmed = query.trim();
    if (!trimmed) {
      return [...this.notes.values()]
        .slice(0, limit)
        .map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }
    const matches = searchWorkspace(this.workspace, { query: trimmed, limit });
    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    for (const m of matches) {
      const fsPath = m.uri.toFsPath();
      const note = [...this.notes.values()].find((n) => n.uri.toFsPath() === fsPath);
      if (!note || seen.has(note.relPath)) continue;
      seen.add(note.relPath);
      hits.push({
        path: note.relPath,
        title: note.title,
        score: 1,
        matchedInTitle: note.title.toLowerCase().includes(trimmed.toLowerCase()),
        tags: note.tags,
      });
    }
    // Fallback substring match on title/path if Foam's search didn't catch CJK substrings
    if (hits.length < limit) {
      const lower = trimmed.toLowerCase();
      for (const n of this.notes.values()) {
        if (seen.has(n.relPath)) continue;
        if (n.title.toLowerCase().includes(lower) || n.relPath.toLowerCase().includes(lower)) {
          seen.add(n.relPath);
          hits.push({
            path: n.relPath,
            title: n.title,
            score: 0.5,
            matchedInTitle: n.title.toLowerCase().includes(lower),
            tags: n.tags,
          });
        }
        if (hits.length >= limit) break;
      }
    }
    return hits.slice(0, limit);
  }

  searchFullText(query: string, tagsFilter?: string[], limit = 30): SearchHit[] {
    const trimmed = query.trim();
    const requiredTags = (tagsFilter ?? []).map((t) => t.replace(/^#/, '').trim()).filter(Boolean);

    const matchesTags = (note: IndexedNoteMeta) =>
      requiredTags.every((t) => note.tags.includes(t));

    if (!trimmed) {
      return [...this.notes.values()]
        .filter(matchesTags)
        .sort((a, b) => a.relPath.localeCompare(b.relPath))
        .slice(0, limit)
        .map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }

    const candidates = new Map<string, number>();
    if (this.miniSearch) {
      for (const hit of this.miniSearch.search(trimmed)) {
        candidates.set(String(hit.id), hit.score);
      }
    }

    // Ensure exact substring hits (e.g. single CJK char or punctuation) are not missed
    const terms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    for (const note of this.notes.values()) {
      if (!matchesTags(note)) continue;
      const haystack = `${note.title}\n${note.relPath}\n${note.content}`.toLowerCase();
      if (terms.every((t) => haystack.includes(t)) && !candidates.has(note.relPath)) {
        candidates.set(note.relPath, 1);
      }
    }

    const hits: SearchHit[] = [];
    for (const [relPath, score] of candidates.entries()) {
      const note = this.notes.get(relPath);
      if (!note || !matchesTags(note)) continue;
      const lowerTitle = note.title.toLowerCase();
      const matchedInTitle = terms.every((t) => lowerTitle.includes(t));
      // Find first matching line number and excerpt in raw note text
      let line: number | undefined;
      let excerpt: string | undefined;
      for (let i = 0; i < note.lines.length; i++) {
        const lineText = note.lines[i]!;
        const lowerLine = lineText.toLowerCase();
        if (terms.some((t) => lowerLine.includes(t))) {
          line = i + 1;
          excerpt = lineText.trim().slice(0, 180);
          break;
        }
      }
      hits.push({
        path: note.relPath,
        title: note.title,
        score,
        matchedInTitle,
        tags: note.tags,
        line,
        excerpt,
      });
    }

    hits.sort((a, b) => {
      if (a.matchedInTitle !== b.matchedInTitle) return a.matchedInTitle ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.path.localeCompare(b.path);
    });
    return hits.slice(0, limit);
  }

  planRenameEdits(oldRelPath: string, newRelPath: string): {
    editsByFile: Map<string, { newContent: string; kind: 'wikilink' | 'markdown' | 'both'; editCount: number }>;
    plan: RenamePlanItem[];
    skippedAmbiguous: number;
  } {
    const editsByFile = new Map<string, { newContent: string; kind: 'wikilink' | 'markdown' | 'both'; editCount: number }>();
    let skippedAmbiguous = 0;

    if (!this.workspace || !this.graph || !this.rootUri) {
      return { editsByFile, plan: [], skippedAmbiguous: 0 };
    }

    const oldMeta = this.notes.get(oldRelPath);
    if (!oldMeta) return { editsByFile, plan: [], skippedAmbiguous: 0 };

    // Count ambiguous links targeting old basename so we never auto-rewrite ambiguous edges
    const oldBase = path.posix.basename(oldRelPath, '.md').toLowerCase();
    const ambiguousSources = new Set<string>();
    for (const note of this.notes.values()) {
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.some((c) => c === oldRelPath)) {
          skippedAmbiguous += 1;
          ambiguousSources.add(`${note.relPath}:${link.line}`);
        }
      }
    }

    // 1. Foam pure wikilink rename planner
    const newUri = URI.file(path.join(this.rootUri.toFsPath(), ...newRelPath.split('/')));
    const foamEdits = computeWikilinkRenameEdits(this.workspace, this.graph, oldMeta.uri, newUri);

    const perFileTextEdits = new Map<string, Array<{ startLine: number; startChar: number; endLine: number; endChar: number; newText: string }>>();
    for (const edit of foamEdits) {
      const sourceNote = [...this.notes.values()].find((n) => n.uri.toFsPath() === edit.uri.toFsPath());
      if (!sourceNote) continue;
      const line1 = edit.edit.range.start.line + 1;
      if (ambiguousSources.has(`${sourceNote.relPath}:${line1}`)) continue;
      const list = perFileTextEdits.get(sourceNote.relPath) ?? [];
      list.push({
        startLine: edit.edit.range.start.line,
        startChar: edit.edit.range.start.character,
        endLine: edit.edit.range.end.line,
        endChar: edit.edit.range.end.character,
        newText: edit.edit.newText,
      });
      perFileTextEdits.set(sourceNote.relPath, list);
    }

    // Apply wikilink edits per file
    for (const [sourcePath, list] of perFileTextEdits.entries()) {
      const note = this.notes.get(sourcePath);
      if (!note) continue;
      const lines = [...note.lines];
      // Sort descending so offsets remain valid
      list.sort((a, b) => b.startLine - a.startLine || b.startChar - a.startChar);
      for (const e of list) {
        if (e.startLine === e.endLine && lines[e.startLine] !== undefined) {
          const cur = lines[e.startLine]!;
          lines[e.startLine] = cur.slice(0, e.startChar) + e.newText + cur.slice(e.endChar);
        }
      }
      editsByFile.set(sourcePath, { newContent: lines.join('\n'), kind: 'wikilink', editCount: list.length });
    }

    // 2. Relative Markdown link rewrites (plugin-owned)
    for (const note of this.notes.values()) {
      if (note.relPath === oldRelPath) continue;
      const mdLinksToOld = note.links.filter((l) => l.kind === 'markdown' && l.resolvedPath === oldRelPath);
      if (mdLinksToOld.length === 0) continue;

      const existing = editsByFile.get(note.relPath);
      let updated = existing ? existing.newContent : note.content;
      const fromDir = path.posix.dirname(note.relPath);
      let nextRel = path.posix.relative(fromDir === '.' ? '' : fromDir, newRelPath);
      if (!nextRel.startsWith('.')) nextRel = `./${nextRel}`;

      let count = 0;
      for (const link of mdLinksToOld) {
        const suffix = link.heading ? `#${link.heading}` : '';
        const replacement = `[${link.alias ?? path.posix.basename(newRelPath, '.md')}](${nextRel}${suffix})`;
        if (updated.includes(link.raw)) {
          updated = updated.replace(link.raw, replacement);
          count += 1;
        }
      }
      if (count > 0) {
        editsByFile.set(note.relPath, {
          newContent: updated,
          kind: existing ? 'both' : 'markdown',
          editCount: (existing?.editCount ?? 0) + count,
        });
      }
    }

    // Unused variable guard
    void oldBase;

    const plan: RenamePlanItem[] = [...editsByFile.entries()]
      .map(([sourcePath, info]) => ({ sourcePath, editCount: info.editCount, kind: info.kind }))
      .sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));

    return { editsByFile, plan, skippedAmbiguous };
  }
}
