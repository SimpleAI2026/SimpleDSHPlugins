// Generated from src/client/index.tsx. Do not edit; run npm run build.
window.__ModuleLoader__.load({ id: "dsh-knowledge-notes-plugin", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  PANEL_KEY: () => PANEL_KEY,
  PANEL_LABEL: () => PANEL_LABEL,
  apply: () => apply,
  default: () => index_default,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);
var import_react2 = require("react");

// src/client/KnowledgeWorkbench.tsx
var import_react = require("react");

// src/shared/contracts.ts
var API_PATH = "/api/knowledge-notes";
var CONTRACT_VERSION = 1;

// src/client/api.ts
var KbClientError = class extends Error {
  code;
  details;
  constructor(env) {
    super(env.message);
    this.name = "KbClientError";
    this.code = env.code;
    this.details = env.details;
  }
};
async function callKb(action, payload = {}, options = {}) {
  const response = await fetch(API_PATH, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      contractVersion: CONTRACT_VERSION,
      action,
      vaultId: options.vaultId,
      payload
    }),
    signal: options.signal
  });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new KbClientError({ code: "INTERNAL_ERROR", message: `Host returned HTTP ${response.status}` });
  }
  if (!response.ok || !body.ok) {
    throw new KbClientError(body.error ?? { code: "INTERNAL_ERROR", message: `HTTP ${response.status}` });
  }
  return { result: body.result, revision: body.revision, vaultId: body.vaultId };
}

// src/client/markdown-preview.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function renderInline(line, lineNum, links, onOpenLink) {
  const nodes = [];
  const tokenRe = /(`[^`]+`)|(\[\[[^\]]+\]\])|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let m;
  let keyIdx = 0;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > lastIndex) {
      nodes.push(line.slice(lastIndex, m.index));
    }
    if (m[1]) {
      nodes.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { className: "kb-inline-code", children: m[1].slice(1, -1) }, keyIdx++));
    } else if (m[2]) {
      const raw = m[2];
      const matched = links.find((l) => l.kind === "wikilink" && l.raw === raw && l.line === lineNum) ?? links.find((l) => l.kind === "wikilink" && l.raw === raw);
      const inner = raw.slice(2, -2);
      const [targetPart, alias] = inner.split("|");
      const label = alias?.trim() || targetPart?.trim() || raw;
      const isBroken = matched ? matched.broken : false;
      const isAmbiguous = Boolean(matched?.ambiguousCandidates && matched.ambiguousCandidates.length > 1);
      nodes.push(
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "button",
          {
            type: "button",
            className: `kb-wikilink ${isBroken ? "is-broken" : ""} ${isAmbiguous ? "is-ambiguous" : ""}`,
            title: isAmbiguous ? "存在多个同名笔记，点击选择" : isBroken ? "目标笔记不存在，点击新建" : matched?.resolvedPath ?? label,
            onClick: () => {
              if (matched) {
                onOpenLink(matched);
              } else {
                onOpenLink({
                  raw,
                  kind: "wikilink",
                  target: (targetPart ?? "").split("#")[0].trim(),
                  heading: (targetPart ?? "").split("#")[1]?.trim(),
                  alias: alias?.trim(),
                  line: lineNum,
                  broken: true
                });
              }
            },
            children: label
          },
          keyIdx++
        )
      );
    } else if (m[3]) {
      const label = m[4];
      const href = m[5];
      if (/^(?:https?:|mailto:)/i.test(href)) {
        nodes.push(
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href, target: "_blank", rel: "noopener noreferrer", className: "kb-ext-link", children: label }, keyIdx++)
        );
      } else if (href.toLowerCase().endsWith(".md") || href.includes(".md#")) {
        const matched = links.find((l) => l.kind === "markdown" && l.target === href.split("#")[0]);
        nodes.push(
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: `kb-wikilink ${matched?.broken ? "is-broken" : ""}`,
              onClick: () => matched && onOpenLink(matched),
              children: label
            },
            keyIdx++
          )
        );
      } else {
        nodes.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "kb-safe-text", children: label }, keyIdx++));
      }
    } else if (m[6]) {
      nodes.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: m[6].slice(2, -2) }, keyIdx++));
    }
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}
function MarkdownPreview({ content, links, onOpenLink }) {
  const lines = content.split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      const fence = trimmed.slice(0, 3);
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { className: "kb-code-block", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: codeLines.join("\n") }) }, `code-${i}`)
      );
      continue;
    }
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = `h${level}`;
      blocks.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tag, { className: "kb-heading", children: renderInline(headingMatch[2], i + 1, links, onOpenLink) }, `h-${i}`));
      i += 1;
      continue;
    }
    if (trimmed.startsWith("> ")) {
      blocks.push(
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("blockquote", { className: "kb-blockquote", children: renderInline(trimmed.slice(2), i + 1, links, onOpenLink) }, `bq-${i}`)
      );
      i += 1;
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*[-*+]\s+/, "");
        items.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: renderInline(text, i + 1, links, onOpenLink) }, `li-${i}`));
        i += 1;
      }
      blocks.push(/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "kb-list", children: items }, `ul-${i}`));
      continue;
    }
    if (trimmed === "") {
      i += 1;
      continue;
    }
    blocks.push(
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "kb-paragraph", children: renderInline(line, i + 1, links, onOpenLink) }, `p-${i}`)
    );
    i += 1;
  }
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "kb-preview-content", children: blocks });
}

// src/client/KnowledgeWorkbench.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function KnowledgeWorkbench({ onReturnToChat }) {
  const [vaults, setVaults] = (0, import_react.useState)([]);
  const [activeVaultId, setActiveVaultId] = (0, import_react.useState)(null);
  const [tree, setTree] = (0, import_react.useState)([]);
  const [sidebarTab, setSidebarTab] = (0, import_react.useState)("files");
  const [currentNote, setCurrentNote] = (0, import_react.useState)(null);
  const [draftContent, setDraftContent] = (0, import_react.useState)("");
  const [saveStatus, setSaveStatus] = (0, import_react.useState)("saved");
  const [conflictDisk, setConflictDisk] = (0, import_react.useState)(null);
  const [backlinks, setBacklinks] = (0, import_react.useState)([]);
  const [overview, setOverview] = (0, import_react.useState)(null);
  const [trashItems, setTrashItems] = (0, import_react.useState)([]);
  const [searchQuery, setSearchQuery] = (0, import_react.useState)("");
  const [searchTag, setSearchTag] = (0, import_react.useState)("");
  const [searchHits, setSearchHits] = (0, import_react.useState)([]);
  const [previewMode, setPreviewMode] = (0, import_react.useState)("split");
  const [errorMsg, setErrorMsg] = (0, import_react.useState)(null);
  const [addVaultInput, setAddVaultInput] = (0, import_react.useState)("");
  const [showAddVault, setShowAddVault] = (0, import_react.useState)(false);
  const [quickOpenVisible, setQuickOpenVisible] = (0, import_react.useState)(false);
  const [quickOpenQuery, setQuickOpenQuery] = (0, import_react.useState)("");
  const [quickOpenHits, setQuickOpenHits] = (0, import_react.useState)([]);
  const [ambiguousChoice, setAmbiguousChoice] = (0, import_react.useState)(null);
  const revisionRef = (0, import_react.useRef)(0);
  const saveTimerRef = (0, import_react.useRef)(null);
  const savingRef = (0, import_react.useRef)(false);
  const pendingDirtyRef = (0, import_react.useRef)(false);
  const latestNoteRef = (0, import_react.useRef)(null);
  const latestDraftRef = (0, import_react.useRef)("");
  latestNoteRef.current = currentNote;
  latestDraftRef.current = draftContent;
  const loadVaults = (0, import_react.useCallback)(async () => {
    try {
      const { result } = await callKb("vault.list");
      setVaults(result.vaults);
      setPreviewMode(result.preferences.previewMode);
      const nextId = result.preferences.activeVaultId ?? result.vaults[0]?.id ?? null;
      setActiveVaultId(nextId);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);
  const loadVaultData = (0, import_react.useCallback)(async (vid) => {
    try {
      const [treeRes, ovRes, trashRes] = await Promise.all([
        callKb("tree.list", {}, { vaultId: vid }),
        callKb("overview.get", {}, { vaultId: vid }),
        callKb("trash.list", {}, { vaultId: vid })
      ]);
      if ((treeRes.revision ?? 0) >= revisionRef.current) {
        revisionRef.current = treeRes.revision ?? revisionRef.current;
        setTree(treeRes.result.tree);
        setOverview(ovRes.result);
        setTrashItems(trashRes.result);
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);
  (0, import_react.useEffect)(() => {
    void loadVaults();
  }, [loadVaults]);
  (0, import_react.useEffect)(() => {
    if (activeVaultId) {
      revisionRef.current = 0;
      void loadVaultData(activeVaultId);
    } else {
      setTree([]);
      setOverview(null);
      setCurrentNote(null);
    }
  }, [activeVaultId, loadVaultData]);
  (0, import_react.useEffect)(() => {
    if (!activeVaultId) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      void loadVaultData(activeVaultId);
    }, 1500);
    const onFocus = () => void loadVaultData(activeVaultId);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [activeVaultId, loadVaultData]);
  (0, import_react.useEffect)(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickOpenVisible((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const performSave = (0, import_react.useCallback)(async (forceVersion) => {
    const note = latestNoteRef.current;
    if (!note || !activeVaultId) return;
    if (savingRef.current) {
      pendingDirtyRef.current = true;
      return;
    }
    savingRef.current = true;
    setSaveStatus("saving");
    try {
      const { result, revision } = await callKb(
        "note.save",
        {
          path: note.path,
          content: latestDraftRef.current,
          expectedVersion: forceVersion ?? note.version
        },
        { vaultId: activeVaultId }
      );
      if (revision) revisionRef.current = Math.max(revisionRef.current, revision);
      setCurrentNote((prev) => prev && prev.path === note.path ? { ...prev, content: latestDraftRef.current, version: result.version } : prev);
      setConflictDisk(null);
      setSaveStatus("saved");
      void loadVaultData(activeVaultId);
    } catch (err) {
      if (err instanceof KbClientError && err.code === "STALE_VERSION") {
        const currentVersion = typeof err.details?.currentVersion === "string" ? err.details.currentVersion : "";
        const diskContent = typeof err.details?.diskContent === "string" ? err.details.diskContent : "";
        setConflictDisk({ version: currentVersion, content: diskContent });
        setSaveStatus("conflict");
      } else {
        setSaveStatus("error");
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      savingRef.current = false;
      if (pendingDirtyRef.current) {
        pendingDirtyRef.current = false;
        void performSave();
      }
    }
  }, [activeVaultId, loadVaultData]);
  const flushIfDirty = (0, import_react.useCallback)(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (saveStatus === "dirty") {
      await performSave();
    }
  }, [performSave, saveStatus]);
  const openNote = (0, import_react.useCallback)(async (relPath) => {
    if (!activeVaultId) return;
    await flushIfDirty();
    try {
      const [noteRes, blRes] = await Promise.all([
        callKb("note.read", { path: relPath }, { vaultId: activeVaultId }),
        callKb("note.backlinks", { path: relPath }, { vaultId: activeVaultId })
      ]);
      setCurrentNote(noteRes.result);
      setDraftContent(noteRes.result.content);
      setBacklinks(blRes.result);
      setConflictDisk(null);
      setSaveStatus("saved");
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [activeVaultId, flushIfDirty]);
  const handleDraftChange = (next) => {
    setDraftContent(next);
    setSaveStatus("dirty");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void performSave();
    }, 800);
  };
  const handleAddVault = async () => {
    if (!addVaultInput.trim()) return;
    try {
      const { result } = await callKb("vault.add", { rootPath: addVaultInput.trim() });
      setAddVaultInput("");
      setShowAddVault(false);
      await loadVaults();
      setActiveVaultId(result.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };
  const handlePickDirectory = async () => {
    try {
      const { result } = await callKb("directory.pick");
      if (result.supported && result.path) {
        setAddVaultInput(result.path);
      } else {
        setShowAddVault(true);
      }
    } catch {
      setShowAddVault(true);
    }
  };
  const handleCreateNote = async () => {
    if (!activeVaultId) return;
    const raw = window.prompt("输入新笔记相对路径（例如 notes/hello.md）");
    if (!raw?.trim()) return;
    try {
      const { result } = await callKb("note.create", { path: raw.trim(), content: `# ${raw.trim().replace(/\.md$/i, "").split("/").pop()}

` }, { vaultId: activeVaultId });
      await loadVaultData(activeVaultId);
      await openNote(result.path);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };
  const handleRenameNote = async () => {
    if (!activeVaultId || !currentNote) return;
    const nextPath = window.prompt("输入新的笔记相对路径", currentNote.path);
    if (!nextPath?.trim() || nextPath.trim() === currentNote.path) return;
    try {
      const { result } = await callKb(
        "note.rename",
        { oldPath: currentNote.path, newPath: nextPath.trim(), updateLinks: true },
        { vaultId: activeVaultId }
      );
      await loadVaultData(activeVaultId);
      await openNote(result.newPath);
      if (result.pendingFiles.length > 0) {
        setErrorMsg(`重命名已完成，但有 ${result.pendingFiles.length} 个文件的链接更新待处理`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };
  const handleDeleteNote = async () => {
    if (!activeVaultId || !currentNote) return;
    if (!window.confirm(`确定将「${currentNote.path}」移入回收站（.foam/trash/）吗？`)) return;
    try {
      await callKb("note.delete", { path: currentNote.path }, { vaultId: activeVaultId });
      setCurrentNote(null);
      setDraftContent("");
      await loadVaultData(activeVaultId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };
  const handleOpenLink = async (link) => {
    if (!activeVaultId) return;
    if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) {
      setAmbiguousChoice({ target: link.target, candidates: link.ambiguousCandidates });
      return;
    }
    if (link.resolvedPath) {
      await openNote(link.resolvedPath);
      return;
    }
    if (window.confirm(`笔记「${link.target}」尚不存在，是否新建？`)) {
      const newPath = link.target.endsWith(".md") ? link.target : `${link.target}.md`;
      try {
        const { result } = await callKb("note.create", { path: newPath, content: `# ${link.target}

` }, { vaultId: activeVaultId });
        await loadVaultData(activeVaultId);
        await openNote(result.path);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    }
  };
  const runSearch = (0, import_react.useCallback)(async (q, tag) => {
    if (!activeVaultId) return;
    try {
      const { result } = await callKb(
        "note.search",
        { query: q, tags: tag ? [tag] : void 0, limit: 30 },
        { vaultId: activeVaultId }
      );
      setSearchHits(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [activeVaultId]);
  (0, import_react.useEffect)(() => {
    if (sidebarTab === "search" && activeVaultId) {
      void runSearch(searchQuery, searchTag);
    }
  }, [sidebarTab, searchQuery, searchTag, activeVaultId, runSearch]);
  (0, import_react.useEffect)(() => {
    if (!quickOpenVisible || !activeVaultId) return;
    void callKb("note.quickOpen", { query: quickOpenQuery, limit: 20 }, { vaultId: activeVaultId }).then((res) => setQuickOpenHits(res.result)).catch(() => {
    });
  }, [quickOpenVisible, quickOpenQuery, activeVaultId]);
  const renderTree = (nodes, depth = 0) => nodes.map((node) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { paddingLeft: depth * 12 }, children: node.kind === "folder" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-tree-folder", children: [
      "📁 ",
      node.name
    ] }),
    node.children && renderTree(node.children, depth + 1)
  ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "button",
    {
      type: "button",
      className: `kb-tree-item ${currentNote?.path === node.path ? "active" : ""} ${node.kind === "abnormal" ? "abnormal" : ""}`,
      title: node.reason ?? node.path,
      disabled: node.kind === "abnormal",
      onClick: () => void openNote(node.path),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: node.kind === "abnormal" ? "⚠️" : "📄" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-tree-name", children: node.name })
      ]
    }
  ) }, node.path));
  const activeVault = vaults.find((v) => v.id === activeVaultId) ?? null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { className: "kb-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-header-left", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: "kb-title", children: "知识库笔记" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "select",
          {
            className: "kb-select",
            "aria-label": "选择知识库",
            value: activeVaultId ?? "",
            onChange: (e) => {
              const id = e.target.value;
              setActiveVaultId(id);
              void callKb("vault.select", {}, { vaultId: id });
            },
            children: [
              vaults.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: "未添加知识库" }),
              vaults.map((v) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("option", { value: v.id, children: [
                v.name,
                " ",
                v.available ? "" : "(不可用)"
              ] }, v.id))
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => {
          setShowAddVault((s) => !s);
          void handlePickDirectory();
        }, children: "+ 添加知识库" }),
        activeVault && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn primary", onClick: () => void handleCreateNote(), children: "+ 新建笔记" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => setQuickOpenVisible(true), children: "快速打开 (⌘K)" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => activeVaultId && void callKb("index.refresh", {}, { vaultId: activeVaultId }).then(() => loadVaultData(activeVaultId)), children: "刷新索引" })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-header-right", children: onReturnToChat && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => {
        void flushIfDirty().finally(onReturnToChat);
      }, children: "← 返回对话" }) })
    ] }),
    showAddVault && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-banner", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-banner-label", children: "输入本地知识库目录绝对路径：" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-banner-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          "input",
          {
            className: "kb-input",
            value: addVaultInput,
            placeholder: "/path/to/your/obsidian-vault",
            onChange: (e) => setAddVaultInput(e.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn primary", onClick: () => void handleAddVault(), children: "确认添加" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => setShowAddVault(false), children: "取消" })
      ] })
    ] }),
    errorMsg && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-banner error", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: errorMsg }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn sm", onClick: () => setErrorMsg(null), children: "关闭" })
    ] }),
    vaults.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: "尚未添加本地知识库" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: "选择一个已有 Markdown / Obsidian 文件夹作为知识库，所有笔记保持为本地纯 Markdown 文件。" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn primary", onClick: () => setShowAddVault(true), children: "添加知识库目录" })
    ] }) : activeVault && !activeVault.available ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: "知识库目录当前不可用" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: activeVault.unavailableReason ?? activeVault.rootPath }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          type: "button",
          className: "kb-btn danger",
          onClick: () => void callKb("vault.remove", {}, { vaultId: activeVault.id }).then(() => loadVaults()),
          children: "从列表移除此记录"
        }
      )
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("aside", { className: "kb-sidebar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-tabs", role: "tablist", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", role: "tab", "aria-selected": sidebarTab === "files", className: `kb-tab ${sidebarTab === "files" ? "active" : ""}`, onClick: () => setSidebarTab("files"), children: "目录" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", role: "tab", "aria-selected": sidebarTab === "search", className: `kb-tab ${sidebarTab === "search" ? "active" : ""}`, onClick: () => setSidebarTab("search"), children: "搜索" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", role: "tab", "aria-selected": sidebarTab === "overview", className: `kb-tab ${sidebarTab === "overview" ? "active" : ""}`, onClick: () => setSidebarTab("overview"), children: "概览" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", role: "tab", "aria-selected": sidebarTab === "trash", className: `kb-tab ${sidebarTab === "trash" ? "active" : ""}`, onClick: () => setSidebarTab("trash"), children: "回收站" })
        ] }),
        sidebarTab === "files" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-tree", children: renderTree(tree) }),
        sidebarTab === "search" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-panel-stack", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "input",
            {
              className: "kb-input",
              placeholder: "全文搜索…",
              value: searchQuery,
              onChange: (e) => setSearchQuery(e.target.value)
            }
          ),
          searchTag && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-filter-pill", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
              "标签过滤: #",
              searchTag
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn sm", onClick: () => setSearchTag(""), children: "清除" })
          ] }),
          searchHits.map((hit) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { type: "button", className: "kb-card-item", onClick: () => void openNote(hit.path), children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-card-title", children: hit.title }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "kb-card-meta", children: [
              hit.path,
              hit.line ? `:${hit.line}` : ""
            ] }),
            hit.excerpt && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-card-excerpt", children: hit.excerpt })
          ] }, hit.path))
        ] }),
        sidebarTab === "overview" && overview && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-panel-stack", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-stat-grid", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-stat-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-num", children: overview.noteCount }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-label", children: "笔记" })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-stat-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-num", children: overview.linkCount }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-label", children: "链接" })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-stat-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-num", children: overview.tagCount }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-stat-label", children: "标签" })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-section", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { className: "kb-section-title", children: "标签" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-tag-list", children: overview.tags.map((t) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { type: "button", className: "kb-tag", onClick: () => {
              setSearchTag(t.tag);
              setSidebarTab("search");
            }, children: [
              "#",
              t.tag,
              " (",
              t.count,
              ")"
            ] }, t.tag)) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-section", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("h4", { className: "kb-section-title", children: [
              "孤立笔记 (",
              overview.orphanNotes.length,
              ")"
            ] }),
            overview.orphanNotes.slice(0, 30).map((o) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-tree-item", onClick: () => void openNote(o.path), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-tree-name", children: o.title }) }, o.path))
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-section", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("h4", { className: "kb-section-title", children: [
              "失效链接 (",
              overview.brokenLinks.length,
              ")"
            ] }),
            overview.brokenLinks.slice(0, 30).map((b, idx) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-tree-item", onClick: () => void openNote(b.sourcePath), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "kb-tree-name", children: [
              b.sourceTitle,
              ":",
              b.line,
              " → ",
              b.target
            ] }) }, `${b.sourcePath}-${b.line}-${idx}`))
          ] })
        ] }),
        sidebarTab === "trash" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-panel-stack", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-muted-note", children: "回收目录：.foam/trash/（不自动清空）" }),
          trashItems.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-muted-note", children: "回收站为空" }),
          trashItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-trash-card", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-card-title", children: item.originalPath }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-card-meta", children: item.deletedAt }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "button",
              {
                type: "button",
                className: "kb-btn sm",
                onClick: () => activeVaultId && void callKb("trash.restore", { trashId: item.id }, { vaultId: activeVaultId }).then(() => loadVaultData(activeVaultId)).catch((e) => setErrorMsg(e instanceof Error ? e.message : String(e))),
                children: "恢复"
              }
            )
          ] }, item.id))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("main", { className: "kb-main", children: !currentNote ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: "选择或新建一篇笔记" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: "从左侧选择一篇笔记，或点击「新建笔记」开始。" })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-editor-toolbar", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-editor-path-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { className: "kb-editor-path", children: currentNote.path }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: `kb-save-badge is-${saveStatus}`, children: [
              saveStatus === "saved" && "已保存",
              saveStatus === "saving" && "保存中…",
              saveStatus === "dirty" && "有未保存修改",
              saveStatus === "conflict" && "冲突",
              saveStatus === "error" && "保存失败"
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-editor-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-view-switch", role: "group", "aria-label": "编辑视图切换", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", "aria-pressed": previewMode === "edit", onClick: () => setPreviewMode("edit"), children: "编辑" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", "aria-pressed": previewMode === "split", onClick: () => setPreviewMode("split"), children: "分栏" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", "aria-pressed": previewMode === "preview", onClick: () => setPreviewMode("preview"), children: "预览" })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn primary", onClick: () => void performSave(), children: "保存" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => void handleRenameNote(), children: "重命名" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn danger", onClick: () => void handleDeleteNote(), children: "删除" })
          ] })
        ] }),
        saveStatus === "conflict" && conflictDisk && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-banner", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-banner-label", children: "检测到外部修改冲突，请选择处理方式（确认前不覆盖）：" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-banner-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn primary", onClick: () => void performSave(conflictDisk.version), children: "保留本地并覆盖" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => {
              setDraftContent(conflictDisk.content);
              setCurrentNote({ ...currentNote, content: conflictDisk.content, version: conflictDisk.version });
              setConflictDisk(null);
              setSaveStatus("saved");
            }, children: "载入磁盘版本" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: async () => {
              const copyPath = currentNote.path.replace(/\.md$/i, `-conflict-${Date.now()}.md`);
              await callKb("note.create", { path: copyPath, content: draftContent }, { vaultId: activeVaultId });
              await loadVaultData(activeVaultId);
              await openNote(copyPath);
            }, children: "另存为新笔记" })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: `kb-editor-split ${previewMode !== "split" ? "single" : ""}`, children: [
          previewMode !== "preview" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "textarea",
            {
              className: "kb-textarea",
              "aria-label": "Markdown 编辑器",
              value: draftContent,
              onChange: (e) => handleDraftChange(e.target.value)
            }
          ),
          previewMode !== "edit" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-preview", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(MarkdownPreview, { content: draftContent, links: currentNote.links, onOpenLink: (l) => void handleOpenLink(l) }) })
        ] })
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("aside", { className: "kb-right", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-section", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("h4", { className: "kb-section-title", children: [
            "反向链接 (",
            backlinks.length,
            ")"
          ] }),
          backlinks.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-muted-note", children: "暂无反向链接" }),
          backlinks.map((bl, idx) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { type: "button", className: "kb-card-item", onClick: () => void openNote(bl.sourcePath), children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-card-title", children: bl.sourceTitle }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "kb-card-meta", children: [
              bl.sourcePath,
              ":",
              bl.line
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-card-excerpt", children: bl.excerpt })
          ] }, `${bl.sourcePath}-${bl.line}-${idx}`))
        ] }),
        currentNote && currentNote.tags.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-section", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { className: "kb-section-title", children: "当前标签" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-tag-list", children: currentNote.tags.map((t) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { type: "button", className: "kb-tag", onClick: () => {
            setSearchTag(t);
            setSidebarTab("search");
          }, children: [
            "#",
            t
          ] }, t)) })
        ] })
      ] })
    ] }),
    quickOpenVisible && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-modal-backdrop", onClick: () => setQuickOpenVisible(false), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-modal", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: "kb-modal-title", children: "快速打开笔记" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "input",
        {
          className: "kb-input",
          autoFocus: true,
          placeholder: "输入笔记标题或路径快速打开…",
          value: quickOpenQuery,
          onChange: (e) => setQuickOpenQuery(e.target.value)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-modal-list", children: quickOpenHits.map((hit) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "button",
        {
          type: "button",
          className: "kb-tree-item",
          onClick: () => {
            setQuickOpenVisible(false);
            void openNote(hit.path);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: hit.title }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-modal-path", children: hit.path })
          ]
        },
        hit.path
      )) })
    ] }) }),
    ambiguousChoice && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-modal-backdrop", onClick: () => setAmbiguousChoice(null), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "kb-modal", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("h3", { className: "kb-modal-title", children: [
        "存在多个同名目标「",
        ambiguousChoice.target,
        "」，请选择："
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-modal-list", children: ambiguousChoice.candidates.map((cand) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "button",
        {
          type: "button",
          className: "kb-tree-item",
          onClick: () => {
            setAmbiguousChoice(null);
            void openNote(cand);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "📄" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "kb-tree-name", children: cand })
          ]
        },
        cand
      )) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "kb-modal-foot", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "kb-btn", onClick: () => setAmbiguousChoice(null), children: "取消" }) })
    ] }) })
  ] });
}

// src/client/styles.css
var styles_default = "/* KnowledgeNotesPlugin — aligned with Star500Plugin & MyCreatorPlugin DSH visual system */\n.kb-root {\n  --kb-space-1: 4px;\n  --kb-space-2: 8px;\n  --kb-space-3: 12px;\n  --kb-space-4: 16px;\n  --kb-space-5: 20px;\n  --kb-space-6: 24px;\n  --kb-space-8: 32px;\n  --kb-radius-sm: 8px;\n  --kb-radius-md: 12px;\n  --kb-radius-lg: 16px;\n  --kb-radius-pill: 999px;\n  --kb-text-xs: 12px;\n  --kb-text-sm: 13px;\n  --kb-text-md: 15px;\n  --kb-text-lg: 16px;\n  --kb-text-title: 18px;\n  --kb-bg: var(--dsw-alias-bg-base, #ffffff);\n  --kb-surface: var(--dsw-alias-bg-layer-1, #ffffff);\n  --kb-surface-2: var(--dsw-alias-bg-layer-2, #f4f5f7);\n  --kb-text: var(--dsw-alias-label-primary, #1f2328);\n  --kb-text-2: var(--dsw-alias-label-secondary, #57606a);\n  --kb-text-3: var(--dsw-alias-label-secondary, #68707d);\n  --kb-border: var(--dsw-alias-border-l2, rgba(31, 35, 40, 0.12));\n  --kb-border-strong: var(--dsw-alias-border-l1, rgba(31, 35, 40, 0.2));\n  --kb-accent: var(--dsw-alias-brand-primary, #3d55d9);\n  --kb-accent-strong: #344cc9;\n  --kb-accent-soft: #eef1ff;\n  --kb-action-bg: var(--dsw-alias-brand-primary, #3d55d9);\n  --kb-action-hover: #2f46bd;\n  --kb-on-action: var(--dsw-alias-label-on-accent, #ffffff);\n  --kb-success: var(--dsw-alias-state-success-primary, #177a3e);\n  --kb-warn: var(--dsw-alias-state-warn-primary, #b45309);\n  --kb-error: var(--dsw-alias-state-error-primary, #c92a35);\n  --kb-ambiguous: #7c3aed;\n  --kb-hover: var(--dsw-alias-interactive-bg-hover, rgba(31, 35, 40, 0.05));\n  --kb-aurora-1: color-mix(in srgb, var(--kb-accent) 7%, transparent);\n  --kb-aurora-2: color-mix(in srgb, var(--kb-success) 5%, transparent);\n  --kb-shadow-card: 0 1px 2px rgba(31, 35, 40, 0.04), 0 8px 24px rgba(31, 35, 40, 0.06);\n  --kb-shadow-modal: 0 24px 64px rgba(0, 0, 0, 0.28), 0 2px 8px rgba(0, 0, 0, 0.16);\n  --kb-dur-fast: 150ms;\n  --kb-ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);\n\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  background:\n    radial-gradient(860px 240px at 20% -80px, var(--kb-aurora-1), transparent 70%),\n    radial-gradient(640px 200px at 88% -60px, var(--kb-aurora-2), transparent 68%),\n    var(--kb-bg);\n  color: var(--kb-text);\n  font-family: inherit;\n  font-size: var(--kb-text-sm);\n  line-height: 1.5;\n  color-scheme: light;\n  overflow: hidden;\n  box-sizing: border-box;\n}\n\nbody[data-ds-dark-theme] .kb-root {\n  --kb-bg: var(--dsw-alias-bg-base, #0b0f17);\n  --kb-surface: var(--dsw-alias-bg-layer-1, #111622);\n  --kb-surface-2: var(--dsw-alias-bg-layer-2, #181f2e);\n  --kb-text: var(--dsw-alias-label-primary, #eef3fa);\n  --kb-text-2: var(--dsw-alias-label-secondary, #9aa6b8);\n  --kb-text-3: var(--dsw-alias-label-secondary, #7d899c);\n  --kb-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.18));\n  --kb-border-strong: var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.3));\n  --kb-accent-strong: #a9b8ff;\n  --kb-accent-soft: color-mix(in srgb, var(--kb-accent) 20%, var(--kb-surface));\n  --kb-success: var(--dsw-alias-state-success-primary, #57c785);\n  --kb-warn: var(--dsw-alias-state-warn-primary, #f59e0b);\n  --kb-error: var(--dsw-alias-state-error-primary, #ff7b86);\n  --kb-ambiguous: #c4b5fd;\n  --kb-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06));\n  --kb-shadow-card: 0 2px 6px rgba(0, 0, 0, 0.25), 0 10px 26px rgba(0, 0, 0, 0.22);\n  color-scheme: dark;\n}\n\n.kb-root,\n.kb-root *,\n.kb-root *::before,\n.kb-root *::after {\n  box-sizing: border-box;\n}\n\n.kb-root button,\n.kb-root input,\n.kb-root select,\n.kb-root textarea {\n  font: inherit;\n}\n\n.kb-root button {\n  -webkit-tap-highlight-color: transparent;\n}\n\n.kb-root ::selection {\n  background: color-mix(in srgb, var(--kb-accent) 24%, transparent);\n  color: var(--kb-text);\n}\n\n.kb-root button:focus-visible,\n.kb-root input:focus-visible,\n.kb-root select:focus-visible,\n.kb-root a:focus-visible {\n  outline: 2px solid var(--kb-accent-strong);\n  outline-offset: 2px;\n}\n\n/* Header */\n.kb-header {\n  flex: none;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: var(--kb-space-3);\n  padding: var(--kb-space-3) var(--kb-space-4);\n  border-bottom: 1px solid var(--kb-border);\n  background: color-mix(in srgb, var(--kb-bg) 88%, var(--kb-surface));\n  flex-wrap: wrap;\n}\n\n.kb-header-left,\n.kb-header-right {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  flex-wrap: wrap;\n  min-width: 0;\n}\n\n.kb-title {\n  margin: 0 var(--kb-space-1) 0 0;\n  font-size: var(--kb-text-title);\n  font-weight: 650;\n  line-height: 1.25;\n  letter-spacing: -0.02em;\n  color: var(--kb-text);\n}\n\n/* Buttons */\n.kb-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: var(--kb-space-1);\n  min-height: 32px;\n  padding: var(--kb-space-1) var(--kb-space-3);\n  border-radius: var(--kb-radius-sm);\n  border: 1px solid var(--kb-border-strong);\n  background: var(--kb-surface);\n  color: var(--kb-text);\n  font-size: var(--kb-text-xs);\n  font-weight: 500;\n  line-height: 1.4;\n  white-space: nowrap;\n  cursor: pointer;\n  transition:\n    background-color var(--kb-dur-fast) var(--kb-ease-out),\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-btn:hover:not(:disabled) {\n  background: var(--kb-surface-2);\n  border-color: var(--kb-accent-strong);\n}\n\n.kb-btn:active:not(:disabled) {\n  background: var(--kb-accent-soft);\n}\n\n.kb-btn:disabled {\n  opacity: 0.5;\n  cursor: not-allowed;\n}\n\n.kb-btn.sm {\n  min-height: 26px;\n  padding: 2px var(--kb-space-2);\n}\n\n.kb-btn.primary {\n  border-color: var(--kb-action-bg);\n  background: var(--kb-action-bg);\n  color: var(--kb-on-action);\n  font-weight: 600;\n}\n\n.kb-btn.primary:hover:not(:disabled) {\n  border-color: var(--kb-action-hover);\n  background: var(--kb-action-hover);\n}\n\n.kb-btn.primary:active:not(:disabled) {\n  border-color: var(--kb-accent-strong);\n  background: var(--kb-accent-strong);\n}\n\n.kb-btn.danger {\n  color: var(--kb-error);\n  border-color: color-mix(in srgb, var(--kb-error) 42%, var(--kb-border));\n  background: var(--kb-surface);\n}\n\n.kb-btn.danger:hover:not(:disabled) {\n  border-color: var(--kb-error);\n  background: color-mix(in srgb, var(--kb-error) 10%, var(--kb-surface));\n}\n\n/* Inputs & Selects */\n.kb-select,\n.kb-input {\n  min-height: 32px;\n  padding: var(--kb-space-1) var(--kb-space-3);\n  border-radius: var(--kb-radius-sm);\n  border: 1px solid var(--kb-border-strong);\n  background: var(--kb-surface);\n  color: var(--kb-text);\n  caret-color: var(--kb-accent-strong);\n  font-size: var(--kb-text-xs);\n  line-height: 1.4;\n  outline: none;\n  transition:\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    background-color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-input::placeholder {\n  color: var(--kb-text-2);\n  opacity: 0.85;\n}\n\n.kb-select:hover,\n.kb-input:hover {\n  border-color: color-mix(in srgb, var(--kb-accent-strong) 50%, var(--kb-border-strong));\n}\n\n.kb-select:focus,\n.kb-input:focus {\n  border-color: var(--kb-accent-strong);\n}\n\n.kb-select {\n  max-width: 220px;\n  cursor: pointer;\n}\n\n/* Banners */\n.kb-banner {\n  flex: none;\n  padding: var(--kb-space-2) var(--kb-space-4);\n  background: color-mix(in srgb, var(--kb-warn) 12%, var(--kb-surface));\n  color: var(--kb-text);\n  border-bottom: 1px solid color-mix(in srgb, var(--kb-warn) 35%, var(--kb-border));\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: var(--kb-space-3);\n  font-size: var(--kb-text-xs);\n  flex-wrap: wrap;\n}\n\n.kb-banner-label {\n  color: var(--kb-warn);\n  font-weight: 600;\n}\n\n.kb-banner.error {\n  background: color-mix(in srgb, var(--kb-error) 12%, var(--kb-surface));\n  border-bottom-color: color-mix(in srgb, var(--kb-error) 35%, var(--kb-border));\n  color: var(--kb-error);\n}\n\n.kb-banner-row {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  flex: 1 1 260px;\n  min-width: 0;\n}\n\n.kb-banner-row .kb-input {\n  flex: 1 1 auto;\n  min-width: 0;\n}\n\n.kb-banner-actions {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  flex-wrap: wrap;\n}\n\n/* Workspace Body */\n.kb-body {\n  display: grid;\n  grid-template-columns: 256px minmax(0, 1fr) 244px;\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow: hidden;\n}\n\n@media (max-width: 960px) {\n  .kb-body {\n    grid-template-columns: 220px minmax(0, 1fr);\n  }\n  .kb-right {\n    display: none;\n  }\n}\n\n@media (max-width: 680px) {\n  .kb-body {\n    grid-template-columns: 1fr;\n  }\n  .kb-sidebar {\n    max-height: 240px;\n    border-right: none;\n    border-bottom: 1px solid var(--kb-border);\n  }\n}\n\n.kb-sidebar,\n.kb-right {\n  border-right: 1px solid var(--kb-border);\n  background: color-mix(in srgb, var(--kb-surface) 72%, var(--kb-bg));\n  overflow-y: auto;\n  scrollbar-width: thin;\n  scrollbar-color: var(--kb-border-strong) transparent;\n  padding: var(--kb-space-3);\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-3);\n  min-height: 0;\n}\n\n.kb-right {\n  border-right: none;\n  border-left: 1px solid var(--kb-border);\n}\n\n.kb-main {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  background: var(--kb-bg);\n}\n\n/* Segmented Tabs & View Switch */\n.kb-tabs {\n  display: grid;\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 2px;\n  padding: 3px;\n  border: 1px solid var(--kb-border);\n  border-radius: var(--kb-radius-md);\n  background: var(--kb-surface-2);\n}\n\n.kb-tab {\n  min-height: 28px;\n  padding: 3px var(--kb-space-1);\n  border: 1px solid transparent;\n  background: transparent;\n  color: var(--kb-text-2);\n  cursor: pointer;\n  border-radius: var(--kb-radius-sm);\n  font-size: var(--kb-text-xs);\n  font-weight: 500;\n  white-space: nowrap;\n  transition:\n    background-color var(--kb-dur-fast) var(--kb-ease-out),\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-tab:hover {\n  color: var(--kb-text);\n  background: color-mix(in srgb, var(--kb-surface) 60%, transparent);\n}\n\n.kb-tab.active {\n  background: var(--kb-surface);\n  border-color: var(--kb-border-strong);\n  color: var(--kb-accent-strong);\n  font-weight: 600;\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);\n}\n\n.kb-view-switch {\n  display: inline-flex;\n  align-items: center;\n  gap: 2px;\n  padding: 3px;\n  border: 1px solid var(--kb-border);\n  border-radius: var(--kb-radius-md);\n  background: var(--kb-surface-2);\n}\n\n.kb-view-switch button {\n  min-height: 26px;\n  padding: 2px var(--kb-space-2);\n  border: 1px solid transparent;\n  border-radius: var(--kb-radius-sm);\n  background: transparent;\n  color: var(--kb-text-2);\n  font-size: var(--kb-text-xs);\n  font-weight: 500;\n  cursor: pointer;\n  transition:\n    background-color var(--kb-dur-fast) var(--kb-ease-out),\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-view-switch button:hover {\n  color: var(--kb-text);\n  background: color-mix(in srgb, var(--kb-surface) 65%, transparent);\n}\n\n.kb-view-switch button[aria-pressed='true'] {\n  background: var(--kb-surface);\n  border-color: var(--kb-border-strong);\n  color: var(--kb-accent-strong);\n  font-weight: 600;\n}\n\n/* Tree & List Items */\n.kb-tree {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.kb-tree-folder {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-1);\n  padding: 5px var(--kb-space-2);\n  font-size: var(--kb-text-xs);\n  font-weight: 600;\n  color: var(--kb-text-2);\n  user-select: none;\n}\n\n.kb-tree-item {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  padding: 6px var(--kb-space-2);\n  border-radius: var(--kb-radius-sm);\n  cursor: pointer;\n  border: 1px solid transparent;\n  background: transparent;\n  color: var(--kb-text);\n  text-align: left;\n  width: 100%;\n  min-width: 0;\n  font-size: var(--kb-text-xs);\n  line-height: 1.45;\n  transition:\n    background-color var(--kb-dur-fast) var(--kb-ease-out),\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-tree-item:hover:not(:disabled) {\n  background: var(--kb-hover);\n}\n\n.kb-tree-item.active {\n  background: var(--kb-accent-soft);\n  border-color: color-mix(in srgb, var(--kb-accent-strong) 32%, transparent);\n  color: var(--kb-accent-strong);\n  font-weight: 600;\n}\n\n.kb-tree-item.abnormal {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.kb-tree-name {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  min-width: 0;\n}\n\n/* Cards in Search / Backlinks / Trash */\n.kb-panel-stack {\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-2);\n  min-width: 0;\n}\n\n.kb-section {\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-2);\n  min-width: 0;\n}\n\n.kb-section-title {\n  margin: 0;\n  font-size: var(--kb-text-xs);\n  font-weight: 650;\n  color: var(--kb-text-2);\n  letter-spacing: 0.01em;\n  font-variant-numeric: tabular-nums;\n}\n\n.kb-card-item {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 3px;\n  width: 100%;\n  min-width: 0;\n  padding: var(--kb-space-2) var(--kb-space-3);\n  border: 1px solid var(--kb-border);\n  border-radius: var(--kb-radius-md);\n  background: var(--kb-surface);\n  color: var(--kb-text);\n  text-align: left;\n  cursor: pointer;\n  transition:\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    box-shadow var(--kb-dur-fast) var(--kb-ease-out),\n    background-color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-card-item:hover {\n  border-color: color-mix(in srgb, var(--kb-accent-strong) 40%, var(--kb-border));\n  box-shadow: var(--kb-shadow-card);\n}\n\n.kb-card-title {\n  font-size: var(--kb-text-xs);\n  font-weight: 650;\n  color: var(--kb-text);\n  overflow-wrap: anywhere;\n}\n\n.kb-card-meta {\n  font-size: 11px;\n  color: var(--kb-text-3);\n  font-variant-numeric: tabular-nums;\n  overflow-wrap: anywhere;\n}\n\n.kb-card-excerpt {\n  font-size: 11px;\n  color: var(--kb-text-2);\n  line-height: 1.5;\n  overflow-wrap: anywhere;\n}\n\n.kb-muted-note {\n  font-size: var(--kb-text-xs);\n  color: var(--kb-text-3);\n  line-height: 1.5;\n}\n\n.kb-filter-pill {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: var(--kb-space-2);\n  padding: var(--kb-space-1) var(--kb-space-2);\n  border-radius: var(--kb-radius-sm);\n  background: var(--kb-accent-soft);\n  color: var(--kb-accent-strong);\n  font-size: var(--kb-text-xs);\n  font-weight: 500;\n}\n\n.kb-trash-card {\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-1);\n  padding: var(--kb-space-3);\n  border: 1px solid var(--kb-border);\n  border-radius: var(--kb-radius-md);\n  background: var(--kb-surface);\n}\n\n.kb-trash-card .kb-btn {\n  align-self: flex-start;\n  margin-top: var(--kb-space-1);\n}\n\n/* Editor Toolbar & Split */\n.kb-editor-toolbar {\n  flex: none;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: var(--kb-space-3);\n  padding: var(--kb-space-2) var(--kb-space-4);\n  border-bottom: 1px solid var(--kb-border);\n  background: var(--kb-surface);\n  font-size: var(--kb-text-xs);\n  flex-wrap: wrap;\n}\n\n.kb-editor-path-wrap {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  min-width: 0;\n  flex-wrap: wrap;\n}\n\n.kb-editor-path {\n  font-weight: 650;\n  color: var(--kb-text);\n  overflow-wrap: anywhere;\n}\n\n.kb-save-badge {\n  display: inline-flex;\n  align-items: center;\n  padding: 2px var(--kb-space-2);\n  border-radius: var(--kb-radius-pill);\n  background: var(--kb-surface-2);\n  color: var(--kb-text-2);\n  font-size: 11px;\n  font-weight: 500;\n}\n\n.kb-save-badge.is-saved {\n  color: var(--kb-success);\n  background: color-mix(in srgb, var(--kb-success) 12%, var(--kb-surface));\n}\n\n.kb-save-badge.is-dirty,\n.kb-save-badge.is-conflict {\n  color: var(--kb-warn);\n  background: color-mix(in srgb, var(--kb-warn) 14%, var(--kb-surface));\n}\n\n.kb-save-badge.is-error {\n  color: var(--kb-error);\n  background: color-mix(in srgb, var(--kb-error) 14%, var(--kb-surface));\n}\n\n.kb-editor-actions {\n  display: flex;\n  align-items: center;\n  gap: var(--kb-space-2);\n  flex-wrap: wrap;\n}\n\n.kb-editor-split {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow: hidden;\n}\n\n.kb-editor-split.single {\n  grid-template-columns: 1fr;\n}\n\n.kb-textarea {\n  width: 100%;\n  height: 100%;\n  border: none;\n  border-right: 1px solid var(--kb-border);\n  padding: var(--kb-space-4) var(--kb-space-5);\n  resize: none;\n  outline: none;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: var(--kb-text-sm);\n  line-height: 1.7;\n  background: var(--kb-bg);\n  color: var(--kb-text);\n  caret-color: var(--kb-accent-strong);\n  scrollbar-width: thin;\n  scrollbar-color: var(--kb-border-strong) transparent;\n}\n\n.kb-editor-split.single .kb-textarea {\n  border-right: none;\n}\n\n/* Markdown Preview */\n.kb-preview {\n  overflow-y: auto;\n  scrollbar-width: thin;\n  scrollbar-color: var(--kb-border-strong) transparent;\n  padding: var(--kb-space-5) var(--kb-space-6);\n  background: var(--kb-bg);\n  color: var(--kb-text);\n  line-height: 1.75;\n}\n\n.kb-preview-content {\n  max-width: 740px;\n  margin: 0 auto;\n}\n\n.kb-heading {\n  margin: 1.25em 0 0.55em;\n  font-weight: 650;\n  line-height: 1.3;\n  letter-spacing: -0.015em;\n  color: var(--kb-text);\n}\n\n.kb-preview-content > .kb-heading:first-child {\n  margin-top: 0;\n}\n\nh1.kb-heading { font-size: 22px; padding-bottom: 6px; border-bottom: 1px solid var(--kb-border); }\nh2.kb-heading { font-size: 18px; }\nh3.kb-heading { font-size: 15px; }\n\n.kb-paragraph {\n  margin: 0 0 0.85em;\n  overflow-wrap: anywhere;\n}\n\n.kb-list {\n  margin: 0 0 0.9em;\n  padding-left: 1.4em;\n}\n\n.kb-list li {\n  margin-bottom: 0.3em;\n}\n\n.kb-blockquote {\n  margin: 0 0 1em;\n  padding: var(--kb-space-2) var(--kb-space-4);\n  border-left: 3px solid var(--kb-accent-strong);\n  border-radius: 0 var(--kb-radius-sm) var(--kb-radius-sm) 0;\n  background: var(--kb-surface-2);\n  color: var(--kb-text-2);\n}\n\n.kb-ext-link {\n  color: var(--kb-accent-strong);\n  text-decoration: none;\n  text-underline-offset: 3px;\n}\n\n.kb-ext-link:hover {\n  text-decoration: underline;\n}\n\n.kb-wikilink {\n  border: none;\n  background: var(--kb-accent-soft);\n  color: var(--kb-accent-strong);\n  border-radius: 5px;\n  padding: 1px 5px;\n  text-decoration: none;\n  cursor: pointer;\n  font: inherit;\n  font-weight: 500;\n  transition: background-color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-wikilink:hover {\n  background: color-mix(in srgb, var(--kb-accent) 22%, var(--kb-surface));\n}\n\n.kb-wikilink.is-broken {\n  background: color-mix(in srgb, var(--kb-warn) 14%, var(--kb-surface));\n  color: var(--kb-warn);\n  text-decoration: underline dashed;\n  text-underline-offset: 3px;\n}\n\n.kb-wikilink.is-ambiguous {\n  background: color-mix(in srgb, var(--kb-ambiguous) 14%, var(--kb-surface));\n  color: var(--kb-ambiguous);\n}\n\n.kb-code-block {\n  background: var(--kb-surface-2);\n  border: 1px solid var(--kb-border);\n  padding: var(--kb-space-3) var(--kb-space-4);\n  border-radius: var(--kb-radius-md);\n  overflow-x: auto;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: var(--kb-text-xs);\n  line-height: 1.6;\n  margin: 0 0 1em;\n}\n\n.kb-inline-code {\n  background: var(--kb-surface-2);\n  border: 1px solid var(--kb-border);\n  padding: 1px 5px;\n  border-radius: 5px;\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;\n  font-size: 0.9em;\n}\n\n/* Empty State */\n.kb-empty {\n  margin: var(--kb-space-8) auto;\n  width: min(460px, calc(100% - 32px));\n  padding: var(--kb-space-8) var(--kb-space-6);\n  border: 1px dashed var(--kb-border-strong);\n  border-radius: var(--kb-radius-lg);\n  background: var(--kb-surface);\n  text-align: center;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: var(--kb-space-3);\n}\n\n.kb-empty h3 {\n  margin: 0;\n  font-size: var(--kb-text-lg);\n  font-weight: 650;\n  color: var(--kb-text);\n}\n\n.kb-empty p {\n  margin: 0;\n  color: var(--kb-text-2);\n  font-size: var(--kb-text-sm);\n  line-height: 1.6;\n}\n\n/* Stats & Tags */\n.kb-stat-grid {\n  display: grid;\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n  gap: var(--kb-space-2);\n}\n\n.kb-stat-card {\n  padding: var(--kb-space-3) var(--kb-space-2);\n  border-radius: var(--kb-radius-md);\n  border: 1px solid var(--kb-border);\n  background: var(--kb-surface);\n  text-align: center;\n}\n\n.kb-stat-num {\n  font-size: var(--kb-text-lg);\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  color: var(--kb-accent-strong);\n  line-height: 1.25;\n}\n\n.kb-stat-label {\n  margin-top: 2px;\n  font-size: 11px;\n  color: var(--kb-text-2);\n}\n\n.kb-tag-list {\n  display: flex;\n  flex-wrap: wrap;\n  gap: var(--kb-space-1);\n}\n\n.kb-tag {\n  display: inline-flex;\n  align-items: center;\n  min-height: 24px;\n  padding: 2px var(--kb-space-2);\n  border-radius: var(--kb-radius-pill);\n  border: 1px solid var(--kb-border);\n  background: var(--kb-surface);\n  color: var(--kb-text-2);\n  font-size: 11px;\n  font-variant-numeric: tabular-nums;\n  cursor: pointer;\n  transition:\n    background-color var(--kb-dur-fast) var(--kb-ease-out),\n    border-color var(--kb-dur-fast) var(--kb-ease-out),\n    color var(--kb-dur-fast) var(--kb-ease-out);\n}\n\n.kb-tag:hover {\n  border-color: var(--kb-accent-strong);\n  background: var(--kb-accent-soft);\n  color: var(--kb-accent-strong);\n}\n\n/* Modals */\n.kb-modal-backdrop {\n  position: fixed;\n  inset: 0;\n  background: rgba(0, 0, 0, 0.48);\n  backdrop-filter: blur(2px);\n  display: flex;\n  align-items: flex-start;\n  justify-content: center;\n  padding: 64px var(--kb-space-4) var(--kb-space-6);\n  z-index: 1000;\n  overscroll-behavior: contain;\n}\n\n.kb-modal {\n  width: min(540px, 100%);\n  max-height: min(76vh, 640px);\n  background: var(--kb-surface);\n  color: var(--kb-text);\n  border: 1px solid var(--kb-border-strong);\n  border-radius: var(--kb-radius-lg);\n  padding: var(--kb-space-4);\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-3);\n  box-shadow: var(--kb-shadow-modal);\n  overflow: hidden;\n}\n\n.kb-modal-title {\n  margin: 0;\n  font-size: var(--kb-text-md);\n  font-weight: 650;\n  color: var(--kb-text);\n}\n\n.kb-modal-list {\n  max-height: 340px;\n  overflow-y: auto;\n  scrollbar-width: thin;\n  scrollbar-color: var(--kb-border-strong) transparent;\n  display: flex;\n  flex-direction: column;\n  gap: var(--kb-space-1);\n}\n\n.kb-modal-path {\n  margin-left: auto;\n  font-size: 11px;\n  color: var(--kb-text-3);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.kb-modal-foot {\n  display: flex;\n  justify-content: flex-end;\n  gap: var(--kb-space-2);\n  padding-top: var(--kb-space-2);\n  border-top: 1px solid var(--kb-border);\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .kb-root button,\n  .kb-root input,\n  .kb-root select,\n  .kb-card-item {\n    transition: none;\n  }\n}\n\n@media (forced-colors: active) {\n  .kb-tab.active,\n  .kb-view-switch button[aria-pressed='true'],\n  .kb-tree-item.active {\n    border-color: Highlight;\n  }\n}\n";

// src/client/index.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var PANEL_KEY = "knowledge-notes";
var PANEL_LABEL = "知识库笔记";
var name = "knowledge-notes-client";
var inject = ["slots"];
var STYLE_ID = "dsh-knowledge-notes-plugin-style";
function installStyle() {
  if (typeof document === "undefined") return () => {
  };
  let tag = document.getElementById(STYLE_ID);
  if (!tag) {
    tag = document.createElement("style");
    tag.id = STYLE_ID;
    tag.dataset.plugin = "dsh-knowledge-notes-plugin";
    document.head.appendChild(tag);
  }
  tag.textContent = styles_default;
  return () => {
    tag?.remove();
  };
}
function NotesIcon({ size }) {
  const px = size ?? 16;
  return (0, import_react2.createElement)(
    "svg",
    { width: px, height: px, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, "aria-hidden": true },
    (0, import_react2.createElement)("path", { d: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" }),
    (0, import_react2.createElement)("path", { d: "M8 7h6" }),
    (0, import_react2.createElement)("path", { d: "M8 11h8" })
  );
}
function apply(ctx) {
  const slots = ctx.slots;
  const returnToChat = () => {
    const layout = ctx.get?.("layout");
    layout?.selectPanel(null);
  };
  const Panel = () => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(KnowledgeWorkbench, { onReturnToChat: returnToChat });
  ctx.effect(() => installStyle());
  slots.inject("main", () => slots.register({ name: "main", key: PANEL_KEY, order: 0 }, Panel));
  slots.inject(
    "sidebar.panellist",
    () => slots.register({ name: "sidebar.panellist", id: PANEL_KEY, order: 35, label: () => PANEL_LABEL }, NotesIcon)
  );
}
var index_default = { name, inject, apply };

return module.exports; } });
