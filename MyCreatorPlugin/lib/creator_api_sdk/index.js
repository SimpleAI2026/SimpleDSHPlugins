// Generated from src/host/creator_api_sdk/index.ts. Do not edit; run npm run build.

// src/host/creator_api_sdk/providers/minimax.ts
import { randomUUID } from "node:crypto";

// src/host/creator_api_sdk/core/request.ts
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
function redact(value, secret = "") {
  let text = typeof value === "string" ? value : messageOf(value);
  if (secret) text = text.split(secret).join("[redacted]");
  return text.replace(/(authorization["'\s:=]+)(bearer|token)\s+[^\s,"'}]+/gi, "$1$2 [redacted]").replace(/(x-goog-api-key["'\s:=]+)[^\s,"'}]+/gi, "$1[redacted]").replace(/data:[^\s,"']+;base64,[A-Za-z0-9+/=_-]*/gi, "[reference data redacted]").replace(/(?:https?|asset|mm_file|oss|blob|file):\/\/[^\s"'<>]+/gi, "[URL redacted]").replace(/([?&][\w.-]+=)[^&\s"']+/gi, "$1[redacted]");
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
function isDefiniteRejection(status) {
  return status >= 400 && status < 500 && ![408, 409, 425, 499].includes(status);
}
function platformError(status, data, secret = "") {
  const detail = data && typeof data === "object" ? data.error : void 0;
  const message = typeof detail === "string" ? detail : detail?.message ?? data?.message ?? data?.base_resp?.status_msg;
  const rawCode = detail?.code ?? data?.code ?? data?.base_resp?.status_code;
  const safeCode = typeof rawCode === "string" || typeof rawCode === "number" ? redact(String(rawCode), secret) : "";
  const code = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(safeCode) ? safeCode : void 0;
  const body = typeof message === "string" ? redact(message, secret).slice(0, 600) : void 0;
  return Object.assign(new Error(`HTTP ${status}${code ? ` ${code}` : ""}${body ? `: ${body}` : ""}`), {
    httpStatus: status,
    code,
    submissionUnknown: !isDefiniteRejection(status)
  });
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
function tooLarge(limit) {
  return Object.assign(new Error(`请求体超过当前接口限制（${limit} 字节），请减少或压缩参考素材`), {
    code: "media_request_too_large",
    maxBodyBytes: limit,
    submissionUnknown: false
  });
}
function boundedMultipart(form, limit, signal) {
  const boundary = `mycreator-${randomBytes(24).toString("hex")}`;
  const parts = [];
  let byteLength = 0;
  const add = (part) => {
    signal?.throwIfAborted();
    byteLength += typeof part === "string" ? Buffer.byteLength(part) : part.size;
    if (byteLength > limit) throw tooLarge(limit);
    parts.push(part);
  };
  const normalizeLines = (value) => value.replace(/\r\n|\r|\n/g, "\r\n");
  const escapeDisposition = (value) => value.replace(/["\\\u0000-\u001f\u007f]/g, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`);
  for (const [name, value] of form) {
    const partHead = `--${boundary}\r
Content-Disposition: form-data; name="${escapeDisposition(normalizeLines(name))}"`;
    if (typeof value === "string") {
      add(`${partHead}\r
\r
`);
      add(normalizeLines(value));
    } else {
      const contentType2 = /^[\w.+-]+\/[\w.+-]+$/u.test(value.type) ? value.type : "application/octet-stream";
      add(`${partHead}; filename="${escapeDisposition(value.name)}"\r
Content-Type: ${contentType2}\r
\r
`);
      add(value);
    }
    add("\r\n");
  }
  add(`--${boundary}--\r
`);
  const contentType = `multipart/form-data; boundary=${boundary}`;
  return new Blob(parts, { type: contentType });
}
function knownBeforeDispatch(error, secret) {
  const original = error instanceof Error ? error : new Error("生成请求尚未发送");
  throw Object.assign(new Error(redact(original.message, secret)), {
    name: original.name,
    code: original.code,
    submissionUnknown: false
  });
}
async function request(channel, path, { method = "GET", body, headers: extraHeaders, idempotencyKey, timeoutMs = 12e4, retries = 0, signal, maxBodyBytes, onDispatch } = {}) {
  signal?.throwIfAborted();
  const target = channel.baseUrl + path;
  try {
    const url = new URL(target);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("invalid URL");
  } catch {
    throw Object.assign(new Error("当前渠道的 HTTP(S) API 端点无效"), { code: "channel_endpoint_invalid", submissionUnknown: false });
  }
  const safeMethod = method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";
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
  try {
    if (maxBodyBytes !== void 0 && (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes <= 0)) {
      throw new Error("当前渠道的请求体限制配置无效");
    }
    if (body instanceof FormData) {
      for (const key of Object.keys(headers)) if (key.toLowerCase() === "content-type") delete headers[key];
      if (maxBodyBytes === void 0) payload = body;
      else {
        const encoded = boundedMultipart(body, maxBodyBytes, signal);
        headers["Content-Type"] = encoded.type;
        payload = encoded;
      }
    } else if (body !== void 0) {
      if (!Object.keys(headers).some((key) => key.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
      const json = JSON.stringify(body);
      if (json === void 0) throw new Error("invalid JSON body");
      if (maxBodyBytes !== void 0 && Buffer.byteLength(json) > maxBodyBytes) throw tooLarge(maxBodyBytes);
      payload = json;
    }
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    new Headers(headers);
    signal?.throwIfAborted();
  } catch (error) {
    if (signal?.aborted) return knownBeforeDispatch(signal.reason, channel.apiKey);
    if (error?.code === "media_request_too_large") throw error;
    throw Object.assign(new Error("生成请求无法编码，请检查参数或渠道配置"), { code: "invalid_request", submissionUnknown: false });
  }
  const fetchImpl = channel.fetchImpl || globalThis.fetch;
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    if (onDispatch && attempt === 0) {
      try {
        await onDispatch();
        requestSignal.throwIfAborted();
      } catch (error) {
        return knownBeforeDispatch(error, channel.apiKey);
      }
    }
    let response;
    try {
      response = await fetchImpl(target, {
        method,
        headers,
        body: payload,
        signal: requestSignal,
        // Mutation redirects must not resend the paid payload or credentials to another endpoint.
        ...!safeMethod ? { redirect: "manual" } : {}
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (safeMethod && !onDispatch && attempt < retries) {
        await abortableSleep(400 * (attempt + 1), signal);
        continue;
      }
      throw Object.assign(new Error(redact(`${channel.name} ${method} failed: ${messageOf(error)}`, channel.apiKey)), {
        code: "upstream_connection_failed",
        submissionUnknown: !safeMethod
      });
    }
    if ((response.status === 429 || response.status >= 500) && safeMethod && !onDispatch && attempt < retries) {
      await response.body?.cancel().catch(() => {
      });
      await abortableSleep(800 * (attempt + 1), signal);
      continue;
    }
    let data;
    try {
      data = parseBody(await response.text());
    } catch (error) {
      if (!response.ok) throw platformError(response.status, null, channel.apiKey);
      signal?.throwIfAborted();
      throw Object.assign(new Error("上游已返回响应，但无法读取生成结果"), {
        code: "upstream_response_unreadable",
        submissionUnknown: !safeMethod
      });
    }
    if (!response.ok) throw platformError(response.status, data, channel.apiKey);
    if (onDispatch && (!data || typeof data !== "object" || typeof data.raw === "string")) {
      throw Object.assign(new Error("上游返回了无法识别的生成结果"), { code: "upstream_invalid_response", submissionUnknown: true });
    }
    return data;
  }
}

// src/host/creator_api_sdk/core/references.ts
import { isIP } from "node:net";
function referenceError(code, message) {
  return Object.assign(new Error(message), { code, submissionUnknown: false });
}
function isNonPublicHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const family = isIP(host);
  if (family === 4) {
    const [a = 0, b = 0, c = 0] = host.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2) || b === 88 && c === 99) || a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) || a === 203 && b === 0 && c === 113;
  }
  if (family === 6) {
    const [first = "", second = "0"] = host.split(":");
    const a = parseInt(first, 16);
    const b = parseInt(second || "0", 16);
    return a < 8192 || a > 16383 || !Number.isFinite(a) || a === 8194 || a === 16383 || a === 8193 && (b < 512 || b === 3512);
  }
  return !host.includes(".") || /(?:^|\.)(?:localhost|local|internal|lan|home|localdomain)$/.test(host) || host === "home.arpa" || host.endsWith(".home.arpa");
}
function assertPublicReferenceUrl(value) {
  if (!/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
    throw referenceError("reference_source_unsupported", "参考素材必须是有效的公网 HTTP(S) URL");
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw referenceError("reference_source_unsupported", "参考素材必须是有效的公网 HTTP(S) URL");
  }
  let path;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    throw referenceError("reference_source_unsupported", "参考素材地址包含无效编码");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || isNonPublicHost(parsed.hostname) || /\/api\/mycreator(?:\/|$)/i.test(path.replace(/\\/g, "/"))) {
    throw referenceError("reference_source_unsupported", "参考素材不能使用带凭据、私网或 DSH 私有预览 URL；请重新选择图片或提供公网直链");
  }
  return parsed;
}
var IMAGE_MIME = /^(image\/(?:jpeg|jpg|png|webp|gif|bmp|tiff|heic|heif|avif|x-ms-bmp))$/i;
function parseImageDataUrl(value) {
  const comma = value.indexOf(",");
  const type = /^data:(image\/[a-z0-9.+-]+);base64$/i.exec(value.slice(0, comma))?.[1]?.toLowerCase();
  const base64 = comma >= 0 ? value.slice(comma + 1) : "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const unpaddedLength = base64.length - padding;
  if (!type || !IMAGE_MIME.test(type) || !/^[A-Za-z0-9+/]+={0,2}$/u.test(base64) || unpaddedLength % 4 === 1 || padding > 0 && base64.length % 4 !== 0) {
    throw referenceError("invalid_reference", "参考图片 Data URL 无效；请使用带 MIME 前缀的 Base64 图片");
  }
  return { mimeType: type === "image/jpg" ? "image/jpeg" : type, base64, byteLength: Math.floor(unpaddedLength * 3 / 4) };
}
var ROLE_ALIASES = /* @__PURE__ */ new Map([
  ["reference", { role: "reference" }],
  ["ref", { role: "reference" }],
  ["reference_image", { role: "reference", type: "image" }],
  ["refer_image", { role: "reference", type: "image" }],
  ["reference_video", { role: "reference", type: "video" }],
  ["reference_audio", { role: "reference", type: "audio" }],
  ["first_frame", { role: "first_frame", type: "image" }],
  ["first", { role: "first_frame", type: "image" }],
  ["last_frame", { role: "last_frame", type: "image" }],
  ["last", { role: "last_frame", type: "image" }]
]);
var VALID_ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,511}$/u;
var PROVIDER_URI = /^(?:mm_file:\/\/[A-Za-z0-9][A-Za-z0-9._~-]{0,511}|asset:\/\/[A-Za-z0-9][A-Za-z0-9._~/-]{0,1023}|oss:\/\/dashscope-instant\/[A-Za-z0-9._~/%+-]{1,1024})$/iu;
function normalizeUrl(value, type, mimeType) {
  if (/^https?:/i.test(value)) {
    assertPublicReferenceUrl(value);
    return value.replace(/^https?:/i, (prefix) => prefix.toLowerCase());
  }
  if (/^data:/i.test(value)) {
    if (type !== "image") throw referenceError("reference_source_unsupported", "仅图片支持内联 Data URL");
    const parsed = parseImageDataUrl(value);
    if (mimeType && parsed.mimeType !== (mimeType === "image/jpg" ? "image/jpeg" : mimeType)) {
      throw referenceError("invalid_reference", "参考图片 MIME 与 Data URL 不一致");
    }
    return `data:${parsed.mimeType};base64,${parsed.base64}`;
  }
  if (!PROVIDER_URI.test(value) || /(?:^|\/)\.\.(?:\/|$)/.test(value)) {
    throw referenceError("reference_source_unsupported", "无法使用该参考素材地址；本地图片请通过工作台选择或传入 Data URL");
  }
  return value.replace(/^(?:mm_file:|asset:|oss:\/\/dashscope-instant\/)/i, (prefix) => prefix.toLowerCase());
}
function normalizeReference(item) {
  if (typeof item === "string") {
    const value2 = item.trim();
    return normalizeReference(VALID_ID.test(value2) ? { file_id: value2 } : { url: value2 });
  }
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw referenceError("invalid_reference", "参考素材必须包含 URL 或一个明确的厂商文件标识");
  }
  const raw = item;
  const rawRole = raw.role === void 0 ? "reference" : raw.role;
  const alias = typeof rawRole === "string" ? ROLE_ALIASES.get(rawRole.trim().toLowerCase().replace(/-/g, "_")) : void 0;
  if (!alias) throw referenceError("reference_role_unsupported", "参考素材角色不受支持");
  const type = raw.type === void 0 ? alias.type ?? "image" : raw.type;
  if (typeof type !== "string" || !["image", "video", "audio"].includes(type) || alias.type && alias.type !== type) {
    throw referenceError("reference_role_unsupported", "参考素材角色与媒体类型不匹配");
  }
  let mimeType;
  if (raw.mime_type !== void 0) {
    mimeType = typeof raw.mime_type === "string" ? raw.mime_type.trim().toLowerCase() : "";
    if (!mimeType.startsWith(`${type}/`) || !/^[a-z]+\/[a-z0-9.+-]+$/u.test(mimeType)) {
      throw referenceError("invalid_reference", "参考素材 MIME 与媒体类型不匹配");
    }
  }
  const keys = ["url", "file_id", "asset_id"].filter((key2) => raw[key2] !== void 0);
  const key = keys[0];
  const source = key ? raw[key] : void 0;
  if (keys.length !== 1 || !key || typeof source !== "string" || !source.trim()) {
    throw referenceError("invalid_reference", "每个参考素材必须且只能指定一个 URL、file_id 或 asset_id");
  }
  const value = key === "url" ? normalizeUrl(source.trim(), type, mimeType) : source.trim();
  if (key !== "url" && !VALID_ID.test(value)) throw referenceError("invalid_reference", "厂商文件或资产标识格式无效");
  return { role: alias.role, type, [key]: value, ...mimeType ? { mime_type: mimeType } : {} };
}
function toReferences(list, signal) {
  signal?.throwIfAborted();
  if (list === void 0) return void 0;
  if (!Array.isArray(list)) throw referenceError("invalid_reference", "参考素材必须是列表");
  const out = Array.from(list, (item, index) => {
    signal?.throwIfAborted();
    try {
      return normalizeReference(item);
    } catch (error) {
      const issue = error;
      if (!(issue instanceof Error) || issue.submissionUnknown !== false || !issue.code) {
        throw referenceError("invalid_reference", `参考素材 #${index + 1} 格式无效`);
      }
      throw referenceError(issue.code, `参考素材 #${index + 1}：${issue.message}`);
    }
  });
  return out.length > 0 ? out : void 0;
}
async function inlineReferences(references, signal) {
  return { references: toReferences(references, signal), inlined: 0 };
}

// src/host/creator_api_sdk/providers/minimax.ts
var H3_IMAGE_MAX_BODY_BYTES = 64 * 1024 * 1024;
var H3_VIDEO_MAX_BODY_BYTES = 64e6;
var MINIMAX_IMAGE_MODELS = [
  {
    id: "image-01",
    type: "image",
    parameters: {
      aspect_ratio: { enum: ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9"], default: "1:1" }
    },
    references: [{ role: "reference", type: "image", max_items: 1 }]
  },
  {
    id: "image-01-live",
    type: "image",
    parameters: {
      aspect_ratio: { enum: ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16"], default: "1:1" }
    },
    references: [{ role: "reference", type: "image", max_items: 1 }]
  }
];
var H3_IMAGE_RATIOS = ["auto", "1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9"];
var MINIMAX_H3_IMAGE_MODELS = [
  {
    id: "MiniMax-H3-Image",
    type: "image",
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: "auto" },
      resolution: { enum: ["1K", "2K", "4K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 16 }]
  },
  {
    id: "MiniMax-H3-Image-Highspeed",
    type: "image",
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: "auto" },
      resolution: { enum: ["1K", "2K", "4K"], default: "2K" }
    },
    references: [{ role: "reference", type: "image", max_items: 16 }]
  }
];
var H3_VIDEO_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
var secondRange = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
function h3VideoModel(id, resolutions, durations) {
  return {
    id,
    type: "video",
    parameters: {
      aspect_ratio: { enum: id === "MiniMax-H3-Lite" ? H3_VIDEO_RATIOS : [...H3_VIDEO_RATIOS, "adaptive"], default: "16:9" },
      resolution: { enum: resolutions, default: "768P" },
      duration: { enum: durations, default: 5 },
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
  h3VideoModel("MiniMax-H3", ["768P", "2K"], secondRange(4, 15)),
  h3VideoModel("MiniMax-H3-Highspeed", ["480P", "768P"], secondRange(4, 15)),
  h3VideoModel("MiniMax-H3-Lite", ["480P", "768P"], secondRange(4, 15)),
  h3VideoModel("MiniMax-H3-Max", ["480P", "768P"], secondRange(5, 15))
];
var MINIMAX_VIDEO_MODELS = [
  {
    id: "MiniMax-Hailuo-2.3",
    type: "video",
    parameters: {
      resolution: { enum: ["768P", "1080P"], default: "1080P" },
      duration: { enum: [6, 10], default: 6 }
    },
    references: [
      { role: "first_frame", type: "image", max_items: 1 }
    ]
  },
  {
    id: "MiniMax-Hailuo-2.3-Fast",
    type: "video",
    parameters: {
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
      resolution: { enum: ["720P"], default: "720P" },
      duration: { enum: [6], default: 6 }
    },
    references: []
  },
  {
    id: "I2V-01",
    type: "video",
    parameters: {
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
var DEFINITE_REJECTION_CODES = /* @__PURE__ */ new Set([1002, 1004, 1008, 1026, 1027, 1045, 1046, 2013, 2014, 2022, 2049, 2053, 2056, 2057, 2061, 2062, 2067, 2068, 2069]);
function assertBaseResp(data, action, apiKey) {
  const code = data?.base_resp?.status_code;
  if (typeof code === "number" && code !== 0) {
    const raw = data?.base_resp?.status_msg;
    const msg = typeof raw === "string" ? redact(raw, apiKey).slice(0, 600) : `status_code ${code}`;
    throw Object.assign(new Error(`MiniMax ${action} 失败 (${code}): ${msg}`), {
      code: String(code),
      submissionUnknown: Boolean(data?.task_id || data?.task?.id) || !DEFINITE_REJECTION_CODES.has(code)
    });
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
  function checkedReferenceUrl(ref, acceptsFile) {
    const url = ref.url || (acceptsFile && ref.file_id ? `mm_file://${ref.file_id}` : "");
    if (/^https?:\/\//i.test(url) || ref.type === "image" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url) || acceptsFile && /^mm_file:\/\/[^/?#]+$/i.test(url)) return url;
    throw Object.assign(new Error("MiniMax 当前模型不支持该素材来源，请选择适用的图片或厂商文件引用"), { code: "reference_source_unsupported" });
  }
  async function generateH3Image(channel, input, prepared) {
    const refs = prepared.references || [];
    if (refs.length > 16) throw new Error("MiniMax H3 图片编辑最多支持 16 张参考图");
    const images = refs.map((ref) => {
      if (ref.type !== "image" || ref.role !== "reference") throw new Error("MiniMax H3 图片编辑只接受普通参考图");
      return { image_url: checkedReferenceUrl(ref, true) };
    });
    const size = input.size ?? "auto";
    const fixed = size !== "auto";
    const badParameter = (message) => Object.assign(new Error(message), { code: "parameter_unsupported" });
    if (fixed) {
      const match = typeof size === "string" ? /^([1-9]\d{0,7})x([1-9]\d{0,7})$/.exec(size) : null;
      const width = Number(match?.[1]);
      const height = Number(match?.[2]);
      const area2 = width * height;
      if (!match || area2 < 655360 || area2 > 2e7 || width > 3 * height || height > 3 * width) {
        throw badParameter("MiniMax H3 固定尺寸须用宽x高，总像素 655360–20000000，宽高比 1:3–3:1");
      }
      if (input.aspect_ratio !== void 0 || input.resolution !== void 0) throw badParameter("MiniMax H3 固定尺寸不能同时指定比例或面积");
    }
    const area = normalizeArea(input.resolution);
    if (input.resolution !== void 0 && !area) throw badParameter("MiniMax H3 面积档位必须为 1K、2K 或 4K");
    const body = compact({
      model: input.model,
      prompt: input.prompt,
      n: Number.isFinite(input.n) ? input.n : 1,
      size,
      aspect_ratio: fixed ? void 0 : input.aspect_ratio ?? "auto",
      area: fixed ? void 0 : area,
      response_format: "url",
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0
    });
    if (images.length > 0) body.images = images;
    const data = await request2(channel, refs.length > 0 ? "/v1/images/edits" : "/v1/images/generations", {
      method: "POST",
      body,
      onDispatch: input.onDispatch,
      maxBodyBytes: H3_IMAGE_MAX_BODY_BYTES,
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
          message: typeof item.error.message === "string" ? redact(item.error.message, channel.apiKey).slice(0, 600) : "图片生成失败"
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
        { code: first?.code ? String(first.code) : void 0, submissionUnknown: !warnings.length || !warnings.every((item) => DEFINITE_REJECTION_CODES.has(Number(item.code))) }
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
    const refs = prepared.references || [];
    if (refs.length > 1 || refs.some((ref) => ref.type !== "image" || ref.role !== "reference")) {
      throw new Error("MiniMax image-01 只接受一张普通人物参考图");
    }
    const subjectUrl = refs[0] ? checkedReferenceUrl(refs[0], false) : void 0;
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      aspect_ratio: input.aspect_ratio,
      n: Number.isFinite(input.n) ? input.n : 1,
      response_format: "url",
      prompt_optimizer: true,
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0,
      subject_reference: subjectUrl ? [{ type: "character", image_file: subjectUrl }] : void 0
    });
    const data = await request2(channel, "/v1/image_generation", {
      method: "POST",
      body,
      onDispatch: input.onDispatch,
      retries: 0,
      signal: input.signal,
      timeoutMs: 12e4
    });
    assertBaseResp(data, "image_generation", channel.apiKey);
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
        error: { code: baseResp.status_code, message: typeof baseResp.status_msg === "string" ? redact(baseResp.status_msg, channel.apiKey).slice(0, 600) : `status_code ${baseResp.status_code}` }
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
    assertBaseResp(data, "query/video_generation", channel.apiKey);
    const status = mapVideoStatus(String(data?.status || "Processing"));
    let url;
    if (status === "succeeded" && data?.file_id) {
      const fileData = await request2(channel, `/v1/files/retrieve?file_id=${encodeURIComponent(String(data.file_id))}`, {
        method: "GET",
        signal
      });
      assertBaseResp(fileData, "files/retrieve", channel.apiKey);
      url = typeof fileData?.file?.download_url === "string" ? fileData.file.download_url : void 0;
    }
    return videoTaskFromQuery(data, channel, taskId, {
      status,
      url,
      error: { code: data?.base_resp?.status_code, message: data?.base_resp?.status_msg }
    });
  }
  async function queryVideoTask(channel, taskId, signal, modelHint) {
    const knownModel = localTasks.get(taskId)?.task?.model || modelHint;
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
  function h3VideoContent(channel, input, refs) {
    const text = typeof input.prompt === "string" ? input.prompt.trim() : "";
    if (!text) throw new Error("MiniMax H3 视频需要非空 prompt");
    const first = refs.filter((r) => r.role === "first_frame" && r.type === "image");
    const last = refs.filter((r) => r.role === "last_frame" && r.type === "image");
    const ordinary = refs.filter((r) => r.role === "reference" && ["image", "video", "audio"].includes(r.type));
    if (first.length + last.length + ordinary.length !== refs.length) {
      throw Object.assign(new Error("MiniMax H3 素材角色或类型不受支持"), { code: "reference_role_unsupported" });
    }
    const hasFrames = first.length > 0 || last.length > 0;
    if (ordinary.length > 0 && hasFrames) {
      throw new Error("图生视频与多模态参考生视频不能混用，请移除参考图或首尾帧");
    }
    if (first.length > 1 || last.length > 1) throw new Error("MiniMax H3 首帧与尾帧分别最多一张");
    if (ordinary.filter((ref) => ref.type === "image").length > 9 || ordinary.filter((ref) => ref.type === "video").length > 3 || ordinary.filter((ref) => ref.type === "audio").length > 3) {
      throw Object.assign(new Error("MiniMax H3 最多支持 9 张参考图、3 个参考视频和 3 段参考音频"), { code: "reference_count_exceeded" });
    }
    const isCn = channel.id === "minimax-cn" || channel.driver === "minimax-cn" || /^https?:\/\/api\.(?:minimax\.cn|minimaxi\.com)(?:[/:]|$)/i.test(channel.baseUrl);
    if (isCn && input.model === "MiniMax-H3-Max" && last.length > 0 && first.length === 0) {
      throw Object.assign(new Error("MiniMax 中国区 H3 Max 不支持单独尾帧，请添加首帧"), { code: "reference_combination_invalid" });
    }
    const content2 = [{ type: "text", text }];
    for (const ref of [...first, ...last, ...ordinary]) {
      const type = `${ref.type}_url`;
      content2.push({ type, [type]: { url: checkedReferenceUrl(ref, true) }, role: ref.role === "reference" ? `reference_${ref.type}` : ref.role });
    }
    const adaptiveReferences = ordinary.length > 0 && !["MiniMax-H3-Lite", "MiniMax-H3-NC"].includes(input.model);
    const ratio = input.aspect_ratio ?? (hasFrames || adaptiveReferences ? "adaptive" : "16:9");
    if (hasFrames && ratio !== "adaptive" || !hasFrames && !(H3_VIDEO_RATIOS.includes(ratio) || adaptiveReferences && ratio === "adaptive")) {
      throw Object.assign(new Error(hasFrames ? "MiniMax H3 首尾帧比例自动跟随输入图" : "MiniMax H3 当前模型与素材组合需要明确的宽高比"), { code: "parameter_unsupported" });
    }
    return { content: content2, ratio };
  }
  async function generateH3Video(channel, input, prepared, refs) {
    const { content: content2, ratio } = h3VideoContent(channel, input, refs);
    const body = compact({
      model: input.model,
      content: content2,
      resolution: typeof input.resolution === "string" ? input.resolution.toUpperCase() : "768P",
      duration: Number.isFinite(input.duration) ? input.duration : 5,
      ratio,
      generate_audio: typeof input.generateAudio === "boolean" ? input.generateAudio : void 0,
      aigc_watermark: typeof input.providerOptions?.watermark === "boolean" ? input.providerOptions.watermark : void 0
    });
    const data = await request2(channel, "/v2/video_generation", {
      method: "POST",
      body,
      onDispatch: input.onDispatch,
      maxBodyBytes: H3_VIDEO_MAX_BODY_BYTES,
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    assertBaseResp(data, "video_generation V2", channel.apiKey);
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
    const first = refs.filter((r) => r.role === "first_frame" && r.type === "image");
    const last = refs.filter((r) => r.role === "last_frame" && r.type === "image");
    const model = MINIMAX_VIDEO_MODELS.find((row) => row.id === modelId);
    if (first.length + last.length !== refs.length || first.length > 1 || last.length > 1 || last.length > 0 && modelId !== "MiniMax-Hailuo-02" || first.length > 0 && model && !model.references.some((r) => r.role === "first_frame")) {
      throw Object.assign(new Error("MiniMax Hailuo 当前型号不支持所选帧或参考图"), { code: "reference_role_unsupported" });
    }
    if (["MiniMax-Hailuo-2.3-Fast", "I2V-01", "I2V-01-Director", "I2V-01-live"].includes(modelId) && first.length === 0) {
      throw Object.assign(new Error("该 MiniMax Hailuo 型号必须提供首帧"), { code: "reference_combination_invalid" });
    }
    const firstFrame = first[0] ? checkedReferenceUrl(first[0], false) : void 0;
    const lastFrame = last[0] ? checkedReferenceUrl(last[0], false) : void 0;
    const rawRes = typeof input.resolution === "string" ? input.resolution.toUpperCase() : void 0;
    const duration = Number.isFinite(input.duration) ? input.duration : 6;
    if (rawRes === "1080P" && duration !== 6 || rawRes === "512P" && modelId === "MiniMax-Hailuo-02" && (!firstFrame || lastFrame)) {
      throw Object.assign(new Error("该 MiniMax Hailuo 输入组合不支持所选分辨率或时长"), { code: "parameter_unsupported" });
    }
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      duration,
      resolution: rawRes,
      first_frame_image: firstFrame,
      last_frame_image: lastFrame,
      prompt_optimizer: true
    });
    const data = await request2(channel, "/v1/video_generation", {
      method: "POST",
      body,
      onDispatch: input.onDispatch,
      retries: 0,
      signal: input.signal,
      timeoutMs: 9e4
    });
    assertBaseResp(data, "video_generation", channel.apiKey);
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
  return inlineReferences(input.references, input.signal);
}
function referenceUrls(references, role) {
  return (references || []).flatMap((reference, index) => {
    if (role && reference.role !== role) return [];
    if (!reference.url) {
      throw referenceError("reference_source_unsupported", `参考素材 #${index + 1} 需要此模型支持的 URL；不接受当前文件或资产标识`);
    }
    return [{ ...reference, url: reference.url }];
  });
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
var RATIOS = ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
var MAX_BODY_BYTES = 64 * 1024 * 1024;
var VIDEO_REFERENCES = (max) => [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: max }];
var DEFINITIONS = [
  { id: "MiniMax-H3-Image", type: "image", sync: false, parameters: { size: { default: "2560x1440" }, output_format: { enum: ["jpeg", "png", "webp"], default: "jpeg" }, enhance_prompt: { default: true } }, references: [{ role: "reference", type: "image", max_items: 3 }] },
  { id: "MiniMax-H3", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "512p", "768P", "1080p", "2K"], default: "768P" }, duration: { minimum: 4, maximum: 30, default: 5 }, aspect_ratio: { enum: RATIOS, default: "16:9" }, generate_audio: { default: true } }, references: VIDEO_REFERENCES(9) },
  { id: "happywan", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p"], default: "720p" }, duration: { minimum: 2, maximum: 45, default: 5 }, aspect_ratio: { enum: RATIOS, default: "adaptive" }, generate_audio: { default: true } }, references: VIDEO_REFERENCES(50) },
  { id: "seedance-2.0-mini", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 }, aspect_ratio: { enum: RATIOS, default: "16:9" } }, references: VIDEO_REFERENCES(9) },
  { id: "seedance-2.0-fast", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 }, aspect_ratio: { enum: RATIOS, default: "16:9" } }, references: VIDEO_REFERENCES(9) },
  { id: "seedance-2.0", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p", "4k"], default: "720p" }, duration: { minimum: 4, maximum: 15, default: 5 }, aspect_ratio: { enum: RATIOS, default: "16:9" } }, references: VIDEO_REFERENCES(9) },
  { id: "seedance-2.5", type: "video", sync: false, supportsCancel: true, parameters: { resolution: { enum: ["480p", "720p", "1080p"], default: "720p" }, duration: { minimum: 4, maximum: 30, default: 5 }, aspect_ratio: { enum: RATIOS, default: "16:9" } }, references: VIDEO_REFERENCES(30) }
];
function referenceUrl(ref) {
  const url = ref.url || "";
  if (/^(?:https?:\/\/|mm_file:\/\/[^/?#]+$)/i.test(url) || ref.type === "image" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url)) return url;
  throw Object.assign(new Error("Metaso 当前素材需要公网 URL、合规内联图片或同账号文件引用"), { code: "reference_source_unsupported" });
}
function content(input, references) {
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (!prompt) throw new Error("Metaso 视频需要非空 prompt");
  const rows = [{ type: "text", text: prompt }];
  const first = references.filter((ref) => ref.role === "first_frame" && ref.type === "image");
  const last = references.filter((ref) => ref.role === "last_frame" && ref.type === "image");
  const ordinary = references.filter((ref) => ref.role === "reference" || ref.role === "reference_video" && ref.type === "video" || ref.role === "reference_audio" && ref.type === "audio");
  const badRole = ordinary.some((ref) => !["image", "video", "audio"].includes(ref.type || ""));
  if (badRole || first.length + last.length + ordinary.length !== references.length || first.length > 1 || last.length > 1) {
    throw Object.assign(new Error("Metaso 参考素材角色或数量无效"), { code: "reference_role_unsupported" });
  }
  const h3 = input.model === "MiniMax-H3";
  if ((first.length || last.length) && ordinary.some((ref) => !h3 || ref.type !== "image")) {
    throw Object.assign(new Error("该 Metaso 模型不支持当前首尾帧与参考素材组合"), { code: "reference_combination_invalid" });
  }
  if (input.model?.startsWith("seedance-2.0") && ordinary.length > 0 && ordinary.every((ref) => ref.type === "audio")) {
    throw Object.assign(new Error("Metaso Seedance 2.0 使用参考音频时还需要参考图或视频"), { code: "reference_combination_invalid" });
  }
  const definition = DEFINITIONS.find((row) => row.id === input.model);
  const maxImages = definition?.references.find((ref) => ref.role === "reference")?.max_items || 0;
  if (references.filter((ref) => ref.type === "image").length > maxImages) {
    throw Object.assign(new Error(`该 Metaso 模型最多支持 ${maxImages} 张图片`), { code: "reference_count_exceeded" });
  }
  for (const reference of [...first, ...last, ...ordinary]) {
    const url = referenceUrl(reference);
    if (reference.type === "video") rows.push({ type: "video_url", video_url: { url }, role: "reference_video" });
    else if (reference.type === "audio") rows.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
    else rows.push({ type: "image_url", image_url: { url }, role: reference.role === "reference" ? "reference_image" : reference.role });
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
      if (references.some((ref) => ref.role !== "reference" || ref.type !== "image")) throw new Error("Metaso 图片只接受普通参考图");
      const body = {
        model: input.model,
        prompt: input.prompt,
        size: input.size || "2560x1440",
        output_format: input.providerOptions?.output_format || "jpeg",
        ...references.length > 0 ? { images: references.map((ref) => ({ image_url: referenceUrl(ref) })) } : {},
        ...typeof input.providerOptions?.enhance_prompt === "boolean" ? { enhance_prompt: input.providerOptions.enhance_prompt } : {}
      };
      const key = idempotency(input, body);
      const data = await request(channel, "/api/minimax/v2/image_generation", { method: "POST", body, idempotencyKey: key, signal: input.signal, onDispatch: input.onDispatch, maxBodyBytes: MAX_BODY_BYTES });
      const task = acceptedTask({ id: requireTaskId(data, "Metaso 图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const happywan = input.model === "happywan";
      const h3 = input.model === "MiniMax-H3";
      const definition = DEFINITIONS.find((row) => row.id === input.model && row.type === "video");
      const resolutions = definition?.parameters.resolution?.enum || [];
      const resolution = typeof input.resolution === "string" ? resolutions.find((value) => value.toLowerCase() === input.resolution.toLowerCase()) : definition?.parameters.resolution?.default;
      const duration = input.duration ?? definition?.parameters.duration?.default;
      const ratio = input.aspect_ratio ?? (references.length > 0 || happywan ? "adaptive" : "16:9");
      if (!resolution || !Number.isInteger(duration) || duration < (definition?.parameters.duration?.minimum ?? Infinity) || duration > (h3 && resolution === "2K" ? 15 : definition?.parameters.duration?.maximum ?? -Infinity)) {
        throw Object.assign(new Error("该 Metaso 模型不支持所选分辨率或时长"), { code: "parameter_unsupported" });
      }
      if (!RATIOS.includes(ratio) || !happywan && references.length === 0 && ratio === "adaptive") {
        throw Object.assign(new Error("该 Metaso 模型及输入模式不支持所选比例"), { code: "parameter_unsupported" });
      }
      const body = {
        model: input.model,
        content: content(input, references),
        resolution,
        duration,
        ratio,
        ...input.model === "MiniMax-H3" && typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {},
        ...happywan ? { model_parameters: { ...typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {}, ...input.seed !== void 0 ? { seed: input.seed } : {} } } : {},
        ...input.providerOptions?.fast_mode !== void 0 && input.model === "MiniMax-H3" ? { fast_mode: Boolean(input.providerOptions.fast_mode) } : {}
      };
      const key = idempotency(input, body);
      const data = await request(channel, "/api/minimax/v2/video_generation", { method: "POST", body, idempotencyKey: key, signal: input.signal, onDispatch: input.onDispatch, maxBodyBytes: MAX_BODY_BYTES });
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
var EDIT_MAX_IMAGES = 4;
var EDIT_MAX_IMAGE_BYTES = 5e7;
var EDIT_MAX_REQUEST_BYTES = 64 * 1024 * 1024;
var EDIT_EXTENSIONS = /* @__PURE__ */ new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);
function openAiImagesPath(baseUrl) {
  return /\/v1$/i.test(trimBase(baseUrl)) ? "/images/generations" : "/v1/images/generations";
}
function openAiModelsPath(baseUrl) {
  return /\/v1$/i.test(trimBase(baseUrl)) ? "/models" : "/v1/models";
}
function isNativeOpenAi(channel) {
  return channel.provider !== "siliconflow" && /^https:\/\/api\.openai\.com(?:\/v1)?$/i.test(trimBase(channel.baseUrl));
}
function isNativeSiliconFlow(channel) {
  return channel.provider === "siliconflow" && /^https:\/\/api\.siliconflow\.cn(?:\/v1)?$/i.test(trimBase(channel.baseUrl));
}
function supportsNativeEdit(channel, model) {
  return isNativeOpenAi(channel) && /^gpt-image-/i.test(model);
}
function openAiCatalog(channel) {
  const siliconFlow = isNativeSiliconFlow(channel);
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
      n: { type: "integer", minimum: 1, maximum: siliconFlow ? 1 : 10, default: 1 },
      size: { type: "string", default: "1024x1024", ...!siliconFlow ? { description: "1024x1024, 1536x1024, 1024x1536 or auto" } : {} },
      ...!siliconFlow ? { quality: { enum: ["auto", "low", "medium", "high"], default: "auto" } } : {}
    },
    references: supportsNativeEdit(channel, id) ? [{ role: "reference", type: "image", max_items: EDIT_MAX_IMAGES }] : [],
    providerOptions: null
  }));
}
function imageOptions(input) {
  return {
    ...Number.isFinite(input.n) ? { n: input.n } : {},
    ...input.size ? { size: input.size } : {},
    ...input.quality ? { quality: input.quality } : {},
    ...input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}
  };
}
async function generateOpenAiImage(channel, input, localTasks) {
  const { references = [] } = await prepareReferences(input);
  const model = input.model || channel.models[0] || "gpt-image-2.6-flare";
  const siliconFlow = isNativeSiliconFlow(channel);
  const fields = { model, prompt: input.prompt, ...imageOptions(input) };
  let body;
  let path = openAiImagesPath(channel.baseUrl);
  if (references.length > 0) {
    if (!supportsNativeEdit(channel, model)) {
      throw referenceError("reference_role_unsupported", `${channel.name} 当前端点或模型没有验证过参考图编辑能力`);
    }
    if (references.length > EDIT_MAX_IMAGES) throw referenceError("reference_count_exceeded", `OpenAI 参考图最多 ${EDIT_MAX_IMAGES} 张`);
    const images = references.map((ref) => {
      input.signal?.throwIfAborted();
      if (ref.role !== "reference" || ref.type !== "image") throw referenceError("reference_role_unsupported", "OpenAI Images 编辑只接受普通参考图");
      if (ref.url && /^data:/i.test(ref.url)) {
        const parsed = parseImageDataUrl(ref.url);
        const extension = EDIT_EXTENSIONS.get(parsed.mimeType);
        if (!extension) throw referenceError("reference_source_unsupported", "OpenAI 编辑参考图需为 PNG、JPEG 或 WebP");
        if (parsed.byteLength >= EDIT_MAX_IMAGE_BYTES) throw referenceError("reference_too_large", "OpenAI 编辑参考图单张需小于 50 MB");
        return { json: { image_url: `data:${parsed.mimeType};base64,${parsed.base64}` }, parsed, extension };
      }
      if (ref.url) {
        if (assertPublicReferenceUrl(ref.url).protocol !== "https:") throw referenceError("reference_source_unsupported", "OpenAI 编辑需要公网 HTTPS 图片 URL");
        return { json: { image_url: ref.url } };
      }
      if (ref.file_id && /^file-[a-zA-Z0-9_-]+$/.test(ref.file_id)) return { json: { file_id: ref.file_id } };
      throw referenceError("reference_source_unsupported", "OpenAI 编辑需要已验证 Data URL、HTTPS URL 或原生 file_id");
    });
    path = path.replace("/generations", "/edits");
    if (images.every((image) => image.parsed)) {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
      images.forEach(({ parsed, extension }, index) => {
        input.signal?.throwIfAborted();
        const bytes = Buffer.from(parsed.base64, "base64");
        form.append("image[]", new Blob([bytes], { type: parsed.mimeType }), `reference-${index + 1}.${extension}`);
      });
      body = form;
    } else {
      body = { ...fields, images: images.map((image) => image.json) };
    }
  } else if (siliconFlow) {
    if (input.n !== void 0 && input.n !== 1) throw referenceError("invalid_model_parameter", "SiliconFlow 每个请求仅支持一张输出图片");
    body = { model, prompt: input.prompt, image_size: input.size || "1024x1024" };
  } else {
    body = fields;
  }
  const data = await request(channel, path, {
    method: "POST",
    body,
    timeoutMs: 6e5,
    signal: input.signal,
    onDispatch: input.onDispatch,
    ...references.length > 0 ? { maxBodyBytes: EDIT_MAX_REQUEST_BYTES } : {}
  });
  const items = siliconFlow && Array.isArray(data?.images) ? data.images : Array.isArray(data?.data) ? data.data : [];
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
  { id: "doubao-seedream-4-0-260415", type: "image", parameters: { size: { default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 10 }] }
];
var RATIOS2 = ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
var MAX_VIDEO_BODY_BYTES = 64e6;
var SECOND_GENERATION = "doubao-seedance-2-0";
var FIFTH_GENERATION = "doubao-seedance-2-5";
function seedance(id, resolutions, maxImages, maxVideos, maxAudios) {
  const is25 = id.startsWith(FIFTH_GENERATION);
  const maxDuration = is25 ? 30 : 15;
  return {
    id,
    type: "video",
    sync: false,
    is25,
    maxImages,
    maxVideos,
    maxAudios,
    parameters: {
      resolution: { enum: resolutions, default: "720p" },
      aspect_ratio: { enum: RATIOS2, default: "adaptive" },
      duration: { enum: [-1, ...Array.from({ length: maxDuration - 3 }, (_, i) => i + 4)], default: is25 ? -1 : 5 },
      generate_audio: { default: true }
    },
    references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: maxImages }]
  };
}
var VIDEO_DEFINITIONS = [
  seedance(`${FIFTH_GENERATION}-260628`, ["480p", "720p", "1080p", "4k"], 30, 10, 10),
  seedance(`${FIFTH_GENERATION}-flash-261115`, ["480p", "720p"], 10, 5, 5),
  seedance(`${SECOND_GENERATION}-260128`, ["480p", "720p", "1080p", "4k"], 9, 3, 3),
  seedance(`${SECOND_GENERATION}-fast-260128`, ["480p", "720p"], 9, 3, 3),
  seedance(`${SECOND_GENERATION}-mini-260615`, ["480p", "720p"], 9, 3, 3)
];
function referenceUrl2(ref, video) {
  const url = ref.url || "";
  if (/^https?:\/\//i.test(url) || video && /^asset:\/\/[^\s?#]+$/i.test(url) || ref.type === "image" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url)) return url;
  throw Object.assign(new Error("火山方舟当前素材需要公网 URL、合规内联图片或此接口支持的素材库 ID"), { code: "reference_source_unsupported" });
}
function videoContent(input, references, definition) {
  const first = references.filter((ref) => ref.role === "first_frame" && ref.type === "image");
  const last = references.filter((ref) => ref.role === "last_frame" && ref.type === "image");
  const ordinary = references.filter((ref) => ref.role === "reference" && ["image", "video", "audio"].includes(ref.type || "") || ref.role === "reference_video" && ref.type === "video" || ref.role === "reference_audio" && ref.type === "audio");
  const hasFrames = first.length > 0 || last.length > 0;
  if (first.length + last.length + ordinary.length !== references.length || first.length > 1 || last.length > 1 || last.length > 0 && first.length === 0 || hasFrames && ordinary.length > 0) {
    throw Object.assign(new Error("火山方舟首帧、成对首尾帧与全模态参考为不同输入场景"), { code: "reference_combination_invalid" });
  }
  if (ordinary.filter((ref) => ref.type === "image").length > definition.maxImages || ordinary.filter((ref) => ref.type === "video").length > definition.maxVideos || ordinary.filter((ref) => ref.type === "audio").length > definition.maxAudios) {
    throw Object.assign(new Error(`该火山方舟型号最多支持 ${definition.maxImages} 张参考图、${definition.maxVideos} 个参考视频和 ${definition.maxAudios} 段参考音频`), { code: "reference_count_exceeded" });
  }
  if (!definition.is25 && ordinary.length > 0 && ordinary.every((ref) => ref.type === "audio")) {
    throw Object.assign(new Error("Seedance 2.0 使用参考音频时还需要至少一张参考图或一个参考视频"), { code: "reference_combination_invalid" });
  }
  const content2 = [{ type: "text", text: input.prompt }];
  for (const reference of [...first, ...last, ...ordinary]) {
    const url = referenceUrl2(reference, true);
    if (reference.type === "video") content2.push({ type: "video_url", video_url: { url }, role: "reference_video" });
    else if (reference.type === "audio") content2.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
    else content2.push({ type: "image_url", image_url: { url }, role: reference.role === "reference" ? "reference_image" : reference.role });
  }
  const ratio = input.aspect_ratio ?? definition.parameters.aspect_ratio.default;
  if (!RATIOS2.includes(ratio) || hasFrames && definition.is25 && ratio !== "adaptive") {
    throw Object.assign(new Error("火山方舟所选场景不支持该比例，Seedance 2.5 系列首尾帧只使用自适应"), { code: "parameter_unsupported" });
  }
  return { content: content2, ratio };
}
function createVolcengineAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, [...DEFINITIONS2, ...VIDEO_DEFINITIONS.map(({ id, type, sync, parameters, references }) => ({ id, type, sync, parameters, references }))]),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 10 || references.some((ref) => ref.role !== "reference" || ref.type !== "image")) {
        throw Object.assign(new Error("火山方舟 Seedream 当前只接受最多 10 张普通参考图"), { code: "reference_role_unsupported" });
      }
      const images = references.map((ref) => referenceUrl2(ref, false));
      const data = await request(channel, "/images/generations", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...images.length > 0 ? { image: images.length === 1 ? images[0] : images } : {},
          size: input.size || input.resolution || "2K",
          response_format: "url",
          ...input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {},
          ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        timeoutMs: 6e5
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("火山方舟未返回图片");
      const task = completedTask({ id: requireTaskId(data, "火山方舟图片"), channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const definition = VIDEO_DEFINITIONS.find((row) => row.id === input.model);
      if (!definition) throw Object.assign(new Error("火山方舟没有核实该模型的视频契约"), { code: "model_unavailable" });
      const references = referenceUrls(prepared.references?.map((ref) => ref.asset_id ? { ...ref, url: `asset://${ref.asset_id}` } : ref));
      const { content: content2, ratio } = videoContent(input, references, definition);
      const resolution = typeof input.resolution === "string" ? definition.parameters.resolution.enum.find((value) => value === input.resolution.toLowerCase()) : definition.parameters.resolution.default;
      const duration = input.duration ?? definition.parameters.duration.default;
      if (!resolution || !definition.parameters.duration.enum.includes(duration)) {
        throw Object.assign(new Error("火山方舟所选模型不支持该分辨率或时长"), { code: "parameter_unsupported" });
      }
      const data = await request(channel, "/contents/generations/tasks", {
        method: "POST",
        body: {
          model: input.model,
          content: content2,
          resolution,
          ratio,
          duration,
          ...typeof input.generateAudio === "boolean" ? { generate_audio: input.generateAudio } : {},
          ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: MAX_VIDEO_BODY_BYTES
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
var IMAGE_DEFINITIONS = [
  { id: "qwen-image-3.0-pro", type: "image", parameters: { size: {}, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: "reference", type: "image", max_items: 3 }] },
  { id: "qwen-image-3.0", type: "image", parameters: { size: {}, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: "reference", type: "image", max_items: 3 }] }
];
var RATIOS3 = ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
var RESOLUTIONS = ["480P", "720P", "1080P"];
var WORKSPACE_HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(cn-beijing|ap-southeast-1|ap-northeast-1|eu-central-1|us-east-1|cn-hongkong)\.maas\.aliyuncs\.com$/i;
var OSS_VIRTUAL_HOST = /^oss:\/\/dashscope-instant\/[^\s?#]+$/i;
function videoDefinition(id, maxImages, maxDuration, adaptiveDuration) {
  return {
    id,
    type: "video",
    sync: false,
    parameters: {
      resolution: { enum: RESOLUTIONS, default: "1080P" },
      aspect_ratio: { enum: RATIOS3, default: "adaptive" },
      duration: { enum: [...adaptiveDuration ? [-1] : [], ...Array.from({ length: maxDuration - 1 }, (_, i) => i + 2)], default: adaptiveDuration ? -1 : 5 },
      generate_audio: { default: true }
    },
    references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: maxImages }]
  };
}
var VIDEO_DEFINITIONS2 = [
  videoDefinition("wan3.0-video", 10, 30, false),
  videoDefinition("happywan", 50, 45, true),
  videoDefinition("happywan-prime", 50, 45, true)
];
function workspaceEndpoint(channel, allowLegacyQuery = false) {
  let base;
  try {
    base = new URL(channel.baseUrl);
  } catch {
  }
  const host = base?.hostname || "";
  if (base?.protocol !== "https:" || base.username || base.password || base.port || base.search || base.hash || !["/", "/api/v1", "/api/v1/"].includes(base.pathname) || !(WORKSPACE_HOST.test(host) || allowLegacyQuery && ["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"].includes(host))) {
    throw Object.assign(new Error("Wan3 / HappyWan 视频需要同地域的百炼业务空间地址：https://{WorkspaceId}.{region}.maas.aliyuncs.com/api/v1"), { code: "channel_endpoint_required" });
  }
  return { ...channel, baseUrl: `${base.origin}/api/v1` };
}
function referenceUrl3(ref) {
  const url = ref.url || "";
  if (/^https?:\/\//i.test(url) || OSS_VIRTUAL_HOST.test(url) || ref.type === "image" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url)) return url;
  throw Object.assign(new Error("百炼当前素材需要公网 URL、合规内联图片或百炼临时 OSS URL"), { code: "reference_source_unsupported" });
}
function ossHeaders(channel, urls) {
  if (!urls.some((url) => OSS_VIRTUAL_HOST.test(url))) return {};
  let host = "";
  try {
    const url = new URL(channel.baseUrl);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port) host = url.hostname;
  } catch {
  }
  const workspaceRegion = WORKSPACE_HOST.exec(host)?.[1];
  if (!["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"].includes(host) && !["cn-beijing", "ap-southeast-1"].includes(workspaceRegion || "")) {
    throw Object.assign(new Error("临时 OSS URL 仅支持北京或新加坡，请使用同地域、同模型及同主账号的素材"), { code: "reference_source_unsupported" });
  }
  return { "X-DashScope-OssResourceResolve": "enable" };
}
function videoMedia(references, happywan) {
  const first = references.filter((ref) => ref.role === "first_frame" && ref.type === "image");
  const last = references.filter((ref) => ref.role === "last_frame" && ref.type === "image");
  const ordinary = references.filter((ref) => ref.role === "reference" && ["image", "video", "audio"].includes(ref.type || "") || ref.role === "reference_video" && ref.type === "video" || ref.role === "reference_audio" && ref.type === "audio");
  if (first.length + last.length + ordinary.length !== references.length || first.length > 1 || last.length > 1 || !happywan && last.length > 0 && first.length === 0 || (first.length || last.length) && ordinary.length > 0) {
    throw Object.assign(new Error("百炼当前模型不能使用此首尾帧与参考素材组合"), { code: "reference_combination_invalid" });
  }
  const maxImages = happywan ? 50 : 10;
  const maxClips = happywan ? 10 : 5;
  if (ordinary.filter((ref) => ref.type === "image").length > maxImages || ordinary.filter((ref) => ref.type === "video").length > maxClips || ordinary.filter((ref) => ref.type === "audio").length > maxClips) {
    throw Object.assign(new Error(`该百炼视频模型最多支持 ${maxImages} 张普通参考图和各 ${maxClips} 个视频或音频素材`), { code: "reference_count_exceeded" });
  }
  return [...first, ...last, ...ordinary].map((ref) => ({
    type: ref.type === "video" ? "reference_video" : ref.type === "audio" ? "reference_audio" : ref.role === "reference" ? "reference_image" : ref.role,
    url: referenceUrl3(ref)
  }));
}
function createAliyunAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, [...IMAGE_DEFINITIONS, ...VIDEO_DEFINITIONS2]),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 3 || references.some((ref) => ref.role !== "reference" || ref.type !== "image")) {
        throw Object.assign(new Error("百炼 Qwen Image 3.0 仅支持最多 3 张普通参考图"), { code: "reference_role_unsupported" });
      }
      const images = references.map(referenceUrl3);
      const data = await request(channel, "/services/aigc/multimodal-generation/generation", {
        method: "POST",
        headers: ossHeaders(channel, images),
        body: {
          model: input.model,
          input: { messages: [{ role: "user", content: [...images.map((image) => ({ image })), { text: input.prompt }] }] },
          parameters: {
            ...input.size ? { size: input.size } : {},
            n: input.n || 1,
            ...typeof input.providerOptions?.prompt_extend === "boolean" ? { prompt_extend: input.providerOptions.prompt_extend } : {},
            ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
          }
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        timeoutMs: 6e5
      });
      const content2 = data?.output?.choices?.flatMap((choice) => choice?.message?.content || []) || [];
      const artifacts = urlsToArtifacts(content2, "image");
      if (artifacts.length === 0) throw new Error("阿里云百炼未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const endpoint = workspaceEndpoint(channel);
      const prepared = await prepareReferences(input);
      const definition = VIDEO_DEFINITIONS2.find((row) => row.id === input.model);
      if (!definition) throw Object.assign(new Error("百炼没有核实该视频模型的请求契约"), { code: "model_unavailable" });
      const media = videoMedia(referenceUrls(prepared.references), input.model !== "wan3.0-video");
      const resolution = typeof input.resolution === "string" ? input.resolution.toUpperCase() : definition.parameters.resolution.default;
      const ratio = input.aspect_ratio ?? definition.parameters.aspect_ratio.default;
      const duration = input.duration ?? definition.parameters.duration.default;
      if (!RESOLUTIONS.includes(resolution) || !RATIOS3.includes(ratio) || !definition.parameters.duration.enum.includes(duration)) {
        throw Object.assign(new Error("百炼当前模型不支持所选分辨率、比例或时长"), { code: "parameter_unsupported" });
      }
      const data = await request(endpoint, "/services/aigc/video-generation/video-synthesis", {
        method: "POST",
        headers: { "X-DashScope-Async": "enable", ...ossHeaders(endpoint, media.map((item) => item.url)) },
        body: {
          model: input.model,
          input: { prompt: input.prompt, ...media.length > 0 ? { media } : {} },
          parameters: {
            resolution,
            ratio,
            duration,
            ...typeof input.generateAudio === "boolean" ? { audio: input.generateAudio } : {},
            ...typeof input.providerOptions?.watermark === "boolean" ? { watermark: input.providerOptions.watermark } : {}
          }
        },
        signal: input.signal,
        onDispatch: input.onDispatch
      });
      const task = acceptedTask({ id: requireTaskId(data?.output || data, "阿里云视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const endpoint = workspaceEndpoint(channel, true);
      const data = await request(endpoint, `/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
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
var DEFINITIONS3 = [
  { id: "kling-4.0", type: "image", sync: false, parameters: { resolution: { enum: ["2k", "4k", "8k"], default: "2k" }, aspect_ratio: { enum: ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"], default: "1:1" }, n: { minimum: 1, maximum: 9, default: 1 }, result_type: { enum: ["single", "series"], default: "single" } }, references: [{ role: "reference", type: "image", max_items: 10 }] },
  { id: "kling-4.0", type: "video", sync: false, parameters: { resolution: { enum: ["720p", "1080p", "4k"], default: "1080p" }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], default: "adaptive" }, duration: { minimum: 3, maximum: 30, default: 5 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 10 }] }
];
async function contents(input, video) {
  const { references = [] } = await prepareReferences(input);
  const first = [];
  const last = [];
  const images = [];
  if (references.length > 10) {
    throw referenceError("reference_count_exceeded", "可灵 4.0 普通参考图和首尾帧合计最多 10 张");
  }
  for (const reference of references) {
    const { role, type, url } = reference;
    if (type !== "image" || role !== "reference" && !(video && ["first_frame", "last_frame"].includes(role))) {
      throw referenceError("reference_role_unsupported", "可灵 4.0 当前路径不支持该素材角色");
    }
    if (!url || !/^https?:\/\//i.test(url)) {
      throw referenceError("reference_source_unsupported", "可灵 4.0 当前仅核实了公网图片 URL；如需本地图，请选择支持该格式的模型");
    }
    assertPublicReferenceUrl(url);
    if (role === "first_frame") first.push({ type: role, url });
    else if (role === "last_frame") last.push({ type: role, url });
    else images.push({ type: "refer_image", url, id: `image_${images.length + 1}` });
  }
  if (first.length > 1 || last.length > 1) {
    throw referenceError("reference_count_exceeded", "可灵 4.0 首帧、尾帧各最多一张");
  }
  return [{ type: "prompt", text: input.prompt }, ...first, ...images, ...last];
}
function createKlingAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS3),
    async generateImage(channel, input) {
      const rows = await contents(input, false);
      const data = await request(channel, "/image-generation/kling-4.0", {
        method: "POST",
        body: {
          contents: rows,
          settings: {
            result_type: input.providerOptions?.result_type || "single",
            n: input.n || 1,
            resolution: input.resolution || "2k",
            aspect_ratio: input.aspect_ratio || "1:1"
          }
        },
        signal: input.signal,
        onDispatch: input.onDispatch
      });
      const task = acceptedTask({ id: requireTaskId(data?.data?.id ? data.data : data, "可灵图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const rows = await contents(input, true);
      const data = await request(channel, "/omni-video/kling-4.0", {
        method: "POST",
        body: {
          contents: rows,
          settings: {
            resolution: input.resolution || "1080p",
            aspect_ratio: input.aspect_ratio || "adaptive",
            duration: input.duration || 5,
            ...input.providerOptions?.audio ? { audio: input.providerOptions.audio } : {}
          }
        },
        signal: input.signal,
        onDispatch: input.onDispatch
      });
      const task = acceptedTask({ id: requireTaskId(data?.data?.id ? data.data : data, "可灵视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks?task_ids=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const raw = data?.task || data?.tasks?.[0] || data?.data?.[0] || data?.data || data || {};
      const status = normalizeStatus(raw.status || raw.state);
      const result = raw.result || raw.content || {};
      const type = options.type ?? localTasks.get(taskId)?.task.type ?? "video";
      const items = Array.isArray(raw.outputs) ? raw.outputs.filter((item) => item?.type === type) : type === "image" ? result.images || result.image || raw.images || result.url : result.videos || result.video || raw.videos || result.url;
      const artifacts = status === "succeeded" ? urlsToArtifacts(Array.isArray(items) ? items : [items], type) : [];
      return createTask({
        id: taskId,
        provider: "kling",
        channelId: channel.id,
        model: options.model || raw.model || "",
        type,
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
var FIRST_FRAME = [{ role: "first_frame", type: "image", max_items: 1 }];
var FRAME_PAIR = [...FIRST_FRAME, { role: "last_frame", type: "image", max_items: 1 }];
var COGVIDEO_OPTIONS = { fps: { enum: [30, 60], default: 30 }, with_audio: { default: false } };
var COGVIDEO_LEGACY_SIZES = ["720x480", "1024x1024", "1280x960", "960x1280", "1920x1080", "1080x1920", "2048x1080", "3840x2160"];
var Q1_DURATION = { enum: [5], default: 5 };
var VIDU2_DURATION = { enum: [4], default: 4 };
var Q1_SIZE = { enum: ["1920x1080"], default: "1920x1080" };
var VIDU2_SIZE = { enum: ["1280x720"], default: "1280x720" };
var RATIOS4 = { enum: ["16:9", "9:16", "1:1"], default: "16:9" };
var DEFINITIONS4 = [
  { id: "glm-image", type: "image", parameters: { size: { default: "1024x1024" }, quality: { enum: ["standard", "hd"], default: "standard" } } },
  { id: "cogview-4-250304", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogview-4", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogview-3-flash", type: "image", parameters: { size: { default: "1024x1024" } } },
  { id: "cogvideox-3", type: "video", sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: ["1280x720", "720x1280", "1024x1024", "1920x1080", "1080x1920", "2048x1080", "3840x2160"], default: "1920x1080" }, duration: { enum: [5, 10], default: 5 } }, references: FRAME_PAIR },
  { id: "cogvideox-2", type: "video", sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: COGVIDEO_LEGACY_SIZES, default: "1920x1080" } }, references: FIRST_FRAME },
  { id: "cogvideox-flash", type: "video", sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: COGVIDEO_LEGACY_SIZES, default: "1920x1080" } }, references: FIRST_FRAME },
  { id: "viduq1-text", type: "video", sync: false, parameters: { size: Q1_SIZE, aspect_ratio: RATIOS4, duration: Q1_DURATION } },
  { id: "viduq1-image", type: "video", sync: false, parameters: { size: Q1_SIZE, duration: Q1_DURATION }, references: FIRST_FRAME },
  { id: "vidu2-image", type: "video", sync: false, parameters: { size: VIDU2_SIZE, duration: VIDU2_DURATION, with_audio: { default: false } }, references: FIRST_FRAME },
  { id: "viduq1-start-end", type: "video", sync: false, parameters: { size: Q1_SIZE, duration: Q1_DURATION, with_audio: { default: false } }, references: FRAME_PAIR },
  { id: "vidu2-start-end", type: "video", sync: false, parameters: { size: { enum: ["1280x720", "480x360"], default: "1280x720" }, duration: VIDU2_DURATION, with_audio: { default: false } }, references: FRAME_PAIR },
  { id: "vidu2-reference", type: "video", sync: false, parameters: { size: VIDU2_SIZE, aspect_ratio: RATIOS4, duration: VIDU2_DURATION, with_audio: { default: false } }, references: [{ role: "reference", type: "image", max_items: 3 }] }
];
function referenceError2(code, detail) {
  return referenceError(code, `智谱 ${detail}`);
}
async function videoImages(input) {
  const { references = [] } = await prepareReferences(input);
  const model = input.model || "";
  const rules = DEFINITIONS4.find((row) => row.type === "video" && row.id === model)?.references || [];
  const groups = { reference: [], first_frame: [], last_frame: [] };
  const isVidu = model.startsWith("vidu");
  const publicOnly = model === "cogvideox-3" && references.some((ref) => ref.role === "last_frame");
  for (const ref of references) {
    const rule = rules.find((row) => row.role === ref.role && row.type === ref.type);
    if (!rule) throw referenceError2("reference_role_unsupported", "此视频模型不支持所选素材角色");
    const group = groups[rule.role];
    if (group.length >= rule.max_items) throw referenceError2("reference_count_exceeded", `该角色最多 ${rule.max_items} 张图片`);
    const source = ref.url;
    if (!source) throw referenceError2("reference_source_unsupported", "该图片角色不支持文件 ID");
    if (/^data:/i.test(source) && !publicOnly) {
      const image = parseImageDataUrl(source);
      const allowed = isVidu ? ["image/jpeg", "image/png", "image/webp"] : ["image/jpeg", "image/png"];
      if (!allowed.includes(image.mimeType)) throw referenceError2("reference_source_unsupported", "此模型不支持该图片格式");
      if (image.byteLength > (isVidu ? 5e7 : 5e6)) throw referenceError2("reference_too_large", "图片超过该角色的大小限制");
      group.push(`data:${image.mimeType};base64,${image.base64}`);
    } else {
      if (/^data:/i.test(source)) throw referenceError2("reference_source_unsupported", "CogVideoX-3 首尾帧需使用公网图片 URL");
      assertPublicReferenceUrl(source);
      group.push(source);
    }
  }
  const { reference, first_frame: [first], last_frame: [last] } = groups;
  if (model === "vidu2-reference") {
    if (reference.length === 0) throw referenceError2("reference_required", "vidu2-reference 需要 1 至 3 张普通参考图");
    return reference;
  }
  if (last && !first || model.endsWith("-start-end") && !(first && last)) {
    throw referenceError2("reference_combination_invalid", "此场景需要同时提供首帧与尾帧");
  }
  if (isVidu && model.endsWith("-image") && !first) {
    throw referenceError2("reference_required", "此模型需要首帧图片");
  }
  return first && last ? [first, last] : first;
}
function createZhipuAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS4),
    async generateImage(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) throw referenceError2("reference_role_unsupported", "图像生成不支持参考图");
      const data = await request(channel, "/paas/v4/images/generations", {
        method: "POST",
        body: { model: input.model, prompt: input.prompt, ...input.size ? { size: input.size } : {}, ...input.quality ? { quality: input.quality } : {} },
        signal: input.signal,
        timeoutMs: 6e5,
        onDispatch: input.onDispatch
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("智谱未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const images = await videoImages(input);
      const data = await request(channel, "/paas/v4/videos/generations", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...images ? { image_url: images } : {},
          ...input.quality ? { quality: input.quality } : {},
          ...input.size || input.resolution ? { size: input.size || input.resolution } : {},
          ...input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {},
          ...input.duration !== void 0 ? { duration: input.duration } : {},
          ...input.fps ? { fps: input.fps } : {},
          ...typeof input.generateAudio === "boolean" ? { with_audio: input.generateAudio } : {}
        },
        signal: input.signal,
        onDispatch: input.onDispatch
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
var VIDU_IMAGE_LIMIT = 7;
var VIDU_MAX_REQUEST_BYTES = 2e7;
var IMAGE_REFERENCES = [{ role: "reference", type: "image", max_items: VIDU_IMAGE_LIMIT }];
var FIRST_FRAME2 = [{ role: "first_frame", type: "image", max_items: 1 }];
var FRAME_PAIR2 = [...FIRST_FRAME2, { role: "last_frame", type: "image", max_items: 1 }];
var RATIOS5 = ["16:9", "9:16", "1:1", "4:3", "3:4"];
var COMMON_VIDEO_RESOLUTION = { enum: ["540p", "720p", "1080p"], default: "720p" };
var TEXT_MODELS = /* @__PURE__ */ new Set(["viduq3-pro", "viduq3-turbo"]);
var DEFINITIONS5 = [
  { id: "viduq2", type: "image", sync: false, parameters: { resolution: { enum: ["1080p", "2K", "4K"], default: "1080p" }, aspect_ratio: { enum: [...RATIOS5, "21:9", "2:3", "3:2", "auto"], default: "16:9" } }, references: IMAGE_REFERENCES },
  { id: "viduq1", type: "image", sync: false, parameters: { resolution: { enum: ["1080p"], default: "1080p" }, aspect_ratio: { enum: RATIOS5, default: "16:9" } }, references: IMAGE_REFERENCES },
  { id: "viduq3-pro", type: "video", sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: RATIOS5, default: "16:9" }, generate_audio: { default: true } }, references: FRAME_PAIR2 },
  { id: "viduq3-turbo", type: "video", sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: [...RATIOS5, "auto"], default: "16:9" }, generate_audio: { default: true } }, references: [...FRAME_PAIR2, ...IMAGE_REFERENCES] },
  { id: "viduq4-preview", type: "video", sync: false, parameters: { resolution: { enum: ["540p", "720p", "1080p", "2K", "4K"], default: "720p" }, duration: { minimum: 3, maximum: 16, default: 5 }, aspect_ratio: { enum: RATIOS5, default: "16:9" }, generate_audio: { default: true } }, references: [...FIRST_FRAME2, ...IMAGE_REFERENCES] },
  { id: "viduq2-pro", type: "video", sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 10, default: 5 }, aspect_ratio: { enum: [...RATIOS5, "auto"], default: "16:9" } }, references: [...FRAME_PAIR2, ...IMAGE_REFERENCES] },
  { id: "viduq2-turbo", type: "video", sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 10, default: 5 } }, references: FRAME_PAIR2 },
  { id: "viduq1-classic", type: "video", sync: false, parameters: { resolution: { enum: ["1080p"], default: "1080p" }, duration: { enum: [5], default: 5 } }, references: FRAME_PAIR2 }
];
function referenceError3(code, detail) {
  return referenceError(code, `Vidu ${detail}`);
}
async function mediaImages(input, kind) {
  const definition = DEFINITIONS5.find((row) => row.type === kind && row.id === input.model);
  const { references = [] } = await prepareReferences(input);
  const result = { reference: [], first_frame: [], last_frame: [] };
  for (const ref of references) {
    const rule = definition?.references.find((row) => row.role === ref.role && row.type === ref.type);
    if (!rule) throw referenceError3("reference_role_unsupported", "此模型不支持所选素材角色");
    const group = result[rule.role];
    if (group.length >= rule.max_items) throw referenceError3("reference_count_exceeded", `每种角色最多 ${rule.max_items} 张图`);
    const source = ref.url;
    if (!source) throw referenceError3("reference_source_unsupported", "图片需要使用公网 URL 或 Data URL");
    if (/^data:/i.test(source)) {
      const parsed = parseImageDataUrl(source);
      if (!["image/png", "image/jpeg", "image/webp"].includes(parsed.mimeType)) {
        throw referenceError3("reference_source_unsupported", "图片只支持 PNG/JPEG/WebP");
      }
      group.push(`data:${parsed.mimeType};base64,${parsed.base64}`);
    } else {
      assertPublicReferenceUrl(source);
      group.push(source);
    }
  }
  return result;
}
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
    catalog: (channel) => catalogFrom(channel, DEFINITIONS5),
    async generateImage(channel, input) {
      const { reference: images } = await mediaImages(input, "image");
      if (input.model === "viduq1" && images.length === 0) {
        throw referenceError3("reference_required", "viduq1 至少需要一张参考图");
      }
      if (input.aspect_ratio === "auto" && images.length === 0) {
        throw referenceError3("invalid_model_parameter", "图片自适应比例需要首张参考图");
      }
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
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: VIDU_MAX_REQUEST_BYTES
      });
      const task = acceptedTask({ id: requireTaskId(data, "Vidu 图片"), channel, model: input.model, type: "image" });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { first_frame: [first], last_frame: [last], reference: references } = await mediaImages(input, "video");
      if (last && !first || first && references.length > 0) {
        throw referenceError3("reference_combination_invalid", "尾帧需要首帧，且帧驱动不能混用普通参考图");
      }
      if (!first && references.length === 0 && !TEXT_MODELS.has(input.model)) {
        throw referenceError3("reference_required", "此视频模型不支持纯文生，需要选择相应图片");
      }
      const path = first && last ? "start-end2video" : first ? "img2video" : references.length > 0 ? "reference2video" : "text2video";
      const images = first && last ? [first, last] : first ? [first] : references;
      const isReference = path === "reference2video";
      const isText = path === "text2video";
      const usesAudio = input.model?.startsWith("viduq3-") || input.model === "viduq4-preview";
      if (input.aspect_ratio !== void 0 && (first || input.aspect_ratio === "auto" && (isText || input.model === "viduq4-preview"))) {
        throw referenceError3("invalid_model_parameter", "当前视频输入场景不支持指定该比例");
      }
      if (typeof input.generateAudio === "boolean" && !usesAudio) {
        throw referenceError3("invalid_model_parameter", "此视频模型不支持音画同出开关");
      }
      if (isReference && input.model === "viduq3-turbo" && input.duration !== void 0 && input.duration < 3) {
        throw referenceError3("invalid_model_parameter", "Q3 Turbo 参考生视频时长至少 3 秒");
      }
      const data = await request(channel, `/ent/v2/${path}`, {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...images.length > 0 ? { images } : {},
          duration: input.duration ?? 5,
          ...input.resolution ? { resolution: input.resolution } : {},
          ...(isReference || isText) && input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {},
          ...typeof input.generateAudio === "boolean" ? { audio: input.generateAudio } : {},
          ...input.seed !== void 0 ? { seed: input.seed } : {}
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: VIDU_MAX_REQUEST_BYTES
      });
      const task = acceptedTask({ id: requireTaskId(data, "Vidu 视频"), channel, model: input.model, type: "video" });
      return acceptTask({ task, input, channel, localTasks });
    },
    getTask
  };
}

// src/host/creator_api_sdk/providers/tencent.ts
var DEFINITIONS6 = [
  { id: "hy-image-v3.5-preview", type: "image", parameters: { size: { enum: ["1024x1024", "2048x2048", "4096x4096"], default: "1024x1024" } }, references: [{ role: "reference", type: "image", max_items: 4 }] },
  { id: "hy-video-v1.5", type: "video", sync: false, parameters: { resolution: { enum: ["720p"], default: "720p" }, duration: { enum: [5], default: 5 }, aspect_ratio: { enum: ["16:9", "9:16", "1:1", "4:3", "3:4"], default: "16:9" } }, references: [{ role: "first_frame", type: "image", max_items: 1 }] }
];
function referenceError4(code, detail) {
  return referenceError(code, `腾讯混元 ${detail}`);
}
async function imageSources(input, video) {
  const { references = [] } = await prepareReferences(input);
  if (references.length > (video ? 1 : 4)) throw referenceError4("reference_count_exceeded", video ? "图生视频仅支持一张首帧" : "最多支持四张参考图");
  return references.map((ref) => {
    if (ref.type !== "image" || ref.role !== (video ? "first_frame" : "reference")) {
      throw referenceError4("reference_role_unsupported", "当前接口不支持所选素材角色");
    }
    if (!ref.url) throw referenceError4("reference_source_unsupported", "图片需要公网 URL 或 Data URL");
    if (!/^data:/i.test(ref.url)) {
      assertPublicReferenceUrl(ref.url);
      return { source: ref.url, inline: false };
    }
    const image = parseImageDataUrl(ref.url);
    if (!["image/jpeg", "image/png"].includes(image.mimeType)) throw referenceError4("reference_source_unsupported", "图片需要 JPEG 或 PNG");
    if (image.byteLength > (video ? 1e7 : 2e7)) throw referenceError4("reference_too_large", `图片不超过 ${video ? 10 : 20} MB`);
    return { source: `data:${image.mimeType};base64,${image.base64}`, inline: true };
  });
}
function createTencentAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS6),
    async generateImage(channel, input) {
      const references = await imageSources(input, false);
      const data = await request(channel, "/v1/wand/hunyuan-image/v35-generation", {
        method: "POST",
        body: {
          model: input.model,
          size: input.size || "1024x1024",
          messages: [{ role: "user", content: [{ type: "text", text: input.prompt }, ...references.map((ref) => ({ type: "image_url", image_url: { url: ref.source } }))] }]
        },
        signal: input.signal,
        timeoutMs: 6e5,
        onDispatch: input.onDispatch
      });
      const url = data?.choices?.[0]?.delta?.image?.url || data?.choices?.[0]?.message?.image?.url || data?.data?.[0]?.url;
      const artifacts = urlsToArtifacts([url], "image");
      if (artifacts.length === 0) throw new Error("腾讯混元未返回图片");
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ""), channel, model: input.model, type: "image", artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const [first] = await imageSources(input, true);
      if (first && input.aspect_ratio !== void 0) {
        throw referenceError4("invalid_model_parameter", "图生视频比例由首帧决定，不支持指定比例");
      }
      const data = await request(channel, "/v1/wand/hunyuan-video/generation", {
        method: "POST",
        body: {
          model: input.model,
          prompt: input.prompt,
          ...first ? first.inline ? { image: first.source } : { image_url: first.source } : { aspect_ratio: input.aspect_ratio || "16:9" },
          duration: 5,
          resolution: "720p",
          ...input.providerOptions?.negative_prompt ? { negative_prompt: input.providerOptions.negative_prompt } : {},
          ...input.seed !== void 0 ? { seed: input.seed } : {}
        },
        signal: input.signal,
        onDispatch: input.onDispatch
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
var DEFINITIONS7 = [
  { id: "musesteamer-air-image", type: "image", parameters: { size: { enum: ["1024x1024", "1280x720", "720x1280", "1152x864", "864x1152", "1328x1328", "1664x928", "928x1664"], default: "1024x1024" } } },
  { id: "ernie-wizshot-me", type: "video", sync: false, requiresAdvancedInput: true, parameters: { scene_type: { enum: ["podcast", "film"], default: "podcast" } }, providerOptions: { personas: { required: true, type: "object" }, fragments: { required: true, type: "array" } } }
];
function advancedInputError(detail, code = "advanced_input_required") {
  return referenceError(code, `百度 ernie-wizshot-me ${detail}`);
}
function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function requirePublicUrl(value, label) {
  if (typeof value !== "string" || !value.trim()) throw advancedInputError(`缺少 ${label} 公网 URL`);
  try {
    assertPublicReferenceUrl(value);
  } catch {
    throw advancedInputError(`${label} 需要公网 HTTP(S) URL，不接受本地预览或 Base64`, "reference_source_unsupported");
  }
}
function structuredVideoOptions(options) {
  const personas = options?.personas;
  const fragments = options?.fragments;
  if (!isRecord(personas) || !Array.isArray(fragments) || fragments.length !== 1) {
    throw advancedInputError("需要 providerOptions.personas 与 fragments 结构化输入：具名人物字典及一个分段");
  }
  const names = Object.keys(personas);
  if (names.length < 1 || names.length > 10) throw advancedInputError("需要 1 至 10 位人物");
  for (const [index, persona] of Object.values(personas).entries()) {
    if (!isRecord(persona)) throw advancedInputError(`人物 ${index + 1} 信息无效`);
    requirePublicUrl(persona.avatar_url, `人物 ${index + 1} avatar_url`);
    requirePublicUrl(persona.mid, `人物 ${index + 1} mid`);
  }
  const shots = fragments[0]?.shots;
  if (!Array.isArray(shots) || shots.length < 1 || shots.length > 10) throw advancedInputError("需要 1 至 10 个分镜");
  for (const [index, shot] of shots.entries()) {
    if (!isRecord(shot) || !isRecord(shot.camera_settings) || typeof shot.camera_settings.camera_movement !== "string" || !shot.camera_settings.camera_movement.trim()) {
      throw advancedInputError(`分镜 ${index + 1} 缺少 camera_settings 或运镜内容`);
    }
    requirePublicUrl(shot.camera_settings.shot_image, `分镜 ${index + 1} shot_image`);
    if (!Array.isArray(shot.segments) || shot.segments.length < 1 || shot.segments.length > 10 || typeof shot.characters !== "string" || !shot.characters.trim()) {
      throw advancedInputError(`分镜 ${index + 1} 缺少出场人物或 1 至 10 个台词片段`);
    }
    for (const segment of shot.segments) {
      if (!isRecord(segment) || typeof segment.character_speaker !== "string" || !Object.hasOwn(personas, segment.character_speaker) || !isRecord(segment.production_elements) || typeof segment.production_elements.dialog !== "string") {
        throw advancedInputError(`分镜 ${index + 1} 台词片段需包含已定义的说话人物与 dialog`);
      }
    }
  }
  return { personas, fragments };
}
function createBaiduAdapter(localTasks) {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS7),
    async generateImage(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) {
        throw referenceError("reference_role_unsupported", "百度 MuseSteamer 图片路径不支持普通参考图");
      }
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
        timeoutMs: 6e5,
        onDispatch: input.onDispatch
      });
      const artifacts = urlsToArtifacts(data?.data, "image");
      if (artifacts.length === 0) throw new Error("百度千帆未返回图片");
      const task = completedTask({ id: requireTaskId(data, "百度图片"), channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) {
        throw advancedInputError("普通参考图或首尾帧不能代替人物与分镜结构化输入", "reference_role_unsupported");
      }
      const { personas, fragments } = structuredVideoOptions(input.providerOptions);
      const data = await request(channel, "/v2/mm/ernie/ernie-wizshot-me", {
        method: "POST",
        body: {
          model: input.model,
          scene_type: input.providerOptions?.scene_type || "podcast",
          personas,
          fragments
        },
        signal: input.signal,
        onDispatch: input.onDispatch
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
var DEFINITIONS8 = [
  { id: "gemini-nano-banana-3", type: "image", parameters: { aspect_ratio: { enum: ["1:1", "16:9", "9:16", "4:3", "3:4"], default: "16:9" }, resolution: { enum: ["1K", "2K", "4K", "8K"], default: "2K" } }, references: [{ role: "reference", type: "image", max_items: 6 }] },
  { id: "gemini-nano-banana-2.1", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-3.1-flash-lite-image", type: "image", parameters: { resolution: { enum: ["1K", "2K"], default: "1K" } } },
  { id: "gemini-3.1-flash-image", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-3-pro-image", type: "image", parameters: { resolution: { enum: ["1K", "2K", "4K"], default: "2K" } } },
  { id: "gemini-omni-1.2-flash", type: "video", sync: true, parameters: { aspect_ratio: { enum: ["16:9", "9:16"], default: "16:9" }, resolution: { enum: ["360p", "720p", "1080p", "4k"], default: "720p" }, duration: { minimum: 3, maximum: 15, default: 10 } }, references: [{ role: "first_frame", type: "image", max_items: 1 }, { role: "last_frame", type: "image", max_items: 1 }, { role: "reference", type: "image", max_items: 6 }] }
];
var IMAGE_MIME_BY_EXTENSION = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif"
};
var IMAGE_MIMES = new Set(Object.values(IMAGE_MIME_BY_EXTENSION));
function referenceError5(code, detail) {
  return referenceError(code, `Google Gemini ${detail}`);
}
function imageContent(ref) {
  if (ref.type !== "image") throw referenceError5("reference_role_unsupported", "当前创作路径只接收图片素材");
  if (!ref.url) throw referenceError5("reference_source_unsupported", "图片需要 Data URL 或 HTTPS 图片/Files URI");
  if (/^data:/i.test(ref.url)) {
    const image = parseImageDataUrl(ref.url);
    if (!IMAGE_MIMES.has(image.mimeType)) throw referenceError5("reference_source_unsupported", "不支持该图像 MIME 格式");
    return { type: "image", data: image.base64, mime_type: image.mimeType };
  }
  const parsed = assertPublicReferenceUrl(ref.url);
  if (parsed.protocol !== "https:") throw referenceError5("reference_source_unsupported", "外部图片链接需要 HTTPS");
  const ext = /\.([a-z0-9]+)$/i.exec(parsed.pathname)?.[1]?.toLowerCase();
  const mime = ref.mime_type === "image/jpg" ? "image/jpeg" : ref.mime_type || (ext ? IMAGE_MIME_BY_EXTENSION[ext] : void 0);
  if (!mime || !IMAGE_MIMES.has(mime)) {
    throw referenceError5("reference_source_unsupported", "无法确认 URI 图片格式，请提供 mime_type 或选择可解码的本地图");
  }
  return { type: "image", uri: ref.url, mime_type: mime };
}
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
    catalog: (channel) => catalogFrom(channel, DEFINITIONS8),
    async generateImage(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.some((ref) => ref.role !== "reference") || references.length > 0 && input.model !== "gemini-nano-banana-3") {
        throw referenceError5("reference_role_unsupported", "此图片模型或路径未开放所选参考图角色");
      }
      if (references.length > 6) throw referenceError5("reference_count_exceeded", "该图片选择器最多支持 6 张参考图");
      const contents2 = references.length > 0 ? [...references.map(imageContent), { type: "text", text: input.prompt }] : input.prompt;
      const data = await request(channel, "/v1beta/interactions", {
        method: "POST",
        headers: { "Api-Revision": "2026-05-20" },
        body: {
          model: input.model,
          input: contents2,
          response_format: { type: "image", ...input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}, ...input.resolution ? { image_size: input.resolution } : {} }
        },
        signal: input.signal,
        timeoutMs: 6e5,
        onDispatch: input.onDispatch
      });
      const artifacts = outputArtifacts(data, "image");
      if (artifacts.length === 0) throw new Error("Google Gemini 未返回图片");
      const task = completedTask({ id: data?.id || `google_${randomUUID4()}`, channel, model: input.model, type: "image", artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { references = [] } = await prepareReferences(input);
      const first = references.filter((ref) => ref.role === "first_frame");
      const last = references.filter((ref) => ref.role === "last_frame");
      const ordinary = references.filter((ref) => ref.role === "reference");
      if (first.length + last.length + ordinary.length !== references.length) {
        throw referenceError5("reference_role_unsupported", "当前视频路径不支持所选素材角色");
      }
      if (first.length > 1 || last.length > 1 || ordinary.length > 6) {
        throw referenceError5("reference_count_exceeded", "首帧、尾帧各最多一张，普通参考图最多 6 张");
      }
      if (!first.length && last.length || first.length && ordinary.length) {
        throw referenceError5("reference_combination_invalid", "尾帧需要首帧，且帧驱动不能混用普通参考图");
      }
      const duration = input.duration ?? 10;
      const durationMax = last.length ? 10 : 15;
      if (!Number.isInteger(duration) || duration < 3 || duration > durationMax) {
        throw referenceError5("invalid_model_parameter", `当前视频场景使用 3 至 ${durationMax} 秒整数时长`);
      }
      const taskMode = first.length ? "image_to_video" : ordinary.length ? "reference_to_video" : void 0;
      const contents2 = taskMode ? [...(first.length ? [...first, ...last] : ordinary).map(imageContent), { type: "text", text: input.prompt }] : input.prompt;
      const data = await request(channel, "/v1beta/interactions", {
        method: "POST",
        headers: { "Api-Revision": "2026-05-20" },
        body: {
          model: input.model,
          input: contents2,
          response_format: { type: "video", aspect_ratio: input.aspect_ratio || "16:9", resolution: input.resolution || "720p", duration: `${duration}s` },
          ...taskMode ? { generation_config: { video_config: { task: taskMode } } } : {}
        },
        signal: input.signal,
        timeoutMs: 6e5,
        onDispatch: input.onDispatch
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

// src/host/creator_api_sdk/core/media-capabilities.ts
var CLASSIC = ["text", "first", "pair"];
var FRAMES = ["first", "last", "pair"];
var MB = 1e6;
var MiB = 1024 * 1024;
var JPG_PNG = ["image/jpeg", "image/png"];
var WEBP = [...JPG_PNG, "image/webp"];
var PHOTO = [...WEBP, "image/bmp", "image/tiff", "image/gif", "image/heic", "image/heif"];
var MINIMAX = [...WEBP, "image/heic", "image/heif"];
var INLINE = ["public_url", "data_url", "bytes"];
var PUBLIC = ["public_url"];
var boundedImage = (acceptedMimeTypes, maxBytes, min, max, ratio) => ({
  acceptedMimeTypes,
  maxBytes,
  minWidth: min,
  minHeight: min,
  maxWidth: max,
  maxHeight: max,
  ...ratio ? { minAspectRatio: 1 / ratio, maxAspectRatio: ratio } : {}
});
function mediaContractFor(model, context = {}) {
  if (model.mediaContract && !context.provider) return model.mediaContract;
  const provider = context.provider || model.provider || model.driver || "";
  const { id } = model;
  const video = model.type === "video";
  const hasImages = Boolean(model.references?.some((r) => r.type === "image"));
  const contract = { provider, status: "verified", checkedOn: "2026-12-18", carriers: hasImages ? INLINE : [] };
  const add = (docsUrl, route, rest = {}) => Object.assign(contract, { docsUrl, route }, rest);
  const framesAndRefs = ["text", "first", "pair", "reference"];
  switch (provider) {
    case "minimax":
    case "minimax-cn": {
      const domain = provider === "minimax-cn" ? "platform.minimax.cn" : "platform.minimax.io";
      const h3 = id.startsWith("MiniMax-H3");
      if (!video) return h3 ? add(`https://${domain}/docs/api-reference/image-generation-h3-edits.md`, "/v1/images/generations | /v1/images/edits", { carriers: [...INLINE, "provider_id"], providerUri: "mm_file:", providerFileId: true, maxBodyBytes: 64 * MiB, image: boundedImage(MINIMAX, 64 * MiB, 128, 8192, 4) }) : add(`https://${domain}/docs/api-reference/image-generation-i2i.md`, "/v1/image_generation", { image: boundedImage(JPG_PNG) });
      if (h3) return add(`https://${domain}/docs/api-reference/video-generation-v2-create.md`, "/v2/video_generation", {
        carriers: [...INLINE, "provider_id"],
        providerUri: "mm_file:",
        providerFileId: true,
        permitAudioVideo: true,
        scenes: provider === "minimax-cn" && id === "MiniMax-H3-Max" ? framesAndRefs : [...framesAndRefs, "last"],
        maxImages: 9,
        maxBodyBytes: 64 * MB,
        image: boundedImage(MINIMAX, 30 * MB)
      });
      const scenes = id === "MiniMax-Hailuo-02" ? ["text", ...FRAMES] : id === "MiniMax-Hailuo-2.3" ? ["text", "first"] : /^(?:MiniMax-Hailuo-2\.3-Fast|I2V-01(?:-Director|-live)?)$/i.test(id) ? ["first"] : ["text"];
      return add(`https://${domain}/docs/api-reference/video-generation-${id === "MiniMax-Hailuo-02" ? "fl2v" : "i2v"}.md`, "/v1/video_generation", { scenes, image: boundedImage(JPG_PNG, 20 * MB) });
    }
    case "metaso":
      return add("https://metaso.cn/minimax-h3/api-docs", video ? "/api/minimax/v2/video_generation" : "/api/minimax/v2/image_generation", {
        carriers: [...INLINE, "provider_id"],
        providerUri: "mm_file:",
        permitAudioVideo: video,
        ...video && { scenes: id === "MiniMax-H3" ? ["text", ...FRAMES, "reference", "mixed"] : id === "happywan" ? [...framesAndRefs, "last"] : framesAndRefs },
        maxImages: video && id === "MiniMax-H3" ? 9 : void 0,
        image: video ? void 0 : boundedImage(MINIMAX, 30 * MiB, 256, 5760, 2.5)
      });
    case "volcengine":
      return video ? add("https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh", "/contents/generations/tasks", { scenes: framesAndRefs, carriers: [...INLINE, "provider_id"], providerUri: "asset:", permitAudioVideo: true, maxBodyBytes: 64 * MB, image: boundedImage(PHOTO, 30 * MB - 1, 300, 6e3, 2.5) }) : add("https://docs.volcengine.com/docs/ark/image-generation-api?lang=zh", "/images/generations", { image: boundedImage(PHOTO, 30 * MB, 15, void 0, 16) });
    case "aliyun": {
      const happy = id.startsWith("happywan");
      const dedicated = !context.baseUrl || /^https:\/\/[a-z0-9-]+\.(?:cn-beijing|ap-southeast-1|ap-northeast-1|eu-central-1|us-east-1|cn-hongkong)\.maas\.aliyuncs\.com(?:\/|$)/i.test(context.baseUrl);
      return video ? add(`https://help.aliyun.com/zh/model-studio/${happy ? "happywan" : "wan3"}-video-generation-api-reference`, "/services/aigc/video-generation/video-synthesis", { status: dedicated ? "verified" : "requires_configuration", scenes: happy ? [...framesAndRefs, "last"] : framesAndRefs, carriers: [...INLINE, "provider_id"], providerUri: "oss:", permitAudioVideo: true, image: boundedImage([...WEBP, "image/bmp"], void 0, 240, 8e3, 8) }) : add("https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference", "/services/aigc/multimodal-generation/generation");
    }
    case "kling":
      return add(`https://klingai.com/document-api/api/${video ? "video/4-0/video-omni" : "image/4-0/image-generation"}.md`, video ? "/omni-video/kling-4.0" : "/image-generation/kling-4.0", { carriers: PUBLIC, carrierStatus: "unverified", scenes: video ? ["text", ...FRAMES, "reference", "mixed"] : void 0, maxImages: 10, image: boundedImage(JPG_PNG, 30 * MB, 300, void 0, 2.5) });
    case "vidu": {
      const scenes = !video ? id === "viduq1" ? ["reference"] : void 0 : id === "viduq3-pro" ? CLASSIC : id === "viduq3-turbo" ? framesAndRefs : id === "viduq4-preview" ? ["first", "reference"] : id === "viduq2-pro" ? ["first", "pair", "reference"] : ["first", "pair"];
      return add(video ? "https://platform.vidu.cn/docs/overview/model-map.md" : "https://platform.vidu.cn/docs/api-reference/image-generation.md", video ? "/ent/v2/{text2video,img2video,start-end2video,reference2video}" : "/ent/v2/reference2image", { scenes, image: boundedImage(WEBP), maxBodyBytes: 20 * MB });
    }
    case "zhipu": {
      const scenes = !video ? void 0 : id === "cogvideox-3" ? CLASSIC : id === "vidu2-reference" ? ["reference"] : id.endsWith("-start-end") ? ["pair"] : id.endsWith("-image") ? ["first"] : void 0;
      return add(`https://docs.bigmodel.cn/api-reference/模型-api/${video ? "视频生成异步" : "图像生成"}.md`, `/paas/v4/${video ? "videos" : "images"}/generations`, {
        scenes,
        ...id === "cogvideox-3" && { pairCarriers: PUBLIC },
        ...video && /^cogvideox/.test(id) && { image: boundedImage(JPG_PNG, 5 * MB) },
        ...video && /^vidu/.test(id) && { image: boundedImage(WEBP, 50 * MB) }
      });
    }
    case "tencent":
      return add(`https://cloud.tencent.com/document/product/1823/${video ? "137202" : "135745"}`, `/v1/wand/hunyuan-${video ? "video/generation" : "image/v35-generation"}`, { image: boundedImage(JPG_PNG, (video ? 10 : 20) * MB) });
    case "baidu":
      return add(`https://cloud.baidu.com/doc/qianfan-api/s/${video ? "8mwbylac7" : "8m7u6un8a"}`, video ? "/v2/mm/ernie/ernie-wizshot-me" : "/v2/musesteamer/images/generations", { carriers: [] });
    case "google":
      return add(`https://aistudio.google.com/docs/${video ? "omni" : "image-generation"}.md`, "/v1beta/interactions", { scenes: video ? framesAndRefs : void 0, carriers: hasImages ? [...INLINE, "provider_id"] : [], providerUri: "gemini-files:", image: boundedImage(MINIMAX) });
    case "openai":
      if (context.baseUrl && !/^https:\/\/api\.openai\.com(?:\/v1)?\/?$/i.test(context.baseUrl)) {
        return { ...contract, status: "unverified", carriers: [], route: "/images/generations" };
      }
      return add("https://developers.openai.com/api/reference/resources/images/methods/edit.md", "/v1/images/generations | /v1/images/edits", { carriers: hasImages ? [...INLINE, "provider_id"] : [], providerFileId: true, image: boundedImage(WEBP, 50 * MB) });
    case "siliconflow":
      return add("https://docs.siliconflow.cn/docs/api/images-generations-post", "/v1/images/generations", { carriers: [] });
    case "mote":
      return { ...contract, status: "unverified", route: "/media/v1/{images,videos}", carriers: hasImages ? PUBLIC : [] };
    default:
      return { ...contract, status: "unverified", carriers: hasImages ? PUBLIC : [] };
  }
}
function sceneOf(references) {
  const first = references.some((r) => r.role === "first_frame");
  const last = references.some((r) => r.role === "last_frame");
  const ordinary = references.some((r) => !r.role || r.role === "reference");
  if (first || last) return ordinary ? "mixed" : first && last ? "pair" : first ? "first" : "last";
  return ordinary ? "reference" : "text";
}
function carrierOf(ref) {
  if (ref.stagedId || ref.sourceSubmissionId || /^blob:|^\/api\/mycreator\/asset(?:\?|$)/i.test(ref.url || "")) return "bytes";
  if (/^data:/i.test(ref.url || "")) return "data_url";
  if (ref.file_id || ref.asset_id || /^(?:mm_file|asset|oss):/i.test(ref.url || "")) return "provider_id";
  if (/^https?:\/\//i.test(ref.url || "")) return "public_url";
  return void 0;
}
function mediaInputIssue(model, references, { allowAdvanced = false } = {}) {
  const contract = mediaContractFor(model);
  const roleError = (key, index) => ({ code: "reference_role_unsupported", key, index });
  const combination = (key) => ({ code: "reference_combination_invalid", key });
  if (contract.status === "requires_configuration") return { code: "model_configuration_required", key: "issueModelConfiguration" };
  if (model.requiresAdvancedInput && !allowAdvanced) return { code: "advanced_input_required", key: "issueAdvancedInput" };
  const scene = sceneOf(references);
  const counts = /* @__PURE__ */ new Map();
  const images = references.filter((reference) => !reference.type || reference.type === "image").length;
  for (let index = 0; index < references.length; index += 1) {
    const ref = references[index];
    const role = ref.role || "reference";
    const type = ref.type || "image";
    const carrier = carrierOf(ref);
    const sourceError = { code: "reference_source_unsupported", key: "issueReferenceSource", index };
    if (type !== "image") {
      if (!contract.permitAudioVideo || role !== "reference" || carrier !== "public_url" && carrier !== "provider_id") return roleError("issueRefsUnsupported", index);
      if (scene === "mixed") return combination("issueFramesAndRefs");
      continue;
    }
    const rule = model.references?.find((r) => r.role === role && r.type === type);
    if (!rule?.max_items || !contract.carriers.length) return roleError(role === "reference" ? "issueRefsUnsupported" : "issueFramesUnsupported", index);
    const key = `${role}:${type}`;
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    if (count > rule.max_items) return { code: "reference_limit", key: "issueRefsLimit", count: rule.max_items, index };
    const allowed = scene === "pair" && contract.pairCarriers ? contract.pairCarriers : contract.carriers;
    if (!carrier || !allowed.includes(carrier)) return sourceError;
    if (carrier === "provider_id") {
      const valid = ref.file_id && contract.providerFileId || ref.asset_id && contract.providerUri === "asset:" || ref.url && contract.providerUri && ref.url.toLowerCase().startsWith(contract.providerUri);
      if (!valid) return sourceError;
    }
  }
  if (contract.maxImages !== void 0 && images > contract.maxImages) return { code: "reference_limit", key: "issueRefsLimit", count: contract.maxImages };
  const scenes = contract.scenes ?? (model.type === "video" ? ["text", "reference", "first", "pair"] : ["text", "reference"]);
  if (scenes.includes(scene)) return null;
  if (scene === "mixed") return combination("issueFramesAndRefs");
  if (scene === "last") return combination("issueLastFrameNeedsFirst");
  if (scene === "first" && scenes.includes("pair")) return combination("issueFirstFrameNeedsLast");
  return combination("issueReferenceRequired");
}
var MEDIA_CONTROLS = ["aspectRatio", "resolution", "duration", "generateAudio"];
function optionsFrom(rule) {
  if (rule?.enum?.length) return [...rule.enum];
  if (Number.isSafeInteger(rule?.minimum) && Number.isSafeInteger(rule?.maximum) && rule.maximum - rule.minimum <= 120 && rule.maximum >= rule.minimum) {
    return Array.from({ length: rule.maximum - rule.minimum + 1 }, (_, i) => i + rule.minimum);
  }
  if (typeof rule?.default === "boolean") return [false, true];
  return [];
}
function canonicalValue(values, value) {
  return values.find((entry) => typeof entry === "string" && typeof value === "string" ? entry.toLowerCase() === value.toLowerCase() : entry === value);
}
function resolveMediaParameters(model, scene, desired) {
  const controls = {};
  const values = {};
  const params = {};
  if (!model) return { controls, values, params };
  const p = model.parameters || {};
  const provider = mediaContractFor(model).provider;
  const video = model.type === "video";
  const frame = scene === "first" || scene === "last" || scene === "pair" || scene === "mixed";
  const h3 = /^(minimax|minimax-cn)$/.test(provider) && model.id.startsWith("MiniMax-H3") && video;
  const hailuo = /^(minimax|minimax-cn)$/.test(provider) && model.id === "MiniMax-Hailuo-02" && scene !== "first";
  function record(control, field, spec, filter) {
    const options = optionsFrom(spec).filter((value) => !filter || filter(value));
    if (!options.length) return;
    const adaptiveDefault = control === "aspectRatio" && scene === "reference" && (h3 || provider === "metaso" && !model?.id.startsWith("happywan"));
    const defaultValue = (adaptiveDefault ? canonicalValue(options, "adaptive") : void 0) ?? canonicalValue(options, spec?.default) ?? (control === "aspectRatio" ? canonicalValue(options, "16:9") : void 0) ?? options[0];
    const choice = canonicalValue(options, desired[control]) ?? defaultValue;
    controls[control] = { field, options, defaultValue, ...options.length === 1 ? { fixed: choice } : {} };
    if (choice !== void 0) {
      values[control] = choice;
      params[field] = choice;
    }
  }
  const forceArkAdaptive = frame && provider === "volcengine" && model.id.startsWith("doubao-seedance-2-5");
  if (forceArkAdaptive || frame && (h3 || provider === "tencent" || provider === "vidu")) {
    controls.aspectRatio = { field: "aspect_ratio", options: [], automatic: true, ...forceArkAdaptive ? { fixed: "adaptive" } : {} };
    if (forceArkAdaptive) params.aspect_ratio = "adaptive";
  } else {
    const removeAdaptive = video && (h3 && (scene === "text" || /-Lite$|-NC$/i.test(model.id)) || scene === "text" && (["volcengine", "vidu"].includes(provider) || provider === "metaso" && !model.id.startsWith("happywan"))) || !video && provider === "vidu" && scene === "text";
    record("aspectRatio", "aspect_ratio", p.aspect_ratio, (value) => !removeAdaptive || !/^(adaptive|auto)$/i.test(String(value)));
  }
  record("resolution", p.resolution ? "resolution" : "size", p.resolution || p.size, (value) => !hailuo || /^768p$|^1080p$/i.test(String(value)));
  record("duration", "duration", video ? p.duration : void 0, (value) => {
    if (provider === "google" && scene === "pair") return Number(value) <= 10;
    if (provider === "vidu" && model.id === "viduq3-turbo" && scene === "reference") return Number(value) >= 3;
    if (provider === "metaso" && model.id === "MiniMax-H3" && values.resolution === "2K") return Number(value) <= 15;
    if (video && /^(minimax|minimax-cn)$/.test(provider) && !h3 && /1080p/i.test(String(values.resolution))) return value === 6;
    return true;
  });
  const audio = p.generate_audio || p.audio || p.with_audio;
  if (video) record("generateAudio", "generateAudio", audio);
  return { controls, values, params };
}

// src/host/creator_api_sdk/core/input.ts
var fail = (code, message, details) => Object.assign(new Error(message), { code, details, submissionUnknown: false });
var issues = {
  issueModelConfiguration: "该模型需要本地区业务空间专属端点，请检查渠道配置",
  issueReferenceSource: "该模型或素材角色不支持此来源；请选择可访问的公网图片或改用支持本地图的模型",
  issueRefsUnsupported: "当前模型不支持普通参考图",
  issueFramesUnsupported: "当前模型不支持该视频帧角色",
  issueRefsLimit: "参考素材超过当前模型数量上限",
  issueFramesAndRefs: "当前场景不能混用首尾帧和参考素材",
  issueLastFrameNeedsFirst: "当前模型不接受单独尾帧，请添加首帧或移除尾帧",
  issueFirstFrameNeedsLast: "当前模型需要首帧与尾帧成对输入",
  issueReferenceRequired: "当前模型需要选择符合场景的参考素材"
};
function prepareGenerationInput(model, input) {
  input.signal?.throwIfAborted();
  const references = toReferences(input.references, input.signal) || [];
  const issue = mediaInputIssue(model, references, { allowAdvanced: true });
  if (issue) throw fail(issue.code, `${issues[issue.key] || "媒体参考素材无效"}${issue.index === void 0 ? "" : `（第 ${issue.index + 1} 项）`}`, issue);
  const contract = mediaContractFor(model);
  for (const [index, row] of references.entries()) {
    if (row.type !== "image" || !row.url?.startsWith("data:")) continue;
    const image = parseImageDataUrl(row.url);
    const limits = contract.image;
    if (limits?.acceptedMimeTypes && !limits.acceptedMimeTypes.includes(image.mimeType)) throw fail("reference_format_unsupported", `第 ${index + 1} 张参考图的格式不受支持`, { index, role: row.role });
    if (limits?.maxBytes && image.byteLength > limits.maxBytes) throw fail("reference_too_large", `第 ${index + 1} 张参考图超过 ${limits.maxBytes} 字节`, { index, role: row.role, maxBytes: limits.maxBytes });
  }
  const scene = sceneOf(references);
  const desired = {
    aspectRatio: input.aspect_ratio,
    resolution: input.resolution ?? input.size,
    duration: input.duration,
    generateAudio: input.generateAudio
  };
  const { controls, params } = resolveMediaParameters(model, scene, desired);
  const next = { ...input, model: model.id, references };
  for (const key of MEDIA_CONTROLS) {
    const control = controls[key];
    const field = control?.field || { aspectRatio: "aspect_ratio", resolution: "resolution", duration: "duration", generateAudio: "generateAudio" }[key];
    const explicit = key === "resolution" && field === "size" ? next.size ?? next.resolution : next[field];
    const compatibleAutomatic = control?.automatic && (explicit === control.fixed || contract.provider.startsWith("minimax") && explicit === "adaptive");
    if (explicit !== void 0 && (!control || (control.automatic ? !compatibleAutomatic : canonicalValue(control.options, explicit) === void 0))) {
      throw fail("model_parameter_unsupported", `当前模型或输入场景不支持参数 ${field} 的所选值`, { field, scene });
    }
    if (Object.hasOwn(params, field)) {
      next[field] = params[field];
      if (key === "resolution" && field === "size") delete next.resolution;
    }
  }
  if (/^MiniMax-H3-Image/.test(model.id) && /^(minimax|minimax-cn)$/.test(contract.provider) && input.size && input.size !== "auto") {
    if (input.aspect_ratio !== void 0 || input.resolution !== void 0) throw fail("model_parameter_unsupported", "固定像素尺寸不能同时指定比例或面积");
    delete next.aspect_ratio;
    delete next.resolution;
  }
  return next;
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
      getTask: async (current, taskId, options) => driver.queryVideoTask(current, taskId, options?.signal, options?.model)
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
  function catalog() {
    return adapter.catalog(channel).map((model) => {
      const mediaContract = mediaContractFor(model, { provider: preset.id, baseUrl: channel.baseUrl });
      return { ...model, mediaContract, references: mediaContract.carriers.length ? model.references : [] };
    });
  }
  function prepare(kind, input) {
    const id = input.model || (kind === "image" ? preset.imageModel : preset.videoModel);
    const model = catalog().find((item) => item.type === kind && item.id === id);
    if (!model) throw Object.assign(new Error("当前渠道未提供所选媒体模型"), { code: "model_unavailable", submissionUnknown: false });
    return prepareGenerationInput(model, input);
  }
  async function generateImage(input) {
    if (!adapter.generateImage || !preset.imageModel) throw new Error(`${preset.name} 不支持图片生成`);
    const task = await adapter.generateImage(channel, prepare("image", input));
    return preset.provider !== "minimax" && (input.waitSeconds || 0) > 0 ? settle(task, input.waitSeconds, channel, input.signal) : task;
  }
  async function generateVideo(input) {
    if (!adapter.generateVideo || !preset.videoModel) throw new Error(`${preset.name} 不支持视频生成，仅提供图片能力`);
    const task = await adapter.generateVideo(channel, prepare("video", input));
    return preset.provider !== "minimax" && (input.waitSeconds || 0) > 0 ? settle(task, input.waitSeconds, channel, input.signal) : task;
  }
  return {
    provider: preset.id,
    preset,
    listModels(options = {}) {
      options.signal?.throwIfAborted();
      const rows = catalog();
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
    validateGeneration(kind, input) {
      prepare(kind, input);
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
