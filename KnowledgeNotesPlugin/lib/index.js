// Generated from src/host/index.ts. Do not edit; run npm run build.

// src/host/config.ts
import Schema from "@deepseek-ai/schemastery";
var DEFAULT_IGNORE_GLOBS = [
  ".foam/**",
  ".obsidian/**",
  ".git/**",
  "node_modules/**"
];
var DEFAULT_CONFIG = {
  agentWriteEnabled: true,
  ignoreGlobs: [...DEFAULT_IGNORE_GLOBS],
  maxNoteBytes: 2 * 1024 * 1024,
  autoSaveDelayMs: 800,
  pollIntervalMs: 1500,
  persistentIndexCache: true,
  graphPrelayoutEnabled: true,
  graphPrelayoutTimeoutMs: 15e3
};
var Config = Schema.object({
  agentWriteEnabled: Schema.boolean().default(DEFAULT_CONFIG.agentWriteEnabled).description("Register Agent write tools (still requires per-call DSH user approval)"),
  ignoreGlobs: Schema.array(Schema.string()).default([...DEFAULT_IGNORE_GLOBS]).description("Glob patterns excluded from vault tree and indexing"),
  maxNoteBytes: Schema.number().min(1024).max(64 * 1024 * 1024).default(DEFAULT_CONFIG.maxNoteBytes).description("Maximum note size in bytes for indexing and editing"),
  autoSaveDelayMs: Schema.number().min(200).max(3e4).default(DEFAULT_CONFIG.autoSaveDelayMs).description("Debounce delay in ms before auto-saving notes"),
  pollIntervalMs: Schema.number().min(500).max(6e4).default(DEFAULT_CONFIG.pollIntervalMs).description("Revision polling interval in ms while panel is focused"),
  persistentIndexCache: Schema.boolean().default(DEFAULT_CONFIG.persistentIndexCache).description("Persist derived index snapshot and graph layout cache under .foam/cache"),
  graphPrelayoutEnabled: Schema.boolean().default(DEFAULT_CONFIG.graphPrelayoutEnabled).description("Precompute full graph layout in a background Worker thread"),
  graphPrelayoutTimeoutMs: Schema.number().min(1e3).max(6e4).default(DEFAULT_CONFIG.graphPrelayoutTimeoutMs).description("Timeout in ms before falling back to chunked main-thread graph layout")
});
function normalizeConfig(raw) {
  const merged = {
    agentWriteEnabled: typeof raw?.agentWriteEnabled === "boolean" ? raw.agentWriteEnabled : DEFAULT_CONFIG.agentWriteEnabled,
    ignoreGlobs: Array.isArray(raw?.ignoreGlobs) ? raw.ignoreGlobs.filter((g) => typeof g === "string" && g.trim().length > 0) : [...DEFAULT_IGNORE_GLOBS],
    maxNoteBytes: typeof raw?.maxNoteBytes === "number" && Number.isFinite(raw.maxNoteBytes) ? raw.maxNoteBytes : DEFAULT_CONFIG.maxNoteBytes,
    autoSaveDelayMs: typeof raw?.autoSaveDelayMs === "number" && Number.isFinite(raw.autoSaveDelayMs) ? raw.autoSaveDelayMs : DEFAULT_CONFIG.autoSaveDelayMs,
    pollIntervalMs: typeof raw?.pollIntervalMs === "number" && Number.isFinite(raw.pollIntervalMs) ? raw.pollIntervalMs : DEFAULT_CONFIG.pollIntervalMs,
    persistentIndexCache: raw?.persistentIndexCache !== void 0 ? raw.persistentIndexCache : DEFAULT_CONFIG.persistentIndexCache,
    graphPrelayoutEnabled: raw?.graphPrelayoutEnabled !== void 0 ? raw.graphPrelayoutEnabled : DEFAULT_CONFIG.graphPrelayoutEnabled,
    graphPrelayoutTimeoutMs: raw?.graphPrelayoutTimeoutMs !== void 0 ? raw.graphPrelayoutTimeoutMs : DEFAULT_CONFIG.graphPrelayoutTimeoutMs
  };
  if (typeof merged.persistentIndexCache !== "boolean") {
    throw new Error("config.persistentIndexCache must be a boolean (true or false)");
  }
  if (typeof merged.graphPrelayoutEnabled !== "boolean") {
    throw new Error("config.graphPrelayoutEnabled must be a boolean (true or false)");
  }
  if (typeof merged.graphPrelayoutTimeoutMs !== "number" || !Number.isFinite(merged.graphPrelayoutTimeoutMs) || merged.graphPrelayoutTimeoutMs < 1e3 || merged.graphPrelayoutTimeoutMs > 6e4) {
    throw new Error("config.graphPrelayoutTimeoutMs must be a number between 1000 and 60000 (ms)");
  }
  if (merged.maxNoteBytes < 1024 || merged.maxNoteBytes > 64 * 1024 * 1024) {
    throw new Error("config.maxNoteBytes must be between 1024 and 67108864");
  }
  if (merged.autoSaveDelayMs < 200 || merged.autoSaveDelayMs > 3e4) {
    throw new Error("config.autoSaveDelayMs must be between 200 and 30000");
  }
  if (merged.pollIntervalMs < 500 || merged.pollIntervalMs > 6e4) {
    throw new Error("config.pollIntervalMs must be between 500 and 60000");
  }
  for (const mandatory of DEFAULT_IGNORE_GLOBS) {
    if (!merged.ignoreGlobs.includes(mandatory)) merged.ignoreGlobs.push(mandatory);
  }
  return merged;
}

// src/shared/contracts.ts
var API_PATH = "/api/knowledge-notes";
var CONTRACT_VERSION = 2;

// src/host/errors.ts
var KbError = class extends Error {
  code;
  details;
  constructor(code, message, details) {
    super(message);
    this.name = "KbError";
    this.code = code;
    this.details = details;
  }
  toEnvelope() {
    return this.details ? { code: this.code, message: this.message, details: this.details } : { code: this.code, message: this.message };
  }
};
function toErrorEnvelope(cause) {
  if (cause instanceof KbError) return cause.toEnvelope();
  if (cause instanceof Error && cause.name === "AbortError") {
    return { code: "CANCELLED", message: "Operation was cancelled" };
  }
  return {
    code: "INTERNAL_ERROR",
    message: cause instanceof Error ? cause.message : "Unexpected error"
  };
}

// src/host/routes.ts
function jsonResponse(body, status = 200) {
  return jsonTextResponse(JSON.stringify(body), status);
}
function jsonTextResponse(text, status = 200) {
  return new Response(text, {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}
function createApiHandler(service) {
  const treeBodyCache = /* @__PURE__ */ new Map();
  const graphBodyCache = /* @__PURE__ */ new Map();
  return async (request) => {
    let req;
    try {
      req = await request.json();
      if (!req || typeof req !== "object" || typeof req.action !== "string") {
        throw new KbError("INVALID_INPUT", "Malformed JSON request");
      }
      if (req.contractVersion !== CONTRACT_VERSION) {
        throw new KbError("INVALID_INPUT", `Unsupported contractVersion: ${String(req.contractVersion)}`);
      }
    } catch (cause) {
      return jsonResponse({ ok: false, error: toErrorEnvelope(cause) }, 400);
    }
    const p = req.payload ?? {};
    const vaultId = typeof req.vaultId === "string" ? req.vaultId : typeof p.vaultId === "string" ? p.vaultId : void 0;
    const requireVaultId = () => {
      if (!vaultId) throw new KbError("INVALID_INPUT", "vaultId is required");
      return vaultId;
    };
    try {
      if (req.action !== "directory.pick") await service.ready();
      switch (req.action) {
        case "vault.list": {
          const result = await service.listVaults();
          return jsonResponse({ ok: true, result });
        }
        case "directory.pick": {
          const result = await service.pickDirectory(request.signal);
          return jsonResponse({ ok: true, result });
        }
        case "vault.add": {
          const result = await service.addVault(String(p.rootPath ?? ""), typeof p.name === "string" ? p.name : void 0);
          return jsonResponse({ ok: true, vaultId: result.id, revision: result.revision, result });
        }
        case "vault.remove": {
          const vid = requireVaultId();
          const result = await service.removeVault(vid);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case "vault.select": {
          const vid = requireVaultId();
          const result = await service.selectVault(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "preference.set": {
          const result = await service.setPreferences(p);
          return jsonResponse({ ok: true, result });
        }
        case "tree.list": {
          const vid = requireVaultId();
          const result = await service.getTree(vid, request.signal);
          const hit = treeBodyCache.get(vid);
          if (hit && hit.revision === result.revision) return jsonTextResponse(hit.text);
          const text = JSON.stringify({ ok: true, vaultId: vid, revision: result.revision, result });
          if (treeBodyCache.size > 16) treeBodyCache.clear();
          treeBodyCache.set(vid, { revision: result.revision, text });
          return jsonTextResponse(text);
        }
        case "graph.get": {
          const vid = requireVaultId();
          const result = await service.graph(vid, request.signal);
          const hit = graphBodyCache.get(vid);
          if (hit && hit.revision === result.revision) return jsonTextResponse(hit.text);
          const text = JSON.stringify({ ok: true, vaultId: vid, revision: result.revision, result: result.graph });
          if (graphBodyCache.size > 16) graphBodyCache.clear();
          graphBodyCache.set(vid, { revision: result.revision, text });
          return jsonTextResponse(text);
        }
        case "index.status": {
          const vid = requireVaultId();
          const result = await service.indexStatus(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "tags.list": {
          const vid = requireVaultId();
          const out = await service.listTags(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: out.revision, result: out.tags });
        }
        case "note.stat": {
          const vid = requireVaultId();
          const result = await service.statNote(vid, String(p.path ?? ""), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case "graph.local": {
          const vid = requireVaultId();
          const depth = typeof p.depth === "number" ? p.depth : 1;
          const result = await service.localGraph(vid, String(p.path ?? ""), depth, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case "graph.layout": {
          const vid = requireVaultId();
          const result = await service.graphLayout(vid, p.force === true, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.graphRevision, result });
        }
        case "note.resolveLink": {
          const vid = requireVaultId();
          const targets = Array.isArray(p.targets) ? p.targets.filter((t) => typeof t === "string") : [];
          const result = await service.resolveLinkTargets(vid, targets, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case "folder.create": {
          const vid = requireVaultId();
          const result = await service.createFolder(vid, String(p.path ?? ""));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "index.refresh": {
          const vid = requireVaultId();
          const result = await service.refreshIndex(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "note.read": {
          const vid = requireVaultId();
          const result = await service.readNote(vid, String(p.path ?? ""), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.note });
        }
        case "note.create": {
          const vid = requireVaultId();
          const result = await service.createNote(vid, String(p.path ?? ""), typeof p.content === "string" ? p.content : "");
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "note.save": {
          const vid = requireVaultId();
          const result = await service.saveNote(vid, String(p.path ?? ""), String(p.content ?? ""), String(p.expectedVersion ?? ""));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "note.rename":
        case "note.move": {
          const vid = requireVaultId();
          const result = await service.renameOrMoveNote(
            vid,
            String(p.oldPath ?? ""),
            String(p.newPath ?? ""),
            p.updateLinks !== false
          );
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.result });
        }
        case "note.delete": {
          const vid = requireVaultId();
          const result = await service.deleteNote(vid, String(p.path ?? ""));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.manifest });
        }
        case "trash.list": {
          const vid = requireVaultId();
          const result = await service.listTrash(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.items });
        }
        case "trash.restore": {
          const vid = requireVaultId();
          const result = await service.restoreTrash(
            vid,
            String(p.trashId ?? ""),
            typeof p.targetPath === "string" ? p.targetPath : void 0
          );
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case "note.search": {
          const vid = requireVaultId();
          const tags = Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === "string") : void 0;
          const limit = typeof p.limit === "number" ? Math.min(Math.max(1, p.limit), 100) : 30;
          const result = await service.search(vid, String(p.query ?? ""), tags, limit, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.hits });
        }
        case "note.quickOpen": {
          const vid = requireVaultId();
          const limit = typeof p.limit === "number" ? Math.min(Math.max(1, p.limit), 50) : 20;
          const result = await service.quickOpen(vid, String(p.query ?? ""), limit, request.signal, p.forCompletion === true);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.hits });
        }
        case "note.backlinks": {
          const vid = requireVaultId();
          const result = await service.backlinks(vid, String(p.path ?? ""), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.items });
        }
        case "overview.get": {
          const vid = requireVaultId();
          const result = await service.overview(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.overview });
        }
        case "asset.read": {
          const vid = requireVaultId();
          const result = await service.readAsset(vid, String(p.path ?? ""));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        default:
          throw new KbError("INVALID_INPUT", `Unknown action: ${String(req.action)}`);
      }
    } catch (cause) {
      const env = toErrorEnvelope(cause);
      const status = env.code === "NOT_FOUND" || env.code === "VAULT_NOT_FOUND" ? 404 : env.code === "STALE_VERSION" || env.code === "NAME_CONFLICT" ? 409 : env.code === "PATH_OUTSIDE_VAULT" || env.code === "SYMLINK_FORBIDDEN" ? 403 : env.code === "INVALID_INPUT" ? 400 : env.code === "STORAGE_UNAVAILABLE" ? 503 : 500;
      return jsonResponse({ ok: false, vaultId, error: env }, status);
    }
  };
}
function registerKnowledgeRoutes(ctx, service) {
  const handler = createApiHandler(service);
  let disposeRoute = null;
  const install = (scope) => {
    if (disposeRoute) return;
    const connection = scope.get("connection");
    if (!connection || typeof connection.fetch?.register !== "function") return;
    disposeRoute = connection.fetch.register({
      path: API_PATH,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: handler
    });
  };
  install(ctx);
  ctx.inject(["connection"], (scope) => install(scope));
  return {
    async dispose() {
      const remove = disposeRoute;
      disposeRoute = null;
      if (remove) await remove();
    }
  };
}

// src/host/service.ts
import { randomUUID as randomUUID4 } from "node:crypto";
import path6 from "node:path";

// src/host/foam-kernel.ts
import { watch } from "node:fs";
import path3 from "node:path";
import { URI, createMarkdownParser } from "foam-core";
import MiniSearch from "minisearch";

// ../libs/graph/model.ts
var compareCodeUnit = (a2, b) => a2 < b ? -1 : a2 > b ? 1 : 0;
function buildGraph(input) {
  const realMap = /* @__PURE__ */ new Map();
  for (const node of input.nodes) {
    if (!node || typeof node.id !== "string" || node.id.length === 0 || realMap.has(node.id)) continue;
    realMap.set(node.id, {
      id: node.id,
      label: node.label,
      group: node.group ?? "",
      tags: [...new Set(node.tags ?? [])].filter((t) => typeof t === "string" && t.length > 0).sort(compareCodeUnit),
      missing: false
    });
  }
  const placeholders = /* @__PURE__ */ new Map();
  const edgeMap = /* @__PURE__ */ new Map();
  for (const link2 of input.links) {
    if (!link2 || link2.ambiguous || !realMap.has(link2.source)) continue;
    let targetId = "";
    if (typeof link2.target === "string" && link2.target.length > 0) {
      targetId = link2.target;
    } else if (link2.placeholder && typeof link2.placeholder.id === "string" && link2.placeholder.id.length > 0) {
      const p = link2.placeholder;
      targetId = p.id;
      if (!realMap.has(targetId) && !placeholders.has(targetId)) {
        placeholders.set(targetId, {
          id: targetId,
          label: p.label,
          group: p.group ?? "",
          tags: [],
          missing: true,
          ...p.path !== void 0 ? { path: p.path } : {}
        });
      }
    } else {
      continue;
    }
    if (targetId === link2.source) continue;
    const key = `${link2.source}\0${targetId}`;
    if (!edgeMap.has(key)) edgeMap.set(key, { source: link2.source, target: targetId });
  }
  const nodes = [...realMap.values(), ...placeholders.values()].sort((a2, b) => compareCodeUnit(a2.id, b.id));
  const allIds = new Set(nodes.map((n) => n.id));
  const edges = [...edgeMap.values()].filter((e) => allIds.has(e.source) && allIds.has(e.target)).sort((a2, b) => compareCodeUnit(a2.source, b.source) || compareCodeUnit(a2.target, b.target));
  return { nodes, edges };
}
var groupColorCollator = new Intl.Collator();

// src/host/note-metadata.ts
import path2 from "node:path";

// src/host/vault-fs.ts
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
function statToFileSig(st) {
  return [st.size, st.mtimeMs, st.ctimeMs, st.ino];
}
function sameFileSig(a2, b) {
  return Boolean(a2 && b && a2[0] === b[0] && a2[1] === b[1] && a2[2] === b[2] && a2[3] === b[3]);
}
var scanCollator = new Intl.Collator();
var compareNames = (a2, b) => scanCollator.compare(a2, b);
var DIR_SCAN_CONCURRENCY = 64;
var STAT_BATCH = 32;
async function mapWithConcurrency(items, concurrency, worker) {
  let cursor = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const index2 = cursor++;
        if (index2 >= items.length) return;
        await worker(items[index2], index2);
      }
    })
  );
}
var utf8Decoder = new TextDecoder("utf-8", { fatal: true });
function validateVaultRelativePath(relPath) {
  if (typeof relPath !== "string" || relPath.length === 0) {
    throw new KbError("INVALID_INPUT", "Relative path must be a non-empty string");
  }
  if (/[\u0000-\u001f\u007f]/.test(relPath)) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Path contains control characters or NUL bytes");
  }
  if (relPath.includes("\\") || /%2e|%2f|%5c/i.test(relPath)) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Path contains forbidden separator or encoded traversal");
  }
  if (relPath.startsWith("/") || /^[a-zA-Z]:/.test(relPath)) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Absolute paths are not allowed");
  }
  const segments = relPath.split("/");
  for (const seg of segments) {
    if (seg.length === 0 || seg === "." || seg === "..") {
      throw new KbError("PATH_OUTSIDE_VAULT", `Invalid path segment in "${relPath}"`);
    }
  }
  return segments.join("/");
}
function normalizeRelativeLink(fromNoteRelPath, rawTarget) {
  if (typeof rawTarget !== "string" || rawTarget.trim().length === 0) {
    throw new KbError("INVALID_INPUT", "Empty link target");
  }
  const cleaned = rawTarget.trim().split("#")[0].split("?")[0];
  if (/[\u0000-\u001f\u007f]/.test(cleaned) || cleaned.includes("\\")) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Invalid characters in relative link");
  }
  if (cleaned.startsWith("/") || /^[a-zA-Z]:/.test(cleaned)) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Absolute links are outside vault scope");
  }
  const fromDir = path.posix.dirname(fromNoteRelPath);
  const joined = path.posix.normalize(fromDir === "." ? cleaned : path.posix.join(fromDir, cleaned));
  if (joined === "." || joined === ".." || joined.startsWith("../") || joined.startsWith("/")) {
    throw new KbError("PATH_OUTSIDE_VAULT", "Relative link escapes vault root");
  }
  return validateVaultRelativePath(joined);
}
function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "(?:.*/)?").replace(/\*\*/g, ".*").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]");
  return new RegExp(`^${escaped}$`);
}
function computeContentVersion(stat, content) {
  const hash = createHash("sha256").update(content).digest("hex").slice(0, 16);
  return `v1:${Math.floor(stat.mtimeMs)}:${stat.size}:${stat.ino ?? 0}:${hash}`;
}
var VaultFs = class {
  rootPath;
  canonicalRoot = null;
  dshResolvedRoot = null;
  dshFs;
  ignoreMatchers;
  maxNoteBytes;
  constructor(options) {
    this.rootPath = path.resolve(options.rootPath);
    this.dshFs = options.dshFs;
    this.ignoreMatchers = options.ignoreGlobs.map(globToRegExp);
    this.maxNoteBytes = options.maxNoteBytes;
  }
  isIgnored(relPath) {
    const normalized = relPath.replace(/^\/+/, "");
    if (normalized === ".foam" || normalized.startsWith(".foam/") || normalized === ".obsidian" || normalized.startsWith(".obsidian/") || normalized === ".git" || normalized.startsWith(".git/") || normalized === "node_modules" || normalized.startsWith("node_modules/")) {
      return true;
    }
    return this.ignoreMatchers.some((re) => re.test(normalized));
  }
  async ensureAvailable() {
    try {
      await fs.lstat(this.rootPath);
      const real = await fs.realpath(this.rootPath);
      const realStat = await fs.stat(real);
      if (!realStat.isDirectory()) {
        throw new KbError("VAULT_UNAVAILABLE", "Vault root is not a directory");
      }
      this.canonicalRoot = real;
      return real;
    } catch (cause) {
      if (cause instanceof KbError) throw cause;
      throw new KbError("VAULT_UNAVAILABLE", "Vault directory is unavailable or cannot be accessed");
    }
  }
  async getCanonicalRoot() {
    return this.canonicalRoot ?? this.ensureAvailable();
  }
  async statFileSig(relPath) {
    try {
      const clean = validateVaultRelativePath(relPath);
      const abs = path.join(await this.getCanonicalRoot(), ...clean.split("/"));
      const st = await fs.lstat(abs);
      if (!st.isFile() || st.isSymbolicLink()) return null;
      return statToFileSig(st);
    } catch {
      return null;
    }
  }
  isInsideCanonicalRoot(canonicalRoot, candidate) {
    const rel = path.relative(canonicalRoot, candidate);
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  }
  async resolveContainedPath(relPath, options = {}) {
    const cleanRel = validateVaultRelativePath(relPath);
    if (!options.allowTrash && (cleanRel === ".foam" || cleanRel.startsWith(".foam/"))) {
      throw new KbError("PATH_OUTSIDE_VAULT", "Access to internal .foam directory is restricted");
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const segments = cleanRel.split("/");
    let current = canonicalRoot;
    for (let i = 0; i < segments.length; i++) {
      current = path.join(current, segments[i]);
      try {
        const st = await fs.lstat(current);
        if (st.isSymbolicLink()) {
          throw new KbError("SYMLINK_FORBIDDEN", `Symbolic links are not allowed: ${cleanRel}`);
        }
      } catch (err) {
        if (err instanceof KbError) throw err;
        const code = err?.code;
        if (code === "ENOENT") {
          if (!options.forWrite) break;
          current = path.join(canonicalRoot, ...segments);
          break;
        }
        throw err;
      }
    }
    const finalTarget = path.resolve(canonicalRoot, ...segments);
    if (!this.isInsideCanonicalRoot(canonicalRoot, finalTarget)) {
      throw new KbError("PATH_OUTSIDE_VAULT", "Resolved path escapes vault root");
    }
    if (this.dshFs?.resolve && this.dshFs?.contains) {
      this.dshResolvedRoot ??= await this.dshFs.resolve(canonicalRoot);
      const rRoot = this.dshResolvedRoot;
      const rTarget = await this.dshFs.resolve(finalTarget);
      const ok = await this.dshFs.contains(rRoot, rTarget);
      if (!ok) {
        throw new KbError("PATH_OUTSIDE_VAULT", "DSH fs boundary check rejected path");
      }
    }
    try {
      const realTarget = await fs.realpath(finalTarget);
      if (!this.isInsideCanonicalRoot(canonicalRoot, realTarget)) {
        throw new KbError("PATH_OUTSIDE_VAULT", "Canonical path escapes vault root");
      }
      return realTarget;
    } catch (err) {
      if (err instanceof KbError) throw err;
      if (err?.code === "ENOENT") {
        return finalTarget;
      }
      throw err;
    }
  }
  /** 返回磁盘真实大小写的库内相对路径；文件不存在时返回校验后的原相对路径。 */
  async canonicalExistingRelPath(relPath, options = {}) {
    const canonicalRoot = await this.getCanonicalRoot();
    const resolved = await this.resolveContainedPath(relPath, { forWrite: options.forWrite ?? false });
    const rel = path.relative(canonicalRoot, resolved).split(path.sep).join("/");
    if (!rel || rel.startsWith("..")) throw new KbError("PATH_OUTSIDE_VAULT", "Resolved path escapes vault root");
    return validateVaultRelativePath(rel);
  }
  async readNote(relPath, signal) {
    if (signal?.aborted) throw new KbError("CANCELLED", "Read cancelled");
    const absPath = await this.resolveContainedPath(relPath, { forWrite: false });
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) throw new KbError("CANCELLED", "Read cancelled");
      let st1;
      try {
        st1 = await fs.lstat(absPath);
      } catch (err) {
        if (err?.code === "ENOENT") {
          throw new KbError("NOT_FOUND", `Note not found: ${relPath}`);
        }
        throw err;
      }
      if (st1.isSymbolicLink()) {
        throw new KbError("SYMLINK_FORBIDDEN", `Symbolic links are not allowed: ${relPath}`);
      }
      if (!st1.isFile()) {
        throw new KbError("INVALID_INPUT", `Path is not a file: ${relPath}`);
      }
      if (st1.size > this.maxNoteBytes) {
        throw new KbError("FILE_TOO_LARGE", `File exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`, { sizeBytes: st1.size, maxNoteBytes: this.maxNoteBytes });
      }
      const bytes = await fs.readFile(absPath);
      const st2 = await fs.lstat(absPath);
      if (st1.mtimeMs === st2.mtimeMs && st1.size === st2.size && st1.ino === st2.ino) {
        if (bytes.includes(0)) {
          throw new KbError("UNSUPPORTED_ENCODING", "File contains NUL bytes and cannot be edited as UTF-8 Markdown");
        }
        let content;
        try {
          content = utf8Decoder.decode(bytes);
        } catch {
          throw new KbError("UNSUPPORTED_ENCODING", "File is not valid UTF-8");
        }
        return {
          content,
          version: computeContentVersion(st2, bytes),
          sizeBytes: bytes.byteLength
        };
      }
    }
    throw new KbError("STALE_VERSION", "File changed concurrently during read; please retry");
  }
  async readAssetBytes(relPath, maxBytes = 10 * 1024 * 1024) {
    const absPath = await this.resolveContainedPath(relPath, { forWrite: false });
    const st = await fs.lstat(absPath);
    if (st.isSymbolicLink()) throw new KbError("SYMLINK_FORBIDDEN", "Symlink asset forbidden");
    if (!st.isFile()) throw new KbError("NOT_FOUND", "Asset not found");
    if (st.size > maxBytes) throw new KbError("FILE_TOO_LARGE", `Asset exceeds ${maxBytes} bytes`);
    const bytes = await fs.readFile(absPath);
    const ext = path.extname(relPath).toLowerCase();
    const mimeMap = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".bmp": "image/bmp",
      ".svg": "image/svg+xml",
      ".pdf": "application/pdf"
    };
    return { bytes: new Uint8Array(bytes), mimeType: mimeMap[ext] ?? "application/octet-stream" };
  }
  async createNote(relPath, content) {
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    const bytes = Buffer.from(content, "utf8");
    if (bytes.byteLength > this.maxNoteBytes) {
      throw new KbError("FILE_TOO_LARGE", `Note exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`);
    }
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    try {
      const handle = await fs.open(absPath, "wx");
      try {
        await handle.writeFile(bytes);
      } finally {
        await handle.close();
      }
    } catch (err) {
      if (err?.code === "EEXIST") {
        throw new KbError("NAME_CONFLICT", `Note already exists: ${relPath}`);
      }
      throw err;
    }
    const st = await fs.lstat(absPath);
    return { version: computeContentVersion(st, bytes), sizeBytes: bytes.byteLength };
  }
  async replaceNoteIfVersion(relPath, content, expectedVersion) {
    if (!expectedVersion) {
      throw new KbError("INVALID_INPUT", "expectedVersion is required for updates");
    }
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    const bytes = Buffer.from(content, "utf8");
    if (bytes.byteLength > this.maxNoteBytes) {
      throw new KbError("FILE_TOO_LARGE", `Note exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`);
    }
    const current = await this.readNote(relPath);
    if (current.version !== expectedVersion) {
      throw new KbError("STALE_VERSION", "Note was modified externally since it was last read", {
        expectedVersion,
        currentVersion: current.version,
        diskContent: current.content
      });
    }
    const dir = path.dirname(absPath);
    const tmpPath = path.join(dir, `.kb-tmp-${process.pid}-${randomUUID()}`);
    try {
      await fs.writeFile(tmpPath, bytes, { flag: "wx" });
      const check = await this.readNote(relPath);
      if (check.version !== expectedVersion) {
        await fs.rm(tmpPath, { force: true });
        throw new KbError("STALE_VERSION", "Note was modified externally before commit", {
          expectedVersion,
          currentVersion: check.version,
          diskContent: check.content
        });
      }
      await fs.rename(tmpPath, absPath);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => {
      });
      throw err;
    }
    const st = await fs.lstat(absPath);
    return { version: computeContentVersion(st, bytes), sizeBytes: bytes.byteLength };
  }
  async createFolder(relPath) {
    if (this.isIgnored(relPath)) {
      throw new KbError("INVALID_INPUT", `Folder is ignored by this vault: ${relPath}`);
    }
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    try {
      await fs.lstat(absPath);
      throw new KbError("NAME_CONFLICT", `Already exists: ${relPath}`);
    } catch (err) {
      if (err instanceof KbError) throw err;
      if (err?.code !== "ENOENT") throw err;
    }
    await fs.mkdir(absPath, { recursive: true });
  }
  async movePath(oldRelPath, newRelPath) {
    const oldAbs = await this.resolveContainedPath(oldRelPath, { forWrite: true });
    const newAbs = await this.resolveContainedPath(newRelPath, { forWrite: true });
    try {
      await fs.lstat(newAbs);
      throw new KbError("NAME_CONFLICT", `Target already exists: ${newRelPath}`);
    } catch (err) {
      if (err instanceof KbError) throw err;
      if (err?.code !== "ENOENT") throw err;
    }
    await fs.mkdir(path.dirname(newAbs), { recursive: true });
    await fs.rename(oldAbs, newAbs);
  }
  async moveToTrash(relPath) {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    let st;
    try {
      st = await fs.lstat(absPath);
    } catch (err) {
      if (err?.code === "ENOENT") {
        throw new KbError("NOT_FOUND", `Not found: ${relPath}`);
      }
      throw err;
    }
    if (st.isSymbolicLink()) {
      throw new KbError("SYMLINK_FORBIDDEN", "Cannot trash symbolic links");
    }
    const id = randomUUID();
    const trashEntryDir = path.join(canonicalRoot, ".foam", "trash", id);
    await fs.mkdir(trashEntryDir, { recursive: true });
    const payloadName = st.isDirectory() ? "payload-dir" : "payload.md";
    const dest = path.join(trashEntryDir, payloadName);
    await fs.rename(absPath, dest);
    const manifest = {
      id,
      originalPath: validateVaultRelativePath(relPath),
      deletedAt: (/* @__PURE__ */ new Date()).toISOString(),
      kind: st.isDirectory() ? "folder" : "note"
    };
    await fs.writeFile(path.join(trashEntryDir, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
    return manifest;
  }
  async listTrash() {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const trashRoot = path.join(canonicalRoot, ".foam", "trash");
    let entries;
    try {
      entries = await fs.readdir(trashRoot, { withFileTypes: true });
    } catch (err) {
      if (err?.code === "ENOENT") return [];
      throw err;
    }
    const items = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(trashRoot, entry.name, "manifest.json");
      try {
        const raw = await fs.readFile(manifestPath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.id === "string" && typeof parsed.originalPath === "string") {
          items.push(parsed);
        }
      } catch {
      }
    }
    items.sort((a2, b) => b.deletedAt.localeCompare(a2.deletedAt));
    return items;
  }
  async restoreFromTrash(trashId, overrideTargetRelPath) {
    if (!/^[a-zA-Z0-9-]+$/.test(trashId)) {
      throw new KbError("INVALID_INPUT", "Invalid trash entry id");
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const entryDir = path.join(canonicalRoot, ".foam", "trash", trashId);
    let manifest;
    try {
      manifest = JSON.parse(await fs.readFile(path.join(entryDir, "manifest.json"), "utf8"));
    } catch {
      throw new KbError("NOT_FOUND", `Trash entry not found: ${trashId}`);
    }
    const targetRel = validateVaultRelativePath(overrideTargetRelPath ?? manifest.originalPath);
    const targetAbs = await this.resolveContainedPath(targetRel, { forWrite: true });
    try {
      await fs.lstat(targetAbs);
      throw new KbError("NAME_CONFLICT", `Cannot restore because target already exists: ${targetRel}`, { targetPath: targetRel });
    } catch (err) {
      if (err instanceof KbError) throw err;
      if (err?.code !== "ENOENT") throw err;
    }
    const payloadName = manifest.kind === "folder" ? "payload-dir" : "payload.md";
    await fs.mkdir(path.dirname(targetAbs), { recursive: true });
    await fs.rename(path.join(entryDir, payloadName), targetAbs);
    await fs.rm(entryDir, { recursive: true, force: true });
    return { restoredPath: targetRel };
  }
  async scanMarkdownFiles(signal) {
    return (await this.scanFileSignatures(signal)).entries;
  }
  async scanFileSignatures(signal) {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const dirTasks = [{ abs: canonicalRoot, rel: "" }];
    const folders = [];
    const mdCandidates = [];
    const entries = [];
    const notes = [];
    const abnormal = [];
    const sigMap = /* @__PURE__ */ new Map();
    let cursor = 0;
    const inFlight = /* @__PURE__ */ new Set();
    const runDir = async (task) => {
      if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
      let dirents;
      try {
        dirents = await fs.readdir(task.abs, { withFileTypes: true });
      } catch {
        return;
      }
      dirents.sort((a2, b) => compareNames(a2.name, b.name));
      const statsHere = [];
      for (const entry of dirents) {
        if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
        if (entry.isSymbolicLink()) continue;
        const relPath = task.rel ? `${task.rel}/${entry.name}` : entry.name;
        if (this.isIgnored(relPath)) continue;
        if (entry.isDirectory()) {
          folders.push(relPath);
          dirTasks.push({ abs: `${task.abs}/${entry.name}`, rel: relPath });
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
          statsHere.push({ relPath, fullPath: `${task.abs}/${entry.name}` });
        }
      }
      for (let i = 0; i < statsHere.length; i += STAT_BATCH) {
        if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
        const batch = statsHere.slice(i, i + STAT_BATCH);
        await Promise.all(
          batch.map(async (item) => {
            try {
              const st = await fs.stat(item.fullPath);
              sigMap.set(item.relPath, statToFileSig(st));
              mdCandidates.push({ relPath: item.relPath, fullPath: item.fullPath });
            } catch {
            }
          })
        );
      }
    };
    while (cursor < dirTasks.length || inFlight.size > 0) {
      if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
      while (cursor < dirTasks.length && inFlight.size < DIR_SCAN_CONCURRENCY) {
        const task = dirTasks[cursor++];
        const p = runDir(task).finally(() => {
          inFlight.delete(p);
        });
        inFlight.add(p);
      }
      if (inFlight.size > 0) await Promise.race(inFlight);
    }
    for (const item of mdCandidates) {
      const sig = sigMap.get(item.relPath);
      const sizeBytes = sig ? sig[0] : 0;
      if (sizeBytes > this.maxNoteBytes) {
        const reason = `File exceeds maxNoteBytes (${sizeBytes} bytes)`;
        abnormal.push({ path: item.relPath, reason });
        entries.push({ relPath: item.relPath, kind: "abnormal", reason, sizeBytes });
      } else {
        notes.push({ relPath: item.relPath, sizeBytes });
        entries.push({ relPath: item.relPath, kind: "note", sizeBytes });
      }
    }
    folders.sort(compareNames);
    abnormal.sort((a2, b) => compareNames(a2.path, b.path));
    notes.sort((a2, b) => compareNames(a2.relPath, b.relPath));
    entries.sort((a2, b) => compareNames(a2.relPath, b.relPath) || compareNames(a2.kind, b.kind));
    return { entries, folders, notes, abnormal, sigMap };
  }
  /** 供已完成目录链扫描的批量索引用：O_NOFOLLOW 打开文件描述符，前后 fstat 双检，避免逐级路径 lstat/realpath。 */
  async readScannedNoteFast(relPath, signal) {
    validateVaultRelativePath(relPath);
    if (this.isIgnored(relPath)) {
      throw new KbError("PATH_OUTSIDE_VAULT", `Path is excluded by vault ignore rules: ${relPath}`);
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const absPath = path.resolve(canonicalRoot, ...relPath.split("/"));
    if (!this.isInsideCanonicalRoot(canonicalRoot, absPath)) {
      throw new KbError("PATH_OUTSIDE_VAULT", "Resolved path escapes vault root");
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) throw new KbError("CANCELLED", "Read cancelled");
      let fh;
      try {
        fh = await fs.open(absPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
      } catch (err) {
        const code = err?.code;
        if (code === "ELOOP") throw new KbError("SYMLINK_FORBIDDEN", `Symbolic links are not allowed: ${relPath}`);
        if (code === "ENOENT") throw new KbError("NOT_FOUND", `Note not found: ${relPath}`);
        throw err;
      }
      try {
        const st1 = await fh.stat();
        if (!st1.isFile()) throw new KbError("INVALID_INPUT", `Path is not a file: ${relPath}`);
        if (st1.size > this.maxNoteBytes) {
          throw new KbError("FILE_TOO_LARGE", `File exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`, { sizeBytes: st1.size, maxNoteBytes: this.maxNoteBytes });
        }
        const bytes = await fh.readFile();
        const st2 = await fh.stat();
        if (st1.mtimeMs === st2.mtimeMs && st1.size === st2.size && st1.ino === st2.ino) {
          if (bytes.includes(0)) {
            throw new KbError("UNSUPPORTED_ENCODING", "File contains NUL bytes and cannot be edited as UTF-8 Markdown");
          }
          let content;
          try {
            content = utf8Decoder.decode(bytes);
          } catch {
            throw new KbError("UNSUPPORTED_ENCODING", "File is not valid UTF-8");
          }
          return {
            content,
            version: computeContentVersion(st2, bytes),
            sizeBytes: bytes.byteLength,
            sig: statToFileSig(st2)
          };
        }
      } finally {
        await fh.close().catch(() => {
        });
      }
    }
    throw new KbError("STALE_VERSION", "File changed concurrently during read; please retry");
  }
};

// src/host/note-metadata.ts
var nameCollator = new Intl.Collator();
var compareNames2 = (a2, b) => nameCollator.compare(a2, b);
var compareCodeUnit2 = (a2, b) => a2 < b ? -1 : a2 > b ? 1 : 0;
var TOKEN_SEGMENT_RE = /[a-z0-9_-]{2,}|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g;
function tokenizeForSearch(text) {
  const runs = text.toLowerCase().match(TOKEN_SEGMENT_RE);
  if (!runs) return [];
  const latin = [];
  const cjk = [];
  for (const run of runs) {
    if (run.charCodeAt(0) < 128) {
      latin.push(run);
    } else if (run.length === 1) {
      cjk.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) cjk.push(run.slice(i, i + 2));
    }
  }
  return latin.concat(cjk);
}
var HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
var MD_LINK_RE = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
var EXTERNAL_SCHEME_RE = /^(?:https?:|mailto:|tel:|data:|javascript:|#)/i;
function scanContentSinglePass(content, relPath) {
  const lines = content.split(/\r?\n/);
  const headings = [];
  const markdownLinks = [];
  let h1Text;
  let inFence = false;
  let fenceChar = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (!inFence && (trimmed.startsWith("```") || trimmed.startsWith("~~~"))) {
      inFence = true;
      fenceChar = trimmed.slice(0, 3);
      continue;
    }
    if (inFence) {
      if (trimmed.startsWith(fenceChar)) inFence = false;
      continue;
    }
    const text = line.replace(/`[^`]*`/g, "").replace(/<!--.*?-->/g, "");
    const lineNo = i + 1;
    const hm = HEADING_RE.exec(text);
    if (hm) {
      const hText = hm[2].trim();
      headings.push({ level: hm[1].length, text: hText, line: lineNo });
      if (h1Text === void 0 && hm[1].length === 1) h1Text = hText;
    }
    let m2;
    MD_LINK_RE.lastIndex = 0;
    while ((m2 = MD_LINK_RE.exec(text)) !== null) {
      const label = m2[1];
      const rawTarget = m2[2];
      if (EXTERNAL_SCHEME_RE.test(rawTarget)) continue;
      const [pathPart, heading] = rawTarget.split("#");
      if (!pathPart || !pathPart.toLowerCase().endsWith(".md")) continue;
      let normalizedPath;
      try {
        normalizedPath = normalizeRelativeLink(relPath, pathPart);
      } catch {
        normalizedPath = void 0;
      }
      markdownLinks.push({
        raw: m2[0],
        target: pathPart,
        alias: label,
        heading: heading || void 0,
        line: lineNo,
        normalizedPath
      });
    }
  }
  return { lines, headings, h1Text, markdownLinks };
}
var linkSpans = /* @__PURE__ */ new WeakMap();
function setLinkSpan(ref, span) {
  linkSpans.set(ref, span);
}
function getLinkSpan(ref) {
  return linkSpans.get(ref);
}
var stemOfRelPath = (relPath) => {
  const base = path2.posix.basename(relPath);
  return base.toLowerCase().endsWith(".md") ? base.slice(0, -3) : base;
};
var WikilinkResolverIndex = class {
  basenameExact = /* @__PURE__ */ new Map();
  basenameLower = /* @__PURE__ */ new Map();
  lowerRelToPaths = /* @__PURE__ */ new Map();
  pathsSet = /* @__PURE__ */ new Set();
  memo = /* @__PURE__ */ new Map();
  pathCount = 0;
  constructor(paths = []) {
    for (const p of paths) this.addPath(p);
  }
  get size() {
    return this.pathCount;
  }
  hasPath(relPath) {
    return this.pathsSet.has(relPath);
  }
  addPath(relPath) {
    if (this.pathsSet.has(relPath)) return;
    this.pathsSet.add(relPath);
    this.pathCount++;
    const stem = stemOfRelPath(relPath);
    pushBucket(this.basenameExact, stem, relPath);
    pushBucket(this.basenameLower, stem.toLowerCase(), relPath);
    pushBucket(this.lowerRelToPaths, relPath.toLowerCase(), relPath);
    this.memo.clear();
  }
  removePath(relPath) {
    if (!this.pathsSet.has(relPath)) return;
    this.pathsSet.delete(relPath);
    this.pathCount--;
    const stem = stemOfRelPath(relPath);
    removeBucket(this.basenameExact, stem, relPath);
    removeBucket(this.basenameLower, stem.toLowerCase(), relPath);
    removeBucket(this.lowerRelToPaths, relPath.toLowerCase(), relPath);
    this.memo.clear();
  }
  lowerRelPaths() {
    return this.pathsSet;
  }
  /** 桶内是否存在某个 basename（忽略大小写）的唯一值（排除 excludePath 自身）。 */
  listStemLower(lowerStem) {
    return (this.basenameLower.get(lowerStem) ?? []).slice();
  }
  basenameLowerCount(lowerStem, excludePath) {
    const bucket = this.basenameLower.get(lowerStem);
    if (!bucket) return 0;
    if (!excludePath) return bucket.length;
    return bucket.reduce((acc, p) => acc + (p !== excludePath ? 1 : 0), 0);
  }
  resolveTarget(target) {
    const cached = this.memo.get(target);
    if (cached) return cached;
    const result = this.resolveUncached(target);
    this.memo.set(target, result);
    return result;
  }
  resolveUncached(target) {
    const clean = target.replace(/\.md$/i, "");
    if (clean.includes("/")) {
      const exactRel = `${clean}.md`;
      if (this.pathsSet.has(exactRel)) return { resolvedPath: exactRel };
      const ciMatches = this.lowerRelToPaths.get(exactRel.toLowerCase());
      if (ciMatches && ciMatches.length === 1) return { resolvedPath: ciMatches[0] };
      if (ciMatches && ciMatches.length > 1) return { ambiguousCandidates: [...ciMatches].sort(compareCodeUnit2) };
      return {};
    }
    const exact = this.basenameExact.get(clean);
    if (exact && exact.length === 1) return { resolvedPath: exact[0] };
    if (exact && exact.length > 1) return { ambiguousCandidates: [...exact].sort(compareCodeUnit2) };
    const ci = this.basenameLower.get(clean.toLowerCase());
    if (ci && ci.length === 1) return { resolvedPath: ci[0] };
    if (ci && ci.length > 1) return { ambiguousCandidates: [...ci].sort(compareCodeUnit2) };
    return {};
  }
};
function pushBucket(map, key, value) {
  const bucket = map.get(key);
  if (bucket) bucket.push(value);
  else map.set(key, [value]);
}
function removeBucket(map, key, value) {
  const bucket = map.get(key);
  if (!bucket) return;
  const idx = bucket.indexOf(value);
  if (idx >= 0) bucket.splice(idx, 1);
  if (bucket.length === 0) map.delete(key);
}

// src/host/foam-kernel.ts
var yieldEventLoop = () => new Promise((resolve) => setImmediate(resolve));
var compareCodeUnitLocal = compareCodeUnit2;
var localDepthValue = (depth) => Number.isFinite(depth) && Math.floor(depth) >= 2 ? 2 : 1;
function linksGraphSig(links) {
  const parts = [];
  for (const l of links) {
    if (l.ambiguousCandidates && l.ambiguousCandidates.length > 1) parts.push(`A\0${l.kind}\0${l.target}`);
    else if (l.resolvedPath) parts.push(`R\0${l.resolvedPath}`);
    else parts.push(`B\0${l.kind}\0${l.target}`);
  }
  return parts.join("");
}
function lookupKeysOfRawLink(link2) {
  if (link2.kind === "wikilink") {
    const clean = link2.target.replace(/\.md$/i, "");
    return clean.includes("/") ? [`wrel:${clean.toLowerCase()}`] : [`wstem:${clean.toLowerCase()}`];
  }
  return link2.normalizedPath ? [`md:${link2.normalizedPath}`] : [];
}
function lookupKeysForPath(relPath) {
  const stem = stemOfRelPath(relPath);
  return [`wstem:${stem.toLowerCase()}`, `wrel:${relPath.toLowerCase()}`, `md:${relPath}`];
}
function toSearchDoc(meta) {
  return { id: meta.relPath, title: meta.title, path: meta.relPath, body: meta.content, tags: meta.tags.join(" ") };
}
function createMiniSearch() {
  return new MiniSearch({
    fields: ["title", "path", "body", "tags"],
    storeFields: ["title", "path"],
    tokenize: tokenizeForSearch,
    searchOptions: {
      combineWith: "AND",
      boost: { title: 4, tags: 2, path: 1.5, body: 1 },
      prefix: true
    }
  });
}
function waitForShared(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new KbError("CANCELLED", "Index wait cancelled"));
  return new Promise((resolve, reject) => {
    let done = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new KbError("CANCELLED", "Index wait cancelled"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      () => {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      },
      (err) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      }
    );
  });
}
function rewriteOwnRelativeLinks(content, oldRelPath, newRelPath) {
  const oldDir = path3.posix.dirname(oldRelPath);
  const newDir = path3.posix.dirname(newRelPath);
  if (oldDir === newDir) return content;
  const from = newDir === "." ? "" : newDir;
  let fence = "";
  return content.split(/(\r?\n)/).map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = "";
      return line;
    }
    if (marker) {
      fence = marker;
      return line;
    }
    return line.split(/(`[^`]*`)/).map(
      (part, index2) => index2 % 2 ? part : part.replace(/(\]\(\s*<?)([^)\s>#]+)/g, (whole, head, target) => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/")) return whole;
        let resolved;
        try {
          resolved = normalizeRelativeLink(oldRelPath, target);
        } catch {
          return whole;
        }
        if (resolved === oldRelPath) resolved = newRelPath;
        let next = path3.posix.relative(from, resolved);
        if (target.startsWith("./") && !next.startsWith(".")) next = `./${next}`;
        return `${head}${next}`;
      })
    ).join("");
  }).join("");
}
var VaultIndex = class {
  vaultId;
  vaultFs;
  revision = 0;
  parser = createMarkdownParser([]);
  miniSearch = null;
  notes = /* @__PURE__ */ new Map();
  resolver = new WikilinkResolverIndex();
  abnormalByPath = /* @__PURE__ */ new Map();
  treeNotePaths = /* @__PURE__ */ new Set();
  folders = [];
  foldersSet = /* @__PURE__ */ new Set();
  inLinkSources = /* @__PURE__ */ new Map();
  outResolvedPaths = /* @__PURE__ */ new Map();
  resolvedOutCounts = /* @__PURE__ */ new Map();
  linkCountTotal = 0;
  sourcesByLookupKey = /* @__PURE__ */ new Map();
  lookupKeysPerSource = /* @__PURE__ */ new Map();
  backlinkItemCache = /* @__PURE__ */ new Map();
  tagCounts = /* @__PURE__ */ new Map();
  overviewCache = null;
  graphModelCache = null;
  graphNodeByIdCache = /* @__PURE__ */ new Map();
  graphDirty = true;
  tagTreeCache = null;
  treeCache = null;
  graphAdj = /* @__PURE__ */ new Map();
  localGraphCache = /* @__PURE__ */ new Map();
  graphAdjDirty = false;
  fileStatMap = /* @__PURE__ */ new Map();
  lastBodyReadAt = /* @__PURE__ */ new Map();
  treeReadyFlag = false;
  metadataReadyFlag = false;
  searchReadyFlag = false;
  stageValue = "idle";
  treePromise = null;
  metaPromise = null;
  searchPromise = null;
  searchBuildStarted = false;
  searchPendingOps = /* @__PURE__ */ new Map();
  searchDocIds = /* @__PURE__ */ new Set();
  searchBuildGeneration = 0;
  queue = Promise.resolve();
  disposed = false;
  buildAbort = null;
  options;
  watcher = null;
  watchDirtyPaths = /* @__PURE__ */ new Set();
  watchDebounceTimer = null;
  onExternalDirtyCallback = null;
  snapshotTimer = null;
  snapshotInFlight = null;
  snapshotDirty = false;
  constructor(vaultId, vaultFs, options = {}) {
    this.vaultId = vaultId;
    this.vaultFs = vaultFs;
    this.options = options;
  }
  isIndexed() {
    return this.metadataReadyFlag;
  }
  get metadataReady() {
    return this.metadataReadyFlag;
  }
  get treeReady() {
    return this.treeReadyFlag;
  }
  get searchReady() {
    return this.searchReadyFlag;
  }
  setExternalDirtyCallback(cb) {
    this.onExternalDirtyCallback = cb;
  }
  cancelBuild() {
    this.buildAbort?.abort();
    this.buildAbort = null;
    this.searchBuildGeneration += 1;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelBuild();
    this.watchDirtyPaths.clear();
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
      }
      this.watcher = null;
    }
    if (this.watchDebounceTimer) {
      clearTimeout(this.watchDebounceTimer);
      this.watchDebounceTimer = null;
    }
    if (this.snapshotTimer) {
      clearTimeout(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    this.notes.clear();
    this.lastBodyReadAt.clear();
    this.resolver = new WikilinkResolverIndex();
    this.inLinkSources.clear();
    this.outResolvedPaths.clear();
    this.resolvedOutCounts.clear();
    this.sourcesByLookupKey.clear();
    this.lookupKeysPerSource.clear();
    this.backlinkItemCache.clear();
    this.graphAdj.clear();
    this.miniSearch = null;
    this.searchDocIds.clear();
    this.overviewCache = null;
    this.graphModelCache = null;
    this.graphNodeByIdCache.clear();
    this.tagTreeCache = null;
    this.treeCache = null;
    this.localGraphCache.clear();
  }
  enqueueTask(task) {
    const run = this.queue.then(task, task);
    this.queue = run.then(() => void 0, () => void 0);
    return run;
  }
  newAbortSignal(externalSignal) {
    const controller = new AbortController();
    this.buildAbort = controller;
    const onExternal = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternal, { once: true });
    return {
      signal: controller.signal,
      cleanup: () => {
        externalSignal?.removeEventListener("abort", onExternal);
        if (this.buildAbort === controller) this.buildAbort = null;
      }
    };
  }
  async readIndexedBody(relPath, signal) {
    const r = await this.vaultFs.readScannedNoteFast(relPath, signal);
    this.lastBodyReadAt.set(relPath, Date.now());
    return r;
  }
  checkAborted(signal) {
    if (this.disposed || signal?.aborted) throw new KbError("CANCELLED", "Index build cancelled");
  }
  startPipeline() {
    if (this.disposed) return;
    void this.ensureMetadata().then(() => this.ensureSearch()).catch(() => {
    });
  }
  getStatus() {
    return {
      revision: this.revision,
      stage: this.stageValue,
      treeReady: this.treeReadyFlag,
      metadataReady: this.metadataReadyFlag,
      searchReady: this.searchReadyFlag,
      noteCount: this.metadataReadyFlag ? this.notes.size : this.treeNotePaths.size,
      linkCount: this.metadataReadyFlag ? this.linkCountTotal : 0,
      tagCount: this.metadataReadyFlag ? this.tagCounts.size : 0
    };
  }
  ensureTree(signal) {
    if (this.treeReadyFlag) return signal?.aborted ? Promise.reject(new KbError("CANCELLED", "Index wait cancelled")) : Promise.resolve();
    if (!this.treePromise) {
      this.stageValue = this.stageValue === "idle" ? "scanning" : this.stageValue;
      this.treePromise = this.enqueueTask(async () => {
        if (this.treeReadyFlag) return;
        const { signal: sig, cleanup } = this.newAbortSignal();
        try {
          const canonicalRoot = await this.vaultFs.ensureAvailable();
          this.startWatcher(canonicalRoot);
          this.checkAborted(sig);
          const scan = await this.vaultFs.scanFileSignatures(sig);
          this.checkAborted(sig);
          this.applyTreeScanCommit(scan, true);
        } finally {
          cleanup();
        }
      });
      this.treePromise.catch(() => {
        this.treePromise = null;
        if (!this.disposed) this.stageValue = "idle";
      });
      this.treePromise.catch(() => {
      });
    }
    return waitForShared(this.treePromise, signal);
  }
  ensureMetadata(signal) {
    if (this.metadataReadyFlag) return signal?.aborted ? Promise.reject(new KbError("CANCELLED", "Index wait cancelled")) : Promise.resolve();
    if (!this.metaPromise) {
      this.metaPromise = Promise.resolve(this.ensureTree()).then(() => this.enqueueTask(async () => {
        if (this.metadataReadyFlag || this.disposed) return;
        const { signal: sig, cleanup } = this.newAbortSignal();
        try {
          await this.runMetadataPhaseInner(sig);
        } finally {
          cleanup();
        }
      })).then(() => {
        this.startSearchPhaseBackground();
      });
      this.metaPromise.catch(() => {
        if (!this.disposed) this.metaPromise = null;
      });
      this.metaPromise.catch(() => {
      });
    }
    return waitForShared(this.metaPromise, signal);
  }
  ensureSearch(signal) {
    if (!this.searchPromise) {
      this.searchPromise = Promise.resolve(this.ensureMetadata()).then(() => this.startSearchPhaseBackground());
      this.searchPromise.catch(() => {
      });
    }
    return waitForShared(this.searchPromise, signal);
  }
  ensureIndexed(signal) {
    if (!this.fullIndexedPromise) {
      this.fullIndexedPromise = Promise.all([this.ensureMetadata(), this.ensureSearch()]).then(() => void 0);
      this.fullIndexedPromise.catch(() => {
      });
    }
    return waitForShared(this.fullIndexedPromise, signal);
  }
  fullIndexedPromise = null;
  /** 保留给直接调用 VaultIndex 的旧代码/测试：保证元数据与全文索引均已同步一致。 */
  rebuild(signal) {
    const run = this.enqueueTask(async () => {
      const { signal: sig, cleanup } = this.newAbortSignal(signal);
      try {
        if (this.disposed) throw new KbError("CANCELLED", "Index build cancelled");
        if (!this.metadataReadyFlag) {
          await this.runFullColdBuildInner(sig);
        } else {
          await this.runReconcileInner(sig);
        }
      } finally {
        cleanup();
      }
    });
    run.catch(() => {
    });
    return run.then(() => this.ensureSearch(signal));
  }
  /** 面向 index.refresh / 轮询的快速对账：只等待元数据提交，不阻塞全文搜索构建。 */
  reconcileFromDisk(signal) {
    const run = this.enqueueTask(async () => {
      const { signal: sig, cleanup } = this.newAbortSignal(signal);
      try {
        if (this.disposed) throw new KbError("CANCELLED", "Index build cancelled");
        if (!this.metadataReadyFlag) {
          await this.runFullColdBuildInner(sig);
          this.afterMetadataReadyScheduleSearch();
        } else {
          await this.runReconcileInner(sig);
        }
      } finally {
        cleanup();
      }
    });
    run.catch(() => {
    });
    return run;
  }
  startSearchPhaseBackground() {
    if (this.searchReadyFlag) return Promise.resolve();
    if (this.searchPromise && this.searchBuildStarted) return this.searchPromise;
    if (this.searchBuildStarted) {
      return this.searchPromise ?? Promise.resolve();
    }
    this.searchBuildStarted = true;
    this.stageValue = "search";
    const generation = ++this.searchBuildGeneration;
    const docsSnapshot = [...this.notes.values()].map(toSearchDoc);
    const local = createMiniSearch();
    const parentAbort = this.buildAbort;
    const buildPromise = (async () => {
      const CHUNK = 200;
      for (let i = 0; i < docsSnapshot.length; i += CHUNK) {
        if (this.disposed || generation !== this.searchBuildGeneration || parentAbort?.signal.aborted) {
          throw new KbError("CANCELLED", "Index build cancelled");
        }
        local.addAll(docsSnapshot.slice(i, i + CHUNK));
        await yieldEventLoop();
      }
      await this.enqueueTask(async () => {
        if (this.disposed || generation !== this.searchBuildGeneration) throw new KbError("CANCELLED", "Index build cancelled");
        const localIds = new Set(docsSnapshot.map((d) => d.id));
        for (const [id, doc] of this.searchPendingOps) {
          if (doc) {
            if (localIds.has(id)) local.replace(doc);
            else {
              local.add(doc);
              localIds.add(id);
            }
          } else if (localIds.has(id)) {
            local.discard(id);
            localIds.delete(id);
          }
        }
        this.searchPendingOps.clear();
        this.miniSearch = local;
        this.searchDocIds = localIds;
        this.searchReadyFlag = true;
        this.stageValue = "ready";
      });
    })();
    buildPromise.catch(() => {
      if (!this.disposed && generation === this.searchBuildGeneration) {
        this.searchBuildStarted = false;
        this.searchPromise = null;
      }
    });
    buildPromise.catch(() => {
    });
    this.searchPromise = buildPromise;
    return buildPromise;
  }
  afterMetadataReadyScheduleSearch() {
    if (this.searchReadyFlag || this.searchBuildStarted) return;
    void this.startSearchPhaseBackground().catch(() => {
    });
  }
  applyTreeScanCommit(scan, isInitialPhase) {
    this.folders = scan.folders;
    this.foldersSet = new Set(scan.folders);
    this.treeNotePaths = new Set(scan.notes.map((n) => n.relPath));
    this.abnormalByPath = new Map(scan.abnormal.map((a2) => [a2.path, a2.reason]));
    if (!this.metadataReadyFlag) {
      for (const p of scan.notes) {
        this.fileStatMap.set(p.relPath, scan.sigMap.get(p.relPath));
      }
    }
    this.treeCache = null;
    this.treeReadyFlag = true;
    if (isInitialPhase) {
      if (this.revision === 0) this.revision = 1;
      if (!this.metadataReadyFlag) this.stageValue = "tree";
    }
  }
  async runFullColdBuildInner(signal) {
    const rootReady = await this.vaultFs.ensureAvailable();
    this.startWatcher(rootReady);
    this.stageValue = "scanning";
    const scan = await this.vaultFs.scanFileSignatures(signal);
    let snapshotEntries = null;
    if (this.options.persistentIndexCache && this.options.loadSnapshot) {
      try {
        snapshotEntries = await this.options.loadSnapshot(signal);
      } catch {
        snapshotEntries = null;
      }
      this.checkAborted(signal);
    }
    const parsedMap = /* @__PURE__ */ new Map();
    const abnormalMap = new Map(scan.abnormal.map((a2) => [a2.path, a2.reason]));
    const toReadFromDisk = [];
    const rootUriPath = await this.vaultFs.getCanonicalRoot();
    for (const note of scan.notes) {
      const diskSig = scan.sigMap.get(note.relPath);
      const snap = snapshotEntries?.get(note.relPath);
      if (snap && diskSig && sameFileSig(snap.sig, diskSig) && snap.content !== void 0) {
        parsedMap.set(note.relPath, {
          relPath: note.relPath,
          uri: URI.file(path3.join(rootUriPath, ...note.relPath.split("/"))),
          content: snap.content,
          lines: snap.lines,
          title: snap.title,
          headings: snap.headings,
          tags: snap.tags,
          rawLinks: snap.rawLinks,
          sig: snap.sig
        });
      } else {
        toReadFromDisk.push({ relPath: note.relPath });
      }
    }
    const canonicalRoot = rootUriPath;
    await mapWithConcurrency(toReadFromDisk, 32, async (item) => {
      if (signal.aborted || this.disposed) throw new KbError("CANCELLED", "Index build cancelled");
      try {
        const read = await this.readIndexedBody(item.relPath, signal);
        parsedMap.set(item.relPath, this.parseNotePayload(item.relPath, canonicalRoot, read.content, read.sig));
      } catch (err) {
        if (err instanceof KbError && err.code === "CANCELLED") throw err;
        abnormalMap.set(item.relPath, err instanceof Error ? err.message : "Unreadable file");
      }
    });
    this.checkAborted(signal);
    this.commitFullState(parsedMap, abnormalMap, scan, true);
  }
  async runMetadataPhaseInner(signal) {
    if (this.metadataReadyFlag) return;
    if (!this.treeReadyFlag) {
      const scan = await this.vaultFs.scanFileSignatures(signal);
      this.applyTreeScanCommit(scan, true);
    }
    const canonicalRoot = await this.vaultFs.getCanonicalRoot();
    this.startWatcher(canonicalRoot);
    const paths = [...this.treeNotePaths];
    let snapshotEntries = null;
    if (this.options.persistentIndexCache && this.options.loadSnapshot) {
      try {
        snapshotEntries = await this.options.loadSnapshot(signal);
      } catch {
        snapshotEntries = null;
      }
      this.checkAborted(signal);
    }
    const parsedMap = /* @__PURE__ */ new Map();
    const abnormalMap = /* @__PURE__ */ new Map();
    for (const [p, reason] of this.abnormalByPath) abnormalMap.set(p, reason);
    const toRead = [];
    for (const p of paths) {
      const diskSig = this.fileStatMap.get(p);
      const snap = snapshotEntries?.get(p);
      if (snap && diskSig && sameFileSig(snap.sig, diskSig)) {
        parsedMap.set(p, {
          relPath: p,
          uri: URI.file(path3.join(canonicalRoot, ...p.split("/"))),
          content: snap.content,
          lines: snap.lines,
          title: snap.title,
          headings: snap.headings,
          tags: snap.tags,
          rawLinks: snap.rawLinks,
          sig: snap.sig
        });
      } else {
        toRead.push(p);
      }
    }
    await mapWithConcurrency(toRead, 32, async (p) => {
      if (signal.aborted || this.disposed) throw new KbError("CANCELLED", "Index build cancelled");
      try {
        const read = await this.readIndexedBody(p, signal);
        this.fileStatMap.set(p, read.sig);
        parsedMap.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
      } catch (err) {
        if (err instanceof KbError && err.code === "CANCELLED") throw err;
        abnormalMap.set(p, err instanceof Error ? err.message : "Unreadable file");
      }
    });
    this.checkAborted(signal);
    this.commitFullState(parsedMap, abnormalMap, null, false);
  }
  commitFullState(parsedMap, abnormalMap, scan, coldCombined) {
    if (this.disposed) return;
    if (scan) {
      this.folders = scan.folders;
      this.foldersSet = new Set(scan.folders);
    }
    this.notes = /* @__PURE__ */ new Map();
    this.resolver = new WikilinkResolverIndex();
    this.inLinkSources.clear();
    this.outResolvedPaths.clear();
    this.resolvedOutCounts.clear();
    this.sourcesByLookupKey.clear();
    this.lookupKeysPerSource.clear();
    this.backlinkItemCache.clear();
    this.tagCounts.clear();
    this.linkCountTotal = 0;
    const nextFileStats = scan ? new Map(scan.sigMap) : new Map(this.fileStatMap);
    for (const [p, payload] of parsedMap) {
      const meta = this.buildMetaFromPayload(payload, false);
      this.notes.set(p, meta);
      this.resolver.addPath(p);
      this.bumpTagCounts(meta.tags, 1);
      if (meta.sig) nextFileStats.set(p, meta.sig);
    }
    for (const meta of this.notes.values()) {
      this.resolveSourceLinksInPlace(meta);
    }
    this.abnormalByPath = abnormalMap;
    this.treeNotePaths = new Set(this.notes.keys());
    for (const p of nextFileStats.keys()) {
      if (!this.notes.has(p) && !abnormalMap.has(p)) nextFileStats.delete(p);
    }
    this.fileStatMap = nextFileStats;
    if (!this.searchReadyFlag) this.searchDocIds.clear();
    this.treeReadyFlag = true;
    this.metadataReadyFlag = true;
    this.overviewCache = null;
    this.tagTreeCache = null;
    this.graphModelCache = null;
    this.graphNodeByIdCache = /* @__PURE__ */ new Map();
    this.graphDirty = true;
    this.treeCache = null;
    this.localGraphCache.clear();
    this.graphAdjDirty = true;
    this.revision = coldCombined && this.revision === 0 ? 1 : this.revision + 1;
    this.stageValue = this.searchReadyFlag ? "ready" : "metadata";
    this.scheduleSnapshotSave();
  }
  parseNotePayload(relPath, canonicalRoot, content, sig) {
    const uri = URI.file(path3.join(canonicalRoot, relPath));
    const resource = this.parser.parse(uri, content);
    const scan = scanContentSinglePass(content, relPath);
    const tagSet = /* @__PURE__ */ new Set();
    if (resource?.tags) {
      for (const t of resource.tags) {
        const label = t.label.trim();
        if (label && !/^\d+$/.test(label)) tagSet.add(label);
      }
    }
    const tags = [...tagSet].sort(compareCodeUnit2);
    const rawLinks = [];
    if (resource?.links) {
      for (const link2 of resource.links) {
        if (link2.type !== "wikilink") continue;
        const rawText = link2.rawText ?? "";
        const innerStart = rawText.startsWith("![[") ? 3 : rawText.startsWith("[[") ? 2 : 0;
        const innerEnd = rawText.endsWith("]]") ? rawText.length - 2 : rawText.length;
        const inner = rawText.slice(innerStart, innerEnd);
        const pipeIdx = inner.indexOf("|");
        const targetAndHeading = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
        const hashIdx = targetAndHeading.indexOf("#");
        const rawTarget = hashIdx >= 0 ? targetAndHeading.slice(0, hashIdx) : targetAndHeading;
        const target = rawTarget.trim();
        if (!target) continue;
        let aliasRaw;
        if (pipeIdx >= 0) {
          const nextPipe = inner.indexOf("|", pipeIdx + 1);
          aliasRaw = nextPipe >= 0 ? inner.slice(pipeIdx + 1, nextPipe) : inner.slice(pipeIdx + 1);
        }
        let headingRaw;
        if (hashIdx >= 0) {
          const nextHash = targetAndHeading.indexOf("#", hashIdx + 1);
          headingRaw = nextHash >= 0 ? targetAndHeading.slice(hashIdx + 1, nextHash) : targetAndHeading.slice(hashIdx + 1);
        }
        const pipePart = pipeIdx >= 0 ? inner.slice(pipeIdx) : "";
        const headPart = hashIdx >= 0 ? targetAndHeading.slice(hashIdx) : "";
        const line0 = link2.range?.start?.line ?? 0;
        const lineText = scan.lines[line0] ?? "";
        const approxChar = link2.range?.start?.character ?? 0;
        let startChar = lineText.indexOf(rawText, Math.max(0, approxChar - 1));
        if (startChar < 0) startChar = lineText.indexOf(rawText, 0);
        if (startChar < 0) startChar = approxChar;
        const endChar = Math.min(lineText.length, startChar + rawText.length);
        rawLinks.push({
          kind: "wikilink",
          raw: rawText,
          target,
          alias: aliasRaw?.trim() || void 0,
          heading: headingRaw?.trim() || void 0,
          line: line0 + 1,
          pipePart,
          headPart,
          span: { line0, startChar, endChar }
        });
      }
    }
    for (const mdLink of scan.markdownLinks) {
      rawLinks.push({
        kind: "markdown",
        raw: mdLink.raw,
        target: mdLink.target,
        alias: mdLink.alias,
        heading: mdLink.heading,
        line: mdLink.line,
        normalizedPath: mdLink.normalizedPath
      });
    }
    const title = scan.h1Text !== void 0 ? scan.h1Text : resource?.title && resource.title.trim().length > 0 ? resource.title.trim() : path3.posix.basename(relPath, ".md");
    return {
      relPath,
      uri,
      content,
      lines: scan.lines,
      title,
      headings: scan.headings,
      tags,
      rawLinks,
      sig
    };
  }
  buildMetaFromPayload(payload, computeNow = true) {
    const meta = {
      relPath: payload.relPath,
      uri: payload.uri,
      title: payload.title,
      titleLower: payload.title.toLowerCase(),
      pathLower: payload.relPath.toLowerCase(),
      content: payload.content,
      lines: payload.lines,
      tags: payload.tags,
      headings: payload.headings,
      links: [],
      rawLinks: payload.rawLinks,
      ...payload.frontmatterWarning !== void 0 ? { frontmatterWarning: payload.frontmatterWarning } : {},
      ...payload.sig ? { sig: payload.sig } : {}
    };
    if (computeNow) meta.links = this.computeLinksForMeta(meta);
    return meta;
  }
  computeLinksForMeta(meta) {
    const wikis = [];
    const mds = [];
    const spansToApply = [];
    for (const raw of meta.rawLinks) {
      if (raw.kind === "wikilink") {
        const res = this.resolver.resolveTarget(raw.target);
        const ref = {
          raw: raw.raw,
          kind: "wikilink",
          target: raw.target,
          alias: raw.alias,
          heading: raw.heading,
          line: raw.line,
          resolvedPath: res.resolvedPath,
          ambiguousCandidates: res.ambiguousCandidates ? [...res.ambiguousCandidates] : void 0,
          broken: !res.resolvedPath && !res.ambiguousCandidates
        };
        wikis.push(ref);
        const sp = raw.span;
        if (sp) spansToApply.push({ ref, span: sp });
      }
    }
    const lineSearchCursor = /* @__PURE__ */ new Map();
    for (const raw of meta.rawLinks) {
      if (raw.kind !== "markdown") continue;
      const exists = raw.normalizedPath ? this.resolver.hasPath(raw.normalizedPath) : false;
      const ref = {
        raw: raw.raw,
        kind: "markdown",
        target: raw.target,
        alias: raw.alias,
        heading: raw.heading,
        line: raw.line,
        resolvedPath: exists ? raw.normalizedPath : void 0,
        broken: !exists
      };
      mds.push(ref);
      const lineText = meta.lines[raw.line - 1] ?? "";
      const cursor = lineSearchCursor.get(raw.line) ?? 0;
      let idx = lineText.indexOf(raw.raw, cursor);
      if (idx < 0) idx = lineText.indexOf(raw.raw, 0);
      if (idx >= 0) {
        lineSearchCursor.set(raw.line, idx + raw.raw.length);
        spansToApply.push({ ref, span: { line0: raw.line - 1, startChar: idx, endChar: idx + raw.raw.length } });
      }
    }
    for (const { ref, span } of spansToApply) {
      setLinkSpan(ref, { line0: span.line0, startChar: span.startChar, endChar: span.endChar, hasEmbedPrefix: ref.raw.startsWith("!"), rawInner: "" });
    }
    return [...wikis, ...mds];
  }
  lookupKeysForMeta(meta) {
    const keys = /* @__PURE__ */ new Set();
    for (const raw of meta.rawLinks) {
      for (const k of lookupKeysOfRawLink(raw)) keys.add(k);
    }
    return keys;
  }
  clearSourceLinks(src, meta) {
    const oldOut = this.outResolvedPaths.get(src);
    if (oldOut) {
      for (const target of oldOut) {
        const set2 = this.inLinkSources.get(target);
        if (set2) {
          set2.delete(src);
          if (set2.size === 0) this.inLinkSources.delete(target);
        }
      }
      this.outResolvedPaths.delete(src);
    }
    this.linkCountTotal -= this.resolvedOutCounts.get(src) ?? 0;
    this.resolvedOutCounts.delete(src);
    const keys = this.lookupKeysPerSource.get(src);
    if (keys) {
      for (const key of keys) {
        const set2 = this.sourcesByLookupKey.get(key);
        if (set2) {
          set2.delete(src);
          if (set2.size === 0) this.sourcesByLookupKey.delete(key);
        }
      }
      this.lookupKeysPerSource.delete(src);
    }
  }
  resolveSourceLinksInPlace(meta) {
    const src = meta.relPath;
    meta.links = this.computeLinksForMeta(meta);
    const outTargets = /* @__PURE__ */ new Set();
    let resolvedCount = 0;
    for (const l of meta.links) {
      if (l.resolvedPath) {
        resolvedCount++;
        outTargets.add(l.resolvedPath);
      }
    }
    this.linkCountTotal += resolvedCount;
    this.resolvedOutCounts.set(src, resolvedCount);
    if (outTargets.size) this.outResolvedPaths.set(src, outTargets);
    else this.outResolvedPaths.delete(src);
    for (const t of outTargets) {
      let set2 = this.inLinkSources.get(t);
      if (!set2) {
        set2 = /* @__PURE__ */ new Set();
        this.inLinkSources.set(t, set2);
      }
      set2.add(src);
    }
    const keys = this.lookupKeysForMeta(meta);
    this.lookupKeysPerSource.set(src, keys);
    for (const k of keys) {
      let set2 = this.sourcesByLookupKey.get(k);
      if (!set2) {
        set2 = /* @__PURE__ */ new Set();
        this.sourcesByLookupKey.set(k, set2);
      }
      set2.add(src);
    }
  }
  bumpTagCounts(tags, delta) {
    for (const tag of tags) {
      const next = (this.tagCounts.get(tag) ?? 0) + delta;
      if (next <= 0) this.tagCounts.delete(tag);
      else this.tagCounts.set(tag, next);
    }
  }
  ensureGraphAdjacency() {
    if (!this.graphAdjDirty && !this.graphDirty) return;
    this.graphAdj.clear();
    const graph = this.getGraph();
    for (const e of graph.edges) {
      let s = this.graphAdj.get(e.source);
      if (!s) {
        s = /* @__PURE__ */ new Set();
        this.graphAdj.set(e.source, s);
      }
      s.add(e.target);
      let t = this.graphAdj.get(e.target);
      if (!t) {
        t = /* @__PURE__ */ new Set();
        this.graphAdj.set(e.target, t);
      }
      t.add(e.source);
    }
    this.graphAdjDirty = false;
    this.localGraphCache.clear();
  }
  /**
   * 同步提交增量变更（必须在 queue 任务内调用）。调用方需已完成磁盘读取与 parse。
   */
  commitIncrementalInner(input) {
    const deletes = /* @__PURE__ */ new Set();
    for (const p of input.deletes ?? []) deletes.add(p);
    for (const p of input.abnormalSet?.keys() ?? []) if (!input.upserts.has(p)) deletes.add(p);
    if (input.sigUpdates) for (const [k, sig] of input.sigUpdates) this.fileStatMap.set(k, sig);
    for (const k of input.sigDeletes ?? []) if (!input.upserts.has(k)) this.fileStatMap.delete(k);
    for (const k of input.sigDeletes ?? []) {
      if (!input.upserts.has(k) && this.abnormalByPath.has(k)) this.fileStatMap.set(k, input.sigUpdates?.get(k) ?? this.fileStatMap.get(k));
    }
    const affectedSources = /* @__PURE__ */ new Set();
    const pathSetChangedPaths = /* @__PURE__ */ new Set();
    for (const p of input.upserts.keys()) {
      if (!this.notes.has(p)) pathSetChangedPaths.add(p);
      affectedSources.add(p);
    }
    for (const p of input.deletes ?? []) {
      if (this.notes.has(p)) pathSetChangedPaths.add(p);
      affectedSources.add(p);
    }
    for (const p of pathSetChangedPaths) {
      for (const key of lookupKeysForPath(p)) {
        const sources = this.sourcesByLookupKey.get(key);
        if (sources) for (const s of sources) affectedSources.add(s);
      }
    }
    const dirtyBacklinkTargets = /* @__PURE__ */ new Set();
    const oldGraphSigs = /* @__PURE__ */ new Map();
    const oldMetaSnapshot = /* @__PURE__ */ new Map();
    for (const src of affectedSources) {
      const meta = this.notes.get(src);
      if (!meta) continue;
      oldGraphSigs.set(src, linksGraphSig(meta.links));
      oldMetaSnapshot.set(src, { title: meta.title, tagsKey: meta.tags.join(" "), content: meta.content });
      for (const t of this.outResolvedPaths.get(src) ?? []) dirtyBacklinkTargets.add(t);
      if (input.upserts.has(src)) this.bumpTagCounts(meta.tags, -1);
      this.clearSourceLinks(src, meta);
    }
    let publishedChanged = false;
    let graphInputsDirty = false;
    let treeChanged = false;
    const removedFromNotes = /* @__PURE__ */ new Set();
    for (const p of input.deletes ?? []) {
      const old = this.notes.get(p);
      if (old) {
        this.bumpTagCounts(old.tags, -1);
        this.notes.delete(p);
        removedFromNotes.add(p);
        this.treeNotePaths.delete(p);
        this.resolver.removePath(p);
        publishedChanged = true;
        graphInputsDirty = true;
        treeChanged = true;
      }
      this.fileStatMap.delete(p);
      this.abnormalByPath.delete(p);
    }
    for (const [p, payload] of input.upserts) {
      const prev = this.notes.get(p);
      const meta = this.buildMetaFromPayload(payload, false);
      this.notes.set(p, meta);
      this.resolver.addPath(p);
      if (this.abnormalByPath.delete(p)) treeChanged = true;
      if (!this.treeNotePaths.has(p)) treeChanged = true;
      this.treeNotePaths.add(p);
      this.bumpTagCounts(meta.tags, 1);
      if (meta.sig) this.fileStatMap.set(p, meta.sig);
      else if (payload.sig) this.fileStatMap.set(p, payload.sig);
      if (!prev || prev.content !== meta.content) publishedChanged = true;
      if (!prev) {
        graphInputsDirty = true;
        treeChanged = true;
      }
    }
    const preAbnormal = new Map(this.abnormalByPath);
    if (input.abnormalSet) {
      for (const [p, reason] of input.abnormalSet) {
        if (preAbnormal.get(p) !== reason || preAbnormal.has(p) === false) treeChanged = true;
        this.abnormalByPath.set(p, reason);
        if (this.treeNotePaths.delete(p)) treeChanged = true;
        const existing = this.notes.get(p);
        if (existing && !input.upserts.has(p)) {
          this.bumpTagCounts(existing.tags, -1);
          this.clearSourceLinks(p, existing);
          this.notes.delete(p);
          removedFromNotes.add(p);
          this.resolver.removePath(p);
          graphInputsDirty = true;
          publishedChanged = true;
          treeChanged = true;
        }
        if (preAbnormal.get(p) !== reason || preAbnormal.has(p) === false) publishedChanged = true;
      }
    }
    if (input.abnormalDelete) {
      for (const p of input.abnormalDelete) {
        if (this.abnormalByPath.delete(p)) {
          treeChanged = true;
          publishedChanged = true;
        }
      }
    }
    if (input.folders) {
      const nextSet = new Set(input.folders);
      if (nextSet.size !== this.foldersSet.size || input.folders.some((f) => !this.foldersSet.has(f))) {
        this.folders = [...input.folders];
        this.foldersSet = nextSet;
        treeChanged = true;
        publishedChanged = true;
      }
    }
    for (const src of affectedSources) {
      const meta = this.notes.get(src);
      if (!meta) continue;
      this.resolveSourceLinksInPlace(meta);
      for (const t of this.outResolvedPaths.get(src) ?? []) dirtyBacklinkTargets.add(t);
      const prevMeta = oldMetaSnapshot.get(src);
      const prevGraphSig = oldGraphSigs.get(src) ?? "";
      if (!prevMeta || prevMeta.title !== meta.title || prevMeta.tagsKey !== meta.tags.join(" ") || prevGraphSig !== linksGraphSig(meta.links)) {
        graphInputsDirty = true;
      }
    }
    for (const t of dirtyBacklinkTargets) this.backlinkItemCache.delete(t);
    if (treeChanged || pathSetChangedPaths.size > 0) this.treeCache = null;
    if (graphInputsDirty) {
      this.graphDirty = true;
      this.graphModelCache = null;
      this.graphNodeByIdCache = /* @__PURE__ */ new Map();
      this.graphAdjDirty = true;
      this.localGraphCache.clear();
    }
    this.overviewCache = null;
    this.tagTreeCache = null;
    if (this.searchReadyFlag && this.miniSearch) {
      for (const p of removedFromNotes) {
        if (this.searchDocIds.has(p)) {
          this.miniSearch.discard(p);
          this.searchDocIds.delete(p);
        }
      }
      for (const [p] of input.upserts) {
        const meta = this.notes.get(p);
        if (!meta) continue;
        const doc = toSearchDoc(meta);
        if (this.searchDocIds.has(p)) this.miniSearch.replace(doc);
        else {
          this.miniSearch.add(doc);
          this.searchDocIds.add(p);
        }
      }
      this.searchPendingOps.clear();
    } else if (!this.searchReadyFlag) {
      for (const p of removedFromNotes) this.searchPendingOps.set(p, null);
      for (const [p] of input.upserts) {
        const meta = this.notes.get(p);
        if (meta) this.searchPendingOps.set(p, toSearchDoc(meta));
      }
    }
    if (publishedChanged) {
      if (input.bumpRevision) this.revision += 1;
      this.scheduleSnapshotSave();
      return true;
    }
    return false;
  }
  applyLocalPaths(changes, signal) {
    const upsertPaths = [...new Set(changes.upsertPaths ?? [])];
    const deletePaths = [...new Set(changes.deletePaths ?? [])];
    const run = this.enqueueTask(async () => {
      if (this.disposed) return { revision: this.revision };
      if (!this.metadataReadyFlag || !this.treeReadyFlag) {
        const { signal: sig, cleanup } = this.newAbortSignal(signal);
        try {
          await this.runFullColdBuildInner(sig);
        } finally {
          cleanup();
        }
        this.afterMetadataReadyScheduleSearch();
      }
      const canonicalRoot = await this.vaultFs.getCanonicalRoot();
      const upserts = /* @__PURE__ */ new Map();
      const abnormalSet = new Map(changes.abnormalSet ?? []);
      const sigUpdates = /* @__PURE__ */ new Map();
      await mapWithConcurrency(upsertPaths, 16, async (p) => {
        if (signal?.aborted) throw new KbError("CANCELLED", "Index build cancelled");
        try {
          const override = changes.contentOverrides?.get(p);
          if (override) {
            const sig = override.sig ?? await this.vaultFs.statFileSig(p);
            if (sig) {
              upserts.set(p, this.parseNotePayload(p, canonicalRoot, override.content, sig));
              sigUpdates.set(p, sig);
              abnormalSet.delete(p);
            }
            return;
          }
          const read = await this.readIndexedBody(p, signal);
          upserts.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
          sigUpdates.set(p, read.sig);
        } catch (err) {
          if (err instanceof KbError && err.code === "CANCELLED") throw err;
          if (err instanceof KbError && err.code === "NOT_FOUND") return;
          abnormalSet.set(p, err instanceof Error ? err.message : "Unreadable file");
          const st = await this.vaultFs.statFileSig(p);
          if (st) sigUpdates.set(p, st);
        }
      });
      const deletesSet = new Set(deletePaths);
      for (const p of deletePaths) {
        if (!p.toLowerCase().endsWith(".md")) {
          const prefix = `${p}/`;
          for (const known of this.notes.keys()) if (known.startsWith(prefix)) deletesSet.add(known);
          for (const known of this.treeNotePaths) if (known.startsWith(prefix)) deletesSet.add(known);
        }
      }
      const finalDeletes = /* @__PURE__ */ new Set();
      for (const p of deletesSet) if (!upserts.has(p)) finalDeletes.add(p);
      this.commitIncrementalInner({
        upserts,
        deletes: finalDeletes,
        abnormalSet,
        folders: changes.folders,
        sigUpdates,
        bumpRevision: true
      });
      const firstUpsert = upsertPaths[0] ? this.notes.get(upsertPaths[0]) : void 0;
      const metas = /* @__PURE__ */ new Map();
      for (const p of upsertPaths) {
        const m2 = this.notes.get(p);
        if (m2) metas.set(p, m2);
      }
      return { revision: this.revision, ...firstUpsert ? { meta: firstUpsert } : {}, metas };
    });
    run.catch(() => {
    });
    return run;
  }
  getFolders() {
    return [...this.foldersSet];
  }
  applyLocalFolders(folders) {
    const run = this.enqueueTask(async () => {
      if (this.disposed) return { revision: this.revision };
      if (!this.treeReadyFlag) {
        await this.runTreeOnlyInner();
      }
      const nextSet = /* @__PURE__ */ new Set();
      for (const f of folders) {
        nextSet.add(f);
        let parent = path3.posix.dirname(f);
        while (parent && parent !== ".") {
          nextSet.add(parent);
          parent = path3.posix.dirname(parent);
        }
      }
      const same = nextSet.size === this.foldersSet.size && [...nextSet].every((f) => this.foldersSet.has(f));
      if (!same) {
        this.folders = [...nextSet].sort(compareNames2);
        this.foldersSet = nextSet;
        this.treeCache = null;
        if (this.metadataReadyFlag) this.revision += 1;
        else this.revision = Math.max(this.revision, 1);
      }
      return { revision: this.revision };
    });
    run.catch(() => {
    });
    return run;
  }
  async runTreeOnlyInner() {
    const { signal, cleanup } = this.newAbortSignal();
    try {
      const scan = await this.vaultFs.scanFileSignatures(signal);
      this.applyTreeScanCommit(scan, true);
    } finally {
      cleanup();
    }
  }
  async runReconcileInner(signal) {
    const canonicalRoot = await this.vaultFs.getCanonicalRoot();
    this.startWatcher(canonicalRoot);
    const scan = await this.vaultFs.scanFileSignatures(signal);
    this.checkAborted(signal);
    const upsertPaths = [];
    const deletePaths = [];
    const abnormalSet = /* @__PURE__ */ new Map();
    const sizeAbnormalPaths = /* @__PURE__ */ new Set();
    for (const ab of scan.abnormal) {
      sizeAbnormalPaths.add(ab.path);
      const prevReason = this.abnormalByPath.get(ab.path);
      if (!this.notes.has(ab.path) || prevReason !== ab.reason) abnormalSet.set(ab.path, ab.reason);
    }
    const nowMs = Date.now();
    const nextDirtyPaths = new Set(this.watchDirtyPaths);
    const deferredWatchCandidates = [];
    let forcedBudget = 32;
    for (const note of scan.notes) {
      const sig = scan.sigMap.get(note.relPath);
      const cachedSig = this.fileStatMap.get(note.relPath);
      const isNew = !this.notes.has(note.relPath) && !this.abnormalByPath.has(note.relPath);
      const sigDiff = !sameFileSig(sig, cachedSig);
      const prevReason = this.abnormalByPath.get(note.relPath);
      const wasEncodingAbnormal = prevReason !== void 0 && !prevReason.startsWith("File exceeds maxNoteBytes");
      if (isNew || sigDiff || wasEncodingAbnormal) {
        upsertPaths.push(note.relPath);
        nextDirtyPaths.delete(note.relPath);
        continue;
      }
      const watchDirty = this.watchDirtyPaths.has(note.relPath) || this.hasWatchDirtyAncestor(note.relPath);
      if (watchDirty) {
        const lastRead = this.lastBodyReadAt.get(note.relPath) ?? 0;
        if (nowMs - lastRead > 2e3 && forcedBudget > 0) {
          upsertPaths.push(note.relPath);
          nextDirtyPaths.delete(note.relPath);
          forcedBudget--;
        } else {
          deferredWatchCandidates.push(note.relPath);
        }
      }
    }
    void deferredWatchCandidates;
    for (const p of this.fileStatMap.keys()) {
      if (!scan.sigMap.has(p)) deletePaths.push(p);
    }
    this.watchDirtyPaths = nextDirtyPaths;
    const parsedMap = /* @__PURE__ */ new Map();
    const sigUpdates = /* @__PURE__ */ new Map();
    await mapWithConcurrency(upsertPaths, 32, async (p) => {
      if (signal.aborted || this.disposed) throw new KbError("CANCELLED", "Index build cancelled");
      if (sizeAbnormalPaths.has(p) && abnormalSet.has(p) && !this.notes.has(p)) {
        const sig = scan.sigMap.get(p);
        if (sig) sigUpdates.set(p, sig);
        return;
      }
      try {
        const read = await this.readIndexedBody(p, signal);
        parsedMap.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
        sigUpdates.set(p, read.sig);
      } catch (err) {
        if (err instanceof KbError && err.code === "CANCELLED") throw err;
        abnormalSet.set(p, err instanceof Error ? err.message : "Unreadable file");
        const sig = scan.sigMap.get(p);
        if (sig) sigUpdates.set(p, sig);
      }
    });
    const commitUpserts = /* @__PURE__ */ new Map();
    for (const [p, payload] of parsedMap) {
      const prev = this.notes.get(p);
      if (prev && prev.content === payload.content) {
        sigUpdates.set(p, payload.sig);
        continue;
      }
      commitUpserts.set(p, payload);
    }
    for (const [p, reason] of [...abnormalSet.entries()]) {
      if (this.abnormalByPath.get(p) === reason && !this.notes.has(p)) abnormalSet.delete(p);
    }
    this.commitIncrementalInner({
      upserts: commitUpserts,
      deletes: new Set(deletePaths),
      abnormalSet,
      folders: scan.folders,
      sigUpdates,
      bumpRevision: true
    });
  }
  hasWatchDirtyAncestor(relPath) {
    if (this.watchDirtyPaths.size === 0) return false;
    for (const dirty of this.watchDirtyPaths) {
      if (relPath.startsWith(`${dirty}/`)) return true;
    }
    return false;
  }
  startWatcher(canonicalRoot) {
    if (this.watcher || this.disposed) return;
    try {
      this.watcher = watch(canonicalRoot, { recursive: true }, (_event, filename) => {
        if (this.disposed) return;
        if (!filename || typeof filename !== "string") {
          if (this.watchDebounceTimer) clearTimeout(this.watchDebounceTimer);
          this.watchDebounceTimer = setTimeout(() => {
            this.watchDebounceTimer = null;
            this.onExternalDirtyCallback?.();
          }, 250);
          this.watchDebounceTimer.unref?.();
          this.onExternalDirtyCallback?.();
          return;
        }
        const norm = filename.replace(/\\/g, "/").replace(/^\/+/, "");
        if (!norm || this.isWatchIgnored(norm)) return;
        this.watchDirtyPaths.add(norm);
        if (this.watchDebounceTimer) clearTimeout(this.watchDebounceTimer);
        this.watchDebounceTimer = setTimeout(() => {
          this.watchDebounceTimer = null;
          this.onExternalDirtyCallback?.();
        }, 250);
        this.watchDebounceTimer.unref?.();
      });
      this.watcher.unref();
      this.watcher.on("error", () => {
        try {
          this.watcher?.close();
        } catch {
        }
        this.watcher = null;
      });
    } catch {
      this.watcher = null;
    }
  }
  isWatchIgnored(rel) {
    return this.vaultFs.isIgnored(rel) || rel.startsWith(".kb-tmp-") || rel.includes("/.kb-tmp-");
  }
  getNoteMeta(relPath) {
    return this.notes.get(relPath);
  }
  getMetaForFreshRead(relPath, readContent, readSig) {
    const cached = this.notes.get(relPath);
    if (this.metadataReadyFlag && cached && cached.content === readContent) {
      return cached;
    }
    const canonicalRoot = this.vaultFs.rootPath;
    const payload = this.parseNotePayload(relPath, canonicalRoot, readContent, readSig);
    if (this.metadataReadyFlag) {
      const meta = this.buildMetaFromPayload(payload);
      meta.links = this.computeLinksForMeta(meta);
      return meta;
    }
    const savedResolver = this.resolver;
    const tempResolver = new WikilinkResolverIndex(this.treeNotePaths);
    this.resolver = tempResolver;
    try {
      const meta = this.buildMetaFromPayload(payload);
      meta.links = this.computeLinksForMeta(meta);
      return meta;
    } finally {
      this.resolver = savedResolver;
    }
  }
  getTree() {
    if (this.treeCache) return this.treeCache;
    const rootChildren = [];
    const folderMap = /* @__PURE__ */ new Map();
    const ensureFolder = (folderPath) => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const node = { name: path3.posix.basename(folderPath), path: folderPath, kind: "folder", children: [] };
      folderMap.set(folderPath, node);
      const parent = path3.posix.dirname(folderPath);
      if (parent === ".") rootChildren.push(node);
      else ensureFolder(parent).children.push(node);
      return node;
    };
    const addLeaf = (relPath, kind, reason) => {
      const leaf = { name: path3.posix.basename(relPath), path: relPath, kind, reason };
      const parent = path3.posix.dirname(relPath);
      if (parent === ".") rootChildren.push(leaf);
      else ensureFolder(parent).children.push(leaf);
    };
    for (const folder of this.folders) ensureFolder(folder);
    for (const relPath of [...this.treeNotePaths].sort(compareCodeUnitLocal)) addLeaf(relPath, "note");
    const abnormalSorted = [...this.abnormalByPath.entries()].sort((a2, b) => compareCodeUnitLocal(a2[0], b[0]));
    for (const [abPath, reason] of abnormalSorted) addLeaf(abPath, "abnormal", reason);
    const sortTree = (nodes) => {
      nodes.sort((a2, b) => {
        if (a2.kind === "folder" && b.kind !== "folder") return -1;
        if (a2.kind !== "folder" && b.kind === "folder") return 1;
        return compareNames2(a2.name, b.name);
      });
      for (const n of nodes) if (n.children) sortTree(n.children);
    };
    sortTree(rootChildren);
    this.treeCache = rootChildren;
    return rootChildren;
  }
  getGraph() {
    if (!this.graphDirty && this.graphModelCache) return this.graphModelCache;
    const folderOf = (relPath) => relPath.includes("/") ? relPath.slice(0, relPath.indexOf("/")) : "";
    const nodes = [];
    const links = [];
    for (const note of this.notes.values()) {
      nodes.push({ id: note.relPath, label: note.title, group: folderOf(note.relPath), tags: note.tags });
      for (const link2 of note.links) {
        if (link2.ambiguousCandidates && link2.ambiguousCandidates.length > 1) {
          links.push({ source: note.relPath, ambiguous: true });
          continue;
        }
        if (link2.resolvedPath) {
          links.push({ source: note.relPath, target: link2.resolvedPath });
          continue;
        }
        let createPath;
        try {
          createPath = link2.kind === "markdown" ? normalizeRelativeLink(note.relPath, link2.target) : validateVaultRelativePath(/\.md$/i.test(link2.target) ? link2.target : `${link2.target}.md`);
        } catch {
          continue;
        }
        links.push({
          source: note.relPath,
          placeholder: {
            id: `missing:${createPath.toLowerCase()}`,
            label: path3.posix.basename(createPath, ".md"),
            group: folderOf(createPath),
            path: createPath
          }
        });
      }
    }
    const data = buildGraph({ nodes, links });
    this.graphModelCache = data;
    this.graphNodeByIdCache = new Map(data.nodes.map((n) => [n.id, n]));
    this.graphDirty = false;
    this.graphAdjDirty = true;
    this.localGraphCache.clear();
    return data;
  }
  getLocalGraph(relPath, depth = 1) {
    this.ensureGraphAdjacency();
    const cleanDepth = localDepthValue(depth);
    const cacheKey = `${this.revision}\0${relPath}\0${cleanDepth}`;
    const hit = this.localGraphCache.get(cacheKey);
    if (hit) return hit;
    const graph = this.getGraph();
    const nodeById = this.graphNodeByIdCache;
    if (!nodeById.has(relPath)) {
      const empty = { nodes: [], edges: [] };
      this.localGraphCache.set(cacheKey, empty);
      return empty;
    }
    const seen = /* @__PURE__ */ new Set([relPath]);
    let frontier = [relPath];
    for (let level = 0; level < cleanDepth && frontier.length > 0; level++) {
      const next = [];
      for (const id of frontier) {
        for (const neighbor of this.graphAdj.get(id) ?? []) {
          if (seen.has(neighbor)) continue;
          seen.add(neighbor);
          next.push(neighbor);
        }
      }
      frontier = next;
    }
    const nodes = [...seen].map((id) => nodeById.get(id)).filter(Boolean).sort((a2, b) => compareCodeUnit2(a2.id, b.id));
    const edges = graph.edges.filter((e) => seen.has(e.source) && seen.has(e.target));
    const data = { nodes, edges };
    if (this.localGraphCache.size >= 64) {
      const firstKey = this.localGraphCache.keys().next().value;
      if (firstKey !== void 0) this.localGraphCache.delete(firstKey);
    }
    this.localGraphCache.set(cacheKey, data);
    return data;
  }
  getBacklinks(targetRelPath) {
    const cached = this.backlinkItemCache.get(targetRelPath);
    if (cached) return cached;
    const sources = this.inLinkSources.get(targetRelPath);
    const items = [];
    if (sources) {
      for (const src of sources) {
        const note = this.notes.get(src);
        if (!note) continue;
        for (const link2 of note.links) {
          if (link2.ambiguousCandidates && link2.ambiguousCandidates.length > 1) continue;
          if (link2.resolvedPath !== targetRelPath) continue;
          const lineText = note.lines[link2.line - 1] ?? "";
          items.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            line: link2.line,
            excerpt: lineText.trim().slice(0, 160),
            kind: link2.kind
          });
        }
      }
    }
    items.sort((a2, b) => compareNames2(a2.sourcePath, b.sourcePath) || a2.line - b.line);
    this.backlinkItemCache.set(targetRelPath, items);
    return items;
  }
  getOverview() {
    if (this.overviewCache) return this.overviewCache;
    const orphanNotes = [];
    const brokenLinks = [];
    for (const note of this.notes.values()) {
      if ((this.resolvedOutCounts.get(note.relPath) ?? 0) === 0 && (this.inLinkSources.get(note.relPath)?.size ?? 0) === 0) {
        orphanNotes.push({ path: note.relPath, title: note.title });
      }
      for (const link2 of note.links) {
        if (link2.ambiguousCandidates && link2.ambiguousCandidates.length > 1) continue;
        if (link2.resolvedPath) continue;
        if (link2.broken) {
          brokenLinks.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            target: link2.target,
            line: link2.line,
            kind: link2.kind
          });
        }
      }
    }
    orphanNotes.sort((a2, b) => compareNames2(a2.path, b.path));
    const tags = [...this.tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a2, b) => b.count - a2.count || compareNames2(a2.tag, b.tag));
    brokenLinks.sort((a2, b) => compareNames2(a2.sourcePath, b.sourcePath) || a2.line - b.line);
    const abnormalFiles = [...this.abnormalByPath.entries()].map(([path7, reason]) => ({ path: path7, reason })).sort((a2, b) => compareNames2(a2.path, b.path));
    const overview = {
      vaultId: this.vaultId,
      revision: this.revision,
      noteCount: this.notes.size,
      linkCount: this.linkCountTotal,
      tagCount: tags.length,
      tags,
      orphanNotes,
      brokenLinks,
      abnormalFiles
    };
    this.overviewCache = overview;
    return overview;
  }
  getTagTree() {
    if (this.tagTreeCache) return this.tagTreeCache;
    const counts = /* @__PURE__ */ new Map();
    for (const note of this.notes.values()) {
      const own = /* @__PURE__ */ new Set();
      for (const tag of note.tags) {
        const parts = tag.split("/").filter(Boolean);
        for (let i = 1; i <= parts.length; i++) own.add(parts.slice(0, i).join("/"));
      }
      for (const tag of own) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const roots = [];
    const byId = /* @__PURE__ */ new Map();
    for (const id of [...counts.keys()].sort(compareNames2)) {
      const node = { id, label: id.slice(id.lastIndexOf("/") + 1), count: counts.get(id) };
      byId.set(id, node);
      const parentPath = id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : "";
      const parent = byId.get(parentPath);
      if (parent) (parent.children ??= []).push(node);
      else roots.push(node);
    }
    this.tagTreeCache = roots;
    return roots;
  }
  quickOpen(query, limit = 20, forCompletion = false) {
    const cleanLimit = Math.max(1, limit);
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();
    const candidates = [];
    for (const n of this.notes.values()) {
      if (!trimmed || n.titleLower.includes(lower) || n.pathLower.includes(lower)) candidates.push(n);
    }
    candidates.sort((a2, b) => {
      const ap = lower && a2.titleLower.startsWith(lower) ? 0 : 1;
      const bp = lower && b.titleLower.startsWith(lower) ? 0 : 1;
      return ap - bp || compareCodeUnit2(a2.relPath, b.relPath);
    });
    const out = [];
    for (const n of candidates.slice(0, cleanLimit)) {
      const hit = {
        path: n.relPath,
        title: n.title,
        score: trimmed ? n.titleLower.startsWith(lower) ? 1 : 0.5 : 1,
        matchedInTitle: trimmed ? n.titleLower.includes(lower) : true,
        tags: n.tags
      };
      if (forCompletion) {
        const stem = path3.posix.basename(n.relPath).replace(/\.md$/i, "");
        hit.insertText = this.resolver.basenameLowerCount(stem.toLowerCase()) > 1 ? n.relPath.replace(/\.md$/i, "") : stem;
      }
      out.push(hit);
    }
    return out;
  }
  resolveTargets(targets) {
    const result = {};
    for (const t of targets) {
      if (typeof t !== "string" || !t.trim()) continue;
      const r = this.resolver.resolveTarget(t);
      const item = {};
      if (r.resolvedPath !== void 0) item.resolvedPath = r.resolvedPath;
      if (r.ambiguousCandidates !== void 0) item.ambiguousCandidates = [...r.ambiguousCandidates];
      result[t] = item;
    }
    return result;
  }
  getCandidateSourcePaths(targetRelPath) {
    const set2 = new Set(this.inLinkSources.get(targetRelPath) ?? []);
    for (const key of lookupKeysForPath(targetRelPath)) {
      for (const src of this.sourcesByLookupKey.get(key) ?? []) set2.add(src);
    }
    return [...set2];
  }
  getFileSig(relPath) {
    return this.fileStatMap.get(relPath);
  }
  refreshSingleNoteFromDisk(relPath, content, sig) {
    const canonicalRoot = this.vaultFs.rootPath;
    const payload = this.parseNotePayload(relPath, canonicalRoot, content, sig);
    this.commitIncrementalInner({
      upserts: /* @__PURE__ */ new Map([[relPath, payload]]),
      sigUpdates: /* @__PURE__ */ new Map([[relPath, sig]]),
      bumpRevision: true
    });
  }
  searchFullText(query, tagsFilter, limit = 30) {
    const trimmed = query.trim();
    const requiredTags = (tagsFilter ?? []).map((t) => t.replace(/^#/, "").trim()).filter(Boolean);
    const matchesTags = (note) => requiredTags.every((t) => note.tags.some((tag) => tag === t || tag.startsWith(`${t}/`)));
    if (!trimmed) {
      return [...this.notes.values()].filter(matchesTags).sort((a2, b) => compareNames2(a2.relPath, b.relPath)).slice(0, limit).map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }
    const candidates = /* @__PURE__ */ new Map();
    if (this.miniSearch && this.searchReadyFlag) {
      for (const hit of this.miniSearch.search(trimmed)) {
        candidates.set(String(hit.id), hit.score);
      }
    }
    const terms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    for (const note of this.notes.values()) {
      if (!matchesTags(note)) continue;
      const haystack = `${note.title}
${note.relPath}
${note.content}`.toLowerCase();
      if (terms.every((t) => haystack.includes(t)) && !candidates.has(note.relPath)) {
        candidates.set(note.relPath, 1);
      }
    }
    const hits = [];
    for (const [relPath, score] of candidates.entries()) {
      const note = this.notes.get(relPath);
      if (!note || !matchesTags(note)) continue;
      const lowerTitle = note.title.toLowerCase();
      const matchedInTitle = terms.every((t) => lowerTitle.includes(t));
      let line;
      let excerpt;
      for (let i = 0; i < note.lines.length; i++) {
        const lineText = note.lines[i];
        const lowerLine = lineText.toLowerCase();
        if (terms.some((t) => lowerLine.includes(t))) {
          line = i + 1;
          excerpt = lineText.trim().slice(0, 180);
          break;
        }
      }
      hits.push({ path: note.relPath, title: note.title, score, matchedInTitle, tags: note.tags, line, excerpt });
    }
    hits.sort((a2, b) => {
      if (a2.matchedInTitle !== b.matchedInTitle) return a2.matchedInTitle ? -1 : 1;
      if (b.score !== a2.score) return b.score - a2.score;
      return compareNames2(a2.path, b.path);
    });
    return hits.slice(0, limit);
  }
  planRenameEdits(oldRelPath, newRelPath) {
    const editsByFile = /* @__PURE__ */ new Map();
    if (!this.notes.get(oldRelPath)) return { editsByFile, plan: [], skippedAmbiguous: 0 };
    const candidateSources = new Set(this.getCandidateSourcePaths(oldRelPath));
    const newStem = path3.posix.basename(newRelPath).replace(/\.md$/i, "");
    const newTargetIdent = this.computeFutureWikilinkIdentifier(oldRelPath, newRelPath, newStem);
    const editsBySource = /* @__PURE__ */ new Map();
    const countsBySource = /* @__PURE__ */ new Map();
    let skippedAmbiguous = 0;
    for (const src of candidateSources) {
      const note = this.notes.get(src);
      if (!note) continue;
      for (const l of note.links) {
        if (l.kind === "wikilink" && l.ambiguousCandidates && l.ambiguousCandidates.includes(oldRelPath)) {
          skippedAmbiguous++;
          continue;
        }
        if (src === oldRelPath || l.resolvedPath !== oldRelPath) continue;
        const span = getLinkSpan(l);
        const line0 = l.line - 1;
        const lineText = note.lines[line0] ?? "";
        let startChar = span?.startChar ?? lineText.indexOf(l.raw);
        let endChar = span?.endChar ?? startChar + l.raw.length;
        if (startChar < 0 || lineText.slice(startChar, endChar) !== l.raw) {
          startChar = lineText.indexOf(l.raw);
          endChar = startChar + l.raw.length;
        }
        if (startChar < 0) continue;
        const newText = l.kind === "wikilink" ? this.formatWikilinkReplacement(l, newTargetIdent) : this.formatMarkdownReplacement(note.relPath, newRelPath, l);
        const list = editsBySource.get(src) ?? [];
        list.push({ line0, startChar, endChar, text: newText, kind: l.kind });
        editsBySource.set(src, list);
        const c2 = countsBySource.get(src) ?? { wiki: 0, md: 0 };
        if (l.kind === "wikilink") c2.wiki++;
        else c2.md++;
        countsBySource.set(src, c2);
      }
    }
    for (const [src, list] of editsBySource) {
      const note = this.notes.get(src);
      if (!note) continue;
      const lines = [...note.lines];
      const byLine = /* @__PURE__ */ new Map();
      for (const e of list) {
        const arr = byLine.get(e.line0) ?? [];
        arr.push(e);
        byLine.set(e.line0, arr);
      }
      for (const [line0, arr] of byLine) {
        arr.sort((a2, b) => b.startChar - a2.startChar || b.endChar - a2.endChar);
        let cur = lines[line0] ?? "";
        for (const e of arr) {
          if (e.startChar < 0 || e.endChar > cur.length) continue;
          cur = cur.slice(0, e.startChar) + e.text + cur.slice(e.endChar);
        }
        lines[line0] = cur;
      }
      const c2 = countsBySource.get(src);
      if (c2.wiki === 0 && c2.md === 0) continue;
      const kind = c2.wiki > 0 && c2.md > 0 ? "both" : c2.wiki > 0 ? "wikilink" : "markdown";
      editsByFile.set(src, { newContent: lines.join(note.content.includes("\r\n") ? "\r\n" : "\n"), kind, editCount: c2.wiki + c2.md });
    }
    const plan = [...editsByFile.entries()].map(([sourcePath, info]) => ({ sourcePath, editCount: info.editCount, kind: info.kind })).sort((a2, b) => compareNames2(a2.sourcePath, b.sourcePath));
    return { editsByFile, plan, skippedAmbiguous };
  }
  computeFutureWikilinkIdentifier(oldRelPath, newRelPath, newStem) {
    const stemCandidates = this.resolver.listStemLower(newStem.toLowerCase()).filter((p) => p !== oldRelPath && p !== newRelPath);
    const futureStemPaths = [...stemCandidates, newRelPath];
    if (futureStemPaths.length <= 1) return newStem;
    const newNoMd = newRelPath.replace(/\.md$/i, "");
    const tokens = newNoMd.split("/");
    for (let depth = 2; depth <= tokens.length; depth++) {
      const cand = tokens.slice(-depth).join("/");
      const candLower = cand.toLowerCase();
      const conflicts = futureStemPaths.some((other) => {
        if (other === newRelPath) return false;
        const otherNoMd = other.replace(/\.md$/i, "");
        return otherNoMd.toLowerCase() === candLower || otherNoMd.toLowerCase().endsWith(`/${candLower}`);
      });
      if (!conflicts) return cand;
    }
    return newNoMd;
  }
  formatWikilinkReplacement(link2, newIdent) {
    const raw = link2.raw;
    const bang = raw.startsWith("!") ? "!" : "";
    const inner = raw.replace(/^!?\[\[/, "").replace(/\]\]$/, "");
    const pipeIdx = inner.indexOf("|");
    const pipePart = pipeIdx >= 0 ? inner.slice(pipeIdx) : "";
    const targetAndHeading = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
    const hashIdx = targetAndHeading.indexOf("#");
    const headPart = hashIdx >= 0 ? targetAndHeading.slice(hashIdx) : "";
    return `${bang}[[${newIdent}${headPart}${pipePart}]]`;
  }
  formatMarkdownReplacement(fromRelPath, newRelPath, link2) {
    const fromDir = path3.posix.dirname(fromRelPath);
    let nextRel = path3.posix.relative(fromDir === "." ? "" : fromDir, newRelPath);
    if (!nextRel.startsWith(".")) nextRel = `./${nextRel}`;
    const suffix = link2.heading ? `#${link2.heading}` : "";
    return `[${link2.alias ?? path3.posix.basename(newRelPath, ".md")}](${nextRel}${suffix})`;
  }
  /** 快照导出（供 .foam/cache 序列化） */
  exportSnapshotNotes() {
    const out = [];
    for (const meta of this.notes.values()) {
      const sig = meta.sig ?? this.fileStatMap.get(meta.relPath);
      if (!sig) continue;
      out.push({ relPath: meta.relPath, content: meta.content, title: meta.title, headings: meta.headings, tags: meta.tags, rawLinks: meta.rawLinks, lines: meta.lines, sig });
    }
    return out;
  }
  scheduleSnapshotSave() {
    if (!this.options.persistentIndexCache || !this.options.saveSnapshot || this.disposed || !this.metadataReadyFlag) return;
    this.snapshotDirty = true;
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = setTimeout(() => {
      this.snapshotTimer = null;
      this.flushSnapshot().catch(() => {
      });
    }, 5e3);
    this.snapshotTimer.unref?.();
  }
  async flushSnapshot() {
    if (!this.options.persistentIndexCache || !this.options.saveSnapshot || this.disposed || !this.metadataReadyFlag) return;
    if (this.snapshotInFlight) {
      await this.snapshotInFlight.catch(() => {
      });
    }
    if (!this.snapshotDirty || this.disposed) return;
    this.snapshotDirty = false;
    const data = this.exportSnapshotNotes();
    const p = this.options.saveSnapshot({ notes: data });
    this.snapshotInFlight = p;
    try {
      await p;
    } catch {
    } finally {
      if (this.snapshotInFlight === p) this.snapshotInFlight = null;
    }
  }
  waitForIdleTimers() {
    return this.snapshotInFlight ?? Promise.resolve();
  }
};

// src/host/index-snapshot.ts
import { createHash as createHash2, randomUUID as randomUUID2 } from "node:crypto";
import fs2 from "node:fs/promises";
import path4 from "node:path";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
var gzipAsync = promisify(gzip);
var gunzipAsync = promisify(gunzip);
var MAGIC = "dsh-kb-index";
var FORMAT_VERSION = 1;
var MAX_COMPRESSED_BYTES = 512 * 1024 * 1024;
var MAX_TOTAL_CONTENT_BYTES = 200 * 1024 * 1024;
var PARSE_CHUNK = 400;
function computeSnapshotConfigHash(config) {
  return createHash2("sha1").update(JSON.stringify([[...config.ignoreGlobs].sort(), config.maxNoteBytes])).digest("hex");
}
function contentSha256(content) {
  return createHash2("sha256").update(content, "utf8").digest("hex").slice(0, 32);
}
function snapshotPaths(vaultRoot) {
  const dir = path4.join(vaultRoot, ".foam", "cache");
  return { dir, file: path4.join(dir, "index-snapshot.json.gz") };
}
var isValidSig = (s) => Array.isArray(s) && s.length === 4 && s.every((n) => typeof n === "number" && Number.isFinite(n));
async function loadIndexSnapshot(options) {
  if (!options.enabled) return null;
  try {
    const { file } = snapshotPaths(options.vaultRoot);
    const st = await fs2.stat(file);
    if (!st.isFile() || st.size > MAX_COMPRESSED_BYTES || st.size < 32) return null;
    const compressed = await fs2.readFile(file);
    const decompressed = await gunzipAsync(compressed);
    if (options.signal?.aborted) return null;
    const text = decompressed.toString("utf8");
    const lines = text.split("\n");
    if (lines.length < 3) return null;
    const lastIdx = lines.length - 1;
    const endEmpty = lines[lastIdx] === "";
    const trailerLineIdx = endEmpty ? lastIdx - 1 : lastIdx;
    if (trailerLineIdx < 2) return null;
    const header = JSON.parse(lines[0]);
    if (!header || header.magic !== MAGIC || header.v !== FORMAT_VERSION || header.root !== options.vaultRoot || header.cfg !== options.configHash) return null;
    const trailer = JSON.parse(lines[trailerLineIdx]);
    if (!trailer || trailer.end !== true || typeof trailer.count !== "number" || typeof trailer.sum !== "string") return null;
    const recordLines = lines.slice(1, trailerLineIdx);
    if (recordLines.length !== trailer.count || header.count !== trailer.count) return null;
    const checksum = createHash2("sha1");
    const records = /* @__PURE__ */ new Map();
    let totalContentBytes = 0;
    for (let i = 0; i < recordLines.length; i++) {
      const line = recordLines[i];
      checksum.update(line, "utf8");
      checksum.update("\n", "utf8");
      const obj = JSON.parse(line);
      if (!obj || typeof obj.p !== "string" || !isValidSig(obj.s) || typeof obj.t !== "string" || typeof obj.c !== "string") return null;
      if (!Array.isArray(obj.tg) || !Array.isArray(obj.h) || !Array.isArray(obj.rl) || typeof obj.sha !== "string") return null;
      if (obj.s[0] > options.maxNoteBytes) return null;
      totalContentBytes += Buffer.byteLength(obj.c, "utf8");
      if (totalContentBytes > MAX_TOTAL_CONTENT_BYTES) return null;
      if (contentSha256(obj.c) !== obj.sha) return null;
      const content = obj.c;
      const splitLines = content.split(/\r?\n/);
      records.set(obj.p, {
        relPath: obj.p,
        content,
        title: obj.t,
        headings: obj.h,
        tags: obj.tg.filter((t) => typeof t === "string"),
        rawLinks: obj.rl,
        lines: splitLines,
        sig: obj.s
      });
      if ((i + 1) % PARSE_CHUNK === 0) {
        if (options.signal?.aborted) return null;
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    if (checksum.digest("hex") !== trailer.sum) return null;
    if (records.size !== trailer.count) return null;
    return records;
  } catch {
    return null;
  }
}
async function saveIndexSnapshot(options) {
  if (!options.enabled || options.notes.length === 0) return;
  if (options.shouldCancel?.()) return;
  const ordered = [...options.notes].sort((a2, b) => a2.relPath < b.relPath ? -1 : a2.relPath > b.relPath ? 1 : 0);
  const recordLines = [];
  const hash = createHash2("sha1");
  let totalBytes = 0;
  for (let i = 0; i < ordered.length; i++) {
    const n = ordered[i];
    if (n.content.length > options.notes.length * 1e5 && n.content.length > MAX_TOTAL_CONTENT_BYTES) return;
    totalBytes += Buffer.byteLength(n.content, "utf8");
    if (totalBytes > MAX_TOTAL_CONTENT_BYTES) return;
    const payload = {
      p: n.relPath,
      s: n.sig,
      t: n.title,
      tg: n.tags,
      h: n.headings,
      rl: n.rawLinks,
      sha: contentSha256(n.content),
      c: n.content
    };
    const line = JSON.stringify(payload);
    recordLines.push(line);
    hash.update(line, "utf8");
    hash.update("\n", "utf8");
    if ((i + 1) % 1e3 === 0) {
      if (options.shouldCancel?.()) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  const headerLine = JSON.stringify({
    magic: MAGIC,
    v: FORMAT_VERSION,
    root: options.vaultRoot,
    cfg: options.configHash,
    count: recordLines.length
  });
  const trailerLine = JSON.stringify({ end: true, count: recordLines.length, sum: hash.digest("hex") });
  const ndjson = `${headerLine}
${recordLines.join("\n")}
${trailerLine}
`;
  const compressed = await gzipAsync(Buffer.from(ndjson, "utf8"), { level: 1 });
  if (options.shouldCancel?.()) return;
  const { dir, file } = snapshotPaths(options.vaultRoot);
  await fs2.mkdir(dir, { recursive: true });
  const tmp = path4.join(dir, `.index-snapshot-${process.pid}-${randomUUID2()}.tmp`);
  try {
    await fs2.writeFile(tmp, compressed, { flag: "wx" });
    if (options.shouldCancel?.()) {
      await fs2.rm(tmp, { force: true });
      return;
    }
    await fs2.rename(tmp, file);
  } catch (err) {
    await fs2.rm(tmp, { force: true }).catch(() => {
    });
    throw err;
  }
}

// src/host/layout-manager.ts
import { createHash as createHash3, randomUUID as randomUUID3 } from "node:crypto";
import fs3 from "node:fs/promises";
import path5 from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

// node_modules/d3-quadtree/dist/d3-quadtree.mjs
function tree_add(d) {
  const x = +this._x.call(null, d), y = +this._y.call(null, d);
  return add(this.cover(x, y), x, y, d);
}
function add(tree, x, y, d) {
  if (isNaN(x) || isNaN(y)) return tree;
  var parent, node = tree._root, leaf = { data: d }, x0 = tree._x0, y0 = tree._y0, x1 = tree._x1, y1 = tree._y1, xm, ym, xp, yp, right, bottom, i, j;
  if (!node) return tree._root = leaf, tree;
  while (node.length) {
    if (right = x >= (xm = (x0 + x1) / 2)) x0 = xm;
    else x1 = xm;
    if (bottom = y >= (ym = (y0 + y1) / 2)) y0 = ym;
    else y1 = ym;
    if (parent = node, !(node = node[i = bottom << 1 | right])) return parent[i] = leaf, tree;
  }
  xp = +tree._x.call(null, node.data);
  yp = +tree._y.call(null, node.data);
  if (x === xp && y === yp) return leaf.next = node, parent ? parent[i] = leaf : tree._root = leaf, tree;
  do {
    parent = parent ? parent[i] = new Array(4) : tree._root = new Array(4);
    if (right = x >= (xm = (x0 + x1) / 2)) x0 = xm;
    else x1 = xm;
    if (bottom = y >= (ym = (y0 + y1) / 2)) y0 = ym;
    else y1 = ym;
  } while ((i = bottom << 1 | right) === (j = (yp >= ym) << 1 | xp >= xm));
  return parent[j] = node, parent[i] = leaf, tree;
}
function addAll(data) {
  if (!Array.isArray(data)) data = Array.from(data);
  const n = data.length;
  const xz = new Float64Array(n);
  const yz = new Float64Array(n);
  let x0 = Infinity, y0 = x0, x1 = -x0, y1 = x1;
  for (let i = 0, d, x, y; i < n; ++i) {
    if (isNaN(x = +this._x.call(null, d = data[i])) || isNaN(y = +this._y.call(null, d))) {
      xz[i] = NaN;
      continue;
    }
    xz[i] = x;
    yz[i] = y;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x0 > x1 || y0 > y1) return this;
  this.cover(x0, y0).cover(x1, y1);
  for (let i = 0; i < n; ++i) {
    add(this, xz[i], yz[i], data[i]);
  }
  return this;
}
function tree_cover(x, y) {
  if (isNaN(x = +x) || isNaN(y = +y)) return this;
  var x0 = this._x0, y0 = this._y0, x1 = this._x1, y1 = this._y1;
  if (isNaN(x0)) {
    x1 = (x0 = Math.floor(x)) + 1;
    y1 = (y0 = Math.floor(y)) + 1;
  } else {
    var z2 = x1 - x0 || 1, node = this._root, parent, i;
    while (x0 > x || x >= x1 || y0 > y || y >= y1) {
      i = (y < y0) << 1 | x < x0;
      parent = new Array(4), parent[i] = node, node = parent, z2 *= 2;
      switch (i) {
        case 0:
          x1 = x0 + z2, y1 = y0 + z2;
          break;
        case 1:
          x0 = x1 - z2, y1 = y0 + z2;
          break;
        case 2:
          x1 = x0 + z2, y0 = y1 - z2;
          break;
        case 3:
          x0 = x1 - z2, y0 = y1 - z2;
          break;
      }
    }
    if (this._root && this._root.length) this._root = node;
  }
  this._x0 = x0;
  this._y0 = y0;
  this._x1 = x1;
  this._y1 = y1;
  return this;
}
function tree_data() {
  var data = [];
  this.visit(function(node) {
    if (!node.length) do
      data.push(node.data);
    while (node = node.next);
  });
  return data;
}
function tree_extent(_) {
  return arguments.length ? this.cover(+_[0][0], +_[0][1]).cover(+_[1][0], +_[1][1]) : isNaN(this._x0) ? void 0 : [[this._x0, this._y0], [this._x1, this._y1]];
}
function Quad(node, x0, y0, x1, y1) {
  this.node = node;
  this.x0 = x0;
  this.y0 = y0;
  this.x1 = x1;
  this.y1 = y1;
}
function tree_find(x, y, radius) {
  var data, x0 = this._x0, y0 = this._y0, x1, y1, x2, y2, x3 = this._x1, y3 = this._y1, quads = [], node = this._root, q, i;
  if (node) quads.push(new Quad(node, x0, y0, x3, y3));
  if (radius == null) radius = Infinity;
  else {
    x0 = x - radius, y0 = y - radius;
    x3 = x + radius, y3 = y + radius;
    radius *= radius;
  }
  while (q = quads.pop()) {
    if (!(node = q.node) || (x1 = q.x0) > x3 || (y1 = q.y0) > y3 || (x2 = q.x1) < x0 || (y2 = q.y1) < y0) continue;
    if (node.length) {
      var xm = (x1 + x2) / 2, ym = (y1 + y2) / 2;
      quads.push(
        new Quad(node[3], xm, ym, x2, y2),
        new Quad(node[2], x1, ym, xm, y2),
        new Quad(node[1], xm, y1, x2, ym),
        new Quad(node[0], x1, y1, xm, ym)
      );
      if (i = (y >= ym) << 1 | x >= xm) {
        q = quads[quads.length - 1];
        quads[quads.length - 1] = quads[quads.length - 1 - i];
        quads[quads.length - 1 - i] = q;
      }
    } else {
      var dx = x - +this._x.call(null, node.data), dy = y - +this._y.call(null, node.data), d2 = dx * dx + dy * dy;
      if (d2 < radius) {
        var d = Math.sqrt(radius = d2);
        x0 = x - d, y0 = y - d;
        x3 = x + d, y3 = y + d;
        data = node.data;
      }
    }
  }
  return data;
}
function tree_remove(d) {
  if (isNaN(x = +this._x.call(null, d)) || isNaN(y = +this._y.call(null, d))) return this;
  var parent, node = this._root, retainer, previous, next, x0 = this._x0, y0 = this._y0, x1 = this._x1, y1 = this._y1, x, y, xm, ym, right, bottom, i, j;
  if (!node) return this;
  if (node.length) while (true) {
    if (right = x >= (xm = (x0 + x1) / 2)) x0 = xm;
    else x1 = xm;
    if (bottom = y >= (ym = (y0 + y1) / 2)) y0 = ym;
    else y1 = ym;
    if (!(parent = node, node = node[i = bottom << 1 | right])) return this;
    if (!node.length) break;
    if (parent[i + 1 & 3] || parent[i + 2 & 3] || parent[i + 3 & 3]) retainer = parent, j = i;
  }
  while (node.data !== d) if (!(previous = node, node = node.next)) return this;
  if (next = node.next) delete node.next;
  if (previous) return next ? previous.next = next : delete previous.next, this;
  if (!parent) return this._root = next, this;
  next ? parent[i] = next : delete parent[i];
  if ((node = parent[0] || parent[1] || parent[2] || parent[3]) && node === (parent[3] || parent[2] || parent[1] || parent[0]) && !node.length) {
    if (retainer) retainer[j] = node;
    else this._root = node;
  }
  return this;
}
function removeAll(data) {
  for (var i = 0, n = data.length; i < n; ++i) this.remove(data[i]);
  return this;
}
function tree_root() {
  return this._root;
}
function tree_size() {
  var size = 0;
  this.visit(function(node) {
    if (!node.length) do
      ++size;
    while (node = node.next);
  });
  return size;
}
function tree_visit(callback) {
  var quads = [], q, node = this._root, child, x0, y0, x1, y1;
  if (node) quads.push(new Quad(node, this._x0, this._y0, this._x1, this._y1));
  while (q = quads.pop()) {
    if (!callback(node = q.node, x0 = q.x0, y0 = q.y0, x1 = q.x1, y1 = q.y1) && node.length) {
      var xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
      if (child = node[3]) quads.push(new Quad(child, xm, ym, x1, y1));
      if (child = node[2]) quads.push(new Quad(child, x0, ym, xm, y1));
      if (child = node[1]) quads.push(new Quad(child, xm, y0, x1, ym));
      if (child = node[0]) quads.push(new Quad(child, x0, y0, xm, ym));
    }
  }
  return this;
}
function tree_visitAfter(callback) {
  var quads = [], next = [], q;
  if (this._root) quads.push(new Quad(this._root, this._x0, this._y0, this._x1, this._y1));
  while (q = quads.pop()) {
    var node = q.node;
    if (node.length) {
      var child, x0 = q.x0, y0 = q.y0, x1 = q.x1, y1 = q.y1, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
      if (child = node[0]) quads.push(new Quad(child, x0, y0, xm, ym));
      if (child = node[1]) quads.push(new Quad(child, xm, y0, x1, ym));
      if (child = node[2]) quads.push(new Quad(child, x0, ym, xm, y1));
      if (child = node[3]) quads.push(new Quad(child, xm, ym, x1, y1));
    }
    next.push(q);
  }
  while (q = next.pop()) {
    callback(q.node, q.x0, q.y0, q.x1, q.y1);
  }
  return this;
}
function defaultX(d) {
  return d[0];
}
function tree_x(_) {
  return arguments.length ? (this._x = _, this) : this._x;
}
function defaultY(d) {
  return d[1];
}
function tree_y(_) {
  return arguments.length ? (this._y = _, this) : this._y;
}
function quadtree(nodes, x, y) {
  var tree = new Quadtree(x == null ? defaultX : x, y == null ? defaultY : y, NaN, NaN, NaN, NaN);
  return nodes == null ? tree : tree.addAll(nodes);
}
function Quadtree(x, y, x0, y0, x1, y1) {
  this._x = x;
  this._y = y;
  this._x0 = x0;
  this._y0 = y0;
  this._x1 = x1;
  this._y1 = y1;
  this._root = void 0;
}
function leaf_copy(leaf) {
  var copy = { data: leaf.data }, next = copy;
  while (leaf = leaf.next) next = next.next = { data: leaf.data };
  return copy;
}
var treeProto = quadtree.prototype = Quadtree.prototype;
treeProto.copy = function() {
  var copy = new Quadtree(this._x, this._y, this._x0, this._y0, this._x1, this._y1), node = this._root, nodes, child;
  if (!node) return copy;
  if (!node.length) return copy._root = leaf_copy(node), copy;
  nodes = [{ source: node, target: copy._root = new Array(4) }];
  while (node = nodes.pop()) {
    for (var i = 0; i < 4; ++i) {
      if (child = node.source[i]) {
        if (child.length) nodes.push({ source: child, target: node.target[i] = new Array(4) });
        else node.target[i] = leaf_copy(child);
      }
    }
  }
  return copy;
};
treeProto.add = tree_add;
treeProto.addAll = addAll;
treeProto.cover = tree_cover;
treeProto.data = tree_data;
treeProto.extent = tree_extent;
treeProto.find = tree_find;
treeProto.remove = tree_remove;
treeProto.removeAll = removeAll;
treeProto.root = tree_root;
treeProto.size = tree_size;
treeProto.visit = tree_visit;
treeProto.visitAfter = tree_visitAfter;
treeProto.x = tree_x;
treeProto.y = tree_y;

// node_modules/d3-dispatch/dist/d3-dispatch.mjs
var noop = { value: () => {
} };
function dispatch() {
  for (var i = 0, n = arguments.length, _ = {}, t; i < n; ++i) {
    if (!(t = arguments[i] + "") || t in _ || /[\s.]/.test(t)) throw new Error("illegal type: " + t);
    _[t] = [];
  }
  return new Dispatch(_);
}
function Dispatch(_) {
  this._ = _;
}
function parseTypenames(typenames, types) {
  return typenames.trim().split(/^|\s+/).map(function(t) {
    var name2 = "", i = t.indexOf(".");
    if (i >= 0) name2 = t.slice(i + 1), t = t.slice(0, i);
    if (t && !types.hasOwnProperty(t)) throw new Error("unknown type: " + t);
    return { type: t, name: name2 };
  });
}
Dispatch.prototype = dispatch.prototype = {
  constructor: Dispatch,
  on: function(typename, callback) {
    var _ = this._, T = parseTypenames(typename + "", _), t, i = -1, n = T.length;
    if (arguments.length < 2) {
      while (++i < n) if ((t = (typename = T[i]).type) && (t = get(_[t], typename.name))) return t;
      return;
    }
    if (callback != null && typeof callback !== "function") throw new Error("invalid callback: " + callback);
    while (++i < n) {
      if (t = (typename = T[i]).type) _[t] = set(_[t], typename.name, callback);
      else if (callback == null) for (t in _) _[t] = set(_[t], typename.name, null);
    }
    return this;
  },
  copy: function() {
    var copy = {}, _ = this._;
    for (var t in _) copy[t] = _[t].slice();
    return new Dispatch(copy);
  },
  call: function(type, that) {
    if ((n = arguments.length - 2) > 0) for (var args = new Array(n), i = 0, n, t; i < n; ++i) args[i] = arguments[i + 2];
    if (!this._.hasOwnProperty(type)) throw new Error("unknown type: " + type);
    for (t = this._[type], i = 0, n = t.length; i < n; ++i) t[i].value.apply(that, args);
  },
  apply: function(type, that, args) {
    if (!this._.hasOwnProperty(type)) throw new Error("unknown type: " + type);
    for (var t = this._[type], i = 0, n = t.length; i < n; ++i) t[i].value.apply(that, args);
  }
};
function get(type, name2) {
  for (var i = 0, n = type.length, c2; i < n; ++i) {
    if ((c2 = type[i]).name === name2) {
      return c2.value;
    }
  }
}
function set(type, name2, callback) {
  for (var i = 0, n = type.length; i < n; ++i) {
    if (type[i].name === name2) {
      type[i] = noop, type = type.slice(0, i).concat(type.slice(i + 1));
      break;
    }
  }
  if (callback != null) type.push({ name: name2, value: callback });
  return type;
}

// node_modules/d3-timer/dist/d3-timer.mjs
var frame = 0;
var timeout$1 = 0;
var interval$1 = 0;
var pokeDelay = 1e3;
var taskHead;
var taskTail;
var clockLast = 0;
var clockNow = 0;
var clockSkew = 0;
var clock = typeof performance === "object" && performance.now ? performance : Date;
var setFrame = typeof window === "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(f) {
  setTimeout(f, 17);
};
function now() {
  return clockNow || (setFrame(clearNow), clockNow = clock.now() + clockSkew);
}
function clearNow() {
  clockNow = 0;
}
function Timer() {
  this._call = this._time = this._next = null;
}
Timer.prototype = timer.prototype = {
  constructor: Timer,
  restart: function(callback, delay, time) {
    if (typeof callback !== "function") throw new TypeError("callback is not a function");
    time = (time == null ? now() : +time) + (delay == null ? 0 : +delay);
    if (!this._next && taskTail !== this) {
      if (taskTail) taskTail._next = this;
      else taskHead = this;
      taskTail = this;
    }
    this._call = callback;
    this._time = time;
    sleep();
  },
  stop: function() {
    if (this._call) {
      this._call = null;
      this._time = Infinity;
      sleep();
    }
  }
};
function timer(callback, delay, time) {
  var t = new Timer();
  t.restart(callback, delay, time);
  return t;
}
function timerFlush() {
  now();
  ++frame;
  var t = taskHead, e;
  while (t) {
    if ((e = clockNow - t._time) >= 0) t._call.call(void 0, e);
    t = t._next;
  }
  --frame;
}
function wake() {
  clockNow = (clockLast = clock.now()) + clockSkew;
  frame = timeout$1 = 0;
  try {
    timerFlush();
  } finally {
    frame = 0;
    nap();
    clockNow = 0;
  }
}
function poke() {
  var now2 = clock.now(), delay = now2 - clockLast;
  if (delay > pokeDelay) clockSkew -= delay, clockLast = now2;
}
function nap() {
  var t0, t1 = taskHead, t2, time = Infinity;
  while (t1) {
    if (t1._call) {
      if (time > t1._time) time = t1._time;
      t0 = t1, t1 = t1._next;
    } else {
      t2 = t1._next, t1._next = null;
      t1 = t0 ? t0._next = t2 : taskHead = t2;
    }
  }
  taskTail = t0;
  sleep(time);
}
function sleep(time) {
  if (frame) return;
  if (timeout$1) timeout$1 = clearTimeout(timeout$1);
  var delay = time - clockNow;
  if (delay > 24) {
    if (time < Infinity) timeout$1 = setTimeout(wake, Math.ceil(time - clock.now() - clockSkew) + 1);
    if (interval$1) interval$1 = clearInterval(interval$1);
  } else {
    if (!interval$1) clockLast = clock.now(), interval$1 = setInterval(poke, pokeDelay);
    frame = 1, setFrame(wake);
  }
}

// node_modules/d3-force/dist/d3-force.mjs
function center(x, y) {
  var nodes, strength = 1;
  if (x == null) x = 0;
  if (y == null) y = 0;
  function force() {
    var i, n = nodes.length, node, sx = 0, sy = 0;
    for (i = 0; i < n; ++i) {
      node = nodes[i], sx += node.x, sy += node.y;
    }
    for (sx = (sx / n - x) * strength, sy = (sy / n - y) * strength, i = 0; i < n; ++i) {
      node = nodes[i], node.x -= sx, node.y -= sy;
    }
  }
  force.initialize = function(_) {
    nodes = _;
  };
  force.x = function(_) {
    return arguments.length ? (x = +_, force) : x;
  };
  force.y = function(_) {
    return arguments.length ? (y = +_, force) : y;
  };
  force.strength = function(_) {
    return arguments.length ? (strength = +_, force) : strength;
  };
  return force;
}
function constant(x) {
  return function() {
    return x;
  };
}
function jiggle(random) {
  return (random() - 0.5) * 1e-6;
}
function index(d) {
  return d.index;
}
function find(nodeById, nodeId) {
  var node = nodeById.get(nodeId);
  if (!node) throw new Error("node not found: " + nodeId);
  return node;
}
function link(links) {
  var id = index, strength = defaultStrength, strengths, distance = constant(30), distances, nodes, count, bias, random, iterations = 1;
  if (links == null) links = [];
  function defaultStrength(link2) {
    return 1 / Math.min(count[link2.source.index], count[link2.target.index]);
  }
  function force(alpha) {
    for (var k = 0, n = links.length; k < iterations; ++k) {
      for (var i = 0, link2, source, target, x, y, l, b; i < n; ++i) {
        link2 = links[i], source = link2.source, target = link2.target;
        x = target.x + target.vx - source.x - source.vx || jiggle(random);
        y = target.y + target.vy - source.y - source.vy || jiggle(random);
        l = Math.sqrt(x * x + y * y);
        l = (l - distances[i]) / l * alpha * strengths[i];
        x *= l, y *= l;
        target.vx -= x * (b = bias[i]);
        target.vy -= y * b;
        source.vx += x * (b = 1 - b);
        source.vy += y * b;
      }
    }
  }
  function initialize() {
    if (!nodes) return;
    var i, n = nodes.length, m2 = links.length, nodeById = new Map(nodes.map((d, i2) => [id(d, i2, nodes), d])), link2;
    for (i = 0, count = new Array(n); i < m2; ++i) {
      link2 = links[i], link2.index = i;
      if (typeof link2.source !== "object") link2.source = find(nodeById, link2.source);
      if (typeof link2.target !== "object") link2.target = find(nodeById, link2.target);
      count[link2.source.index] = (count[link2.source.index] || 0) + 1;
      count[link2.target.index] = (count[link2.target.index] || 0) + 1;
    }
    for (i = 0, bias = new Array(m2); i < m2; ++i) {
      link2 = links[i], bias[i] = count[link2.source.index] / (count[link2.source.index] + count[link2.target.index]);
    }
    strengths = new Array(m2), initializeStrength();
    distances = new Array(m2), initializeDistance();
  }
  function initializeStrength() {
    if (!nodes) return;
    for (var i = 0, n = links.length; i < n; ++i) {
      strengths[i] = +strength(links[i], i, links);
    }
  }
  function initializeDistance() {
    if (!nodes) return;
    for (var i = 0, n = links.length; i < n; ++i) {
      distances[i] = +distance(links[i], i, links);
    }
  }
  force.initialize = function(_nodes, _random) {
    nodes = _nodes;
    random = _random;
    initialize();
  };
  force.links = function(_) {
    return arguments.length ? (links = _, initialize(), force) : links;
  };
  force.id = function(_) {
    return arguments.length ? (id = _, force) : id;
  };
  force.iterations = function(_) {
    return arguments.length ? (iterations = +_, force) : iterations;
  };
  force.strength = function(_) {
    return arguments.length ? (strength = typeof _ === "function" ? _ : constant(+_), initializeStrength(), force) : strength;
  };
  force.distance = function(_) {
    return arguments.length ? (distance = typeof _ === "function" ? _ : constant(+_), initializeDistance(), force) : distance;
  };
  return force;
}
var a = 1664525;
var c = 1013904223;
var m = 4294967296;
function lcg() {
  let s = 1;
  return () => (s = (a * s + c) % m) / m;
}
function x$1(d) {
  return d.x;
}
function y$1(d) {
  return d.y;
}
var initialRadius = 10;
var initialAngle = Math.PI * (3 - Math.sqrt(5));
function simulation(nodes) {
  var simulation2, alpha = 1, alphaMin = 1e-3, alphaDecay = 1 - Math.pow(alphaMin, 1 / 300), alphaTarget = 0, velocityDecay = 0.6, forces = /* @__PURE__ */ new Map(), stepper = timer(step), event = dispatch("tick", "end"), random = lcg();
  if (nodes == null) nodes = [];
  function step() {
    tick();
    event.call("tick", simulation2);
    if (alpha < alphaMin) {
      stepper.stop();
      event.call("end", simulation2);
    }
  }
  function tick(iterations) {
    var i, n = nodes.length, node;
    if (iterations === void 0) iterations = 1;
    for (var k = 0; k < iterations; ++k) {
      alpha += (alphaTarget - alpha) * alphaDecay;
      forces.forEach(function(force) {
        force(alpha);
      });
      for (i = 0; i < n; ++i) {
        node = nodes[i];
        if (node.fx == null) node.x += node.vx *= velocityDecay;
        else node.x = node.fx, node.vx = 0;
        if (node.fy == null) node.y += node.vy *= velocityDecay;
        else node.y = node.fy, node.vy = 0;
      }
    }
    return simulation2;
  }
  function initializeNodes() {
    for (var i = 0, n = nodes.length, node; i < n; ++i) {
      node = nodes[i], node.index = i;
      if (node.fx != null) node.x = node.fx;
      if (node.fy != null) node.y = node.fy;
      if (isNaN(node.x) || isNaN(node.y)) {
        var radius = initialRadius * Math.sqrt(0.5 + i), angle = i * initialAngle;
        node.x = radius * Math.cos(angle);
        node.y = radius * Math.sin(angle);
      }
      if (isNaN(node.vx) || isNaN(node.vy)) {
        node.vx = node.vy = 0;
      }
    }
  }
  function initializeForce(force) {
    if (force.initialize) force.initialize(nodes, random);
    return force;
  }
  initializeNodes();
  return simulation2 = {
    tick,
    restart: function() {
      return stepper.restart(step), simulation2;
    },
    stop: function() {
      return stepper.stop(), simulation2;
    },
    nodes: function(_) {
      return arguments.length ? (nodes = _, initializeNodes(), forces.forEach(initializeForce), simulation2) : nodes;
    },
    alpha: function(_) {
      return arguments.length ? (alpha = +_, simulation2) : alpha;
    },
    alphaMin: function(_) {
      return arguments.length ? (alphaMin = +_, simulation2) : alphaMin;
    },
    alphaDecay: function(_) {
      return arguments.length ? (alphaDecay = +_, simulation2) : +alphaDecay;
    },
    alphaTarget: function(_) {
      return arguments.length ? (alphaTarget = +_, simulation2) : alphaTarget;
    },
    velocityDecay: function(_) {
      return arguments.length ? (velocityDecay = 1 - _, simulation2) : 1 - velocityDecay;
    },
    randomSource: function(_) {
      return arguments.length ? (random = _, forces.forEach(initializeForce), simulation2) : random;
    },
    force: function(name2, _) {
      return arguments.length > 1 ? (_ == null ? forces.delete(name2) : forces.set(name2, initializeForce(_)), simulation2) : forces.get(name2);
    },
    find: function(x, y, radius) {
      var i = 0, n = nodes.length, dx, dy, d2, node, closest;
      if (radius == null) radius = Infinity;
      else radius *= radius;
      for (i = 0; i < n; ++i) {
        node = nodes[i];
        dx = x - node.x;
        dy = y - node.y;
        d2 = dx * dx + dy * dy;
        if (d2 < radius) closest = node, radius = d2;
      }
      return closest;
    },
    on: function(name2, _) {
      return arguments.length > 1 ? (event.on(name2, _), simulation2) : event.on(name2);
    }
  };
}
function manyBody() {
  var nodes, node, random, alpha, strength = constant(-30), strengths, distanceMin2 = 1, distanceMax2 = Infinity, theta2 = 0.81;
  function force(_) {
    var i, n = nodes.length, tree = quadtree(nodes, x$1, y$1).visitAfter(accumulate);
    for (alpha = _, i = 0; i < n; ++i) node = nodes[i], tree.visit(apply2);
  }
  function initialize() {
    if (!nodes) return;
    var i, n = nodes.length, node2;
    strengths = new Array(n);
    for (i = 0; i < n; ++i) node2 = nodes[i], strengths[node2.index] = +strength(node2, i, nodes);
  }
  function accumulate(quad) {
    var strength2 = 0, q, c2, weight = 0, x, y, i;
    if (quad.length) {
      for (x = y = i = 0; i < 4; ++i) {
        if ((q = quad[i]) && (c2 = Math.abs(q.value))) {
          strength2 += q.value, weight += c2, x += c2 * q.x, y += c2 * q.y;
        }
      }
      quad.x = x / weight;
      quad.y = y / weight;
    } else {
      q = quad;
      q.x = q.data.x;
      q.y = q.data.y;
      do
        strength2 += strengths[q.data.index];
      while (q = q.next);
    }
    quad.value = strength2;
  }
  function apply2(quad, x1, _, x2) {
    if (!quad.value) return true;
    var x = quad.x - node.x, y = quad.y - node.y, w = x2 - x1, l = x * x + y * y;
    if (w * w / theta2 < l) {
      if (l < distanceMax2) {
        if (x === 0) x = jiggle(random), l += x * x;
        if (y === 0) y = jiggle(random), l += y * y;
        if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l);
        node.vx += x * quad.value * alpha / l;
        node.vy += y * quad.value * alpha / l;
      }
      return true;
    } else if (quad.length || l >= distanceMax2) return;
    if (quad.data !== node || quad.next) {
      if (x === 0) x = jiggle(random), l += x * x;
      if (y === 0) y = jiggle(random), l += y * y;
      if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l);
    }
    do
      if (quad.data !== node) {
        w = strengths[quad.data.index] * alpha / l;
        node.vx += x * w;
        node.vy += y * w;
      }
    while (quad = quad.next);
  }
  force.initialize = function(_nodes, _random) {
    nodes = _nodes;
    random = _random;
    initialize();
  };
  force.strength = function(_) {
    return arguments.length ? (strength = typeof _ === "function" ? _ : constant(+_), initialize(), force) : strength;
  };
  force.distanceMin = function(_) {
    return arguments.length ? (distanceMin2 = _ * _, force) : Math.sqrt(distanceMin2);
  };
  force.distanceMax = function(_) {
    return arguments.length ? (distanceMax2 = _ * _, force) : Math.sqrt(distanceMax2);
  };
  force.theta = function(_) {
    return arguments.length ? (theta2 = _ * _, force) : Math.sqrt(theta2);
  };
  return force;
}

// src/host/graph-layout-core.ts
var LAYOUT_VERSION = 3;
function layoutParamsForCount(count, override) {
  const base = count < 800 ? { theta: 0.9, distanceMax: 1e5, alphaDecay: 0.035, maxTicks: 160, alphaMin: 5e-3 } : count < 4e3 ? { theta: 1.2, distanceMax: 700, alphaDecay: 0.045, maxTicks: 120, alphaMin: 5e-3 } : { theta: 1.2, distanceMax: 700, alphaDecay: 0.06, maxTicks: 80, alphaMin: 5e-3 };
  if (!override) return base;
  return {
    theta: override.theta ?? base.theta,
    distanceMax: override.distanceMax ?? base.distanceMax,
    alphaDecay: override.alphaDecay ?? base.alphaDecay,
    maxTicks: override.maxTicks ?? base.maxTicks,
    alphaMin: override.alphaMin ?? base.alphaMin
  };
}
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
var GOLDEN_ANGLE = 2.399963229728653;
function computeSeedPositions(count, groups, initial, rScale = 60) {
  const out = new Float64Array(Math.max(0, count) * 2);
  const rMax = rScale * Math.sqrt(Math.max(count, 1) / Math.PI);
  const groupAngles = /* @__PURE__ */ new Map();
  if (groups) {
    const distinct = [...new Set(groups.filter(Boolean))].sort();
    distinct.forEach((g, idx) => groupAngles.set(g, idx / Math.max(1, distinct.length) * Math.PI * 2));
  }
  for (let i = 0; i < count; i++) {
    let x;
    let y;
    if (initial && initial.length >= 2 * count) {
      const ix = Number(initial[2 * i]);
      const iy = Number(initial[2 * i + 1]);
      if (Number.isFinite(ix) && Number.isFinite(iy)) {
        x = ix;
        y = iy;
      }
    }
    if (x === void 0 || y === void 0) {
      const r = rMax * Math.sqrt((i + 0.5) / Math.max(1, count));
      const angle = i * GOLDEN_ANGLE;
      x = r * Math.cos(angle);
      y = r * Math.sin(angle);
      if (groups) {
        const g = groups[i] ?? "";
        const ga = groupAngles.get(g);
        if (ga !== void 0) {
          const offset = rMax * 0.18;
          x += Math.cos(ga) * offset;
          y += Math.sin(ga) * offset;
        }
      } else {
        const jitter = hashString(String(i)) % 1e3 / 1e3 * Math.PI * 2;
        x += Math.cos(jitter) * 1.5;
        y += Math.sin(jitter) * 1.5;
      }
    }
    out[2 * i] = x;
    out[2 * i + 1] = y;
  }
  return out;
}
function normalizeEdges(edges, count) {
  const pairs = [];
  const pushPair = (s, t) => {
    if (!Number.isInteger(s) || !Number.isInteger(t) || s < 0 || t < 0 || s >= count || t >= count || s === t) return;
    pairs.push({ source: s, target: t });
  };
  if (Array.isArray(edges) && (edges.length === 0 || Array.isArray(edges[0]))) {
    for (const pair of edges) pushPair(Number(pair[0]), Number(pair[1]));
  } else {
    const flat = edges;
    for (let i = 0; i + 1 < flat.length; i += 2) pushPair(Number(flat[i]), Number(flat[i + 1]));
  }
  return pairs;
}
function buildSim(input, params) {
  const seed = computeSeedPositions(input.count, input.groups, input.initialPositions);
  const nodes = new Array(input.count);
  for (let i = 0; i < input.count; i++) nodes[i] = { i, x: seed[2 * i], y: seed[2 * i + 1] };
  const links = normalizeEdges(input.edges, input.count);
  const sim = simulation(nodes).force("link", link(links).id((d) => d.i).distance(60)).force("charge", manyBody().strength(-120).theta(params.theta).distanceMax(params.distanceMax)).force("center", center(0, 0)).alphaDecay(params.alphaDecay).alphaMin(params.alphaMin).stop();
  return { sim, nodes };
}
function extractPositions(nodes) {
  const out = new Float64Array(nodes.length * 2);
  for (let i = 0; i < nodes.length; i++) {
    const x = nodes[i].x;
    const y = nodes[i].y;
    out[2 * i] = Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
    out[2 * i + 1] = Number.isFinite(y) ? Math.round(y * 100) / 100 : 0;
  }
  return out;
}
function createChunkedLayout(input) {
  const params = layoutParamsForCount(input.count, input.params);
  const { sim, nodes } = buildSim(input, params);
  let ticks = 0;
  let done = false;
  return {
    step(sliceBudgetMs = 12) {
      const start = performance.now();
      let sliceTicks = 0;
      while (ticks < params.maxTicks && sim.alpha() >= params.alphaMin) {
        sim.tick();
        ticks++;
        sliceTicks++;
        if (performance.now() - start >= sliceBudgetMs) break;
      }
      if (ticks >= params.maxTicks || sim.alpha() < params.alphaMin) done = true;
      return { done, ticks: sliceTicks, sliceMs: performance.now() - start };
    },
    result() {
      return extractPositions(nodes);
    }
  };
}

// src/host/layout-manager.ts
var compareCodeUnitStr = (a2, b) => a2 < b ? -1 : a2 > b ? 1 : 0;
function computeGraphLayoutKey(graph) {
  const nodeIds = graph.nodes.map((n) => n.id).sort(compareCodeUnitStr);
  const edgeKeys = graph.edges.map((e) => `${e.source}\0${e.target}`).sort(compareCodeUnitStr);
  const hash = createHash3("sha1");
  hash.update(`v${LAYOUT_VERSION}
`);
  hash.update(nodeIds.join("\0"));
  hash.update("");
  hash.update(edgeKeys.join(""));
  return hash.digest("hex").slice(0, 32);
}
function positionsToRecord(ids, flat) {
  const out = {};
  for (let i = 0; i < ids.length; i++) {
    const x = Number(flat[2 * i]);
    const y = Number(flat[2 * i + 1]);
    out[ids[i]] = [Number.isFinite(x) ? Math.round(x * 10) / 10 : 0, Number.isFinite(y) ? Math.round(y * 10) / 10 : 0];
  }
  return out;
}
var LayoutManager = class {
  options;
  worker = null;
  workerReady = false;
  memoryCache = /* @__PURE__ */ new Map();
  inFlight = /* @__PURE__ */ new Map();
  epochs = /* @__PURE__ */ new Map();
  pendingJobs = /* @__PURE__ */ new Map();
  activeTimeouts = /* @__PURE__ */ new Set();
  workerFailures = 0;
  jobCounter = 0;
  disposed = false;
  constructor(options = {}) {
    this.options = options;
  }
  workerFilePath() {
    if (this.options.workerPath) return this.options.workerPath;
    return fileURLToPath(new URL("./graph-layout-worker.js", import.meta.url));
  }
  layoutKeyOf(graph) {
    return computeGraphLayoutKey(graph);
  }
  memorySize() {
    return this.memoryCache.size;
  }
  activeWorkerCount() {
    return this.worker ? 1 : 0;
  }
  clearMemoryCacheForLayout(layoutKey) {
    this.memoryCache.delete(layoutKey);
  }
  touchMemoryCache(key, value) {
    if (this.memoryCache.has(key)) this.memoryCache.delete(key);
    this.memoryCache.set(key, value);
    while (this.memoryCache.size > 12) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest === void 0) break;
      this.memoryCache.delete(oldest);
    }
  }
  async getLayout(input) {
    if (this.disposed) throw new KbError("CANCELLED", "Layout manager disposed");
    const graph = input.graph;
    const layoutKey = computeGraphLayoutKey(graph);
    if (this.options.prelayoutEnabled === false) {
      return { layoutKey, state: "disabled", positions: {} };
    }
    const work = this.getOrCompute(layoutKey, graph, input.force === true, input.vaultRoot, input.timeoutMs);
    const positions = await waitForPromiseCancelable(work, input.signal);
    if (this.disposed) throw new KbError("CANCELLED", "Layout manager disposed");
    return { layoutKey, state: "ready", positions };
  }
  async getOrCompute(layoutKey, graph, force, vaultRoot, timeoutMs) {
    if (!force) {
      const cached = this.memoryCache.get(layoutKey);
      if (cached) {
        this.touchMemoryCache(layoutKey, cached);
        return cached;
      }
      if (this.options.persistentIndexCache) {
        const disk = await this.readDiskLayout(vaultRoot, layoutKey, graph);
        if (disk) {
          this.touchMemoryCache(layoutKey, disk);
          return disk;
        }
      }
    }
    const existing = this.inFlight.get(layoutKey);
    if (existing && !force) return existing;
    const epoch = (this.epochs.get(layoutKey) ?? 0) + 1;
    this.epochs.set(layoutKey, epoch);
    const promise = this.computeWithFallback(layoutKey, graph, timeoutMs).then((positions) => {
      if (this.epochs.get(layoutKey) === epoch && !this.disposed) {
        this.touchMemoryCache(layoutKey, positions);
        if (this.options.persistentIndexCache) void this.writeDiskLayout(vaultRoot, layoutKey, graph, positions).catch(() => {
        });
      }
      return positions;
    }).finally(() => {
      if (this.inFlight.get(layoutKey) === promise) this.inFlight.delete(layoutKey);
    });
    promise.catch(() => {
    });
    this.inFlight.set(layoutKey, promise);
    return promise;
  }
  async computeWithFallback(layoutKey, graph, timeoutMs) {
    if (this.workerFailures >= 3) {
      return this.runChunkedFallback(graph);
    }
    try {
      const flat = await this.runWorkerJob(layoutKey, graph, timeoutMs);
      this.workerFailures = 0;
      return positionsToRecord(graph.nodes.map((n) => n.id), flat);
    } catch (err) {
      if (this.disposed || err instanceof KbError && err.code === "CANCELLED" && err.message === "Layout manager disposed") {
        throw err;
      }
      this.workerFailures++;
      await this.teardownWorker();
      return this.runChunkedFallback(graph);
    }
  }
  buildWorkerInput(graph) {
    const nodes = graph.nodes;
    const indexById = /* @__PURE__ */ new Map();
    for (let i = 0; i < nodes.length; i++) indexById.set(nodes[i].id, i);
    const edges = [];
    for (const e of graph.edges) {
      const s = indexById.get(e.source);
      const t = indexById.get(e.target);
      if (s === void 0 || t === void 0 || s === t) continue;
      edges.push(s, t);
    }
    return { count: nodes.length, edges, groups: nodes.map((n) => n.group) };
  }
  ensureWorker() {
    if (this.worker && this.workerReady) return this.worker;
    const factory = this.options.workerFactory ?? ((p) => new Worker(p));
    const w = factory(this.workerFilePath());
    this.worker = w;
    this.workerReady = true;
    w.on("message", (raw) => {
      const msg = raw;
      if (!msg || !msg.jobId) return;
      const job = this.pendingJobs.get(msg.jobId);
      if (!job) return;
      if (msg.type === "done" && msg.positions) {
        this.pendingJobs.delete(msg.jobId);
        clearTimeout(job.timer);
        this.activeTimeouts.delete(job.timer);
        job.resolve(msg.positions);
      } else {
        this.pendingJobs.delete(msg.jobId);
        clearTimeout(job.timer);
        this.activeTimeouts.delete(job.timer);
        job.reject(new Error(msg.message || "Worker layout error"));
      }
    });
    w.on("error", (err) => {
      this.failAllPendingJobs(err instanceof Error ? err : new Error(String(err)));
    });
    w.on("exit", (code) => {
      if (code !== 0 || this.pendingJobs.size > 0) {
        this.failAllPendingJobs(new Error(`Layout worker exited with code ${code}`));
      }
      if (this.worker === w) {
        this.worker = null;
        this.workerReady = false;
      }
    });
    return w;
  }
  runWorkerJob(layoutKey, graph, timeoutMs) {
    const w = this.ensureWorker();
    const jobId = `job-${++this.jobCounter}-${randomUUID3().slice(0, 6)}`;
    const limitMs = timeoutMs ?? this.options.timeoutMs ?? 15e3;
    return new Promise((resolve, reject) => {
      const timer2 = setTimeout(() => {
        if (!this.pendingJobs.has(jobId)) return;
        this.pendingJobs.delete(jobId);
        this.activeTimeouts.delete(timer2);
        reject(new Error("Layout worker timed out"));
        void this.teardownWorker();
      }, limitMs);
      this.activeTimeouts.add(timer2);
      const pending = {
        jobId,
        layoutKey,
        resolve,
        reject,
        timer: timer2,
        epoch: this.epochs.get(layoutKey) ?? 0
      };
      this.pendingJobs.set(jobId, pending);
      try {
        w.postMessage({
          type: "run",
          jobId,
          layoutKey,
          input: this.buildWorkerInput(graph)
        });
      } catch (err) {
        clearTimeout(timer2);
        this.activeTimeouts.delete(timer2);
        this.pendingJobs.delete(jobId);
        reject(err);
      }
    });
  }
  failAllPendingJobs(err) {
    for (const [jobId, job] of [...this.pendingJobs.entries()]) {
      this.pendingJobs.delete(jobId);
      clearTimeout(job.timer);
      this.activeTimeouts.delete(job.timer);
      job.reject(err);
    }
  }
  async teardownWorker() {
    this.failAllPendingJobs(new KbError("CANCELLED", "Layout worker terminated"));
    const w = this.worker;
    this.worker = null;
    this.workerReady = false;
    if (w) {
      try {
        await w.terminate();
      } catch {
      }
    }
  }
  fallbackChain = Promise.resolve();
  runChunkedFallback(graph) {
    const run = this.fallbackChain.then(async () => {
      if (this.disposed) throw new KbError("CANCELLED", "Layout manager disposed");
      const input = this.buildWorkerInput(graph);
      const stepper = createChunkedLayout({ count: input.count, edges: input.edges, groups: input.groups });
      while (!this.disposed) {
        const r = stepper.step(12);
        if (r.done) break;
        await new Promise((resolve) => setImmediate(resolve));
      }
      const flat = stepper.result();
      return positionsToRecord(graph.nodes.map((n) => n.id), flat);
    });
    this.fallbackChain = run.catch(() => {
    });
    return run;
  }
  layoutFilePath(vaultRoot, layoutKey) {
    return path5.join(vaultRoot, ".foam", "cache", `layout-${layoutKey}.json`);
  }
  async readDiskLayout(vaultRoot, layoutKey, graph) {
    try {
      const file = this.layoutFilePath(vaultRoot, layoutKey);
      const raw = await fs3.readFile(file, "utf8");
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.layoutKey !== layoutKey || parsed.nodeCount !== graph.nodes.length || !parsed.positions || typeof parsed.positions !== "object") return null;
      const out = {};
      for (const node of graph.nodes) {
        const pair = parsed.positions[node.id];
        if (!Array.isArray(pair) || pair.length !== 2 || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) return null;
        out[node.id] = [pair[0], pair[1]];
      }
      return out;
    } catch {
      return null;
    }
  }
  async writeDiskLayout(vaultRoot, layoutKey, graph, positions) {
    try {
      const cacheDir = path5.join(vaultRoot, ".foam", "cache");
      await fs3.mkdir(cacheDir, { recursive: true });
      const target = this.layoutFilePath(vaultRoot, layoutKey);
      const tmp = path5.join(cacheDir, `.layout-${process.pid}-${randomUUID3()}.tmp`);
      const payload = JSON.stringify({ layoutKey, nodeCount: graph.nodes.length, positions });
      try {
        await fs3.writeFile(tmp, payload, { flag: "wx" });
        await fs3.rename(tmp, target);
      } catch (err) {
        await fs3.rm(tmp, { force: true }).catch(() => {
        });
        throw err;
      }
      await this.pruneOldLayouts(cacheDir, 4);
    } catch {
    }
  }
  async pruneOldLayouts(cacheDir, keep) {
    const entries = await fs3.readdir(cacheDir).catch(() => []);
    const files = entries.filter((name2) => name2.startsWith("layout-") && name2.endsWith(".json"));
    if (files.length <= keep) return;
    const withStat = await Promise.all(files.map(async (name2) => {
      const full = path5.join(cacheDir, name2);
      const st = await fs3.stat(full).catch(() => null);
      return { full, mtime: st ? st.mtimeMs : 0 };
    }));
    withStat.sort((a2, b) => b.mtime - a2.mtime);
    for (const item of withStat.slice(keep)) {
      await fs3.rm(item.full, { force: true }).catch(() => {
      });
    }
  }
  async disposeVault(vaultRoot) {
    this.failAllPendingJobs(new KbError("CANCELLED", "Vault disposed"));
    await this.teardownWorker();
    void vaultRoot;
  }
  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const timer2 of this.activeTimeouts) clearTimeout(timer2);
    this.activeTimeouts.clear();
    this.failAllPendingJobs(new KbError("CANCELLED", "Layout manager disposed"));
    await this.teardownWorker();
    this.inFlight.clear();
    this.memoryCache.clear();
  }
};
function waitForPromiseCancelable(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new KbError("CANCELLED", "Request cancelled"));
  return new Promise((resolve, reject) => {
    let done = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new KbError("CANCELLED", "Request cancelled"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        if (done) return;
        done = true;
        cleanup();
        resolve(val);
      },
      (err) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      }
    );
  });
}

// src/host/service.ts
function metaSummaryOf(meta) {
  if (!meta) return void 0;
  return { title: meta.title, tags: [...meta.tags], headings: meta.headings, links: meta.links };
}
var KnowledgeService = class {
  config;
  store;
  getFs;
  getDirectoryPicker;
  indexes = /* @__PURE__ */ new Map();
  writeQueues = /* @__PURE__ */ new Map();
  layoutManager;
  constructor(options) {
    this.config = options.config;
    this.store = options.store;
    this.getFs = options.getFs ?? (() => void 0);
    this.getDirectoryPicker = options.getDirectoryPicker ?? (() => void 0);
    this.layoutManager = new LayoutManager({
      prelayoutEnabled: this.config.graphPrelayoutEnabled,
      persistentIndexCache: this.config.persistentIndexCache,
      timeoutMs: this.config.graphPrelayoutTimeoutMs
    });
  }
  /** 访问知识库状态前必须等待。 */
  async ready() {
    await this.store.open();
  }
  async dispose() {
    await Promise.all([...this.indexes.values()].map(async (idx) => {
      await Promise.race([idx.flushSnapshot().catch(() => {
      }), new Promise((r) => setTimeout(r, 1500))]);
      idx.dispose();
    }));
    await this.layoutManager.dispose();
    this.indexes.clear();
    await this.store.close();
  }
  enqueueWrite(key, task) {
    const prev = this.writeQueues.get(key) ?? Promise.resolve();
    const next = prev.then(task, task);
    this.writeQueues.set(
      key,
      next.then(
        () => void 0,
        () => void 0
      )
    );
    return next;
  }
  getVaultIndex(vaultId) {
    const state = this.store.peekState();
    const record = state.vaults.find((v) => v.id === vaultId);
    if (!record) {
      throw new KbError("VAULT_NOT_FOUND", `Vault not found: ${vaultId}`);
    }
    let idx = this.indexes.get(vaultId);
    if (!idx) {
      const vaultFs = new VaultFs({
        rootPath: record.rootPath,
        dshFs: this.getFs(),
        ignoreGlobs: this.config.ignoreGlobs,
        maxNoteBytes: this.config.maxNoteBytes
      });
      const configHash = computeSnapshotConfigHash({ ignoreGlobs: this.config.ignoreGlobs, maxNoteBytes: this.config.maxNoteBytes });
      const rootForCache = record.rootPath;
      const created = new VaultIndex(vaultId, vaultFs, {
        persistentIndexCache: this.config.persistentIndexCache,
        configHash,
        loadSnapshot: this.config.persistentIndexCache ? (signal) => loadIndexSnapshot({ vaultRoot: rootForCache, configHash, maxNoteBytes: this.config.maxNoteBytes, enabled: true, ...signal ? { signal } : {} }) : void 0,
        saveSnapshot: this.config.persistentIndexCache ? (snapshot) => saveIndexSnapshot({ vaultRoot: rootForCache, configHash, notes: snapshot.notes, enabled: true }) : void 0
      });
      created.setExternalDirtyCallback(() => {
        void created.reconcileFromDisk().catch(() => {
        });
      });
      this.indexes.set(vaultId, created);
      idx = created;
    }
    return idx;
  }
  async pickDirectory(signal) {
    const capability = this.getDirectoryPicker()?.capability();
    if (capability?.kind !== "native" || !capability.pick) {
      return { supported: false, path: null };
    }
    const picked = await capability.pick(signal);
    return { supported: true, path: typeof picked === "string" && picked.trim() ? picked.trim() : null };
  }
  async listVaults() {
    const state = this.store.peekState();
    const vaults = [];
    for (const rec of state.vaults) {
      const idx = this.getVaultIndex(rec.id);
      let available = true;
      let unavailableReason;
      try {
        await idx.vaultFs.ensureAvailable();
      } catch (err) {
        available = false;
        unavailableReason = err instanceof Error ? err.message : "Vault directory unavailable";
      }
      vaults.push({
        ...rec,
        available,
        unavailableReason,
        revision: idx.revision,
        indexed: idx.isIndexed()
      });
    }
    return { vaults, preferences: state.preferences, pollIntervalMs: this.config.pollIntervalMs };
  }
  async addVault(rootPath, name2) {
    if (typeof rootPath !== "string" || rootPath.trim().length === 0) {
      throw new KbError("INVALID_INPUT", "Vault path is required");
    }
    const resolvedRoot = path6.resolve(rootPath.trim());
    const tempFs = new VaultFs({
      rootPath: resolvedRoot,
      dshFs: this.getFs(),
      ignoreGlobs: this.config.ignoreGlobs,
      maxNoteBytes: this.config.maxNoteBytes
    });
    const canonical = await tempFs.ensureAvailable();
    const state = this.store.getState();
    const existing = state.vaults.find((v) => path6.resolve(v.rootPath) === canonical);
    if (existing) {
      throw new KbError("NAME_CONFLICT", "This directory is already registered as a vault", { vaultId: existing.id });
    }
    const record = {
      id: `vault-${randomUUID4().slice(0, 8)}`,
      name: name2 && name2.trim() || path6.basename(canonical) || "Vault",
      rootPath: canonical,
      addedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    state.vaults.push(record);
    if (!state.preferences.activeVaultId) {
      state.preferences.activeVaultId = record.id;
    }
    await this.store.saveState(state);
    const idx = this.getVaultIndex(record.id);
    return {
      ...record,
      available: true,
      revision: idx.revision,
      indexed: idx.isIndexed()
    };
  }
  async removeVault(vaultId) {
    const state = this.store.getState();
    const before = state.vaults.length;
    state.vaults = state.vaults.filter((v) => v.id !== vaultId);
    if (state.vaults.length === before) {
      throw new KbError("VAULT_NOT_FOUND", `Vault not found: ${vaultId}`);
    }
    if (state.preferences.activeVaultId === vaultId) {
      state.preferences.activeVaultId = state.vaults[0]?.id ?? null;
    }
    delete state.preferences.lastOpenedNoteByVault[vaultId];
    delete state.preferences.bookmarksByVault?.[vaultId];
    await this.store.saveState(state);
    const idx = this.indexes.get(vaultId);
    if (idx) {
      idx.dispose();
      this.indexes.delete(vaultId);
    }
    return { removed: true };
  }
  async selectVault(vaultId) {
    const idx = this.getVaultIndex(vaultId);
    const state = this.store.getState();
    state.preferences.activeVaultId = vaultId;
    await this.store.saveState(state);
    return { activeVaultId: vaultId, revision: idx.revision };
  }
  async setPreferences(patch) {
    const state = this.store.getState();
    if (patch.activeVaultId !== void 0) state.preferences.activeVaultId = patch.activeVaultId;
    if (patch.previewMode === "split" || patch.previewMode === "edit" || patch.previewMode === "preview") {
      state.preferences.previewMode = patch.previewMode;
    }
    if (patch.lastOpenedNoteByVault) {
      state.preferences.lastOpenedNoteByVault = {
        ...state.preferences.lastOpenedNoteByVault,
        ...patch.lastOpenedNoteByVault
      };
    }
    if (patch.bookmarksByVault && typeof patch.bookmarksByVault === "object") {
      const next = { ...state.preferences.bookmarksByVault };
      for (const [vaultId, paths] of Object.entries(patch.bookmarksByVault)) {
        if (!Array.isArray(paths)) continue;
        next[vaultId] = [...new Set(paths.filter((p) => typeof p === "string"))].slice(0, 500);
      }
      state.preferences.bookmarksByVault = next;
    }
    await this.store.saveState(state);
    return state.preferences;
  }
  async getTree(vaultId, signal, options) {
    const idx = this.getVaultIndex(vaultId);
    if (options?.fullMetadata) {
      await idx.ensureMetadata(signal);
    } else {
      await idx.ensureTree(signal);
      idx.startPipeline();
    }
    return { tree: idx.getTree(), revision: idx.revision };
  }
  async graph(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { graph: idx.getGraph(), revision: idx.revision };
  }
  async createFolder(vaultId, relPath) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      await idx.vaultFs.createFolder(cleanRel);
      const folders = idx.getFolders();
      if (!folders.includes(cleanRel)) folders.push(cleanRel);
      const res = await idx.applyLocalFolders(folders);
      return { path: cleanRel, revision: res.revision };
    });
  }
  /** 笔记改名或删除后同步收藏与上次打开记录。 */
  async repointNote(vaultId, oldPath, newPath) {
    const state = this.store.getState();
    const { preferences } = state;
    const bookmarks = preferences.bookmarksByVault?.[vaultId];
    if (bookmarks?.includes(oldPath)) {
      preferences.bookmarksByVault[vaultId] = bookmarks.flatMap((p) => p !== oldPath ? [p] : newPath ? [newPath] : []);
    }
    if (preferences.lastOpenedNoteByVault[vaultId] === oldPath) {
      if (newPath) preferences.lastOpenedNoteByVault[vaultId] = newPath;
      else delete preferences.lastOpenedNoteByVault[vaultId];
    }
    await this.store.saveState(state).catch(() => {
    });
  }
  async refreshIndex(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.reconcileFromDisk(signal);
    return { revision: idx.revision, noteCount: idx.getStatus().noteCount };
  }
  async readNote(vaultId, relPath, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = await idx.vaultFs.canonicalExistingRelPath(relPath);
    await idx.ensureTree(signal);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    const meta = idx.getMetaForFreshRead(cleanRel, read.content);
    const state = this.store.getState();
    if (state.preferences.lastOpenedNoteByVault[vaultId] !== cleanRel) {
      state.preferences.lastOpenedNoteByVault[vaultId] = cleanRel;
      await this.store.saveState(state).catch(() => {
      });
    }
    return {
      revision: idx.revision,
      note: {
        vaultId,
        path: cleanRel,
        title: meta?.title ?? path6.posix.basename(cleanRel, ".md"),
        content: read.content,
        version: read.version,
        sizeBytes: read.sizeBytes,
        tags: meta?.tags ?? [],
        headings: meta?.headings ?? [],
        links: meta?.links ?? [],
        readOnly: false,
        frontmatterWarning: meta?.frontmatterWarning
      }
    };
  }
  async createNote(vaultId, relPath, content = "") {
    const idx = this.getVaultIndex(vaultId);
    let cleanRel = validateVaultRelativePath(relPath);
    if (!cleanRel.toLowerCase().endsWith(".md")) cleanRel = `${cleanRel}.md`;
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const created = await idx.vaultFs.createNote(cleanRel, content);
      const sig = await idx.vaultFs.statFileSig(cleanRel);
      const overrides = /* @__PURE__ */ new Map([[cleanRel, { content, ...sig ? { sig } : {} }]]);
      const res = await idx.applyLocalPaths({ upsertPaths: [cleanRel], contentOverrides: overrides });
      const meta = metaSummaryOf(res.meta);
      return { path: cleanRel, version: created.version, revision: res.revision, ...meta ? { meta } : {} };
    });
  }
  async saveNote(vaultId, relPath, content, expectedVersion) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const canonicalRel = await idx.vaultFs.canonicalExistingRelPath(cleanRel, { forWrite: true });
      const saved = await idx.vaultFs.replaceNoteIfVersion(canonicalRel, content, expectedVersion);
      const sig = await idx.vaultFs.statFileSig(canonicalRel);
      const overrides = /* @__PURE__ */ new Map([[canonicalRel, { content, ...sig ? { sig } : {} }]]);
      const res = await idx.applyLocalPaths({ upsertPaths: [canonicalRel], contentOverrides: overrides });
      const meta = metaSummaryOf(res.meta);
      return { path: canonicalRel, version: saved.version, revision: res.revision, ...meta ? { meta } : {} };
    });
  }
  async renameOrMoveNote(vaultId, oldRelPath, newRelPath, updateLinks = true) {
    const idx = this.getVaultIndex(vaultId);
    const cleanOld = validateVaultRelativePath(oldRelPath);
    let cleanNew = validateVaultRelativePath(newRelPath);
    if (!cleanNew.toLowerCase().endsWith(".md")) cleanNew = `${cleanNew}.md`;
    return this.enqueueWrite(`${vaultId}:${cleanOld}`, async () => {
      const diskOld = await idx.vaultFs.canonicalExistingRelPath(cleanOld, { forWrite: true });
      await idx.ensureMetadata();
      await idx.ensureTree();
      const candidates = [.../* @__PURE__ */ new Set([...idx.getCandidateSourcePaths(diskOld), diskOld])];
      const stalePaths = [];
      await mapWithConcurrency(candidates, 32, async (p) => {
        const sig = await idx.vaultFs.statFileSig(p);
        if (!sig || !sameFileSig(sig, idx.getFileSig(p))) stalePaths.push(p);
      });
      if (stalePaths.length > 0) {
        await idx.applyLocalPaths({ upsertPaths: stalePaths });
      }
      const { editsByFile, skippedAmbiguous } = updateLinks ? idx.planRenameEdits(diskOld, cleanNew) : { editsByFile: /* @__PURE__ */ new Map(), skippedAmbiguous: 0 };
      const ownEdit = editsByFile.get(diskOld);
      editsByFile.delete(diskOld);
      const expectedVersions = /* @__PURE__ */ new Map();
      await mapWithConcurrency([...editsByFile.keys()], 16, async (sourcePath) => {
        try {
          const read = await idx.vaultFs.readNote(sourcePath);
          expectedVersions.set(sourcePath, read.version);
        } catch {
        }
      });
      await idx.vaultFs.movePath(diskOld, cleanNew);
      const updatedFiles = [];
      const pendingFiles = [];
      for (const [sourcePath, edit] of editsByFile.entries()) {
        const expected = expectedVersions.get(sourcePath);
        if (!expected) {
          pendingFiles.push({ path: sourcePath, reason: "Could not read baseline version before rename" });
          continue;
        }
        try {
          await idx.vaultFs.replaceNoteIfVersion(sourcePath, edit.newContent, expected);
          updatedFiles.push(sourcePath);
        } catch (err) {
          pendingFiles.push({
            path: sourcePath,
            reason: err instanceof Error ? err.message : "Failed to update link"
          });
        }
      }
      let movedFinalContent;
      if (updateLinks) {
        try {
          const moved = await idx.vaultFs.readNote(cleanNew);
          const content = rewriteOwnRelativeLinks(ownEdit?.newContent ?? moved.content, diskOld, cleanNew);
          movedFinalContent = content;
          if (content !== moved.content) {
            await idx.vaultFs.replaceNoteIfVersion(cleanNew, content, moved.version);
            updatedFiles.push(cleanNew);
          }
        } catch (err) {
          pendingFiles.push({ path: cleanNew, reason: err instanceof Error ? err.message : "Failed to update link" });
        }
      }
      await this.repointNote(vaultId, diskOld, cleanNew);
      if (diskOld !== cleanOld) await this.repointNote(vaultId, cleanOld, null);
      const overrides = /* @__PURE__ */ new Map();
      for (const [sourcePath, edit] of editsByFile) {
        if (updatedFiles.includes(sourcePath)) overrides.set(sourcePath, { content: edit.newContent });
      }
      if (movedFinalContent !== void 0) overrides.set(cleanNew, { content: movedFinalContent });
      const applied = await idx.applyLocalPaths({
        upsertPaths: [cleanNew, ...updatedFiles.filter((p) => p !== cleanNew)],
        deletePaths: [.../* @__PURE__ */ new Set([diskOld, cleanOld])],
        contentOverrides: overrides
      });
      return {
        revision: applied.revision,
        result: {
          oldPath: cleanOld,
          newPath: cleanNew,
          updatedFiles,
          pendingFiles,
          skippedAmbiguous
        }
      };
    });
  }
  async deleteNote(vaultId, relPath) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const canonicalRel = await idx.vaultFs.canonicalExistingRelPath(cleanRel, { forWrite: true });
      const manifest = await idx.vaultFs.moveToTrash(canonicalRel);
      await this.repointNote(vaultId, canonicalRel, null);
      if (canonicalRel !== cleanRel) await this.repointNote(vaultId, cleanRel, null);
      let revision = idx.revision;
      if (canonicalRel.toLowerCase().endsWith(".md")) {
        revision = (await idx.applyLocalPaths({ deletePaths: [.../* @__PURE__ */ new Set([canonicalRel, cleanRel])] })).revision;
      } else {
        await idx.reconcileFromDisk();
        revision = idx.revision;
      }
      return { manifest, revision };
    });
  }
  async listTrash(vaultId) {
    const idx = this.getVaultIndex(vaultId);
    const items = await idx.vaultFs.listTrash();
    return { items, revision: idx.revision };
  }
  async restoreTrash(vaultId, trashId, targetPath) {
    const idx = this.getVaultIndex(vaultId);
    const res = await idx.vaultFs.restoreFromTrash(trashId, targetPath);
    if (res.restoredPath.toLowerCase().endsWith(".md")) {
      await idx.applyLocalPaths({ upsertPaths: [res.restoredPath] });
    } else {
      await idx.reconcileFromDisk();
    }
    return { restoredPath: res.restoredPath, revision: idx.revision };
  }
  async search(vaultId, query, tags, limit = 30, signal) {
    const idx = this.getVaultIndex(vaultId);
    if (query.trim()) await idx.ensureSearch(signal);
    else await idx.ensureMetadata(signal);
    return { hits: idx.searchFullText(query, tags, limit), revision: idx.revision };
  }
  async quickOpen(vaultId, query, limit = 20, signal, forCompletion = false) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { hits: idx.quickOpen(query, limit, forCompletion), revision: idx.revision };
  }
  async backlinks(vaultId, relPath, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureMetadata(signal);
    return { items: idx.getBacklinks(cleanRel), revision: idx.revision };
  }
  async overview(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { overview: idx.getOverview(), revision: idx.revision };
  }
  async indexStatus(vaultId) {
    const idx = this.getVaultIndex(vaultId);
    idx.startPipeline();
    return idx.getStatus();
  }
  async statNote(vaultId, relPath, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = await idx.vaultFs.canonicalExistingRelPath(relPath);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    return { path: cleanRel, version: read.version, sizeBytes: read.sizeBytes };
  }
  async listTags(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { tags: idx.getTagTree(), revision: idx.revision };
  }
  async localGraph(vaultId, relPath, depth = 1, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureMetadata(signal);
    return idx.getLocalGraph(cleanRel, depth);
  }
  async resolveLinkTargets(vaultId, targets, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    const unique = [...new Set(targets.filter((t) => typeof t === "string" && t.trim().length > 0))].slice(0, 200);
    return idx.resolveTargets(unique);
  }
  async graphLayout(vaultId, force = false, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    const graph = idx.getGraph();
    const vaultRoot = await idx.vaultFs.getCanonicalRoot();
    const res = await this.layoutManager.getLayout({
      graph,
      vaultRoot,
      force,
      ...signal ? { signal } : {},
      timeoutMs: this.config.graphPrelayoutTimeoutMs
    });
    return {
      layoutKey: res.layoutKey,
      state: res.state,
      positions: res.positions,
      graphRevision: idx.revision
    };
  }
  async readAsset(vaultId, relPath) {
    const idx = this.getVaultIndex(vaultId);
    const { bytes, mimeType } = await idx.vaultFs.readAssetBytes(relPath);
    return {
      base64: Buffer.from(bytes).toString("base64"),
      mimeType,
      revision: idx.revision
    };
  }
};

// src/host/storage.ts
import { defineDomain } from "@deepseek-ai/dsh-storage-domain";
import { z } from "zod";
var STORAGE_SCHEMA_VERSION = 1;
var STORAGE_DOMAIN_NAME = "knowledge_notes";
function defaultState() {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults: [],
    preferences: { activeVaultId: null, lastOpenedNoteByVault: {}, previewMode: "split" }
  };
}
var stateSchema = z.object({
  schemaVersion: z.literal(STORAGE_SCHEMA_VERSION),
  vaults: z.array(z.object({ id: z.string(), name: z.string(), rootPath: z.string(), addedAt: z.string() })),
  preferences: z.object({
    activeVaultId: z.string().nullable(),
    lastOpenedNoteByVault: z.record(z.string(), z.string()),
    previewMode: z.enum(["split", "edit", "preview"]),
    bookmarksByVault: z.record(z.string(), z.array(z.string())).optional()
  })
});
var domainSpec = defineDomain({
  name: STORAGE_DOMAIN_NAME,
  version: STORAGE_SCHEMA_VERSION,
  tables: {},
  global: { schema: stateSchema, initial: defaultState() }
});
var VaultStore = class {
  domain = null;
  opening = null;
  state = defaultState();
  closed = false;
  facility;
  constructor(facility) {
    this.facility = facility;
  }
  /** 打开一次并复用；失败后下一次调用会重试。 */
  open() {
    if (this.closed) return Promise.reject(new KbError("STORAGE_UNAVAILABLE", "Storage domain is closed"));
    this.opening ??= this.facility.open(domainSpec).then(
      (domain) => {
        this.domain = domain;
        this.state = structuredClone(domain.global.get());
      },
      (cause) => {
        this.opening = null;
        throw new KbError("STORAGE_UNAVAILABLE", `无法打开本地存储：${cause instanceof Error ? cause.message : String(cause)}`);
      }
    );
    return this.opening;
  }
  requireDomain() {
    if (this.closed || !this.domain) {
      throw new KbError("STORAGE_UNAVAILABLE", "Storage domain is unavailable or closed");
    }
    return this.domain;
  }
  getState() {
    this.requireDomain();
    return structuredClone(this.state);
  }
  peekState() {
    this.requireDomain();
    return this.state;
  }
  async saveState(next) {
    const domain = this.requireDomain();
    const value = structuredClone(next);
    this.state = value;
    try {
      await domain.global.set(value);
    } catch (cause) {
      if (this.state === value) this.state = structuredClone(domain.global.get());
      throw new KbError("STORAGE_UNAVAILABLE", `写入本地存储失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  async close() {
    this.closed = true;
    await this.opening?.catch(() => {
    });
    const domain = this.domain;
    this.domain = null;
    await domain?.close();
  }
};

// src/host/tools.ts
import { defineTool } from "@deepseek-ai/dsh-tools";
var WRITE_TOOL_NAMES = /* @__PURE__ */ new Set(["kb_create", "kb_append", "kb_update"]);
var genericOutputSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    ok: { type: "boolean", required: true }
  }
};
function toJsonResult(value) {
  return JSON.parse(JSON.stringify(value));
}
function renderJson(_args, value) {
  return [{ type: "text", text: JSON.stringify(value, null, 2) }];
}
function presentCallView(title) {
  return { card: "generic", kind: "execute", title };
}
function presentResultView(title, result) {
  return { card: "generic", title: result.isError ? `${title}（失败）` : title };
}
function flattenTree(nodes, prefix = "", maxDepth = 3, depth = 0, out = []) {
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
function registerKnowledgeTools(ctx, service) {
  const disposers = [];
  const register = (tool) => {
    const toolsSvc = ctx.tools;
    if (!toolsSvc || typeof toolsSvc.register !== "function") return;
    disposers.push(toolsSvc.register(tool));
  };
  const disposeGate = ctx.on("tools/pre-execute", async (exec, next) => {
    if (!WRITE_TOOL_NAMES.has(exec.name)) {
      return next();
    }
    const targetPath = typeof exec.args?.path === "string" ? exec.args.path : "(unknown)";
    const vaultId = typeof exec.args?.vaultId === "string" ? exec.args.vaultId : "(default)";
    return {
      kind: "ask",
      reason: `Notes write tool "${exec.name}" wants to modify "${targetPath}" in vault "${vaultId}".`,
      displayReason: {
        en: `Allow ${exec.name} to write "${targetPath}" in vault "${vaultId}"?`,
        "zh-CN": `是否允许 ${exec.name} 写入知识库「${vaultId}」中的笔记「${targetPath}」？`
      }
    };
  });
  disposers.push(disposeGate);
  const resolveVaultId = async (requested) => {
    await service.ready();
    const { vaults, preferences } = await service.listVaults();
    if (typeof requested === "string" && requested.trim()) {
      const found = vaults.find((v) => v.id === requested.trim());
      if (!found) throw new Error(`Vault not found: ${requested}`);
      return found.id;
    }
    if (preferences.activeVaultId) return preferences.activeVaultId;
    if (vaults[0]) return vaults[0].id;
    throw new Error("No knowledge vault is registered. Add a vault in the Notes panel first.");
  };
  register(defineTool({
    name: "kb_list",
    description: "List notes and folders inside a registered local Notes vault. Never accepts absolute paths.",
    parameters: {
      vaultId: { type: "string", description: "Registered vault ID (optional; defaults to active vault)" },
      directory: { type: "string", description: "Optional vault-relative folder prefix" },
      maxDepth: { type: "number", description: "Max folder depth (default 3)" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`知识库列出笔记${args?.directory ? ` · ${String(args.directory)}` : ""}`),
    presentResult: (_args, result) => presentResultView("知识库列出笔记", result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { tree, revision } = await service.getTree(vaultId, exec.signal, { fullMetadata: true });
      const prefix = typeof args.directory === "string" ? args.directory.replace(/^\/+|\/+$/g, "") : "";
      const maxDepth = typeof args.maxDepth === "number" ? Math.min(Math.max(1, args.maxDepth), 10) : 3;
      const entries = flattenTree(tree, prefix, maxDepth);
      return toJsonResult({ ok: true, vaultId, revision, count: entries.length, truncated: entries.length >= 200, entries });
    }
  }));
  register(defineTool({
    name: "kb_search",
    description: "Full-text and tag search across notes in a registered Notes vault.",
    parameters: {
      vaultId: { type: "string", description: "Registered vault ID (optional)" },
      query: { type: "string", description: "Search query (optional if tags provided)" },
      tags: { type: "array", items: { type: "string" }, description: "Optional tag filter" },
      limit: { type: "number", description: "Max hits (default 20, max 50)" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`知识库搜索 · ${String(args?.query ?? "")}`),
    presentResult: (_args, result) => presentResultView("知识库搜索", result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const query = typeof args.query === "string" ? args.query : "";
      const tags = Array.isArray(args.tags) ? args.tags.filter((t) => typeof t === "string") : void 0;
      const limit = typeof args.limit === "number" ? Math.min(Math.max(1, args.limit), 50) : 20;
      const { hits, revision } = await service.search(vaultId, query, tags, limit, exec.signal);
      return toJsonResult({ ok: true, vaultId, revision, count: hits.length, hits });
    }
  }));
  register(defineTool({
    name: "kb_read",
    description: "Read a Markdown note from a registered vault, returning its content, version token, headings, tags, and links.",
    parameters: {
      vaultId: { type: "string", description: "Registered vault ID (optional)" },
      path: { type: "string", required: true, description: "Vault-relative path to the note (e.g. notes/intro.md)" },
      startLine: { type: "number", description: "Optional 1-based start line" },
      endLine: { type: "number", description: "Optional 1-based end line" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`读取笔记 · ${String(args?.path ?? "")}`),
    presentResult: (_args, result) => presentResultView("读取笔记", result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { note, revision } = await service.readNote(vaultId, String(args.path ?? ""), exec.signal);
      let content = note.content;
      const lines = content.split(/\r?\n/);
      const start = typeof args.startLine === "number" ? Math.max(1, Math.floor(args.startLine)) : 1;
      const end = typeof args.endLine === "number" ? Math.min(lines.length, Math.floor(args.endLine)) : lines.length;
      if (start > 1 || end < lines.length) {
        content = lines.slice(start - 1, end).join("\n");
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
        content
      });
    }
  }));
  register(defineTool({
    name: "kb_backlinks",
    description: "List resolved backlinks pointing to a note inside a registered vault.",
    parameters: {
      vaultId: { type: "string", description: "Registered vault ID (optional)" },
      path: { type: "string", required: true, description: "Vault-relative path to the target note" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`查看反向链接 · ${String(args?.path ?? "")}`),
    presentResult: (_args, result) => presentResultView("查看反向链接", result),
    execute: async (args, exec) => {
      const vaultId = await resolveVaultId(args.vaultId);
      const { items, revision } = await service.backlinks(vaultId, String(args.path ?? ""), exec.signal);
      return toJsonResult({ ok: true, vaultId, revision, path: String(args.path ?? ""), count: items.length, backlinks: items });
    }
  }));
  if (service.config.agentWriteEnabled) {
    register(defineTool({
      name: "kb_create",
      description: "Create a new Markdown note in a registered vault (never overwrites existing notes). Requires per-call user approval.",
      parameters: {
        vaultId: { type: "string", description: "Registered vault ID (optional)" },
        path: { type: "string", required: true, description: "Vault-relative path for the new note" },
        content: { type: "string", required: true, description: "Markdown content of the new note" }
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`新建笔记 · ${String(args?.path ?? "")}`),
      presentResult: (_args, result) => presentResultView("新建笔记", result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error("Cancelled");
        const vaultId = await resolveVaultId(args.vaultId);
        const res = await service.createNote(vaultId, String(args.path ?? ""), String(args.content ?? ""));
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      }
    }));
    register(defineTool({
      name: "kb_append",
      description: "Append Markdown text to an existing note using expectedVersion to prevent overwriting external edits. Requires per-call user approval.",
      parameters: {
        vaultId: { type: "string", description: "Registered vault ID (optional)" },
        path: { type: "string", required: true, description: "Vault-relative note path" },
        appendText: { type: "string", required: true, description: "Markdown text to append" },
        expectedVersion: { type: "string", required: true, description: "Version token obtained from kb_read" }
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`追加笔记 · ${String(args?.path ?? "")}`),
      presentResult: (_args, result) => presentResultView("追加笔记", result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error("Cancelled");
        const vaultId = await resolveVaultId(args.vaultId);
        const targetPath = String(args.path ?? "");
        const expectedVersion = String(args.expectedVersion ?? "");
        const { note } = await service.readNote(vaultId, targetPath, exec.signal);
        if (note.version !== expectedVersion) {
          throw new Error(`STALE_VERSION: note changed externally (expected ${expectedVersion}, current ${note.version}). Call kb_read first.`);
        }
        const sep = note.content.length > 0 && !note.content.endsWith("\n") ? "\n" : "";
        const nextContent = `${note.content}${sep}${String(args.appendText ?? "")}`;
        const res = await service.saveNote(vaultId, targetPath, nextContent, expectedVersion);
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      }
    }));
    register(defineTool({
      name: "kb_update",
      description: "Replace content of an existing note using expectedVersion from kb_read to prevent silent overwrites. Requires per-call user approval.",
      parameters: {
        vaultId: { type: "string", description: "Registered vault ID (optional)" },
        path: { type: "string", required: true, description: "Vault-relative note path" },
        content: { type: "string", required: true, description: "Full replacement Markdown content" },
        expectedVersion: { type: "string", required: true, description: "Version token obtained from kb_read" }
      },
      output: { schema: genericOutputSchema, render: renderJson },
      presentCall: (args) => presentCallView(`更新笔记 · ${String(args?.path ?? "")}`),
      presentResult: (_args, result) => presentResultView("更新笔记", result),
      execute: async (args, exec) => {
        if (exec.signal.aborted) throw new Error("Cancelled");
        const vaultId = await resolveVaultId(args.vaultId);
        const res = await service.saveNote(
          vaultId,
          String(args.path ?? ""),
          String(args.content ?? ""),
          String(args.expectedVersion ?? "")
        );
        return toJsonResult({ ok: true, vaultId, ...res, changed: true });
      }
    }));
  }
  return () => {
    for (const d of disposers.splice(0)) {
      try {
        d();
      } catch {
      }
    }
  };
}

// src/host/index.ts
var name = "knowledge-notes";
var inject = ["tools", "storageDomain"];
function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const store = new VaultStore(ctx.storageDomain);
  const optional = (key) => ctx.get(key);
  const service = new KnowledgeService({
    config,
    store,
    getFs: () => optional("fs"),
    getDirectoryPicker: () => optional("directoryPicker")
  });
  void service.ready().catch(() => {
  });
  const routes = registerKnowledgeRoutes(ctx, service);
  const disposeTools = registerKnowledgeTools(ctx, service);
  ctx.effect(() => async () => {
    disposeTools();
    await routes.dispose();
    await service.dispose();
  });
}
var index_default = { name, inject, Config, apply };
export {
  Config,
  apply,
  index_default as default,
  inject,
  name
};
