// Generated from src/host/index.ts. Do not edit; run npm run build.

// src/host/config.ts
import Schema from "@deepseek-ai/schemastery";

// src/shared/themes.ts
import {
  getAllHlThemes,
  getHlTheme,
  getTheme,
  registerAllBuiltInThemes,
  registerBuiltInHlThemes
} from "@wenyan-md/core";
import * as csstree from "css-tree";
var registered = false;
function ensureThemesRegistered() {
  if (registered) return;
  registerAllBuiltInThemes();
  registerBuiltInHlThemes();
  registered = true;
}
var EXPOSED_THEMES = [
  {
    id: "default",
    name: "经典默认 (Default)",
    description: "文颜默认排版主题，简洁清晰、通用性强",
    license: "Apache-2.0 (@wenyan-md/core)",
    defaultPrimaryColor: "#3f51b5",
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true
  },
  {
    id: "orangeheart",
    name: "暖橙之心 (OrangeHeart)",
    description: "温暖橙色调科技与深度长文排版主题",
    license: "MIT (Typora OrangeHeart via @wenyan-md/core)",
    defaultPrimaryColor: "#ef7060",
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true
  },
  {
    id: "lapis",
    name: "青金石 (Lapis)",
    description: "雅致青蓝学术与技术博客主题（含 CSS 变量静态展开）",
    license: "MIT (Typora Lapis via @wenyan-md/core)",
    defaultPrimaryColor: "#4870ac",
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true
  }
];
var EXPOSED_THEME_IDS = new Set(EXPOSED_THEMES.map((t) => t.id));
var HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function validateThemeId(themeId) {
  if (!EXPOSED_THEME_IDS.has(themeId)) {
    throw new Error(`UNKNOWN_THEME: "${themeId}" is not in the audited theme set (${[...EXPOSED_THEME_IDS].join(", ")})`);
  }
  return themeId;
}
function validateThemeParams(params) {
  if (!params) return {};
  const validated = {};
  if (params.primaryColor !== void 0 && params.primaryColor !== "") {
    if (typeof params.primaryColor !== "string" || !HEX_COLOR_RE.test(params.primaryColor.trim())) {
      throw new Error("INVALID_THEME_PARAM: primaryColor must be a 6-digit hex color like #4870ac");
    }
    validated.primaryColor = params.primaryColor.trim();
  }
  if (params.fontSize !== void 0) {
    if (typeof params.fontSize !== "number" || !Number.isFinite(params.fontSize) || params.fontSize < 13 || params.fontSize > 20) {
      throw new Error("INVALID_THEME_PARAM: fontSize must be a number between 13 and 20");
    }
    validated.fontSize = Math.round(params.fontSize);
  }
  return validated;
}
function resolveThemeCss(rawCss, themeId, params) {
  const validParams = validateThemeParams(params);
  const ast = csstree.parse(rawCss);
  const vars = /* @__PURE__ */ new Map();
  csstree.walk(ast, {
    visit: "Rule",
    enter(node) {
      const sel = csstree.generate(node.prelude).trim();
      if (sel === ":root" || sel === "#wenyan") {
        csstree.walk(node.block, {
          visit: "Declaration",
          enter(decl) {
            if (decl.property.startsWith("--")) {
              vars.set(decl.property, csstree.generate(decl.value).trim());
            }
          }
        });
      }
    }
  });
  if (validParams.primaryColor && vars.has("--primary-color")) {
    vars.set("--primary-color", validParams.primaryColor);
  }
  const resolveVarString = (input, stack = /* @__PURE__ */ new Set()) => {
    return input.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, varName, fallback) => {
      if (stack.has(varName)) {
        throw new Error(`Cyclic CSS custom property detected: ${varName}`);
      }
      const rawVal = vars.get(varName);
      if (rawVal === void 0) {
        if (fallback !== void 0) return resolveVarString(fallback.trim(), stack);
        throw new Error(`Unresolvable CSS custom property in theme "${themeId}": ${varName}`);
      }
      const nextStack = new Set(stack);
      nextStack.add(varName);
      return resolveVarString(rawVal, nextStack);
    });
  };
  const resolvedRules = [];
  csstree.walk(ast, {
    visit: "Rule",
    enter(node) {
      const sel = csstree.generate(node.prelude).trim();
      if (sel === ":root") return;
      const decls = [];
      csstree.walk(node.block, {
        visit: "Declaration",
        enter(decl) {
          if (decl.property.startsWith("--")) return;
          const valStr = csstree.generate(decl.value).trim();
          const resolvedVal = valStr.includes("var(") ? resolveVarString(valStr) : valStr;
          decls.push(`${decl.property}: ${resolvedVal}${decl.important ? " !important" : ""};`);
        }
      });
      if (decls.length > 0) {
        resolvedRules.push(`${sel} { ${decls.join(" ")} }`);
      }
    }
  });
  if (validParams.fontSize) {
    resolvedRules.push(`#wenyan { font-size: ${validParams.fontSize}px; }`);
    resolvedRules.push(`#wenyan p, #wenyan li, #wenyan blockquote { font-size: ${validParams.fontSize}px; }`);
  }
  if (validParams.primaryColor) {
    const c = validParams.primaryColor;
    resolvedRules.push(`#wenyan h1, #wenyan h2, #wenyan h3, #wenyan a { color: ${c}; }`);
    resolvedRules.push(`#wenyan blockquote { border-left-color: ${c}; }`);
  }
  return resolvedRules.join("\n");
}
async function getResolvedThemeBundle(themeId, params) {
  ensureThemesRegistered();
  const validId = validateThemeId(themeId);
  const theme = getTheme(validId);
  if (!theme) {
    throw new Error(`UNKNOWN_THEME: theme "${validId}" failed to load from @wenyan-md/core`);
  }
  const rawCss = await theme.getCss();
  const themeCss = resolveThemeCss(rawCss, validId, params);
  const hl = getHlTheme("github") ?? getHlTheme("solarized-light") ?? getAllHlThemes()[0];
  const hlThemeCss = hl ? await hl.getCss() : "";
  return { themeId: validId, themeCss, hlThemeCss };
}

// src/host/config.ts
var DEFAULT_CONFIG = {
  defaultTheme: "default",
  outputDir: "",
  inputDirs: [],
  linkToFootnote: true,
  maxSourceBytes: 512 * 1024,
  maxOutputBytes: 16 * 1024 * 1024,
  maxDiagramBlocks: 20,
  maxDiagramSourceBytes: 64 * 1024,
  maxSvgBytes: 2 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
  maxImagePixels: 25e6,
  diagramScale: 2
};
var Config = Schema.object({
  defaultTheme: Schema.union(["default", "orangeheart", "lapis"]).default(DEFAULT_CONFIG.defaultTheme),
  outputDir: Schema.string().default(DEFAULT_CONFIG.outputDir),
  inputDirs: Schema.array(Schema.string()).default([]),
  linkToFootnote: Schema.boolean().default(DEFAULT_CONFIG.linkToFootnote),
  maxSourceBytes: Schema.number().min(1024).max(16 * 1024 * 1024).default(DEFAULT_CONFIG.maxSourceBytes),
  maxOutputBytes: Schema.number().min(4096).max(64 * 1024 * 1024).default(DEFAULT_CONFIG.maxOutputBytes),
  maxDiagramBlocks: Schema.number().min(1).max(100).default(DEFAULT_CONFIG.maxDiagramBlocks),
  maxDiagramSourceBytes: Schema.number().min(1024).max(1024 * 1024).default(DEFAULT_CONFIG.maxDiagramSourceBytes),
  maxSvgBytes: Schema.number().min(4096).max(16 * 1024 * 1024).default(DEFAULT_CONFIG.maxSvgBytes),
  maxImageBytes: Schema.number().min(4096).max(32 * 1024 * 1024).default(DEFAULT_CONFIG.maxImageBytes),
  maxImagePixels: Schema.number().min(1e4).max(1e8).default(DEFAULT_CONFIG.maxImagePixels),
  diagramScale: Schema.number().min(1).max(4).default(DEFAULT_CONFIG.diagramScale)
});
function normalizeConfig(raw) {
  const defaultTheme = raw?.defaultTheme ?? DEFAULT_CONFIG.defaultTheme;
  if (!EXPOSED_THEME_IDS.has(defaultTheme)) {
    throw new Error(`config.defaultTheme must be one of ${[...EXPOSED_THEME_IDS].join(", ")}`);
  }
  const merged = {
    defaultTheme,
    outputDir: typeof raw?.outputDir === "string" ? raw.outputDir.trim() : "",
    inputDirs: Array.isArray(raw?.inputDirs) ? raw.inputDirs.filter((d) => typeof d === "string" && d.trim().length > 0) : [],
    linkToFootnote: typeof raw?.linkToFootnote === "boolean" ? raw.linkToFootnote : DEFAULT_CONFIG.linkToFootnote,
    maxSourceBytes: typeof raw?.maxSourceBytes === "number" ? raw.maxSourceBytes : DEFAULT_CONFIG.maxSourceBytes,
    maxOutputBytes: typeof raw?.maxOutputBytes === "number" ? raw.maxOutputBytes : DEFAULT_CONFIG.maxOutputBytes,
    maxDiagramBlocks: typeof raw?.maxDiagramBlocks === "number" ? raw.maxDiagramBlocks : DEFAULT_CONFIG.maxDiagramBlocks,
    maxDiagramSourceBytes: typeof raw?.maxDiagramSourceBytes === "number" ? raw.maxDiagramSourceBytes : DEFAULT_CONFIG.maxDiagramSourceBytes,
    maxSvgBytes: typeof raw?.maxSvgBytes === "number" ? raw.maxSvgBytes : DEFAULT_CONFIG.maxSvgBytes,
    maxImageBytes: typeof raw?.maxImageBytes === "number" ? raw.maxImageBytes : DEFAULT_CONFIG.maxImageBytes,
    maxImagePixels: typeof raw?.maxImagePixels === "number" ? raw.maxImagePixels : DEFAULT_CONFIG.maxImagePixels,
    diagramScale: typeof raw?.diagramScale === "number" ? raw.diagramScale : DEFAULT_CONFIG.diagramScale
  };
  if (merged.maxSourceBytes < 1024 || merged.maxOutputBytes < 4096) {
    throw new Error("config.maxSourceBytes / maxOutputBytes out of allowed bounds");
  }
  return merged;
}

// src/host/routes.ts
import fs3 from "node:fs/promises";
import path4 from "node:path";

// src/shared/contracts.ts
var API_PATH = "/api/wechat-article";
var CONTRACT_VERSION = 2;
var COMPAT_PROFILE_VERSION = "2026-12-28-v2";

// src/shared/draft-utils.ts
function deriveDraftTitle(markdown, fallback = "未命名文章") {
  const match = markdown.match(/^#\s+(.+)$/m);
  const title = match?.[1]?.replace(/\s+#+\s*$/, "").trim() ?? "";
  return title || fallback;
}

// src/host/errors.ts
var WxError = class extends Error {
  code;
  details;
  constructor(code, message, details) {
    super(message);
    this.name = "WxError";
    this.code = code;
    this.details = details;
  }
  toEnvelope() {
    return this.details ? { code: this.code, message: this.message, details: this.details } : { code: this.code, message: this.message };
  }
};
function toWxErrorEnvelope(cause) {
  if (cause instanceof WxError) return cause.toEnvelope();
  if (cause instanceof Error) {
    if (cause.name === "AbortError") return { code: "CANCELLED", message: "Operation was cancelled" };
    if (cause.message.startsWith("UNKNOWN_THEME:")) return { code: "UNKNOWN_THEME", message: cause.message };
    if (cause.message.startsWith("INVALID_THEME_PARAM:")) return { code: "INVALID_THEME_PARAM", message: cause.message };
  }
  return {
    code: "INTERNAL_ERROR",
    message: cause instanceof Error ? cause.message : "Unexpected error"
  };
}

// src/host/fs-boundary.ts
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
var utf8Decoder = new TextDecoder("utf-8", { fatal: true });
function computeVersion(stat, bytes) {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return `v1:${Math.floor(stat.mtimeMs)}:${stat.size}:${stat.ino ?? 0}:${hash}`;
}
async function isInsideAnyRoot(targetPath, allowedRoots) {
  const resolvedTarget = path.resolve(targetPath);
  for (const root of allowedRoots) {
    if (!root) continue;
    try {
      const canonicalRoot = await fs.realpath(path.resolve(root));
      let canonicalTarget;
      try {
        const st = await fs.lstat(resolvedTarget);
        if (st.isSymbolicLink()) {
          throw new WxError("SYMLINK_FORBIDDEN", "Symbolic links are not allowed");
        }
        canonicalTarget = await fs.realpath(resolvedTarget);
      } catch (err) {
        if (err instanceof WxError) throw err;
        if (err?.code === "ENOENT") {
          const parentReal = await fs.realpath(path.dirname(resolvedTarget)).catch(() => path.dirname(resolvedTarget));
          canonicalTarget = path.join(parentReal, path.basename(resolvedTarget));
        } else {
          continue;
        }
      }
      const rel = path.relative(canonicalRoot, canonicalTarget);
      if (rel === "" || !rel.startsWith("..") && !path.isAbsolute(rel)) {
        return canonicalTarget;
      }
    } catch (err) {
      if (err instanceof WxError) throw err;
    }
  }
  return null;
}
async function assertSymlinkFreeWithinRoot(rootDir, relOrChildPath) {
  const canonicalRoot = await fs.realpath(path.resolve(rootDir));
  const candidate = path.isAbsolute(relOrChildPath) ? path.resolve(relOrChildPath) : path.resolve(canonicalRoot, relOrChildPath);
  const rel = path.relative(canonicalRoot, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new WxError("PATH_OUTSIDE_SCOPE", "Path escapes allowed root directory");
  }
  const segments = rel.split(path.sep).filter(Boolean);
  let cur = canonicalRoot;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    try {
      const st = await fs.lstat(cur);
      if (st.isSymbolicLink()) {
        throw new WxError("SYMLINK_FORBIDDEN", "Symbolic links are forbidden inside authorized scope");
      }
    } catch (err) {
      if (err instanceof WxError) throw err;
      if (err?.code === "ENOENT") break;
      throw err;
    }
  }
  return candidate;
}
async function readMarkdownFile(filePath, maxBytes) {
  const resolved = path.resolve(filePath);
  let st;
  try {
    st = await fs.lstat(resolved);
  } catch (err) {
    if (err?.code === "ENOENT") {
      throw new WxError("NOT_FOUND", "Markdown file not found");
    }
    throw err;
  }
  if (st.isSymbolicLink()) {
    throw new WxError("SYMLINK_FORBIDDEN", "Symbolic link source files are not allowed");
  }
  if (!st.isFile()) {
    throw new WxError("INVALID_INPUT", "Target path is not a regular file");
  }
  if (st.size > maxBytes) {
    throw new WxError("SOURCE_TOO_LARGE", `Source file exceeds maxSourceBytes (${maxBytes} bytes)`);
  }
  const realPath = await fs.realpath(resolved);
  const bytes = await fs.readFile(realPath);
  if (bytes.includes(0)) {
    throw new WxError("INVALID_INPUT", "File contains NUL bytes and is not valid UTF-8 Markdown");
  }
  let content;
  try {
    content = utf8Decoder.decode(bytes);
  } catch {
    throw new WxError("INVALID_INPUT", "File is not valid UTF-8");
  }
  return { content, version: computeVersion(st, bytes), sizeBytes: bytes.byteLength, realPath };
}
async function writeNewFileCreateIfAbsent(targetPath, content) {
  const resolved = path.resolve(targetPath);
  const bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  try {
    const handle = await fs.open(resolved, "wx");
    try {
      await handle.writeFile(bytes);
    } finally {
      await handle.close();
    }
  } catch (err) {
    if (err?.code === "EEXIST") {
      throw new WxError("FILE_EXISTS", "Output file already exists and will not be overwritten");
    }
    throw err;
  }
  return { path: resolved, bytes: bytes.byteLength };
}
async function replaceMarkdownIfVersion(filePath, content, expectedVersion, maxBytes) {
  const current = await readMarkdownFile(filePath, maxBytes);
  if (current.version !== expectedVersion) {
    throw new WxError("STALE_VERSION", "Markdown file was modified externally since it was opened", {
      expectedVersion,
      currentVersion: current.version,
      diskContent: current.content
    });
  }
  const bytes = Buffer.from(content, "utf8");
  if (bytes.byteLength > maxBytes) {
    throw new WxError("SOURCE_TOO_LARGE", `Content exceeds maxSourceBytes (${maxBytes} bytes)`);
  }
  const tmpPath = path.join(path.dirname(current.realPath), `.wx-tmp-${process.pid}-${randomUUID()}`);
  try {
    await fs.writeFile(tmpPath, bytes, { flag: "wx" });
    await fs.rename(tmpPath, current.realPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {
    });
    throw err;
  }
  const st = await fs.lstat(current.realPath);
  return { version: computeVersion(st, bytes), sizeBytes: bytes.byteLength };
}
var BITMAP_MIMES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp"
};
async function readAuthorizedLocalBitmap(baseDir, relImagePath, maxImageBytes) {
  if (/^(?:https?:|data:|javascript:|file:)/i.test(relImagePath)) {
    throw new WxError("INVALID_INPUT", "Expected local relative image path");
  }
  const absImg = await assertSymlinkFreeWithinRoot(baseDir, relImagePath);
  const ext = path.extname(absImg).toLowerCase();
  const mimeType = BITMAP_MIMES[ext];
  if (!mimeType) {
    throw new WxError("INVALID_INPUT", `Unsupported or non-bitmap local image format: ${ext || "(none)"}`);
  }
  const st = await fs.lstat(absImg);
  if (st.isSymbolicLink()) throw new WxError("SYMLINK_FORBIDDEN", "Symlink image forbidden");
  if (!st.isFile()) throw new WxError("NOT_FOUND", "Local image not found");
  if (st.size > maxImageBytes) {
    throw new WxError("INVALID_INPUT", `Image exceeds maxImageBytes (${maxImageBytes} bytes)`);
  }
  const bytes = await fs.readFile(absImg);
  return {
    dataUri: `data:${mimeType};base64,${bytes.toString("base64")}`,
    mimeType,
    bytes: bytes.byteLength
  };
}

// src/host/folders.ts
import fs2 from "node:fs/promises";
import path2 from "node:path";
var MARKDOWN_RE = /\.(md|markdown)$/i;
var MAX_FOLDER_FILES = 200;
async function pickFolder(picker, signal) {
  const capability = picker?.capability();
  if (capability?.kind === "native") return { kind: "native", path: await capability.pick(signal) || null };
  return { kind: capability?.kind === "browse" ? "browse" : "unavailable" };
}
async function browseFolder(picker, target, signal) {
  const capability = picker?.capability();
  if (capability?.kind !== "browse") throw new WxError("HOST_UNSUPPORTED", "当前环境不支持应用内浏览文件夹");
  const listing = await capability.list(target, signal);
  return {
    path: listing.path,
    crumbs: listing.crumbs.map(({ name: name2, path: p }) => ({ name: name2, path: p })),
    entries: listing.entries.filter((entry) => !entry.hidden).map(({ name: name2, path: p }) => ({ name: name2, path: p })),
    truncated: listing.truncated
  };
}
async function listMarkdownFiles(directory) {
  if (!path2.isAbsolute(directory)) throw new WxError("INVALID_INPUT", "文件夹路径必须是绝对路径");
  let real;
  let names;
  try {
    real = await fs2.realpath(directory);
    const entries = await fs2.readdir(real, { withFileTypes: true });
    names = entries.filter((e) => e.isFile() && !e.name.startsWith(".") && MARKDOWN_RE.test(e.name)).map((e) => e.name);
  } catch (cause) {
    throw new WxError("NOT_FOUND", `无法读取文件夹：${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const files = [];
  for (const name2 of names) {
    const filePath = path2.join(real, name2);
    const stat = await fs2.lstat(filePath).catch(() => null);
    if (stat?.isFile()) files.push({ name: name2, path: filePath, sizeBytes: stat.size, updatedAt: stat.mtime.toISOString() });
  }
  files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
  return { path: real, files: files.slice(0, MAX_FOLDER_FILES), truncated: files.length > MAX_FOLDER_FILES };
}

// src/host/renderer.ts
import path3 from "node:path";
import { createWenyanCore } from "@wenyan-md/core";
import { JSDOM } from "jsdom";

// src/shared/sanitizer.ts
import createDOMPurify from "dompurify";
var ALLOWED_TAGS = [
  "section",
  "div",
  "span",
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ins",
  "mark",
  "sub",
  "sup",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "colgroup",
  "col",
  "a",
  "img",
  "figure",
  "figcaption",
  "details",
  "summary",
  // Safe SVG subset for MathJax & Mermaid output
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "marker",
  "use",
  "clippath",
  "title",
  "desc",
  "foreignobject"
];
var ALLOWED_ATTRS = [
  "id",
  "class",
  "style",
  "href",
  "src",
  "alt",
  "title",
  "width",
  "height",
  "colspan",
  "rowspan",
  "align",
  "valign",
  "data-code",
  "data-lang",
  // SVG attrs
  "viewbox",
  "viewBox",
  "xmlns",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "points",
  "transform",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-size",
  "font-family",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
  "marker-end",
  "marker-start",
  "marker-mid",
  "aria-hidden",
  "role",
  "focusable",
  // 箭头尺寸与文字定位所需的几何属性
  "markerwidth",
  "markerheight",
  "markerunits",
  "refx",
  "refy",
  "orient",
  "dx",
  "dy",
  "preserveaspectratio"
];
var ALLOWED_CSS_PROPERTIES = /* @__PURE__ */ new Set([
  "color",
  "background",
  "background-color",
  "background-image",
  "font",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-decoration",
  "text-indent",
  "text-transform",
  "white-space",
  "word-break",
  "word-wrap",
  "overflow-wrap",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-width",
  "border-style",
  "border-radius",
  "border-collapse",
  "border-spacing",
  "display",
  "vertical-align",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "box-sizing",
  "overflow",
  "overflow-x",
  "overflow-y",
  "list-style",
  "list-style-type",
  "list-style-position",
  "opacity",
  "visibility",
  "box-shadow",
  "flex",
  "flex-direction",
  "justify-content",
  "align-items",
  "gap",
  "fill",
  "stroke",
  "stroke-width"
]);
function sanitizeInlineStyle(styleValue) {
  const safeDecls = [];
  for (const part of styleValue.split(";")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!ALLOWED_CSS_PROPERTIES.has(prop)) continue;
    if (/expression\s*\(|javascript:|vbscript:|@import|-moz-binding|behavior\s*:/i.test(val)) continue;
    if (/url\s*\(/i.test(val) && !/url\s*\(\s*['"]?data:image\/(?:png|jpeg|gif|webp);base64,/i.test(val)) continue;
    safeDecls.push(`${prop}: ${val}`);
  }
  return safeDecls.join("; ");
}
function sanitizeHtmlWithWindow(win, dirtyHtml) {
  const purifier = createDOMPurify(win);
  return purifier.sanitize(dirtyHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ALLOWED_ATTRS,
    FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "input", "button", "textarea", "select", "style", "link", "meta", "base"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "srcdoc"],
    ALLOW_DATA_ATTR: false
  });
}
function applyLinkAndStyleAllowlist(root, diagnostics) {
  for (const el of Array.from(root.querySelectorAll("[style]"))) {
    const raw = el.getAttribute("style") ?? "";
    const cleaned = sanitizeInlineStyle(raw);
    if (cleaned) el.setAttribute("style", cleaned);
    else el.removeAttribute("style");
  }
  for (const a of Array.from(root.querySelectorAll("a"))) {
    const href = (a.getAttribute("href") ?? "").trim();
    if (!href) continue;
    if (/^(?:javascript:|vbscript:|file:|data:)/i.test(href)) {
      a.removeAttribute("href");
      diagnostics.push({
        code: "UNSAFE_LINK_STRIPPED",
        severity: "warning",
        message: `已移除不安全链接协议：${href.slice(0, 60)}`,
        snippet: a.textContent?.slice(0, 80),
        suggestion: "仅支持 https://、http:// 或 mailto: 外部链接"
      });
    } else if (!/^(?:https?:|mailto:|#)/i.test(href)) {
      a.removeAttribute("href");
      diagnostics.push({
        code: "RELATIVE_LINK_DEGRADED",
        severity: "info",
        message: `内部相对链接「${href}」已保留文字并移除 href（公众号不支持本地相对链接）`,
        snippet: a.textContent?.slice(0, 80),
        suggestion: "如需跳转请替换为已发布的公网 https:// 链接"
      });
    }
  }
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const firstRow = table.querySelector("tr");
    const colCount = firstRow ? firstRow.children.length : 0;
    if (colCount > 4) {
      diagnostics.push({
        code: "WIDE_TABLE_WARNING",
        severity: "info",
        message: `检测到 ${colCount} 列宽表格，在手机端公众号阅读时可能需要横向滚动或换行`,
        suggestion: "建议精简列数或拆分为列表以获得更好的手机端阅读体验"
      });
    }
  }
}
function buildExportDocumentHtml(title, bodyHtml) {
  const safeTitle = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  return [
    "<!DOCTYPE html>",
    '<html lang="zh-CN">',
    "<head>",
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: blob:; style-src 'unsafe-inline';">`,
    `  <title>${safeTitle}</title>`,
    "</head>",
    '<body style="margin:0;padding:24px 16px;background:#ffffff;color:#1f2328;">',
    '  <main style="max-width:677px;margin:0 auto;">',
    bodyHtml,
    "  </main>",
    "</body>",
    "</html>",
    ""
  ].join("\n");
}

// src/host/renderer.ts
function extractTitleFromMarkdown(markdown, fallback = "公众号文章") {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}
function countMermaidBlocks(markdown) {
  const matches = markdown.match(/^```mermaid\b/gm);
  return matches ? matches.length : 0;
}
async function renderArticleOnHost(source, config, options = {}) {
  if (options.signal?.aborted) throw new WxError("CANCELLED", "Conversion cancelled");
  const sourceBytes = Buffer.byteLength(source.markdown, "utf8");
  if (sourceBytes > config.maxSourceBytes) {
    throw new WxError("SOURCE_TOO_LARGE", `Markdown source exceeds maxSourceBytes (${config.maxSourceBytes} bytes)`);
  }
  const diagnostics = [];
  const assets = [];
  const { themeId, themeCss, hlThemeCss } = await getResolvedThemeBundle(
    source.themeId ?? config.defaultTheme,
    source.themeParams
  );
  if (options.signal?.aborted) throw new WxError("CANCELLED", "Conversion cancelled");
  const core = await createWenyanCore({
    isConvertMathJax: true,
    isWechat: true,
    mermaid: false
  });
  const fm = await core.handleFrontMatter(source.markdown);
  const title = fm.title && fm.title.trim() || extractTitleFromMarkdown(fm.content);
  const rawRendered = await core.renderMarkdown(fm.content, true);
  if (options.signal?.aborted) throw new WxError("CANCELLED", "Conversion cancelled");
  const dom = new JSDOM(`<!DOCTYPE html><html><body><section id="wenyan"></section></body></html>`);
  const { window } = dom;
  const { document } = window;
  const wenyanEl = document.getElementById("wenyan");
  wenyanEl.innerHTML = sanitizeHtmlWithWindow(window, rawRendered);
  applyLinkAndStyleAllowlist(wenyanEl, diagnostics);
  let selfContained = true;
  let assetSeq = 0;
  for (const img of Array.from(wenyanEl.querySelectorAll("img"))) {
    if (options.signal?.aborted) throw new WxError("CANCELLED", "Conversion cancelled");
    const src = (img.getAttribute("src") ?? "").trim();
    const assetId = `asset-${++assetSeq}`;
    if (!src) {
      img.remove();
      continue;
    }
    if (/^https?:\/\//i.test(src)) {
      selfContained = false;
      assets.push({
        id: assetId,
        kind: "remote-image",
        src,
        mimeType: "image/*",
        bytes: 0,
        status: "remote-unfetched",
        reason: "远程图片保留 https 地址，Host 不代为下载（非完全自包含）"
      });
      diagnostics.push({
        code: "REMOTE_IMAGE_NOT_EMBEDDED",
        severity: "info",
        message: `远程图片未内嵌（非完全自包含）：${src.slice(0, 80)}`,
        suggestion: "复制到公众号时请确认图片可正常访问或手动上传至公众号素材库"
      });
      continue;
    }
    if (/^(?:javascript:|file:|vbscript:)/i.test(src)) {
      img.removeAttribute("src");
      assets.push({ id: assetId, kind: "local-image", src: "", mimeType: "application/octet-stream", bytes: 0, status: "rejected", reason: "禁止的协议" });
      diagnostics.push({ code: "UNSAFE_IMAGE_SRC", severity: "warning", message: "已移除不安全的图片协议" });
      continue;
    }
    if (/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(src)) {
      assets.push({ id: assetId, kind: "local-image", mimeType: "image/*", bytes: src.length, status: "embedded" });
      continue;
    }
    const baseDir = options.authorizedImageBaseDir ?? (source.sourcePath ? path3.dirname(path3.resolve(source.sourcePath)) : void 0);
    if (!baseDir) {
      img.removeAttribute("src");
      assets.push({
        id: assetId,
        kind: "local-image",
        src,
        mimeType: "application/octet-stream",
        bytes: 0,
        status: "rejected",
        reason: "内联 Markdown 无来源目录，无法解析本地相对图片"
      });
      diagnostics.push({
        code: "LOCAL_IMAGE_NO_BASE_DIR",
        severity: "warning",
        message: `无法解析本地相对图片「${src}」（请提供 sourcePath 或使用完整链接）`
      });
      continue;
    }
    try {
      const embedded = await readAuthorizedLocalBitmap(baseDir, src, config.maxImageBytes);
      img.setAttribute("src", embedded.dataUri);
      assets.push({
        id: assetId,
        kind: "local-image",
        src,
        mimeType: embedded.mimeType,
        bytes: embedded.bytes,
        status: "embedded"
      });
    } catch (err) {
      img.removeAttribute("src");
      const msg = err instanceof Error ? err.message : "Local image failed";
      assets.push({
        id: assetId,
        kind: "local-image",
        src,
        mimeType: "application/octet-stream",
        bytes: 0,
        status: "rejected",
        reason: msg
      });
      diagnostics.push({
        code: "LOCAL_IMAGE_REJECTED",
        severity: "warning",
        message: `本地图片「${src}」未内嵌：${msg}`
      });
    }
  }
  const mermaidCount = Math.max(
    countMermaidBlocks(fm.content),
    wenyanEl.querySelectorAll("code.language-mermaid").length
  );
  let diagramStatus = "none";
  if (mermaidCount > 0) {
    diagramStatus = "requires_client_render";
    for (let i = 0; i < mermaidCount; i++) {
      assets.push({
        id: `mermaid-${i + 1}`,
        kind: "mermaid-diagram",
        mimeType: "text/vnd.mermaid",
        bytes: 0,
        status: "requires-client-render",
        reason: "Host 端不执行 Mermaid 渲染；请在 DSH 文章排版面板中渲染图表"
      });
    }
    diagnostics.push({
      code: "MERMAID_REQUIRES_CLIENT_RENDER",
      severity: "info",
      message: `检测到 ${mermaidCount} 个 Mermaid 图表：Host 批处理保留源码，请在文章面板中渲染成图`,
      suggestion: "打开 DSH「文章排版」面板载入本文即可逐块渲染 Mermaid 图表并复制 PNG"
    });
  }
  const isAddFootnote = source.linkToFootnote ?? config.linkToFootnote;
  const styledHtml = await core.applyStylesWithResolvedCss(wenyanEl, {
    themeCss,
    hlThemeCss,
    isMacStyle: false,
    isAddFootnote
  });
  const finalDom = new JSDOM(`<!DOCTYPE html><html><body><div id="out"></div></body></html>`);
  const outEl = finalDom.window.document.getElementById("out");
  outEl.innerHTML = sanitizeHtmlWithWindow(finalDom.window, styledHtml);
  applyLinkAndStyleAllowlist(outEl, diagnostics);
  const html = outEl.innerHTML;
  const documentHtml = buildExportDocumentHtml(title, html);
  const outBytes = Buffer.byteLength(documentHtml, "utf8");
  if (outBytes > config.maxOutputBytes) {
    throw new WxError("OUTPUT_TOO_LARGE", `Rendered HTML exceeds maxOutputBytes (${config.maxOutputBytes} bytes)`);
  }
  dom.window.close();
  finalDom.window.close();
  return {
    title,
    html,
    documentHtml,
    renderer: "host",
    themeId,
    diagnostics,
    assets,
    diagramStatus,
    selfContained,
    compatProfileVersion: COMPAT_PROFILE_VERSION
  };
}

// src/host/routes.ts
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify({ compatProfileVersion: COMPAT_PROFILE_VERSION, ...body }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}
function requireString(value, field) {
  if (typeof value !== "string") throw new WxError("INVALID_INPUT", `${field} must be a string`);
  return value;
}
function requireRevision(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new WxError("INVALID_INPUT", "expectedRevision must be a positive integer");
  }
  return value;
}
function parseStyle(raw) {
  if (!raw || typeof raw !== "object") throw new WxError("INVALID_INPUT", "style must be an object");
  const style = raw;
  const themeId = validateThemeId(String(style.themeId ?? ""));
  const themeParams = validateThemeParams(style.themeParams ?? {});
  if (typeof style.linkToFootnote !== "boolean") throw new WxError("INVALID_INPUT", "style.linkToFootnote must be a boolean");
  return { themeId, themeParams, linkToFootnote: style.linkToFootnote };
}
function parsePatch(raw, config) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new WxError("INVALID_INPUT", "patch must be an object");
  const r = raw;
  const patch = {};
  if ("markdown" in r) patch.markdown = requireString(r.markdown, "patch.markdown");
  if ("title" in r) patch.title = requireString(r.title, "patch.title");
  if ("titleMode" in r) {
    if (r.titleMode !== "auto" && r.titleMode !== "manual") throw new WxError("INVALID_INPUT", "patch.titleMode must be auto or manual");
    patch.titleMode = r.titleMode;
  }
  if ("sourcePath" in r) {
    if (r.sourcePath === null) patch.sourcePath = null;
    else patch.sourcePath = requireString(r.sourcePath, "patch.sourcePath").trim() || void 0;
  }
  if ("themeId" in r) patch.themeId = validateThemeId(requireString(r.themeId, "patch.themeId"));
  if ("themeParams" in r) patch.themeParams = validateThemeParams(r.themeParams);
  if ("linkToFootnote" in r) {
    if (typeof r.linkToFootnote !== "boolean") throw new WxError("INVALID_INPUT", "patch.linkToFootnote must be a boolean");
    patch.linkToFootnote = r.linkToFootnote;
  }
  void config;
  return patch;
}
function createWechatApiHandler(options) {
  const { config, draftStore, panelAuthorizedDirs } = options;
  const picker = () => options.getDirectoryPicker?.();
  return async (request) => {
    let req;
    try {
      req = await request.json();
      if (!req || typeof req !== "object" || typeof req.action !== "string") {
        throw new WxError("INVALID_INPUT", "Malformed JSON request");
      }
      if (req.contractVersion !== CONTRACT_VERSION) {
        throw new WxError("INVALID_INPUT", `Unsupported contractVersion: ${String(req.contractVersion)}`);
      }
    } catch (cause) {
      return jsonResponse({ ok: false, error: toWxErrorEnvelope(cause) }, 400);
    }
    const p = req.payload ?? {};
    const optionalId = typeof p.id === "string" && p.id.trim() ? p.id.trim() : void 0;
    try {
      switch (req.action) {
        case "themes.list": {
          return jsonResponse({ ok: true, result: { themes: EXPOSED_THEMES, defaultTheme: config.defaultTheme } });
        }
        case "draft.list": {
          const state = await draftStore.getLibraryState();
          return jsonResponse({ ok: true, result: state });
        }
        case "draft.get": {
          const draft = await draftStore.getDraft(optionalId);
          const ui = await draftStore.getUi();
          return jsonResponse({ ok: true, revision: draft?.revision, result: { draft, ui } });
        }
        case "draft.create": {
          const style = p.style !== void 0 ? parseStyle(p.style) : void 0;
          const markdown = p.markdown !== void 0 ? requireString(p.markdown, "markdown") : void 0;
          const title = p.title !== void 0 ? requireString(p.title, "title") : void 0;
          const sourcePath = typeof p.sourcePath === "string" && p.sourcePath.trim() ? p.sourcePath.trim() : void 0;
          const draft = await draftStore.createDraft({ style, markdown, title, sourcePath });
          const state = await draftStore.getLibraryState();
          return jsonResponse({ ok: true, revision: draft.revision, result: { draft, ...state } });
        }
        case "draft.save": {
          const expectedRevision = requireRevision(p.expectedRevision);
          const patch = parsePatch(p.patch, config);
          const saved = await draftStore.saveDraft(optionalId, expectedRevision, patch);
          return jsonResponse({ ok: true, revision: saved.revision, result: { draft: saved } });
        }
        case "draft.rename": {
          if (!optionalId) throw new WxError("INVALID_INPUT", "id is required");
          const id = optionalId;
          const expectedRevision = requireRevision(p.expectedRevision);
          const title = requireString(p.title, "title");
          const draft = await draftStore.renameDraft(id, expectedRevision, title);
          return jsonResponse({ ok: true, revision: draft.revision, result: { draft } });
        }
        case "draft.delete": {
          if (!optionalId) throw new WxError("INVALID_INPUT", "id is required");
          const expectedRevision = requireRevision(p.expectedRevision);
          const result = await draftStore.deleteDraft(optionalId, expectedRevision);
          return jsonResponse({ ok: true, result });
        }
        case "draft.setActive": {
          if (!optionalId) throw new WxError("INVALID_INPUT", "id is required");
          const activeDraftId = await draftStore.setActive(optionalId);
          return jsonResponse({ ok: true, result: { activeDraftId } });
        }
        case "prefs.save": {
          const ui = await draftStore.saveUi({ previewDeviceId: requireString(p.previewDeviceId, "previewDeviceId") });
          return jsonResponse({ ok: true, result: { ui } });
        }
        case "article.check": {
          const rendered = await renderArticleOnHost(
            {
              markdown: String(p.markdown ?? ""),
              sourcePath: typeof p.sourcePath === "string" ? p.sourcePath : void 0,
              themeId: validateThemeId(String(p.themeId ?? config.defaultTheme)),
              themeParams: validateThemeParams(p.themeParams ?? {}),
              linkToFootnote: typeof p.linkToFootnote === "boolean" ? p.linkToFootnote : config.linkToFootnote
            },
            config,
            { signal: request.signal }
          );
          return jsonResponse({
            ok: true,
            result: {
              title: rendered.title,
              themeId: rendered.themeId,
              diagramStatus: rendered.diagramStatus,
              selfContained: rendered.selfContained,
              diagnostics: rendered.diagnostics,
              assets: rendered.assets
            }
          });
        }
        case "folder.pick": {
          return jsonResponse({ ok: true, result: await pickFolder(picker(), request.signal) });
        }
        case "folder.browse": {
          const target = typeof p.path === "string" && p.path.trim() ? p.path : void 0;
          return jsonResponse({ ok: true, result: await browseFolder(picker(), target, request.signal) });
        }
        case "folder.files": {
          return jsonResponse({ ok: true, result: await listMarkdownFiles(requireString(p.path, "path")) });
        }
        case "file.open": {
          const filePath = String(p.path ?? "").trim();
          if (!filePath) throw new WxError("INVALID_INPUT", "File path is required");
          const file = await readMarkdownFile(filePath, config.maxSourceBytes);
          panelAuthorizedDirs.add(path4.dirname(file.realPath));
          const result = await openFileIntoLibrary(draftStore, file, p);
          return jsonResponse({ ok: true, revision: result.draft.revision, result });
        }
        case "file.save": {
          const filePath = String(p.path ?? "").trim();
          const expectedVersion = String(p.expectedVersion ?? "");
          if (!filePath || !expectedVersion) {
            throw new WxError("INVALID_INPUT", "path and expectedVersion are required");
          }
          const draftId = typeof p.draftId === "string" && p.draftId.trim() ? p.draftId.trim() : void 0;
          let boundPath;
          if (draftId) {
            const draft2 = await draftStore.getDraft(draftId);
            if (!draft2) throw new WxError("NOT_FOUND", "草稿不存在");
            const real = await fs3.realpath(filePath).catch(() => path4.resolve(filePath));
            if (draft2.sourcePath !== real) throw new WxError("INVALID_INPUT", "path does not match the draft source file");
            boundPath = real;
          }
          const saved = await replaceMarkdownIfVersion(filePath, String(p.content ?? ""), expectedVersion, config.maxSourceBytes);
          const draft = draftId && boundPath ? await draftStore.bindFile(draftId, boundPath, saved.version) : void 0;
          return jsonResponse({ ok: true, result: { path: path4.resolve(filePath), ...saved, ...draft ? { draft } : {} } });
        }
        case "file.saveAs": {
          const filePath = String(p.path ?? "").trim();
          if (!filePath) throw new WxError("INVALID_INPUT", "path is required");
          const draftId = typeof p.draftId === "string" && p.draftId.trim() ? p.draftId.trim() : void 0;
          if (draftId && !await draftStore.getDraft(draftId)) throw new WxError("NOT_FOUND", "草稿不存在");
          const written = await writeNewFileCreateIfAbsent(filePath, String(p.content ?? ""));
          const real = await fs3.realpath(written.path);
          panelAuthorizedDirs.add(path4.dirname(real));
          const readBack = await readMarkdownFile(real, config.maxSourceBytes);
          const draft = draftId ? await draftStore.bindFile(draftId, real, readBack.version) : void 0;
          return jsonResponse({ ok: true, result: { path: real, version: readBack.version, sizeBytes: readBack.sizeBytes, ...draft ? { draft } : {} } });
        }
        case "asset.read": {
          const sourcePath = String(p.sourcePath ?? "").trim();
          const relImage = String(p.imagePath ?? "").trim();
          if (!sourcePath || !relImage) throw new WxError("INVALID_INPUT", "sourcePath and imagePath are required");
          const baseDir = await fs3.realpath(path4.dirname(path4.resolve(sourcePath))).catch(() => "");
          if (!baseDir || !panelAuthorizedDirs.has(baseDir)) {
            throw new WxError("PATH_OUTSIDE_SCOPE", "Image directory is not authorized for panel preview");
          }
          const bitmap = await readAuthorizedLocalBitmap(baseDir, relImage, config.maxImageBytes);
          return jsonResponse({ ok: true, result: bitmap });
        }
        case "export.html": {
          const targetPath = String(p.outputPath ?? "").trim();
          const documentHtml = String(p.documentHtml ?? "");
          if (!targetPath || !documentHtml) {
            throw new WxError("INVALID_INPUT", "outputPath and documentHtml are required");
          }
          if (Buffer.byteLength(documentHtml, "utf8") > config.maxOutputBytes) {
            throw new WxError("OUTPUT_TOO_LARGE", "Export HTML exceeds maxOutputBytes");
          }
          const written = await writeNewFileCreateIfAbsent(targetPath, documentHtml);
          return jsonResponse({ ok: true, result: written });
        }
        default:
          throw new WxError("INVALID_INPUT", `Unknown action: ${String(req.action)}`);
      }
    } catch (cause) {
      const env = toWxErrorEnvelope(cause);
      const status = env.code === "NOT_FOUND" ? 404 : env.code === "FILE_EXISTS" || env.code === "DRAFT_CONFLICT" || env.code === "STALE_VERSION" ? 409 : env.code === "PATH_OUTSIDE_SCOPE" || env.code === "SYMLINK_FORBIDDEN" ? 403 : env.code === "INVALID_INPUT" || env.code === "UNKNOWN_THEME" || env.code === "INVALID_THEME_PARAM" ? 400 : env.code === "STORAGE_UNAVAILABLE" ? 503 : 500;
      return jsonResponse({ ok: false, error: env }, status);
    }
  };
}
async function openFileIntoLibrary(store, file, p) {
  const requested = typeof p.draftId === "string" && p.draftId ? await store.getDraft(p.draftId) : null;
  const existing = requested?.sourcePath === file.realPath ? requested : await store.findDraftBySourcePath(file.realPath);
  const resolution = p.resolution;
  if (existing) {
    if (resolution === "disk") {
      const expectedRevision = requireRevision(p.expectedRevision);
      await store.saveDraft(existing.id, expectedRevision, {
        markdown: file.content,
        sourcePath: file.realPath,
        title: existing.titleMode === "manual" ? existing.title : deriveDraftTitle(file.content),
        titleMode: existing.titleMode
      });
      const saved = await store.bindFile(existing.id, file.realPath, file.version);
      await store.setActive(existing.id);
      return { status: "existing", draftId: existing.id, path: file.realPath, draft: saved, file: { content: file.content, version: file.version } };
    }
    if (resolution === "draft") {
      await store.setActive(existing.id);
      const draft2 = existing.sourceVersion ? await store.getDraft(existing.id) : await store.bindFile(existing.id, file.realPath, file.version);
      return { status: "existing", draftId: existing.id, path: file.realPath, draft: draft2, file: { content: file.content, version: file.version } };
    }
    if (resolution !== void 0) throw new WxError("INVALID_INPUT", `Unsupported file.open resolution: ${String(resolution)}`);
    return { status: "existing", draftId: existing.id, path: file.realPath, draft: existing, file: { content: file.content, version: file.version } };
  }
  if (resolution !== void 0) throw new WxError("INVALID_INPUT", "No draft is bound to this file path");
  const style = p.style !== void 0 ? parseStyle(p.style) : void 0;
  const draft = await store.createDraft({ style, markdown: file.content, sourcePath: file.realPath, sourceVersion: file.version });
  return { status: "created", draftId: draft.id, path: file.realPath, draft, file: { content: file.content, version: file.version } };
}
function registerWechatRoutes(ctx, options) {
  const handler = createWechatApiHandler(options);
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

// src/host/storage.ts
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import { z } from "zod";
var STORAGE_SCHEMA_VERSION = 2;
var STORAGE_DOMAIN_NAME = "wechat_article";
var LEGACY_DRAFT_ID = "legacy-1";
var MAX_PREVIEW_DEVICE_ID_LENGTH = 64;
var themeParamsSchema = z.object({ primaryColor: z.string().optional(), fontSize: z.number().optional() });
var draftSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  titleMode: z.enum(["auto", "manual"]),
  markdown: z.string(),
  sourcePath: z.string().optional(),
  sourceVersion: z.string().optional(),
  // 不限定枚举：主题集合变化时旧草稿仍能打开。
  themeId: z.string(),
  themeParams: themeParamsSchema,
  linkToFootnote: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.number().int().positive()
});
var legacyDraftSchema = z.object({
  markdown: z.string(),
  sourcePath: z.string().optional(),
  themeId: z.string(),
  themeParams: themeParamsSchema,
  linkToFootnote: z.boolean(),
  revision: z.number(),
  updatedAt: z.string()
});
var globalV2Schema = z.object({
  schemaVersion: z.literal(2),
  activeDraftId: z.string().nullable(),
  ui: z.object({ previewDeviceId: z.string() }),
  lastStyle: z.object({ themeId: z.string(), themeParams: themeParamsSchema, linkToFootnote: z.boolean() }).optional(),
  updatedAt: z.string()
});
var globalSchema = z.union([globalV2Schema, legacyDraftSchema]);
function emptyGlobal() {
  return { schemaVersion: 2, activeDraftId: null, ui: { previewDeviceId: "auto" }, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
}
function domainSpec(initial) {
  return defineDomain({
    name: STORAGE_DOMAIN_NAME,
    version: STORAGE_SCHEMA_VERSION,
    // v1 文件被后端接受后由 DraftStore.open 在内存里迁移并写成 v2 戳。
    compatibleVersions: [1],
    tables: { drafts: domainTable(draftSchema) },
    global: { schema: globalSchema, initial }
  });
}
function clone(value) {
  return structuredClone(value);
}
function storageError(cause, prefix) {
  return new WxError("STORAGE_UNAVAILABLE", `${prefix}：${cause instanceof Error ? cause.message : String(cause)}`);
}
var DraftStore = class {
  domain = null;
  opening = null;
  global;
  drafts = /* @__PURE__ */ new Map();
  closed = false;
  seq = 0;
  facility;
  spec;
  defaultTheme;
  defaultLinkToFootnote;
  maxSourceBytes;
  constructor(options) {
    this.facility = options.facility;
    this.defaultTheme = options.defaultTheme;
    this.defaultLinkToFootnote = options.linkToFootnote;
    this.maxSourceBytes = options.maxSourceBytes;
    this.global = emptyGlobal();
    this.spec = domainSpec(this.global);
  }
  /** 打开一次并复用；失败后下一次调用会重试。 */
  open() {
    if (this.closed) return Promise.reject(new WxError("STORAGE_UNAVAILABLE", "Storage domain is closed"));
    this.opening ??= this.facility.open(this.spec).then(
      async (domain) => {
        try {
          await this.load(domain);
        } catch (cause) {
          await domain.close().catch(() => {
          });
          throw cause instanceof WxError ? cause : storageError(cause, "无法打开本地存储");
        }
      }
    ).catch((cause) => {
      this.opening = null;
      throw cause instanceof WxError ? cause : storageError(cause, "无法打开本地存储");
    });
    return this.opening;
  }
  async load(domain) {
    const raw = domain.global.get();
    const table = domain.table("drafts");
    const drafts = /* @__PURE__ */ new Map();
    for (const [key, value] of table.entries()) {
      drafts.set(key, clone(value));
    }
    let global;
    const v2 = globalV2Schema.safeParse(raw);
    if (v2.success) {
      global = v2.data;
    } else {
      const legacy = legacyDraftSchema.safeParse(raw);
      if (!legacy.success) {
        throw new WxError("STORAGE_UNAVAILABLE", "草稿存储格式无法识别，已保留原数据");
      }
      const draft = migrateLegacyDraft(legacy.data);
      await table.put(draft.id, draft);
      global = { schemaVersion: 2, activeDraftId: draft.id, ui: { previewDeviceId: "auto" }, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      await domain.global.set(global);
      drafts.set(draft.id, draft);
    }
    if (global.activeDraftId !== null && !drafts.has(global.activeDraftId)) {
      const recent = mostRecent(drafts);
      global = { ...global, activeDraftId: recent?.id ?? null, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      await domain.global.set(global);
    }
    this.drafts = drafts;
    this.global = global;
    this.domain = domain;
  }
  requireDomain() {
    if (this.closed || !this.domain) throw new WxError("STORAGE_UNAVAILABLE", "Storage domain is closed");
    return this.domain;
  }
  summaries() {
    return [...this.drafts.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).map((d) => ({
      id: d.id,
      title: d.title,
      titleMode: d.titleMode,
      ...d.sourcePath ? { sourcePath: d.sourcePath } : {},
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      revision: d.revision
    }));
  }
  async getLibraryState() {
    await this.open();
    return clone({ drafts: this.summaries(), activeDraftId: this.global.activeDraftId, ui: this.global.ui });
  }
  async listDrafts() {
    await this.open();
    return clone(this.summaries());
  }
  async getDraft(id) {
    await this.open();
    const target = id ?? this.global.activeDraftId;
    if (!target) return null;
    const draft = this.drafts.get(target);
    return draft ? clone(draft) : null;
  }
  async findDraftBySourcePath(sourcePath) {
    await this.open();
    const matches = [...this.drafts.values()].filter((d) => d.sourcePath === sourcePath).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return matches[0] ? clone(matches[0]) : void 0;
  }
  async createDraft(input = {}) {
    await this.open();
    const domain = this.requireDomain();
    const active = this.global.activeDraftId ? this.drafts.get(this.global.activeDraftId) : void 0;
    const source = input.style ?? active ?? this.global.lastStyle;
    const style = source ? { themeId: source.themeId, themeParams: clone(source.themeParams), linkToFootnote: source.linkToFootnote } : { themeId: this.defaultTheme, themeParams: {}, linkToFootnote: this.defaultLinkToFootnote };
    const markdown = input.markdown ?? "";
    if (Buffer.byteLength(markdown, "utf8") > this.maxSourceBytes) {
      throw new WxError("SOURCE_TOO_LARGE", `Markdown source exceeds maxSourceBytes (${this.maxSourceBytes} bytes)`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let id = "";
    do {
      id = `draft-${Date.now().toString(36)}-${(++this.seq).toString(36)}`;
    } while (this.drafts.has(id));
    const title = input.title?.trim() || deriveDraftTitle(markdown);
    const draft = {
      id,
      title,
      titleMode: "auto",
      markdown,
      ...input.sourcePath ? { sourcePath: input.sourcePath } : {},
      ...input.sourcePath && input.sourceVersion ? { sourceVersion: input.sourceVersion } : {},
      ...style,
      createdAt: now,
      updatedAt: now,
      revision: 1
    };
    const previousGlobal = this.global;
    this.drafts.set(id, draft);
    this.global = { ...this.global, activeDraftId: id, updatedAt: now };
    try {
      await domain.table("drafts").put(id, draft);
      await domain.global.set(this.global);
    } catch (cause) {
      if (this.drafts.get(id) === draft) this.drafts.delete(id);
      this.global = previousGlobal;
      await domain.table("drafts").delete(id).catch(() => {
      });
      throw storageError(cause, "创建草稿失败");
    }
    return clone(draft);
  }
  async saveDraft(idInput, expectedRevision, patch) {
    await this.open();
    const domain = this.requireDomain();
    const id = idInput ?? this.global.activeDraftId;
    if (!id) throw new WxError("NOT_FOUND", "当前没有活动草稿");
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError("NOT_FOUND", "草稿不存在");
    if (expectedRevision !== previous.revision) {
      throw new WxError("DRAFT_CONFLICT", "草稿已被其他窗口更新", {
        expectedRevision,
        currentRevision: previous.revision,
        currentDraft: clone(previous)
      });
    }
    if (patch.markdown !== void 0 && Buffer.byteLength(patch.markdown, "utf8") > this.maxSourceBytes) {
      throw new WxError("SOURCE_TOO_LARGE", `Markdown source exceeds maxSourceBytes (${this.maxSourceBytes} bytes)`);
    }
    const next = applyPatch(previous, patch);
    if (next.titleMode === "manual" && !next.title.trim()) {
      throw new WxError("INVALID_INPUT", "手动标题不能为空");
    }
    next.revision = previous.revision + 1;
    next.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.drafts.set(id, next);
    try {
      await domain.table("drafts").put(id, next);
    } catch (cause) {
      if (this.drafts.get(id) === next) this.drafts.set(id, previous);
      throw storageError(cause, "写入本地存储失败");
    }
    if (patch.themeId !== void 0 || patch.themeParams !== void 0 || patch.linkToFootnote !== void 0) {
      await this.rememberStyle(next);
    }
    return clone(next);
  }
  /** 记住最近保存的样式；写入失败只记日志，不影响已经成功的草稿保存。 */
  async rememberStyle(style) {
    const domain = this.requireDomain();
    const previous = this.global;
    const next = {
      ...previous,
      lastStyle: { themeId: style.themeId, themeParams: clone(style.themeParams), linkToFootnote: style.linkToFootnote },
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.global = next;
    try {
      await domain.global.set(next);
    } catch (cause) {
      if (this.global === next) this.global = previous;
      console.warn(`[wechat-article] 记录最近样式失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  /** 记录草稿绑定的源文件与版本。属于元数据，不递增 revision，避免其他窗口的正文保存被误判冲突。 */
  async bindFile(id, sourcePath, sourceVersion) {
    await this.open();
    const domain = this.requireDomain();
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError("NOT_FOUND", "草稿不存在");
    const next = { ...previous, sourcePath, sourceVersion };
    this.drafts.set(id, next);
    try {
      await domain.table("drafts").put(id, next);
    } catch (cause) {
      if (this.drafts.get(id) === next) this.drafts.set(id, previous);
      throw storageError(cause, "写入本地存储失败");
    }
    return clone(next);
  }
  async renameDraft(id, expectedRevision, title) {
    const trimmed = title.trim();
    if (!trimmed) throw new WxError("INVALID_INPUT", "草稿标题不能为空");
    return this.saveDraft(id, expectedRevision, { title: trimmed, titleMode: "manual" });
  }
  async deleteDraft(id, expectedRevision) {
    await this.open();
    const domain = this.requireDomain();
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError("NOT_FOUND", "草稿不存在");
    if (expectedRevision !== previous.revision) {
      throw new WxError("DRAFT_CONFLICT", "草稿已被其他窗口更新", {
        expectedRevision,
        currentRevision: previous.revision,
        currentDraft: clone(previous)
      });
    }
    const previousGlobal = this.global;
    this.drafts.delete(id);
    const remaining = mostRecent(this.drafts);
    const nextActive = previousGlobal.activeDraftId === id ? remaining?.id ?? null : previousGlobal.activeDraftId;
    const nextGlobal = nextActive !== previousGlobal.activeDraftId ? { ...previousGlobal, activeDraftId: nextActive, updatedAt: (/* @__PURE__ */ new Date()).toISOString() } : null;
    if (nextGlobal) this.global = nextGlobal;
    try {
      await domain.table("drafts").delete(id);
      if (nextGlobal) await domain.global.set(nextGlobal);
    } catch (cause) {
      this.drafts.set(id, previous);
      this.global = previousGlobal;
      await domain.table("drafts").put(id, previous).catch(() => {
      });
      throw storageError(cause, "删除草稿失败");
    }
    return clone({ drafts: this.summaries(), activeDraftId: this.global.activeDraftId });
  }
  async setActive(id) {
    await this.open();
    const domain = this.requireDomain();
    if (!this.drafts.has(id)) throw new WxError("NOT_FOUND", "草稿不存在");
    if (this.global.activeDraftId === id) return id;
    const previousGlobal = this.global;
    const nextGlobal = { ...previousGlobal, activeDraftId: id, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    this.global = nextGlobal;
    try {
      await domain.global.set(nextGlobal);
    } catch (cause) {
      this.global = previousGlobal;
      throw storageError(cause, "切换活动草稿失败");
    }
    return id;
  }
  async getUi() {
    await this.open();
    return clone(this.global.ui);
  }
  async saveUi(patch) {
    await this.open();
    const domain = this.requireDomain();
    const nextUi = { ...this.global.ui };
    if (patch.previewDeviceId !== void 0) {
      const value = typeof patch.previewDeviceId === "string" ? patch.previewDeviceId.trim() : "";
      if (!value || value.length > MAX_PREVIEW_DEVICE_ID_LENGTH) {
        throw new WxError("INVALID_INPUT", "previewDeviceId must be a non-empty short string");
      }
      nextUi.previewDeviceId = value;
    }
    if (nextUi.previewDeviceId === this.global.ui.previewDeviceId) return clone(nextUi);
    const previousGlobal = this.global;
    const nextGlobal = { ...previousGlobal, ui: nextUi, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    this.global = nextGlobal;
    try {
      await domain.global.set(nextGlobal);
    } catch (cause) {
      this.global = previousGlobal;
      throw storageError(cause, "保存预览偏好失败");
    }
    return clone(nextUi);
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
function migrateLegacyDraft(legacy) {
  const themeParams = { ...legacy.themeParams };
  return {
    id: LEGACY_DRAFT_ID,
    title: deriveDraftTitle(legacy.markdown),
    titleMode: "auto",
    markdown: legacy.markdown,
    ...legacy.sourcePath ? { sourcePath: legacy.sourcePath } : {},
    themeId: legacy.themeId,
    themeParams,
    linkToFootnote: legacy.linkToFootnote,
    createdAt: legacy.updatedAt,
    updatedAt: legacy.updatedAt,
    revision: Math.max(1, Math.trunc(legacy.revision))
  };
}
function applyPatch(previous, patch) {
  const next = { ...previous, themeParams: { ...previous.themeParams } };
  if (patch.markdown !== void 0) next.markdown = patch.markdown;
  if (patch.themeId !== void 0) next.themeId = patch.themeId;
  if (patch.themeParams !== void 0) next.themeParams = { ...patch.themeParams };
  if (patch.linkToFootnote !== void 0) next.linkToFootnote = patch.linkToFootnote;
  if (patch.sourcePath === null) delete next.sourcePath;
  else if (patch.sourcePath !== void 0) next.sourcePath = patch.sourcePath;
  if (next.sourcePath !== previous.sourcePath) delete next.sourceVersion;
  if (patch.titleMode !== void 0) next.titleMode = patch.titleMode;
  if (patch.title !== void 0) {
    next.title = patch.title.trim() || deriveDraftTitle(next.markdown);
  } else if (next.titleMode === "auto" && patch.markdown !== void 0) {
    next.title = deriveDraftTitle(next.markdown);
  }
  return next;
}
function mostRecent(drafts) {
  return [...drafts.values()].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)
  )[0];
}

// src/host/tools.ts
import path5 from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
var WRITE_TOOL_NAME = "wechat_article_convert";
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
function sanitizeOutputFilename(raw) {
  const base = path5.basename(raw).replace(/[^a-zA-Z0-9._\u4e00-\u9fff-]/g, "-");
  if (!base || base === "." || base === "..") return `wechat-article-${Date.now()}.html`;
  return base.toLowerCase().endsWith(".html") ? base : `${base}.html`;
}
function registerWechatTools(ctx, config) {
  const disposers = [];
  const register = (tool) => {
    const toolsSvc = ctx.tools;
    if (!toolsSvc || typeof toolsSvc.register !== "function") return;
    disposers.push(toolsSvc.register(tool));
  };
  const disposeGate = ctx.on("tools/pre-execute", async (exec, next) => {
    if (exec.name !== WRITE_TOOL_NAME) {
      return next();
    }
    const outputFile = typeof exec.args?.outputFileName === "string" ? exec.args.outputFileName : "(auto-named .html)";
    return {
      kind: "ask",
      reason: `Article tool "wechat_article_convert" will write a new HTML file ("${outputFile}"). Existing files are never overwritten.`,
      displayReason: {
        en: `Allow wechat_article_convert to write new HTML output file "${outputFile}"?`,
        "zh-CN": `是否允许 wechat_article_convert 生成新的公众号 HTML 文件「${outputFile}」？（不会覆盖已有文件）`
      }
    };
  });
  disposers.push(disposeGate);
  const getLocalWorkdir = (exec) => {
    if (exec.host !== void 0 && exec.host !== null) {
      throw new WxError("HOST_UNSUPPORTED", "Remote execution host cannot map local article paths");
    }
    if (typeof exec.workingDirectory === "string" && exec.workingDirectory.trim()) {
      return path5.resolve(exec.workingDirectory.trim());
    }
    return process.cwd();
  };
  const resolveInputMarkdown = async (args, exec) => {
    const hasMarkdown = typeof args.markdown === "string" && args.markdown.length > 0;
    const hasSourcePath = typeof args.sourcePath === "string" && args.sourcePath.trim().length > 0;
    if (hasMarkdown === hasSourcePath) {
      throw new WxError("INVALID_INPUT", 'Provide exactly one of "markdown" or "sourcePath"');
    }
    if (hasMarkdown) {
      return { markdown: String(args.markdown) };
    }
    const workdir = getLocalWorkdir(exec);
    const allowedInputs = [workdir, ...config.inputDirs].filter((d) => Boolean(d));
    const rawPath = String(args.sourcePath).trim();
    const resolved = path5.isAbsolute(rawPath) ? rawPath : path5.resolve(workdir, rawPath);
    const contained = await isInsideAnyRoot(resolved, allowedInputs);
    if (!contained) {
      throw new WxError("PATH_OUTSIDE_SCOPE", "sourcePath must be inside session workingDirectory or configured inputDirs");
    }
    const file = await readMarkdownFile(contained, config.maxSourceBytes);
    return {
      markdown: file.content,
      sourcePath: file.realPath,
      imageBaseDir: path5.dirname(file.realPath)
    };
  };
  register(defineTool({
    name: "wechat_article_themes",
    description: "List available audited WeChat Official Account themes and supported theme parameters.",
    parameters: {},
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: () => presentCallView("查看文章排版主题"),
    presentResult: (_args, result) => presentResultView("查看文章排版主题", result),
    execute: async () => {
      return toJsonResult({
        ok: true,
        defaultTheme: config.defaultTheme,
        themes: EXPOSED_THEMES
      });
    }
  }));
  register(defineTool({
    name: "wechat_article_check",
    description: "Parse and run compatibility diagnostics on a Markdown article for WeChat Official Account without writing any files.",
    parameters: {
      markdown: { type: "string", description: "Inline Markdown content (mutually exclusive with sourcePath)" },
      sourcePath: { type: "string", description: "Path to local Markdown file inside workingDirectory or inputDirs" },
      themeId: { type: "string", description: "Theme ID: default | orangeheart | lapis" },
      primaryColor: { type: "string", description: "Optional 6-digit hex primary color override (e.g. #4870ac)" },
      fontSize: { type: "number", description: "Optional font size in px (13-20)" },
      linkToFootnote: { type: "boolean", description: "Convert external links to footnotes (default true)" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`文章排版检查${args?.sourcePath ? ` · ${String(args.sourcePath)}` : ""}`),
    presentResult: (_args, result) => presentResultView("文章排版检查", result),
    execute: async (args, exec) => {
      const input = await resolveInputMarkdown(args, exec);
      const themeId = validateThemeId(typeof args.themeId === "string" ? args.themeId : config.defaultTheme);
      const themeParams = validateThemeParams({
        primaryColor: typeof args.primaryColor === "string" ? args.primaryColor : void 0,
        fontSize: typeof args.fontSize === "number" ? args.fontSize : void 0
      });
      const rendered = await renderArticleOnHost(
        {
          markdown: input.markdown,
          sourcePath: input.sourcePath,
          themeId,
          themeParams,
          linkToFootnote: typeof args.linkToFootnote === "boolean" ? args.linkToFootnote : config.linkToFootnote
        },
        config,
        { signal: exec.signal, authorizedImageBaseDir: input.imageBaseDir }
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
        compatProfileVersion: rendered.compatProfileVersion
      });
    }
  }));
  register(defineTool({
    name: WRITE_TOOL_NAME,
    description: "Convert Markdown into a WeChat-compatible HTML file (always writes a new file, never overwrites existing files, requires per-call user approval). Note: Mermaid diagrams require Client panel rendering and are returned as requires_client_render.",
    parameters: {
      markdown: { type: "string", description: "Inline Markdown content (mutually exclusive with sourcePath)" },
      sourcePath: { type: "string", description: "Path to local Markdown file inside workingDirectory or inputDirs" },
      themeId: { type: "string", description: "Theme ID: default | orangeheart | lapis" },
      primaryColor: { type: "string", description: "Optional 6-digit hex primary color override" },
      fontSize: { type: "number", description: "Optional font size in px (13-20)" },
      linkToFootnote: { type: "boolean", description: "Convert external links to footnotes (default true)" },
      outputFileName: { type: "string", description: "Optional output .html filename inside authorized output directory" }
    },
    output: { schema: genericOutputSchema, render: renderJson },
    presentCall: (args) => presentCallView(`转换为公众号 HTML${args?.outputFileName ? ` · ${String(args.outputFileName)}` : ""}`),
    presentResult: (_args, result) => presentResultView("转换为公众号 HTML", result),
    execute: async (args, exec) => {
      if (exec.signal.aborted) throw new WxError("CANCELLED", "Cancelled");
      const workdir = getLocalWorkdir(exec);
      const input = await resolveInputMarkdown(args, exec);
      const themeId = validateThemeId(typeof args.themeId === "string" ? args.themeId : config.defaultTheme);
      const themeParams = validateThemeParams({
        primaryColor: typeof args.primaryColor === "string" ? args.primaryColor : void 0,
        fontSize: typeof args.fontSize === "number" ? args.fontSize : void 0
      });
      const rendered = await renderArticleOnHost(
        {
          markdown: input.markdown,
          sourcePath: input.sourcePath,
          themeId,
          themeParams,
          linkToFootnote: typeof args.linkToFootnote === "boolean" ? args.linkToFootnote : config.linkToFootnote
        },
        config,
        { signal: exec.signal, authorizedImageBaseDir: input.imageBaseDir }
      );
      if (exec.signal.aborted) throw new WxError("CANCELLED", "Cancelled before writing output");
      const outRoot = config.outputDir ? path5.resolve(config.outputDir) : path5.join(workdir, "wechat-articles");
      const defaultName = input.sourcePath ? `${path5.basename(input.sourcePath, path5.extname(input.sourcePath))}-${Date.now()}.html` : `wechat-article-${Date.now()}.html`;
      const fileName = typeof args.outputFileName === "string" && args.outputFileName.trim() ? sanitizeOutputFilename(args.outputFileName.trim()) : defaultName;
      const fsMod = await import("node:fs/promises");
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
        renderer: "host",
        diagramStatus: rendered.diagramStatus,
        selfContained: rendered.selfContained,
        diagnostics: rendered.diagnostics,
        assets: rendered.assets,
        compatProfileVersion: rendered.compatProfileVersion,
        truncated: false
      });
    }
  }));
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
var name = "wechat-article";
var inject = ["tools", "storageDomain"];
function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const draftStore = new DraftStore({
    facility: ctx.storageDomain,
    defaultTheme: config.defaultTheme,
    linkToFootnote: config.linkToFootnote,
    maxSourceBytes: config.maxSourceBytes
  });
  const panelAuthorizedDirs = /* @__PURE__ */ new Set();
  void draftStore.open().catch(() => {
  });
  const routes = registerWechatRoutes(ctx, {
    config,
    draftStore,
    panelAuthorizedDirs,
    // directoryPicker 是可选能力：使用时读取，不声明为启动依赖。
    getDirectoryPicker: () => ctx.get?.("directoryPicker")
  });
  const disposeTools = registerWechatTools(ctx, config);
  ctx.effect(() => async () => {
    disposeTools();
    panelAuthorizedDirs.clear();
    await routes.dispose();
    await draftStore.close();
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
