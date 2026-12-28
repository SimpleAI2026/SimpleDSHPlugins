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
  pollIntervalMs: 1500
};
var Config = Schema.object({
  agentWriteEnabled: Schema.boolean().default(DEFAULT_CONFIG.agentWriteEnabled).description("Register Agent write tools (still requires per-call DSH user approval)"),
  ignoreGlobs: Schema.array(Schema.string()).default([...DEFAULT_IGNORE_GLOBS]).description("Glob patterns excluded from vault tree and indexing"),
  maxNoteBytes: Schema.number().min(1024).max(64 * 1024 * 1024).default(DEFAULT_CONFIG.maxNoteBytes).description("Maximum note size in bytes for indexing and editing"),
  autoSaveDelayMs: Schema.number().min(200).max(3e4).default(DEFAULT_CONFIG.autoSaveDelayMs).description("Debounce delay in ms before auto-saving notes"),
  pollIntervalMs: Schema.number().min(500).max(6e4).default(DEFAULT_CONFIG.pollIntervalMs).description("Revision polling interval in ms while panel is focused")
});
function normalizeConfig(raw) {
  const merged = {
    agentWriteEnabled: typeof raw?.agentWriteEnabled === "boolean" ? raw.agentWriteEnabled : DEFAULT_CONFIG.agentWriteEnabled,
    ignoreGlobs: Array.isArray(raw?.ignoreGlobs) ? raw.ignoreGlobs.filter((g) => typeof g === "string" && g.trim().length > 0) : [...DEFAULT_IGNORE_GLOBS],
    maxNoteBytes: typeof raw?.maxNoteBytes === "number" && Number.isFinite(raw.maxNoteBytes) ? raw.maxNoteBytes : DEFAULT_CONFIG.maxNoteBytes,
    autoSaveDelayMs: typeof raw?.autoSaveDelayMs === "number" && Number.isFinite(raw.autoSaveDelayMs) ? raw.autoSaveDelayMs : DEFAULT_CONFIG.autoSaveDelayMs,
    pollIntervalMs: typeof raw?.pollIntervalMs === "number" && Number.isFinite(raw.pollIntervalMs) ? raw.pollIntervalMs : DEFAULT_CONFIG.pollIntervalMs
  };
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
var CONTRACT_VERSION = 1;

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
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}
function createApiHandler(service) {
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
      switch (req.action) {
        case "vault.list": {
          const result = await service.listVaults();
          return jsonResponse({ ok: true, result });
        }
        case "directory.pick": {
          const result = await service.pickDirectory();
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
          const result = await service.quickOpen(vid, String(p.query ?? ""), limit, request.signal);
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
      const status = env.code === "NOT_FOUND" || env.code === "VAULT_NOT_FOUND" ? 404 : env.code === "STALE_VERSION" || env.code === "NAME_CONFLICT" ? 409 : env.code === "PATH_OUTSIDE_VAULT" || env.code === "SYMLINK_FORBIDDEN" ? 403 : env.code === "INVALID_INPUT" ? 400 : 500;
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
import { randomUUID as randomUUID2 } from "node:crypto";
import path3 from "node:path";

// src/host/foam-kernel.ts
import path2 from "node:path";
import {
  AlwaysIncludeMatcher,
  FoamGraph,
  FoamTags,
  FoamWorkspace,
  MarkdownResourceProvider,
  URI,
  computeWikilinkRenameEdits,
  createMarkdownParser,
  searchWorkspace
} from "foam-core";
import MiniSearch from "minisearch";

// src/host/vault-fs.ts
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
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
      const stat = await fs.lstat(this.rootPath);
      if (stat.isSymbolicLink()) {
      }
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
      const rRoot = await this.dshFs.resolve(canonicalRoot);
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
    items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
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
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const results = [];
    const walk = async (dirAbs, dirRel) => {
      if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
      let entries;
      try {
        entries = await fs.readdir(dirAbs, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (signal?.aborted) throw new KbError("CANCELLED", "Scan cancelled");
        const relPath = dirRel ? `${dirRel}/${entry.name}` : entry.name;
        if (this.isIgnored(relPath)) continue;
        const fullPath = path.join(dirAbs, entry.name);
        let st;
        try {
          st = await fs.lstat(fullPath);
        } catch {
          continue;
        }
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
          await walk(fullPath, relPath);
        } else if (st.isFile() && entry.name.toLowerCase().endsWith(".md")) {
          if (st.size > this.maxNoteBytes) {
            results.push({ relPath, kind: "abnormal", reason: `File exceeds maxNoteBytes (${st.size} bytes)`, sizeBytes: st.size });
          } else {
            results.push({ relPath, kind: "note", sizeBytes: st.size });
          }
        }
      }
    };
    await walk(canonicalRoot, "");
    return results;
  }
};

// src/host/foam-kernel.ts
var CJK_CHAR = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;
function tokenizeForSearch(text) {
  const tokens = [];
  const lower = text.toLowerCase();
  const wordMatches = lower.match(/[a-z0-9_-]{2,}/g);
  if (wordMatches) tokens.push(...wordMatches);
  let cjkRun = "";
  const flushRun = () => {
    if (cjkRun.length === 0) return;
    if (cjkRun.length === 1) {
      tokens.push(cjkRun);
    } else {
      for (let i = 0; i < cjkRun.length - 1; i++) {
        tokens.push(cjkRun.slice(i, i + 2));
      }
    }
    cjkRun = "";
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
function stripCodeBlocksAndInlineCode(content) {
  const lines = content.split(/\r?\n/);
  const result = [];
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
    const stripped = line.replace(/`[^`]*`/g, "").replace(/<!--.*?-->/g, "");
    result.push({ line: i + 1, text: stripped });
  }
  return result;
}
function extractHeadings(content) {
  const headings = [];
  for (const { line, text } of stripCodeBlocksAndInlineCode(content)) {
    const match = text.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (match) {
      headings.push({ level: match[1].length, text: match[2].trim(), line });
    }
  }
  return headings;
}
function extractRelativeMarkdownLinks(fromRelPath, content) {
  const found = [];
  const linkRe = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const { line, text } of stripCodeBlocksAndInlineCode(content)) {
    let m;
    while ((m = linkRe.exec(text)) !== null) {
      const label = m[1];
      const rawTarget = m[2];
      if (/^(?:https?:|mailto:|tel:|data:|javascript:|#)/i.test(rawTarget)) continue;
      const [pathPart, heading] = rawTarget.split("#");
      if (!pathPart || !pathPart.toLowerCase().endsWith(".md")) continue;
      let normalizedPath;
      try {
        normalizedPath = normalizeRelativeLink(fromRelPath, pathPart);
      } catch {
        normalizedPath = void 0;
      }
      found.push({
        raw: m[0],
        target: pathPart,
        alias: label,
        heading: heading || void 0,
        line,
        normalizedPath
      });
    }
  }
  return found;
}
function extractTitle(relPath, content, resource) {
  const headings = extractHeadings(content);
  const h1 = headings.find((h) => h.level === 1);
  if (h1) return h1.text;
  if (resource?.title && resource.title.trim().length > 0) return resource.title.trim();
  return path2.posix.basename(relPath, ".md");
}
var VaultIndex = class {
  vaultId;
  vaultFs;
  revision = 0;
  workspace = null;
  graph = null;
  foamTags = null;
  miniSearch = null;
  notes = /* @__PURE__ */ new Map();
  abnormalFiles = [];
  building = null;
  buildAbort = null;
  rootUri = null;
  constructor(vaultId, vaultFs) {
    this.vaultId = vaultId;
    this.vaultFs = vaultFs;
  }
  isIndexed() {
    return this.workspace !== null && this.miniSearch !== null;
  }
  cancelBuild() {
    this.buildAbort?.abort();
    this.buildAbort = null;
  }
  dispose() {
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
  async ensureIndexed(signal) {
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
    await new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new KbError("CANCELLED", "Index wait cancelled"));
        return;
      }
      const onAbort = () => reject(new KbError("CANCELLED", "Index wait cancelled"));
      signal.addEventListener("abort", onAbort, { once: true });
      this.building.then(
        () => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        },
        (err) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        }
      );
    });
  }
  async rebuild(externalSignal) {
    this.cancelBuild();
    const controller = new AbortController();
    this.buildAbort = controller;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
    try {
      const canonicalRoot = await this.vaultFs.ensureAvailable();
      const rootUri = URI.file(canonicalRoot);
      this.rootUri = rootUri;
      const scanned = await this.vaultFs.scanMarkdownFiles(controller.signal);
      if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
      const validNotes = scanned.filter((e) => e.kind === "note");
      const abnormal = scanned.filter((e) => e.kind === "abnormal").map((e) => ({ path: e.relPath, reason: e.reason ?? "Abnormal file" }));
      const contentMap = /* @__PURE__ */ new Map();
      const uriMap = /* @__PURE__ */ new Map();
      const CONCURRENCY = 16;
      for (let i = 0; i < validNotes.length; i += CONCURRENCY) {
        if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
        const batch = validNotes.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (entry) => {
            try {
              const read = await this.vaultFs.readNote(entry.relPath, controller.signal);
              contentMap.set(entry.relPath, read.content);
              uriMap.set(entry.relPath, URI.file(path2.join(canonicalRoot, ...entry.relPath.split("/"))));
            } catch (err) {
              if (err instanceof KbError && err.code === "CANCELLED") throw err;
              abnormal.push({
                path: entry.relPath,
                reason: err instanceof Error ? err.message : "Unreadable file"
              });
            }
          })
        );
      }
      if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
      const uriToRel = /* @__PURE__ */ new Map();
      for (const [rel, u] of uriMap.entries()) uriToRel.set(u.toFsPath(), rel);
      const dataStore = {
        list: async () => {
          if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
          return [...uriMap.values()];
        },
        read: async (uri) => {
          if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
          const rel = uriToRel.get(uri.toFsPath());
          return rel ? contentMap.get(rel) ?? null : null;
        },
        write: async () => {
          throw new KbError("INVALID_INPUT", "Direct Foam IDataStore writes are disabled; use VaultFs versioned writes");
        },
        delete: async () => {
          throw new KbError("INVALID_INPUT", "Direct Foam IDataStore deletes are disabled");
        },
        move: async () => {
          throw new KbError("INVALID_INPUT", "Direct Foam IDataStore moves are disabled");
        },
        exists: async (uri) => uriToRel.has(uri.toFsPath())
      };
      const parser = createMarkdownParser([]);
      const provider = new MarkdownResourceProvider(dataStore, parser, [".md"]);
      const matcher = new AlwaysIncludeMatcher();
      const workspace = await FoamWorkspace.fromProviders([rootUri], [provider], dataStore, matcher, ".md", 16);
      if (controller.signal.aborted) {
        workspace.dispose();
        throw new KbError("CANCELLED", "Index build cancelled");
      }
      const graph = await FoamGraph.fromWorkspaceInBatches(workspace, {
        batchSize: 50,
        pause: async () => {
          if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
          await new Promise((r) => setTimeout(r, 0));
        }
      });
      if (controller.signal.aborted) {
        graph.dispose();
        workspace.dispose();
        throw new KbError("CANCELLED", "Index build cancelled");
      }
      const foamTags = FoamTags.fromWorkspace(workspace);
      const miniSearch = new MiniSearch({
        fields: ["title", "path", "body", "tags"],
        storeFields: ["title", "path"],
        tokenize: tokenizeForSearch,
        searchOptions: {
          combineWith: "AND",
          boost: { title: 4, tags: 2, path: 1.5, body: 1 },
          prefix: true
        }
      });
      const nextNotes = /* @__PURE__ */ new Map();
      const searchDocs = [];
      const relByFsPath = /* @__PURE__ */ new Map();
      for (const [rel, u] of uriMap.entries()) relByFsPath.set(u.toFsPath(), rel);
      for (const [relPath, content] of contentMap.entries()) {
        if (controller.signal.aborted) throw new KbError("CANCELLED", "Index build cancelled");
        const uri = uriMap.get(relPath);
        const resource = workspace.find(uri);
        const title = extractTitle(relPath, content, resource ?? void 0);
        const headings = extractHeadings(content);
        const lines = content.split(/\r?\n/);
        const tagSet = /* @__PURE__ */ new Set();
        if (resource?.tags) {
          for (const t of resource.tags) {
            const label = t.label.trim();
            if (label && !/^\d+$/.test(label)) tagSet.add(label);
          }
        }
        const tags = [...tagSet].sort();
        const links = [];
        if (resource?.links) {
          for (const link of resource.links) {
            if (link.type !== "wikilink") continue;
            const rawText = link.rawText ?? "";
            const inner = rawText.replace(/^\[\[/, "").replace(/\]\]$/, "");
            const [targetAndHeading, alias] = inner.split("|");
            const [rawTarget, heading] = (targetAndHeading ?? "").split("#");
            const target = (rawTarget ?? "").trim();
            if (!target) continue;
            const line = (link.range?.start?.line ?? 0) + 1;
            const resolved = this.resolveWikilinkTarget(workspace, relByFsPath, contentMap, target);
            links.push({
              raw: rawText,
              kind: "wikilink",
              target,
              alias: alias?.trim() || void 0,
              heading: heading?.trim() || void 0,
              line,
              resolvedPath: resolved.resolvedPath,
              ambiguousCandidates: resolved.ambiguousCandidates,
              broken: !resolved.resolvedPath && !resolved.ambiguousCandidates
            });
          }
        }
        for (const mdLink of extractRelativeMarkdownLinks(relPath, content)) {
          const exists = mdLink.normalizedPath ? contentMap.has(mdLink.normalizedPath) : false;
          links.push({
            raw: mdLink.raw,
            kind: "markdown",
            target: mdLink.target,
            alias: mdLink.alias,
            heading: mdLink.heading,
            line: mdLink.line,
            resolvedPath: exists ? mdLink.normalizedPath : void 0,
            broken: !exists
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
          links
        });
        searchDocs.push({
          id: relPath,
          title,
          path: relPath,
          body: content,
          tags: tags.join(" ")
        });
      }
      miniSearch.addAll(searchDocs);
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
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (this.buildAbort === controller) this.buildAbort = null;
    }
  }
  resolveWikilinkTarget(workspace, relByFsPath, contentMap, target) {
    const clean = target.replace(/\.md$/i, "");
    if (clean.includes("/")) {
      const exactRel = `${clean}.md`;
      if (contentMap.has(exactRel)) return { resolvedPath: exactRel };
      const lower = exactRel.toLowerCase();
      const ciMatches = [...contentMap.keys()].filter((p) => p.toLowerCase() === lower);
      if (ciMatches.length === 1) return { resolvedPath: ciMatches[0] };
      if (ciMatches.length > 1) return { ambiguousCandidates: ciMatches.sort() };
      return {};
    }
    const foamMatches = workspace.listByIdentifier(clean);
    const matchedRels = /* @__PURE__ */ new Set();
    for (const r of foamMatches) {
      const rel = relByFsPath.get(r.uri.toFsPath());
      if (rel) matchedRels.add(rel);
    }
    const exactBase = [];
    const ciBase = [];
    const cleanLower = clean.toLowerCase();
    for (const rel of contentMap.keys()) {
      const base = path2.posix.basename(rel, ".md");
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
  getNoteMeta(relPath) {
    return this.notes.get(relPath);
  }
  getTree() {
    const rootChildren = [];
    const folderMap = /* @__PURE__ */ new Map();
    const ensureFolder = (folderPath) => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const node = {
        name: path2.posix.basename(folderPath),
        path: folderPath,
        kind: "folder",
        children: []
      };
      folderMap.set(folderPath, node);
      const parent = path2.posix.dirname(folderPath);
      if (parent === ".") {
        rootChildren.push(node);
      } else {
        ensureFolder(parent).children.push(node);
      }
      return node;
    };
    const addLeaf = (relPath, kind, reason) => {
      const leaf = {
        name: path2.posix.basename(relPath),
        path: relPath,
        kind,
        reason
      };
      const parent = path2.posix.dirname(relPath);
      if (parent === ".") {
        rootChildren.push(leaf);
      } else {
        ensureFolder(parent).children.push(leaf);
      }
    };
    for (const relPath of [...this.notes.keys()].sort()) addLeaf(relPath, "note");
    for (const ab of this.abnormalFiles) addLeaf(ab.path, "abnormal", ab.reason);
    const sortTree = (nodes) => {
      nodes.sort((a, b) => {
        if (a.kind === "folder" && b.kind !== "folder") return -1;
        if (a.kind !== "folder" && b.kind === "folder") return 1;
        return a.name.localeCompare(b.name);
      });
      for (const n of nodes) if (n.children) sortTree(n.children);
    };
    sortTree(rootChildren);
    return rootChildren;
  }
  getBacklinks(targetRelPath) {
    const items = [];
    for (const note of this.notes.values()) {
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) continue;
        if (link.resolvedPath === targetRelPath) {
          const lineText = note.lines[link.line - 1] ?? "";
          items.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            line: link.line,
            excerpt: lineText.trim().slice(0, 160),
            kind: link.kind
          });
        }
      }
    }
    items.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath) || a.line - b.line);
    return items;
  }
  getOverview() {
    let linkCount = 0;
    const tagCounts = /* @__PURE__ */ new Map();
    const hasLink = /* @__PURE__ */ new Set();
    const brokenLinks = [];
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
            kind: link.kind
          });
        }
      }
    }
    const orphanNotes = [...this.notes.values()].filter((n) => !hasLink.has(n.relPath)).map((n) => ({ path: n.relPath, title: n.title })).sort((a, b) => a.path.localeCompare(b.path));
    const tags = [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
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
      abnormalFiles: [...this.abnormalFiles]
    };
  }
  quickOpen(query, limit = 20) {
    if (!this.workspace) return [];
    const trimmed = query.trim();
    if (!trimmed) {
      return [...this.notes.values()].slice(0, limit).map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }
    const matches = searchWorkspace(this.workspace, { query: trimmed, limit });
    const hits = [];
    const seen = /* @__PURE__ */ new Set();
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
        tags: note.tags
      });
    }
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
            tags: n.tags
          });
        }
        if (hits.length >= limit) break;
      }
    }
    return hits.slice(0, limit);
  }
  searchFullText(query, tagsFilter, limit = 30) {
    const trimmed = query.trim();
    const requiredTags = (tagsFilter ?? []).map((t) => t.replace(/^#/, "").trim()).filter(Boolean);
    const matchesTags = (note) => requiredTags.every((t) => note.tags.includes(t));
    if (!trimmed) {
      return [...this.notes.values()].filter(matchesTags).sort((a, b) => a.relPath.localeCompare(b.relPath)).slice(0, limit).map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }
    const candidates = /* @__PURE__ */ new Map();
    if (this.miniSearch) {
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
      hits.push({
        path: note.relPath,
        title: note.title,
        score,
        matchedInTitle,
        tags: note.tags,
        line,
        excerpt
      });
    }
    hits.sort((a, b) => {
      if (a.matchedInTitle !== b.matchedInTitle) return a.matchedInTitle ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.path.localeCompare(b.path);
    });
    return hits.slice(0, limit);
  }
  planRenameEdits(oldRelPath, newRelPath) {
    const editsByFile = /* @__PURE__ */ new Map();
    let skippedAmbiguous = 0;
    if (!this.workspace || !this.graph || !this.rootUri) {
      return { editsByFile, plan: [], skippedAmbiguous: 0 };
    }
    const oldMeta = this.notes.get(oldRelPath);
    if (!oldMeta) return { editsByFile, plan: [], skippedAmbiguous: 0 };
    const oldBase = path2.posix.basename(oldRelPath, ".md").toLowerCase();
    const ambiguousSources = /* @__PURE__ */ new Set();
    for (const note of this.notes.values()) {
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.some((c) => c === oldRelPath)) {
          skippedAmbiguous += 1;
          ambiguousSources.add(`${note.relPath}:${link.line}`);
        }
      }
    }
    const newUri = URI.file(path2.join(this.rootUri.toFsPath(), ...newRelPath.split("/")));
    const foamEdits = computeWikilinkRenameEdits(this.workspace, this.graph, oldMeta.uri, newUri);
    const perFileTextEdits = /* @__PURE__ */ new Map();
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
        newText: edit.edit.newText
      });
      perFileTextEdits.set(sourceNote.relPath, list);
    }
    for (const [sourcePath, list] of perFileTextEdits.entries()) {
      const note = this.notes.get(sourcePath);
      if (!note) continue;
      const lines = [...note.lines];
      list.sort((a, b) => b.startLine - a.startLine || b.startChar - a.startChar);
      for (const e of list) {
        if (e.startLine === e.endLine && lines[e.startLine] !== void 0) {
          const cur = lines[e.startLine];
          lines[e.startLine] = cur.slice(0, e.startChar) + e.newText + cur.slice(e.endChar);
        }
      }
      editsByFile.set(sourcePath, { newContent: lines.join("\n"), kind: "wikilink", editCount: list.length });
    }
    for (const note of this.notes.values()) {
      if (note.relPath === oldRelPath) continue;
      const mdLinksToOld = note.links.filter((l) => l.kind === "markdown" && l.resolvedPath === oldRelPath);
      if (mdLinksToOld.length === 0) continue;
      const existing = editsByFile.get(note.relPath);
      let updated = existing ? existing.newContent : note.content;
      const fromDir = path2.posix.dirname(note.relPath);
      let nextRel = path2.posix.relative(fromDir === "." ? "" : fromDir, newRelPath);
      if (!nextRel.startsWith(".")) nextRel = `./${nextRel}`;
      let count = 0;
      for (const link of mdLinksToOld) {
        const suffix = link.heading ? `#${link.heading}` : "";
        const replacement = `[${link.alias ?? path2.posix.basename(newRelPath, ".md")}](${nextRel}${suffix})`;
        if (updated.includes(link.raw)) {
          updated = updated.replace(link.raw, replacement);
          count += 1;
        }
      }
      if (count > 0) {
        editsByFile.set(note.relPath, {
          newContent: updated,
          kind: existing ? "both" : "markdown",
          editCount: (existing?.editCount ?? 0) + count
        });
      }
    }
    void oldBase;
    const plan = [...editsByFile.entries()].map(([sourcePath, info]) => ({ sourcePath, editCount: info.editCount, kind: info.kind })).sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));
    return { editsByFile, plan, skippedAmbiguous };
  }
};

// src/host/service.ts
var KnowledgeService = class {
  config;
  store;
  dshFs;
  directoryPicker;
  indexes = /* @__PURE__ */ new Map();
  writeQueues = /* @__PURE__ */ new Map();
  constructor(options) {
    this.config = options.config;
    this.store = options.store;
    this.dshFs = options.dshFs;
    this.directoryPicker = options.directoryPicker;
  }
  async init() {
    await this.store.open();
  }
  async dispose() {
    for (const idx of this.indexes.values()) {
      idx.dispose();
    }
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
    const state = this.store.getState();
    const record = state.vaults.find((v) => v.id === vaultId);
    if (!record) {
      throw new KbError("VAULT_NOT_FOUND", `Vault not found: ${vaultId}`);
    }
    let idx = this.indexes.get(vaultId);
    if (!idx) {
      const vaultFs = new VaultFs({
        rootPath: record.rootPath,
        dshFs: this.dshFs,
        ignoreGlobs: this.config.ignoreGlobs,
        maxNoteBytes: this.config.maxNoteBytes
      });
      idx = new VaultIndex(vaultId, vaultFs);
      this.indexes.set(vaultId, idx);
    }
    return idx;
  }
  async pickDirectory() {
    if (!this.directoryPicker || typeof this.directoryPicker.pickDirectory !== "function") {
      return { supported: false, path: null };
    }
    const picked = await this.directoryPicker.pickDirectory();
    return { supported: true, path: typeof picked === "string" && picked.trim() ? picked.trim() : null };
  }
  async listVaults() {
    const state = this.store.getState();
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
    return { vaults, preferences: state.preferences };
  }
  async addVault(rootPath, name2) {
    if (typeof rootPath !== "string" || rootPath.trim().length === 0) {
      throw new KbError("INVALID_INPUT", "Vault path is required");
    }
    const resolvedRoot = path3.resolve(rootPath.trim());
    const tempFs = new VaultFs({
      rootPath: resolvedRoot,
      dshFs: this.dshFs,
      ignoreGlobs: this.config.ignoreGlobs,
      maxNoteBytes: this.config.maxNoteBytes
    });
    const canonical = await tempFs.ensureAvailable();
    const state = this.store.getState();
    const existing = state.vaults.find((v) => path3.resolve(v.rootPath) === canonical);
    if (existing) {
      throw new KbError("NAME_CONFLICT", "This directory is already registered as a vault", { vaultId: existing.id });
    }
    const record = {
      id: `vault-${randomUUID2().slice(0, 8)}`,
      name: name2 && name2.trim() || path3.basename(canonical) || "Vault",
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
    await this.store.saveState(state);
    return state.preferences;
  }
  async getTree(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { tree: idx.getTree(), revision: idx.revision };
  }
  async refreshIndex(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.rebuild(signal);
    return { revision: idx.revision, noteCount: idx.getOverview().noteCount };
  }
  async readNote(vaultId, relPath, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureIndexed(signal);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    const meta = idx.getNoteMeta(cleanRel);
    const state = this.store.getState();
    state.preferences.lastOpenedNoteByVault[vaultId] = cleanRel;
    await this.store.saveState(state).catch(() => {
    });
    return {
      revision: idx.revision,
      note: {
        vaultId,
        path: cleanRel,
        title: meta?.title ?? path3.posix.basename(cleanRel, ".md"),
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
      await idx.rebuild();
      return { path: cleanRel, version: created.version, revision: idx.revision };
    });
  }
  async saveNote(vaultId, relPath, content, expectedVersion) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const saved = await idx.vaultFs.replaceNoteIfVersion(cleanRel, content, expectedVersion);
      await idx.rebuild();
      return { path: cleanRel, version: saved.version, revision: idx.revision };
    });
  }
  async renameOrMoveNote(vaultId, oldRelPath, newRelPath, updateLinks = true) {
    const idx = this.getVaultIndex(vaultId);
    const cleanOld = validateVaultRelativePath(oldRelPath);
    let cleanNew = validateVaultRelativePath(newRelPath);
    if (!cleanNew.toLowerCase().endsWith(".md")) cleanNew = `${cleanNew}.md`;
    await idx.ensureIndexed();
    const { editsByFile, skippedAmbiguous } = updateLinks ? idx.planRenameEdits(cleanOld, cleanNew) : { editsByFile: /* @__PURE__ */ new Map(), skippedAmbiguous: 0 };
    const expectedVersions = /* @__PURE__ */ new Map();
    for (const sourcePath of editsByFile.keys()) {
      try {
        const read = await idx.vaultFs.readNote(sourcePath);
        expectedVersions.set(sourcePath, read.version);
      } catch {
      }
    }
    await idx.vaultFs.movePath(cleanOld, cleanNew);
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
    await idx.rebuild();
    return {
      revision: idx.revision,
      result: {
        oldPath: cleanOld,
        newPath: cleanNew,
        updatedFiles,
        pendingFiles,
        skippedAmbiguous
      }
    };
  }
  async deleteNote(vaultId, relPath) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const manifest = await idx.vaultFs.moveToTrash(cleanRel);
      await idx.rebuild();
      return { manifest, revision: idx.revision };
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
    await idx.rebuild();
    return { restoredPath: res.restoredPath, revision: idx.revision };
  }
  async search(vaultId, query, tags, limit = 30, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { hits: idx.searchFullText(query, tags, limit), revision: idx.revision };
  }
  async quickOpen(vaultId, query, limit = 20, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { hits: idx.quickOpen(query, limit), revision: idx.revision };
  }
  async backlinks(vaultId, relPath, signal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureIndexed(signal);
    return { items: idx.getBacklinks(cleanRel), revision: idx.revision };
  }
  async overview(vaultId, signal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { overview: idx.getOverview(), revision: idx.revision };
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
var STORAGE_SCHEMA_VERSION = 1;
var STORAGE_DOMAIN_NAME = "dsh-knowledge-notes-plugin";
function defaultState() {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults: [],
    preferences: {
      activeVaultId: null,
      lastOpenedNoteByVault: {},
      previewMode: "split"
    }
  };
}
function validateState(raw) {
  if (!raw || typeof raw !== "object") return defaultState();
  const obj = raw;
  if (obj.schemaVersion !== void 0 && obj.schemaVersion !== STORAGE_SCHEMA_VERSION) {
    throw new KbError("STORAGE_UNAVAILABLE", `Unsupported storage schema version: ${String(obj.schemaVersion)}`);
  }
  const vaults = Array.isArray(obj.vaults) ? obj.vaults.filter((v) => Boolean(v && typeof v === "object" && typeof v.id === "string" && typeof v.rootPath === "string")) : [];
  const rawPrefs = obj.preferences && typeof obj.preferences === "object" ? obj.preferences : {};
  const previewMode = rawPrefs.previewMode === "edit" || rawPrefs.previewMode === "preview" ? rawPrefs.previewMode : "split";
  const lastOpened = {};
  if (rawPrefs.lastOpenedNoteByVault && typeof rawPrefs.lastOpenedNoteByVault === "object") {
    for (const [k, v] of Object.entries(rawPrefs.lastOpenedNoteByVault)) {
      if (typeof v === "string") lastOpened[k] = v;
    }
  }
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults,
    preferences: {
      activeVaultId: typeof rawPrefs.activeVaultId === "string" ? rawPrefs.activeVaultId : null,
      lastOpenedNoteByVault: lastOpened,
      previewMode
    }
  };
}
var VaultStore = class {
  handle = null;
  state = defaultState();
  closed = false;
  available = true;
  unavailableReason = null;
  service;
  memoryFallback;
  initialized = false;
  constructor(options = {}) {
    this.service = options.service;
    this.memoryFallback = options.memoryFallback ?? true;
  }
  async open() {
    if (this.closed) {
      throw new KbError("STORAGE_UNAVAILABLE", "Storage domain is closed");
    }
    if (this.initialized) return;
    if (this.service && typeof this.service.open === "function") {
      try {
        this.handle = await this.service.open(STORAGE_DOMAIN_NAME, { version: STORAGE_SCHEMA_VERSION });
        const raw = this.handle?.get ? await this.handle.get("state") : void 0;
        this.state = validateState(raw);
        this.available = true;
        this.unavailableReason = null;
      } catch (cause) {
        this.available = false;
        this.unavailableReason = cause instanceof Error ? cause.message : String(cause);
        throw new KbError("STORAGE_UNAVAILABLE", `Failed to open storage domain: ${this.unavailableReason}`);
      }
    } else if (!this.memoryFallback) {
      this.available = false;
      this.unavailableReason = "DSH storageDomain service is unavailable";
      throw new KbError("STORAGE_UNAVAILABLE", this.unavailableReason);
    }
    this.initialized = true;
  }
  assertOpen() {
    if (this.closed || !this.available) {
      throw new KbError("STORAGE_UNAVAILABLE", this.unavailableReason ?? "Storage domain is unavailable or closed");
    }
  }
  getState() {
    this.assertOpen();
    return structuredClone(this.state);
  }
  async saveState(next) {
    this.assertOpen();
    const validated = validateState(next);
    if (this.handle && typeof this.handle.set === "function") {
      try {
        await this.handle.set("state", validated);
      } catch (cause) {
        throw new KbError("STORAGE_UNAVAILABLE", cause instanceof Error ? cause.message : "Failed to write storage domain");
      }
    }
    this.state = validated;
  }
  async close() {
    this.closed = true;
    const h = this.handle;
    this.handle = null;
    if (h && typeof h.close === "function") {
      await h.close();
    }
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
      reason: `Knowledge Notes write tool "${exec.name}" wants to modify "${targetPath}" in vault "${vaultId}".`,
      displayReason: {
        en: `Allow ${exec.name} to write "${targetPath}" in vault "${vaultId}"?`,
        "zh-CN": `是否允许 ${exec.name} 写入知识库「${vaultId}」中的笔记「${targetPath}」？`
      }
    };
  });
  disposers.push(disposeGate);
  const resolveVaultId = async (requested) => {
    const { vaults, preferences } = await service.listVaults();
    if (typeof requested === "string" && requested.trim()) {
      const found = vaults.find((v) => v.id === requested.trim());
      if (!found) throw new Error(`Vault not found: ${requested}`);
      return found.id;
    }
    if (preferences.activeVaultId) return preferences.activeVaultId;
    if (vaults[0]) return vaults[0].id;
    throw new Error("No knowledge vault is registered. Add a vault in the Knowledge Notes panel first.");
  };
  register(defineTool({
    name: "kb_list",
    description: "List notes and folders inside a registered local Knowledge Notes vault. Never accepts absolute paths.",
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
      const { tree, revision } = await service.getTree(vaultId, exec.signal);
      const prefix = typeof args.directory === "string" ? args.directory.replace(/^\/+|\/+$/g, "") : "";
      const maxDepth = typeof args.maxDepth === "number" ? Math.min(Math.max(1, args.maxDepth), 10) : 3;
      const entries = flattenTree(tree, prefix, maxDepth);
      return toJsonResult({ ok: true, vaultId, revision, count: entries.length, truncated: entries.length >= 200, entries });
    }
  }));
  register(defineTool({
    name: "kb_search",
    description: "Full-text and tag search across notes in a registered Knowledge Notes vault.",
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
var inject = ["tools"];
function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const dshStorage = ctx.storageDomain;
  const dshFs = ctx.fs;
  const directoryPicker = ctx.directoryPicker;
  const store = new VaultStore({ service: dshStorage, memoryFallback: true });
  const service = new KnowledgeService({
    config,
    store,
    dshFs,
    directoryPicker
  });
  void service.init().catch(() => {
  });
  const routes = registerKnowledgeRoutes(ctx, service);
  const disposeTools = registerKnowledgeTools(ctx, service);
  ctx.effect(() => () => {
    disposeTools();
    void routes.dispose();
    void service.dispose();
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
