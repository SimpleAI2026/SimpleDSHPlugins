import { minimaxCatalog } from './providers/minimax.ts';
import { createMetasoAdapter } from './providers/metaso.ts';
import { createVolcengineAdapter } from './providers/volcengine.ts';
import { createAliyunAdapter } from './providers/aliyun.ts';
import { createKlingAdapter } from './providers/kling.ts';
import { createZhipuAdapter } from './providers/zhipu.ts';
import { createViduAdapter } from './providers/vidu.ts';
import { createTencentAdapter } from './providers/tencent.ts';
import { createBaiduAdapter } from './providers/baidu.ts';
import { createGoogleAdapter } from './providers/google.ts';
import { openAiCatalog } from './providers/openai.ts';
import type { ModelSpec, ProviderId, ProviderPreset, SDKChannel } from './types.ts';

function channelFor(id: string, name: string, baseUrl: string, models: string[] = []): SDKChannel {
  return { id, name, driver: id, baseUrl, apiKey: '', models, enabled: true, provider: id };
}

function openAiModels(id: string, baseUrl: string, models: string[]): ModelSpec[] {
  return openAiCatalog(channelFor(id, id, baseUrl, models));
}

const MINIMAX_PRESET = minimaxCatalog(channelFor('minimax', 'MiniMax Global', 'https://api.minimax.io'));
const MINIMAX_CN_PRESET = minimaxCatalog(channelFor('minimax-cn', 'MiniMax 中国（海螺）', 'https://api.minimax.cn'));
const adapterModels = (factory: any, id: string, baseUrl: string, models: string[]) => factory(new Map()).catalog(channelFor(id, id, baseUrl, models));
const METASO_MODELS = ['MiniMax-H3-Image', 'MiniMax-H3', 'happywan', 'seedance-2.0-mini', 'seedance-2.0-fast', 'seedance-2.0', 'seedance-2.5'];
const VOLCENGINE_MODELS = ['doubao-seedream-5-5-261028', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-5-0-flash-260915', 'doubao-seedream-4-0-260415', 'doubao-seedance-2-5-260628', 'doubao-seedance-2-5-flash-261115', 'doubao-seedance-2-0-260128', 'doubao-seedance-2-0-fast-260128', 'doubao-seedance-2-0-mini-260615'];
const ALIYUN_MODELS = ['qwen-image-3.0-pro', 'qwen-image-3.0', 'wan3.0-video', 'happywan', 'happywan-prime'];
const ZHIPU_MODELS = ['glm-image', 'cogview-4-250304', 'cogview-4', 'cogview-3-flash', 'cogvideox-3', 'cogvideox-2', 'cogvideox-flash', 'viduq1-text', 'viduq1-image', 'vidu2-image', 'viduq1-start-end', 'vidu2-start-end', 'vidu2-reference'];
const VIDU_MODELS = ['viduq2', 'viduq1', 'viduq3-pro', 'viduq3-turbo', 'viduq4-preview', 'viduq2-pro', 'viduq2-turbo', 'viduq1-classic'];
const GOOGLE_MODELS = ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-omni-1.2-flash'];

export const PROVIDER_PRESETS: Partial<Record<ProviderId, ProviderPreset>> = {
  minimax: {
    id: 'minimax', provider: 'minimax', name: 'MiniMax Global', baseUrl: 'https://api.minimax.io',
    docsUrl: 'https://platform.minimax.io/docs', envVar: 'MINIMAX_API_KEY', authScheme: 'bearer',
    imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3', models: MINIMAX_PRESET,
  },
  'minimax-cn': {
    id: 'minimax-cn', provider: 'minimax', name: 'MiniMax 中国（海螺）', baseUrl: 'https://api.minimax.cn',
    docsUrl: 'https://platform.minimax.cn/docs', envVar: 'MINIMAX_API_KEY', authScheme: 'bearer',
    imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3', models: MINIMAX_CN_PRESET,
  },
  metaso: {
    id: 'metaso', provider: 'metaso', name: '秘塔 AI（Metaso）', baseUrl: 'https://metaso.cn',
    docsUrl: 'https://metaso.cn/minimax-h3/api-docs', envVar: 'METASO_API_KEY', authScheme: 'bearer',
    imageModel: 'MiniMax-H3-Image', videoModel: 'MiniMax-H3',
    models: adapterModels(createMetasoAdapter, 'metaso', 'https://metaso.cn', METASO_MODELS),
  },
  volcengine: {
    id: 'volcengine', provider: 'volcengine', name: '火山方舟（Seedream / Seedance）', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    docsUrl: 'https://ark.volcengine.com/region:cn-beijing/docs/model-list', envVar: 'ARK_API_KEY', authScheme: 'bearer',
    imageModel: 'doubao-seedream-5-5-261028', videoModel: 'doubao-seedance-2-5-260628',
    models: adapterModels(createVolcengineAdapter, 'volcengine', 'https://ark.cn-beijing.volces.com/api/v3', VOLCENGINE_MODELS),
  },
  aliyun: {
    id: 'aliyun', provider: 'aliyun', name: '阿里云百炼', baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    docsUrl: 'https://help.aliyun.com/zh/model-studio/', envVar: 'DASHSCOPE_API_KEY', authScheme: 'bearer',
    imageModel: 'qwen-image-3.0-pro', videoModel: 'wan3.0-video',
    models: adapterModels(createAliyunAdapter, 'aliyun', 'https://dashscope.aliyuncs.com/api/v1', ALIYUN_MODELS),
  },
  kling: {
    id: 'kling', provider: 'kling', name: '快手可灵', baseUrl: 'https://api-beijing.klingai.com',
    docsUrl: 'https://klingai.com/document-api/', envVar: 'KLING_API_KEY', authScheme: 'bearer',
    imageModel: 'kling-4.0', videoModel: 'kling-4.0',
    models: adapterModels(createKlingAdapter, 'kling', 'https://api-beijing.klingai.com', ['kling-4.0']),
  },
  zhipu: {
    id: 'zhipu', provider: 'zhipu', name: '智谱 BigModel', baseUrl: 'https://open.bigmodel.cn/api',
    docsUrl: 'https://docs.bigmodel.cn/', envVar: 'ZHIPU_API_KEY', authScheme: 'bearer',
    imageModel: 'glm-image', videoModel: 'cogvideox-3',
    models: adapterModels(createZhipuAdapter, 'zhipu', 'https://open.bigmodel.cn/api', ZHIPU_MODELS),
  },
  vidu: {
    id: 'vidu', provider: 'vidu', name: '生数科技 Vidu', baseUrl: 'https://api.vidu.cn',
    docsUrl: 'https://platform.vidu.cn/docs', envVar: 'VIDU_API_KEY', authScheme: 'token',
    imageModel: 'viduq2', videoModel: 'viduq3-pro',
    models: adapterModels(createViduAdapter, 'vidu', 'https://api.vidu.cn', VIDU_MODELS),
  },
  tencent: {
    id: 'tencent', provider: 'tencent', name: '腾讯云 TokenHub（混元）', baseUrl: 'https://tokenhub.tencentmaas.com',
    docsUrl: 'https://cloud.tencent.com/document/product/1823/135744', envVar: 'TENCENT_API_KEY', authScheme: 'bearer',
    imageModel: 'hy-image-v3.5-preview', videoModel: 'hy-video-v1.5',
    models: adapterModels(createTencentAdapter, 'tencent', 'https://tokenhub.tencentmaas.com', ['hy-image-v3.5-preview', 'hy-video-v1.5']),
  },
  baidu: {
    id: 'baidu', provider: 'baidu', name: '百度智能云千帆', baseUrl: 'https://qianfan.baidubce.com',
    docsUrl: 'https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j', envVar: 'QIANFAN_API_KEY', authScheme: 'bearer',
    imageModel: 'musesteamer-air-image', videoModel: 'ernie-wizshot-me',
    models: adapterModels(createBaiduAdapter, 'baidu', 'https://qianfan.baidubce.com', ['musesteamer-air-image', 'ernie-wizshot-me']),
  },
  google: {
    id: 'google', provider: 'google', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation', envVar: 'GEMINI_API_KEY', authScheme: 'google',
    imageModel: 'gemini-nano-banana-3', videoModel: 'gemini-omni-1.2-flash',
    models: adapterModels(createGoogleAdapter, 'google', 'https://generativelanguage.googleapis.com', GOOGLE_MODELS),
  },
  openai: {
    id: 'openai', provider: 'openai', name: 'OpenAI Images', baseUrl: 'https://api.openai.com',
    docsUrl: 'https://developers.openai.com/api/docs/guides/image-generation', envVar: 'OPENAI_API_KEY', authScheme: 'bearer',
    imageModel: 'gpt-image-2.6-flare', videoModel: '',
    models: openAiModels('openai', 'https://api.openai.com', ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst']),
  },
  siliconflow: {
    id: 'siliconflow', provider: 'siliconflow', name: 'SiliconFlow（硅基流动）', baseUrl: 'https://api.siliconflow.cn/v1',
    docsUrl: 'https://docs.siliconflow.cn/', envVar: 'SILICONFLOW_API_KEY', authScheme: 'bearer',
    imageModel: 'Kwai-Kolors/Kolors', videoModel: '',
    models: openAiModels('siliconflow', 'https://api.siliconflow.cn/v1', ['Kwai-Kolors/Kolors', 'black-forest-labs/FLUX.1-schnell']),
  },
};

export function getProviderPreset(id: string): ProviderPreset {
  const preset = PROVIDER_PRESETS[id as ProviderId];
  if (!preset) throw new Error(`未知创作者服务商：${id}`);
  return preset;
}

export function listProviderPresets(): ProviderPreset[] {
  return Object.values(PROVIDER_PRESETS).map((preset) => ({
    ...preset,
    models: preset.models.map((model) => ({ ...model, parameters: { ...model.parameters }, references: [...model.references] })),
  }));
}
