// Generated from src/host/index.ts. Do not edit; run npm run build.

// src/host/index.ts
import { existsSync as existsSync7 } from "node:fs";
import { dirname as dirname2, join as join12 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/host/config/schema.ts
import Schema from "@deepseek-ai/schemastery";

// src/host/creator_api_sdk/providers/minimax.ts
import { randomUUID } from "node:crypto";

// src/host/creator_api_sdk/core/request.ts
import { setTimeout as delay } from "node:timers/promises";
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
function redact(value, secret = "") {
  let text = typeof value === "string" ? value : messageOf(value);
  if (secret) text = text.split(secret).join("[redacted]");
  return text.replace(/(authorization["'\s:=]+)(bearer|token)\s+[^\s,"'}]+/gi, "$1$2 [redacted]").replace(/(x-goog-api-key["'\s:=]+)[^\s,"'}]+/gi, "$1[redacted]").replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]");
}
function abortableSleep(ms, signal) {
  if (ms <= 0) {
    signal?.throwIfAborted();
    return Promise.resolve();
  }
  return delay(ms, void 0, signal ? { signal } : void 0);
}
function parseBody(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 2e3) };
  }
}
function platformError(status, data, secret = "") {
  const detail = data && typeof data === "object" ? data.error : void 0;
  const message = detail && typeof detail === "object" && typeof detail.message === "string" ? detail.message : void 0;
  const code = detail && typeof detail === "object" && detail.code !== void 0 ? String(detail.code) : void 0;
  const body = message ?? (data && typeof data === "object" ? JSON.stringify(data).slice(0, 600) : void 0);
  return Object.assign(new Error(redact(`HTTP ${status}${code ? ` ${code}` : ""}${body ? `: ${body}` : ""}`, secret)), { httpStatus: status, code });
}
function compact(source) {
  const out = {};
  if (!source || typeof source !== "object") return out;
  for (const [key, value] of Object.entries(source)) {
    if (value === void 0 || value === null || value === "") continue;
    out[key] = value;
  }
  return out;
}
function trimBase(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}
async function request(channel, path, { method = "GET", body, headers: extraHeaders, idempotencyKey, timeoutMs = 12e4, retries = 0, signal } = {}) {
  const headers = {
    Accept: "application/json",
    ...channel.headers || {},
    ...extraHeaders || {}
  };
  if (channel.authScheme !== "none") {
    if (channel.authScheme === "token") headers.Authorization = `Token ${channel.apiKey}`;
    else if (channel.authScheme === "google") headers["x-goog-api-key"] = channel.apiKey;
    else headers.Authorization = `Bearer ${channel.apiKey}`;
  }
  let payload;
  if (body !== void 0) {
    if (body instanceof FormData) payload = body;
    else {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      payload = JSON.stringify(body);
    }
  }
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const fetchImpl = channel.fetchImpl || globalThis.fetch;
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    let response;
    try {
      response = await fetchImpl(channel.baseUrl + path, {
        method,
        headers,
        body: payload,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt < retries) {
        await abortableSleep(400 * (attempt + 1), signal);
        continue;
      }
      throw Object.assign(new Error(redact(`${channel.name} ${method} ${path} failed: ${messageOf(error)}`, channel.apiKey)), { cause: error });
    }
    if ((response.status === 429 || response.status >= 500) && attempt < retries) {
      await abortableSleep(800 * (attempt + 1), signal);
      continue;
    }
    const text = await response.text();
    const data = parseBody(text);
    if (!response.ok) throw platformError(response.status, data, channel.apiKey);
    return data;
  }
}

// src/host/creator_api_sdk/core/references.ts
function sniffMime(bytes) {
  if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return "application/octet-stream";
}
function toReferences(list) {
  if (!Array.isArray(list)) return void 0;
  const out = [];
  for (const item of list) {
    if (typeof item === "string" && item.trim() !== "") {
      const value = item.trim();
      out.push(
        value.startsWith("http") ? { role: "reference", type: "image", url: value } : { role: "reference", type: "image", file_id: value }
      );
      continue;
    }
    if (item === null || typeof item !== "object") continue;
    const raw = item;
    const role = typeof raw.role === "string" ? raw.role : "reference";
    const type = typeof raw.type === "string" ? raw.type : "image";
    const entry = { role, type };
    if (typeof raw.url === "string" && raw.url.trim() !== "") entry.url = raw.url.trim();
    else if (typeof raw.file_id === "string" && raw.file_id.trim() !== "") entry.file_id = raw.file_id.trim();
    else if (typeof raw.asset_id === "string" && raw.asset_id.trim() !== "") entry.asset_id = raw.asset_id.trim();
    else continue;
    out.push(entry);
  }
  return out.length > 0 ? out : void 0;
}
function isNonPublicHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "") return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "0.0.0.0" || host === "::" || host === "::1") return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return /^(fc|fd|fe8|fe9|fea|feb)/.test(host);
}
function isNonPublicUrl(value) {
  if (typeof value !== "string" || value === "") return false;
  if (value.startsWith("data:")) return false;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  return isNonPublicHost(parsed.hostname);
}
async function fetchAsDataUrl(url, signal) {
  let response;
  try {
    response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25e3)]) : AbortSignal.timeout(25e3)
    });
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(`局域网素材读取失败：${url} · ${messageOf(error)}`);
  }
  if (!response.ok) throw new Error(`局域网素材读取失败：HTTP ${response.status} · ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error(`局域网素材为空：${url}`);
  if (bytes.byteLength > 25e5) {
    throw new Error(
      `局域网素材 ${(bytes.byteLength / 1048576).toFixed(1)} MB，内联后超过平台 4 MiB 请求上限，请压缩后重试`
    );
  }
  const header = String(response.headers.get("content-type") || "").split(";")[0]?.trim() || "";
  const mime = header.startsWith("image/") ? header : sniffMime(bytes);
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
async function inlineReferences(references, signal) {
  if (!Array.isArray(references) || references.length === 0) return { references: void 0, inlined: 0 };
  const out = [];
  let budget = 36e5;
  let inlined = 0;
  for (const reference of references) {
    signal?.throwIfAborted();
    if (!reference || typeof reference.url !== "string" || !isNonPublicUrl(reference.url)) {
      out.push(reference);
      continue;
    }
    if (reference.type !== "image") {
      throw new Error(`参考${reference.type === "video" ? "视频" : "音频"}必须是公网可访问的 URL（内联 data: 只支持图片）`);
    }
    const dataUrl = await fetchAsDataUrl(reference.url, signal);
    budget -= dataUrl.length;
    if (budget < 0) throw new Error("参考图内联后超过平台 4 MiB 请求上限，请减少张数或压缩后重试");
    inlined += 1;
    out.push({ ...reference, url: dataUrl });
  }
  return { references: out, inlined };
}

// src/host/creator_api_sdk/providers/minimax.ts
var MINIMAX_IMAGE_MODELS = [
  {
    id: "image-01",
    type: "image",
    parameters: {
      aspect_ratio: { enum: ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9"], default: "16:9" },
      resolution: { enum: ["1K", "2K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 1 }]
  },
  {
    id: "image-01-live",
    type: "image",
    parameters: {
      aspect_ratio: { enum: ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9"], default: "16:9" },
      resolution: { enum: ["1K", "2K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 1 }]
  }
];
var H3_IMAGE_RATIOS = ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9"];
var MINIMAX_H3_IMAGE_MODELS = [
  {
    id: "MiniMax-H3-Image",
    type: "image",
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: "16:9" },
      resolution: { enum: ["1K", "2K", "4K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 16 }]
  },
  {
    id: "MiniMax-H3-Image-Highspeed",
    type: "image",
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: "16:9" },
      resolution: { enum: ["1K", "2K", "4K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 16 }]
  }
];
var H3_VIDEO_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
var hourRange = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
function h3VideoModel(id, resolutions, durations) {
  return {
    id,
    type: "video",
    parameters: {
      aspect_ratio: { enum: H3_VIDEO_RATIOS, default: "16:9" },
      resolution: { enum: resolutions, default: resolutions[0] },
      duration: { enum: durations, default: durations[0] },
      generate_audio: { default: true }
    },
    references: [
      { role: "first_frame", type: "image", max_items: 1 },
      { role: "last_frame", type: "image", max_items: 1 },
      { role: "reference", type: "image", max_items: 9 }
    ]
  };
}
var MINIMAX_H3_VIDEO_MODELS = [
  h3VideoModel("MiniMax-H3", ["768P", "2K"], hourRange(4, 15)),
  h3VideoModel("MiniMax-H3-Highspeed", ["480P", "768P"], hourRange(4, 15)),
  h3VideoModel("MiniMax-H3-Lite", ["480P", "768P"], hourRange(4, 15)),
  h3VideoModel("MiniMax-H3-Max", ["480P", "768P"], hourRange(5, 15))
];
var MINIMAX_VIDEO_MODELS = [
  {
    id: "MiniMax-Hailuo-2.3",
    type: "video",
    parameters: {
      aspect_ratio: { enum: ["16:9", "9:16", "1:1"], default: "16:9" },
      resolution: { enum: ["768P", "1080P"], default: "1080P" },
      duration: { enum: [6, 10], default: 6 }
    },
    references: [
      { role: "first_frame", type: "image", max_items: 1 },
      { role: "last_frame", type: "image", max_items: 1 }
    ]
  },
  {
    id: "MiniMax-Hailuo-2.3-Fast",
    type: "video",
    parameters: {
      aspect_ratio: { enum: ["16:9", "9:16", "1:1"], default: "16:9" },
      resolution: { enum: ["768P", "1080P"], default: "768P" },
      duration: { enum: [6, 10], default: 6 }
    },
    references: [
      { role: "first_frame", type: "image", max_items: 1 }
    ]
  },
  {
    id: "MiniMax-Hailuo-02",
    type: "video",
    parameters: {
      aspect_ratio: { enum: ["16:9", "9:16", "1:1"], default: "16:9" },
      resolution: { enum: ["512P", "768P", "1080P"], default: "768P" },
      duration: { enum: [6, 10], default: 6 }
    },
    references: [
      { role: "first_frame", type: "image", max_items: 1 },
      { role: "last_frame", type: "image", max_items: 1 }
    ]
  },
  {
    id: "T2V-01",
    type: "video",
    parameters: {
      aspect_ratio: { enum: ["16:9"], default: "16:9" },
      resolution: { enum: ["720P"], default: "720P" },
      duration: { enum: [6], default: 6 }
    },
    references: []
  },
  {
    id: "I2V-01",
    type: "video",
    parameters: {
      aspect_ratio: { enum: ["16:9"], default: "16:9" },
      resolution: { enum: ["720P"], default: "720P" },
      duration: { enum: [6], default: 6 }
    },
    references: [{ role: "first_frame", type: "image", max_items: 1 }]
  }
];
function minimaxCatalog(channel) {
  const custom = Array.isArray(channel.models) && channel.models.length > 0 ? channel.models : null;
  const builtins = [...MINIMAX_IMAGE_MODELS, ...MINIMAX_H3_IMAGE_MODELS, ...MINIMAX_VIDEO_MODELS, ...MINIMAX_H3_VIDEO_MODELS].map((m) => ({
    id: m.id,
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    type: m.type,
    provider: "minimax",
    sync: m.type === "image",
    supportsCancel: false,
    parameters: m.parameters,
    references: m.references,
    providerOptions: null
  }));
  if (!custom) return builtins;
  const existingIds = new Set(builtins.map((b) => b.id));
  const extra = custom.filter((id) => !existingIds.has(id)).map((id) => ({
    id,
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    type: /hailuo|t2v|i2v|s2v|video/i.test(id) ? "video" : "image",
    provider: "minimax",
    sync: !/hailuo|t2v|i2v|s2v|video/i.test(id),
    supportsCancel: false,
    parameters: {},
    references: [],
    providerOptions: null
  }));
  return [...builtins, ...extra];
}
function assertBaseResp(data, action) {
  const code = data?.base_resp?.status_code;
  if (typeof code === "number" && code !== 0) {
    const msg = data?.base_resp?.status_msg || `status_code ${code}`;
    throw Object.assign(new Error(`MiniMax ${action} 失败 (${code}): ${msg}`), { code: String(code) });
  }
}
function mapVideoStatus(rawStatus) {
  switch (rawStatus) {
    case "Preparing":
    case "Queueing":
      return "queued";
    case "Processing":
      return "running";
    case "Success":
      return "succeeded";
    case "Fail":
      return "failed";
    default:
      return "running";
  }
}
async function probeMiniMaxConnection(channel, signal) {
  const data = await request(channel, "/v1/files/list?purpose=video_generation", {
    signal,
    timeoutMs: channel.timeoutMs ?? 15e3
  });
  const status = data?.base_resp?.status_code;
  if (typeof status === "number" && status !== 0) {
    const reason = data.base_resp.status_msg || "请检查 API Key";
    throw Object.assign(new Error(redact(`MiniMax 鉴权失败 (${status}): ${reason}`, channel.apiKey)), { code: String(status) });
  }
  return {
    provider: channel.provider || "minimax",
    models: minimaxCatalog(channel).map((model) => ({ id: model.id, type: model.type }))
  };
}
function createMiniMaxDriver({
  request: request3,
  settle,
  localTasks
}) {
  const H3_IMAGE_RE = /^MiniMax-H3-Image/;
  const H3_VIDEO_RE = /^MiniMax-H3(-|$)/;
  function normalizeArea(value) {
    const raw = typeof value === "string" ? value.trim().toUpperCase() : "";
    return ["1K", "2K", "4K"].includes(raw) ? raw : "";
  }
  async function generateH3Image(channel, input, prepared) {
    const refs = (prepared.references || []).filter((r) => typeof r.url === "string" && r.url);
    if (refs.length > 16) throw new Error("MiniMax H3 图片编辑最多支持 16 张参考图");
    const body = compact({
      model: input.model,
      prompt: input.prompt,
      n: Number.isFinite(input.n) ? input.n : 1,
      size: "auto",
      aspect_ratio: input.aspect_ratio,
      area: normalizeArea(input.resolution),
      response_format: "url",
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0
    });
    if (refs.length > 0) body.images = refs.map((r) => ({ image_url: r.url }));
    await input.onDispatch?.();
    const data = await request3(channel, refs.length > 0 ? "/v1/images/edits" : "/v1/images/generations", {
      method: "POST",
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 6e5
    });
    const outputFormat = typeof data?.output_format === "string" ? data.output_format : "jpeg";
    const mime = outputFormat === "png" ? "image/png" : outputFormat === "webp" ? "image/webp" : "image/jpeg";
    const artifacts = [];
    const warnings = [];
    const items = Array.isArray(data?.data) ? data.data : [];
    items.forEach((item, index) => {
      if (item?.error) {
        warnings.push({
          index,
          code: item.error.code === void 0 ? "image_failed" : String(item.error.code),
          message: typeof item.error.message === "string" ? item.error.message : "图片生成失败"
        });
        return;
      }
      if (typeof item?.url === "string" && item.url) {
        artifacts.push({ index, kind: "image", mime_type: mime, state: "available", url: item.url, url_type: "upstream", expires_at: null });
        return;
      }
      if (typeof item?.b64_json === "string" && item.b64_json) {
        artifacts.push({ index, kind: "image", mime_type: mime, state: "available", url: `data:${mime};base64,${item.b64_json}`, url_type: "inline", expires_at: null });
      }
    });
    if (artifacts.length === 0) {
      const first = warnings[0];
      throw Object.assign(
        new Error(`MiniMax 图片生成全部失败${first ? ` (${first.code}): ${first.message}` : ""}`),
        { code: first?.code ? String(first.code) : void 0 }
      );
    }
    const taskId = `mm_img_${data?.request_id || randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const now = Math.floor(Date.now() / 1e3);
    const task = {
      id: taskId,
      object: "media.task",
      model: input.model,
      type: "image",
      status: "succeeded",
      progress: 100,
      created_at: now,
      finished_at: now,
      artifacts,
      error: null,
      billing: null,
      request_id: data?.request_id || null,
      channel_id: channel.id,
      ...warnings.length > 0 ? { warnings } : {},
      ...(prepared.inlined || 0) > 0 ? { inlined: prepared.inlined } : {}
    };
    localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(task);
    return task;
  }
  async function generateImage(channel, input) {
    const modelId = input.model || "image-01";
    if (H3_IMAGE_RE.test(modelId)) {
      const prepared2 = await inlineReferences(toReferences(input.references), input.signal);
      return generateH3Image(channel, { ...input, model: modelId }, prepared2);
    }
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
    const subjectRef = prepared.references?.find((r) => r.url);
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      aspect_ratio: input.aspect_ratio,
      n: Number.isFinite(input.n) ? input.n : 1,
      response_format: "url",
      prompt_optimizer: true,
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0,
      subject_reference: subjectRef?.url ? [{ type: "character", image_file: subjectRef.url }] : void 0
    });
    await input.onDispatch?.();
    const data = await request3(channel, "/v1/image_generation", {
      method: "POST",
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 12e4
    });
    assertBaseResp(data, "image_generation");
    const urls = Array.isArray(data?.data?.image_urls) ? data.data.image_urls : Array.isArray(data?.data) ? data.data.map((d) => d?.url).filter(Boolean) : [];
    const b64s = Array.isArray(data?.data?.image_base64) ? data.data.image_base64 : [];
    const artifacts = [];
    urls.forEach((url, index) => {
      if (typeof url === "string" && url) {
        artifacts.push({
          index,
          kind: "image",
          mime_type: "image/jpeg",
          state: "available",
          url,
          url_type: "upstream",
          expires_at: null
        });
      }
    });
    if (artifacts.length === 0 && b64s.length > 0) {
      b64s.forEach((b64, index) => {
        if (typeof b64 === "string" && b64) {
          artifacts.push({
            index,
            kind: "image",
            mime_type: "image/png",
            state: "available",
            url: `data:image/png;base64,${b64}`,
            url_type: "inline",
            expires_at: null
          });
        }
      });
    }
    if (artifacts.length === 0) throw new Error("MiniMax image_generation 未返回图片结果");
    const taskId = `mm_img_${data?.id || randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const now = Math.floor(Date.now() / 1e3);
    const task = {
      id: taskId,
      object: "media.task",
      model: modelId,
      type: "image",
      status: "succeeded",
      progress: 100,
      created_at: now,
      finished_at: now,
      artifacts,
      error: null,
      billing: null,
      request_id: data?.id || null,
      channel_id: channel.id,
      ...prepared.inlined > 0 ? { inlined: prepared.inlined } : {}
    };
    localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(task);
    return task;
  }
  function videoTaskFromQuery(data, channel, taskId, options) {
    const status = options.status;
    const artifacts = [];
    if (status === "succeeded" && typeof options.url === "string" && options.url) {
      artifacts.push({
        index: 0,
        kind: "video",
        mime_type: "video/mp4",
        state: "available",
        url: options.url,
        url_type: "upstream",
        expires_at: null
      });
    }
    return {
      id: String(data?.task_id || data?.task?.id || data?.id || taskId),
      object: "media.task",
      model: options.model || data?.model || "MiniMax-Hailuo-2.3",
      type: "video",
      status,
      progress: status === "succeeded" ? 100 : status === "running" ? 50 : 10,
      created_at: Number(data?.created_at) || Math.floor(Date.now() / 1e3),
      finished_at: status === "succeeded" || status === "failed" ? Math.floor(Date.now() / 1e3) : null,
      artifacts,
      error: options.error && status === "failed" ? { code: String(options.error.code || "failed"), message: String(options.error.message || "MiniMax 视频生成失败") } : null,
      billing: null,
      request_id: String(data?.request_id || data?.task_id || data?.task?.id || taskId),
      channel_id: channel.id
    };
  }
  const VERSION_CACHE_LIMIT = 200;
  const versions = /* @__PURE__ */ new Map();
  function rememberVersion(taskId, version) {
    versions.set(taskId, version);
    if (versions.size > VERSION_CACHE_LIMIT) {
      const oldest = versions.keys().next().value;
      if (oldest !== void 0) versions.delete(oldest);
    }
  }
  async function queryVideoV2Task(channel, taskId, signal) {
    const data = await request3(channel, `/v2/query/video_generation/${encodeURIComponent(taskId)}`, {
      method: "GET",
      signal
    });
    const baseResp = data?.base_resp;
    if (baseResp && typeof baseResp.status_code === "number" && baseResp.status_code !== 0) {
      return videoTaskFromQuery(data?.task || data || {}, channel, taskId, {
        status: "failed",
        error: { code: baseResp.status_code, message: baseResp.status_msg || `status_code ${baseResp.status_code}` }
      });
    }
    const task = data?.task || data || {};
    const rawStatus = String(task.status || "queued");
    const status = ["queued", "running", "succeeded", "failed", "cancelled"].includes(rawStatus) ? rawStatus : mapVideoStatus(rawStatus);
    return videoTaskFromQuery(task, channel, taskId, {
      model: typeof task.model === "string" ? task.model : void 0,
      status,
      url: task.content?.url,
      error: task.error
    });
  }
  async function queryVideoV1Task(channel, taskId, signal) {
    const data = await request3(channel, `/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`, {
      method: "GET",
      signal
    });
    assertBaseResp(data, "query/video_generation");
    const status = mapVideoStatus(String(data?.status || "Processing"));
    let url;
    if (status === "succeeded" && data?.file_id) {
      const fileData = await request3(channel, `/v1/files/retrieve?file_id=${encodeURIComponent(String(data.file_id))}`, {
        method: "GET",
        signal
      });
      assertBaseResp(fileData, "files/retrieve");
      url = typeof fileData?.file?.download_url === "string" ? fileData.file.download_url : void 0;
    }
    return videoTaskFromQuery(data, channel, taskId, {
      status,
      url,
      error: { code: data?.base_resp?.status_code, message: data?.base_resp?.status_msg }
    });
  }
  async function queryVideoTask(channel, taskId, signal) {
    const knownModel = localTasks.get(taskId)?.task?.model;
    if (typeof knownModel === "string") {
      const version = H3_VIDEO_RE.test(knownModel) ? "v2" : "v1";
      rememberVersion(taskId, version);
      return version === "v2" ? queryVideoV2Task(channel, taskId, signal) : queryVideoV1Task(channel, taskId, signal);
    }
    const cached = versions.get(taskId);
    if (cached) {
      return cached === "v2" ? queryVideoV2Task(channel, taskId, signal) : queryVideoV1Task(channel, taskId, signal);
    }
    try {
      const task = await queryVideoV2Task(channel, taskId, signal);
      rememberVersion(taskId, "v2");
      return task;
    } catch (error) {
      signal?.throwIfAborted();
      void error;
      const task = await queryVideoV1Task(channel, taskId, signal);
      rememberVersion(taskId, "v1");
      return task;
    }
  }
  function h3VideoContent(input, refs) {
    const text = typeof input.prompt === "string" ? input.prompt.trim() : "";
    if (!text) throw new Error("MiniMax H3 视频需要非空 prompt");
    const first = refs.find((r) => r.role === "first_frame" && r.url)?.url;
    const last = refs.find((r) => r.role === "last_frame" && r.url)?.url;
    const referenceImages = refs.filter((r) => r.role === "reference" && r.url);
    if (referenceImages.length > 0 && (first || last)) {
      throw new Error("图生视频与多模态参考生视频不能混用，请移除参考图或首尾帧");
    }
    if (referenceImages.length > 9) throw new Error("MiniMax H3 参考图最多 9 张");
    const content2 = [{ type: "text", text }];
    if (first) content2.push({ type: "image_url", image_url: { url: first }, role: "first_frame" });
    if (last) content2.push({ type: "image_url", image_url: { url: last }, role: "last_frame" });
    for (const ref of referenceImages) {
      content2.push({ type: "image_url", image_url: { url: ref.url }, role: "reference_image" });
    }
    return content2;
  }
  async function generateH3Video(channel, input, prepared, refs) {
    const body = compact({
      model: input.model,
      content: h3VideoContent(input, refs),
      resolution: typeof input.resolution === "string" ? input.resolution.toUpperCase() : "768P",
      duration: Number.isFinite(input.duration) ? input.duration : 5,
      ratio: typeof input.aspect_ratio === "string" && input.aspect_ratio !== "adaptive" ? input.aspect_ratio : "16:9",
      generate_audio: typeof input.generateAudio === "boolean" ? input.generateAudio : void 0,
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0
    });
    await input.onDispatch?.();
    const data = await request3(channel, "/v2/video_generation", {
      method: "POST",
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    const taskId = String(data?.task_id || data?.task?.id || "");
    if (!taskId) throw new Error("MiniMax H3 video_generation 未返回 task_id");
    const initialTask = {
      id: taskId,
      object: "media.task",
      model: input.model,
      type: "video",
      status: "queued",
      progress: 5,
      created_at: Math.floor(Date.now() / 1e3),
      finished_at: null,
      artifacts: [],
      error: null,
      billing: null,
      request_id: taskId,
      channel_id: channel.id,
      ...(prepared.inlined || 0) > 0 ? { inlined: prepared.inlined } : {}
    };
    localTasks.set(taskId, { task: initialTask, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(initialTask);
    return settle(initialTask, input.waitSeconds ?? 0, channel, input.signal);
  }
  async function generateVideo(channel, input) {
    const modelId = input.model || "MiniMax-Hailuo-2.3";
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
    const refs = prepared.references || [];
    if (H3_VIDEO_RE.test(modelId)) {
      return generateH3Video(channel, { ...input, model: modelId }, prepared, refs);
    }
    const firstFrame = refs.find((r) => r.role === "first_frame")?.url;
    const lastFrame = refs.find((r) => r.role === "last_frame")?.url;
    const subjectRef = refs.find((r) => r.role === "reference")?.url;
    const rawRes = typeof input.resolution === "string" ? input.resolution.toUpperCase() : void 0;
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      duration: Number.isFinite(input.duration) ? input.duration : 6,
      resolution: rawRes,
      first_frame_image: firstFrame,
      last_frame_image: lastFrame,
      subject_reference: subjectRef ? [{ type: "character", image_file: subjectRef }] : void 0,
      prompt_optimizer: true
    });
    await input.onDispatch?.();
    const data = await request3(channel, "/v1/video_generation", {
      method: "POST",
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    assertBaseResp(data, "video_generation");
    const taskId = String(data?.task_id || "");
    if (!taskId) throw new Error("MiniMax video_generation 未返回 task_id");
    const initialTask = {
      id: taskId,
      object: "media.task",
      model: modelId,
      type: "video",
      status: "queued",
      progress: 5,
      created_at: Math.floor(Date.now() / 1e3),
      finished_at: null,
      artifacts: [],
      error: null,
      billing: null,
      request_id: taskId,
      channel_id: channel.id,
      ...prepared.inlined > 0 ? { inlined: prepared.inlined } : {}
    };
    localTasks.set(taskId, { task: initialTask, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(initialTask);
    return settle(initialTask, input.waitSeconds ?? 0, channel, input.signal);
  }
  return { generateImage, generateVideo, queryVideoTask };
}

// src/host/creator_api_sdk/providers/metaso.ts
import { randomUUID as randomUUID2 } from "node:crypto";

// src/host/creator_api_sdk/core/tasks.ts
var PENDING_STATUSES = /* @__PURE__ */ new Set(["queued", "running", "reconciling"]);
function normalizeStatus(value) {
  const status = String(value || "").toLowerCase();
  if (["queued", "submitted", "created", "preparing", "pending", "queueing", "accepted"].includes(status)) return "queued";
  if (["running", "processing", "reconciling"].includes(status)) return "running";
  if (["success", "succeeded", "completed"].includes(status)) return "succeeded";
  if (["fail", "failed", "error"].includes(status)) return "failed";
  if (["cancelled", "canceled", "deleted"].includes(status)) return "cancelled";
  return "running";
}
function createTask({
  id,
  provider,
  channelId,
  model,
  type,
  status = "queued",
  artifacts = [],
  error = null,
  requestId = null,
  rawStatus
}) {
  const now = Math.floor(Date.now() / 1e3);
  return {
    id,
    object: "media.task",
    provider,
    model,
    type,
    status,
    progress: status === "succeeded" ? 100 : status === "running" ? 50 : status === "queued" ? 5 : 100,
    created_at: now,
    started_at: now,
    finished_at: ["succeeded", "failed", "cancelled"].includes(status) ? now : null,
    artifacts,
    error,
    billing: null,
    request_id: requestId || id,
    channel_id: channelId,
    ...rawStatus ? { raw_status: rawStatus } : {}
  };
}
function artifactFromUrl({
  index = 0,
  kind,
  url,
  mimeType,
  fileId,
  filename
}) {
  return {
    index,
    kind,
    mime_type: mimeType || (kind === "video" ? "video/mp4" : "image/png"),
    state: "available",
    url,
    url_type: url.startsWith("data:") ? "inline" : "upstream",
    expires_at: null,
    ...fileId ? { file_id: fileId } : {},
    ...filename ? { filename } : {}
  };
}
function dataArtifact(data, kind, mimeType, index = 0) {
  const url = data.startsWith("data:") ? data : `data:${mimeType};base64,${data}`;
  return artifactFromUrl({ index, kind, url, mimeType });
}
function requireTaskId(data, provider) {
  const id = String(data?.task_id || data?.task?.id || data?.id || "");
  if (!id) throw new Error(`${provider} 未返回任务 ID`);
  return id;
}
function taskError(data, fallback) {
  const error = data?.error || data?.task?.error || {};
  return {
    code: String(error.code || data?.code || data?.error_code || "generation_failed"),
    message: String(error.message || data?.error_message || data?.message || fallback)
  };
}

// src/host/creator_api_sdk/providers/helpers.ts
function modelDefinition(channel, definition) {
  return {
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    provider: channel.provider || channel.driver,
    sync: definition.type === "image",
    supportsCancel: false,
    parameters: {},
    references: [],
    providerOptions: null,
    ...definition
  };
}
function catalogFrom(channel, definitions) {
  const allowed = new Set(channel.models);
  return definitions.filter((definition) => allowed.size === 0 || allowed.has(definition.id)).map((definition) => modelDefinition(channel, definition));
}
async function prepareReferences(input) {
  return inlineReferences(toReferences(input.references), input.signal);
}
function referenceUrls(references, role) {
  return (references || []).filter((reference) => reference.url && (!role || reference.role === role));
}
async function acceptTask({
  task,
  input,
  channel,
  localTasks
}) {
  localTasks.set(task.id, { task, channelId: channel.id, at: Date.now() });
  await input.onAccepted?.(task);
  return task;
}
function completedTask({
  id,
  channel,
  model,
  type,
  artifacts,
  requestId,
  warnings
}) {
  return createTask({
    id,
    provider: channel.provider || channel.driver,
    channelId: channel.id,
    model,
    type,
    status: "succeeded",
    artifacts,
    requestId,
    ...warnings && warnings.length > 0 ? { warnings } : {}
  });
}
function acceptedTask({
  id,
  channel,
  model,
  type
}) {
  return createTask({ id, provider: channel.provider || channel.driver, channelId: channel.id, model, type, status: "queued" });
}
function urlsToArtifacts(items, kind, mimeType) {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item, index) => {
    const url = typeof item === "string" ? item : item?.url || item?.image || item?.video_url;
    if (typeof url !== "string" || !url) return [];
    return [{
      index,
      kind,
      mime_type: mimeType || (kind === "video" ? "video/mp4" : "image/png"),
      state: "available",
      url,
      url_type: "upstream",
      expires_at: null
    }];
  });
}

// src/host/creator_api_sdk/providers/metaso.ts
var VIDEO_REFERENCES = [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 9 }];
var DEFINITIONS = [
  { id: "MiniMax-H3-Image", type: "image", sync: false, parameters: { size: { default: "2560x1440" }, output_format: { enum: ["jpeg", "png", "webp"], default: "jpeg" }, enhance_prompt: { default: true } }, references: [{ role: "reference", type: "image", max_items: 3 }] },
  { id: "MiniMax-H3", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "512p", "768P", "1080p", "2K"], default: "768P" }, duration: { minimum: 4, maximum: 30, default: 5 }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" }, generate_audio: { default: true } }, references: VIDEO_REFERENCES },
  { id: "happywan", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p"], default: "720p" }, duration: { minimum: 2, maximum: 45, default: 5 }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 50 }] },
  { id: "seedance-2.0-mini", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: "seedance-2.0-fast", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: "seedance-2.0", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p", "4k"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: "seedance-2.5", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p"], default: "720p" }, duration: { minimum: 4, maximum: 30, default: 5 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 30 }] }
];
function content(input, references) {
  const rows = [{ type: "text", text: input.prompt }];
  for (const reference of references) {
    if (reference.type === "video") rows.push({ type: "video_url", video_url: { url: reference.url }, role: "reference_video" });
    else if (reference.type === "audio") rows.push({ type: "audio_url", audio_url: { url: reference.url }, role: "reference_audio" });
    else rows.push({ type: "image_url", image_url: { url: reference.url }, role: reference.role || "reference_image" });
  }
  return rows;
}
async function listRemoteModels(channel, signal) {
  const data = await request(channel, "/api/minimax/v1/models", {
    signal,
    timeoutMs: channel.timeoutMs ?? 2e4
  });
  return (Array.isArray(data?.data) ? data.data : []).map((row) => ({
    id: String(row?.id || ""),
    type: /image/i.test(String(row?.id || "")) ? "image" : "video"
  })).filter((row) => row.id);
}
function createMetasoAdapter(localTasks) {
  const submissions = /* @__PURE__ */ new Map();
  function idempotency(input, body) {
    const key = input.idempotencyKey || randomUUID2();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
      throw new Error("Metaso Idempotency-Key 必须是 UUID");
    }
    const fingerprint = JSON.stringify(body);
    const previous = submissions.get(key);
    if (previous && previous !== fingerprint) throw new Error("同一 Metaso Idempotency-Key 不能用于不同参数");
    submissions.set(key, fingerprint);
    return key;
  }
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    discoverModels: (channel, signal) => listRemoteModels(channel, signal),
    async probeConnection(channel, signal) {
      return { provider: "metaso", models: await listRemoteModels(channel, signal) };
    },
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 3) throw new Error("Metaso 图片最多支持 3 张参考图");
      const body = {
        model: input.model,
        prompt: input.prompt,
        size: input.size || "2560x1440",
        output_format: input.providerOptions?.output_format || "jpeg",
        ...references.length > 0 ? { images: references.map((ref) => ({ image_url: ref.url })) } : {},
        ...typeof input.providerOptions?.enhance_prompt === "boolean" ? { enhance_prompt: input.providerOptions.enhance_prompt } : {}
      };
      const key = idempotency(input, body);
      await input.onDispatch?.();
      const data = await request(channel, "/api/minimax/v2/image_generation", { method: "POST", body, idempotencyKey: key, signal: input.signal });
      const task = acceptedTask({ id: requireTaskId(data, "Metaso 图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const happywan = input.model === "happywan" || input.model === "happywan-prime";
      const body = {
        model: input.model,
        content: content(input, references),
        resolution: input.resolution || (happywan ? "720p" : "768P"),
        duration: input.duration || 5,
        ratio: input.aspect_ratio || (references.length > 0 ? "adaptive" : "16:9"),
        ...input.model === "MiniMax-H3" && typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {},
        ...happywan ? { model_parameters: { ...typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {}, ...input.seed !== void 0 ? { seed: input.seed } : {} } } : {},
        ...input.providerOptions?.fast_mode !== void 0 && input.model === "MiniMax-H3" ? { fast_mode: Boolean(input.providerOptions.fast_mode) } : {}
      };
      const key = idempotency(input, body);
      await input.onDispatch?.();
      const data = await request(channel, "/api/minimax/v2/video_generation", { method: "POST", body, idempotencyKey: key, signal: input.signal });
      const task = acceptedTask({ id: requireTaskId(data, "Metaso 视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const type = options.type || "video";
      const path = type === "image" ? `/api/minimax/v2/query/image_generation/${encodeURIComponent(taskId)}` : `/api/minimax/v2/query/video_generation/${encodeURIComponent(taskId)}`;
      const data = await request(channel, path, { signal: options.signal, retries: 2 });
      const raw = data?.task || data || {};
      const status = normalizeStatus(raw.status);
      const content2 = raw.content || {};
      const artifacts = status === "succeeded" ? urlsToArtifacts([content2.url], type).map((artifact) => ({
        ...artifact,
        ...content2.file_id ? { file_id: String(content2.file_id) } : {},
        ...content2.filename ? { filename: String(content2.filename) } : {}
      })) : [];
      return createTask({
        id: taskId,
        provider: "metaso",
        channelId: channel.id,
        model: options.model || raw.model || "",
        type,
        status,
        artifacts,
        error: status === "failed" ? taskError(raw, "Metaso 任务生成失败") : null,
        requestId: raw.id || taskId,
        rawStatus: raw.status
      });
    },
    async cancelTask(channel, taskId, options = {}) {
      if (options.type === "image") throw new Error("Metaso 图片任务未提供已核实的远端取消接口");
      const data = await request(channel, `/api/minimax/v2/video_generation/${encodeURIComponent(taskId)}`, { method: "DELETE", signal: options.signal });
      return createTask({
        id: taskId,
        provider: "metaso",
        channelId: channel.id,
        model: options.model || "",
        type: "video",
        status: "cancelled",
        requestId: data?.task_id || taskId,
        rawStatus: data?.status || "cancelled"
      });
    }
  };
}

// src/host/creator_api_sdk/providers/volcengine.ts
var DEFINITIONS2 = [
  { id: "doubao-seedream-5-5-261028", type: "image", parameters: { size: { default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "doubao-seedream-5-0-pro-260628", type: "image", parameters: { size: { default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "doubao-seedream-5-0-flash-260915", type: "image", parameters: { size: { default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "doubao-seedream-4-0-260415", type: "image", parameters: { size: { default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "doubao-seedance-2-5-260628", type: "video", sync: false, parameters: { resolution: { enum: ["480p", "720p", "1080p", "4K"], default: "720p" }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" }, duration: { minimum: 4, maximum: 30, default: 5 }, generate_audio: { default: true } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 30 }] },
  { id: "doubao-seedance-2-5-flash-261115", type: "video", sync: false, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 30, default: 5 } } },
  { id: "doubao-seedance-2-0-260128", type: "video", sync: false, parameters: { resolution: { enum: ["480p", "720p", "1080p", "4K"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } } },
  { id: "doubao-seedance-2-0-fast-260128", type: "video", sync: false, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } } },
  { id: "doubao-seedance-2-0-mini-260615", type: "video", sync: false, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 } } }
];
function videoContent(input, references) {
  const content2 = [{ type: "text", text: input.prompt }];
  for (const reference of references) {
    if (!reference.url) continue;
    if (reference.type === "video") content2.push({ type: "video_url", video_url: { url: reference.url }, role: "reference_video" });
    else if (reference.type === "audio") content2.push({ type: "audio_url", audio_url: { url: reference.url }, role: "reference_audio" });
    else content2.push({ type: "image_url", image_url: { url: reference.url }, role: reference.role || "reference_image" });
  }
  return content2;
}
function createVolcengineAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS2),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, "/images/generations", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...references.length > 0 ? { image: references.map((ref) => ref.url) } : {},
          size: input.size || input.resolution || "2K",
          response_format: "url",
          ...input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {},
          ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("火山方舟未返回图片");
      const task = completedTask({ id: requireTaskId(data, "火山方舟图片"), channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, "/contents/generations/tasks", {
        method: "POST",
        body: {
          model: input.model,
          content: videoContent(input, referenceUrls(prepared.references)),
          resolution: input.resolution || "720p",
          ratio: input.aspect_ratio || "adaptive",
          duration: input.duration || 5,
          ...typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {},
          ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "火山方舟视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/contents/generations/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === "succeeded" ? urlsToArtifacts([data?.content?.video_url], "video") : [];
      return createTask({
        id: taskId,
        provider: "volcengine",
        channelId: channel.id,
        model: options.model || data?.model || "",
        type: "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(data, "火山方舟视频生成失败") : null,
        requestId: data?.id || taskId,
        rawStatus: data?.status
      });
    }
  };
}

// src/host/creator_api_sdk/providers/aliyun.ts
var DEFINITIONS3 = [
  { id: "qwen-image-3.0-pro", type: "image", parameters: { size: { default: "1024*1024" }, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: "reference", type: "image", max_items: 3 }] },
  { id: "qwen-image-3.0", type: "image", parameters: { size: { default: "1024*1024" }, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: "reference", type: "image", max_items: 3 }] },
  { id: "wan3.0-video", type: "video", sync: false, parameters: { resolution: { enum: ["480P", "720P", "1080P"], default: "720P" }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" }, duration: { minimum: 2, maximum: 30, default: 5 }, audio: { default: true } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 20 }] },
  { id: "happywan", type: "video", sync: false, parameters: { resolution: { enum: ["480P", "720P", "1080P"], default: "720P" }, duration: { minimum: 2, maximum: 45, default: 5 }, audio: { default: true } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 50 }] },
  { id: "happywan-prime", type: "video", sync: false, parameters: { resolution: { enum: ["480P", "720P", "1080P"], default: "720P" }, duration: { minimum: 2, maximum: 45, default: 5 } } }
];
function createAliyunAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS3),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, "/services/aigc/multimodal-generation/generation", {
        method: "POST",
        body: {
          model: input.model,
          input: { messages: [{ role: "user", content: [{ text: input.prompt }, ...references.map((ref) => ({ image: ref.url }))] }] },
          parameters: {
            size: input.size || "1024*1024",
            n: input.n || 1,
            ...typeof input.providerOptions?.prompt_extend === "boolean" ? { prompt_extend: input.providerOptions.prompt_extend } : {},
            ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
          }
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const content2 = data?.output?.choices?.flatMap((choice) => choice?.message?.content || []) || [];
      const artifacts = urlsToArtifacts(content2, "image");
      if (artifacts.length === 0) throw new Error("阿里云百炼未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const media = referenceUrls(prepared.references).map((ref) => ({
        type: ref.type === "video" ? "reference_video" : ref.type === "audio" ? "reference_audio" : ref.role || "reference_image",
        url: ref.url
      }));
      await input.onDispatch?.();
      const data = await request(channel, "/services/aigc/video-generation/video-synthesis", {
        method: "POST",
        headers: { "X-DashScope-Async": "enable" },
        body: {
          model: input.model,
          input: { prompt: input.prompt, ...media.length > 0 ? { media } : {} },
          parameters: {
            resolution: input.resolution || "720P",
            ratio: input.aspect_ratio || "adaptive",
            duration: input.duration || 5,
            ...typeof input.generateAudio === "boolean" ? { audio: input.generateAudio } : {},
            ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
          }
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data?.output || data, "阿里云视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const output = data?.output || data || {};
      const status = normalizeStatus(output.task_status || data?.task_status);
      const url = output.video_url || output.results?.video_url || output.videos?.[0]?.url;
      const artifacts = status === "succeeded" ? urlsToArtifacts([url], "video") : [];
      return createTask({
        id: taskId,
        provider: "aliyun",
        channelId: channel.id,
        model: options.model || output.model || "",
        type: options.type || "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(output, "阿里云视频生成失败") : null,
        requestId: data?.request_id || output.task_id || taskId,
        rawStatus: output.task_status
      });
    }
  };
}

// src/host/creator_api_sdk/providers/kling.ts
var DEFINITIONS4 = [
  { id: "kling-4.0", type: "image", sync: false, parameters: { resolution: { enum: ["2k", "4k", "8k"], default: "2k" }, aspect_ratio: { enum: ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"], default: "1:1" }, n: { minimum: 1, maximum: 9, default: 1 }, result_type: { enum: ["single", "series"], default: "single" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "kling-4.0", type: "video", sync: false, parameters: { resolution: { enum: ["720p", "1080p", "4k"], default: "1080p" }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" }, duration: { minimum: 3, maximum: 30, default: 5 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 10 }] }
];
function contents(input, references) {
  const rows = [{ type: "prompt", text: input.prompt }];
  for (const reference of references) {
    const role = reference.role === "first_frame" ? "first_frame" : reference.role === "last_frame" ? "last_frame" : reference.type === "video" ? "feature_video" : "refer_image";
    rows.push({ type: role, url: reference.url });
  }
  return rows;
}
function createKlingAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS4),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, "/image-generation/kling-4.0", {
        method: "POST",
        body: {
          contents: contents(input, referenceUrls(prepared.references)),
          settings: {
            result_type: input.providerOptions?.result_type || "single",
            n: input.n || 1,
            resolution: input.resolution || "2k",
            aspect_ratio: input.aspect_ratio || "1:1"
          }
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "可灵图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, "/omni-video/kling-4.0", {
        method: "POST",
        body: {
          contents: contents(input, referenceUrls(prepared.references)),
          settings: {
            resolution: input.resolution || "1080p",
            aspect_ratio: input.aspect_ratio || "adaptive",
            duration: input.duration || 5,
            ...input.providerOptions?.audio ? { audio: input.providerOptions.audio } : {}
          }
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "可灵视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks?task_ids=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const raw = data?.task || data?.tasks?.[0] || data?.data?.[0] || data?.data || data || {};
      const status = normalizeStatus(raw.status || raw.state);
      const result = raw.result || raw.content || {};
      const items = options.type === "image" ? result.images || result.image || raw.images || result.url : result.videos || result.video || raw.videos || result.url;
      const artifacts = status === "succeeded" ? urlsToArtifacts(Array.isArray(items) ? items : [items], options.type || "video") : [];
      return createTask({
        id: taskId,
        provider: "kling",
        channelId: channel.id,
        model: options.model || raw.model || "",
        type: options.type || "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(raw, "可灵任务生成失败") : null,
        requestId: raw.task_id || raw.id || taskId,
        rawStatus: raw.status || raw.state
      });
    }
  };
}

// src/host/creator_api_sdk/providers/zhipu.ts
var DEFINITIONS5 = [
  { id: "glm-image", type: "image", parameters: { size: { default: "1024x1024" }, quality: { enum: ["standard", "hd"], default: "standard" } } },
  { id: "cogview-4-250304", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogview-4", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogview-3-flash", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogvideox-3", type: "video", sync: false, parameters: { size: { enum: ["1280x720", "1920x1080", "3840x2160"], default: "1920x1080" }, fps: { enum: [30, 60], default: 30 }, with_audio: { default: true } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }] },
  { id: "cogvideox-2", type: "video", sync: false, parameters: { size: { default: "1920x1080" } } },
  { id: "cogvideox-flash", type: "video", sync: false, parameters: { size: { default: "1280x720" } } },
  { id: "viduq1-text", type: "video", sync: false, parameters: {} },
  { id: "viduq1-image", type: "video", sync: false, parameters: {}, references: [{ role: "first_frame", type: "image", max_items: 1 }] },
  { id: "vidu2-image", type: "video", sync: false, parameters: {}, references: [{ role: "first_frame", type: "image", max_items: 1 }] },
  { id: "viduq1-start-end", type: "video", sync: false, parameters: {}, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }] },
  { id: "vidu2-start-end", type: "video", sync: false, parameters: {}, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }] },
  { id: "vidu2-reference", type: "video", sync: false, parameters: {}, references: [{ role: "reference", type: "image", max_items: 7 }] }
];
function createZhipuAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS5),
    async generateImage(channel, input) {
      await input.onDispatch?.();
      const data = await request(channel, "/paas/v4/images/generations", {
        method: "POST",
        body: { model: input.model, prompt: input.prompt, ...input.size ? { size: input.size } : {}, ...input.quality ? { quality: input.quality } : {} },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("智谱未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, "first_frame")[0]?.url;
      const last = referenceUrls(prepared.references, "last_frame")[0]?.url;
      const frames = [first, last].filter(Boolean);
      await input.onDispatch?.();
      const data = await request(channel, "/paas/v4/videos/generations", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...frames.length > 0 ? { image_url: frames.length === 1 ? frames[0] : frames } : {},
          ...input.quality ? { quality: input.quality } : {},
          ...input.size || input.resolution ? { size: input.size || input.resolution } : {},
          ...input.fps ? { fps: input.fps } : {},
          ...typeof input.generateAudio === "boolean" ? { with_audio: input.generateAudio } : {}
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "智谱视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/paas/v4/async-result/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.task_status || data?.status);
      const artifacts = status === "succeeded" ? urlsToArtifacts(data?.video_result || data?.data, options.type || "video") : [];
      return createTask({
        id: taskId,
        provider: "zhipu",
        channelId: channel.id,
        model: options.model || data?.model || "",
        type: options.type || "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(data, "智谱任务生成失败") : null,
        requestId: data?.request_id || data?.id || taskId,
        rawStatus: data?.task_status || data?.status
      });
    }
  };
}

// src/host/creator_api_sdk/providers/vidu.ts
var DEFINITIONS6 = [
  { id: "viduq2", type: "image", sync: false, parameters: { resolution: { enum: ["1080p", "2K", "4K"], default: "2K" }, aspect_ratio: { enum: ["16:9", "9:16", "1:1", "4:3", "3:4"], default: "16:9" } }, references: [{ role: "reference", type: "image", max_items: 7 }] },
  { id: "viduq1", type: "image", sync: false, parameters: { resolution: { enum: ["1080p"], default: "1080p" } }, references: [{ role: "reference", type: "image", max_items: 7 }] },
  { id: "viduq3-pro", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p"], default: "1080p" }, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1"], default: "adaptive" } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 7 }] },
  { id: "viduq3-turbo", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p"], default: "1080p" }, duration: { minimum: 1, maximum: 16, default: 5 } } },
  { id: "viduq4-preview", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p", "2K", "4K"], default: "1080p" }, duration: { minimum: 3, maximum: 16, default: 5 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 7 }] },
  { id: "viduq2-pro", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p"], default: "1080p" }, duration: { minimum: 1, maximum: 10, default: 5 } } },
  { id: "viduq2-turbo", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p"], default: "1080p" }, duration: { minimum: 1, maximum: 10, default: 5 } } },
  { id: "viduq1-classic", type: "video", sync: false, parameters: { resolution: { enum: ["1080p"], default: "1080p" }, duration: { enum: [5], default: 5 } } }
];
function createViduAdapter(localTasks) {
  async function getTask(channel, taskId, options = {}) {
    const data = await request(channel, `/ent/v2/tasks/${encodeURIComponent(taskId)}/creations`, { signal: options.signal, retries: 2 });
    const status = normalizeStatus(data?.state || data?.status);
    const artifacts = status === "succeeded" ? urlsToArtifacts(data?.creations, options.type || "video") : [];
    return createTask({
      id: taskId,
      provider: "vidu",
      channelId: channel.id,
      model: options.model || data?.model || "",
      type: options.type || "video",
      status,
      artifacts,
      error: status === "failed" ? taskError(data, "Vidu 任务生成失败") : null,
      requestId: data?.id || taskId,
      rawStatus: data?.state || data?.status
    });
  }
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS6),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const images = referenceUrls(prepared.references).map((ref) => ref.url);
      await input.onDispatch?.();
      const data = await request(channel, "/ent/v2/reference2image", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...images.length > 0 ? { images } : {},
          ...input.resolution ? { resolution: input.resolution } : {},
          ...input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {},
          ...input.seed !== void 0 ? { seed: input.seed } : {}
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "Vidu 图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, "first_frame")[0]?.url;
      const last = referenceUrls(prepared.references, "last_frame")[0]?.url;
      const references = referenceUrls(prepared.references, "reference").map((ref) => ref.url);
      const path = first && last ? "/ent/v2/start-end2video" : first ? "/ent/v2/img2video" : references.length > 0 ? "/ent/v2/reference2video" : "/ent/v2/text2video";
      const images = first && last ? [first, last] : first ? [first] : references;
      await input.onDispatch?.();
      const data = await request(channel, path, {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...images.length > 0 ? { images } : {},
          duration: input.duration || 5,
          ...input.resolution ? { resolution: input.resolution } : {},
          ...input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {},
          ...typeof input.generateAudio === "boolean" ? { audio: input.generateAudio } : {},
          ...input.seed !== void 0 ? { seed: input.seed } : {}
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "Vidu 视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    getTask
  };
}

// src/host/creator_api_sdk/providers/tencent.ts
var DEFINITIONS7 = [
  { id: "hy-image-v3.5-preview", type: "image", parameters: { size: { enum: ["1024x1024", "2048x2048", "4096x4096"], default: "1024x1024" } }, references: [{ role: "reference", type: "image", max_items: 4 }] },
  { id: "hy-video-v1.5", type: "video", sync: false, parameters: { resolution: { enum: ["720p"], default: "720p" }, duration: { enum: [5], default: 5 }, aspect_ratio: { enum: ["16:9", "9:16", "1:1", "4:3", "3:4"], default: "16:9" } }, references: [{ role: "first_frame", type: "image", max_items: 1 }] }
];
function createTencentAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS7),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, "/v1/wand/hunyuan-image/v35-generation", {
        method: "POST",
        body: {
          model: input.model,
          size: input.size || "1024x1024",
          messages: [{ role: "user", content: [{ type: "text", text: input.prompt }, ...references.map((ref) => ({ type: "image_url", image_url: { url: ref.url } }))] }]
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const url = data?.choices?.[0]?.delta?.image?.url || data?.choices?.[0]?.message?.image?.url || data?.data?.[0]?.url;
      const artifacts = urlsToArtifacts([url], "image");
      if (artifacts.length === 0) throw new Error("腾讯混元未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, "first_frame")[0]?.url;
      await input.onDispatch?.();
      const data = await request(channel, "/v1/wand/hunyuan-video/generation", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...first ? { image_url: first } : {},
          duration: 5,
          resolution: "720p",
          aspect_ratio: input.aspect_ratio || "16:9",
          ...input.providerOptions?.negative_prompt ? { negative_prompt: input.providerOptions.negative_prompt } : {},
          ...input.seed !== void 0 ? { seed: input.seed } : {}
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "腾讯视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/v1/wand/hunyuan-video/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === "succeeded" ? urlsToArtifacts(data?.videos, "video") : [];
      return createTask({
        id: taskId,
        provider: "tencent",
        channelId: channel.id,
        model: options.model || data?.model || "",
        type: "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(data, "腾讯视频生成失败") : null,
        requestId: data?.request_id || data?.task_id || taskId,
        rawStatus: data?.status
      });
    }
  };
}

// src/host/creator_api_sdk/providers/baidu.ts
var DEFINITIONS8 = [
  { id: "musesteamer-air-image", type: "image", parameters: { size: { enum: ["1024x1024", "1280x720", "720x1280", "1152x864", "864x1152", "1328x1328", "1664x928", "928x1664"], default: "1024x1024" } } },
  { id: "ernie-wizshot-me", type: "video", sync: false, requiresAdvancedInput: true, parameters: { scene_type: { enum: ["podcast", "film"], default: "podcast" } }, providerOptions: { personas: { required: true, type: "array" }, fragments: { required: true, type: "array" } } }
];
function createBaiduAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS8),
    async generateImage(channel, input) {
      await input.onDispatch?.();
      const data = await request(channel, "/v2/musesteamer/images/generations", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          size: input.size || "1024x1024",
          ...input.seed !== void 0 ? { seed: input.seed } : {},
          ...typeof input.providerOptions?.prompt_extend === "boolean" ? { prompt_extend: input.providerOptions.prompt_extend } : {},
          ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("百度千帆未返回图片");
      const task = completedTask({ id: requireTaskId(data, "百度图片"), channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const personas = input.providerOptions?.personas;
      const fragments = input.providerOptions?.fragments;
      if (!Array.isArray(personas) || personas.length === 0 || !Array.isArray(fragments) || fragments.length === 0) {
        throw new Error("百度 ernie-wizshot-me 需要 providerOptions.personas 与 fragments 结构化输入");
      }
      await input.onDispatch?.();
      const data = await request(channel, "/v2/mm/ernie/ernie-wizshot-me", {
        method: "POST",
        body: {
          model: input.model,
          scene_type: input.providerOptions?.scene_type || "podcast",
          personas,
          fragments
        },
        signal: input.signal
      });
      const task = acceptedTask({ id: requireTaskId(data, "百度视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/v2/mm/ernie/tasks?task_id=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === "succeeded" ? urlsToArtifacts([data?.content?.video_url], "video") : [];
      return createTask({
        id: taskId,
        provider: "baidu",
        channelId: channel.id,
        model: options.model || data?.model || "",
        type: "video",
        status,
        artifacts,
        error: status === "failed" ? taskError(data, "百度视频生成失败") : null,
        requestId: data?.request_id || data?.task_id || taskId,
        rawStatus: data?.status
      });
    }
  };
}

// src/host/creator_api_sdk/providers/google.ts
import { randomUUID as randomUUID3 } from "node:crypto";
var DEFINITIONS9 = [
  { id: "gemini-nano-banana-3", type: "image", parameters: { aspect_ratio: { enum: ["1:1", "16:9", "9:16", "4:3", "3:4"], default: "16:9" }, resolution: { enum: ["1K", "2K", "4K", "8K"], default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 6 }] },
  { id: "gemini-nano-banana-2.1", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-3.1-flash-lite-image", type: "image", parameters: { resolution: { enum: ["1K", "2K"], default: "1K" } } },
  { id: "gemini-3.1-flash-image", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-3-pro-image", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-omni-1.2-flash", type: "video", sync: false, parameters: { aspect_ratio: { enum: ["16:9", "9:16"], default: "16:9" }, resolution: { enum: ["360p", "720p", "1080p"], default: "720p" }, duration: { minimum: 3, maximum: 15, default: 10 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 6 }] }
];
function outputArtifacts(data, type) {
  const content2 = (data?.steps || []).filter((step) => step?.type === "model_output").flatMap((step) => step?.content || []);
  return content2.flatMap((item, index) => {
    if (item?.type !== type || typeof item?.data !== "string" || !item.data) return [];
    const mime = item.mime_type || (type === "video" ? "video/mp4" : "image/png");
    return [dataArtifact(item.data, type, mime, index)];
  });
}
function createGoogleAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS9),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const contents2 = references.length > 0 ? [{ type: "text", text: input.prompt }, ...references.map((ref) => {
        const url = String(ref.url || "");
        return { type: "image", data: url.startsWith("data:") ? url.split(",")[1] : void 0, url: url.startsWith("data:") ? void 0 : url };
      })] : input.prompt;
      await input.onDispatch?.();
      const data = await request(channel, "/v1beta/interactions", {
        method: "POST",
        headers: { "Api-Revision": "2026-05-20" },
        body: {
          model: input.model,
          input: contents2,
          response_format: { type: "image", aspect_ratio: input.aspect_ratio || "16:9", image_size: input.resolution || "2K" }
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const artifacts = outputArtifacts(data, "image");
      if (artifacts.length === 0) throw new Error("Google Gemini 未返回图片");
      const task = completedTask({ id: data?.id || `google_${randomUUID3()}`, channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const contents2 = references.length > 0 ? [{ type: "text", text: input.prompt }, ...references.map((ref) => ({ type: ref.type === "video" ? "video" : "image", url: ref.url }))] : input.prompt;
      await input.onDispatch?.();
      const data = await request(channel, "/v1beta/interactions", {
        method: "POST",
        headers: { "Api-Revision": "2026-05-20" },
        body: {
          model: input.model,
          input: contents2,
          response_format: { aspect_ratio: input.aspect_ratio || "16:9", resolution: input.resolution || "720p", duration: `${input.duration || 10}s` }
        },
        signal: input.signal,
        timeoutMs: 6e5
      });
      const artifacts = outputArtifacts(data, "video");
      if (artifacts.length === 0) throw new Error("Google Gemini 未返回视频");
      const task = completedTask({ id: data?.id || `google_${randomUUID3()}`, channel, model: input.model, type: "video", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    }
  };
}

// src/host/creator_api_sdk/providers/openai.ts
import { randomUUID as randomUUID4 } from "node:crypto";
var IMAGE_ID_HINTS = /(image|dall-?e|flux|stable-?diffusion|sd3|sdxl|seedream|imagen|nano-?banana|gpt-image|midjourney|kolors|ideogram|recraft|playground|kling|seedance|wan|hunyuan)/i;
function openAiImagesPath(baseUrl) {
  return /\/v1$/i.test(trimBase(baseUrl)) ? "/images/generations" : "/v1/images/generations";
}
function openAiModelsPath(baseUrl) {
  return /\/v1$/i.test(trimBase(baseUrl)) ? "/models" : "/v1/models";
}
function openAiCatalog(channel) {
  const openAi = channel.provider !== "siliconflow";
  return channel.models.map((id) => ({
    id,
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    type: "image",
    provider: channel.provider || "openai",
    sync: true,
    supportsCancel: false,
    parameters: {
      prompt: { type: "string", required: true },
      n: { type: "integer", minimum: 1, maximum: 10, default: 1 },
      size: { type: "string", default: "1024x1024", description: "1024x1024, 1536x1024, 1024x1536 or auto" },
      quality: { enum: ["auto", "low", "medium", "high"], default: "auto" }
    },
    references: openAi ? [{ role: "reference", type: "image", max_items: 4 }] : [],
    providerOptions: null
  }));
}
async function imageBlob(url, signal) {
  if (url.startsWith("data:")) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
    if (!match) throw new Error("参考图 Data URI 无效");
    const mime = match[1] || "image/png";
    const payload = match[3] || "";
    const bytes = match[2] ? Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(payload));
    return new Blob([bytes], { type: mime });
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`参考图读取失败：HTTP ${response.status}`);
  return response.blob();
}
async function generateOpenAiImage(channel, input, localTasks) {
  const references = Array.isArray(input.references) ? input.references : [];
  if (references.length > 0 && channel.provider === "siliconflow") {
    throw new Error("SiliconFlow OpenAI 兼容生图不支持参考图");
  }
  const model = input.model || channel.models[0] || "gpt-image-2.6-flare";
  let data;
  await input.onDispatch?.();
  if (references.length > 0) {
    const form = new FormData();
    form.set("model", model);
    form.set("prompt", input.prompt);
    for (const reference of references) {
      const url = typeof reference === "string" ? reference : reference?.url;
      if (typeof url !== "string" || !url) continue;
      const blob = await imageBlob(url, input.signal);
      form.append("image[]", blob, `reference-${Date.now()}.png`);
    }
    data = await request(channel, openAiImagesPath(channel.baseUrl).replace("/generations", "/edits"), {
      method: "POST",
      body: form,
      timeoutMs: 6e5,
      signal: input.signal
    });
  } else {
    data = await request(channel, openAiImagesPath(channel.baseUrl), {
      method: "POST",
      body: {
        model,
        prompt: input.prompt,
        ...Number.isFinite(input.n) ? { n: input.n } : {},
        ...input.size ? { size: input.size } : {},
        ...input.quality ? { quality: input.quality } : {},
        ...input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}
      },
      timeoutMs: 6e5,
      signal: input.signal
    });
  }
  const items = Array.isArray(data?.data) ? data.data : [];
  const artifacts = items.flatMap((item, index) => {
    if (typeof item?.url === "string" && item.url) return [artifactFromUrl({ index, kind: "image", url: item.url, mimeType: "image/png" })];
    if (typeof item?.b64_json === "string" && item.b64_json) return [dataArtifact(item.b64_json, "image", "image/png", index)];
    return [];
  });
  if (artifacts.length === 0) throw new Error(`${channel.name} 未返回可用图片`);
  const task = createTask({
    id: `openai_img_${randomUUID4().replace(/-/g, "").slice(0, 20)}`,
    provider: channel.provider || "openai",
    channelId: channel.id,
    model,
    type: "image",
    status: "succeeded",
    artifacts,
    requestId: data?.created ? String(data.created) : null
  });
  localTasks.set(task.id, { task, channelId: channel.id, at: Date.now() });
  await input.onAccepted?.(task);
  return task;
}
function createOpenAiAdapter(localTasks) {
  return {
    catalog: openAiCatalog,
    async probeConnection(channel, signal) {
      const data = await request(channel, openAiModelsPath(channel.baseUrl), {
        signal,
        timeoutMs: channel.timeoutMs ?? 2e4
      });
      const rows = Array.isArray(data?.data) ? data.data : [];
      return {
        provider: channel.provider || "openai",
        models: rows.map((row) => {
          const id = String(row?.id || "").trim();
          return {
            id,
            type: typeof row?.type === "string" ? row.type : IMAGE_ID_HINTS.test(id) ? "image" : "other"
          };
        }).filter((row) => row.id !== "")
      };
    },
    generateImage: (channel, input) => generateOpenAiImage(channel, input, localTasks)
  };
}

// src/host/creator_api_sdk/presets.ts
function channelFor(id, name2, baseUrl, models = []) {
  return { id, name: name2, driver: id, baseUrl, apiKey: "", models, enabled: true, provider: id };
}
function openAiModels(id, baseUrl, models) {
  return openAiCatalog(channelFor(id, id, baseUrl, models));
}
var MINIMAX_PRESET = minimaxCatalog(channelFor("minimax", "MiniMax Global", "https://api.minimax.io"));
var MINIMAX_CN_PRESET = minimaxCatalog(channelFor("minimax-cn", "MiniMax 中国（海螺）", "https://api.minimax.cn"));
var adapterModels = (factory, id, baseUrl, models) => factory(/* @__PURE__ */ new Map()).catalog(channelFor(id, id, baseUrl, models));
var METASO_MODELS = ["MiniMax-H3-Image", "MiniMax-H3", "happywan", "seedance-2.0-mini", "seedance-2.0-fast", "seedance-2.0", "seedance-2.5"];
var VOLCENGINE_MODELS = ["doubao-seedream-5-5-261028", "doubao-seedream-5-0-pro-260628", "doubao-seedream-5-0-flash-260915", "doubao-seedream-4-0-260415", "doubao-seedance-2-5-260628", "doubao-seedance-2-5-flash-261115", "doubao-seedance-2-0-260128", "doubao-seedance-2-0-fast-260128", "doubao-seedance-2-0-mini-260615"];
var ALIYUN_MODELS = ["qwen-image-3.0-pro", "qwen-image-3.0", "wan3.0-video", "happywan", "happywan-prime"];
var ZHIPU_MODELS = ["glm-image", "cogview-4-250304", "cogview-4", "cogview-3-flash", "cogvideox-3", "cogvideox-2", "cogvideox-flash", "viduq1-text", "viduq1-image", "vidu2-image", "viduq1-start-end", "vidu2-start-end", "vidu2-reference"];
var VIDU_MODELS = ["viduq2", "viduq1", "viduq3-pro", "viduq3-turbo", "viduq4-preview", "viduq2-pro", "viduq2-turbo", "viduq1-classic"];
var GOOGLE_MODELS = ["gemini-nano-banana-3", "gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image", "gemini-3.1-flash-image", "gemini-3-pro-image", "gemini-omni-1.2-flash"];
var PROVIDER_PRESETS = {
  minimax: {
    id: "minimax",
    provider: "minimax",
    name: "MiniMax Global",
    baseUrl: "https://api.minimax.io",
    docsUrl: "https://platform.minimax.io/docs",
    envVar: "MINIMAX_API_KEY",
    authScheme: "bearer",
    imageModel: "image-01",
    videoModel: "MiniMax-Hailuo-2.3",
    models: MINIMAX_PRESET
  },
  "minimax-cn": {
    id: "minimax-cn",
    provider: "minimax",
    name: "MiniMax 中国（海螺）",
    baseUrl: "https://api.minimax.cn",
    docsUrl: "https://platform.minimax.cn/docs",
    envVar: "MINIMAX_API_KEY",
    authScheme: "bearer",
    imageModel: "image-01",
    videoModel: "MiniMax-Hailuo-2.3",
    models: MINIMAX_CN_PRESET
  },
  metaso: {
    id: "metaso",
    provider: "metaso",
    name: "秘塔 AI（Metaso）",
    baseUrl: "https://metaso.cn",
    docsUrl: "https://metaso.cn/minimax-h3/api-docs",
    envVar: "METASO_API_KEY",
    authScheme: "bearer",
    imageModel: "MiniMax-H3-Image",
    videoModel: "MiniMax-H3",
    models: adapterModels(createMetasoAdapter, "metaso", "https://metaso.cn", METASO_MODELS)
  },
  volcengine: {
    id: "volcengine",
    provider: "volcengine",
    name: "火山方舟（Seedream / Seedance）",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    docsUrl: "https://ark.volcengine.com/region:cn-beijing/docs/model-list",
    envVar: "ARK_API_KEY",
    authScheme: "bearer",
    imageModel: "doubao-seedream-5-5-261028",
    videoModel: "doubao-seedance-2-5-260628",
    models: adapterModels(createVolcengineAdapter, "volcengine", "https://ark.cn-beijing.volces.com/api/v3", VOLCENGINE_MODELS)
  },
  aliyun: {
    id: "aliyun",
    provider: "aliyun",
    name: "阿里云百炼",
    baseUrl: "https://dashscope.aliyuncs.com/api/v1",
    docsUrl: "https://help.aliyun.com/zh/model-studio/",
    envVar: "DASHSCOPE_API_KEY",
    authScheme: "bearer",
    imageModel: "qwen-image-3.0-pro",
    videoModel: "wan3.0-video",
    models: adapterModels(createAliyunAdapter, "aliyun", "https://dashscope.aliyuncs.com/api/v1", ALIYUN_MODELS)
  },
  kling: {
    id: "kling",
    provider: "kling",
    name: "快手可灵",
    baseUrl: "https://api-beijing.klingai.com",
    docsUrl: "https://klingai.com/document-api/",
    envVar: "KLING_API_KEY",
    authScheme: "bearer",
    imageModel: "kling-4.0",
    videoModel: "kling-4.0",
    models: adapterModels(createKlingAdapter, "kling", "https://api-beijing.klingai.com", ["kling-4.0"])
  },
  zhipu: {
    id: "zhipu",
    provider: "zhipu",
    name: "智谱 BigModel",
    baseUrl: "https://open.bigmodel.cn/api",
    docsUrl: "https://docs.bigmodel.cn/",
    envVar: "ZHIPU_API_KEY",
    authScheme: "bearer",
    imageModel: "glm-image",
    videoModel: "cogvideox-3",
    models: adapterModels(createZhipuAdapter, "zhipu", "https://open.bigmodel.cn/api", ZHIPU_MODELS)
  },
  vidu: {
    id: "vidu",
    provider: "vidu",
    name: "生数科技 Vidu",
    baseUrl: "https://api.vidu.cn",
    docsUrl: "https://platform.vidu.cn/docs",
    envVar: "VIDU_API_KEY",
    authScheme: "token",
    imageModel: "viduq2",
    videoModel: "viduq3-pro",
    models: adapterModels(createViduAdapter, "vidu", "https://api.vidu.cn", VIDU_MODELS)
  },
  tencent: {
    id: "tencent",
    provider: "tencent",
    name: "腾讯云 TokenHub（混元）",
    baseUrl: "https://tokenhub.tencentmaas.com",
    docsUrl: "https://cloud.tencent.com/document/product/1823/135744",
    envVar: "TENCENT_API_KEY",
    authScheme: "bearer",
    imageModel: "hy-image-v3.5-preview",
    videoModel: "hy-video-v1.5",
    models: adapterModels(createTencentAdapter, "tencent", "https://tokenhub.tencentmaas.com", ["hy-image-v3.5-preview", "hy-video-v1.5"])
  },
  baidu: {
    id: "baidu",
    provider: "baidu",
    name: "百度智能云千帆",
    baseUrl: "https://qianfan.baidubce.com",
    docsUrl: "https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j",
    envVar: "QIANFAN_API_KEY",
    authScheme: "bearer",
    imageModel: "musesteamer-air-image",
    videoModel: "ernie-wizshot-me",
    models: adapterModels(createBaiduAdapter, "baidu", "https://qianfan.baidubce.com", ["musesteamer-air-image", "ernie-wizshot-me"])
  },
  google: {
    id: "google",
    provider: "google",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    docsUrl: "https://ai.google.dev/gemini-api/docs/image-generation",
    envVar: "GEMINI_API_KEY",
    authScheme: "google",
    imageModel: "gemini-nano-banana-3",
    videoModel: "gemini-omni-1.2-flash",
    models: adapterModels(createGoogleAdapter, "google", "https://generativelanguage.googleapis.com", GOOGLE_MODELS)
  },
  openai: {
    id: "openai",
    provider: "openai",
    name: "OpenAI Images",
    baseUrl: "https://api.openai.com",
    docsUrl: "https://developers.openai.com/api/docs/guides/image-generation",
    envVar: "OPENAI_API_KEY",
    authScheme: "bearer",
    imageModel: "gpt-image-2.6-flare",
    videoModel: "",
    models: openAiModels("openai", "https://api.openai.com", ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst"])
  },
  siliconflow: {
    id: "siliconflow",
    provider: "siliconflow",
    name: "SiliconFlow（硅基流动）",
    baseUrl: "https://api.siliconflow.cn/v1",
    docsUrl: "https://docs.siliconflow.cn/",
    envVar: "SILICONFLOW_API_KEY",
    authScheme: "bearer",
    imageModel: "Kwai-Kolors/Kolors",
    videoModel: "",
    models: openAiModels("siliconflow", "https://api.siliconflow.cn/v1", ["Kwai-Kolors/Kolors", "black-forest-labs/FLUX.1-schnell"])
  }
};
function getProviderPreset(id) {
  const preset = PROVIDER_PRESETS[id];
  if (!preset) throw new Error(`未知创作者服务商：${id}`);
  return preset;
}
function listProviderPresets() {
  return Object.values(PROVIDER_PRESETS).map((preset) => ({
    ...preset,
    models: preset.models.map((model) => ({ ...model, parameters: { ...model.parameters }, references: [...model.references] }))
  }));
}

// src/host/config/schema.ts
var DEFAULT_CHANNELS = listProviderPresets().map((preset) => ({
  id: preset.id,
  name: preset.name,
  driver: preset.provider === "openai" || preset.provider === "siliconflow" ? "openai-images" : preset.id,
  baseUrl: preset.baseUrl,
  apiKey: "",
  models: [...new Set(preset.models.map((model) => model.id))],
  enabled: preset.id === "minimax"
}));
var ChannelSchema = Schema.object({
  id: Schema.string().required(),
  name: Schema.string(),
  driver: Schema.union(["minimax", "minimax-cn", "metaso", "volcengine", "aliyun", "kling", "zhipu", "vidu", "tencent", "baidu", "google", "openai-images", "mote"]).default("minimax"),
  baseUrl: Schema.string(),
  apiKey: Schema.string().default(""),
  models: Schema.array(Schema.string()).default([]),
  enabled: Schema.boolean().default(true)
});
var Config = Schema.object({
  channels: Schema.array(ChannelSchema).default(DEFAULT_CHANNELS),
  imageModel: Schema.string().default("image-01"),
  videoModel: Schema.string().default("MiniMax-Hailuo-2.3"),
  imageChannelId: Schema.string().default(""),
  videoChannelId: Schema.string().default(""),
  outputDir: Schema.string().default(""),
  stateDir: Schema.string().default(""),
  pollIntervalMs: Schema.number().min(500).max(6e4).default(3e3),
  requestTimeoutMs: Schema.number().min(1e3).max(6e5).default(6e4),
  allowNonLocalhostProxy: Schema.boolean().default(false),
  confirmSpending: Schema.boolean().default(false),
  trustedHosts: Schema.array(Schema.string()).default([]),
  baseUrl: Schema.string(),
  apiKey: Schema.string()
});
function assertValidConfig(raw) {
  if (!raw || typeof raw !== "object") return;
  if (typeof raw.pollIntervalMs === "number" && (!Number.isFinite(raw.pollIntervalMs) || raw.pollIntervalMs < 500)) {
    throw new Error(`Invalid MyCreatorPlugin config: pollIntervalMs must be >= 500 (got ${raw.pollIntervalMs})`);
  }
  if (typeof raw.requestTimeoutMs === "number" && (!Number.isFinite(raw.requestTimeoutMs) || raw.requestTimeoutMs < 1e3)) {
    throw new Error(`Invalid MyCreatorPlugin config: requestTimeoutMs must be >= 1000 (got ${raw.requestTimeoutMs})`);
  }
  if (typeof raw.baseUrl === "string" && raw.baseUrl.trim() !== "") {
    assertHttpUrl(raw.baseUrl.trim(), "baseUrl");
  }
  if (Array.isArray(raw.channels)) {
    for (const ch of raw.channels) {
      if (!ch || typeof ch !== "object") throw new Error("Invalid MyCreatorPlugin config: channel entry must be an object");
      if (typeof ch.baseUrl === "string" && ch.baseUrl.trim() !== "") {
        assertHttpUrl(ch.baseUrl.trim(), `channels[${ch.id || "?"}].baseUrl`);
      }
    }
  }
  if (Array.isArray(raw.trustedHosts)) {
    for (const entry of raw.trustedHosts) {
      if (typeof entry !== "string" || !entry.trim() || /[\s/?#]/.test(entry.trim())) {
        throw new Error(`Invalid MyCreatorPlugin config: invalid trustedHosts entry "${String(entry)}"`);
      }
    }
  }
}
function assertHttpUrl(value, field) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid MyCreatorPlugin config: ${field} must be a valid URL ("${value}")`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid MyCreatorPlugin config: ${field} must use http or https protocol`);
  }
}

// src/host/config/store.ts
import { mkdirSync as mkdirSync2, readFileSync as readFileSync2, rmSync, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { join as join2, resolve } from "node:path";

// src/host/config/verification.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
function readVerifiedIds(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    const channels = parsed && typeof parsed === "object" && parsed.channels && typeof parsed.channels === "object" ? parsed.channels : {};
    return new Set(
      Object.entries(channels).filter(([id, value]) => id.trim() !== "" && value === true).map(([id]) => id.trim())
    );
  } catch {
    return /* @__PURE__ */ new Set();
  }
}
function createConnectionVerificationStore(stateDir) {
  const path = join(stateDir, "verified.json");
  let ids = readVerifiedIds(path);
  function write() {
    try {
      mkdirSync(stateDir, { recursive: true, mode: 448 });
      const channels = Object.fromEntries([...ids].sort().map((id) => [id, true]));
      writeFileSync(path, `${JSON.stringify({ version: 1, channels }, null, 2)}
`, { mode: 384 });
      return true;
    } catch {
      return false;
    }
  }
  return {
    path,
    isVerified(channelId) {
      const id = String(channelId || "").trim();
      return id !== "" && ids.has(id);
    },
    markVerified(channelId) {
      const id = String(channelId || "").trim();
      if (id === "") return false;
      if (!ids.has(id)) {
        ids.add(id);
        if (!write()) {
          ids.delete(id);
          return false;
        }
        return true;
      }
      return true;
    },
    prune(eligibleChannelIds) {
      const eligible = new Set([...eligibleChannelIds].map((id) => String(id || "").trim()).filter(Boolean));
      const kept = new Set([...ids].filter((id) => eligible.has(id)));
      if (kept.size === ids.size) return;
      ids = kept;
      write();
    },
    listVerified() {
      return [...ids].sort();
    }
  };
}

// src/host/config/store.ts
var PACKAGE_NAME = "dsh-mycreator-plugin";
var DEFAULT_MINIMAX_BASE_URL = "https://api.minimax.io";
var DEFAULT_IMAGE_MODEL = "image-01";
var DEFAULT_VIDEO_MODEL = "MiniMax-Hailuo-2.3";
var CHANNEL_DRIVERS = /* @__PURE__ */ new Set(["minimax", "minimax-cn", "metaso", "volcengine", "aliyun", "kling", "zhipu", "vidu", "tencent", "baidu", "google", "openai-images", "mote"]);
var PROVIDER_PRESET_IDS = new Set(listProviderPresets().map((preset) => String(preset.id)));
function trimBase2(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}
function resolveDefaultStateDir(environment = process.env) {
  const dshHome = typeof environment.DSH_HOME === "string" && environment.DSH_HOME.trim() ? environment.DSH_HOME.trim() : join2(homedir(), ".dsh");
  return resolve(dshHome, "plugins", PACKAGE_NAME);
}
function normalizeChannel(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const driver = raw.driver && CHANNEL_DRIVERS.has(raw.driver) ? raw.driver : "minimax";
  const defaultBase = driver === "minimax" ? DEFAULT_MINIMAX_BASE_URL : driver === "minimax-cn" ? "https://api.minimax.cn" : driver !== "mote" && driver !== "openai-images" ? getProviderPreset(driver).baseUrl : "";
  const baseUrl = trimBase2(typeof raw.baseUrl === "string" && raw.baseUrl.trim() ? raw.baseUrl : defaultBase);
  if (baseUrl !== "") assertHttpUrl(baseUrl, `channels[${index}].baseUrl`);
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `${driver}-${index + 1}`;
  const name2 = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id;
  const apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
  const models = Array.isArray(raw.models) ? [...new Set(raw.models.map((m) => typeof m === "string" ? m.trim() : "").filter(Boolean))] : [];
  const enabled = raw.enabled !== false;
  return { id, name: name2, driver, baseUrl, apiKey, models, enabled };
}
function normalizeConfig(raw, environment = process.env) {
  const src = raw && typeof raw === "object" ? raw : {};
  let channels = [];
  if (Array.isArray(src.channels)) {
    channels = src.channels.map((ch, idx) => normalizeChannel(ch, idx)).filter((ch) => ch !== null);
  }
  if (channels.length === 0) {
    if (typeof src.baseUrl === "string" && src.baseUrl.trim()) {
      const legacy = normalizeChannel({ id: "custom", name: "Custom", driver: "minimax", baseUrl: src.baseUrl.trim(), apiKey: src.apiKey || "", enabled: true }, 0);
      if (legacy) channels.push(legacy);
    } else {
      channels = DEFAULT_CHANNELS.map((ch, idx) => normalizeChannel(ch, idx)).filter((ch) => ch !== null);
    }
  } else if (typeof src.apiKey === "string" && src.apiKey.trim() !== "" && channels[0] && !channels[0].apiKey) {
    channels[0] = { ...channels[0], apiKey: src.apiKey.trim() };
  }
  channels = channels.map((ch) => PROVIDER_PRESET_IDS.has(ch.id) && ch.apiKey !== "" && ch.baseUrl !== "" ? { ...ch, enabled: true } : ch);
  const stateDir = typeof src.stateDir === "string" && src.stateDir.trim() ? resolve(src.stateDir.trim()) : resolveDefaultStateDir(environment);
  const pollIntervalMs = Number.isFinite(src.pollIntervalMs) ? Math.max(500, Math.min(6e4, Math.trunc(src.pollIntervalMs))) : 3e3;
  const requestTimeoutMs = Number.isFinite(src.requestTimeoutMs) ? Math.max(1e3, Math.min(6e5, Math.trunc(src.requestTimeoutMs))) : 6e4;
  return {
    channels,
    imageModel: typeof src.imageModel === "string" && src.imageModel.trim() ? src.imageModel.trim() : DEFAULT_IMAGE_MODEL,
    videoModel: typeof src.videoModel === "string" && src.videoModel.trim() ? src.videoModel.trim() : DEFAULT_VIDEO_MODEL,
    imageChannelId: typeof src.imageChannelId === "string" ? src.imageChannelId.trim() : "",
    videoChannelId: typeof src.videoChannelId === "string" ? src.videoChannelId.trim() : "",
    outputDir: typeof src.outputDir === "string" ? src.outputDir.trim() : "",
    stateDir,
    pollIntervalMs,
    requestTimeoutMs,
    allowNonLocalhostProxy: src.allowNonLocalhostProxy === true,
    confirmSpending: src.confirmSpending === true,
    trustedHosts: Array.isArray(src.trustedHosts) ? [...new Set(src.trustedHosts.map((h) => typeof h === "string" ? h.trim().toLowerCase() : "").filter(Boolean))] : []
  };
}
function createConfigStore(initialStateDir, environment = process.env) {
  const stateDir = initialStateDir && initialStateDir.trim() ? resolve(initialStateDir.trim()) : resolveDefaultStateDir(environment);
  const overlayPath = join2(stateDir, "state.json");
  const submissionsDir = join2(stateDir, "submissions");
  const verification = createConnectionVerificationStore(stateDir);
  function readOverlay() {
    try {
      const parsed = JSON.parse(readFileSync2(overlayPath, "utf8"));
      return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  function writeOverlay(patch) {
    mkdirSync2(stateDir, { recursive: true, mode: 448 });
    const next = { ...readOverlay(), ...patch };
    writeFileSync2(overlayPath, `${JSON.stringify(next, null, 2)}
`, { mode: 384 });
    return next;
  }
  function findConfigEditorEntry(editor) {
    try {
      const entries = editor?.entries?.();
      if (!Array.isArray(entries)) return void 0;
      return entries.find((entry) => {
        const name2 = entry?.name ?? entry?.options?.name ?? entry?.data?.name;
        return name2 === PACKAGE_NAME;
      });
    } catch {
      return void 0;
    }
  }
  function canEditConfig(ctx) {
    const editor = ctx?.get?.("configEditor");
    return Boolean(editor && findConfigEditorEntry(editor));
  }
  async function resolveFromCredentials(ctx, keyName) {
    const creds = ctx?.get?.("credentials");
    if (creds) {
      try {
        if (typeof creds.resolve === "function") {
          const hit = await creds.resolve(keyName);
          if (typeof hit?.value === "string" && hit.value.trim()) return hit.value.trim();
        }
        if (typeof creds.get === "function") {
          const value = await creds.get(keyName);
          if (typeof value === "string" && value.trim()) return value.trim();
        }
      } catch {
      }
    }
    const envVal = environment[keyName];
    return typeof envVal === "string" ? envVal.trim() : "";
  }
  async function resolveConfig(raw, ctx) {
    const overlay = readOverlay();
    const base = normalizeConfig(raw, environment);
    const merged = normalizeConfig({ ...base, ...overlay, stateDir }, environment);
    if (merged.channels.every((ch) => ch.apiKey === "")) {
      const resolved = /* @__PURE__ */ new Map();
      for (const preset of listProviderPresets()) {
        const key = await resolveFromCredentials(ctx, preset.envVar);
        if (key) resolved.set(preset.id, key);
      }
      merged.channels = merged.channels.map((ch) => {
        const presetId = ch.id === "minimax-cn" ? "minimax-cn" : ch.id;
        const direct = resolved.get(presetId);
        if (direct) return { ...ch, apiKey: direct, enabled: true };
        if (ch.driver === "minimax" && resolved.has("minimax")) return { ...ch, apiKey: resolved.get("minimax") };
        if (ch.driver === "openai-images" && ch.id !== "siliconflow" && resolved.has("openai")) return { ...ch, apiKey: resolved.get("openai"), enabled: true };
        return ch;
      });
    }
    return merged;
  }
  async function saveConfig(ctx, media, patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return { status: 400, data: { ok: false, error: { message: "patch must be an object" } } };
    }
    const next = {};
    for (const key of ["imageModel", "videoModel", "imageChannelId", "videoChannelId", "outputDir"]) {
      if (typeof patch[key] === "string") next[key] = patch[key].trim();
    }
    if (typeof patch.allowNonLocalhostProxy === "boolean") next.allowNonLocalhostProxy = patch.allowNonLocalhostProxy;
    if (typeof patch.confirmSpending === "boolean") next.confirmSpending = patch.confirmSpending;
    if (Number.isFinite(patch.pollIntervalMs) && patch.pollIntervalMs >= 500) {
      next.pollIntervalMs = Math.trunc(patch.pollIntervalMs);
    }
    if (Array.isArray(patch.channels)) {
      const rejected = [];
      const rawList = patch.channels;
      rawList.forEach((ch, idx) => {
        const rawId = typeof ch?.id === "string" ? ch.id.trim() : "";
        if (!rawId) rejected.push({ index: idx, reason: "channel id must be a non-empty string" });
      });
      if (rejected.length > 0) {
        return {
          status: 400,
          data: { ok: false, error: { message: "invalid channels: id is required", details: rejected } }
        };
      }
      const current = media.channels({ includeSecrets: true });
      const seenIds = /* @__PURE__ */ new Set();
      const channels = [];
      for (let idx = 0; idx < rawList.length; idx += 1) {
        const normalized = normalizeChannel(rawList[idx], idx);
        if (!normalized || seenIds.has(normalized.id)) continue;
        seenIds.add(normalized.id);
        channels.push(normalized.apiKey !== "" || !current.find((item) => item.id === normalized.id)?.apiKey ? normalized : { ...normalized, apiKey: current.find((item) => item.id === normalized.id).apiKey });
      }
      next.channels = channels.length > 0 ? channels : DEFAULT_CHANNELS.map((ch, idx) => normalizeChannel(ch, idx)).filter((ch) => ch !== null);
    }
    const currentConfig = media.getConfig();
    const channelIds = new Set((next.channels ?? currentConfig.channels).map((ch) => ch.id));
    for (const key of ["imageChannelId", "videoChannelId"]) {
      const id = next[key] ?? currentConfig[key];
      if (typeof id === "string" && id && !channelIds.has(id)) next[key] = "";
    }
    const bindingChannels = next.channels ?? currentConfig.channels;
    for (const [modelKey, channelKey, type] of [["imageModel", "imageChannelId", "image"], ["videoModel", "videoChannelId", "video"]]) {
      const channelId = next[channelKey] ?? currentConfig[channelKey];
      const modelId = next[modelKey] ?? currentConfig[modelKey];
      if (!channelId || !modelId) continue;
      const channel = bindingChannels.find((item) => item.id === channelId);
      if (!channel || channel.driver === "mote") continue;
      const provider = channel.driver === "openai-images" ? channel.id === "siliconflow" ? "siliconflow" : "openai" : channel.driver === "minimax" ? channel.id === "minimax-cn" ? "minimax-cn" : "minimax" : channel.driver;
      const models = getProviderPreset(provider).models;
      if (!models.some((model) => model.id === modelId && model.type === type)) {
        return {
          status: 400,
          data: { ok: false, error: { message: `${type === "image" ? "图片" : "视频"}默认模型 "${modelId}" 不属于渠道 "${channelId}" 的可用目录` } }
        };
      }
    }
    if (Object.keys(next).length === 0) {
      return { status: 400, data: { ok: false, error: { message: "nothing to save" } } };
    }
    media.configure(next);
    let mirrored = false;
    const editor = ctx?.get?.("configEditor");
    const entry = editor ? findConfigEditorEntry(editor) : void 0;
    if (editor && entry && typeof editor.edit === "function") {
      try {
        await editor.edit(entry, (current) => ({ ...current || {}, ...next }));
        mirrored = true;
      } catch {
        mirrored = false;
      }
    }
    if (mirrored) {
      try {
        rmSync(overlayPath, { force: true });
      } catch {
      }
    } else {
      try {
        writeOverlay(next);
      } catch (err) {
        return {
          status: 500,
          data: {
            ok: false,
            error: { message: `cannot write ${overlayPath}: ${err instanceof Error ? err.message : String(err)}` }
          }
        };
      }
    }
    const verifiedHints = Array.isArray(patch.verifiedChannels) ? patch.verifiedChannels.filter((id) => typeof id === "string").map((id) => id.trim()).filter(Boolean) : [];
    const keyedChannelIds = new Set(
      media.getConfig().channels.filter((channel) => channel.apiKey !== "").map((channel) => channel.id)
    );
    for (const id of verifiedHints) {
      if (keyedChannelIds.has(id)) verification.markVerified(id);
    }
    verification.prune(keyedChannelIds);
    return {
      status: 200,
      data: {
        ok: true,
        mirrored,
        canEditConfig: canEditConfig(ctx),
        ...media.status()
      }
    };
  }
  return {
    stateDir,
    overlayPath,
    submissionsDir,
    resolveConfig,
    canEditConfig,
    isChannelVerified: (channelId) => verification.isVerified(channelId),
    markChannelVerified: (channelId) => verification.markVerified(channelId),
    saveConfig
  };
}

// src/host/media/service.ts
import { isAbsolute as isAbsolute2 } from "node:path";
import { mkdir as mkdir2, writeFile as writeFile2 } from "node:fs/promises";
import { join as join5 } from "node:path";

// src/host/channels/registry.ts
import { homedir as homedir2 } from "node:os";
import { join as join3, resolve as resolve2 } from "node:path";
function createChannelRegistry(initialConfig, onClearCache, getDefaultWorkspaceDir, isChannelVerified) {
  let config = initialConfig;
  function configure(patch) {
    if (!patch || typeof patch !== "object") return config;
    config = normalizeConfig({ ...config, ...patch });
    onClearCache();
    return config;
  }
  function getConfig() {
    return config;
  }
  function enabledChannels() {
    return config.channels.filter((ch) => ch.enabled && ch.apiKey !== "" && ch.baseUrl !== "");
  }
  function channelById(id) {
    const key = String(id || "").trim();
    return config.channels.find((ch) => ch.id === key || ch.name === key);
  }
  function requireChannel(channel) {
    if (!channel) throw new Error("channel not found");
    if (!channel.enabled) throw new Error(`channel "${channel.name}" is disabled`);
    if (!channel.apiKey) throw new Error(`channel "${channel.name}" has no API key`);
    if (!channel.baseUrl) throw new Error(`channel "${channel.name}" has no baseUrl`);
    return channel;
  }
  function channelForModel(modelId, catalog) {
    const match = catalog.find((item) => item.id === modelId);
    if (match) {
      const ch = channelById(match.channelId);
      if (ch && ch.enabled && ch.apiKey) return ch;
    }
    const candidates = enabledChannels();
    if (candidates.length === 0) {
      throw new Error("尚未配置可用媒体渠道密钥，请在 MyCreator 渠道设置或 cordis.patch.yml 中配置");
    }
    return candidates[0];
  }
  function channels({ includeSecrets = false } = {}) {
    return config.channels.map((ch) => {
      const base = {
        id: ch.id,
        name: ch.name,
        driver: ch.driver,
        baseUrl: ch.baseUrl,
        models: ch.models,
        enabled: ch.enabled,
        configured: ch.apiKey !== "",
        verified: ch.apiKey !== "" && Boolean(isChannelVerified?.(ch.id))
      };
      return includeSecrets ? { ...base, apiKey: ch.apiKey } : base;
    });
  }
  function status() {
    const active = enabledChannels();
    return {
      configured: active.length > 0,
      channels: channels({ includeSecrets: false }),
      imageModel: config.imageModel,
      videoModel: config.videoModel,
      imageChannelId: config.imageChannelId,
      videoChannelId: config.videoChannelId,
      outputDir: resolveOutputDir(),
      pollIntervalMs: config.pollIntervalMs,
      confirmSpending: config.confirmSpending,
      providerPresets: listProviderPresets()
    };
  }
  function resolveOutputDir() {
    if (config.outputDir) return resolve2(config.outputDir);
    const ws = getDefaultWorkspaceDir?.();
    if (ws && ws.trim()) return join3(resolve2(ws.trim()), "mycreator-output");
    return join3(config.stateDir || join3(homedir2(), ".dsh", "plugins", "dsh-mycreator-plugin"), "output");
  }
  return {
    configure,
    getConfig,
    enabledChannels,
    channelById,
    requireChannel,
    channelForModel,
    channels,
    status,
    resolveOutputDir
  };
}

// src/host/channels/request.ts
import { setTimeout as delay2 } from "node:timers/promises";
function messageOf2(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}
function abortableSleep2(ms, signal) {
  if (ms <= 0) {
    signal?.throwIfAborted();
    return Promise.resolve();
  }
  return delay2(ms, void 0, signal ? { signal } : void 0);
}
function parseBody2(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 2e3) };
  }
}
var ERROR_HINTS = {
  unsupported_parameter: "该模型不接受这个字段，去掉后重试",
  model_not_found: "模型 id 不在当前密钥的目录里",
  model_not_authorized: "当前密钥未开通这个模型",
  invalid_request: "请求字段或取值不合法",
  invalid_prompt: "提示词为空或超过长度限制",
  content_review_failed: "提示词或参考素材未通过内容审核",
  rate_limited: "触发限流，退避后重试",
  insufficient_quota: "额度不足",
  task_not_cancelable: "任务已开始生成，不能取消",
  task_not_found: "任务 id 不存在或已过期",
  media_request_too_large: "请求体超过 4 MiB，减少或压缩参考素材"
};
function platformError2(status, data) {
  const detail = data && typeof data === "object" ? data.error : void 0;
  const message = detail && typeof detail === "object" && typeof detail.message === "string" ? detail.message : void 0;
  const code = detail && typeof detail === "object" && typeof detail.code === "string" ? detail.code : void 0;
  const stage = detail && typeof detail === "object" && typeof detail.stage === "string" ? detail.stage : void 0;
  const parts = [`HTTP ${status}`];
  if (code) parts.push(code);
  if (stage) parts.push(`(${stage})`);
  const body = message ?? (data && typeof data === "object" ? JSON.stringify(data).slice(0, 400) : void 0);
  const hint = code && ERROR_HINTS[code] ? `（${ERROR_HINTS[code]}）` : "";
  return Object.assign(new Error(parts.join(" ") + (body ? `: ${body}` : "") + hint), { httpStatus: status, code });
}
function compact2(source) {
  const out = {};
  if (!source || typeof source !== "object") return out;
  for (const [key, value] of Object.entries(source)) {
    if (value === void 0 || value === null || value === "") continue;
    out[key] = value;
  }
  return out;
}
async function request2(channel, path, { method = "GET", body, idempotencyKey, timeoutMs = 12e4, retries = 2, signal } = {}) {
  const headers = {
    Authorization: `Bearer ${channel.apiKey}`,
    Accept: "application/json"
  };
  if (body !== void 0) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const payload = body === void 0 ? void 0 : JSON.stringify(body);
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    let response;
    try {
      response = await fetch(channel.baseUrl + path, {
        method,
        headers,
        body: payload,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt < retries) {
        await abortableSleep2(400 * (attempt + 1), signal);
        continue;
      }
      throw new Error(`${channel.name} ${method} ${path} failed: ${messageOf2(error)}`);
    }
    if ((response.status === 429 || response.status >= 500) && attempt < retries) {
      await abortableSleep2(800 * (attempt + 1), signal);
      continue;
    }
    const text = await response.text();
    const data = parseBody2(text);
    if (!response.ok) throw platformError2(response.status, data);
    return data;
  }
}

// src/host/channels/mote.ts
import { randomUUID as randomUUID5 } from "node:crypto";

// src/host/media/artifacts.ts
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join as join4, relative, resolve as resolve3, isAbsolute } from "node:path";
var ASSET_PATH = "/api/mycreator/asset";
function directoryOpenCommand(directory, platform = process.platform) {
  if (platform === "darwin") return { command: "open", args: [directory] };
  if (platform === "win32") return { command: "explorer", args: [directory] };
  return { command: "xdg-open", args: [directory] };
}
async function revealDirectory(directory) {
  const { command, args } = directoryOpenCommand(directory);
  await new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} exited with code ${code ?? "unknown"}`));
    });
  });
}
function sniffMime2(bytes) {
  if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP") return "image/webp";
  if (bytes.length >= 6 && (Buffer.from(bytes.subarray(0, 6)).toString("ascii") === "GIF87a" || Buffer.from(bytes.subarray(0, 6)).toString("ascii") === "GIF89a")) return "image/gif";
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(4, 8)).toString("ascii") === "ftyp") return "video/mp4";
  if (bytes.length >= 4 && bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163) return "video/webm";
  return "application/octet-stream";
}
function extensionFor(artifact) {
  const mime = String(artifact?.mime_type || "").toLowerCase();
  if (mime.includes("png")) return "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("wav")) return "wav";
  return artifact?.kind === "video" ? "mp4" : "png";
}
function artifactUrlFor(localPath, outputDir) {
  const rel = relative(resolve3(outputDir), resolve3(localPath));
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return "";
  return `${ASSET_PATH}?path=${encodeURIComponent(rel.replace(/\\/g, "/"))}`;
}
function sanitizeSlug(value, fallback = "artifact") {
  const cleaned = String(value || "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return cleaned || fallback;
}
async function downloadTaskArtifacts(task, outputDir, { artifactIndex, signal } = {}) {
  const dir = resolve3(outputDir);
  await mkdir(dir, { recursive: true });
  const list = Array.isArray(task?.artifacts) ? task.artifacts : [];
  const selected = Number.isInteger(artifactIndex) ? list.filter((_, idx) => idx === artifactIndex) : list;
  const saved = [];
  for (let i = 0; i < selected.length; i += 1) {
    signal?.throwIfAborted();
    const item = selected[i];
    const index = Number.isInteger(item?.index) ? item.index : i;
    if (typeof item?.local_path === "string" && item.local_path) {
      const ext2 = extensionFor({ mime_type: item.mime_type, kind: item.kind || task.type });
      const dest2 = join4(dir, basename(`${sanitizeSlug(task.id || "task")}-${index}.${ext2}`));
      try {
        const bytes = await readFile(item.local_path);
        if (resolve3(item.local_path) !== dest2) await writeFile(dest2, bytes);
        saved.push({
          index,
          kind: item.kind || task.type || "image",
          path: resolve3(item.local_path) === dest2 ? item.local_path : dest2,
          bytes: bytes.byteLength,
          mime_type: item.mime_type || sniffMime2(bytes)
        });
      } catch (err) {
        saved.push({
          index,
          kind: item.kind || task.type || "image",
          path: dest2,
          error: err instanceof Error ? err.message : String(err)
        });
      }
      continue;
    }
    if (typeof item?.url !== "string" || !/^https?:\/\//i.test(item.url)) {
      saved.push({ index, kind: item?.kind || "image", path: "", error: "no downloadable url" });
      continue;
    }
    const ext = extensionFor({ mime_type: item.mime_type, kind: item.kind || task.type });
    const filename = `${sanitizeSlug(task.id || "task")}-${index}.${ext}`;
    const dest = join4(dir, basename(filename));
    try {
      const fetchSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(45e3)]) : AbortSignal.timeout(45e3);
      const response = await fetch(item.url, { signal: fetchSignal });
      if (!response.ok) {
        saved.push({ index, kind: item.kind || "image", path: dest, error: `HTTP ${response.status}` });
        continue;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(dest, bytes);
      saved.push({
        index,
        kind: item.kind || task.type || "image",
        path: dest,
        bytes: bytes.byteLength,
        mime_type: item.mime_type || sniffMime2(bytes)
      });
    } catch (err) {
      signal?.throwIfAborted();
      saved.push({
        index,
        kind: item.kind || "image",
        path: dest,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }
  return { dir, saved };
}

// src/host/media/references.ts
function toReferences2(list) {
  if (!Array.isArray(list)) return void 0;
  const out = [];
  for (const item of list) {
    if (typeof item === "string" && item.trim() !== "") {
      const value = item.trim();
      out.push(
        value.startsWith("http") ? { role: "reference", type: "image", url: value } : { role: "reference", type: "image", file_id: value }
      );
      continue;
    }
    if (item === null || typeof item !== "object") continue;
    const raw = item;
    const role = typeof raw.role === "string" ? raw.role : "reference";
    const type = typeof raw.type === "string" ? raw.type : "image";
    const entry = { role, type };
    if (typeof raw.url === "string" && raw.url.trim() !== "") entry.url = raw.url.trim();
    else if (typeof raw.file_id === "string" && raw.file_id.trim() !== "") entry.file_id = raw.file_id.trim();
    else if (typeof raw.asset_id === "string" && raw.asset_id.trim() !== "") entry.asset_id = raw.asset_id.trim();
    else continue;
    out.push(entry);
  }
  return out.length > 0 ? out : void 0;
}
function isNonPublicHost2(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "") return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "0.0.0.0" || host === "::" || host === "::1") return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return /^(fc|fd|fe8|fe9|fea|feb)/.test(host);
}
function isNonPublicUrl2(value) {
  if (typeof value !== "string" || value === "") return false;
  if (value.startsWith("data:")) return false;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  return isNonPublicHost2(parsed.hostname);
}
async function fetchAsDataUrl2(url, signal) {
  let response;
  try {
    response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25e3)]) : AbortSignal.timeout(25e3)
    });
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(`局域网素材读取失败：${url} · ${messageOf2(error)}`);
  }
  if (!response.ok) throw new Error(`局域网素材读取失败：HTTP ${response.status} · ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error(`局域网素材为空：${url}`);
  if (bytes.byteLength > 25e5) {
    throw new Error(
      `局域网素材 ${(bytes.byteLength / 1048576).toFixed(1)} MB，内联后超过平台 4 MiB 请求上限，请压缩后重试`
    );
  }
  const header = String(response.headers.get("content-type") || "").split(";")[0]?.trim() || "";
  const mime = header.startsWith("image/") ? header : sniffMime2(bytes);
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
async function inlineReferences2(references, signal) {
  if (!Array.isArray(references) || references.length === 0) return { references: void 0, inlined: 0 };
  const out = [];
  let budget = 36e5;
  let inlined = 0;
  for (const reference of references) {
    signal?.throwIfAborted();
    if (!reference || typeof reference.url !== "string" || !isNonPublicUrl2(reference.url)) {
      out.push(reference);
      continue;
    }
    if (reference.type !== "image") {
      throw new Error(`参考${reference.type === "video" ? "视频" : "音频"}必须是公网可访问的 URL（内联 data: 只支持图片）`);
    }
    const dataUrl = await fetchAsDataUrl2(reference.url, signal);
    budget -= dataUrl.length;
    if (budget < 0) throw new Error("参考图内联后超过平台 4 MiB 请求上限，请减少张数或压缩后重试");
    inlined += 1;
    out.push({ ...reference, url: dataUrl });
  }
  return { references: out, inlined };
}

// src/host/channels/mote.ts
var IMAGE_PATH = "/media/v1/images/generations";
var VIDEO_PATH = "/media/v1/videos/generations";
function clampWait(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(50, Math.max(0, Math.trunc(value)));
}
function createMoteDriver({
  request: request3,
  settle
}) {
  async function generateImage(channel, input) {
    const modelId = input.model;
    const prepared = await inlineReferences2(toReferences2(input.references), input.signal);
    const body = compact2({
      model: modelId,
      prompt: input.prompt,
      n: input.n,
      resolution: input.resolution,
      aspect_ratio: input.aspect_ratio,
      size: input.size,
      output_format: input.output_format,
      provider_options: input.providerOptions,
      metadata: input.metadata,
      references: prepared.references,
      wait: clampWait(input.waitSeconds, 50)
    });
    await input.onDispatch?.();
    const task = await request3(channel, IMAGE_PATH, {
      method: "POST",
      body,
      idempotencyKey: input.idempotencyKey || randomUUID5(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    await input.onAccepted?.(task);
    const settled = await settle(task, input.waitSeconds ?? 60, channel, input.signal);
    if (settled && prepared.inlined > 0) settled.inlined = prepared.inlined;
    return settled;
  }
  async function generateVideo(channel, input) {
    const modelId = input.model;
    const prepared = await inlineReferences2(toReferences2(input.references), input.signal);
    const body = compact2({
      model: modelId,
      prompt: input.prompt,
      duration: input.duration,
      resolution: input.resolution,
      aspect_ratio: input.aspect_ratio,
      generate_audio: input.generateAudio,
      seed: input.seed,
      provider_options: input.providerOptions,
      metadata: input.metadata,
      references: prepared.references,
      wait: clampWait(input.waitSeconds, 0)
    });
    await input.onDispatch?.();
    const task = await request3(channel, VIDEO_PATH, {
      method: "POST",
      body,
      idempotencyKey: input.idempotencyKey || randomUUID5(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    await input.onAccepted?.(task);
    const settled = await settle(task, input.waitSeconds ?? 0, channel, input.signal);
    if (settled && prepared.inlined > 0) settled.inlined = prepared.inlined;
    return settled;
  }
  return { generateImage, generateVideo };
}

// src/host/creator_api_sdk/client.ts
function createCreatorClient(config) {
  const preset = getProviderPreset(config.provider);
  const apiKey = String(config.apiKey || "").trim();
  if (!apiKey) throw new Error(`${preset.name} 需要非空 API Key`);
  const channel = {
    id: preset.id,
    name: preset.name,
    driver: preset.provider,
    baseUrl: trimBase(config.baseUrl || preset.baseUrl),
    apiKey,
    models: preset.models.map((model) => model.id),
    enabled: true,
    provider: preset.provider,
    authScheme: preset.authScheme,
    headers: { ...preset.headers || {}, ...config.headers || {} },
    timeoutMs: config.timeoutMs,
    fetchImpl: config.fetch
  };
  const localTasks = /* @__PURE__ */ new Map();
  const pollIntervalMs = Math.max(100, config.pollIntervalMs || 3e3);
  let adapter;
  async function getTask(taskId, options = {}) {
    options.signal?.throwIfAborted();
    const id = String(taskId || "").trim();
    if (!id) throw new Error("任务 ID 不能为空");
    const local = localTasks.get(id)?.task;
    if (local && !PENDING_STATUSES.has(local.status)) return local;
    if (!adapter.getTask) {
      if (local) return local;
      throw new Error(`${preset.name} 不支持查询任务 ${id}`);
    }
    const task = await adapter.getTask(channel, id, options);
    localTasks.set(id, { task, channelId: channel.id, at: Date.now() });
    return task;
  }
  async function settle(task, waitSeconds, _channel, signal) {
    if (!PENDING_STATUSES.has(task.status) || waitSeconds <= 0) return task;
    const deadline = Date.now() + waitSeconds * 1e3;
    let current = task;
    let queryError = null;
    while (PENDING_STATUSES.has(current.status) && Date.now() < deadline) {
      await abortableSleep(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())), signal);
      try {
        current = await getTask(task.id, { model: task.model, type: task.type, signal });
        queryError = null;
      } catch (error) {
        signal?.throwIfAborted();
        queryError = { message: redact(messageOf(error), apiKey), code: error?.code, at: Date.now(), failures: 1 };
        break;
      }
    }
    return queryError ? { ...current, queryError } : current;
  }
  if (preset.provider === "minimax") {
    const driver = createMiniMaxDriver({ request, settle, localTasks });
    adapter = {
      catalog: (current) => driverCatalog(current, preset.models),
      probeConnection: (current, signal) => probeMiniMaxConnection(current, signal),
      generateImage: async (current, input) => driver.generateImage(current, input),
      generateVideo: async (current, input) => driver.generateVideo(current, input),
      getTask: async (current, taskId, options) => driver.queryVideoTask(current, taskId, options?.signal)
    };
  } else if (preset.provider === "openai" || preset.provider === "siliconflow") {
    adapter = createOpenAiAdapter(localTasks);
  } else {
    const factories = {
      metaso: createMetasoAdapter,
      volcengine: createVolcengineAdapter,
      aliyun: createAliyunAdapter,
      kling: createKlingAdapter,
      zhipu: createZhipuAdapter,
      vidu: createViduAdapter,
      tencent: createTencentAdapter,
      baidu: createBaiduAdapter,
      google: createGoogleAdapter
    };
    const factory = factories[preset.provider];
    if (!factory) throw new Error(`${preset.name} 的适配器尚未实现`);
    adapter = factory(localTasks);
  }
  function driverCatalog(current, models) {
    void current;
    return models.map((model) => ({ ...model, channelId: channel.id, channelName: channel.name, driver: channel.driver }));
  }
  async function generateImage(input) {
    if (!adapter.generateImage || !preset.imageModel) throw new Error(`${preset.name} 不支持图片生成`);
    const model = input.model || preset.imageModel;
    const task = await adapter.generateImage(channel, { ...input, model });
    return preset.provider !== "minimax" && (input.waitSeconds || 0) > 0 ? settle(task, input.waitSeconds, channel, input.signal) : task;
  }
  async function generateVideo(input) {
    if (!adapter.generateVideo || !preset.videoModel) throw new Error(`${preset.name} 不支持视频生成，仅提供图片能力`);
    const model = input.model || preset.videoModel;
    const task = await adapter.generateVideo(channel, { ...input, model });
    return preset.provider !== "minimax" && (input.waitSeconds || 0) > 0 ? settle(task, input.waitSeconds, channel, input.signal) : task;
  }
  return {
    provider: preset.id,
    preset,
    listModels(options = {}) {
      options.signal?.throwIfAborted();
      const rows = adapter.catalog(channel);
      return options.type ? rows.filter((model) => model.type === options.type) : rows;
    },
    async discoverModels(options = {}) {
      options.signal?.throwIfAborted();
      if (adapter.discoverModels) return adapter.discoverModels(channel, options.signal);
      return adapter.catalog(channel).map((model) => ({ id: model.id, type: model.type }));
    },
    async probeConnection(options = {}) {
      options.signal?.throwIfAborted();
      if (!adapter.probeConnection) {
        throw Object.assign(new Error(`${preset.name} 暂不支持自动连接探测`), { code: "probe_unsupported" });
      }
      const result = await adapter.probeConnection(channel, options.signal);
      return { ...result, provider: preset.id };
    },
    generateImage,
    generateVideo,
    getTask,
    waitForTask: (taskId, options = {}) => settle(
      localTasks.get(taskId)?.task || {
        id: taskId,
        object: "media.task",
        provider: preset.provider,
        model: options.model || "",
        type: options.type || "video",
        status: "running",
        progress: 0,
        created_at: Math.floor(Date.now() / 1e3),
        finished_at: null,
        artifacts: [],
        error: null,
        request_id: taskId,
        channel_id: channel.id
      },
      options.waitSeconds ?? 60,
      channel,
      options.signal
    ),
    async cancelTask(taskId, options = {}) {
      if (!adapter.cancelTask) throw new Error(`${preset.name} 不支持远端取消，可中断本地等待`);
      const task = await adapter.cancelTask(channel, taskId, options);
      localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
      return task;
    }
  };
}

// src/host/media/catalog.ts
var MODELS_TTL_MS = 5 * 60 * 1e3;
function createModelCatalog({
  registry,
  request: request3,
  modelCache,
  listSdkModels,
  probeSdkConnection
}) {
  const { channelById, requireChannel, enabledChannels } = registry;
  async function listModels({ category, refresh = false, channelId, signal } = {}) {
    const rows = [];
    const targets = channelId ? [requireChannel(channelById(channelId))] : enabledChannels();
    for (const channel of targets) {
      signal?.throwIfAborted();
      if (channel.driver !== "mote") {
        for (const model of listSdkModels(channel)) rows.push(model);
        continue;
      }
      const cached = modelCache.get(channel.id);
      const fresh = cached && Date.now() - cached.at < MODELS_TTL_MS;
      if (!fresh || refresh) {
        const data = await request3(channel, "/media/v1/models", { signal });
        const list = data && Array.isArray(data.data) ? data.data : [];
        modelCache.set(channel.id, { at: Date.now(), rows: list });
      }
      const cachedRows = modelCache.get(channel.id);
      for (const row of cachedRows ? cachedRows.rows : []) {
        rows.push({
          id: row.id,
          channelId: channel.id,
          channelName: channel.name,
          driver: channel.driver,
          type: row.type,
          provider: row.provider,
          sync: row.sync === true,
          supportsCancel: row.supports_cancel === true,
          parameters: row.parameters && typeof row.parameters === "object" ? row.parameters : {},
          references: Array.isArray(row.references) ? row.references : [],
          providerOptions: row.provider_options_schema ?? null
        });
      }
    }
    return typeof category === "string" && category !== "" ? rows.filter((row) => row.type === category) : rows;
  }
  function modelInfo(models, modelId) {
    return models.find((row) => row.id === modelId) || null;
  }
  async function probeConnection({ driver, baseUrl, apiKey, channelId, signal } = {}) {
    const stored = channelId ? channelById(channelId) : void 0;
    const effectiveDriver = String(driver || stored?.driver || "minimax");
    const effectiveBase = trimBase2(baseUrl || "") || stored?.baseUrl || "";
    const effectiveKey = String(apiKey || "").trim() || stored?.apiKey || "";
    if (effectiveBase === "") throw new Error("base URL is required");
    if (effectiveKey === "") throw new Error("API key is required");
    const channel = {
      id: stored?.id || channelId || effectiveDriver,
      name: stored?.name || effectiveDriver,
      driver: effectiveDriver,
      baseUrl: effectiveBase,
      apiKey: effectiveKey,
      models: stored?.models || [],
      enabled: true
    };
    try {
      signal?.throwIfAborted();
      if (effectiveDriver !== "mote") return await probeSdkConnection(channel, signal);
      const data = await request3(channel, "/media/v1/models", { signal, timeoutMs: 2e4, retries: 0 });
      const rows = Array.isArray(data?.data) ? data.data : [];
      return {
        provider: "mote",
        models: rows.map((row) => {
          const id = String(row?.id || "").trim();
          return {
            id,
            type: typeof row?.type === "string" ? row.type : IMAGE_ID_HINTS.test(id) ? "image" : "other"
          };
        }).filter((row) => row.id !== "")
      };
    } catch (error) {
      signal?.throwIfAborted();
      throw Object.assign(new Error(redact(messageOf(error), effectiveKey)), {
        cause: error,
        code: error?.code
      });
    }
  }
  return { listModels, modelInfo, probeConnection };
}

// src/host/media/tasks.ts
var PENDING_STATUSES2 = /* @__PURE__ */ new Set(["queued", "running", "reconciling"]);
function createMediaTasks({
  request: request3,
  enabledChannels,
  localTasks,
  getPollIntervalMs,
  queryMinimaxVideo,
  cancelSdkTask
}) {
  function localTask(id) {
    const hit = localTasks.get(id);
    return hit ? hit.task : void 0;
  }
  async function queryByChannel(channel, taskId, signal, options = {}) {
    if (channel.driver !== "mote" && queryMinimaxVideo) {
      return queryMinimaxVideo(channel, taskId, signal, options);
    }
    return request3(channel, `/media/v1/tasks/${encodeURIComponent(taskId)}`, { signal });
  }
  async function getTask(id, channelId, signal, options = {}) {
    signal?.throwIfAborted();
    if (typeof id !== "string" || id.trim() === "") throw new Error("task id is required");
    const local = localTask(id.trim());
    if (local && !PENDING_STATUSES2.has(local.status)) return local;
    const taskId = id.trim();
    const candidates = enabledChannels().filter((channel) => !channelId || channel.id === channelId);
    if (candidates.length === 0) throw new Error("未配置可用的 MiniMax 或媒体任务查询渠道");
    let lastError = null;
    for (const channel of candidates) {
      try {
        return await queryByChannel(channel, taskId, signal, options);
      } catch (error) {
        signal?.throwIfAborted();
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("task not found");
  }
  async function getTasks(ids, signal) {
    const list = Array.isArray(ids) ? ids.slice(0, 50) : [];
    const results = [];
    for (const id of list) {
      signal?.throwIfAborted();
      try {
        results.push({ id, task: await getTask(String(id), void 0, signal) });
      } catch (error) {
        signal?.throwIfAborted();
        results.push({ id, error: messageOf2(error) });
      }
    }
    return results;
  }
  async function cancelTask(id, channelId, signal) {
    signal?.throwIfAborted();
    if (typeof id !== "string" || id.trim() === "") throw new Error("task id is required");
    const local = localTask(id.trim());
    if (local && !PENDING_STATUSES2.has(local.status)) throw new Error("同步生成结果不支持取消");
    const taskId = id.trim();
    const candidates = enabledChannels().filter((channel) => (channel.driver === "mote" || channel.driver === "metaso") && (!channelId || channel.id === channelId));
    if (candidates.length === 0) {
      throw new Error("当前渠道不支持远端取消任务，可中断本地等待或前往控制台查看");
    }
    let lastError = null;
    for (const channel of candidates) {
      try {
        if (channel.driver !== "mote" && cancelSdkTask) return await cancelSdkTask(channel, taskId, signal);
        return await request3(channel, `/media/v1/tasks/${encodeURIComponent(taskId)}/cancel`, { method: "POST", signal });
      } catch (error) {
        signal?.throwIfAborted();
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("task not found");
  }
  async function settle(task, waitSeconds, channel, signal) {
    if (!task || typeof task.id !== "string") return task;
    if (!PENDING_STATUSES2.has(task.status)) return task;
    const budgetMs = Math.max(0, waitSeconds) * 1e3;
    if (budgetMs === 0) return task;
    const deadline = Date.now() + budgetMs;
    let current = task;
    let queryError = null;
    let failures = 0;
    while (PENDING_STATUSES2.has(current.status) && Date.now() < deadline) {
      await abortableSleep2(Math.min(getPollIntervalMs(), Math.max(0, deadline - Date.now())), signal);
      try {
        current = channel ? await queryByChannel(channel, task.id, signal, { model: task.model, type: task.type }) : await getTask(task.id, void 0, signal);
        failures = 0;
        queryError = null;
      } catch (error) {
        signal?.throwIfAborted();
        failures += 1;
        queryError = {
          message: messageOf2(error),
          code: error?.code,
          at: Date.now(),
          failures
        };
        break;
      }
    }
    return queryError ? { ...current, queryError } : current;
  }
  return { localTask, getTask, getTasks, cancelTask, settle };
}

// src/host/media/service.ts
function createMediaService(initialConfig, getDefaultWorkspaceDir, isChannelVerified) {
  const modelCache = /* @__PURE__ */ new Map();
  const clientCache = /* @__PURE__ */ new Map();
  const localTasks = /* @__PURE__ */ new Map();
  const registry = createChannelRegistry(
    initialConfig,
    () => {
      modelCache.clear();
      clientCache.clear();
    },
    getDefaultWorkspaceDir,
    isChannelVerified
  );
  const { configure, status, channels, channelById, requireChannel, channelForModel, resolveOutputDir, getConfig } = registry;
  function createSdkClient(channel) {
    const provider = channel.driver === "openai-images" ? channel.id === "siliconflow" ? "siliconflow" : "openai" : channel.driver === "minimax" ? channel.id === "minimax-cn" ? "minimax-cn" : "minimax" : channel.driver;
    return createCreatorClient({
      provider,
      apiKey: channel.apiKey,
      baseUrl: channel.baseUrl,
      pollIntervalMs: getConfig().pollIntervalMs
    });
  }
  function clientForChannel(channel) {
    const cached = clientCache.get(channel.id);
    if (cached) return cached;
    const client = createSdkClient(channel);
    clientCache.set(channel.id, client);
    return client;
  }
  const { listModels, modelInfo, probeConnection } = createModelCatalog({
    registry,
    request: request2,
    modelCache,
    listSdkModels: (channel) => clientForChannel(channel).listModels(),
    probeSdkConnection: (channel, signal) => createSdkClient(channel).probeConnection({ signal })
  });
  const { getTask, getTasks, cancelTask, settle, localTask } = createMediaTasks({
    request: request2,
    enabledChannels: registry.enabledChannels,
    localTasks,
    getPollIntervalMs: () => getConfig().pollIntervalMs,
    queryMinimaxVideo: (channel, taskId, signal, options) => clientForChannel(channel).getTask(taskId, { signal, ...options }),
    cancelSdkTask: (channel, taskId, signal) => clientForChannel(channel).cancelTask(taskId, { type: "video", signal })
  });
  const moteDriver = createMoteDriver({ request: request2, settle });
  async function persistInlineArtifacts(task) {
    const dir = resolveOutputDir();
    await mkdir2(dir, { recursive: true });
    for (const [index, artifact] of (task.artifacts || []).entries()) {
      if (typeof artifact.url !== "string" || !artifact.url.startsWith("data:")) continue;
      const match = /^data:([^;,]+)?;base64,(.*)$/s.exec(artifact.url);
      if (!match) continue;
      const bytes = Buffer.from(match[2] || "", "base64");
      const mimeType = artifact.mime_type || match[1] || sniffMime2(bytes);
      const localPath = join5(dir, `${task.id}-${index}.${extensionFor({ mime_type: mimeType })}`);
      await writeFile2(localPath, bytes);
      artifact.mime_type = mimeType;
      artifact.local_path = localPath;
      artifact.url = artifactUrlFor(localPath, dir);
      artifact.url_type = "local";
    }
    return task;
  }
  function sdkInput(input) {
    return {
      ...input,
      onAccepted: async (task) => {
        await persistInlineArtifacts(task);
        localTasks.set(task.id, { task, channelId: task.channel_id, at: Date.now() });
        await input.onAccepted?.(task);
      }
    };
  }
  async function saveArtifacts(task, options = {}) {
    const requestedDir = typeof options.outputDir === "string" ? options.outputDir.trim() : "";
    if (requestedDir && !isAbsolute2(requestedDir)) {
      throw Object.assign(new Error("保存目录必须是绝对路径"), { code: "invalid_output_dir" });
    }
    return downloadTaskArtifacts(task, requestedDir || resolveOutputDir(), options);
  }
  async function generateImage(input) {
    if (input.n !== void 0 && input.n !== 1) {
      throw Object.assign(new Error("每个图片任务只支持单图；多张图片请分别创建独立任务"), { code: "single_image_required" });
    }
    const normalizedInput = { ...input, n: 1 };
    const catalog = normalizedInput.catalog || await listModels({ category: "image", signal: normalizedInput.signal });
    const modelId = normalizedInput.model || getConfig().imageModel || (catalog[0] ? catalog[0].id : "");
    if (modelId === "") throw new Error("没有可用的图片模型，请先配置 MiniMax 或兼容渠道密钥");
    const selectedChannel = normalizedInput.channelId || (!normalizedInput.model ? getConfig().imageChannelId : "");
    const channel = selectedChannel ? requireChannel(channelById(selectedChannel)) : channelForModel(modelId, catalog);
    if (channel.driver === "mote") {
      return moteDriver.generateImage(channel, { ...normalizedInput, model: modelId });
    }
    return clientForChannel(channel).generateImage(sdkInput({ ...normalizedInput, model: modelId }));
  }
  async function generateVideo(input) {
    const catalog = input.catalog || await listModels({ category: "video", signal: input.signal });
    const modelId = input.model || getConfig().videoModel || (catalog[0] ? catalog[0].id : "");
    if (modelId === "") throw new Error("没有可用的视频模型，请先配置 MiniMax 渠道密钥");
    const selectedChannel = input.channelId || (!input.model ? getConfig().videoChannelId : "");
    const channel = selectedChannel ? requireChannel(channelById(selectedChannel)) : channelForModel(modelId, catalog);
    if (channel.driver === "mote") {
      return moteDriver.generateVideo(channel, { ...input, model: modelId });
    }
    return clientForChannel(channel).generateVideo(sdkInput({ ...input, model: modelId }));
  }
  return {
    configure,
    getConfig,
    status,
    channels,
    channelById,
    listModels,
    probeConnection,
    modelInfo,
    generateImage,
    generateVideo,
    getTask,
    getTasks,
    cancelTask,
    settle,
    saveArtifacts,
    resolveOutputDir,
    localTask
  };
}

// src/host/media/submissions.ts
import { createHash, randomUUID as randomUUID6 } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync as mkdirSync3,
  openSync,
  readdirSync,
  readFileSync as readFileSync3,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync as writeFileSync3
} from "node:fs";
import { isAbsolute as isAbsolute3, join as join6, relative as relative2, resolve as resolve4 } from "node:path";

// src/host/media/task-view.ts
function trimTask(task) {
  if (!task || typeof task !== "object") return task;
  const artifacts = Array.isArray(task.artifacts) ? task.artifacts.map((artifact) => ({
    index: artifact.index,
    kind: artifact.kind,
    state: artifact.state,
    mimeType: artifact.mime_type,
    url: artifact.url,
    urlType: artifact.url_type,
    expiresAt: artifact.expires_at ?? null
  })) : [];
  return {
    id: task.id,
    type: task.type,
    model: task.model,
    status: task.status,
    progress: task.progress,
    createdAt: task.created_at ?? null,
    finishedAt: task.finished_at ?? null,
    artifacts,
    error: task.error === null || task.error === void 0 ? null : {
      code: task.error.code,
      message: task.error.message,
      stage: task.error.stage,
      retryable: task.error.retryable
    },
    warnings: Array.isArray(task.warnings) ? task.warnings.map((warning) => ({
      index: warning.index,
      code: warning.code,
      message: warning.message
    })) : [],
    billing: task.billing ?? null,
    queryError: task.queryError ? {
      message: String(task.queryError.message ?? ""),
      code: task.queryError.code ?? null,
      at: task.queryError.at ?? null,
      failures: Number(task.queryError.failures ?? 1)
    } : null,
    requestId: task.request_id ?? null,
    inlined: Number.isFinite(task.inlined) ? task.inlined : 0
  };
}
function summarize(task) {
  if (!task || typeof task !== "object") return "no task";
  const head = `${task.model ?? "model"} ${task.type ?? ""} ${task.id ?? ""} → ${task.status ?? "unknown"}`;
  if (task.error && typeof task.error.message === "string") return `${head} (${task.error.message})`;
  const count = Array.isArray(task.artifacts) ? task.artifacts.filter((a) => a.state === "available").length : 0;
  const warnings = Array.isArray(task.warnings) ? task.warnings.length : 0;
  if (count > 0) return `${head}, ${count} artifact(s) ready${warnings > 0 ? `, ${warnings} item(s) failed` : ""}`;
  if (PENDING_STATUSES2.has(task.status)) return `${head}, still generating`;
  return head;
}

// src/host/media/submissions.ts
function failure(message, code) {
  return Object.assign(new Error(message), { code });
}
function unknownFailure(message) {
  return Object.assign(new Error(message), { code: "submission_unknown", submissionUnknown: true });
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonical(value[key])])
    );
  }
  return value;
}
function createSubmissionStore(directory, media) {
  const active = /* @__PURE__ */ new Map();
  const downloads = /* @__PURE__ */ new Map();
  const paths = (id) => {
    if (typeof id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) {
      throw failure("submissionId is required", "submission_id_required");
    }
    const name2 = createHash("sha256").update(id).digest("hex");
    return { record: join6(directory, `${name2}.json`), claim: join6(directory, `${name2}.lock`) };
  };
  function read(id) {
    const filePath = paths(id).record;
    try {
      const entry = JSON.parse(readFileSync3(filePath, "utf8"));
      if (entry.id !== id || !entry.snapshot) throw new Error("invalid record");
      return entry;
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw failure("生成记录不可读，请保留提交标识并核实结果", "submission_store_unavailable");
    }
  }
  function update(id, patch) {
    const entry = read(id);
    if (!entry) throw failure("生成记录不存在", "submission_not_found");
    const next = { ...entry, ...patch, updatedAt: Date.now() };
    if (entry.task && !PENDING_STATUSES2.has(entry.task.status) && patch.task && PENDING_STATUSES2.has(patch.task.status)) {
      next.task = entry.task;
    }
    const filePath = paths(id).record;
    const temporary = `${filePath}.${randomUUID6()}.tmp`;
    writeFileSync3(temporary, JSON.stringify(next), { mode: 384 });
    renameSync(temporary, filePath);
    return next;
  }
  function view(entry, includeSnapshot = false) {
    let state = entry.state;
    if (state === "prepared" && existsSync(paths(entry.id).claim)) state = active.has(entry.id) ? "submitting" : "unknown";
    if (state === "submitting" && !active.has(entry.id) && !entry.task) state = "unknown";
    return {
      id: entry.id,
      state,
      channelId: entry.snapshot.channelId,
      kind: entry.snapshot.kind,
      model: entry.snapshot.model,
      createdAt: entry.createdAt,
      snapshotAvailable: true,
      task: entry.task ? trimTask(entry.task) : null,
      error: entry.error || (state === "unknown" ? { code: "submission_unknown", message: "提交结果待核实，请恢复查询，避免重复生成" } : null),
      ...entry.context?.source === "chat" ? {
        source: "chat",
        creation: {
          prompt: entry.snapshot.prompt,
          originalPrompt: entry.snapshot.originalPrompt || entry.snapshot.prompt,
          params: Object.fromEntries(
            Object.entries(entry.snapshot.params).filter(([key]) => !["providerOptions", "waitSeconds"].includes(key))
          )
        },
        saved: entry.saved || []
      } : {},
      ...includeSnapshot ? { snapshot: entry.snapshot } : {}
    };
  }
  function prepare(id, raw, context) {
    paths(id);
    if (!raw || !["image", "video"].includes(raw.kind) || typeof raw.model !== "string" || !raw.model || typeof raw.prompt !== "string" || !raw.prompt.trim()) {
      throw failure("生成输入不完整", "invalid_snapshot");
    }
    const channel = media.channelById(raw.channelId);
    if (!channel || !channel.enabled || !channel.apiKey) throw failure("请选择已配置的渠道和模型", "channel_unavailable");
    if (raw.params !== void 0 && (!raw.params || typeof raw.params !== "object" || Array.isArray(raw.params)) || raw.references !== void 0 && !Array.isArray(raw.references)) {
      throw failure("生成参数或参考素材格式错误", "invalid_snapshot");
    }
    const snapshot = JSON.parse(JSON.stringify({
      kind: raw.kind,
      channelId: channel.id,
      model: raw.model,
      prompt: raw.prompt.trim(),
      params: raw.params && typeof raw.params === "object" && !Array.isArray(raw.params) ? raw.params : {},
      references: Array.isArray(raw.references) ? raw.references : [],
      ...typeof raw.originalPrompt === "string" ? { originalPrompt: raw.originalPrompt } : {}
    }));
    const encoded = JSON.stringify(snapshot);
    if (Buffer.byteLength(encoded) > 4 * 1024 * 1024) throw failure("输入快照超过 4 MiB，请减少或压缩参考素材", "snapshot_too_large");
    const fingerprint = createHash("sha256").update(JSON.stringify(canonical(snapshot))).digest("hex");
    const existing = read(id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw failure("同一提交标识不能用于不同输入", "submission_conflict");
      return view(existing);
    }
    if (existsSync(paths(id).claim)) throw failure("提交标记已存在，结果待核实", "submission_unknown");
    snapshot.references = snapshot.references.map((reference) => {
      if (!reference || typeof reference !== "object" || !["image", "video", "audio"].includes(reference.type) || !(reference.url || reference.file_id || reference.asset_id)) {
        throw failure("参考素材不完整", "invalid_reference");
      }
      if (typeof reference.url !== "string" || !reference.url.startsWith(`${ASSET_PATH}?`)) return reference;
      const requested = new URL(reference.url, "http://owned.invalid").searchParams.get("path");
      const outputDirectory = media.resolveOutputDir();
      const target = requested ? resolve4(outputDirectory, requested) : outputDirectory;
      const rel = relative2(outputDirectory, target);
      if (!rel || rel.startsWith("..") || isAbsolute3(rel) || reference.type !== "image") throw failure("本地参考素材路径无效", "invalid_reference");
      const actual = realpathSync(target);
      const actualRelative = relative2(realpathSync(outputDirectory), actual);
      if (!actualRelative || actualRelative.startsWith("..") || isAbsolute3(actualRelative)) throw failure("本地参考素材路径无效", "invalid_reference");
      if (statSync(actual).size > 25e5) throw failure("本地参考图过大，请压缩后重试", "snapshot_too_large");
      const bytes = readFileSync3(actual);
      return { ...reference, url: `data:${sniffMime2(bytes)};base64,${bytes.toString("base64")}` };
    });
    if (Buffer.byteLength(JSON.stringify(snapshot)) > 4 * 1024 * 1024) throw failure("输入快照超过 4 MiB，请压缩参考素材", "snapshot_too_large");
    mkdirSync3(directory, { recursive: true, mode: 448 });
    const entry = {
      id,
      snapshot,
      fingerprint,
      ...context ? { context } : {},
      upstreamKey: randomUUID6(),
      state: "prepared",
      dispatched: false,
      createdAt: Date.now()
    };
    try {
      writeFileSync3(paths(id).record, JSON.stringify(entry), { flag: "wx", mode: 384 });
    } catch (error) {
      if (error.code !== "EEXIST") throw failure("无法保存输入快照，未提交生成", "submission_store_unavailable");
      const winner = read(id);
      if (winner.fingerprint !== fingerprint) throw failure("同一提交标识不能用于不同输入", "submission_conflict");
      return view(winner);
    }
    return view(entry);
  }
  async function get(id, { includeSnapshot = false, includeContext = false, refresh = true, signal } = {}) {
    signal?.throwIfAborted();
    let entry = read(id);
    if (!entry) throw failure("生成记录不存在", "submission_not_found");
    if (refresh && entry.task?.id && PENDING_STATUSES2.has(entry.task.status)) {
      try {
        const task2 = await media.getTask(entry.task.id, entry.snapshot.channelId, signal, { model: entry.task.model, type: entry.task.type });
        entry = update(id, { task: task2, state: "accepted", error: null });
      } catch (error) {
        signal?.throwIfAborted();
        return { ...view(entry, includeSnapshot), ...includeContext ? { context: entry.context || null } : {}, queryError: error.message };
      }
    }
    return { ...view(entry, includeSnapshot), ...includeContext ? { context: entry.context || null } : {} };
  }
  async function generate(id, { signal } = {}) {
    signal?.throwIfAborted();
    if (active.has(id)) return active.get(id);
    let entry = read(id);
    if (!entry) throw failure("请先保存生成输入", "submission_not_found");
    if (entry.state === "accepted" || entry.state === "failed") return get(id, { signal });
    const claimPath = paths(id).claim;
    if (entry.state !== "prepared" || entry.dispatched) throw unknownFailure("提交结果待核实，请恢复查询，避免重复生成");
    let fd;
    try {
      fd = openSync(claimPath, "wx", 384);
    } catch (error) {
      if (error.code === "EEXIST") throw unknownFailure("提交结果待核实，请恢复查询，避免重复生成");
      throw failure("无法保存提交锁，未提交生成", "submission_store_unavailable");
    }
    try {
      writeFileSync3(fd, JSON.stringify({ id, at: Date.now() }));
    } finally {
      closeSync(fd);
    }
    const run = (async () => {
      entry = update(id, { state: "submitting" });
      const { snapshot } = entry;
      const input = {
        ...snapshot.params,
        model: snapshot.model,
        channelId: snapshot.channelId,
        prompt: snapshot.prompt,
        references: snapshot.references,
        idempotencyKey: entry.upstreamKey,
        signal,
        onDispatch: () => {
          entry = update(id, { dispatched: true });
        },
        onAccepted: (task2) => {
          entry = update(id, { dispatched: true, state: "accepted", task: task2, error: null });
        }
      };
      try {
        const task2 = snapshot.kind === "video" ? await media.generateVideo(input) : await media.generateImage(input);
        entry = update(id, { dispatched: true, state: "accepted", task: task2, error: null });
        return view(entry);
      } catch (error) {
        const latest = read(id);
        const dispatched = latest?.dispatched === true;
        const unknown = dispatched || error.code === "submission_unknown";
        const errorInfo = { code: error.code || "generate_failed", message: error.message };
        entry = update(id, { state: unknown ? "unknown" : "failed", error: errorInfo });
        if (unknown) throw Object.assign(new Error(error.message), { code: "submission_unknown", submissionUnknown: true });
        throw Object.assign(new Error(error.message), { code: error.code || "generate_failed", submissionUnknown: false });
      }
    })();
    active.set(id, run);
    try {
      return await run;
    } finally {
      active.delete(id);
    }
  }
  function task(id) {
    const entry = read(id);
    if (!entry?.task) throw failure("任务尚未生成，无法保存", "task_not_found");
    return entry.task;
  }
  async function save(id, { artifactIndex, outputDir, signal } = {}) {
    signal?.throwIfAborted();
    const downloadKey = `${id}:${outputDir || ""}`;
    if (artifactIndex === void 0 && downloads.has(downloadKey)) return downloads.get(downloadKey);
    const entry = read(id);
    if (!entry?.task) throw failure("任务尚未生成，无法保存", "task_not_found");
    const run = (async () => {
      const result = await media.saveArtifacts(entry.task, { artifactIndex, outputDir, signal });
      if (artifactIndex === void 0) {
        const ok = (result.saved || []).filter((item) => item.path && !item.error);
        if (ok.length > 0 && entry.context?.source === "chat") update(id, { saved: ok });
      }
      return result;
    })();
    if (artifactIndex !== void 0) return run;
    downloads.set(downloadKey, run);
    try {
      return await run;
    } finally {
      downloads.delete(downloadKey);
    }
  }
  function listChat(limit = 30) {
    if (!existsSync(directory)) return [];
    const entries = [];
    for (const name2 of readdirSync(directory)) {
      if (!name2.endsWith(".json")) continue;
      try {
        const entry = JSON.parse(readFileSync3(join6(directory, name2), "utf8"));
        if (entry?.context?.source === "chat" && entry.snapshot && entry.id) entries.push(entry);
      } catch {
      }
    }
    return entries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limit).map((entry) => view(entry));
  }
  return { prepare, generate, get, task, save, listChat };
}

// src/host/ui/bridge.ts
var CLIENT_TTL_MS = 25e3;
function createUiBridge() {
  let latestHeartbeat = null;
  let seq = 0;
  let pendingCommand = null;
  function recordHeartbeat(payload) {
    const now = Date.now();
    latestHeartbeat = {
      clientId: typeof payload.clientId === "string" && payload.clientId.trim() ? payload.clientId.trim() : "default",
      mainSlotReady: payload.mainSlotReady === true,
      layoutAvailable: payload.layoutAvailable === true,
      activePanelId: typeof payload.activePanelId === "string" ? payload.activePanelId : null,
      activeMode: payload.activeMode || "image",
      activeWorkspace: typeof payload.activeWorkspace === "string" ? payload.activeWorkspace : "",
      activeSessionId: typeof payload.activeSessionId === "string" ? payload.activeSessionId : "",
      lastSeenAt: now
    };
    return latestHeartbeat;
  }
  function isClientReady(now = Date.now()) {
    if (!latestHeartbeat) {
      return { ready: false, reason: "未检测到活跃的 DSH Web Client 心跳（可能处于 CLI headless 模式或浏览器未打开）", heartbeat: null };
    }
    if (now - latestHeartbeat.lastSeenAt > CLIENT_TTL_MS) {
      return { ready: false, reason: "DSH Web Client 心跳已超时，请刷新或保持浏览器标签页打开", heartbeat: latestHeartbeat };
    }
    if (!latestHeartbeat.mainSlotReady) {
      return { ready: false, reason: "目标 DSH Web Client 尚未成功挂载 main 工作台槽位", heartbeat: latestHeartbeat };
    }
    return { ready: true, heartbeat: latestHeartbeat };
  }
  function requestUiAction(action, { mode, workspace } = {}) {
    const status = isClientReady();
    if (!status.ready) {
      return {
        ok: false,
        clientReady: false,
        code: "CLIENT_NOT_CONNECTED",
        message: status.reason || "Web Client 槽位未就绪",
        heartbeat: status.heartbeat
      };
    }
    seq += 1;
    pendingCommand = {
      seq,
      action,
      ...mode ? { mode } : {},
      ...workspace ? { workspace } : {},
      updatedAt: Date.now()
    };
    return {
      ok: true,
      clientReady: true,
      message: action === "open" ? `已请求打开 MyCreator 创作控制台${mode ? `（模式：${mode}）` : ""}` : "已请求关闭 MyCreator 创作控制台并返回对话",
      command: pendingCommand,
      heartbeat: status.heartbeat
    };
  }
  function getUiState() {
    const status = isClientReady();
    return {
      clientReady: status.ready,
      heartbeat: status.heartbeat,
      uiCommand: pendingCommand
    };
  }
  return { recordHeartbeat, isClientReady, requestUiAction, getUiState };
}

// src/host/routes/api.ts
import { randomUUID as randomUUID8 } from "node:crypto";

// src/host/workspace/preflight.ts
import { execFile } from "node:child_process";
import { existsSync as existsSync2 } from "node:fs";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var cachedReport = null;
var CACHE_TTL_MS = 6e4;
async function probeBinary(candidates, args, timeoutMs = 2500) {
  for (const cmd of candidates) {
    try {
      const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: timeoutMs });
      const line = `${stdout || ""}
${stderr || ""}`.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      return { ok: true, command: cmd, version: line ? line.slice(0, 120) : "available" };
    } catch {
    }
  }
  return { ok: false };
}
async function probePlaywright() {
  try {
    const pkg = "playwright-core";
    await import(pkg);
    return { ok: true, command: "playwright-core", version: "installed" };
  } catch {
    return { ok: false, note: "可选依赖 playwright-core 未安装；仍可使用内建浏览器沙箱试玩" };
  }
}
async function runPreflight({ refresh = false } = {}) {
  if (!refresh && cachedReport && Date.now() - cachedReport.checkedAt < CACHE_TTL_MS) {
    return cachedReport;
  }
  const wechatCandidates = ["wechatide", "cli"];
  if (process.platform === "darwin" && existsSync2("/Applications/wechatwebdevtools.app/Contents/MacOS/cli")) {
    wechatCandidates.push("/Applications/wechatwebdevtools.app/Contents/MacOS/cli");
  }
  const [python, ffmpeg, ffprobe, playwright, wechatide, gh, cloudflared] = await Promise.all([
    probeBinary(["python3", "python"], ["--version"]),
    probeBinary(["ffmpeg"], ["-version"]),
    probeBinary(["ffprobe"], ["-version"]),
    probePlaywright(),
    probeBinary(wechatCandidates, ["--version"]),
    probeBinary(["gh"], ["--version"]),
    probeBinary(["cloudflared"], ["--version"])
  ]);
  cachedReport = {
    checkedAt: Date.now(),
    python,
    ffmpeg,
    ffprobe,
    playwright,
    wechatide,
    gh,
    cloudflared
  };
  return cachedReport;
}

// src/host/workspace/projects.ts
import { copyFileSync, cpSync, existsSync as existsSync3, mkdirSync as mkdirSync4, readdirSync as readdirSync2, readFileSync as readFileSync4, realpathSync as realpathSync2, statSync as statSync2, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname, extname, isAbsolute as isAbsolute4, join as join7, relative as relative3, resolve as resolve5 } from "node:path";
import { fileURLToPath } from "node:url";

// src/host/workspace/views.ts
function classifyName(rel) {
  const norm = rel.replace(/\\/g, "/");
  const base = norm.split("/").pop() || norm;
  if (/大纲/.test(norm) || /outline/i.test(norm)) return { view: "outline", label: "大纲" };
  if (/正文/.test(norm) || /^第\d+章/.test(base) || base === "正文.md") return { view: "body", label: "正文" };
  if (/时间线|追踪|timeline/i.test(norm)) return { view: "timeline", label: "追踪" };
  if (/设定|角色|世界观/.test(norm)) return { view: "settings", label: "设定" };
  return { view: "other", label: base };
}
function classifyFiles(files) {
  return files.map((f) => {
    const { view, label } = classifyName(f.path);
    return { ...f, view, label };
  });
}

// src/host/workspace/zip.ts
import { deflateRawSync, crc32 as zlibCrc32 } from "node:zlib";
import { createHash as createHash2 } from "node:crypto";
function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n, 0);
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}
function dosDateTime(d = /* @__PURE__ */ new Date()) {
  const time = (d.getHours() & 31) << 11 | (d.getMinutes() & 63) << 5 | Math.floor(d.getSeconds() / 2) & 31;
  const date = (d.getFullYear() - 1980 & 127) << 9 | (d.getMonth() + 1 & 15) << 5 | d.getDate() & 31;
  return { time, date };
}
function crcOf(buf) {
  if (typeof zlibCrc32 === "function") return zlibCrc32(buf) >>> 0;
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i] ?? 0;
    for (let k = 0; k < 8; k++) c = c >>> 1 ^ 3988292384 & -(c & 1);
  }
  return ~c >>> 0;
}
function buildZip(entries) {
  const { time, date } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name2 = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, "utf8");
    let compressed = raw;
    let method = 0;
    try {
      const deflated = deflateRawSync(raw, { level: 9 });
      if (deflated.length < raw.length) {
        compressed = deflated;
        method = 8;
      }
    } catch {
    }
    const crc = crcOf(raw);
    const local = Buffer.concat([
      u32(67324752),
      u16(20),
      u16(0),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(name2.length),
      u16(0),
      name2,
      compressed
    ]);
    const central = Buffer.concat([
      u32(33639248),
      u16(20),
      u16(20),
      u16(0),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(name2.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name2
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(101010256),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0)
  ]);
  return Buffer.concat([...locals, centralDir, end]);
}
function sha12(data) {
  return createHash2("sha256").update(data).digest("hex").slice(0, 12);
}

// src/host/workspace/projects.ts
var SKIP_DIRS = /* @__PURE__ */ new Set([".git", "node_modules", ".next", "dist", "build", ".DS_Store", "__pycache__", ".studio", "export"]);
function resolveBundledCollectorDir() {
  let cur = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i += 1) {
    const candidate = join7(cur, "templates", "game", "collector");
    if (existsSync3(join7(candidate, "game.json"))) return candidate;
    cur = dirname(cur);
  }
  return null;
}
function resolveInsideRoot(rootDir, relPath) {
  const root = realpathSync2(resolve5(rootDir));
  const candidate = resolve5(root, relPath);
  const rel = relative3(root, candidate);
  if (!rel || rel.startsWith("..") || isAbsolute4(rel)) {
    throw new Error(`路径越界：${relPath}`);
  }
  if (existsSync3(candidate)) {
    const actual = realpathSync2(candidate);
    const actualRel = relative3(root, actual);
    if (!actualRel || actualRel.startsWith("..") || isAbsolute4(actualRel)) {
      throw new Error(`符号链接越界：${relPath}`);
    }
    return actual;
  }
  const parent = dirname(candidate);
  if (existsSync3(parent)) {
    const actualParent = realpathSync2(parent);
    const parentRel = relative3(root, actualParent);
    if (parentRel.startsWith("..") || isAbsolute4(parentRel)) {
      throw new Error(`父目录越界：${relPath}`);
    }
  }
  return candidate;
}
function mimeOfAsset(file) {
  const ext = extname(file).toLowerCase();
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  return "application/octet-stream";
}
function inlineSafe(text) {
  return text.replace(/<\/(script)/giu, "<\\/$1").replace(/<!--/gu, "<\\!--");
}
function escapeHtml(text) {
  return text.replace(/[&<>"]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] || c);
}
function walkFiles(baseDir, rootDir, maxFiles = 600, depth = 0, out = []) {
  if (depth > 8 || out.length >= maxFiles || !existsSync3(baseDir)) return out;
  let entries;
  try {
    entries = readdirSync2(baseDir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN"));
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.name.startsWith(".") && entry.name !== ".story") continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join7(baseDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, maxFiles, depth + 1, out);
      continue;
    }
    if (!entry.isFile()) continue;
    let size = 0;
    try {
      size = statSync2(full).size;
    } catch {
      continue;
    }
    const rel = relative3(rootDir, full).replace(/\\/g, "/");
    const ext = extname(entry.name).toLowerCase();
    const topGroup = rel.includes("/") ? rel.split("/")[0] : "根目录";
    let words;
    if ((ext === ".md" || ext === ".txt") && size <= 512 * 1024) {
      try {
        const text = readFileSync4(full, "utf8");
        words = text.replace(/\s+/g, "").length;
      } catch {
        words = void 0;
      }
    }
    out.push({ path: rel, name: entry.name, group: topGroup, size, ext, words });
  }
  return out;
}
function findGameProjects(rootDir) {
  const results = [];
  const checkDir = (dir, relName) => {
    const manifestPath = join7(dir, "game.json");
    if (!existsSync3(manifestPath)) return;
    try {
      const data = JSON.parse(readFileSync4(manifestPath, "utf8"));
      const buildFile = existsSync3(join7(dir, "build", "index.html")) ? join7(dir, "build", "index.html") : existsSync3(join7(dir, "dist", "index.html")) ? join7(dir, "dist", "index.html") : "";
      const buildRel = buildFile ? relative3(rootDir, buildFile).replace(/\\/g, "/") : void 0;
      let lastBuild = null;
      const lastBuildPath = join7(dir, ".studio", "last-build.json");
      if (existsSync3(lastBuildPath)) {
        try {
          lastBuild = JSON.parse(readFileSync4(lastBuildPath, "utf8"));
        } catch {
          lastBuild = null;
        }
      }
      let versionsCount = 0;
      const versionsDir = join7(dir, ".studio", "versions");
      if (existsSync3(versionsDir)) {
        try {
          versionsCount = readdirSync2(versionsDir).filter((f) => f.endsWith(".json")).length;
        } catch {
          versionsCount = 0;
        }
      }
      const slotEntries = Object.entries(data.slots && typeof data.slots === "object" ? data.slots : {});
      results.push({
        name: relName,
        dir: relName,
        title: typeof data.title === "string" && data.title ? data.title : relName,
        template: typeof data.template === "string" ? data.template : void 0,
        orientation: typeof data.orientation === "string" ? data.orientation : "landscape",
        hasBuild: Boolean(buildFile),
        buildPath: buildRel,
        lastBuild,
        versionsCount,
        slots: slotEntries.map(([id, spec]) => {
          const file = typeof spec?.file === "string" ? spec.file : `assets/${id}.svg`;
          const full = join7(dir, file);
          const exists = existsSync3(full);
          let bytes = 0;
          let previewDataUrl;
          if (exists) {
            try {
              const buf = readFileSync4(full);
              bytes = buf.byteLength;
              if (bytes <= 128 * 1024 && /\.(svg|png|jpe?g|webp|gif)$/i.test(file)) {
                previewDataUrl = `data:${mimeOfAsset(file)};base64,${buf.toString("base64")}`;
              }
            } catch {
            }
          }
          return {
            id,
            label: typeof spec?.label === "string" ? spec.label : id,
            file,
            exists,
            bytes,
            ...previewDataUrl ? { previewDataUrl } : {}
          };
        })
      });
    } catch {
    }
  };
  checkDir(rootDir, ".");
  try {
    for (const entry of readdirSync2(rootDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      checkDir(join7(rootDir, entry.name), entry.name);
      const gamesSub = join7(rootDir, entry.name);
      if (entry.name === "games" || entry.name === "互动游戏") {
        for (const nested of readdirSync2(gamesSub, { withFileTypes: true })) {
          if (nested.isDirectory()) checkDir(join7(gamesSub, nested.name), `${entry.name}/${nested.name}`);
        }
      }
    }
  } catch {
  }
  return results;
}
function scanWorkspace(rootDir, mode) {
  const emptySummary = { fileCount: 0, totalWords: 0, gameCount: 0 };
  if (!rootDir || !existsSync3(rootDir)) {
    return { exists: false, reason: "missing", rootDir, mode, empty: true, files: [], games: [], summary: emptySummary };
  }
  let absRoot;
  try {
    absRoot = realpathSync2(resolve5(rootDir));
  } catch (error) {
    const denied = error?.code === "EACCES" || error?.code === "EPERM";
    return { exists: false, reason: denied ? "permission" : "missing", rootDir, mode, empty: true, files: [], games: [], summary: emptySummary };
  }
  try {
    readdirSync2(absRoot);
  } catch (error) {
    if (error?.code === "EACCES" || error?.code === "EPERM") {
      return { exists: true, readable: false, reason: "permission", rootDir: absRoot, mode, empty: true, files: [], games: [], summary: emptySummary };
    }
    throw error;
  }
  const allFiles = walkFiles(absRoot, absRoot);
  const games = findGameProjects(absRoot);
  let modeFiles = allFiles;
  if (mode === "novel") {
    const filtered = allFiles.filter((f) => /^(大纲|设定|正文|追踪|人物|参考)/.test(f.path));
    if (filtered.length > 0) modeFiles = filtered;
  } else if (mode === "game") {
    const filtered = allFiles.filter((f) => f.path.endsWith("game.json") || f.path.endsWith("game.js") || f.path.includes("/assets/") || f.path.endsWith(".html"));
    if (filtered.length > 0) modeFiles = filtered;
  }
  const totalWords = modeFiles.reduce((acc, f) => acc + (f.words || 0), 0);
  const empty = mode === "game" ? games.length === 0 : modeFiles.length === 0;
  const classified = classifyFiles(modeFiles.map((f) => ({ path: f.path, type: "file" })));
  const taggedFiles = modeFiles.map((f, idx) => ({
    ...f,
    view: classified[idx]?.view || "other",
    label: classified[idx]?.label || f.name
  }));
  return {
    exists: true,
    rootDir: absRoot,
    mode,
    empty,
    files: taggedFiles,
    games,
    summary: {
      fileCount: taggedFiles.length,
      totalWords,
      gameCount: games.length
    }
  };
}
function readWorkspaceText(rootDir, relPath, maxBytes = 512 * 1024) {
  const target = resolveInsideRoot(rootDir, relPath);
  const info = statSync2(target);
  if (info.size > maxBytes) throw new Error(`文件过大（${info.size} bytes > ${maxBytes}）`);
  return { path: relPath, content: readFileSync4(target, "utf8"), size: info.size };
}
function writeWorkspaceText(rootDir, relPath, content2) {
  const target = resolveInsideRoot(rootDir, relPath);
  mkdirSync4(dirname(target), { recursive: true });
  writeFileSync4(target, content2, "utf8");
  return { path: relPath, bytes: Buffer.byteLength(content2, "utf8") };
}
function arcadeGameSource(title) {
  return `// ${title} — MyCreator Starlight Dodger
(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const resize = () => { canvas.width = Math.max(480, window.innerWidth); canvas.height = Math.max(320, window.innerHeight); };
  resize(); window.addEventListener('resize', resize);
  let px = canvas.width / 2, score = 0, over = false, frame = 0;
  const meteors = [], keys = new Set();
  window.addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); if (over && e.key === ' ') { over = false; score = 0; meteors.length = 0; } });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  function loop() {
    frame++;
    if (!over) {
      if (keys.has('arrowleft') || keys.has('a')) px -= 6;
      if (keys.has('arrowright') || keys.has('d')) px += 6;
      px = Math.max(20, Math.min(canvas.width - 20, px));
      if (frame % 18 === 0) meteors.push({ x: 20 + Math.random() * (canvas.width - 40), y: -20, v: 3 + Math.random() * 3, good: Math.random() > 0.65 });
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]; m.y += m.v;
        if (Math.hypot(m.x - px, m.y - (canvas.height - 42)) < 26) {
          if (m.good) { score += 15; meteors.splice(i, 1); } else { over = true; }
        } else if (m.y > canvas.height + 30) { if (!m.good) score += 1; meteors.splice(i, 1); }
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#090d16'); g.addColorStop(1, '#162036');
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const m of meteors) {
      ctx.fillStyle = m.good ? '#5ef2c0' : '#fb7185';
      ctx.beginPath(); ctx.arc(m.x, m.y, m.good ? 11 : 14, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(px - 18, canvas.height - 52, 36, 18);
    ctx.fillStyle = '#e5e7eb';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(over ? 'Game Over! Score ' + score + ' (Space to restart)' : 'Starlight Dodger · Score: ' + score + ' (A/D or Left/Right)', 16, 28);
    try { parent.postMessage({ source: 'mycreator-game', type: 'state', phase: over ? 'gameover' : 'playing', score }, '*'); } catch {}
    requestAnimationFrame(loop);
  }
  loop();
})();
`;
}
function fallbackCollectorGameSource(title) {
  return `// ${title} — MyCreator 2D Collector
(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const state = { x: 240, y: 180, score: 0, keys: new Set(), stars: [], hazards: [], over: false };
  const resize = () => { canvas.width = Math.max(480, window.innerWidth); canvas.height = Math.max(320, window.innerHeight); };
  resize(); window.addEventListener('resize', resize);
  for (let i = 0; i < 8; i++) state.stars.push({ x: 60 + Math.random() * 400, y: 60 + Math.random() * 240, r: 10 });
  for (let i = 0; i < 3; i++) state.hazards.push({ x: 100 + i * 130, y: 90 + i * 60, dx: (i % 2 ? 1 : -1) * 1.8, dy: 1.5, r: 14 });
  window.addEventListener('keydown', (e) => {
    state.keys.add(e.key.toLowerCase());
    if (state.over && e.key === ' ') { state.over = false; state.score = 0; state.x = canvas.width / 2; state.y = canvas.height / 2; }
  });
  window.addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));
  function tick() {
    if (!state.over) {
      const sp = 4.2;
      if (state.keys.has('arrowleft') || state.keys.has('a')) state.x -= sp;
      if (state.keys.has('arrowright') || state.keys.has('d')) state.x += sp;
      if (state.keys.has('arrowup') || state.keys.has('w')) state.y -= sp;
      if (state.keys.has('arrowdown') || state.keys.has('s')) state.y += sp;
      state.x = Math.max(18, Math.min(canvas.width - 18, state.x));
      state.y = Math.max(18, Math.min(canvas.height - 18, state.y));
      for (const s of state.stars) {
        if (Math.hypot(s.x - state.x, s.y - state.y) < 26) {
          state.score += 10;
          s.x = 30 + Math.random() * (canvas.width - 60);
          s.y = 30 + Math.random() * (canvas.height - 60);
        }
      }
      for (const h of state.hazards) {
        h.x += h.dx; h.y += h.dy;
        if (h.x < 16 || h.x > canvas.width - 16) h.dx *= -1;
        if (h.y < 16 || h.y > canvas.height - 16) h.dy *= -1;
        if (Math.hypot(h.x - state.x, h.y - state.y) < 26) state.over = true;
      }
    }
    ctx.fillStyle = '#0d1321';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const s of state.stars) { ctx.fillStyle = '#5ef2c0'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
    for (const h of state.hazards) { ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath(); ctx.arc(state.x, state.y, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5e7eb';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(state.over ? 'Game Over! Score ' + state.score + ' (Space to restart)' : 'Score: ' + state.score + ' · WASD / Arrows', 16, 28);
    try { parent.postMessage({ source: 'mycreator-game', type: 'state', phase: state.over ? 'gameover' : 'playing', score: state.score }, '*'); } catch {}
    requestAnimationFrame(tick);
  }
  tick();
})();
`;
}
var GAME_CSP = [
  "default-src 'none'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  "connect-src 'none'",
  "form-action 'none'"
].join("; ");
function buildGameHtml(rootDir, projectRel = ".") {
  const projectDir = projectRel === "." ? realpathSync2(resolve5(rootDir)) : resolveInsideRoot(rootDir, projectRel);
  const manifestPath = join7(projectDir, "game.json");
  if (!existsSync3(manifestPath)) throw new Error(`未找到 ${projectRel}/game.json`);
  const manifest = JSON.parse(readFileSync4(manifestPath, "utf8"));
  const title = typeof manifest.title === "string" && manifest.title ? manifest.title : "MyCreator Game";
  const entryFile = typeof manifest.entry === "string" && manifest.entry ? manifest.entry : "game.js";
  const gameJsPath = join7(projectDir, entryFile);
  if (!existsSync3(gameJsPath)) throw new Error(`未找到游戏脚本 ${entryFile}`);
  const code = readFileSync4(gameJsPath, "utf8");
  const assets = {};
  for (const [slot, spec] of Object.entries(manifest.slots || {})) {
    if (!spec?.file) continue;
    const assetPath = join7(projectDir, spec.file);
    if (!existsSync3(assetPath)) continue;
    const raw = readFileSync4(assetPath);
    assets[slot] = `data:${mimeOfAsset(spec.file)};base64,${raw.toString("base64")}`;
  }
  const gamePayload = {
    title,
    rules: manifest.rules || {},
    slots: Object.fromEntries(
      Object.entries(manifest.slots || {}).map(([slot, spec]) => [slot, { tile: spec?.tile === true, custom: false }])
    ),
    assets
  };
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <meta http-equiv="Content-Security-Policy" content="${GAME_CSP}" />
  <title>${escapeHtml(title)}</title>
  <style>
    html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0d1321;color:#e5e7eb;font-family:system-ui,sans-serif;user-select:none}
    canvas{display:block;width:100%;height:100%;touch-action:none}
    #game-root{width:100%;height:100%}
  </style>
</head>
<body>
  <canvas id="game" tabindex="0"></canvas>
  <div id="game-root" hidden></div>
  <script>
    window.addEventListener('error', (e) => {
      try { window.parent?.postMessage({ type: 'mycreator-game-error', message: e.message || String(e.error) }, '*'); } catch {}
    });
    window.GAME = ${inlineSafe(JSON.stringify(gamePayload))};
  </script>
  <script>
    ${inlineSafe(code)}
  </script>
</body>
</html>
`;
  const buildDir = join7(projectDir, "build");
  mkdirSync4(buildDir, { recursive: true });
  const outFile = join7(buildDir, "index.html");
  writeFileSync4(outFile, html, "utf8");
  const buildId = sha12(html);
  const bytes = Buffer.byteLength(html, "utf8");
  const studioDir = join7(projectDir, ".studio");
  const versionsDir = join7(studioDir, "versions");
  mkdirSync4(versionsDir, { recursive: true });
  const record = { buildId, bytes, title, builtAt: (/* @__PURE__ */ new Date()).toISOString(), artifact: "build/index.html" };
  writeFileSync4(join7(versionsDir, `${buildId}.json`), JSON.stringify(record, null, 2), "utf8");
  writeFileSync4(join7(studioDir, "last-build.json"), JSON.stringify(record, null, 2), "utf8");
  const outPath = relative3(realpathSync2(resolve5(rootDir)), outFile).replace(/\\/g, "/");
  return { html, outPath, title, bytes, buildId };
}
function importGameAsset(rootDir, projectRel, sourcePath, preferredName) {
  const absRoot = realpathSync2(resolve5(rootDir));
  const projectDir = projectRel === "." ? absRoot : resolveInsideRoot(absRoot, projectRel);
  if (!existsSync3(join7(projectDir, "game.json"))) throw new Error(`未找到 ${projectRel}/game.json`);
  const source = realpathSync2(resolve5(sourcePath));
  if (!statSync2(source).isFile()) throw new Error(`素材不是文件：${sourcePath}`);
  const ext = extname(source).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
  const stem = preferredName.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "media";
  const filename = `${stem}${ext || ".bin"}`;
  const projectPrefix = projectRel === "." ? "" : `${projectRel.replace(/\/+$/g, "")}/`;
  const target = resolveInsideRoot(absRoot, `${projectPrefix}assets/${filename}`);
  mkdirSync4(dirname(target), { recursive: true });
  copyFileSync(source, target);
  return {
    path: relative3(absRoot, target).replace(/\\/g, "/"),
    name: filename,
    bytes: statSync2(target).size
  };
}
function exportGameZip(rootDir, projectRel = ".") {
  const built = buildGameHtml(rootDir, projectRel);
  const projectDir = projectRel === "." ? realpathSync2(resolve5(rootDir)) : resolveInsideRoot(rootDir, projectRel);
  const slug = (built.title || "game").normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").toLowerCase() || "game";
  const entries = [
    { name: `${slug}/index.html`, data: built.html },
    { name: `${slug}/game.json`, data: readFileSync4(join7(projectDir, "game.json")) },
    { name: `${slug}/game.js`, data: readFileSync4(join7(projectDir, "game.js")) }
  ];
  const assetsDir = join7(projectDir, "assets");
  if (existsSync3(assetsDir)) {
    for (const fileName of readdirSync2(assetsDir)) {
      const full = join7(assetsDir, fileName);
      if (statSync2(full).isFile()) entries.push({ name: `${slug}/assets/${fileName}`, data: readFileSync4(full) });
    }
  }
  const zipBuf = buildZip(entries);
  const exportDir = join7(projectDir, "export");
  mkdirSync4(exportDir, { recursive: true });
  const zipFile = join7(exportDir, `${slug}.zip`);
  writeFileSync4(zipFile, zipBuf);
  const outPath = relative3(realpathSync2(resolve5(rootDir)), zipFile).replace(/\\/g, "/");
  return {
    zipBase64: zipBuf.toString("base64"),
    filename: `${slug}.zip`,
    outPath,
    bytes: zipBuf.byteLength,
    entries: entries.map((e) => e.name)
  };
}
function scaffoldProject(rootDir, mode, options = {}) {
  const absRoot = realpathSync2(resolve5(rootDir));
  const created = [];
  if (mode === "game") {
    const slug = (options.name || "my-game").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "my-game";
    const tpl = options.template === "arcade" ? "arcade" : "collector";
    const dir = resolveInsideRoot(absRoot, slug);
    mkdirSync4(join7(dir, "assets"), { recursive: true });
    const bundledCollector = tpl === "collector" ? resolveBundledCollectorDir() : null;
    if (bundledCollector) {
      cpSync(join7(bundledCollector, "game.json"), join7(dir, "game.json"));
      cpSync(join7(bundledCollector, "game.js"), join7(dir, "game.js"));
      if (existsSync3(join7(bundledCollector, "assets"))) {
        cpSync(join7(bundledCollector, "assets"), join7(dir, "assets"), { recursive: true });
      }
      if (options.title) {
        const parsed = JSON.parse(readFileSync4(join7(dir, "game.json"), "utf8"));
        parsed.title = options.title;
        writeFileSync4(join7(dir, "game.json"), JSON.stringify(parsed, null, 2), "utf8");
      }
    } else {
      const title = options.title || (tpl === "arcade" ? "星际闪避" : "星光收集者");
      const heroSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#60a5fa"/><circle cx="25" cy="27" r="3" fill="#0f172a"/><circle cx="39" cy="27" r="3" fill="#0f172a"/></svg>';
      writeFileSync4(join7(dir, "assets", "hero.svg"), heroSvg, "utf8");
      writeFileSync4(join7(dir, "game.json"), JSON.stringify({
        title,
        template: tpl,
        orientation: "landscape",
        entry: "game.js",
        slots: { hero: { label: "主角", file: "assets/hero.svg" } }
      }, null, 2), "utf8");
      writeFileSync4(join7(dir, "game.js"), tpl === "arcade" ? arcadeGameSource(title) : fallbackCollectorGameSource(title), "utf8");
    }
    const built = buildGameHtml(absRoot, slug);
    created.push(`${slug}/game.json`, `${slug}/game.js`, built.outPath);
    return { mode, project: slug, created, built };
  }
  if (mode === "novel") {
    const title = options.title || "未命名小说";
    const files = [
      ["大纲/总纲.md", `# ${title} 总纲

## 核心设定
- 题材风格：
- 主角核心目标：
- 主线冲突：

## 卷纲规划
1. 第一卷：
2. 第二卷：
`],
      ["设定/人物卡.md", `# 人物设定

## 主角
- 姓名：
- 性格与执念：
- 金手指/核心能力：
`],
      ["设定/世界观.md", `# 世界观设定

## 力量体系 / 社会规则
- 基础规则：
- 关键势力：
`],
      ["正文/第001章.md", `# 第1章 开篇

夜色沉沉，灯火初明。

（在此撰写正文，或在 DeepSeek 对话中续写）
`],
      ["追踪/时间线.md", `# 剧情追踪与时间线

- Day 1：主角登场，主线事件触发
`]
    ];
    for (const [rel, body] of files) {
      const target = resolveInsideRoot(absRoot, rel);
      if (!existsSync3(target)) {
        mkdirSync4(dirname(target), { recursive: true });
        writeFileSync4(target, body, "utf8");
        created.push(rel);
      }
    }
    return { mode, project: ".", created };
  }
  return { mode, created };
}

// src/host/llm/direct-text.ts
function llmService(ctx) {
  return ctx.get?.("llm") || ctx.llm;
}
function failure2(message, code) {
  return Object.assign(new Error(message), { code });
}
function requiredString(value, field) {
  if (typeof value !== "string" || !value.trim()) throw failure2(`${field} is required`, "llm_invalid_request");
  return value.trim();
}
function providerRank(id) {
  if (id === "deepseek-account") return 0;
  if (id === "deepseek-official") return 1;
  return 2;
}
async function listDirectTextModels(ctx) {
  const llm = llmService(ctx);
  if (!llm || typeof llm.listProviders !== "function" || typeof llm.listModels !== "function") {
    return { available: false, models: [], errors: [] };
  }
  const listed = await llm.listProviders();
  const originalOrder = new Map(listed.map((provider, index) => [provider.id, index]));
  const providers = [...listed].sort((a, b) => providerRank(a.id) - providerRank(b.id) || (originalOrder.get(a.id) ?? 0) - (originalOrder.get(b.id) ?? 0));
  const errors = [];
  const groups = await Promise.all(providers.map(async (provider) => {
    try {
      const models = await llm.listModels(provider.id);
      return models.map((model) => ({
        id: model.id,
        name: model.name || model.id,
        description: model.description || "",
        provider: provider.id,
        providerName: provider.name || provider.id
      }));
    } catch (error) {
      errors.push({ provider: provider.id, message: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }));
  return { available: true, models: groups.flat(), errors };
}
async function generateDirectText(ctx, input, signal) {
  const llm = llmService(ctx);
  if (!llm || typeof llm.stream !== "function") throw failure2("当前 DSH 环境未提供文本模型服务", "llm_unavailable");
  const provider = requiredString(input.provider, "provider");
  const model = requiredString(input.model, "model");
  const prompt = requiredString(input.prompt, "prompt");
  const mode = input.mode === "image" || input.mode === "video" || input.mode === "inspiration" || input.mode === "game" || input.mode === "novel" ? input.mode : "image";
  const stream = llm.stream({
    provider,
    model,
    system: `你是创作控制台中的轻量文本生成助手。当前创作模式为 ${mode}。只返回用户请求的创作文本；不要执行或声称已经执行文件修改、构建、媒体生成等工具任务。需要这些操作时，明确建议用户改用 Agent 协作。`,
    messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
    signal
  });
  let text = "";
  let usage;
  let truncated = false;
  let toolCallRequested = false;
  const deltaIndexes = /* @__PURE__ */ new Set();
  for await (const chunk of stream) {
    if (chunk.type === "text-delta") {
      if (chunk.text) {
        deltaIndexes.add(chunk.index);
        text += chunk.text;
      }
    } else if (chunk.type === "block-end") {
      if (chunk.block.type === "text" && !deltaIndexes.has(chunk.index)) text += chunk.block.text;
      if (chunk.block.type === "tool-call") toolCallRequested = true;
    } else if (chunk.type === "tool-call-delta") {
      toolCallRequested = true;
    } else if (chunk.type === "usage") {
      usage = chunk.usage;
    } else if (chunk.type === "finish") {
      if (chunk.reason.kind === "error" || chunk.reason.kind === "aborted") {
        throw failure2(chunk.reason.failure?.message || `模型请求已${chunk.reason.kind === "aborted" ? "取消" : "失败"}`, chunk.reason.failure?.code || `llm_${chunk.reason.kind}`);
      }
      if (chunk.reason.kind === "max-tokens") truncated = true;
      if (chunk.reason.kind === "tool-calls") toolCallRequested = true;
    }
  }
  if (toolCallRequested) throw failure2("快速生成不执行工具调用，请切换到 Agent 协作完成该任务", "llm_tool_calls_unsupported");
  if (!text.trim()) throw failure2("模型未返回可见文本，请重试或切换模型", "llm_empty_response");
  return { text, provider, model, usage, truncated };
}

// src/host/session/attachments.ts
import { randomUUID as randomUUID7 } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { copyFile, mkdir as mkdir3, open, realpath, stat, writeFile as writeFile3 } from "node:fs/promises";
import { isAbsolute as isAbsolute5, join as join8, relative as relative4, resolve as resolve6 } from "node:path";
var MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
var SUPPORTED_IMAGE_MIME = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
var DATA_URL_PATTERN = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/s;
var ROLE_PREFIX = {
  reference: "reference",
  first_frame: "first-frame",
  last_frame: "last-frame"
};
function fail(message, code) {
  return Object.assign(new Error(message), { code });
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function isRole(value) {
  return value === "reference" || value === "first_frame" || value === "last_frame";
}
function decodeUpload(url) {
  const match = DATA_URL_PATTERN.exec(url);
  if (!match) throw fail("不支持的图片 data URL", "attachment_invalid");
  const encoded = (match[2] || "").replace(/\s+/g, "");
  if (!encoded) throw fail("图片内容为空", "attachment_empty");
  if (encoded.length > Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 1024) {
    throw fail("上传图片超过 2 MiB 上限", "attachment_too_large");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.byteLength === 0) throw fail("图片内容为空", "attachment_empty");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw fail("上传图片超过 2 MiB 上限", "attachment_too_large");
  const mime = sniffMime2(bytes);
  if (!SUPPORTED_IMAGE_MIME.has(mime)) throw fail("上传内容不是受支持的图片", "attachment_not_image");
  return { bytes, mime };
}
async function resolveAssetImage(url, outputDir) {
  let parsed;
  try {
    parsed = new URL(url, "http://localhost");
  } catch {
    throw fail("图片地址无效", "attachment_invalid");
  }
  if (parsed.pathname !== ASSET_PATH) throw fail("仅支持插件生成的图片资产地址", "attachment_unsupported_source");
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw fail("仅支持插件生成的图片资产地址", "attachment_unsupported_source");
  }
  if ([...parsed.searchParams.keys()].some((key) => key !== "path")) {
    throw fail("图片资产地址参数不受支持", "attachment_unsupported_source");
  }
  const requested = parsed.searchParams.get("path") || "";
  if (!requested || isAbsolute5(requested) || requested.includes("\0")) {
    throw fail("图片路径无效", "attachment_invalid_path");
  }
  let sourcePath;
  try {
    const root = await realpath(resolve6(outputDir));
    const candidate = resolve6(root, requested);
    const candidateRel = relative4(root, candidate);
    if (!candidateRel || candidateRel.startsWith("..") || isAbsolute5(candidateRel)) {
      throw fail("图片路径超出允许目录", "attachment_invalid_path");
    }
    sourcePath = await realpath(candidate);
    const targetRel = relative4(root, sourcePath);
    if (!targetRel || targetRel.startsWith("..") || isAbsolute5(targetRel)) {
      throw fail("图片路径超出允许目录", "attachment_invalid_path");
    }
    const info = await stat(sourcePath);
    if (!info.isFile()) throw fail("图片资产不是文件", "attachment_not_image");
  } catch (error) {
    if (error?.code === "attachment_invalid_path" || error?.code === "attachment_not_image") throw error;
    throw fail(`无法读取作品图片：${errorMessage(error)}`, "attachment_unreadable");
  }
  let mime = "application/octet-stream";
  try {
    const handle = await open(sourcePath, "r");
    try {
      const header = Buffer.alloc(16);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      mime = sniffMime2(header.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  } catch (error) {
    throw fail(`无法读取作品图片：${errorMessage(error)}`, "attachment_unreadable");
  }
  if (!SUPPORTED_IMAGE_MIME.has(mime)) throw fail("作品资产不是受支持的图片", "attachment_not_image");
  return { sourcePath, mime };
}
async function materializeSessionImages(input) {
  if (!Array.isArray(input.images)) throw fail("images must be an array", "attachment_invalid");
  if (input.images.length === 0) return [];
  const workspace = typeof input.workspace === "string" ? input.workspace.trim() : "";
  const destDir = workspace ? resolve6(workspace, ".mycreator", "attachments") : resolve6(input.stateDir, "attachments");
  try {
    await mkdir3(destDir, { recursive: true });
  } catch (error) {
    throw fail(`无法创建图片目录：${errorMessage(error)}`, "attachment_write_failed");
  }
  const images = [];
  for (const raw of input.images) {
    input.signal?.throwIfAborted();
    if (raw === null || typeof raw !== "object") throw fail("图片条目无效", "attachment_invalid");
    const item = raw;
    if (!isRole(item.role)) throw fail(`不支持的图片角色：${String(item.role ?? "")}`, "attachment_invalid");
    const role = item.role;
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!url) throw fail("图片地址必填", "attachment_invalid");
    const name2 = typeof item.name === "string" && item.name.trim() ? item.name.trim() : void 0;
    let bytes;
    let sourcePath;
    let mime;
    if (url.startsWith("data:")) {
      const decoded = decodeUpload(url);
      bytes = decoded.bytes;
      mime = decoded.mime;
    } else {
      const asset = await resolveAssetImage(url, input.outputDir);
      sourcePath = asset.sourcePath;
      mime = asset.mime;
    }
    const filename = `${ROLE_PREFIX[role]}-${randomUUID7()}.${extensionFor({ mime_type: mime, kind: "image" })}`;
    const dest = join8(destDir, filename);
    input.signal?.throwIfAborted();
    try {
      if (bytes) await writeFile3(dest, bytes, { flag: "wx" });
      else if (sourcePath) await copyFile(sourcePath, dest, fsConstants.COPYFILE_EXCL);
      else throw fail("图片内容缺失", "attachment_invalid");
    } catch (error) {
      throw fail(`无法保存图片 ${name2 || filename}：${errorMessage(error)}`, "attachment_write_failed");
    }
    images.push({ role, path: dest, ...name2 ? { name: name2 } : {} });
  }
  return images;
}

// src/host/routes/api.ts
var ROUTE_PATH = "/api/mycreator";
var SESSION_WAIT_TIMEOUT_MS = 12e4;
function requireSessionController(ctx, method) {
  const controller = ctx.get?.("sessionController");
  if (!controller || typeof controller[method] !== "function") {
    throw Object.assign(new Error("当前 DSH 环境未提供会话控制器"), { code: "session_controller_unavailable" });
  }
  return controller;
}
var ACTION_FAILURE = (error) => ({
  ok: false,
  error: {
    message: error instanceof Error ? error.message : String(error),
    code: error?.code
  }
});
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function assistantTextFromWaitOutput(output) {
  const records = output?.records;
  if (!Array.isArray(records) || records.length === 0) return "";
  const record = records[0];
  if (record?.type !== "event" || record?.event?.type !== "assistant/message") return "";
  const content2 = record.event.data?.message?.content;
  if (!Array.isArray(content2)) return "";
  return content2.filter((block) => block?.type === "text" && typeof block.text === "string").map((block) => block.text).join("").trim();
}
function directoryPickerCapability(ctx) {
  const picker = ctx.get?.("directoryPicker") || ctx.directoryPicker;
  if (!picker || typeof picker.capability !== "function") {
    throw Object.assign(new Error("当前 DSH 环境未提供目录选择器"), { code: "directory_picker_unavailable" });
  }
  return picker.capability();
}
function browseDirectoryCapability(ctx) {
  const capability = directoryPickerCapability(ctx);
  if (capability.kind !== "browse") {
    throw Object.assign(new Error("当前目录选择器不支持应用内目录浏览"), { code: "directory_browse_unsupported" });
  }
  return capability;
}
function createRouteHandler({
  media,
  ctx,
  diag,
  configStore,
  submissions,
  uiBridge,
  inspiration,
  getDefaultWorkspace
}) {
  function resolveWorkspaceRoot(explicit) {
    if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
    const fallback = getDefaultWorkspace();
    if (fallback && fallback.trim()) return fallback.trim();
    throw Object.assign(new Error("当前未选定工作区，请先选择工作区目录"), { code: "workspace_required" });
  }
  return async function handle(request3) {
    try {
      const canEdit = configStore.canEditConfig(ctx);
      if (request3.method === "GET") {
        return json({
          ok: true,
          ...media.status(),
          canEditConfig: canEdit,
          ...uiBridge.getUiState(),
          defaultWorkspace: getDefaultWorkspace() || ""
        });
      }
      const body = await request3.json().catch(() => null);
      if (body === null || typeof body !== "object") {
        return json({ ok: false, error: { message: "invalid JSON body" } }, 400);
      }
      const action = typeof body.action === "string" ? body.action : "";
      switch (action) {
        case "state":
          return json({
            ok: true,
            ...media.status(),
            canEditConfig: canEdit,
            defaultWorkspace: getDefaultWorkspace() || "",
            ...uiBridge.getUiState(),
            route: { path: ROUTE_PATH, registered: diag.registered, error: diag.error, connection: diag.connection }
          });
        case "heartbeat": {
          const heartbeat = uiBridge.recordHeartbeat({
            clientId: body.clientId,
            mainSlotReady: body.mainSlotReady,
            layoutAvailable: body.layoutAvailable,
            activePanelId: body.activePanelId,
            activeMode: body.activeMode,
            activeWorkspace: body.activeWorkspace,
            activeSessionId: body.sessionId
          });
          return json({
            ok: true,
            heartbeat,
            ...uiBridge.getUiState()
          });
        }
        case "selftest":
          return json({
            ok: true,
            route: { path: ROUTE_PATH, registered: diag.registered, error: diag.error, connection: diag.connection },
            configEditor: canEdit,
            configured: media.status().configured,
            stateDir: configStore.stateDir,
            overlayPath: configStore.overlayPath,
            ...uiBridge.getUiState()
          });
        case "models": {
          const models = await media.listModels({
            category: body.category,
            refresh: body.refresh === true,
            channelId: typeof body.channelId === "string" ? body.channelId : void 0
          });
          return json({ ok: true, models, channels: media.channels() });
        }
        case "inspirations":
          return json({ ok: true, catalog: await inspiration.catalog() });
        case "inspiration-library": {
          const libraryId = typeof body.libraryId === "string" ? body.libraryId.trim() : "";
          if (!libraryId) return json({ ok: false, error: { code: "inspiration-library-required", message: "libraryId is required" } }, 400);
          return json({ ok: true, library: await inspiration.library(libraryId) });
        }
        case "llm_models":
          return json({ ok: true, ...await listDirectTextModels(ctx) });
        case "llm_generate":
          return json({ ok: true, result: await generateDirectText(ctx, body, request3.signal) });
        case "prepare":
          return json({ ok: true, submission: submissions.prepare(body.submissionId, body.snapshot) });
        case "generate": {
          try {
            const submission = await submissions.generate(body.submissionId);
            return json({ ok: true, submission, task: submission.task });
          } catch (error) {
            const failure3 = ACTION_FAILURE(error);
            return json({ ...failure3, error: { ...failure3.error, submissionUnknown: error?.submissionUnknown === true } });
          }
        }
        case "submission":
          return json({
            ok: true,
            submission: await submissions.get(body.submissionId, { includeSnapshot: body.includeSnapshot === true })
          });
        case "submissions": {
          const ids = [...new Set(Array.isArray(body.ids) ? body.ids : [])].slice(0, 50);
          const rows = await Promise.all(
            ids.map(async (id) => {
              try {
                return { id, submission: await submissions.get(id) };
              } catch (error) {
                return { id, error: ACTION_FAILURE(error).error };
              }
            })
          );
          return json({ ok: true, submissions: rows });
        }
        case "chat_works":
          return json({ ok: true, submissions: submissions.listChat() });
        case "tasks": {
          const rows = await media.getTasks(Array.isArray(body.ids) ? body.ids : []);
          return json({
            ok: true,
            tasks: rows.map((row) => row.task ? { id: row.id, task: trimTask(row.task) } : { id: row.id, error: row.error })
          });
        }
        case "task": {
          const task = await media.getTask(body.id);
          return json({ ok: true, task: trimTask(task) });
        }
        case "cancel": {
          const task = await media.cancelTask(body.id);
          return json({ ok: true, task: trimTask(task) });
        }
        case "pick_output_directory": {
          const capability = directoryPickerCapability(ctx);
          if (capability.kind === "native") {
            const selected = await capability.pick(new AbortController().signal);
            return json({ ok: true, kind: "native", path: selected || "", cancelled: !selected });
          }
          if (capability.kind === "browse") return json({ ok: true, kind: "browse" });
          return json({ ok: false, error: { code: "directory_picker_unavailable", message: "当前目录选择器不可用" } });
        }
        case "list_output_directory": {
          const capability = browseDirectoryCapability(ctx);
          const path = typeof body.path === "string" && body.path.trim() ? body.path.trim() : void 0;
          const listing = await capability.list(path, new AbortController().signal);
          return json({ ok: true, ...listing });
        }
        case "create_output_directory": {
          const capability = browseDirectoryCapability(ctx);
          if (typeof body.path !== "string" || !body.path.trim() || typeof body.name !== "string") {
            return json({ ok: false, error: { message: "parent directory and folder name are required" } }, 400);
          }
          const path = await capability.createDirectory(body.path.trim(), body.name);
          return json({ ok: true, path });
        }
        case "download": {
          const task = body.submissionId ? submissions.task(body.submissionId) : await media.getTask(body.id, body.channelId);
          const outputDir = typeof body.outputDir === "string" ? body.outputDir : void 0;
          const result = body.submissionId ? await submissions.save(body.submissionId, { artifactIndex: body.artifactIndex, outputDir }) : await media.saveArtifacts(task, { artifactIndex: body.artifactIndex, outputDir });
          let revealed = false;
          let revealError = "";
          if (body.reveal === true) {
            try {
              await revealDirectory(result.dir);
              revealed = true;
            } catch (error) {
              revealError = error instanceof Error ? error.message : String(error);
            }
          }
          return json({ ok: true, dir: result.dir, saved: result.saved, task: trimTask(task), revealed, revealError });
        }
        case "probe": {
          const result = await media.probeConnection({
            driver: typeof body.driver === "string" ? body.driver : void 0,
            baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : void 0,
            apiKey: typeof body.apiKey === "string" ? body.apiKey : void 0,
            channelId: typeof body.channelId === "string" ? body.channelId : void 0,
            signal: request3.signal
          });
          const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
          const suppliedKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
          const stored = channelId ? media.channelById(channelId) : void 0;
          const usesStoredKey = Boolean(stored?.apiKey) && (suppliedKey === "" || suppliedKey === stored?.apiKey);
          const verifiedPersisted = Boolean(stored && usesStoredKey) && configStore.markChannelVerified(stored.id);
          return json({
            ok: true,
            ...result,
            verifiedPersisted,
            ...verifiedPersisted ? { channels: media.channels() } : {}
          });
        }
        case "config": {
          const result = await configStore.saveConfig(ctx, media, body.patch);
          return json(result.data, result.status);
        }
        case "preflight": {
          const report = await runPreflight({ refresh: body.refresh === true });
          return json({ ok: true, report });
        }
        case "workspace_scan": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const mode = body.mode === "game" || body.mode === "novel" ? body.mode : "novel";
          return json({ ok: true, ...scanWorkspace(rootDir, mode) });
        }
        case "workspace_read": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== "string" || !body.path.trim()) {
            return json({ ok: false, error: { message: "path is required" } }, 400);
          }
          return json({ ok: true, ...readWorkspaceText(rootDir, body.path.trim()) });
        }
        case "workspace_write": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== "string" || !body.path.trim() || typeof body.content !== "string") {
            return json({ ok: false, error: { message: "path and content are required" } }, 400);
          }
          return json({ ok: true, ...writeWorkspaceText(rootDir, body.path.trim(), body.content) });
        }
        case "workspace_scaffold": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const mode = body.mode === "novel" ? "novel" : "game";
          return json({
            ok: true,
            ...scaffoldProject(rootDir, mode, {
              name: typeof body.name === "string" ? body.name : void 0,
              title: typeof body.title === "string" ? body.title : void 0,
              template: typeof body.template === "string" ? body.template : void 0
            })
          });
        }
        case "game_import_assets": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === "string" && body.project.trim() ? body.project.trim() : "";
          if (!project) return json({ ok: false, error: { message: "project is required" } }, 400);
          const assets = Array.isArray(body.assets) ? body.assets.slice(0, 24) : [];
          const imported = [];
          for (const asset of assets) {
            const artifactIndex = Number.isInteger(asset?.artifactIndex) ? asset.artifactIndex : void 0;
            const result = asset?.submissionId ? await submissions.save(asset.submissionId, { artifactIndex }) : await media.saveArtifacts(await media.getTask(asset?.id, asset?.channelId), { artifactIndex });
            const saved = (result.saved || []).find((row) => row.path && !row.error && (artifactIndex === void 0 || row.index === artifactIndex));
            if (!saved) {
              const detail = (result.saved || []).find((row) => row.error)?.error || "素材没有可下载产物";
              throw Object.assign(new Error(detail), { code: "asset_import_failed" });
            }
            const copied = importGameAsset(rootDir, project, saved.path, `${asset.submissionId || asset.id || "media"}-${saved.index}`);
            imported.push({ ...copied, kind: saved.kind || asset.kind || "image" });
          }
          return json({ ok: true, assets: imported });
        }
        case "game_build": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === "string" && body.project.trim() ? body.project.trim() : ".";
          const built = buildGameHtml(rootDir, project);
          return json({ ok: true, ...built });
        }
        case "game_export_zip": {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === "string" && body.project.trim() ? body.project.trim() : ".";
          const exported = exportGameZip(rootDir, project);
          return json({ ok: true, ...exported });
        }
        case "session_prepare_images": {
          const images = await materializeSessionImages({
            images: body.images,
            workspace: typeof body.workspace === "string" ? body.workspace : void 0,
            stateDir: configStore.stateDir,
            outputDir: media.resolveOutputDir(),
            signal: request3.signal
          });
          return json({ ok: true, images });
        }
        case "session_create": {
          const controller = requireSessionController(ctx, "create");
          const workspace = typeof body.workspace === "string" ? body.workspace.trim() : "";
          let requestArgs = {};
          if (workspace) {
            let resolvedWorkspace;
            try {
              const registry = ctx.get?.("workspaceRegistry");
              if (typeof registry?.resolveByPath === "function") {
                resolvedWorkspace = await registry.resolveByPath(workspace);
              }
            } catch {
              resolvedWorkspace = void 0;
            }
            requestArgs = resolvedWorkspace?.id ? { workspaceId: resolvedWorkspace.id } : { cwd: workspace };
          }
          const created = await controller.create(requestArgs);
          const sessionId = typeof created?.sessionId === "string" ? created.sessionId.trim() : "";
          if (!sessionId) {
            throw Object.assign(new Error("会话创建未返回 sessionId"), { code: "session_create_failed" });
          }
          return json({ ok: true, sessionId });
        }
        case "session_prompt": {
          const prompt = typeof body.prompt === "string" ? body.prompt : "";
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          if (!prompt.trim()) return json({ ok: false, error: { message: "prompt is required" } }, 400);
          if (!sessionId) return json({ ok: false, error: { message: "sessionId is required" } }, 400);
          const controller = requireSessionController(ctx, "prompt");
          const state = await requireSessionController(ctx, "state").state({ sessionId }, request3.signal);
          const beforeSeq = state?.cursor;
          if (!Number.isSafeInteger(beforeSeq)) {
            throw Object.assign(new Error("会话状态未返回有效 cursor"), { code: "session_state_invalid" });
          }
          const requestId = typeof body.requestId === "string" && body.requestId.trim() ? body.requestId.trim() : randomUUID8();
          await controller.prompt({
            requestId,
            sessionId,
            mode: "queue",
            content: [{ type: "text", text: prompt }]
          }, request3.signal);
          return json({ ok: true, accepted: true, sessionId, requestId, beforeSeq });
        }
        case "session_wait": {
          const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
          if (!sessionId) return json({ ok: false, error: { message: "sessionId is required" } }, 400);
          const afterSeq = body.afterSeq;
          if (!Number.isSafeInteger(afterSeq) || afterSeq < -1) {
            return json({ ok: false, error: { message: "afterSeq must be an integer greater than or equal to -1" } }, 400);
          }
          const controller = requireSessionController(ctx, "wait");
          const result = await controller.wait({
            sessionId,
            afterSeq,
            timeoutMs: SESSION_WAIT_TIMEOUT_MS,
            maxMessages: 1
          }, request3.signal);
          const reason = typeof result?.reason === "string" ? result.reason : "incomplete";
          if (reason === "idle") {
            const text = assistantTextFromWaitOutput(result?.output);
            if (text) return json({ ok: true, completed: true, reason: "idle", sessionId, text });
            return json({ ok: true, completed: false, reason: "empty", sessionId });
          }
          return json({ ok: true, completed: false, reason, sessionId });
        }
        default:
          return json({ ok: false, error: { message: `unknown action: ${action}` } }, 400);
      }
    } catch (error) {
      return json(ACTION_FAILURE(error));
    }
  };
}

// src/host/routes/assets.ts
import { existsSync as existsSync4, realpathSync as realpathSync3 } from "node:fs";
import { readFile as readFile2 } from "node:fs/promises";
import { extname as extname2, isAbsolute as isAbsolute6, relative as relative5, resolve as resolve7 } from "node:path";
function mimeForExt(path, bytes) {
  const ext = extname2(path).toLowerCase();
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".html" || ext === ".htm") return "text/html; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".md" || ext === ".txt") return "text/plain; charset=utf-8";
  return sniffMime2(bytes);
}
async function serveAsset(request3, media, getDefaultWorkspace) {
  const url = new URL(request3.url);
  const cfg = media.getConfig();
  const remote = url.searchParams.get("url");
  if (remote !== null && remote !== "") {
    if (!cfg.allowNonLocalhostProxy) {
      return new Response("proxy disabled by configuration", { status: 403 });
    }
    if (!/^https?:\/\//i.test(remote) || !isNonPublicUrl2(remote)) {
      return new Response("only non-public LAN targets are proxied", { status: 403 });
    }
    let upstream;
    try {
      upstream = await fetch(remote, { signal: AbortSignal.timeout(3e4) });
    } catch {
      return new Response("upstream unreachable", { status: 502 });
    }
    if (!upstream.ok) return new Response(`upstream ${upstream.status}`, { status: 502 });
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.byteLength > 64 * 1024 * 1024) return new Response("too large", { status: 413 });
    return new Response(bytes, {
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/octet-stream",
        "cache-control": "private, max-age=300"
      }
    });
  }
  const requested = url.searchParams.get("path");
  if (requested === null || requested === "") return new Response("missing path", { status: 400 });
  const wsParam = url.searchParams.get("workspace");
  const rootDir = wsParam && wsParam.trim() ? resolve7(wsParam.trim()) : url.searchParams.get("scope") === "workspace" && getDefaultWorkspace?.() ? resolve7(getDefaultWorkspace()) : media.resolveOutputDir();
  if (!existsSync4(rootDir)) return new Response("not found", { status: 404 });
  const realRoot = realpathSync3(resolve7(rootDir));
  const target = resolve7(realRoot, requested);
  const rel = relative5(realRoot, target);
  if (rel.startsWith("..") || isAbsolute6(rel) || rel === "") {
    return new Response("forbidden", { status: 403 });
  }
  if (!existsSync4(target)) return new Response("not found", { status: 404 });
  const realTarget = realpathSync3(target);
  const realRel = relative5(realRoot, realTarget);
  if (realRel.startsWith("..") || isAbsolute6(realRel) || realRel === "") {
    return new Response("forbidden", { status: 403 });
  }
  try {
    const bytes = await readFile2(realTarget);
    return new Response(bytes, {
      headers: {
        "content-type": mimeForExt(realTarget, bytes),
        "cache-control": "private, max-age=3600"
      }
    });
  } catch {
    return new Response("not found", { status: 404 });
  }
}

// src/host/routes/inspiration-image.ts
var INSPIRATION_IMAGE_PATH = "/api/mycreator/inspiration-image";
function json2(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
function sameOrigin(request3) {
  const origin = request3.headers.get("origin");
  if (origin === null) return true;
  try {
    return new URL(origin).host === new URL(request3.url).host;
  } catch {
    return false;
  }
}
function createInspirationImageHandler({ inspiration }) {
  return async function handleInspirationImage(request3) {
    if (request3.method !== "GET") return json2(405, { ok: false, error: "method-not-allowed" });
    if (!sameOrigin(request3)) return json2(403, { ok: false, error: "origin-rejected" });
    const url = new URL(request3.url);
    if (url.searchParams.has("url")) return json2(400, { ok: false, error: "arbitrary-url-rejected" });
    const variant = url.searchParams.get("variant");
    if (variant !== null && variant !== "image" && variant !== "thumbnail") {
      return json2(400, { ok: false, error: "invalid-image-variant" });
    }
    const libraryId = url.searchParams.get("libraryId")?.trim() ?? "";
    const caseId = url.searchParams.get("caseId")?.trim() ?? "";
    if (!libraryId || !caseId) return json2(400, { ok: false, error: "library-and-case-required" });
    try {
      const bytes = variant === "thumbnail" ? await inspiration.localThumbnail(libraryId, caseId) : await inspiration.localImage(libraryId, caseId);
      if (bytes.byteLength === 0) return json2(404, { ok: false, error: "image-empty" });
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: {
          "content-type": "image/webp",
          "content-length": String(bytes.byteLength),
          "cache-control": "private, max-age=86400, immutable",
          "x-content-type-options": "nosniff"
        }
      });
    } catch (error) {
      const code = error?.code;
      if (code === "inspiration-library-not-found" || code === "inspiration-case-not-found" || code === "inspiration-image-not-local" || code === "inspiration-thumbnail-not-found") {
        return json2(404, { ok: false, error: code });
      }
      return json2(500, { ok: false, error: code ?? "inspiration-image-failed" });
    }
  };
}

// src/host/inspiration/store.ts
import { readFile as readFile3 } from "node:fs/promises";
import { join as join9, resolve as resolve8 } from "node:path";

// src/host/inspiration/zip.ts
import { inflateRawSync } from "node:zlib";
var EOCD_SIGNATURE = 101010256;
var CENTRAL_SIGNATURE = 33639248;
var LOCAL_SIGNATURE = 67324752;
var UTF8_FLAG = 2048;
var MAX_ENTRY_BYTES = 64 * 1024 * 1024;
var MAX_TOTAL_BYTES = 256 * 1024 * 1024;
var MAX_ENTRIES = 4096;
function fail2(message) {
  throw Object.assign(new Error(message), { code: "inspiration-package-invalid" });
}
function crc32Fallback(buffer) {
  let crc = 4294967295;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i] ?? 0;
    for (let k = 0; k < 8; k += 1) crc = crc >>> 1 ^ 3988292384 & -(crc & 1);
  }
  return ~crc >>> 0;
}
function crc32(buffer) {
  const fn = globalThis.__mycreatorCrc32;
  return typeof fn === "function" ? fn(buffer) : crc32Fallback(buffer);
}
function safeEntryName(value) {
  if (!value || value.includes("\0") || value.includes("\\")) return false;
  if (value.startsWith("/")) return false;
  const parts = value.split("/");
  return parts.every((part) => part.length > 0 && part !== "." && part !== "..");
}
function decodeName(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    fail2("invalid utf-8 entry name");
  }
}
function parseCentralDirectory(buffer) {
  if (buffer.length < 22) fail2("missing end of central directory");
  let eocdOffset = -1;
  const start = Math.max(0, buffer.length - 22 - 65535);
  for (let offset = buffer.length - 22; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset < 0) fail2("missing end of central directory");
  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesThisDisk = buffer.readUInt16LE(eocdOffset + 8);
  const entriesTotal = buffer.readUInt16LE(eocdOffset + 10);
  const centralSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesThisDisk !== entriesTotal) fail2("multi-disk zip is not supported");
  if (entriesTotal === 0 || entriesTotal > MAX_ENTRIES) fail2("unexpected entry count");
  if (centralOffset > eocdOffset || centralSize > eocdOffset - centralOffset) fail2("central directory out of bounds");
  const entries = [];
  let cursor = centralOffset;
  const centralEnd = centralOffset + centralSize;
  for (let index = 0; index < entriesTotal; index += 1) {
    if (cursor + 46 > centralEnd) fail2("truncated central directory");
    if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) fail2("invalid central directory entry");
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const diskStart = buffer.readUInt16LE(cursor + 34);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    if ((flags & ~UTF8_FLAG) !== 0) fail2("unsupported zip flags");
    if (method !== 0 && method !== 8) fail2("unsupported compression method");
    if (diskStart !== 0) fail2("multi-disk entry is not supported");
    if (compressedSize === 4294967295 || uncompressedSize === 4294967295 || localHeaderOffset === 4294967295) fail2("zip64 is not supported");
    if (compressedSize > MAX_ENTRY_BYTES || uncompressedSize > MAX_ENTRY_BYTES) fail2("zip entry is too large");
    const nameBytes = buffer.subarray(cursor + 46, cursor + 46 + nameLength);
    const name2 = decodeName(nameBytes);
    if (!safeEntryName(name2)) fail2("unsafe zip entry name");
    if (entries.some((entry) => entry.name === name2)) fail2("duplicate zip entry");
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > centralEnd) fail2("truncated central directory name");
    entries.push({ name: name2, flags, method, crc, compressedSize, uncompressedSize, localHeaderOffset });
    cursor = next;
  }
  if (cursor !== centralEnd) fail2("central directory size mismatch");
  return { entries, centralSize, centralOffset };
}
function extractEntry(buffer, entry) {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length) fail2("local header out of bounds");
  if (buffer.readUInt32LE(offset) !== LOCAL_SIGNATURE) fail2("invalid local header");
  const flags = buffer.readUInt16LE(offset + 6);
  const method = buffer.readUInt16LE(offset + 8);
  const crc = buffer.readUInt32LE(offset + 14);
  const compressedSize = buffer.readUInt32LE(offset + 18);
  const uncompressedSize = buffer.readUInt32LE(offset + 22);
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  if (flags !== entry.flags || method !== entry.method || crc !== entry.crc || compressedSize !== entry.compressedSize || uncompressedSize !== entry.uncompressedSize) {
    fail2("local header mismatch");
  }
  const nameBytes = buffer.subarray(offset + 30, offset + 30 + nameLength);
  if (decodeName(nameBytes) !== entry.name) fail2("local entry name mismatch");
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) fail2("compressed data out of bounds");
  const compressed = buffer.subarray(dataStart, dataEnd);
  let raw;
  if (entry.method === 0) {
    raw = Buffer.from(compressed);
  } else {
    try {
      raw = inflateRawSync(compressed, { maxOutputLength: entry.uncompressedSize });
    } catch {
      fail2("deflate stream is corrupt");
    }
  }
  if (raw.length !== entry.uncompressedSize) fail2("uncompressed size mismatch");
  if (crc32(raw) !== entry.crc) fail2("crc mismatch");
  return raw;
}
function readZipArchive(buffer) {
  const parsed = parseCentralDirectory(buffer);
  const entries = /* @__PURE__ */ new Map();
  let total = 0;
  for (const entry of parsed.entries) {
    entries.set(entry.name, entry);
    total += entry.uncompressedSize;
  }
  if (total > MAX_TOTAL_BYTES) fail2("zip expands beyond the allowed size");
  return {
    entries,
    names: [...entries.keys()],
    read(name2) {
      const entry = entries.get(name2);
      if (!entry) fail2(`missing zip entry: ${name2}`);
      return extractEntry(buffer, entry);
    }
  };
}

// src/host/inspiration/schema.ts
function invalid(message) {
  throw Object.assign(new Error(message), { code: "inspiration-package-invalid" });
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function requiredString2(value, label, max = 1e5) {
  if (typeof value !== "string" || !value.trim() || value.length > max) invalid(`invalid ${label}`);
  return value.trim();
}
function optionalString(value, label, max = 2e3) {
  if (value === void 0 || value === null) return void 0;
  if (typeof value !== "string") invalid(`invalid ${label}`);
  const out = value.trim();
  if (!out) return void 0;
  if (out.length > max) invalid(`invalid ${label}`);
  return out;
}
function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
function isSafePackageImagePath(value) {
  if (!value || value.length > 300 || value.includes("\\") || value.includes("\0")) return false;
  if (value.startsWith("/") || !/\.webp$/i.test(value)) return false;
  const parts = value.split("/");
  return parts.every((part) => part.length > 0 && part !== "." && part !== "..");
}
function isSafeImageValue(value) {
  return isHttpUrl(value) || isSafePackageImagePath(value);
}
function validateSource(value) {
  if (!isObject(value)) invalid("invalid source metadata");
  return {
    id: requiredString2(value.id, "source.id", 120),
    name: requiredString2(value.name, "source.name", 240),
    repository: requiredString2(value.repository, "source.repository", 2e3),
    commit: requiredString2(value.commit, "source.commit", 120),
    license: requiredString2(value.license, "source.license", 240),
    ...optionalString(value.licenseNote, "source.licenseNote", 1e3) ? { licenseNote: optionalString(value.licenseNote, "source.licenseNote", 1e3) } : {},
    attribution: requiredString2(value.attribution, "source.attribution", 500)
  };
}
function validateIndex(value) {
  if (!isObject(value)) invalid("invalid inspiration index");
  if (value.formatVersion !== 1) invalid("unsupported inspiration index version");
  if (!Array.isArray(value.libraries) || value.libraries.length === 0) invalid("inspiration index has no libraries");
  const libraries = value.libraries.map((library) => {
    if (!isObject(library)) invalid("invalid library summary");
    if (!Array.isArray(library.sources)) invalid("library sources are required");
    return {
      id: requiredString2(library.id, "library.id", 120),
      name: requiredString2(library.name, "library.name", 240),
      description: requiredString2(library.description, "library.description", 1e3),
      caseCount: typeof library.caseCount === "number" ? library.caseCount : invalid("invalid library caseCount"),
      package: requiredString2(library.package, "library.package", 240),
      sources: library.sources.map(validateSource)
    };
  });
  const total = libraries.reduce((sum, library) => sum + library.caseCount, 0);
  if (value.total !== total) invalid("inspiration index total mismatch");
  return { formatVersion: 1, libraries, total };
}
function validateManifest(value) {
  if (!isObject(value)) invalid("invalid inspiration manifest");
  if (value.formatVersion !== 1 || value.caseSchemaVersion !== 1) invalid("unsupported inspiration package version");
  if (!Array.isArray(value.caseFiles) || value.caseFiles.length === 0) invalid("manifest caseFiles are required");
  if (!Array.isArray(value.sources) || value.sources.length === 0) invalid("manifest sources are required");
  return {
    formatVersion: 1,
    caseSchemaVersion: 1,
    id: requiredString2(value.id, "manifest.id", 120),
    name: requiredString2(value.name, "manifest.name", 240),
    description: requiredString2(value.description, "manifest.description", 1e3),
    caseFiles: value.caseFiles.map((name2) => requiredString2(name2, "manifest.caseFile", 240)),
    caseCount: typeof value.caseCount === "number" ? value.caseCount : invalid("invalid manifest caseCount"),
    sources: value.sources.map(validateSource)
  };
}
function validateCase(value) {
  if (!isObject(value)) invalid("invalid case");
  const type = value.type;
  if (type !== "image" && type !== "video") invalid("invalid case type");
  const image = requiredString2(value.image, "case.image", 2e3);
  if (!isSafeImageValue(image)) invalid("unsafe case image address");
  const thumbnail = optionalString(value.thumbnail, "case.thumbnail", 300);
  if (thumbnail !== void 0 && !isSafePackageImagePath(thumbnail)) invalid("unsafe case thumbnail address");
  const sourceId = requiredString2(value.sourceId, "case.sourceId", 120);
  const id = requiredString2(value.id, "case.id", 240);
  if (!id.startsWith(`${sourceId}::`)) invalid("case id must be namespaced by sourceId");
  const description = requiredString2(value.description, "case.description", 4e3);
  const tags = value.tags;
  if (tags !== void 0 && (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string"))) invalid("invalid case tags");
  return {
    id,
    name: requiredString2(value.name, "case.name", 400),
    type,
    prompt: requiredString2(value.prompt, "case.prompt", 64e3),
    description,
    source: requiredString2(value.source, "case.source", 240),
    sourceId,
    image,
    ...thumbnail ? { thumbnail } : {},
    category: requiredString2(value.category, "case.category", 240),
    ...optionalString(value.sourceCategory, "case.sourceCategory", 400) ? { sourceCategory: optionalString(value.sourceCategory, "case.sourceCategory", 400) } : {},
    ...optionalString(value.sourceUrl, "case.sourceUrl", 2e3) ? { sourceUrl: optionalString(value.sourceUrl, "case.sourceUrl", 2e3) } : {},
    ...optionalString(value.author, "case.author", 300) ? { author: optionalString(value.author, "case.author", 300) } : {},
    ...optionalString(value.imageAlt, "case.imageAlt", 500) ? { imageAlt: optionalString(value.imageAlt, "case.imageAlt", 500) } : {},
    ...Array.isArray(tags) ? { tags: tags.filter((tag) => typeof tag === "string").slice(0, 100) } : {},
    ...value.featured === true ? { featured: true } : {},
    ...Array.isArray(value.additionalAttributions) ? {
      additionalAttributions: value.additionalAttributions.filter((item) => isObject(item)).map((item) => ({
        source: requiredString2(item.source, "attribution.source", 240),
        sourceId: requiredString2(item.sourceId, "attribution.sourceId", 120),
        ...optionalString(item.sourceUrl, "attribution.sourceUrl", 2e3) ? { sourceUrl: optionalString(item.sourceUrl, "attribution.sourceUrl", 2e3) } : {},
        ...optionalString(item.author, "attribution.author", 300) ? { author: optionalString(item.author, "attribution.author", 300) } : {}
      })).slice(0, 50)
    } : {}
  };
}
function validateCaseFile(value, libraryId) {
  if (!isObject(value)) invalid("invalid case file");
  if (value.caseSchemaVersion !== 1) invalid("unsupported case schema version");
  if (value.libraryId !== libraryId) invalid("case libraryId mismatch");
  if (!Array.isArray(value.cases)) invalid("case file has no cases array");
  return value.cases.map(validateCase);
}
function publicIndex(index) {
  return { schemaVersion: 2, libraries: index.libraries, total: index.total };
}

// src/host/inspiration/store.ts
function fail3(message, code = "inspiration-package-invalid") {
  throw Object.assign(new Error(message), { code });
}
function safePackageName(value) {
  return /^[a-z0-9][a-z0-9._-]*\.zip$/i.test(value) && !value.includes("..");
}
function createInspirationStore(packageRoot) {
  const assetsDir = resolve8(packageRoot, "assets", "inspiration");
  let indexPromise = null;
  const indexCache = {};
  const libraries = /* @__PURE__ */ new Map();
  async function loadIndex() {
    if (indexCache.value) return indexCache.value;
    if (indexPromise) return indexPromise;
    indexPromise = (async () => {
      let parsed;
      try {
        parsed = JSON.parse(await readFile3(join9(assetsDir, "index.json"), "utf8"));
      } catch {
        fail3("灵感库索引缺失或不可读", "inspiration-index-unavailable");
      }
      const index = validateIndex(parsed);
      const seen = /* @__PURE__ */ new Set();
      for (const library of index.libraries) {
        if (seen.has(library.id)) fail3(`重复的案例库: ${library.id}`);
        seen.add(library.id);
        if (!safePackageName(library.package)) fail3(`非法案例库包名: ${library.package}`);
      }
      indexCache.value = index;
      return index;
    })().catch((error) => {
      indexPromise = null;
      throw error;
    });
    return indexPromise;
  }
  function findSummary(index, libraryId) {
    const summary = index.libraries.find((library) => library.id === libraryId);
    if (!summary) fail3(`未知案例库: ${libraryId}`, "inspiration-library-not-found");
    return summary;
  }
  async function loadLibrary(libraryId) {
    const cached = libraries.get(libraryId);
    if (cached) return cached;
    const promise = (async () => {
      const index = await loadIndex();
      const summary = findSummary(index, libraryId);
      let zipBuffer;
      try {
        zipBuffer = await readFile3(join9(assetsDir, summary.package));
      } catch {
        fail3(`案例库包缺失: ${libraryId}`, "inspiration-package-missing");
      }
      let archive;
      try {
        archive = readZipArchive(zipBuffer);
      } catch (error) {
        throw Object.assign(new Error(`案例库包损坏: ${libraryId}: ${error instanceof Error ? error.message : String(error)}`), {
          code: "inspiration-package-invalid"
        });
      }
      let manifest;
      try {
        manifest = validateManifest(JSON.parse(archive.read("manifest.json").toString("utf8")));
      } catch (error) {
        if (error?.code === "inspiration-package-invalid") throw error;
        fail3(`manifest 无法解析: ${libraryId}`);
      }
      if (manifest.id !== libraryId) fail3(`manifest.libraryId 不匹配: ${libraryId}`);
      if (manifest.caseCount !== summary.caseCount) fail3(`案例数量不一致: ${libraryId}`);
      if (manifest.name !== summary.name || manifest.description !== summary.description) fail3(`案例库名称或描述不一致: ${libraryId}`);
      if (JSON.stringify(manifest.sources) !== JSON.stringify(summary.sources)) fail3(`来源元数据不一致: ${libraryId}`);
      const seenFiles = /* @__PURE__ */ new Set();
      const cases = [];
      const seenIds = /* @__PURE__ */ new Set();
      for (const caseFile of manifest.caseFiles) {
        if (!caseFile || caseFile.startsWith("/") || caseFile.split("/").some((part) => part === ".." || part === "." || part === "")) fail3(`非法案例文件名: ${caseFile}`);
        if (seenFiles.has(caseFile)) fail3(`重复案例文件: ${caseFile}`);
        seenFiles.add(caseFile);
        let parsedCases;
        try {
          parsedCases = validateCaseFile(JSON.parse(archive.read(caseFile).toString("utf8")), libraryId);
        } catch (error) {
          if (error?.code === "inspiration-package-invalid") throw error;
          fail3(`案例 JSON 无法解析: ${caseFile}`);
        }
        for (const item of parsedCases) {
          if (seenIds.has(item.id)) fail3(`重复案例: ${item.id}`);
          seenIds.add(item.id);
          const source = manifest.sources.find((entry) => entry.id === item.sourceId);
          if (!source) fail3(`案例来源不在 manifest 中: ${item.sourceId}`);
          if (source.name !== item.source) fail3(`案例来源名称不一致: ${item.id}`);
          if (!isHttpUrl(item.image)) {
            if (!isSafePackageImagePath(item.image) || !archive.entries.has(item.image)) fail3(`案例图片不在包中: ${item.id}`);
          }
          if (item.thumbnail && (!isSafePackageImagePath(item.thumbnail) || !archive.entries.has(item.thumbnail))) {
            fail3(`案例缩略图不在包中: ${item.id}`);
          }
          cases.push(item);
        }
      }
      if (cases.length !== manifest.caseCount) fail3(`实际案例数量不一致: ${libraryId}`);
      const response = {
        schemaVersion: 2,
        id: manifest.id,
        name: manifest.name,
        description: manifest.description,
        caseCount: manifest.caseCount,
        sources: manifest.sources,
        cases
      };
      return { response, archive, casesById: new Map(cases.map((item) => [item.id, item])) };
    })().catch((error) => {
      libraries.delete(libraryId);
      throw error;
    });
    libraries.set(libraryId, promise);
    return promise;
  }
  return {
    async catalog() {
      return publicIndex(await loadIndex());
    },
    async library(libraryId) {
      return (await loadLibrary(libraryId)).response;
    },
    async localImage(libraryId, caseId) {
      const loaded = await loadLibrary(libraryId);
      const item = loaded.casesById.get(caseId);
      if (!item) fail3(`未知案例: ${caseId}`, "inspiration-case-not-found");
      if (isHttpUrl(item.image)) fail3(`该案例使用远程图片: ${caseId}`, "inspiration-image-not-local");
      return loaded.archive.read(item.image);
    },
    async localThumbnail(libraryId, caseId) {
      const loaded = await loadLibrary(libraryId);
      const item = loaded.casesById.get(caseId);
      if (!item) fail3(`未知案例: ${caseId}`, "inspiration-case-not-found");
      if (!item.thumbnail) fail3(`该案例没有本地缩略图: ${caseId}`, "inspiration-thumbnail-not-found");
      return loaded.archive.read(item.thumbnail);
    }
  };
}

// src/host/routes/register.ts
function registerRoutes({
  ctx,
  media,
  diag,
  configStore,
  submissions,
  uiBridge,
  getDefaultWorkspace,
  packageRoot
}) {
  let disposeRoute = null;
  let disposeAsset = null;
  let disposeInspiration = null;
  const inspiration = createInspirationStore(packageRoot);
  const installAsset = (connection) => {
    if (disposeAsset !== null) return;
    try {
      disposeAsset = connection.fetch.register({
        path: ASSET_PATH,
        methods: ["GET"],
        requestBody: "buffered",
        fetch: (request3) => serveAsset(request3, media, getDefaultWorkspace)
      });
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };
  const installInspiration = (connection) => {
    if (disposeInspiration !== null) return;
    try {
      disposeInspiration = connection.fetch.register({
        path: INSPIRATION_IMAGE_PATH,
        methods: ["GET"],
        requestBody: "buffered",
        fetch: createInspirationImageHandler({ inspiration })
      });
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };
  const install = (scope) => {
    const connection = scope?.get?.("connection");
    diag.connection = Boolean(connection);
    if (!connection || typeof connection.fetch?.register !== "function") {
      diag.error = "connection service does not expose fetch.register()";
      return;
    }
    installAsset(connection);
    installInspiration(connection);
    if (diag.registered) return;
    try {
      disposeRoute = connection.fetch.register({
        path: ROUTE_PATH,
        methods: ["GET", "POST"],
        requestBody: "buffered",
        fetch: createRouteHandler({ media, ctx, diag, configStore, submissions, uiBridge, inspiration, getDefaultWorkspace })
      });
      diag.registered = true;
      diag.error = null;
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };
  install(ctx);
  if (typeof ctx.inject === "function") {
    try {
      ctx.inject(["connection"], (scope) => {
        install(scope);
      });
    } catch {
    }
  }
  ctx.effect(() => () => {
    for (const dispose of [disposeRoute, disposeAsset, disposeInspiration]) {
      if (dispose === null) continue;
      try {
        dispose();
      } catch {
      }
    }
    disposeRoute = null;
    disposeAsset = null;
    disposeInspiration = null;
    diag.registered = false;
  }, "mycreator: route cleanup");
  const mountWebServerProbe = (scope) => {
    const webServer = scope?.get?.("webServer");
    if (!webServer || typeof webServer.register !== "function") return;
    scope.effect(
      () => webServer.register({
        kind: "exact",
        path: "/mycreator/status",
        handler: (request3, response) => {
          const host = String(request3.headers?.host || "");
          const secFetch = String(request3.headers?.["sec-fetch-site"] || "").toLowerCase();
          const loopback = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host);
          if (!loopback || secFetch === "cross-site") {
            response.writeHead(403);
            response.end("forbidden");
            return;
          }
          const body = {
            ok: true,
            route: ROUTE_PATH,
            assetRoute: ASSET_PATH,
            registered: diag.registered,
            connection: diag.connection,
            error: diag.error,
            configured: media.status().configured,
            channels: media.channels(),
            canEditConfig: configStore.canEditConfig(ctx),
            ...uiBridge.getUiState()
          };
          response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          response.end(JSON.stringify(body));
        }
      }),
      "mycreator: status probe"
    );
  };
  if (ctx.get?.("webServer")) {
    mountWebServerProbe(ctx);
  } else if (typeof ctx.inject === "function") {
    try {
      ctx.inject(["webServer"], (scope) => mountWebServerProbe(scope));
    } catch {
    }
  }
}

// src/host/tools/register.ts
import { defineTool } from "@deepseek-ai/dsh-tools";

// src/host/tools/image-workflow.ts
import { randomUUID as randomUUID9 } from "node:crypto";
function toReferences3(args) {
  if (!Array.isArray(args?.references)) return void 0;
  return args.references.filter((v) => typeof v === "string" && v.trim() !== "").map((v) => ({
    role: "reference",
    type: "image",
    ...v.trim().startsWith("http") ? { url: v.trim() } : { file_id: v.trim() }
  }));
}
async function resolveChannelAndModel(media, args, signal) {
  const catalog = await media.listModels({ category: "image", signal });
  const cfg = media.getConfig();
  const model = typeof args?.model === "string" && args.model.trim() ? args.model.trim() : cfg.imageModel || catalog[0]?.id || "";
  if (!model) throw new Error("没有可用的图片模型，请先配置渠道密钥并刷新模型目录");
  const explicitChannel = typeof args?.channel === "string" && args.channel.trim() ? args.channel.trim() : "";
  const channel = explicitChannel || (!args?.model ? cfg.imageChannelId : "") || catalog.find((m) => m.id === model)?.channelId || media.channels().find((c) => c.configured && c.enabled)?.id;
  if (!channel) throw new Error("尚未配置可用渠道，请在 MyCreator 渠道设置或配置中设置 API 密钥");
  return { model, channelId: channel };
}
function createImageWorkflow(media, submissions, maybeRequestApproval) {
  async function generate(args, exec) {
    const signal = exec?.signal;
    signal?.throwIfAborted();
    const count = Number.isInteger(args?.n) ? Math.min(15, Math.max(1, args.n)) : 1;
    const { model, channelId } = await resolveChannelAndModel(media, args, signal);
    if (maybeRequestApproval) {
      await maybeRequestApproval(`调用 ${model} 生成 ${count} 张图片（渠道：${channelId}）`, exec);
    }
    const save = args?.save !== false;
    const waitSeconds = Number.isFinite(args?.wait_seconds) ? args.wait_seconds : count > 1 ? 0 : 50;
    const baseSnapshot = {
      kind: "image",
      channelId,
      model,
      prompt: String(args.prompt || "").trim(),
      ...typeof args.original_prompt === "string" && args.original_prompt.trim() ? { originalPrompt: args.original_prompt.trim() } : {},
      params: {
        n: 1,
        ...args.resolution ? { resolution: args.resolution } : {},
        ...args.aspect_ratio ? { aspect_ratio: args.aspect_ratio } : {},
        ...args.size ? { size: args.size } : {},
        ...args.output_format ? { output_format: args.output_format } : {},
        ...typeof args.watermark === "boolean" ? { providerOptions: { watermark: args.watermark } } : {},
        waitSeconds
      },
      references: toReferences3(args) || []
    };
    if (count === 1) {
      const submissionId = `mc_${randomUUID9().replace(/-/g, "").slice(0, 16)}`;
      submissions.prepare(submissionId, baseSnapshot, { source: "chat" });
      const sub = await submissions.generate(submissionId, { signal });
      let saved = [];
      if (save && sub.task?.status === "succeeded") {
        const dl = await submissions.save(submissionId, { signal });
        saved = dl.saved || [];
      }
      return {
        submissionId,
        state: sub.state,
        task: sub.task,
        creation: sub.creation,
        saved,
        summary: sub.task ? summarize(sub.task) : `submission ${submissionId} (${sub.state})`
      };
    }
    const ids = Array.from({ length: count }, () => `mc_${randomUUID9().replace(/-/g, "").slice(0, 16)}`);
    for (const id of ids) {
      signal?.throwIfAborted();
      submissions.prepare(id, baseSnapshot, { source: "chat" });
    }
    const results = [];
    for (const id of ids) {
      signal?.throwIfAborted();
      try {
        const sub = await submissions.generate(id, { signal });
        let saved = [];
        if (save && sub.task?.status === "succeeded") {
          const dl = await submissions.save(id, { signal });
          saved = dl.saved || [];
        }
        results.push({
          submissionId: id,
          state: sub.state,
          task: sub.task,
          creation: sub.creation,
          saved
        });
      } catch (err) {
        signal?.throwIfAborted();
        results.push({ submissionId: id, state: "unknown", error: messageOf2(err) });
      }
    }
    return {
      results,
      summary: `已提交 ${results.length} 个独立生图任务，请对未完成任务使用 mycreator_task 查询`
    };
  }
  async function inspect(args, exec) {
    const signal = exec?.signal;
    signal?.throwIfAborted();
    const id = String(args.submission_id || "").trim();
    if (args.action === "cancel") {
      const sub2 = await submissions.get(id, { refresh: false, signal });
      if (!sub2.task?.id) return { submissionId: id, error: "该提交尚未产生远端任务 ID，无法取消" };
      const task = await media.cancelTask(sub2.task.id, sub2.channelId, signal);
      return { submissionId: id, task: trimTask(task), summary: summarize(task) };
    }
    const waitSeconds = Number.isFinite(args.wait_seconds) ? Math.max(0, args.wait_seconds) : 0;
    let sub = await submissions.get(id, { refresh: true, signal });
    const deadline = Date.now() + waitSeconds * 1e3;
    const pollMs = media.getConfig().pollIntervalMs || 3e3;
    while (sub.task && PENDING_STATUSES2.has(sub.task.status) && Date.now() < deadline) {
      await abortableSleep2(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
      sub = await submissions.get(id, { refresh: true, signal });
    }
    let saved = sub.saved || [];
    if ((args.action === "download" || args.action === "status" && sub.task?.status === "succeeded") && sub.task?.status === "succeeded" && saved.length === 0) {
      const dl = await submissions.save(id, { signal });
      saved = dl.saved || [];
    }
    return {
      submissionId: id,
      state: sub.state,
      task: sub.task,
      saved,
      summary: sub.task ? summarize(sub.task) : `submission ${id} (${sub.state})`,
      ...sub.queryError ? { error: sub.queryError } : {}
    };
  }
  return { generate, inspect };
}

// src/host/tools/presenters.ts
function asObj(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function mediaPresentation(_args, value) {
  const row = asObj(value);
  return {
    mycreator: 1,
    submissionId: typeof row.submissionId === "string" ? row.submissionId : null,
    state: typeof row.state === "string" ? row.state : null,
    task: row.task ?? null,
    saved: Array.isArray(row.saved) ? row.saved : [],
    results: Array.isArray(row.results) ? row.results : [],
    summary: typeof row.summary === "string" ? row.summary : null,
    error: typeof row.error === "string" ? row.error : null
  };
}
function textContent(text) {
  return [{ type: "text", text }];
}
function purePresentCall(title, rawInput) {
  return {
    card: "generic",
    kind: "execute",
    title,
    ...rawInput !== void 0 ? { rawInput } : {}
  };
}
function purePresentResult(title, result) {
  return {
    card: "generic",
    title: result.isError ? `${title}（失败）` : title
  };
}
function summarizePrompt(args) {
  const a = asObj(args);
  const p = typeof a.prompt === "string" ? a.prompt.trim() : "";
  return p.length > 48 ? `${p.slice(0, 48)}...` : p;
}

// src/host/tools/register.ts
var asText = (value) => typeof value === "string" ? value : JSON.stringify(value, null, 2);
function asSource(value) {
  return value.startsWith("http") ? { url: value } : { file_id: value };
}
function registerTools({
  ctx,
  media,
  submissions,
  uiBridge,
  getDefaultWorkspace
}) {
  async function maybeRequestApproval(summary, exec) {
    if (!media.getConfig().confirmSpending) return;
    const approval = ctx.get?.("approval");
    if (!approval || typeof approval.request !== "function") return;
    const decision = await approval.request({
      title: "MyCreator 付费生成确认",
      description: summary,
      signal: exec?.signal
    });
    if (decision === false || decision?.kind === "deny" || decision?.approved === false) {
      throw new Error("用户取消了此次付费媒体生成");
    }
  }
  const images = createImageWorkflow(media, submissions, maybeRequestApproval);
  const register = (def) => {
    ctx.effect(() => ctx.tools.register(def), `mycreator: tool ${def.name}`);
  };
  register(defineTool({
    name: "mycreator_open",
    description: "Open the MyCreator Creator Console in the connected DSH Web/Desktop Client (replacing the default chat main area) and optionally select a creation mode (image, video, inspiration, game, novel). Reports clientReady: false honestly when running headless or when no browser client is connected.",
    parameters: {
      mode: {
        type: "string",
        enum: ["image", "video", "inspiration", "game", "novel"],
        description: "Target workbench mode to focus."
      },
      workspace: {
        type: "string",
        description: "Optional workspace directory path to focus in project modes."
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean", required: true },
          clientReady: { type: "boolean", required: true },
          action: { type: "string", required: true },
          mode: { type: "string" },
          workspace: { type: "string" },
          sessionId: { type: "string" },
          seq: { type: "integer" },
          code: { type: "string" },
          message: { type: "string", required: true }
        }
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: (_args, value) => ({
        mycreator: 1,
        uiAction: "open",
        ok: value?.ok === true,
        mode: value?.mode || null,
        workspace: value?.workspace || null,
        seq: value?.seq ?? null
      })
    },
    presentCall: (args) => purePresentCall(`打开 创作控制台${args?.mode ? `（${args.mode}）` : ""}`),
    presentResult: (_args, result) => purePresentResult("打开 创作控制台", result),
    async execute(args) {
      const res = uiBridge.requestUiAction("open", {
        mode: args?.mode,
        workspace: typeof args?.workspace === "string" ? args.workspace : void 0
      });
      const hb = res.heartbeat;
      return {
        ok: res.ok,
        clientReady: res.clientReady,
        action: "open",
        ...res.command?.mode ? { mode: res.command.mode } : args?.mode ? { mode: args.mode } : hb ? { mode: hb.activeMode } : {},
        ...res.command?.workspace ? { workspace: res.command.workspace } : hb ? { workspace: hb.activeWorkspace } : {},
        ...hb ? { sessionId: hb.activeSessionId } : {},
        ...res.command ? { seq: res.command.seq } : {},
        ...res.code ? { code: res.code } : {},
        message: res.message
      };
    }
  }));
  register(defineTool({
    name: "mycreator_close",
    description: "Close the MyCreator Creator Console in the connected DSH Web/Desktop Client and restore the default conversation chat view.",
    parameters: {},
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean", required: true },
          clientReady: { type: "boolean", required: true },
          action: { type: "string", required: true },
          mode: { type: "string" },
          workspace: { type: "string" },
          sessionId: { type: "string" },
          seq: { type: "integer" },
          code: { type: "string" },
          message: { type: "string", required: true }
        }
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: (_args, value) => ({
        mycreator: 1,
        uiAction: "close",
        ok: value?.ok === true,
        mode: value?.mode || null,
        workspace: value?.workspace || null,
        sessionId: value?.sessionId || null,
        seq: value?.seq ?? null
      })
    },
    presentCall: () => purePresentCall("退出创作模式并返回对话"),
    presentResult: (_args, result) => purePresentResult("返回对话", result),
    async execute() {
      const res = uiBridge.requestUiAction("close");
      const hb = res.heartbeat;
      return {
        ok: res.ok,
        clientReady: res.clientReady,
        action: "close",
        // 交接信息：客户端已连接时如实报告模式 / 工作区 / 目标会话（C4）
        ...hb ? { mode: hb.activeMode, workspace: hb.activeWorkspace, sessionId: hb.activeSessionId } : {},
        ...res.command ? { seq: res.command.seq } : {},
        ...res.code ? { code: res.code } : {},
        message: res.message
      };
    }
  }));
  register(defineTool({
    name: "mycreator_models",
    description: "List configured image/video channels and available model IDs, parameters, and defaults.",
    parameters: {
      category: { type: "string", enum: ["image", "video"], description: "Filter by media type." },
      channel: { type: "string", description: "Optional channel ID or name." },
      refresh: { type: "boolean", description: "Bypass 5-minute model catalog cache." }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          models: { type: "array", items: { type: "json" } },
          channels: { type: "array", items: { type: "json" } },
          error: { type: "string" }
        }
      },
      render: (_args, value) => textContent(asText(value))
    },
    isConcurrencySafe: () => true,
    presentCall: (args) => purePresentCall("查询 MyCreator 媒体模型目录", args),
    presentResult: (_args, result) => purePresentResult("查询 MyCreator 媒体模型目录", result),
    async execute(args, exec) {
      try {
        const models = await media.listModels({
          category: args?.category,
          refresh: args?.refresh === true,
          channelId: typeof args?.channel === "string" && args.channel ? args.channel : void 0,
          signal: exec?.signal
        });
        const state = media.status();
        return {
          models,
          channels: media.channels(),
          defaults: {
            image: { model: state.imageModel, channel: state.imageChannelId },
            video: { model: state.videoModel, channel: state.videoChannelId }
          }
        };
      } catch (error) {
        if (exec?.signal?.aborted) {
          return { models: [], channels: media.channels(), cancelled: true, error: "已取消查询模型目录" };
        }
        return { models: [], channels: media.channels(), error: error instanceof Error ? error.message : String(error) };
      }
    }
  }));
  register(defineTool({
    name: "mycreator_image",
    description: "Generate or edit images via configured channels using durable prepare->generate receipts. For n>1, creates n independent tasks and returns submissionIds to poll with mycreator_task. Honors exec.signal cancellation.",
    parameters: {
      prompt: { type: "string", required: true, description: "Visual prompt describing the image." },
      original_prompt: { type: "string", description: "Original user prompt before enrichment." },
      model: { type: "string", description: "Model ID from mycreator_models." },
      channel: { type: "string", description: "Optional channel ID or name." },
      resolution: { type: "string", description: "Quality tier e.g. 1K, 2K, 4K." },
      aspect_ratio: { type: "string", description: "Aspect ratio e.g. 16:9, 1:1, 9:16." },
      size: { type: "string", description: "Exact pixel size e.g. 1024x1024." },
      n: { type: "integer", description: "Number of independent tasks (1-15)." },
      output_format: { type: "string", enum: ["jpeg", "png"], description: "Output format when supported." },
      watermark: { type: "boolean", description: "Whether to include vendor AI watermark." },
      references: { type: "array", items: { type: "string" }, description: "Reference image URLs or file IDs." },
      save: { type: "boolean", description: "Save completed images to outputDir (default true)." },
      wait_seconds: { type: "integer", description: "Wait budget in seconds (0-50)." }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          submissionId: { type: "string" },
          state: { type: "string" },
          task: { type: "json" },
          saved: { type: "array", items: { type: "json" } },
          results: { type: "array", items: { type: "json" } },
          summary: { type: "string" },
          error: { type: "string" }
        }
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation
    },
    presentCall: (args) => purePresentCall(`生成图片: ${summarizePrompt(args)}`),
    presentResult: (_args, result) => purePresentResult("图片生成", result),
    async execute(args, exec) {
      try {
        return await images.generate(args, exec);
      } catch (error) {
        if (exec?.signal?.aborted) {
          return { state: "cancelled", cancelled: true, error: "图片生成等待已取消（已提交的远端任务可通过 mycreator_task 查询）" };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 24e4
  }));
  register(defineTool({
    name: "mycreator_video",
    description: "Generate a video through a configured MiniMax (Hailuo) or compatible channel (text-to-video, first frame, first+last frame, or reference). Defaults wait_seconds to 0 and returns a task receipt for mycreator_task. Honors exec.signal cancellation.",
    parameters: {
      prompt: { type: "string", description: "Shot description." },
      model: { type: "string", description: "Video model ID from mycreator_models." },
      channel: { type: "string", description: "Optional mote channel ID or name." },
      duration: { type: "integer", description: "Video duration in seconds." },
      resolution: { type: "string", description: "Video resolution e.g. 720p, 1080p." },
      aspect_ratio: { type: "string", description: "Aspect ratio e.g. 16:9, 9:16, 1:1." },
      generate_audio: { type: "boolean", description: "Generate audio if supported." },
      seed: { type: "integer", description: "Optional seed." },
      first_frame: { type: "string", description: "First frame URL or file ID." },
      last_frame: { type: "string", description: "Last frame URL or file ID." },
      references: { type: "array", items: { type: "json" }, description: "Multimodal references." },
      watermark: { type: "boolean", description: "Vendor watermark toggle." },
      wait_seconds: { type: "integer", description: "Submit-side wait in seconds (default 0)." }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          task: { type: "json" },
          summary: { type: "string" },
          error: { type: "string" }
        }
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation
    },
    presentCall: (args) => purePresentCall(`生成视频: ${summarizePrompt(args)}`),
    presentResult: (_args, result) => purePresentResult("视频生成", result),
    async execute(args, exec) {
      const signal = exec?.signal;
      signal?.throwIfAborted();
      try {
        await maybeRequestApproval(`生成视频（模型：${args?.model || media.getConfig().videoModel}）`, exec);
        const references = Array.isArray(args?.references) ? args.references.slice() : [];
        if (typeof args?.first_frame === "string" && args.first_frame.trim()) {
          references.push({ role: "first_frame", type: "image", ...asSource(args.first_frame.trim()) });
        }
        if (typeof args?.last_frame === "string" && args.last_frame.trim()) {
          references.push({ role: "last_frame", type: "image", ...asSource(args.last_frame.trim()) });
        }
        const task = await media.generateVideo({
          prompt: args?.prompt,
          model: args?.model,
          channelId: typeof args?.channel === "string" && args.channel ? args.channel : void 0,
          duration: args?.duration,
          resolution: args?.resolution,
          aspect_ratio: args?.aspect_ratio,
          generateAudio: args?.generate_audio,
          seed: args?.seed,
          references: references.length > 0 ? references : void 0,
          providerOptions: typeof args?.watermark === "boolean" ? { watermark: args.watermark } : void 0,
          waitSeconds: Number.isFinite(args?.wait_seconds) ? args.wait_seconds : 0,
          signal
        });
        return { task: trimTask(task), summary: summarize(task) };
      } catch (error) {
        if (signal?.aborted) {
          return { cancelled: true, error: "视频生成等待已取消" };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 18e4
  }));
  register(defineTool({
    name: "mycreator_task",
    description: "Check status, cancel, or download artifacts for a mycreator_image (via submission_id) or mycreator_video (via task_id) task. Polling honors exec.signal.",
    parameters: {
      action: { type: "string", required: true, enum: ["status", "cancel", "download"], description: "Task action." },
      submission_id: { type: "string", description: "Durable submissionId from mycreator_image." },
      task_id: { type: "string", description: "Task ID from mycreator_video or legacy task." },
      channel: { type: "string", description: "Optional channel ID." },
      wait_seconds: { type: "integer", description: "Max poll wait in seconds (0-600)." }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          submissionId: { type: "string" },
          state: { type: "string" },
          task: { type: "json" },
          saved: { type: "array", items: { type: "json" } },
          summary: { type: "string" },
          error: { type: "string" }
        }
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation
    },
    presentCall: (args) => purePresentCall(`查询任务 (${args?.action || "status"})`),
    presentResult: (_args, result) => purePresentResult("媒体任务状态", result),
    async execute(args, exec) {
      const signal = exec?.signal;
      signal?.throwIfAborted();
      try {
        if (args?.submission_id) {
          if (args.task_id) return { error: "请二选一传入 submission_id 或 task_id" };
          return await images.inspect(args, exec);
        }
        const id = typeof args?.task_id === "string" ? args.task_id.trim() : "";
        if (!id) return { error: "submission_id 或 task_id 必填其一" };
        if (args.action === "cancel") {
          const task2 = await media.cancelTask(id, args.channel, signal);
          return { task: trimTask(task2), summary: summarize(task2) };
        }
        const waitSeconds = Number.isFinite(args?.wait_seconds) ? Math.max(0, args.wait_seconds) : 0;
        let task = await media.getTask(id, args.channel, signal);
        const pollMs = media.getConfig().pollIntervalMs || 3e3;
        const deadline = Date.now() + waitSeconds * 1e3;
        while (PENDING_STATUSES2.has(task.status) && Date.now() < deadline) {
          await abortableSleep2(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
          task = await media.getTask(id, args.channel, signal);
        }
        if (args.action === "download") {
          const saved = await media.saveArtifacts(task, { signal });
          return { task: trimTask(task), saved: saved.saved, summary: summarize(task) };
        }
        return { task: trimTask(task), summary: summarize(task) };
      } catch (error) {
        if (signal?.aborted) {
          return { cancelled: true, error: "任务查询/等待已取消" };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 66e4
  }));
  register(defineTool({
    name: "mycreator_project",
    description: "Inspect, preflight-check host binaries (playwright, gh, wechatide), scaffold on explicit request, or build single-file HTML5 games in the workspace for game and novel modes.",
    parameters: {
      action: { type: "string", required: true, enum: ["scan", "preflight", "scaffold", "build_game"], description: "Workspace project operation." },
      mode: { type: "string", enum: ["game", "novel"], description: "Creator project mode." },
      workspace: { type: "string", description: "Optional workspace root directory; defaults to session workingDirectory." },
      project: { type: "string", description: "Game project subdirectory (for build_game) or new project slug (for scaffold)." },
      title: { type: "string", description: "Optional title when scaffolding." },
      template: { type: "string", enum: ["collector", "arcade"], description: "Game template when scaffolding game mode." }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          ok: { type: "boolean", required: true },
          action: { type: "string", required: true },
          error: { type: "string" }
        }
      },
      render: (_args, value) => textContent(asText(value))
    },
    isConcurrencySafe: (args) => args?.action === "scan" || args?.action === "preflight",
    presentCall: (args) => purePresentCall(`项目操作: ${args?.action || "scan"} (${args?.mode || "workspace"})`),
    presentResult: (_args, result) => purePresentResult("MyCreator 项目操作", result),
    async execute(args, exec) {
      try {
        if (args.action === "preflight") {
          const report = await runPreflight({ refresh: true });
          return { ok: true, action: "preflight", report };
        }
        let root = typeof args.workspace === "string" && args.workspace.trim() ? args.workspace.trim() : "";
        if (!root && exec?.agent?.session?.header?.cwd) {
          root = String(exec.agent.session.header.cwd);
        }
        if (!root && exec?.agent) {
          const wd = ctx.get?.("workingDirectory");
          if (wd && typeof wd.ensure === "function") {
            try {
              root = await wd.ensure(exec.agent, exec.signal);
            } catch {
            }
          }
        }
        if (!root) root = getDefaultWorkspace() || "";
        if (!root) {
          return { ok: false, action: args.action, error: "当前未绑定工作区目录，请传入 workspace 参数或在会话中选择工作区" };
        }
        const mode = args.mode || "game";
        if (args.action === "scan") {
          return { ok: true, action: "scan", ...scanWorkspace(root, mode) };
        }
        if (args.action === "scaffold") {
          return {
            ok: true,
            action: "scaffold",
            ...scaffoldProject(root, mode, {
              name: args.project,
              title: args.title,
              template: args.template
            })
          };
        }
        if (args.action === "build_game") {
          const built = buildGameHtml(root, args.project || ".");
          return { ok: true, action: "build_game", outPath: built.outPath, title: built.title, bytes: built.bytes };
        }
        return { ok: false, action: args.action, error: `unsupported action: ${args.action}` };
      } catch (error) {
        return { ok: false, action: args?.action || "unknown", error: error instanceof Error ? error.message : String(error) };
      }
    }
  }));
}

// src/host/skills/register.ts
import { existsSync as existsSync5, readFileSync as readFileSync5 } from "node:fs";
import { join as join10 } from "node:path";
var SKILL_NAMES = [
  "mycreator-image",
  "mycreator-creator",
  "game-build",
  "story"
];
function registerBundledSkills(ctx, packageRoot) {
  const definitions = [];
  for (const skillName of SKILL_NAMES) {
    const directory = join10(packageRoot, "skills", skillName);
    const filePath = join10(directory, "SKILL.md");
    if (!existsSync5(filePath)) continue;
    const source = readFileSync5(filePath, "utf8");
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
    const name2 = match?.[1]?.match(/^name:\s*(.+)$/m)?.[1]?.trim();
    const description = match?.[1]?.match(/^description:\s*(.+)$/m)?.[1]?.trim();
    if (!name2 || !description || !match?.[2]?.trim()) continue;
    definitions.push({
      name: name2,
      description,
      content: match[2],
      path: filePath,
      source: "bundled",
      resourceBase: { kind: "directory", path: directory },
      invocation: { modelInvocable: true, userInvocable: true }
    });
  }
  if (definitions.length === 0) return;
  const install = (scope) => {
    const skills = scope?.get?.("skills");
    if (!skills || typeof skills.register !== "function") return;
    for (const def of definitions) {
      scope.effect(() => skills.register(def), `mycreator: skill ${def.name}`);
    }
  };
  if (ctx.get?.("skills")) {
    install(ctx);
  } else if (typeof ctx.inject === "function") {
    try {
      ctx.inject(["skills"], install);
    } catch {
    }
  }
}

// src/host/hooks/outline-guard.ts
import { existsSync as existsSync6, readdirSync as readdirSync3, readFileSync as readFileSync6 } from "node:fs";
import { join as join11 } from "node:path";
function isNovelGuardWorkspace(cwd) {
  return existsSync6(join11(cwd, "大纲")) || existsSync6(join11(cwd, "追踪"));
}
var MUTATION_TOOLS = /* @__PURE__ */ new Set(["write", "edit", "str_replace_editor", "apply_patch"]);
function argumentRecord(args) {
  return typeof args === "object" && args !== null && !Array.isArray(args) ? args : void 0;
}
function mutationPath(name2, args) {
  const record = argumentRecord(args);
  if (!MUTATION_TOOLS.has(name2) || record === void 0) return void 0;
  if (name2 === "apply_patch") return void 0;
  if (name2 === "str_replace_editor") {
    if (!(/* @__PURE__ */ new Set(["create", "str_replace", "insert"])).has(String(record.command))) return void 0;
    return typeof record.path === "string" ? record.path : void 0;
  }
  return typeof record.file_path === "string" ? record.file_path : typeof record.path === "string" ? record.path : void 0;
}
function isNewProsePath(rel) {
  const norm = rel.replace(/\\/g, "/");
  if (norm === "正文.md" || norm.endsWith("/正文.md")) return true;
  if (/\/正文\/第\d+章/.test("/" + norm) || /^正文\/第\d+章/.test(norm)) return true;
  return false;
}
function hasUsableOutline(cwd) {
  const outlineDir = join11(cwd, "大纲");
  if (!existsSync6(outlineDir)) return false;
  let entries = [];
  try {
    entries = readdirSync3(outlineDir);
  } catch {
    return false;
  }
  for (const name2 of entries) {
    if (!name2.endsWith(".md")) continue;
    const full = join11(outlineDir, name2);
    try {
      const text = readFileSync6(full, "utf8");
      const body = text.replace(/^#.+$/gm, "").replace(/由用户触发初始化写入/g, "").trim();
      if (body.length >= 40) return true;
    } catch {
    }
  }
  return false;
}
function proseAlreadyExists(cwd, rel) {
  const target = join11(cwd, rel);
  return existsSync6(target);
}
function decideOutlineGuard(input) {
  const cwd = input.cwd;
  if (!cwd || !isNovelGuardWorkspace(cwd)) return { kind: "allow" };
  const path = mutationPath(input.toolName, input.args);
  if (!path) return { kind: "allow" };
  const normCwd = cwd.replace(/\\/g, "/").replace(/\/$/, "");
  const rel = path.replace(/\\/g, "/");
  const under = rel.startsWith(normCwd + "/") ? rel.slice(normCwd.length + 1) : rel;
  if (!isNewProsePath(under)) return { kind: "allow" };
  if (proseAlreadyExists(cwd, under) && input.toolName !== "write") return { kind: "allow" };
  if (proseAlreadyExists(cwd, under)) return { kind: "allow" };
  if (hasUsableOutline(cwd)) return { kind: "allow" };
  return {
    kind: "deny",
    reason: "MyCreator 大纲守卫：检测到小说工作区（含 大纲/ 或 追踪/），但大纲尚无可用正文（需非空大纲稿）。请先完善 大纲/ 再新建章节。此守卫仅对该匹配工作区生效，不影响其他模式。"
  };
}
function registerOutlineGuard(ctx) {
  if (typeof ctx?.on !== "function") {
    ctx.logger?.warn?.("[mycreator] tools/pre-execute hook API unavailable; outline guard not registered");
    return { registered: false, reason: "no ctx.on" };
  }
  try {
    ctx.on("tools/pre-execute", async (exec, next) => {
      const cwd = exec?.agent?.session?.header?.cwd;
      const decision = decideOutlineGuard({ toolName: exec?.name, args: exec?.arguments, cwd });
      if (decision.kind === "deny") return { kind: "deny", reason: decision.reason };
      return next();
    });
    return { registered: true };
  } catch (error) {
    ctx.logger?.warn?.("[mycreator] outline guard registration failed: " + (error?.message || error));
    return { registered: false, reason: error?.message || String(error) };
  }
}

// src/host/index.ts
var name = "mycreator";
var inject = ["tools"];
function resolvePackageRoot() {
  let cur = dirname2(fileURLToPath2(import.meta.url));
  for (let i = 0; i < 3; i += 1) {
    if (existsSync7(join12(cur, "package.json"))) return cur;
    cur = dirname2(cur);
  }
  return dirname2(dirname2(fileURLToPath2(import.meta.url)));
}
async function apply(ctx, rawConfig = {}) {
  assertValidConfig(rawConfig);
  const packageRoot = resolvePackageRoot();
  const configStore = createConfigStore(rawConfig.stateDir);
  const resolvedConfig = await configStore.resolveConfig(rawConfig, ctx);
  const getDefaultWorkspace = () => {
    try {
      const wsReg = ctx.get?.("workspaceRegistry");
      const listed = typeof wsReg?.list === "function" ? wsReg.list() : void 0;
      if (Array.isArray(listed) && listed[0]?.cwd) return listed[0].cwd;
    } catch {
    }
    try {
      const wd = ctx.get?.("workingDirectory");
      if (wd && typeof wd.path === "string" && wd.path) return wd.path;
      if (wd && typeof wd.current === "function" && wd.current.length === 0) return wd.current();
    } catch {
    }
    return void 0;
  };
  const diag = { registered: false, error: null, connection: false };
  const media = createMediaService(
    resolvedConfig,
    getDefaultWorkspace,
    (channelId) => configStore.isChannelVerified(channelId)
  );
  const submissions = createSubmissionStore(configStore.submissionsDir, media);
  const uiBridge = createUiBridge();
  registerBundledSkills(ctx, packageRoot);
  registerOutlineGuard(ctx);
  registerTools({ ctx, media, submissions, uiBridge, getDefaultWorkspace });
  registerRoutes({ ctx, media, diag, configStore, submissions, uiBridge, getDefaultWorkspace, packageRoot });
}
var index_default = { name, inject, Config, apply };
export {
  Config,
  apply,
  index_default as default,
  inject,
  name
};
