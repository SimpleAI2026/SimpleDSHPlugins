import { canonicalValue, MEDIA_CONTROLS, mediaContractFor, mediaInputIssue, resolveMediaParameters, sceneOf, type MediaParameters } from './media-capabilities.ts';
import type { GenerateInput, ModelSpec } from '../types.ts';
import { parseImageDataUrl, toReferences } from './references.ts';

const fail = (code: string, message: string, details?: object) => Object.assign(new Error(message), { code, details, submissionUnknown: false });
const issues: Record<string, string> = {
  issueModelConfiguration: '该模型需要本地区业务空间专属端点，请检查渠道配置',
  issueReferenceSource: '该模型或素材角色不支持此来源；请选择可访问的公网图片或改用支持本地图的模型',
  issueRefsUnsupported: '当前模型不支持普通参考图',
  issueFramesUnsupported: '当前模型不支持该视频帧角色',
  issueRefsLimit: '参考素材超过当前模型数量上限',
  issueFramesAndRefs: '当前场景不能混用首尾帧和参考素材',
  issueLastFrameNeedsFirst: '当前模型不接受单独尾帧，请添加首帧或移除尾帧',
  issueFirstFrameNeedsLast: '当前模型需要首帧与尾帧成对输入',
  issueReferenceRequired: '当前模型需要选择符合场景的参考素材',
};

export function prepareGenerationInput(model: ModelSpec, input: GenerateInput): GenerateInput {
  input.signal?.throwIfAborted();
  const references = toReferences(input.references, input.signal) || [];
  const issue = mediaInputIssue(model, references, { allowAdvanced: true });
  if (issue) throw fail(issue.code, `${issues[issue.key] || '媒体参考素材无效'}${issue.index === undefined ? '' : `（第 ${issue.index + 1} 项）`}`, issue);
  const contract = mediaContractFor(model);
  for (const [index, row] of references.entries()) {
    if (row.type !== 'image' || !row.url?.startsWith('data:')) continue;
    const image = parseImageDataUrl(row.url);
    const limits = contract.image;
    if (limits?.acceptedMimeTypes && !limits.acceptedMimeTypes.includes(image.mimeType)) throw fail('reference_format_unsupported', `第 ${index + 1} 张参考图的格式不受支持`, { index, role: row.role });
    if (limits?.maxBytes && image.byteLength > limits.maxBytes) throw fail('reference_too_large', `第 ${index + 1} 张参考图超过 ${limits.maxBytes} 字节`, { index, role: row.role, maxBytes: limits.maxBytes });
  }
  const scene = sceneOf(references);
  const desired: MediaParameters = {
    aspectRatio: input.aspect_ratio,
    resolution: input.resolution ?? input.size,
    duration: input.duration,
    generateAudio: input.generateAudio,
  };
  const { controls, params } = resolveMediaParameters(model, scene, desired);
  const next: GenerateInput = { ...input, model: model.id, references };
  for (const key of MEDIA_CONTROLS) {
    const control = controls[key];
    const field = control?.field || ({ aspectRatio: 'aspect_ratio', resolution: 'resolution', duration: 'duration', generateAudio: 'generateAudio' } as const)[key];
    const explicit = key === 'resolution' && field === 'size' ? next.size ?? next.resolution : next[field];
    // A size without an enum is an adapter-specific field, not the shared resolution control.
    const compatibleAutomatic = control?.automatic && (explicit === control.fixed || (contract.provider.startsWith('minimax') && explicit === 'adaptive'));
    if (explicit !== undefined && (!control || (control.automatic ? !compatibleAutomatic : canonicalValue(control.options, explicit) === undefined))) {
      throw fail('model_parameter_unsupported', `当前模型或输入场景不支持参数 ${field} 的所选值`, { field, scene });
    }
    if (Object.hasOwn(params, field)) {
      next[field] = params[field];
      if (key === 'resolution' && field === 'size') delete next.resolution;
    }
  }
  // Explicit H3 WIDTHxHEIGHT is mutually exclusive with aspect_ratio/area. The adapter validates it.
  if (/^MiniMax-H3-Image/.test(model.id) && /^(minimax|minimax-cn)$/.test(contract.provider) && input.size && input.size !== 'auto') {
    if (input.aspect_ratio !== undefined || input.resolution !== undefined) throw fail('model_parameter_unsupported', '固定像素尺寸不能同时指定比例或面积');
    delete next.aspect_ratio;
    delete next.resolution;
  }
  return next;
}
