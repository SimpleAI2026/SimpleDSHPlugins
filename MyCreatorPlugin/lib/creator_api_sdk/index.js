// Generated from src/host/creator_api_sdk/index.ts. Do not edit; run npm run build.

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
  request: request2,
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
    const data = await request2(channel, refs.length > 0 ? "/v1/images/edits" : "/v1/images/generations", {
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
    const data = await request2(channel, "/v1/image_generation", {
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
    const data = await request2(channel, `/v2/query/video_generation/${encodeURIComponent(taskId)}`, {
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
    const data = await request2(channel, `/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`, {
      method: "GET",
      signal
    });
    assertBaseResp(data, "query/video_generation");
    const status = mapVideoStatus(String(data?.status || "Processing"));
    let url;
    if (status === "succeeded" && data?.file_id) {
      const fileData = await request2(channel, `/v1/files/retrieve?file_id=${encodeURIComponent(String(data.file_id))}`, {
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
    const data = await request2(channel, "/v2/video_generation", {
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
    const data = await request2(channel, "/v1/video_generation", {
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

// src/host/creator_api_sdk/providers/openai.ts
import { randomUUID as randomUUID3 } from "node:crypto";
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
    id: `openai_img_${randomUUID3().replace(/-/g, "").slice(0, 20)}`,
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
import { randomUUID as randomUUID4 } from "node:crypto";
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
      const task = completedTask({ id: data?.id || `google_${randomUUID4()}`, channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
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
      const task = completedTask({ id: data?.id || `google_${randomUUID4()}`, channel, model: input.model, type: "video", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    }
  };
}

// src/host/creator_api_sdk/presets.ts
function channelFor(id, name, baseUrl, models = []) {
  return { id, name, driver: id, baseUrl, apiKey: "", models, enabled: true, provider: id };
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
export {
  PROVIDER_PRESETS,
  createCreatorClient,
  getProviderPreset,
  listProviderPresets,
  normalizeStatus
};
