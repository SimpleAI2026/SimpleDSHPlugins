import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { deflateSync } from 'node:zlib';
import { build as bundleSource } from 'esbuild';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { listNovelTemplates } from '../src/host/novel/templates.ts';

const clientUrl = new URL('../lib/client.js', import.meta.url);
const MODE_VISIBILITY_KEY = 'mycreator.mode_visibility.v1';
const ALL_MODES_VISIBILITY = { game: true, novel: true };

const TEST_SOURCES = {
  'awesome-gpt-image-2': {
    id: 'awesome-gpt-image-2', name: 'Awesome GPT Image 2',
    repository: 'https://github.com/freestylefly/awesome-gpt-image-2', commit: 'cbe4381e9722d57879b7bb41ec223e30de334b1a',
    license: 'MIT', attribution: 'freestylefly/awesome-gpt-image-2',
  },
  'awesome-gpt-image-2-API-Prompts': {
    id: 'awesome-gpt-image-2-API-Prompts', name: 'EvoLink GPT Image 2 Prompts',
    repository: 'https://github.com/EvoLinkAI/awesome-gpt-image-2-API-Prompts', commit: 'e2a269ad1a055a0b4f6c1e170341c6c1aba30faa',
    license: 'CC0-1.0', attribution: 'EvoLinkAI/awesome-gpt-image-2-API-Prompts',
  },
  'GPT-Image2-Skill': {
    id: 'GPT-Image2-Skill', name: 'GPT-Image2-Skill',
    repository: 'https://github.com/wuyoscar/GPT-Image2-Skill', commit: '90eba1849118467f6d8159807bdfac1e76b18868',
    license: 'MIT', attribution: 'wuyoscar/GPT-Image2-Skill',
  },
  'awesome-gpt-image': {
    id: 'awesome-gpt-image', name: 'Awesome GPT Image',
    repository: 'https://github.com/ZeroLu/awesome-gpt-image', commit: '565dd16421c23744c0b6f9e863b25d872afe14db',
    license: 'MIT', attribution: 'ZeroLu/awesome-gpt-image',
  },
  'YouMind-OpenLab-awesome-gpt-image-2': {
    id: 'YouMind-OpenLab-awesome-gpt-image-2', name: 'YouMind GPT Image 2 Prompts',
    repository: 'https://github.com/YouMind-OpenLab/awesome-gpt-image-2', commit: '70ecdeec182ac1ac85e920d52bd387073114cdd2',
    license: 'CC BY 4.0', attribution: 'YouMind-OpenLab/awesome-gpt-image-2',
  },
  'Awesome-Nano-Banana-images': {
    id: 'Awesome-Nano-Banana-images', name: 'Awesome Nano Banana Images',
    repository: 'https://github.com/PicoTrex/Awesome-Nano-Banana-images', commit: '2558bf0bb825be150c5d1aeab918cd90004882d3',
    license: 'Apache-2.0', attribution: 'PicoTrex/Awesome-Nano-Banana-images',
  },
  'awesome-nano-banana-pro-prompts': {
    id: 'awesome-nano-banana-pro-prompts', name: 'YouMind Nano Banana Pro Prompts',
    repository: 'https://github.com/YouMind-OpenLab/awesome-nano-banana-pro-prompts', commit: '72dfb0a0852519b40f4555d38dc021aafa6ce7e0',
    license: 'CC BY 4.0', attribution: 'YouMind-OpenLab/awesome-nano-banana-pro-prompts',
  },
  'awesome-nanobanana-pro': {
    id: 'awesome-nanobanana-pro', name: 'Awesome Nano Banana Pro',
    repository: 'https://github.com/ZeroLu/awesome-nanobanana-pro', commit: '67425e73cfc1e0a59c295027607ebb0a36648560',
    license: 'MIT', attribution: 'ZeroLu/awesome-nanobanana-pro',
  },
  'banana-prompt-quicker': {
    id: 'banana-prompt-quicker', name: 'Banana Prompt Quicker',
    repository: 'https://github.com/glidea/banana-prompt-quicker', commit: 'a8ea442947d095251143a2d7cddaa0a3a3eaf800',
    license: 'MIT', attribution: 'glidea/banana-prompt-quicker',
  },
  'handraw-style': {
    id: 'handraw-style', name: 'Handraw Style',
    repository: 'https://github.com/yang0/handraw-style', commit: 'd7a094f09aa98a150d8fbe294d5dce3e041c14ca',
    license: 'MIT with Attribution Requirement', attribution: 'yang0/handraw-style',
  },
  'awesome-ai-video-prompts': {
    id: 'awesome-ai-video-prompts', name: 'Ofox AI Video Prompts',
    repository: 'https://github.com/ofoxai/awesome-ai-video-prompts', commit: '2dde84092283734d21bed71d1c6468c4cc944a2a',
    license: 'CC0-1.0', attribution: 'ofoxai/awesome-ai-video-prompts',
  },
  'awesome-seedance-2-prompts': {
    id: 'awesome-seedance-2-prompts', name: 'YouMind Seedance 2.0 Video Prompts',
    repository: 'https://github.com/YouMind-OpenLab/awesome-seedance-2-prompts', commit: '8aa48d2fa229d2e660848a078ac91a95b14a1548',
    license: 'CC BY 4.0', attribution: 'YouMind-OpenLab/awesome-seedance-2-prompts',
  },
  'awesome-seedance-2-5-prompts': {
    id: 'awesome-seedance-2-5-prompts', name: 'Kinovi Seedance 2.5 Video Prompts',
    repository: 'https://github.com/kinovi-ai/awesome-seedance-2-5-prompts', commit: 'f5c2a69c23034cb3bdfd948f4c70648bab434637',
    license: 'MIT', attribution: 'kinovi-ai/awesome-seedance-2-5-prompts',
  },
  'awesome-ad-video-prompts': {
    id: 'awesome-ad-video-prompts', name: 'Awesome AI Video-Ad Prompts',
    repository: 'https://github.com/LichAmnesia/awesome-ad-video-prompts', commit: 'ac5b61177a81343e958f63212c4df7f25dc4c265',
    license: 'CC BY 4.0', attribution: 'LichAmnesia/awesome-ad-video-prompts',
  },
  'awesome-grok-imagine-prompts': {
    id: 'awesome-grok-imagine-prompts', name: 'YouMind Grok Imagine Video Prompts',
    repository: 'https://github.com/YouMind-OpenLab/awesome-grok-imagine-prompts', commit: '7fa1dac9438cd511af0b61d9ca3bf4bbc5df4823',
    license: 'CC BY 4.0', attribution: 'YouMind-OpenLab/awesome-grok-imagine-prompts',
  },
};

const TEST_INSPIRATION_LIBRARIES = {
  'gpt-images': {
    schemaVersion: 2,
    id: 'gpt-images',
    name: 'GPT Images',
    description: 'GPT Image 2 / 2.5 / 2.6 案例库',
    caseCount: 2,
    sources: [
      TEST_SOURCES['awesome-gpt-image-2'],
      TEST_SOURCES['awesome-gpt-image-2-API-Prompts'],
      TEST_SOURCES['GPT-Image2-Skill'],
      TEST_SOURCES['awesome-gpt-image'],
      TEST_SOURCES['YouMind-OpenLab-awesome-gpt-image-2'],
    ],
    cases: [
      {
        id: 'awesome-gpt-image-2::544',
        name: '幼儿词汇拆解学习卡',
        type: 'image',
        prompt: 'Create a clean, child-friendly educational vocabulary poster.',
        description: 'Create a clean, child-friendly educational vocabulary poster.',
        source: 'Awesome GPT Image 2',
        sourceId: 'awesome-gpt-image-2',
        image: '/images/case544.webp',
        thumbnail: 'thumbnails/case-544.webp',
        imageAlt: '幼儿词汇拆解学习卡',
        category: 'Posters & Typography',
        tags: ['Poster'],
        featured: true,
        sourceUrl: 'https://x.com/Naiknelofar788/status/1',
        author: '@Naiknelofar788',
        additionalAttributions: [
          {
            source: 'EvoLink GPT Image 2 Prompts',
            sourceId: 'awesome-gpt-image-2-API-Prompts',
            sourceUrl: 'https://example.invalid/evolink-case',
            author: '@EvoLink',
          },
        ],
      },
      {
        id: 'awesome-gpt-image-2::545',
        name: '夜间悬浮列车海报',
        type: 'image',
        prompt: 'A cinematic poster of a floating train at night.',
        description: 'A cinematic poster used by the gallery.',
        source: 'Awesome GPT Image 2',
        sourceId: 'awesome-gpt-image-2',
        image: 'https://example.invalid/case545.jpg',
        imageAlt: '夜间悬浮列车海报',
        category: 'Architecture & Spaces',
        tags: ['3D'],
        featured: false,
      },
    ],
  },
  'nano-banana': {
    schemaVersion: 2,
    id: 'nano-banana',
    name: 'Nano Banana',
    description: 'Nano Banana / Nano Banana Pro 案例库',
    caseCount: 1,
    sources: [
      TEST_SOURCES['Awesome-Nano-Banana-images'],
      TEST_SOURCES['awesome-nano-banana-pro-prompts'],
      TEST_SOURCES['awesome-nanobanana-pro'],
      TEST_SOURCES['banana-prompt-quicker'],
    ],
    cases: [
      {
        id: 'Awesome-Nano-Banana-images::pro-1',
        name: '浮世绘闪卡',
        type: 'image',
        prompt: '一张日式浮世绘风格的收藏级集换式卡牌设计。',
        description: '日式浮世绘收藏卡牌。',
        source: 'Awesome Nano Banana Images',
        sourceId: 'Awesome-Nano-Banana-images',
        image: 'https://example.invalid/nano-pro-1.jpg',
        thumbnail: 'thumbnails/nano-pro-1.webp',
        imageAlt: '浮世绘闪卡',
        category: 'Illustration & Art',
        tags: ['Nano Banana Pro'],
      },
    ],
  },
  styles: {
    schemaVersion: 2,
    id: 'styles',
    name: '风格图鉴',
    description: '手绘风格、排版图型与单色配方',
    caseCount: 1,
    sources: [TEST_SOURCES['handraw-style']],
    cases: [
      {
        id: 'handraw-style::s-001',
        name: 'FA-001 Playful Deadpan Doodle',
        type: 'image',
        prompt: '手绘风格 FA-001 · Playful Deadpan Doodle（原参考：Gemma Correll）。',
        description: '松散黑线、怪萌人物、少量点色、白底、日常吐槽与尴尬幽默。',
        source: 'Handraw Style',
        sourceId: 'handraw-style',
        image: '/images/individual/FA/FA-001.webp',
        thumbnail: 'thumbnails/s-001.webp',
        imageAlt: 'Playful Deadpan Doodle',
        category: '风格 · FA 国际社论幽默 / Editorial & Humor Doodle',
        tags: ['FA 国际社论幽默 / Editorial & Humor Doodle'],
        author: 'Gemma Correll',
      },
    ],
  },
  seedance: {
    schemaVersion: 2,
    id: 'seedance',
    name: 'Seedance',
    description: 'Seedance 2 / 2.5 等 Seedance 系列视频案例库',
    caseCount: 3,
    sources: [
      TEST_SOURCES['awesome-ai-video-prompts'],
      TEST_SOURCES['awesome-seedance-2-prompts'],
      TEST_SOURCES['awesome-seedance-2-5-prompts'],
    ],
    cases: [
      {
        id: 'awesome-ai-video-prompts::seedance-2.5:1',
        name: '霓虹雨夜列车镜头',
        type: 'video',
        prompt: 'A cinematic Seedance 2.5 shot of a neon rain train.',
        description: '霓虹雨夜中的列车镜头。',
        source: 'Ofox AI Video Prompts',
        sourceId: 'awesome-ai-video-prompts',
        image: 'https://example.invalid/seedance-1.jpg',
        thumbnail: 'thumbnails/seedance-1.webp',
        imageAlt: '霓虹雨夜列车镜头',
        category: 'Scenes & Storytelling',
        tags: ['Seedance 2.5'],
        author: '@ofox',
      },
      {
        id: 'awesome-seedance-2-prompts::all-1',
        name: '山间云雾长镜头',
        type: 'video',
        prompt: 'A Seedance 2.0 long take through mountain mist.',
        description: '山间云雾中的长镜头。',
        source: 'YouMind Seedance 2.0 Video Prompts',
        sourceId: 'awesome-seedance-2-prompts',
        image: 'https://example.invalid/seedance-2.jpg',
        thumbnail: 'thumbnails/seedance-2.webp',
        imageAlt: '山间云雾长镜头',
        category: 'Architecture & Spaces',
        tags: ['Seedance 2.0'],
      },
      {
        id: 'awesome-seedance-2-5-prompts::1',
        name: '街头滑板跟拍',
        type: 'video',
        prompt: 'A Seedance 2.5 tracking shot following a skateboarder.',
        description: '街头滑板跟拍镜头。',
        source: 'Kinovi Seedance 2.5 Video Prompts',
        sourceId: 'awesome-seedance-2-5-prompts',
        image: 'https://example.invalid/seedance-3.jpg',
        thumbnail: 'thumbnails/seedance-3.webp',
        imageAlt: '街头滑板跟拍',
        category: 'Characters & People',
        tags: ['Seedance 2.5'],
      },
    ],
  },
  'ad-video': {
    schemaVersion: 2,
    id: 'ad-video',
    name: '广告视频',
    description: '广告与营销视频提示词案例库',
    caseCount: 1,
    sources: [TEST_SOURCES['awesome-ad-video-prompts']],
    cases: [
      {
        id: 'awesome-ad-video-prompts::ad-1',
        name: '夏日饮料广告',
        type: 'video',
        prompt: 'A bright summer beverage commercial with slow-motion ice.',
        description: '夏日饮料广告。',
        source: 'Awesome AI Video-Ad Prompts',
        sourceId: 'awesome-ad-video-prompts',
        image: 'https://example.invalid/ad-1.png',
        thumbnail: 'thumbnails/ad-1.webp',
        imageAlt: '夏日饮料广告',
        category: 'Products & E-commerce',
        tags: ['饮料广告'],
      },
    ],
  },
  'other-videos': {
    schemaVersion: 2,
    id: 'other-videos',
    name: '其他视频',
    description: 'Grok Imagine、Hailuo / 海螺、Wan 等视频模型案例库',
    caseCount: 2,
    sources: [
      TEST_SOURCES['awesome-ai-video-prompts'],
      TEST_SOURCES['awesome-grok-imagine-prompts'],
    ],
    cases: [
      {
        id: 'awesome-grok-imagine-prompts::all-1',
        name: 'Grok 城市延时',
        type: 'video',
        prompt: 'A Grok Imagine hyperlapse across a futuristic city.',
        description: 'Grok Imagine 城市延时。',
        source: 'YouMind Grok Imagine Video Prompts',
        sourceId: 'awesome-grok-imagine-prompts',
        image: 'https://example.invalid/grok-1.jpg',
        thumbnail: 'thumbnails/grok-1.webp',
        imageAlt: 'Grok 城市延时',
        category: 'Scenes & Storytelling',
        tags: ['Grok Imagine'],
      },
      {
        id: 'awesome-ai-video-prompts::hailuo-3:1',
        name: '海螺海浪飞鸟',
        type: 'video',
        prompt: 'A Hailuo 3 aerial shot of waves and birds at sunset.',
        description: 'Hailuo 3 海浪飞鸟。',
        source: 'Ofox AI Video Prompts',
        sourceId: 'awesome-ai-video-prompts',
        image: 'https://example.invalid/hailuo-1.jpg',
        thumbnail: 'thumbnails/hailuo-1.webp',
        imageAlt: '海螺海浪飞鸟',
        category: 'Scenes & Storytelling',
        tags: ['Hailuo 3'],
      },
    ],
  },
};

const TEST_INSPIRATION_CATALOG = {
  schemaVersion: 2,
  total: 10,
  libraries: [
    {
      id: 'gpt-images', name: 'GPT Images', description: 'GPT Image 2 / 2.5 / 2.6 案例库', caseCount: 2, package: 'gpt-images.zip',
      sources: TEST_INSPIRATION_LIBRARIES['gpt-images'].sources,
    },
    {
      id: 'nano-banana', name: 'Nano Banana', description: 'Nano Banana / Nano Banana Pro 案例库', caseCount: 1, package: 'nano-banana.zip',
      sources: TEST_INSPIRATION_LIBRARIES['nano-banana'].sources,
    },
    {
      id: 'styles', name: '风格图鉴', description: '手绘风格、排版图型与单色配方', caseCount: 1, package: 'styles.zip',
      sources: TEST_INSPIRATION_LIBRARIES.styles.sources,
    },
    {
      id: 'seedance', name: 'Seedance', description: 'Seedance 2 / 2.5 等 Seedance 系列视频案例库', caseCount: 3, package: 'seedance.zip',
      sources: TEST_INSPIRATION_LIBRARIES.seedance.sources,
    },
    {
      id: 'ad-video', name: '广告视频', description: '广告与营销视频提示词案例库', caseCount: 1, package: 'ad-video.zip',
      sources: TEST_INSPIRATION_LIBRARIES['ad-video'].sources,
    },
    {
      id: 'other-videos', name: '其他视频', description: 'Grok Imagine、Hailuo / 海螺、Wan 等视频模型案例库', caseCount: 2, package: 'other-videos.zip',
      sources: TEST_INSPIRATION_LIBRARIES['other-videos'].sources,
    },
  ],
};

const TEST_PROVIDER_PRESETS = [
  { id: 'minimax', provider: 'minimax', name: 'MiniMax Global', baseUrl: 'https://api.minimax.io', docsUrl: 'https://platform.minimax.io/docs', imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3', models: [{ id: 'image-01', type: 'image' }, { id: 'image-01-live', type: 'image' }, { id: 'MiniMax-Hailuo-2.3', type: 'video' }, { id: 'MiniMax-H3', type: 'video' }] },
  { id: 'metaso', provider: 'metaso', name: '秘塔 AI（Metaso）', baseUrl: 'https://metaso.cn', docsUrl: 'https://metaso.cn/minimax-h3/api-docs', imageModel: 'MiniMax-H3-Image', videoModel: 'MiniMax-H3', models: [{ id: 'MiniMax-H3-Image', type: 'image' }, { id: 'MiniMax-H3', type: 'video' }] },
  { id: 'vidu', provider: 'vidu', name: 'Vidu', baseUrl: 'https://api.vidu.cn', docsUrl: 'https://platform.vidu.cn/docs', imageModel: 'viduq2', videoModel: 'viduq3-pro', models: [{ id: 'viduq2', type: 'image' }, { id: 'viduq3-pro', type: 'video' }] },
  { id: 'google', provider: 'google', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation', imageModel: 'gemini-nano-banana-3', videoModel: 'gemini-omni-1.2-flash', models: [{ id: 'gemini-nano-banana-3', type: 'image' }, { id: 'gemini-omni-1.2-flash', type: 'video' }] },
  { id: 'baidu', provider: 'baidu', name: '百度千帆', baseUrl: 'https://qianfan.baidubce.com', docsUrl: 'https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j', imageModel: 'musesteamer-air-image', videoModel: 'ernie-wizshot-me', models: [{ id: 'musesteamer-air-image', type: 'image' }, { id: 'ernie-wizshot-me', type: 'video', requiresAdvancedInput: true }] },
  { id: 'openai', provider: 'openai', name: 'OpenAI Images', baseUrl: 'https://api.openai.com', docsUrl: 'https://developers.openai.com/api/docs/guides/image-generation', imageModel: 'gpt-image-2.6-flare', videoModel: '', models: [{ id: 'gpt-image-2.6-flare', type: 'image' }] },
  { id: 'siliconflow', provider: 'siliconflow', name: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', docsUrl: 'https://docs.siliconflow.cn/', imageModel: 'Kwai-Kolors/Kolors', videoModel: '', models: [{ id: 'Kwai-Kolors/Kolors', type: 'image' }] },
];

const TEST_PROVIDER_PRESET_BY_ID = new Map(TEST_PROVIDER_PRESETS.map((preset) => [preset.id, preset]));

const TEST_IMAGE_REFERENCES = [{ role: 'reference', type: 'image', max_items: 4 }];
const TEST_VIDEO_REFERENCES = [
  { role: 'reference', type: 'image', max_items: 3 },
  { role: 'first_frame', type: 'image', max_items: 1 },
  { role: 'last_frame', type: 'image', max_items: 1 },
];

function testChannel(id, overrides = {}) {
  const preset = TEST_PROVIDER_PRESET_BY_ID.get(id);
  return {
    id,
    name: preset?.name || id,
    driver: id === 'openai' || id === 'siliconflow' ? 'openai-images' : (preset?.provider || id),
    baseUrl: preset?.baseUrl || '',
    configured: true,
    enabled: true,
    verified: true,
    ...overrides,
  };
}

function testState(channels, overrides = {}) {
  const firstPreset = TEST_PROVIDER_PRESET_BY_ID.get(channels[0]?.id) || TEST_PROVIDER_PRESETS[0];
  return {
    ok: true,
    configured: channels.some((channel) => channel.configured),
    canEditConfig: false,
    defaultWorkspace: '',
    imageModel: firstPreset.imageModel,
    videoModel: firstPreset.videoModel,
    imageChannelId: channels[0]?.id || '',
    videoChannelId: channels[0]?.id || '',
    channels,
    providerPresets: TEST_PROVIDER_PRESETS,
    ...overrides,
  };
}

const emptyMediaPreferences = () => ({ version: 1, image: { lastModelKey: '', byModel: {} }, video: { lastModelKey: '', byModel: {} } });

async function loadClientHarness({ language = 'zh-CN', withLayout = true, withUiWorkspace = true, duplicateImage = false, duplicateOption = false, seed = {}, freshInstall = false, handlers = {}, innerWidth = 0, fakeTimers = false, imageBrowser, mediaPreferences = emptyMediaPreferences() } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="mount"></div></body></html>', {
    url: 'http://127.0.0.1:3080/',
    pretendToBeVisual: true,
  });
  dom.window.document.documentElement.lang = language;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // React DOM is imported before the test DOM exists and enables its legacy input polyfill.
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};

  // 默认进入灵感；多数用例测试图片工作台，故预置已保存的图片模式。freshInstall 用于验证首次打开。
  if (!freshInstall && !('mycreator.active_mode.v1' in seed)) dom.window.localStorage.setItem('mycreator.active_mode.v1', 'image');
  for (const [key, value] of Object.entries(seed)) dom.window.localStorage.setItem(key, value);
  if (innerWidth) Object.defineProperty(dom.window, 'innerWidth', { value: innerWidth, configurable: true });

  const registrations = [];
  const layoutCalls = [];
  const openSessionCalls = [];
  const locales = [];
  const fetchCalls = [];
  dom.window.fetch = async (_url, init) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    fetchCalls.push(body);
    const override = handlers[body.action];
    if (override) {
      const out = typeof override === 'function' ? await override(body, init) : override;
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (body.action === 'state') {
      return new Response(JSON.stringify({
        ok: true,
        configured: true,
        channels: [{ id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', configured: true, enabled: true, verified: true }],
        imageModel: 'image-01',
        videoModel: 'MiniMax-Hailuo-2.3',
        canEditConfig: false,
        providerPresets: TEST_PROVIDER_PRESETS,
        defaultWorkspace: '',
      }), { status: 200 });
    }
    if (body.action === 'models') {
      const cat = body.category || 'image';
      const models = cat === 'video'
        ? [{ id: 'MiniMax-Hailuo-2.3', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'video', parameters: { aspect_ratio: { enum: ['16:9', '9:16'] }, resolution: { enum: ['768P', '1080P'] }, duration: { enum: [6, 10] } }, references: TEST_VIDEO_REFERENCES,
          mediaContract: { provider: 'test-media', status: 'verified', scenes: ['text', 'reference', 'first', 'pair'], carriers: ['public_url', 'data_url', 'bytes'] } }]
        : [{ id: 'image-01', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'image', parameters: { aspect_ratio: { enum: ['1:1', '16:9', '9:16'] }, resolution: { enum: ['1K', '2K'] } }, references: TEST_IMAGE_REFERENCES }];
      if (duplicateImage && cat === 'image') models.push({ ...models[0], channelId: 'second', channelName: 'MiniMax Second' });
      if (duplicateOption && cat === 'image') models.push({ ...models[0] });
      return new Response(JSON.stringify({ ok: true, models }), { status: 200 });
    }
    if (body.action === 'media_preferences' || body.action === 'media_preferences_write') {
      if (body.action === 'media_preferences_write') {
        const { kind, modelKey, select, scene, params } = body;
        const stored = mediaPreferences[kind];
        if (select === true) stored.lastModelKey = modelKey;
        if (params) {
          const entry = stored.byModel[modelKey] ??= { params: {}, scenes: {} };
          if (scene) Object.assign(entry.scenes[scene] ??= {}, params);
          else Object.assign(entry.params, params);
        }
      }
      return new Response(JSON.stringify({ ok: true, preferences: mediaPreferences }), { status: 200 });
    }
    if (body.action === 'inspirations') {
      return new Response(JSON.stringify({ ok: true, catalog: TEST_INSPIRATION_CATALOG }), { status: 200 });
    }
    if (body.action === 'inspiration-library') {
      const library = TEST_INSPIRATION_LIBRARIES[body.libraryId];
      if (!library) return new Response(JSON.stringify({ ok: false, error: { code: 'inspiration-library-not-found', message: 'unknown library' } }), { status: 200 });
      return new Response(JSON.stringify({ ok: true, library }), { status: 200 });
    }
    if (body.action === 'heartbeat') {
      return new Response(JSON.stringify({ ok: true, heartbeat: {}, uiCommand: null }), { status: 200 });
    }
    if (body.action === 'novel_library_templates') return Response.json({ ok: true, templates: listNovelTemplates() });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  let definition;
  const code = await readFile(clientUrl, 'utf8');
  const scheduled = [];
  const fakeSetTimeout = (fn, ms) => {
    scheduled.push({ fn, ms: Number(ms) || 0, cleared: false, used: false });
    return scheduled.length;
  };
  const fakeClearTimeout = (id) => {
    const item = scheduled[Number(id) - 1];
    if (item) item.cleared = true;
  };
  if (fakeTimers) {
    dom.window.setTimeout = fakeSetTimeout;
    dom.window.clearTimeout = fakeClearTimeout;
  }

  const runNextTimer = async (filter = () => true) => {
    const item = scheduled.filter((s) => !s.cleared && !s.used && filter(s)).pop();
    if (!item) return null;
    item.used = true;
    await item.fn();
    return item;
  };

  const sandbox = {
    window: Object.assign(dom.window, { __ModuleLoader__: { load: (def) => { definition = def; } } }),
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    HTMLElement: dom.window.HTMLElement,
    MutationObserver: dom.window.MutationObserver,
    console,
    setTimeout: fakeTimers ? fakeSetTimeout : setTimeout,
    clearTimeout: fakeTimers ? fakeClearTimeout : clearTimeout,
    setInterval,
    clearInterval,
    URL,
    Blob,
    crypto: globalThis.crypto,
    TextEncoder,
    TextDecoder,
    FileReader: dom.window.FileReader,
    fetch: dom.window.fetch,
    Response,
    Request,
    AbortController: dom.window.AbortController,
    AbortSignal: dom.window.AbortSignal,
    ...imageBrowser,
  };
  vm.runInNewContext(code, sandbox, { filename: 'lib/client.js' });

  const jsxRuntime = await import('react/jsx-runtime');
  const reactDom = await import('react-dom');
  const plugin = definition.factory((mod) => {
    if (mod === 'react') return React;
    if (mod === 'react/jsx-runtime') return jsxRuntime;
    if (mod === 'react-dom') return reactDom;
    throw new Error(`Unexpected external module: ${mod}`);
  });

  const layout = withLayout ? {
    selectPanel: (id) => layoutCalls.push(id),
    panelInfo: { getSnapshot: () => ({ activePanelId: 'mycreator' }) },
  } : undefined;

  const ctx = {
    get(name) {
      if (name === 'layout') return layout;
      if (name === 'locale') {
        return {
          register(ns, langs) { locales.push({ ns, keys: Object.keys(langs) }); },
          bind: () => (key) => key,
        };
      }
      if (name === 'uiWorkspace') {
        return withUiWorkspace ? { openSession: (id) => openSessionCalls.push(id) } : undefined;
      }
      return undefined;
    },
    effect(fn) {
      return fn();
    },
    slots: {
      inject: (_slot, cb) => cb(),
      register: (options, Component) => {
        registrations.push({ options, Component });
        return () => {};
      },
    },
  };

  plugin.apply(ctx);
  return { dom, definition, plugin, registrations, layoutCalls, openSessionCalls, locales, fetchCalls, scheduled, runNextTimer };
}

test('Client registers main, sidebar.panellist, locale, and all toolviews cleanly', async (t) => {
  const h = await loadClientHarness();
  t.after(() => h.dom.window.close());

  assert.equal(h.definition.id, 'dsh-mycreator-plugin');
  const main = h.registrations.find((r) => r.options.name === 'main');
  const sidebar = h.registrations.find((r) => r.options.name === 'sidebar.panellist');
  const toolviews = h.registrations.filter((r) => r.options.name === 'tool.call.toolview').map((r) => r.options.key);

  assert.equal(main.options.key, 'mycreator');
  assert.equal(sidebar.options.id, 'mycreator');
  assert.equal(typeof sidebar.options.label, 'function');
  assert.deepEqual(toolviews.sort(), [
    'mycreator_close', 'mycreator_image', 'mycreator_open', 'mycreator_project', 'mycreator_task', 'mycreator_video',
  ]);
});

test('Workbench renders 5 modes (inspiration/image/video/novel/game), uses custom JimengSelect (no native <select>), has no Agent drawer, and returns to chat', async (t) => {
  const h = await loadClientHarness({ seed: { [MODE_VISIBILITY_KEY]: JSON.stringify(ALL_MODES_VISIBILITY) } });
  t.after(() => h.dom.window.close());

  const main = h.registrations.find((r) => r.options.name === 'main');
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(main.Component, {}));
  });

  const modeButtons = [...container.querySelectorAll('.mc-mode-pill')];
  assert.equal(modeButtons.length, 5, 'only 5 creator modes (灵感/图片/视频/小说/游戏) must render');
  const modeTexts = modeButtons.map((b) => b.textContent);
  assert.equal(modeTexts.some((txt) => txt.includes('短剧') || txt.includes('解说')), false, 'drama and recap must be completely removed');

  // Verify ZERO native <select> elements exist
  assert.equal(container.querySelectorAll('select').length, 0, 'native <select> elements must be replaced by JimengSelect');
  assert.ok(container.querySelectorAll('.mc-select-trigger').length >= 4, 'JimengSelect triggers must be rendered');

  // Open a JimengSelect popover menu
  const ratioTrigger = container.querySelector('.mc-select-trigger[aria-label*="比例"]');
  assert.ok(ratioTrigger, 'ratio JimengSelect trigger should exist');
  await act(async () => {
    ratioTrigger.click();
  });
  assert.ok(container.querySelector('.mc-popover'), 'JimengSelect popover should open');

  assert.equal(container.querySelector('.mc-drawer'), null, 'Agent drawer must be removed');
  assert.equal(container.querySelector('.mc-mirror'), null, 'conversation mirror must be removed');
  assert.equal(
    [...container.querySelectorAll('button')].some((b) => b.textContent?.includes('DeepSeek 协作')),
    false,
    'DeepSeek collaboration entry must be removed',
  );

  const backBtn = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('返回对话'));
  assert.ok(backBtn, 'returnToChat button should exist');
  await act(async () => {
    backBtn.click();
  });
  assert.deepEqual(h.layoutCalls, [null], '返回对话 must call ctx.layout.selectPanel(null)');

  await act(async () => { root.unmount(); });
});

async function mountWorkbench(t, options = {}) {
  const { allModes = true, ...rest } = options;
  const seed = {
    ...(allModes ? { [MODE_VISIBILITY_KEY]: JSON.stringify(ALL_MODES_VISIBILITY) } : {}),
    ...(rest.seed || {}),
  };
  const h = await loadClientHarness({ ...rest, seed });
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    h.dom.window.close();
  });
  const main = h.registrations.find((r) => r.options.name === 'main');
  const sessionRows = options?.sessionRows || [];
  const sessionProps = sessionRows.length > 0 ? {
    useSessions: (selector) => selector({
      byId: Object.fromEntries(sessionRows.map((session) => [session.id, session])),
    }),
  } : {};
  if (options.workspaceState) sessionProps.useWorkspaces = (selector) => selector(options.workspaceState);
  const render = () => act(async () => root.render(React.createElement(main.Component, sessionProps)));
  await render();
  const remount = async () => {
    await act(async () => root.render(null));
    await render();
  };
  return { ...h, container, remount };
}

test('默认展示灵感、图片和视频且默认进入灵感，外观开关缺省为关闭', async (t) => {
  const { container } = await mountWorkbench(t, { allModes: false, freshInstall: true });
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频']);
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelector('input[aria-label="显示游戏"]').checked, false);
  assert.equal(dialog.querySelector('input[aria-label="显示小说"]').checked, false);
});

test('已保存的图片或视频模式原样恢复，顺序调整不改变选中项', async (t) => {
  for (const [saved, label] of [['image', '图片'], ['video', '视频']]) {
    const { container } = await mountWorkbench(t, { allModes: false, seed: { 'mycreator.active_mode.v1': saved } });
    await flush();
    assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频']);
    assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, label);
  }
});

test('损坏的模式偏好回退双关闭，已保存的隐藏模式回退灵感', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: {
      [MODE_VISIBILITY_KEY]: '{broken',
      'mycreator.active_mode.v1': 'novel',
    },
  });
  await flush();
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频']);
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');
});

test('游戏和小说开关独立持久化，关闭当前模式立即回退且不保存渠道', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, { allModes: false });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const gameToggle = dialog.querySelector('input[aria-label="显示游戏"]');
  const novelToggle = dialog.querySelector('input[aria-label="显示小说"]');
  await click(gameToggle);
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(MODE_VISIBILITY_KEY)), { game: true, novel: false });
  assert.equal(novelToggle.checked, false);
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频', '游戏']);
  assert.equal(fetchCalls.some((body) => body.action === 'config'), false);

  await click([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '游戏'));
  const savedVisibility = dom.window.localStorage.getItem(MODE_VISIBILITY_KEY);
  const reloaded = await mountWorkbench(t, {
    allModes: false,
    seed: {
      [MODE_VISIBILITY_KEY]: savedVisibility,
      'mycreator.active_mode.v1': 'game',
    },
  });
  assert.deepEqual([...reloaded.container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频', '游戏']);
  assert.equal(reloaded.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '游戏');

  await click(reloaded.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(reloaded.container.querySelector('[role="dialog"] input[aria-label="显示游戏"]'));
  await flush();
  assert.deepEqual([...reloaded.container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频']);
  assert.equal(reloaded.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(reloaded.dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');
});

test('交接快照中的隐藏小说模式回退图片且不覆盖游戏工作区', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: {
      'mycreator.active_workspace.v1': '/tmp/game',
      'mycreator.handoff.v1': JSON.stringify({ mode: 'novel', workspace: '/tmp/hidden-novel', sessionId: 'session-hidden' }),
    },
  });
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_workspace.v1'), '/tmp/game');
  assert.equal(fetchCalls.some((body) => body.action.startsWith('novel_') || body.workspace === '/tmp/hidden-novel'), false);
});

test('外部打开命令指向隐藏模式时回退灵感', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    handlers: {
      heartbeat: () => ({
        ok: true,
        heartbeat: {},
        uiCommand: { action: 'open', mode: 'game', seq: 1 },
      }),
    },
  });
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(container.querySelector('.mc-workspace-bar'), null);
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');
});

async function loadJimengSelectComponent() {
  const result = await bundleSource({
    absWorkingDir: new URL('..', import.meta.url).pathname,
    entryPoints: ['src/client/ui/JimengSelect.tsx'],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom'],
  });
  const module = { exports: {} };
  const jsxRuntime = await import('react/jsx-runtime');
  const reactDom = await import('react-dom');
  vm.runInNewContext(result.outputFiles[0].text, {
    module,
    exports: module.exports,
    require: (id) => id === 'react' ? React : id === 'react/jsx-runtime' ? jsxRuntime : reactDom,
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    Node: globalThis.Node,
    HTMLElement: globalThis.HTMLElement,
    MutationObserver: globalThis.MutationObserver,
    process,
    console,
  });
  return module.exports.JimengSelect;
}

const click = (node) => act(async () => node.click());
const createTemplateGame = async (container) => {
  const open = [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('新建小游戏项目'));
  assert.ok(open, '应存在新建小游戏入口');
  await click(open);
  const create = [...container.querySelectorAll('.mc-modal-foot button')].find((button) => button.textContent?.includes('仅创建模板项目'));
  assert.ok(create, '新建弹窗应提供模板创建动作');
  await click(create);
};

for (const scenario of ['scroll', 'escape']) {
  test(`Settings handles ${scenario} with focus in its content`, async (t) => {
    const { container, dom } = await mountWorkbench(t);
    const trigger = container.querySelector('button[aria-label="渠道与控制台设置"]');
    trigger.focus();
    await click(trigger);
    const dialog = container.querySelector('[role="dialog"]');
    assert.ok(dialog);
    if (scenario === 'scroll') {
      const select = dialog.querySelector('.mc-settings-channels .mc-select-trigger');
      await click(select);
      await act(async () => dialog.querySelector('.mc-modal-body').dispatchEvent(new dom.window.Event('scroll')));
      assert.equal(select.getAttribute('aria-expanded'), 'true');
      const popover = container.querySelector('.mc-popover');
      assert.ok(popover);
      assert.equal(dialog.contains(popover), false);
    } else {
      dialog.querySelector('button').focus();
      await act(async () => dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      assert.equal(container.querySelector('[role="dialog"]'), null);
      assert.equal(dom.window.document.activeElement, trigger);
    }
  });
}

test('Same model ID from two channels can be selected independently', async (t) => {
  const { container } = await mountWorkbench(t, { duplicateImage: true });
  const select = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  await click(select);
  assert.match(container.querySelector('.mc-popover').textContent, /MiniMax Second/);
  const items = container.querySelectorAll('.mc-popover-item');
  assert.equal(items.length, 2);
  await click(items[1]);
  await click(select);
  assert.equal(container.querySelectorAll('.mc-popover-item')[1].getAttribute('aria-checked'), 'true');
  assert.equal(container.querySelectorAll('.mc-popover-item')[0].getAttribute('aria-checked'), 'false');
});

test('Selector deduplicates values and keeps checked state deterministic', async (t) => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  t.after(() => { console.warn = originalWarn; });
  const { container } = await mountWorkbench(t, { duplicateOption: true });
  const select = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  await click(select);
  const items = container.querySelectorAll('.mc-popover-item');
  assert.equal(items.length, 1);
  assert.equal(items[0].getAttribute('aria-checked'), 'true');
  assert.equal(warnings.filter((message) => message.includes('duplicate option value')).length, 1);
});

test('Selector renders an unknown value without marking another option checked', async (t) => {
  const dom = new JSDOM('<div id="mount"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const JimengSelect = await loadJimengSelectComponent();
  const container = dom.window.document.getElementById('mount');
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  await act(async () => root.render(React.createElement(JimengSelect, {
    value: 'missing', options: [{ value: 'known', label: 'Known' }], onChange: () => {}, ariaLabel: '测试未知值',
  })));
  const trigger = container.querySelector('.mc-select-trigger');
  assert.equal(trigger.title, 'missing');
  assert.ok(trigger.classList.contains('mc-select-trigger--unknown'));
  await click(trigger);
  assert.equal(container.querySelector('.mc-popover-item').getAttribute('aria-checked'), 'false');
});

test('Selector popover flips upward and stays within dialog bounds', async (t) => {
  const { container } = await mountWorkbench(t, { innerWidth: 400 });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const select = dialog.querySelector('.mc-settings-channels .mc-select-trigger');
  dialog.getBoundingClientRect = () => ({ left: 0, right: 400, top: 0, bottom: 500, width: 400, height: 500 });
  select.getBoundingClientRect = () => ({ left: 390, right: 490, top: 460, bottom: 490, width: 100, height: 30 });
  await click(select);
  const popover = container.querySelector('.mc-popover');
  const left = Number.parseFloat(popover.style.left);
  const width = Number.parseFloat(popover.style.width);
  assert.ok(left >= 12);
  assert.ok(left + width <= 388);
  assert.ok(popover.style.bottom, '下方空间不足时应向上展开');
});

test('Light shell separates control outlines from decorative borders', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const light = css.match(/body:not\(\[data-ds-dark-theme\]\) \.mc-root\s*\{([^}]+)\}/)?.[1];
  assert.ok(light, '浅色外壳块必须定义控件调色板');
  const luminance = (hex) => hex.match(/../g).map((pair) => parseInt(pair, 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const name of ['border', 'focus']) {
    const color = light.match(new RegExp(`--mc-control-${name}:.*#([0-9a-f]{6})`))?.[1];
    assert.ok(color);
    for (const bg of ['ffffff', 'f6f7fb', 'eef1f6', 'e8ecf3']) {
      assert.ok((luminance(bg) + 0.05) / (luminance(color) + 0.05) >= 3, `${name} on #${bg}`);
    }
  }
  const rule = css.match(/:is\(\.mc-input,[^{}]+\)\s*\{[^{}]*border:\s*1px solid var\(--mc-control-border\)/)?.[0];
  assert.ok(rule);
  for (const selector of ['.mc-input', '.mc-select-trigger', '.mc-popover-search']) assert.ok(rule.includes(selector), selector);
  assert.equal(rule.includes('.mc-btn'), false, '按钮不得再由批量规则添加装饰边框');
  assert.equal(rule.includes('.mc-textarea'), false, '主提示词输入框不得再叠加控件边框');
  assert.match(css, /\.mc-textarea:focus, \.mc-textarea:focus-visible\s*\{[^}]*outline:\s*none/);
  assert.match(css, /--mc-border: var\(--dsw-alias-border-l2, #dde3ec\)/);
  assert.match(css, /:focus-visible[^{}]*\{[^{}]*outline: 2px solid var\(--mc-control-focus\)/);
});

test('Theme tokens cover dark shell, light skin, media surfaces and gradient title', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /body\[data-ds-dark-theme\] \.mc-root\s*\{/);
  assert.match(css, /body:not\(\[data-ds-dark-theme\]\) \.mc-root\s*\{/);
  assert.equal(/data-mc-scheme/.test(css), false, '样式表不保留外观覆盖规则');
  assert.match(css, /\.mc-root\s*\{[^}]*color-scheme: light dark/);
  for (const name of ['bg', 'surface', 'popover-bg', 'text', 'media-bg', 'stage-bg', 'editor-bg', 'mask', 'shadow-1', 'shadow-2', 'aurora-1', 'aurora-2', 'badge-bg', 'control-border', 'control-focus']) {
    const declarations = [...css.matchAll(new RegExp(`--mc-${name}:\\s*([^;]+);`, 'g'))].map((match) => match[1]);
    assert.ok(declarations.length >= 2, `${name} 应在深浅主题中定义`);
    for (const value of declarations) assert.match(value, /--dsw-alias-/, `${name} 必须引用 DSH token`);
  }
  // 深色次要文字：主题别名在深色下要么过亮（secondary/tertiary）要么过暗（caption/dimmed），
  // 达不到"对表面 ≥ 4.5:1 且与主文字 ≥ 3:1"的要求，因此深色块使用字面量，浅色块仍引用别名。
  assert.match(css, /--mc-muted:\s*#8a8f96;/);
  assert.match(css, /--mc-muted:\s*var\(--dsw-alias-label-secondary,\s*#5a6678\);/);
  const hero = css.match(/\.mc-hero h1\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(hero, /-webkit-text-fill-color: transparent/);
  assert.equal(/(^|;)\s*color:\s*(?!var\()/m.test(hero), false);
  const lightbox = css.match(/\.mc-lightbox-media\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(lightbox, /var\(--mc-media-bg\)/, '灯箱必须使用主题媒体变量');
  const editor = css.match(/\.mc-editor\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(editor, /var\(--mc-input-bg\)/, '编辑器必须使用统一输入底色');
  assert.match(css, /\.mc-slot-thumb\s*\{[^}]*var\(--mc-hover\)/);
});

test('外观复选框使用主题自绘且不出现原生黑色绘制', async (t) => {
  const { container } = await mountWorkbench(t, { allModes: false });
  const css = container.querySelector('style[data-plugin]').textContent;
  const inputRule = css.match(/\.mc-toggle-row input\[type="checkbox"\]\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(inputRule, /appearance:\s*none/);
  assert.equal(/accent-color/.test(inputRule), false, '外观开关不得依赖浏览器默认 accent-color');
  const checkRule = css.match(/\.mc-toggle-check\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(checkRule, /var\(--mc-input-bg\)/);
  assert.match(checkRule, /var\(--mc-input-border\)/);
  assert.match(css, /\.mc-toggle-row input\[type="checkbox"\]:checked \+ \.mc-toggle-check\s*\{[^}]*var\(--mc-control-focus\)/);
  assert.match(css, /\.mc-toggle-row input\[type="checkbox"\]:focus-visible \+ \.mc-toggle-check\s*\{[^}]*var\(--mc-focus\)/);

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelectorAll('.mc-settings-modes .mc-toggle-check').length, 2);
  const input = dialog.querySelector('input[aria-label="显示游戏"]');
  await click(input);
  assert.equal(input.checked, true);
});

test('Selector popover escapes backdrop-filter ancestors', async (t) => {
  const { container } = await mountWorkbench(t);
  await click(container.querySelector('.mc-composer-bar [aria-label="清晰度"]'));
  const popover = container.querySelector('.mc-popover');
  assert.ok(popover);
  assert.equal(container.querySelector('.mc-composer').contains(popover), false, 'composer must not be the containing block');
  assert.ok(container.querySelector('.mc-root').contains(popover), 'popover stays inside the theme root');

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(container.querySelector('.mc-settings-channels .mc-select-trigger'));
  const modal = container.querySelector('[role="dialog"]');
  const settingsPopover = container.querySelector('.mc-popover');
  assert.equal(modal.contains(settingsPopover), false, 'modal must not clip the popover');
  assert.ok(container.querySelector('.mc-root').contains(settingsPopover));
});

test('A non-searchable selector confirms the keyboard-highlighted option', async (t) => {
  const { container, dom } = await mountWorkbench(t);
  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  const select = container.querySelector('.mc-composer-bar [aria-label="清晰度"]');
  await click(select);
  const press = (key) => act(async () => dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
  await press('End');
  await press('Enter');
  assert.equal(select.getAttribute('aria-expanded'), 'false');
  assert.equal(select.querySelector('.mc-select-value').textContent, '1080P');
  assert.equal(dom.window.document.activeElement, select);
});

test('模型选择器按服务商分组，默认展开并可折叠、搜索与键盘操作', async (t) => {
  const imageModels = [
    { id: 'image-01', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } },
    { id: 'image-02', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } },
    { id: 'metaso-image-01', channelId: 'metaso', channelName: '秘塔 AI（Metaso）', driver: 'metaso', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } },
    { id: 'gpt-image-test', channelId: 'openai', channelName: 'OpenAI Images', driver: 'openai-images', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } },
  ];
  const videoModels = [
    { id: 'MiniMax-H3', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'video', parameters: { aspect_ratio: { enum: ['adaptive', '16:9'], default: 'adaptive' }, resolution: { enum: ['768P', '1080P'], default: '768P' }, duration: { enum: [6], default: 6 } } },
    { id: 'metaso-video', channelId: 'metaso', channelName: '秘塔 AI（Metaso）', driver: 'metaso', type: 'video', parameters: { aspect_ratio: { enum: ['16:9'], default: '16:9' }, resolution: { enum: ['768P'], default: '768P' }, duration: { enum: [6], default: 6 } } },
  ];
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      models: (body) => ({ ok: true, models: body.category === 'video' ? videoModels : imageModels }),
    },
  });
  await flush();
  const trigger = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  const valueText = () => trigger.querySelector('.mc-select-value').textContent;
  const popover = () => container.querySelector('.mc-popover');
  const headers = () => [...container.querySelectorAll('.mc-popover-head--collapsible')];
  const headerLabels = () => headers().map((node) => node.textContent.trim());
  const itemLabels = () => [...container.querySelectorAll('.mc-popover-item')]
    .map((node) => node.querySelector('.mc-popover-item-text > span')?.textContent);
  const selectedValue = valueText();

  await click(trigger);
  assert.ok(popover());
  assert.deepEqual(headerLabels(), ['MiniMax', '秘塔 AI（Metaso）', 'OpenAI Images']);
  assert.deepEqual(itemLabels(), ['image-01', 'image-02', 'metaso-image-01', 'gpt-image-test']);
  assert.equal(headers().every((node) => node.getAttribute('aria-expanded') === 'true'), true);
  assert.equal(container.querySelectorAll('.mc-popover-head-chevron').length, 3);
  assert.ok(dom.window.document.getElementById(headers()[0].getAttribute('aria-controls')));

  await click(headers()[0]);
  assert.deepEqual(headerLabels(), ['MiniMax', '秘塔 AI（Metaso）', 'OpenAI Images']);
  assert.deepEqual(itemLabels(), ['metaso-image-01', 'gpt-image-test']);
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'false');
  assert.equal(valueText(), selectedValue);
  assert.ok(popover(), '折叠分组不得关闭弹层');

  await click(headers()[0]);
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'true');
  assert.equal(itemLabels().length, 4);

  const search = container.querySelector('.mc-popover-search input');
  await act(async () => { setInputValue(dom, search, 'image-02'); });
  assert.deepEqual(headerLabels(), ['MiniMax']);
  assert.deepEqual(itemLabels(), ['image-02']);
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'true');
  await act(async () => { setInputValue(dom, search, 'Metaso'); });
  assert.deepEqual(headerLabels(), ['秘塔 AI（Metaso）']);
  assert.deepEqual(itemLabels(), ['metaso-image-01']);
  await act(async () => { setInputValue(dom, search, ''); });
  assert.deepEqual(headerLabels(), ['MiniMax', '秘塔 AI（Metaso）', 'OpenAI Images']);
  assert.equal(itemLabels().length, 4);
  assert.equal(headers().every((node) => node.getAttribute('aria-expanded') === 'true'), true);
  assert.equal(valueText(), selectedValue);

  const press = (key) => act(async () => {
    const target = dom.window.document.activeElement || dom.window.document.body;
    target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  await press('Home');
  await press('Enter');
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'false');
  assert.equal(valueText(), selectedValue);
  assert.ok(popover());
  await press('Enter');
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'true');
  await press('End');
  await press('Enter');
  assert.equal(popover(), null);
  assert.equal(valueText(), 'gpt-image-test');

  await click(trigger);
  assert.equal(headers().every((node) => node.getAttribute('aria-expanded') === 'true'), true);
  await click(headers()[0]);
  assert.equal(headers()[0].getAttribute('aria-expanded'), 'false');
  await click(trigger);
  await click(trigger);
  assert.equal(headers().every((node) => node.getAttribute('aria-expanded') === 'true'), true);
  await click(trigger);

  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  await flush();
  const videoTrigger = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  await click(videoTrigger);
  assert.deepEqual(headerLabels(), ['MiniMax', '秘塔 AI（Metaso）']);
  assert.deepEqual(itemLabels(), ['MiniMax-H3', 'metaso-video']);
  assert.equal(itemLabels().includes('gpt-image-test'), false);
});

test('缺失渠道名时模型分组使用本地化未命名服务商标识', async (t) => {
  const models = [{ id: 'mystery-image', channelId: 'mystery', driver: 'custom', type: 'image', parameters: {} }];
  const makeHandlers = () => ({
    models: (body) => ({ ok: true, models: body.category === 'image' ? models : [] }),
  });
  const zh = await mountWorkbench(t, { handlers: makeHandlers() });
  await flush();
  await click(zh.container.querySelector('.mc-composer-bar [aria-label="模型"]'));
  assert.deepEqual(
    [...zh.container.querySelectorAll('.mc-popover-head--collapsible')].map((node) => node.textContent.trim()),
    ['未命名服务商'],
  );
  assert.equal(zh.container.querySelector('.mc-popover').textContent.includes('Default'), false);

  const en = await mountWorkbench(t, { language: 'en-US', handlers: makeHandlers() });
  await flush();
  await click(en.container.querySelector('.mc-composer-bar [aria-label="Model"]'));
  assert.deepEqual(
    [...en.container.querySelectorAll('.mc-popover-head--collapsible')].map((node) => node.textContent.trim()),
    ['Unnamed provider'],
  );
});

test('Settings wraps Tab and keeps the dialog open when Escape dismisses a selector', async (t) => {
  const { container, dom } = await mountWorkbench(t);
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const first = dialog.querySelector('button');
  const last = dialog.querySelector('button[type="submit"]');
  const press = (key, shiftKey = false) => act(async () => dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })));
  await click(dialog.querySelector('.mc-settings-channels .mc-select-trigger'));
  await press('Escape');
  assert.ok(container.contains(dialog));
  assert.equal(dialog.querySelector('.mc-popover'), null);
  first.focus();
  await press('Tab', true);
  assert.equal(dom.window.document.activeElement, last);
  await press('Tab');
  assert.equal(dom.window.document.activeElement, first);
});

test('Video resolution displays and selects a capability option', async (t) => {
  const { container } = await mountWorkbench(t);
  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  const select = container.querySelector('.mc-composer-bar [aria-label="清晰度"]');
  assert.equal(select.querySelector('.mc-select-value').textContent, '768P');
  await click(select);
  const options = [...container.querySelectorAll('.mc-popover-item')];
  assert.deepEqual(options.map((node) => node.textContent.trim()), ['768P', '1080P']);
  await click(options[1]);
  assert.equal(select.querySelector('.mc-select-value').textContent, '1080P');
});

test('Video enum submission preserves lowercase capability literals', async (t) => {
  const requests = [];
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      models: (body) => ({
        ok: true,
        models: body.category === 'video' ? [{ id: 'lowercase-video', channelId: 'minimax', driver: 'minimax', type: 'video', parameters: { resolution: { enum: ['720p', '1080p'], default: '720p' }, duration: { enum: [6] } } }] : [],
      }),
      prepare: (body) => { requests.push(body); return { ok: true, submission: { id: body.submissionId } }; },
      generate: (body) => ({ ok: true, submission: { id: body.submissionId, state: 'accepted', task: { id: 'lowercase-1', status: 'queued', artifacts: [] } } }),
    },
  });
  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  const select = container.querySelector('.mc-composer-bar [aria-label="清晰度"]');
  await click(select);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent === '1080p'));
  assert.equal(select.querySelector('.mc-select-value').textContent, '1080p');
  const textarea = container.querySelector('.mc-textarea');
  await act(async () => { setInputValue(dom, textarea, 'test lowercase'); });
  await click(container.querySelector('.mc-send-circle'));
  await flush();
  assert.ok(requests.length > 0);
  assert.equal(requests[0].snapshot.params.resolution, '1080p');
});

test('Media draft displays fixed model options read-only and falls back when the model disappears', async (t) => {
  const first = { id: 'image-01', channelId: 'minimax', driver: 'minimax', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } };
  const alternate = { ...first, id: 'image-alternate', parameters: { resolution: { enum: ['4K'], default: '4K' } } };
  let available = [first, alternate];
  let currentState = {
    ok: true, configured: true, canEditConfig: false, defaultWorkspace: '', imageModel: 'image-01', videoModel: '',
    channels: [{ id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimax.io', configured: true, enabled: true, verified: true }],
  };
  const mounted = await mountWorkbench(t, {
    handlers: {
      state: () => currentState,
      models: (body) => ({ ok: true, models: body.category === 'image' ? available : [] }),
      generate: acceptedMediaFixture,
      config: () => {
        available = [first];
        currentState = { ...currentState, imageModel: 'image-01' };
        return currentState;
      },
    },
  });
  const { container, fetchCalls } = mounted;
  const modelSelect = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  await click(modelSelect);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('image-alternate')));
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="清晰度"]'), null, '固定清晰度不是下拉选项');
  assert.ok([...container.querySelectorAll('.mc-composer-bar span.mc-select-trigger')].some((node) => node.textContent === '4K'), '固定清晰度 4K 显示为只读值');
  const [fixed] = await mediaSnapshot(mounted, '使用模型固定清晰度');
  assert.deepEqual([fixed.model, fixed.params.resolution], ['image-alternate', '4K']);
  const preferenceWrites = fetchCalls.filter((body) => body.action === 'media_preferences_write').length;
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click([...container.querySelectorAll('[role="dialog"] button')].find((node) => node.textContent === '保存渠道与模型'));
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="模型"] .mc-select-value').textContent, 'image-01');
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="清晰度"] .mc-select-value').textContent, '2K');
  const notices = [...container.querySelectorAll('.mc-composer [role="status"]')].map((notice) => notice.textContent);
  assert.ok(notices.some((text) => /模型.*(?:不可用|切换)/.test(text)), '自动回退必须有可读状态提示');
  const [fallback] = await mediaSnapshot(mounted, '回退后生成');
  assert.deepEqual([fallback.model, fallback.params.resolution], ['image-01', '2K']);
  assert.equal(fetchCalls.filter((body) => body.action === 'media_preferences_write').length, preferenceWrites, '自动回退未覆盖最近模型');
});

function mediaPreferenceCatalog() {
  const image = {
    id: 'same-image', type: 'image', driver: 'test-media', references: [],
    parameters: { aspect_ratio: { enum: ['1:1', '16:9', '9:16'], default: '1:1' }, resolution: { enum: ['1K', '2K'], default: '1K' } },
  };
  const video = {
    id: 'same-video', type: 'video', driver: 'test-media', references: [],
    parameters: {
      aspect_ratio: { enum: ['16:9', '9:16'], default: '16:9' },
      resolution: { enum: ['720P', '1080P'], default: '720P' },
      duration: { enum: [5, 8], default: 5 },
      generate_audio: { default: true },
    },
  };
  return {
    image: [
      { ...image, channelId: 'first', channelName: 'First provider' },
      { ...image, channelId: 'second', channelName: 'Second provider' },
      { ...image, id: 'fallback-image', channelId: 'first', channelName: 'First provider' },
    ],
    video: [
      { ...video, channelId: 'first', channelName: 'First provider' },
      { ...video, channelId: 'second', channelName: 'Second provider' },
    ],
  };
}

const mediaPreferenceState = () => testState([testChannel('first'), testChannel('second')], {
  imageModel: 'fallback-image', videoModel: 'same-video', imageChannelId: 'first', videoChannelId: 'first',
});

const acceptedMediaFixture = (body) => ({ ok: true, submission: { id: body.submissionId, state: 'accepted', task: { id: `task-${body.submissionId}`, status: 'succeeded', artifacts: [] } } });

async function chooseComposerOption(mounted, label, optionText, group) {
  const trigger = mounted.container.querySelector(`.mc-composer-bar [aria-label="${label}"]`);
  assert.ok(trigger, `缺少 ${label} 选择器`);
  await click(trigger);
  const option = [...mounted.container.querySelectorAll('.mc-popover-item')].find((node) => (
    node.querySelector('.mc-popover-item-text > span')?.textContent === optionText
    && (!group || node.closest('.mc-popover-group')?.querySelector('.mc-popover-head')?.textContent.trim() === group)
  ));
  assert.ok(option, `${label} 未显示 ${group ? `${group} / ` : ''}${optionText}`);
  await click(option);
}

async function mediaSnapshot(mounted, prompt, expectedCount = 1) {
  await act(async () => setInputValue(mounted.dom, mounted.container.querySelector('.mc-composer .mc-textarea'), prompt));
  const trigger = mounted.container.querySelector('.mc-send-circle');
  assert.ok(trigger && !trigger.disabled, '合法草稿可提交');
  await click(trigger);
  await flush();
  const prepared = mounted.fetchCalls.filter((body) => body.action === 'prepare' && body.snapshot.prompt === prompt);
  assert.equal(prepared.length, expectedCount, '提交次数与工作台张数一致');
  assert.equal(new Set(prepared.map((body) => body.submissionId)).size, expectedCount, '每次准备都有独立 ID');
  return prepared.map((body) => body.snapshot);
}

test('媒体参数偏好：图片和视频跨刷新分别恢复且生成使用恢复值', async (t) => {
  const catalog = mediaPreferenceCatalog();
  const mediaPreferences = emptyMediaPreferences();
  const handlers = {
    state: mediaPreferenceState,
    models: (body) => ({ ok: true, models: catalog[body.category] }),
    generate: acceptedMediaFixture,
  };
  const first = await mountWorkbench(t, { handlers, mediaPreferences });
  await chooseComposerOption(first, '模型', 'same-image', 'Second provider');
  await chooseComposerOption(first, '比例', '9:16');
  await chooseComposerOption(first, '清晰度', '2K');
  await chooseComposerOption(first, '张数', '2 张');
  await click(btnByText(first.container, '视频'));
  await chooseComposerOption(first, '模型', 'same-video', 'Second provider');
  await chooseComposerOption(first, '比例', '9:16');
  await chooseComposerOption(first, '清晰度', '1080P');
  await chooseComposerOption(first, '时长', '8秒');
  await click(btnByText(first.container.querySelector('.mc-composer-bar'), '开启配音'));
  await flush();
  assert.equal(first.fetchCalls.some((body) => ['prepare', 'generate', 'config'].includes(body.action)), false);

  // 第二个 JSDOM 使用全新的页面存储，仅复用 Profile 对应的 Host 偏好。
  const reopened = await mountWorkbench(t, { handlers, mediaPreferences });
  const images = await mediaSnapshot(reopened, '刷新后图片生成', 2);
  for (const snapshot of images) {
    assert.equal(snapshot.channelId, 'second');
    assert.equal(snapshot.model, 'same-image');
    assert.equal(snapshot.params.aspect_ratio, '9:16');
    assert.equal(snapshot.params.resolution, '2K');
    assert.equal(snapshot.params.n, 1, '张数不作为单次厂商 n 发送');
  }
  await click(btnByText(reopened.container, '视频'));
  const [video] = await mediaSnapshot(reopened, '刷新后视频生成');
  assert.equal(video.channelId, 'second');
  assert.equal(video.model, 'same-video');
  assert.equal(video.params.aspect_ratio, '9:16');
  assert.equal(video.params.resolution, '1080P');
  assert.equal(video.params.duration, 8);
  assert.equal(video.params.generateAudio, false);
  assert.equal(reopened.fetchCalls.some((body) => ['config', 'media_preferences_write'].includes(body.action)), false, '恢复默认和提交不自动储存偏好');
});

test('媒体参数偏好：切回同名模型仍用原渠道的比例与清晰度', async (t) => {
  const catalog = mediaPreferenceCatalog();
  const mounted = await mountWorkbench(t, {
    handlers: { state: mediaPreferenceState, models: (body) => ({ ok: true, models: catalog[body.category] }), generate: acceptedMediaFixture },
  });
  await chooseComposerOption(mounted, '模型', 'same-image', 'First provider');
  await chooseComposerOption(mounted, '比例', '16:9');
  await chooseComposerOption(mounted, '清晰度', '2K');
  await chooseComposerOption(mounted, '模型', 'same-image', 'Second provider');
  await chooseComposerOption(mounted, '比例', '9:16');
  const [second] = await mediaSnapshot(mounted, '渠道二参数');
  assert.deepEqual([second.channelId, second.model, second.params.aspect_ratio, second.params.resolution], ['second', 'same-image', '9:16', '1K']);

  await chooseComposerOption(mounted, '模型', 'same-image', 'First provider');
  const [restored] = await mediaSnapshot(mounted, '切回渠道一');
  assert.deepEqual([restored.channelId, restored.model, restored.params.aspect_ratio, restored.params.resolution], ['first', 'same-image', '16:9', '2K']);
});

test('媒体参数偏好：一次保存失败后先重放原模型选择才保存后一项参数', async (t) => {
  const catalog = mediaPreferenceCatalog();
  const accepted = [];
  let failOnce = true;
  const mounted = await mountWorkbench(t, { handlers: {
    state: mediaPreferenceState,
    models: (body) => ({ ok: true, models: catalog[body.category] }),
    media_preferences_write: (patch) => {
      if (failOnce) { failOnce = false; return { ok: false, error: { code: 'media_preferences_unavailable', message: 'offline' } }; }
      accepted.push(patch);
      return { ok: true };
    },
  } });
  await chooseComposerOption(mounted, '模型', 'same-image', 'Second provider');
  await flush();
  assert.match(mounted.container.querySelector('.mc-composer').textContent, /媒体偏好未能读取或保存/);
  await chooseComposerOption(mounted, '比例', '9:16');
  await flush();
  assert.equal(accepted[0]?.modelKey, 'second::same-image');
  assert.equal(accepted[0]?.select, true);
  assert.equal(accepted[1]?.params?.aspectRatio, '9:16');
  assert.doesNotMatch(mounted.container.querySelector('.mc-composer').textContent, /媒体偏好未能读取或保存/);
});

test('媒体参数偏好：临时目录失败或渠道缺席不覆盖记录也不按同名模型串选', async (t) => {
  const catalog = mediaPreferenceCatalog();
  const mediaPreferences = emptyMediaPreferences();
  const handlers = {
    state: mediaPreferenceState,
    models: (body) => ({ ok: true, models: catalog[body.category] }),
    generate: acceptedMediaFixture,
  };
  const first = await mountWorkbench(t, { handlers, mediaPreferences });
  await chooseComposerOption(first, '模型', 'same-image', 'Second provider');
  await chooseComposerOption(first, '清晰度', '2K');
  await flush();
  const expectedSaved = structuredClone(mediaPreferences);

  let failedReads = 0;
  let imageDirectoryDown = true;
  const failure = await mountWorkbench(t, {
    mediaPreferences,
    handlers: { ...handlers, models: (body) => {
      if (body.category === 'video' || !imageDirectoryDown) return handlers.models(body);
      failedReads += 1;
      return { ok: false, error: { message: 'temporary failure' } };
    } },
  });
  await flush();
  assert.ok(failedReads, '目录错误分支必须实际发生');
  assert.equal(failure.fetchCalls.some((body) => body.action === 'media_preferences_write'), false);
  assert.deepEqual(mediaPreferences, expectedSaved);
  imageDirectoryDown = false;
  const retry = btnByText(failure.container.querySelector('.mc-composer'), '重试');
  assert.ok(retry, '目录请求失败后在原界面提供重试');
  await click(retry);
  const [restored] = await mediaSnapshot(failure, '目录重试成功后恢复');
  assert.deepEqual([restored.channelId, restored.model, restored.params.resolution], ['second', 'same-image', '2K']);
  assert.equal(failure.fetchCalls.some((body) => body.action === 'media_preferences_write'), false);

  const missing = await mountWorkbench(t, {
    mediaPreferences,
    handlers: { ...handlers, models: (body) => ({ ok: true, models: catalog[body.category].filter((model) => model.channelId !== 'second') }) },
  });
  const [fallback] = await mediaSnapshot(missing, '渠道不可用时按设置回退');
  assert.deepEqual([fallback.channelId, fallback.model], ['first', 'fallback-image'], '配置的有效默认优于裸模型 ID 匹配');
  assert.equal(missing.fetchCalls.some((body) => body.action === 'media_preferences_write'), false);
  assert.deepEqual(mediaPreferences, expectedSaved);
});

test('媒体参数能力：已不支持的自适应回退有效比例，缺失素材能力不推定支持', async (t) => {
  const catalog = mediaPreferenceCatalog();
  const model = {
    ...catalog.video[0],
    parameters: { aspect_ratio: { enum: ['1:1', '16:9'] } },
    references: undefined,
  };
  const mediaPreferences = emptyMediaPreferences();
  mediaPreferences.video = {
    lastModelKey: 'first::same-video',
    byModel: { 'first::same-video': { params: {}, scenes: { text: { aspectRatio: 'adaptive', resolution: '1080P', duration: 8 } } } },
  };
  const mounted = await mountWorkbench(t, {
    mediaPreferences,
    seed: { 'mycreator.active_mode.v1': 'video' },
    handlers: {
      state: mediaPreferenceState,
      models: (body) => ({ ok: true, models: body.category === 'video' ? [model] : catalog.image }),
      generate: acceptedMediaFixture,
    },
  });
  const ratio = mounted.container.querySelector('.mc-composer-bar [aria-label="比例"]');
  assert.equal(ratio.querySelector('.mc-select-value').textContent, '16:9');
  await click(ratio);
  assert.deepEqual([...mounted.container.querySelectorAll('.mc-popover-item')].map((node) => node.textContent), ['1:1', '16:9']);
  await click(ratio);
  for (const label of ['清晰度', '时长']) assert.equal(mounted.container.querySelector(`.mc-composer-bar [aria-label="${label}"]`), null);
  assert.equal(mounted.container.querySelector('.mc-ref-add'), null, '目录缺失参考能力时不显示添加入口');
  const [snapshot] = await mediaSnapshot(mounted, '降级的参数必须与界面一致');
  assert.equal(snapshot.params.aspect_ratio, '16:9');
  assert.equal('resolution' in snapshot.params, false);
  assert.equal('duration' in snapshot.params, false);
  assert.deepEqual(snapshot.references, []);
  assert.equal(mounted.fetchCalls.some((body) => body.action === 'media_preferences_write'), false);
});

test('tool.call.toolview does NOT hijack main panel during history replay, only on live result', async (t) => {
  const h = await loadClientHarness();
  t.after(() => h.dom.window.close());

  const openView = h.registrations.find((r) => r.options.name === 'tool.call.toolview' && r.options.key === 'mycreator_open');
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(openView.Component, {
      key: 'replay-call',
      phase: 'result',
      toolName: 'mycreator_open',
      block: { meta: { uiAction: 'open', ok: true, mode: 'game' } },
    }));
  });
  assert.deepEqual(h.layoutCalls, [], 'history replay must never hijack main panel');

  await act(async () => {
    root.render(React.createElement(openView.Component, {
      key: 'live-call',
      phase: 'calling',
      toolName: 'mycreator_open',
      block: {},
    }));
  });
  await act(async () => {
    root.render(React.createElement(openView.Component, {
      key: 'live-call',
      phase: 'result',
      toolName: 'mycreator_open',
      block: { meta: { uiAction: 'open', ok: true, mode: 'game' } },
    }));
  });
  assert.deepEqual(h.layoutCalls, ['mycreator'], 'live tool completion switches main panel to mycreator');

  await act(async () => { root.unmount(); });
});

/* ===== 阶段 1.2 缺陷复现用例（修复前失败，修复后通过） ===== */

async function readClientSources() {
  const root = fileURLToPath(new URL('../src/client/', import.meta.url));
  const files = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.tsx?$/.test(entry.name)) files.push(full);
    }
  };
  await walk(root);
  const texts = await Promise.all(files.map((file) => readFile(file, 'utf8')));
  return texts.join('\n');
}

function inlineStyleBlocks(source) {
  return [...source.matchAll(/style=\{\{[\s\S]*?\}\}/g)].map((m) => m[0]);
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
const chooseImageFiles = async (dom, input, files) => {
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
};
const pickerCardByPrompt = (dialog, prompt) => [...dialog.querySelectorAll('.mc-image-picker-card')]
  .find((card) => card.querySelector('.mc-image-picker-prompt')?.textContent?.includes(prompt));

// Valid, deterministic synthetic RGBA PNG. Large fixtures grow through an ancillary metadata
// chunk rather than massive pixel allocations, so both byte limits and the real header parser run.
function pngFixture(width = 512, height = width, targetBytes) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    let crc = -1;
    for (let i = 4; i < out.length - 4; i++) {
      crc ^= out[i];
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    out.writeUInt32BE((crc ^ -1) >>> 0, out.length - 4);
    return out;
  };
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const header = chunk('IHDR', ihdr);
  const pixels = chunk('IDAT', deflateSync(Buffer.alloc((width * 4 + 1) * height)));
  const end = chunk('IEND', Buffer.alloc(0));
  const padding = [];
  if (targetBytes !== undefined) {
    const data = Buffer.alloc(targetBytes - signature.length - header.length - pixels.length - end.length - 12, 0x61);
    data.write('Comment\0', 0, 'ascii');
    padding.push(chunk('tEXt', data));
  }
  return Buffer.concat([signature, header, ...padding, pixels, end]);
}

function pngBrowserFixture() {
  const encoded = [];
  return {
    encoded,
    globals: {
      async createImageBitmap(blob) {
        const header = Buffer.from(await blob.slice(0, 24).arrayBuffer());
        return { width: header.readUInt32BE(16), height: header.readUInt32BE(20), close() {} };
      },
      OffscreenCanvas: class {
        constructor(width, height) { Object.assign(this, { width, height }); }
        getContext() { return { drawImage() {} }; }
        async convertToBlob({ type }) {
          assert.equal(type, 'image/png', '带透明通道的 PNG 不应被展平为 JPEG');
          encoded.push({ width: this.width, height: this.height });
          return new Blob([pngFixture(this.width, this.height)], { type });
        }
      },
      FileReader: class {
        readAsDataURL(blob) {
          void blob.arrayBuffer().then((buffer) => {
            this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;
            this.onload?.();
          }, () => this.onerror?.());
        }
        abort() { this.onabort?.(); }
      },
    },
  };
}

test('V4 repro: 顶栏在窄宽度下可换行、分档且不被根容器裁掉', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-header\s*\{[^}]*flex-wrap:\s*wrap/, '顶栏必须允许换行');
  assert.match(css, /\.mc-modes\s*\{[^}]*overflow-x:\s*auto/, '模式区必须可横向滚动');
  assert.match(css, /\.mc-root\[data-layout="compact"\]\s+\.mc-header\s*\{/, 'compact 必须有头部收缩规则');
  assert.match(css, /\.mc-root\[data-layout="compact"\]\s+\.mc-status-pill[^{]*\{[^}]*display:\s*none/, 'compact 下状态胶囊只保留圆点');
  for (const layout of ['medium', 'narrow', 'compact']) {
    assert.match(css, new RegExp(`\\.mc-root\\[data-layout="${layout}"\\]\\s+\\.mc-scroll\\s*\\{`), `主滚动区内边距必须按 ${layout} 分档`);
  }
});

test('V5 repro: 卡内提示用 .mc-notice，组件不再传内联 borderRadius', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  for (const variant of ['error', 'warning', 'info']) {
    assert.match(css, new RegExp(`\\.mc-notice\\.${variant}`), `缺少 .mc-notice.${variant}`);
  }
  const offenders = inlineStyleBlocks(await readClientSources()).filter((block) => /borderRadius/.test(block));
  assert.deepEqual(offenders, [], '组件不得用内联 borderRadius 伪装卡内提示');
});

test('V6 作品列表使用响应式瀑布流并保持 DOM 时间顺序', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-grid\s*\{[^}]*margin:\s*0;/, '作品卡从页面内容起始边排列');
  assert.match(css, /\.mc-waterfall-column\s*\{[^}]*flex-direction:\s*column/, '每列必须独立排列自然高度卡片');
});

/* ===== 阶段 3.11 异步可靠性测试 T11–T16 ===== */

const worksModuleUrl = pathToFileURL(new URL('../src/client/domain/works.ts', import.meta.url).pathname).href;

function setInputValue(dom, el, value) {
  const proto = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  // React DOM 在本测试环境里于首个 JSDOM 创建前载入，change 走旧版 polyfill（focusin + keyup）而非 input 事件，
  // 因此这里同时派发 input 与 keyup，保证受控组件的 onChange 一定被触发。
  el.focus();
  setter.call(el, value);
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  el.dispatchEvent(new dom.window.Event('keyup', { bubbles: true }));
}

test('T11 轮询退避与暂停：3s 起步逐步放慢至 30s，页面隐藏时不发请求', async (t) => {
  let submissionsCalls = 0;
  const { dom, fetchCalls, scheduled, runNextTimer } = await mountWorkbench(t, {
    fakeTimers: true,
    seed: {
      'mycreator.works.v1': JSON.stringify([
        { id: 'w1', submissionId: 's1', type: 'image', status: 'queued', prompt: 'p', createdAt: 1, artifacts: [], taskId: null, recoveryRequired: false },
      ]),
    },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => {
        submissionsCalls += 1;
        if (submissionsCalls === 1) {
          return { ok: true, submissions: [{ id: 's1', submission: { id: 's1', state: 'accepted', task: { id: 't1', status: 'running', artifacts: [] } } }] };
        }
        throw new Error('upstream down');
      },
    },
  });
  await flush();

  const isPollTimer = (s) => s.ms >= 3000;
  const lastDelay = () => scheduled.filter((s) => !s.cleared && isPollTimer(s)).at(-1)?.ms;
  assert.equal(lastDelay(), 3000, '单条进行中任务以 3s 起步');

  const delays = [lastDelay()];
  for (let i = 0; i < 7; i += 1) {
    await act(async () => { await runNextTimer(isPollTimer); });
    delays.push(lastDelay());
  }
  for (let i = 1; i < delays.length; i += 1) {
    const expected = Math.min(3000 * Math.pow(1.5, i), 30000);
    assert.equal(delays[i], expected, `第 ${i} 次失败后的间隔应为 ${expected}`);
  }
  assert.equal(delays.at(-1), 30000, '退避上限为 30s');

  const before = submissionsCalls;
  Object.defineProperty(dom.window.document, 'hidden', { value: true, configurable: true });
  await act(async () => { await runNextTimer(isPollTimer); });
  assert.equal(submissionsCalls, before, '页面隐藏时不得发起轮询');
  Object.defineProperty(dom.window.document, 'hidden', { value: false, configurable: true });
  await act(async () => { await runNextTimer(isPollTimer); });
  assert.ok(submissionsCalls > before, '恢复可见后立即刷新一次');
  assert.ok(fetchCalls.some((body) => body.action === 'submissions'));
});

test('T12 卸载 flush：切走面板前同步写入最新作品', async (t) => {
  const items = [{
    id: 'w1',
    submissionId: 's1',
    type: 'image',
    status: 'succeeded',
    prompt: 'p1',
    createdAt: 1,
    artifacts: [{ url: 'https://example.com/1.png', state: 'available', kind: 'image' }],
  }];
  const h = await loadClientHarness({
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: { chat_works: () => ({ ok: true, submissions: [] }) },
  });
  t.after(() => h.dom.window.close());
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);
  const main = h.registrations.find((r) => r.options.name === 'main');
  await act(async () => { root.render(React.createElement(main.Component, {})); });
  await flush();

  const del = container.querySelector('.mc-tile-remove');
  assert.ok(del, '应存在删除按钮');
  await click(del);
  await click([...container.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === '确认移除'));
  await act(async () => { root.unmount(); });

  const saved = JSON.parse(h.dom.window.localStorage.getItem('mycreator.works.v1') || '[]');
  assert.equal(saved.length, 0, '卸载时必须同步写入一次（不丢最后一批作品）');
});

test('T13 合并保留来源与产物，且尊重隐藏集合', async () => {
  const mod = await import(worksModuleUrl);
  const current = [{
    id: 'w1',
    submissionId: 's1',
    source: 'chat',
    status: 'succeeded',
    taskId: 't1',
    artifacts: [{ url: 'https://example.com/1.png', state: 'available', kind: 'image' }],
  }];
  const merged = mod.mergeSubmissionWorks(current, { id: 's1', state: 'accepted', task: null });
  assert.equal(merged[0].source, 'chat', '二次合并不得丢失来源');
  assert.equal(merged[0].taskId, 't1', '缺少任务信息时不得清空任务标识');
  assert.equal(merged[0].artifacts.length, 1, '缺少任务信息时不得清空产物');

  const withChat = mod.mergeChatWorks([], [{ id: 's2', state: 'accepted' }, { id: 's3', state: 'accepted' }], new Set(['s2']));
  assert.deepEqual(withChat.map((item) => item.submissionId), ['s3'], '已删除的对话作品不得重新出现');
});

test('T14 封面只取可用产物', async () => {
  const mod = await import(worksModuleUrl);
  const item = {
    artifacts: [
      { url: 'https://example.com/expired.png', state: 'expired', kind: 'image' },
      { url: 'https://example.com/ok.png', state: 'available', kind: 'image' },
    ],
  };
  assert.equal(mod.primaryMedia(item).url, 'https://example.com/ok.png');
  assert.equal(mod.primaryMedia({ artifacts: [{ url: 'https://example.com/expired.png', state: 'expired' }] }), null);
});

test('T15 多张提交：第 2 张准备失败时不留下孤儿记录', async (t) => {
  const preparedIds = new Set();
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      prepare: (body) => {
        preparedIds.add(body.submissionId);
        if (preparedIds.size === 2) throw new Error('prepare rejected');
        return { ok: true, submission: { id: body.submissionId } };
      },
      generate: (body) => ({
        ok: true,
        submission: { id: body.submissionId, state: 'accepted', task: { id: `t_${body.submissionId}`, status: 'queued', artifacts: [] } },
      }),
    },
  });
  await flush();

  const countSelect = container.querySelector('.mc-composer-bar [aria-label="张数"]');
  assert.ok(countSelect, '应存在张数选择器');
  await click(countSelect);
  const four = [...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('4'));
  await click(four);

  const textarea = container.querySelector('.mc-textarea');
  await act(async () => { setInputValue(dom, textarea, '测试提示词'); });
  await click(container.querySelector('.mc-send-circle'));
  await flush();

  assert.equal(preparedIds.size, 2, '第 3、4 张不得再创建记录');
  assert.equal(container.querySelectorAll('.mc-tile').length, 1, '只保留已成功准备的第 1 张');
  assert.match(container.textContent, /第 2 张准备失败/);
});

test('T16 重试二次确认：首次点击只进入确认态', async (t) => {
  const items = [{
    id: 'w1',
    submissionId: 's1',
    type: 'image',
    status: 'failed',
    prompt: 'p1',
    createdAt: 1,
    artifacts: [],
    error: { code: 'generate_failed', message: 'boom' },
  }];
  const { container, fetchCalls } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submission: () => ({
        ok: true,
        submission: {
          id: 's1',
          state: 'failed',
          snapshot: { kind: 'image', channelId: 'minimax', model: 'image-01', prompt: 'p1', params: {}, references: [] },
        },
      }),
      prepare: (body) => ({ ok: true, submission: { id: body.submissionId } }),
      generate: (body) => ({
        ok: true,
        submission: { id: body.submissionId, state: 'accepted', task: { id: 't_retry', status: 'queued', artifacts: [] } },
      }),
    },
  });
  await flush();

  const retryBtn = [...container.querySelectorAll('.mc-tile-actions .mc-btn')].find((b) => b.textContent?.includes('重试'));
  assert.ok(retryBtn, '失败作品应提供重试入口');
  await click(retryBtn);
  await flush();
  assert.equal(fetchCalls.filter((body) => body.action === 'generate').length, 0, '首次点击不得提交');

  const confirmBtn = [...container.querySelectorAll('.mc-tile-actions .mc-btn')].find((b) => b.textContent?.includes('确认再次提交'));
  assert.ok(confirmBtn, '首次点击后应进入确认态');
  await click(confirmBtn);
  await flush();

  const generates = fetchCalls.filter((body) => body.action === 'generate');
  assert.equal(generates.length, 1, '确认后才发起提交');
  assert.notEqual(generates[0].submissionId, 's1', '重试必须使用新的提交标识');
});

test('P1 repro: 打开章节不得触发重新扫描', async (t) => {
  const { container, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([chapter(1, 120), chapter(2, 90)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1, 120), chapter(2, 90)]),
      novel_file_read: (body) => ({ ok: true, content: `# ${body.path}\n\n正文内容` }),
    },
  });
  await flush();
  const scans = () => fetchCalls.filter((body) => body.action === 'novel_scan').length;
  const before = scans();
  assert.ok(before >= 1, '进入作品详情应完成一次扫描');
  const fileButtons = [...container.querySelectorAll('.mc-file-btn')];
  assert.equal(fileButtons.length, 2);
  await click(fileButtons[1]);
  await flush();
  assert.equal(scans(), before, '打开章节不得触发重新扫描（P1）');
});

/* ===== 阶段 2.9 视觉体系测试 T1–T6 ===== */

function cssBlocks(css) {
  const dark = css.match(/body\[data-ds-dark-theme\] \.mc-root\s*\{([^}]+)\}/)?.[1] || '';
  const light = css.match(/body:not\(\[data-ds-dark-theme\]\)[^{]*\{([^}]+)\}/)?.[1] || '';
  const base = css.match(/\n\.mc-root\s*\{([^}]+)\}/)?.[1] || '';
  return { dark, light, base };
}

test('T1 控件边框与焦点色在深浅两色都显式定义', async (t) => {
  const { container } = await mountWorkbench(t);
  const { dark, light, base } = cssBlocks(container.querySelector('style[data-plugin]').textContent);
  for (const name of ['--mc-control-border', '--mc-control-focus']) {
    assert.match(base, new RegExp(`${name}:`), `默认（深色）块缺少 ${name}`);
    assert.match(light, new RegExp(`${name}:`), `浅色块缺少 ${name}`);
    assert.doesNotMatch(dark, new RegExp(`${name}:`), `深色块不重复默认令牌 ${name}`);
  }
  assert.match(dark, /color-scheme:\s*dark/);
});

test('T2 层级单一来源：z-index 只来自 --mc-z-*，toast 最高', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const values = [...css.matchAll(/z-index:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(values.length >= 5, '应存在抬升层级声明');
  for (const value of values) {
    assert.match(value, /^var\(--mc-z-[a-z-]+\)$/, `z-index 必须来自 --mc-z-*，实际为 ${value}`);
  }
  const token = (name) => Number(css.match(new RegExp(`--mc-z-${name}:\\s*(\\d+)`))?.[1]);
  assert.ok(token('toast') > token('popover'), 'toast 必须高于浮层');
  assert.ok(token('popover') > token('modal'), '浮层必须高于模态');
  assert.ok(token('modal') > token('modal-mask'), '模态本体必须高于遮罩');
  assert.ok(token('modal-mask') > token('sticky'), '遮罩必须高于粘性头部');
});

test('T3 提示分离：通栏无圆角，卡内错误用 .mc-notice.error', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const banner = css.match(/\.mc-banner\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(banner, /border-bottom:\s*1px solid var\(--mc-divider\)/, '通栏提示必须贴边带下边框');
  assert.match(banner, /border-radius:\s*0/, '通栏提示不得有圆角');
  assert.match(css, /\.mc-notice\.error\s*\{/, '必须存在卡内错误提示变体');

  const items = [{
    id: 'w1',
    submissionId: 's1',
    type: 'image',
    status: 'failed',
    prompt: 'broken work',
    model: 'image-01',
    channelId: 'minimax',
    createdAt: 1_700_000_000_000,
    artifacts: [],
    error: { code: 'generate_failed', message: '上游拒绝' },
  }];
  const h = await mountWorkbench(t, { seed: { 'mycreator.works.v1': JSON.stringify(items) } });
  await flush();
  await click(h.container.querySelector('.mc-tile-media'));
  const modal = h.container.querySelector('.mc-modal');
  assert.ok(modal, '灯箱应打开');
  const notice = modal.querySelector('.mc-notice.error');
  assert.ok(notice, '卡内错误必须以 .mc-notice.error 呈现');
  assert.equal(modal.querySelector('.mc-banner'), null, '卡内不得再使用通栏提示');
});

test('T4 内联样式扫描：静态样式键命中为零', async () => {
  const source = await readClientSources();
  const offenders = inlineStyleBlocks(source)
    .filter((block) => /(^|[\s{,])(background|border|color|fontSize|padding|margin|zIndex)\s*:/.test(block));
  assert.deepEqual(offenders, [], '静态内联样式必须收敛为 .mc-* 类');
});

test('T5 头部可换行：compact 宽度下模式入口与返回对话均可点击', async (t) => {
  const { container, layoutCalls } = await mountWorkbench(t, { innerWidth: 420 });
  await flush();
  assert.equal(container.querySelector('.mc-root').getAttribute('data-layout'), 'compact');
  const pills = [...container.querySelectorAll('.mc-mode-pill')];
  assert.equal(pills.length, 5, '五个模式入口必须都在');
  const gamePill = pills.find((node) => node.textContent === '游戏');
  await click(gamePill);
  await flush();
  assert.equal([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '游戏').getAttribute('aria-pressed'), 'true', '模式入口必须可点击');

  const back = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('返回对话'));
  assert.ok(back, '返回对话按钮必须可见');
  await click(back);
  assert.deepEqual(layoutCalls, [null], '返回对话必须可点击');
});

test('T6 瀑布流顺序：作品按创建时间逐行倒序分配', async (t) => {
  const base = 1_700_000_000_000;
  const items = [1, 2, 3, 4, 5].map((n) => ({
    id: `w${n}`,
    submissionId: `s${n}`,
    type: 'image',
    status: 'succeeded',
    prompt: `prompt ${n}`,
    model: 'image-01',
    channelId: 'minimax',
    createdAt: base + n * 1000,
    artifacts: [{ url: `https://example.com/${n}.png`, state: 'available', kind: 'image' }],
  }));
  const shuffled = [items[2], items[0], items[4], items[1], items[3]];
  const { container } = await mountWorkbench(t, { seed: { 'mycreator.works.v1': JSON.stringify(shuffled) } });
  await flush();
  const columns = [...container.querySelectorAll('.mc-waterfall-column')];
  assert.equal(columns.length, 3);
  assert.deepEqual(
    columns.map((column) => [...column.querySelectorAll('.mc-tile-prompt')].map((node) => node.textContent)),
    [['prompt 5', 'prompt 2'], ['prompt 4', 'prompt 1'], ['prompt 3']],
    '作品按索引轮转分配，逐行保持最新到最旧（V6）',
  );
});

test('P6 repro: 新建游戏项目不得被旧扫描结果覆盖', async (t) => {
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.active_mode.v1': 'game', 'mycreator.active_workspace.v1': '/tmp/game' },
    handlers: {
      workspace_scan: () => ({
        ok: true,
        games: [{ dir: 'old-game', title: 'Old Game', buildPath: 'old-game/build/index.html', orientation: 'landscape', slots: [], lastBuild: null, versionsCount: 0 }],
      }),
      workspace_read: (body) => ({ ok: true, content: `<h1>OLD ${body.path}</h1>` }),
      workspace_scaffold: () => ({ ok: true, project: 'starlight-dodger', built: { html: '<h1>NEW-PROJECT</h1>' }, created: [] }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(container);
  await flush();
  const iframe = container.querySelector('iframe');
  assert.ok(iframe, '应渲染预览 iframe');
  assert.match(iframe.getAttribute('srcdoc') || '', /NEW-PROJECT/, '新建项目必须保持选中并展示其构建结果（P6）');
});

/* ===== 阶段 4.11 小说与游戏工作台测试 T17–T22 ===== */

const NOVEL_SEED = { 'mycreator.active_mode.v1': 'novel' };
const GAME_SEED = { 'mycreator.active_mode.v1': 'game', 'mycreator.active_workspace.v1': '/tmp/game' };
const NOVEL_A = {
  novelId: '11111111-1111-4111-8111-111111111111',
  workspaceId: 'workspace-a', title: '测试小说 A', available: true, hasCover: false,
  createdAt: '2026-12-16T00:00:00.000Z', chapterCount: 1, totalWords: 100,
};
const NOVEL_B = {
  ...NOVEL_A, novelId: '22222222-2222-4222-8222-222222222222', workspaceId: 'workspace-b', title: '测试小说 B',
};
const novelDraftKey = (work, path) => `mycreator.novel.draft.v1:${work.novelId}:${path}`;
const novelPromptKey = (work) => `mycreator.novel.prompt.v1:${work.novelId}`;

const chapter = (n, words = 100) => ({
  path: `正文/第${n}章.md`,
  name: `第${n}章.md`,
  view: 'body',
  ext: '.md',
  words,
  size: 2048,
});

const novelScan = (files, summary = {}) => ({
  ok: true,
  scan: {
    ok: true,
    exists: true,
    files,
    summary: { fileCount: files.length, totalWords: files.reduce((sum, f) => sum + (f.words || 0), 0), gameCount: 0, ...summary },
  },
});

const committedNovelSummary = (files = []) => ({
  ok: true,
  chapters: files.map(({ path, name, words }) => ({ chapter: Number(name.match(/第(\d+)章/)[1]), path, title: name, words })),
  counts: { chapterCount: files.length, totalWords: files.reduce((total, file) => total + file.words, 0) },
});

const novelOutlineFile = (n) => ({
  path: `大纲/细纲_第${String(n).padStart(3, '0')}章.md`,
  name: `细纲_第${String(n).padStart(3, '0')}章.md`,
  view: 'outline', ext: '.md', size: 1024,
});

const initializedNovelStatus = (title = '测试小说', lastChapter = 1, overrides = {}) => ({
  ok: true,
  exists: true,
  initialized: true,
  stateValid: true,
  stateError: null,
  book: { title },
  stateRevision: lastChapter + 1,
  lastChapter,
  nextChapter: lastChapter + 1,
  maxChapter: Math.max(1, lastChapter + 1),
  chapters: [],
  outlines: [],
  outline: { chapter: lastChapter + 1, found: false, ready: false, path: null, chars: 0, ambiguous: false, candidates: [], reason: 'missing' },
  openForeshadows: 0,
  constraints: [],
  nextChapterCommitments: [],
  runs: [],
  currentRun: null,
  missing: [],
  missingDerived: [],
  legacy: false,
  pendingProjection: false,
  ...overrides,
});

const btnByText = (container, text) => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const dialogAction = (container, key) => container.querySelector(`[data-mc-action="${key}"]`);
const editorOf = (container) => container.querySelector('.mc-editor');

async function openNovelWork(container, work, { recoverDraft = false } = {}) {
  const button = [...container.querySelectorAll('.mc-novel-library-open')].find((node) => (
    (node.getAttribute('aria-label') ?? node.textContent.trim()) === work.title
  ));
  assert.ok(button, `书架必须提供作品主入口：${work.title}`);
  assert.equal(button.disabled, false);
  await click(button);
  await flush();
  const heading = container.querySelector('.mc-novel-detail-head h1');
  assert.ok(heading, '创作详情显示作品标题');
  assert.equal(heading.textContent.trim(), work.title);
  const focusTarget = recoverDraft ? dialogAction(container, 'restore') : heading;
  assert.ok(focusTarget, '自动打开恢复提示时必须有恢复按钮');
  assert.ok(container.ownerDocument.activeElement === focusTarget, recoverDraft
    ? '自动预览触发恢复提示时，焦点留在对话框内' : '从书架进入时焦点移至作品标题');
}

async function mountNovelWorkbench(t, { works = [NOVEL_A], work = NOVEL_A, sessionRows = [], handlers = {}, seed = {}, ...options } = {}) {
  const mounted = await mountWorkbench(t, {
    ...options,
    seed: { ...NOVEL_SEED, ...seed },
    sessionRows,
    handlers: {
      novel_library_list: () => ({ ok: true, works }),
      novel_status: (body) => initializedNovelStatus(works.find((item) => item.novelId === body.novelId)?.title),
      novel_committed_summary: () => committedNovelSummary(),
      novel_session_choices: () => ({ ok: true, sessionIds: sessionRows.map(({ id }) => id) }),
      ...handlers,
    },
  });
  assert.equal(mounted.container.querySelector('.mc-workspace-bar'), null, '小说书架不显示全局工作区栏');
  assert.equal(mounted.fetchCalls.some(({ action }) => ['novel_scan', 'novel_status', 'novel_committed_summary', 'workspace_scan'].includes(action)), false, '点作品卡之前不得扫描目录或读取正式清单');
  if (work) {
    await openNovelWork(mounted.container, work);
    assert.equal(mounted.container.querySelector('.mc-workspace-bar'), null, '小说详情不显示全局工作区栏');
    assert.ok(mounted.fetchCalls.some(({ action, novelId }) => action === 'novel_scan' && novelId === work.novelId), '仅按作品 ID 扫描');
  }
  t.after(() => {
    for (const body of mounted.fetchCalls) {
      assert.notEqual(body.action, 'workspace_scan', '小说不得走旧扫描路由');
      assert.notEqual(body.action, 'workspace_read', '小说不得走旧读取路由');
      assert.notEqual(body.action, 'workspace_write', '小说不得走旧写入路由');
      assert.notEqual(body.action, 'workspace_scaffold', '小说不得走旧初始化路由');
      if (!body.action?.startsWith('novel_') || ['novel_library_list', 'novel_library_templates'].includes(body.action)) continue;
      assert.ok(works.some(({ novelId }) => body.novelId === novelId), `作品操作必须携带已登记的 novelId：${body.action}`);
      assert.equal(Object.hasOwn(body, 'workspace'), false, `作品操作不得携带裸目录：${body.action}`);
    }
  });
  return mounted;
}

test('T17 小说：打开章节不重扫，未保存内容不被静默覆盖（P1）', async (t) => {
  const reads = [];
  const { container, dom, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([chapter(1), chapter(2)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1), chapter(2)]),
      novel_file_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}\n磁盘内容` }; },
    },
  });
  await flush();

  const scans = () => fetchCalls.filter((body) => body.action === 'novel_scan').length;
  assert.equal(scans(), 1, '进入作品详情只扫描一次');
  assert.equal(btnByText(container, '收起文件面板').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(reads, [chapter(1).path]);

  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '未保存的正文修改'); });
  assert.equal(btnByText(container, '保存修改').disabled, false, '有修改时保存按钮可用');

  const files = [...container.querySelectorAll('.mc-file-btn')];
  const editor = editorOf(container);
  editor.setSelectionRange(2, 4);
  await click(files[0]);
  assert.deepEqual(reads, [chapter(1).path], '重选当前文件不发新读取');
  assert.ok(container.ownerDocument.activeElement === editor, '重选后焦点返回编辑器');
  await click(btnByText(container.querySelector('.mc-novel-files-toolbar'), '刷新'));
  assert.equal(scans(), 2);
  assert.ok(editorOf(container) === editor, '刷新不替换编辑器');
  assert.deepEqual([editor.selectionStart, editor.selectionEnd], [2, 4]);
  assert.equal(editor.value, '未保存的正文修改');
  await click(files[1]);
  await flush();

  assert.ok(container.querySelector('.mc-modal'), '存在未保存修改时必须先询问');
  assert.equal(reads.filter((p) => p === '正文/第2章.md').length, 0, '询问期间不得读取目标章节');
  assert.equal(scans(), 2, '打开章节不得触发重新扫描（P1）');
  assert.equal(editorOf(container).value, '未保存的正文修改', '未保存内容不得被磁盘内容静默覆盖');
});

test('T18 小说：切章节、返回我的作品、切模式或关闭前必须处理未保存修改（P2）', async (t) => {
  const { container, dom, fetchCalls, layoutCalls } = await mountNovelWorkbench(t, {
    works: [NOVEL_A, NOVEL_B],
    handlers: {
      novel_scan: () => novelScan([chapter(1), chapter(2)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1), chapter(2)]),
      novel_file_read: () => ({ ok: true, content: '正文' }),
    },
  });
  await flush();
  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '未保存'); });

  const files = [...container.querySelectorAll('.mc-file-btn')];
  await click(files[1]);
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '切换章节前必须询问');
  await click(dialogAction(container, 'cancel'));
  await flush();
  assert.equal(editorOf(container).value, '未保存', '取消后内容原样保留');

  await click(btnByText(container, '我的作品'));
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '返回我的作品前必须询问');
  assert.ok(dialogAction(container, 'save'), '允许先保存再返回');
  assert.ok(dialogAction(container, 'discard'), '允许丢弃修改再返回');
  await click(dialogAction(container, 'cancel'));
  await flush();
  assert.equal(container.querySelector('.mc-novel-library'), null, '取消后停留在作品 A');
  assert.equal(editorOf(container).value, '未保存');
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_library_list').length, 1, '取消后不重载书架');

  const pills = [...container.querySelectorAll('.mc-mode-pill')];
  await click(pills.find((node) => node.textContent === '游戏'));
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '切换模式前必须询问');
  await click(dialogAction(container, 'cancel'));
  await flush();
  assert.equal([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '小说').getAttribute('aria-pressed'), 'true', '取消后停留在小说模式');

  await click(btnByText(container, '返回对话'));
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '关闭工作台前必须询问');
  await click(dialogAction(container, 'cancel'));
  await flush();
  assert.deepEqual(layoutCalls, [], '取消后不得离开工作台');

  await click(btnByText(container, '返回对话'));
  await flush();
  await click(dialogAction(container, 'discard'));
  await flush();
  assert.deepEqual(layoutCalls, [null], '丢弃后允许返回对话');

  // The layout stub records leaving without unmounting; edit again and return through the shelf guard.
  await act(async () => { setInputValue(dom, editorOf(container), '仅属于 A 的修改'); });
  await click(btnByText(container, '我的作品'));
  await click(dialogAction(container, 'discard'));
  await flush();
  await openNovelWork(container, NOVEL_B);
  await click(btnByText(container, '写作编辑'));
  assert.equal(dialogAction(container, 'restore'), null, 'B 不提示恢复 A 的修改');
  assert.equal(editorOf(container).value, '正文', '作品 B 的同名正文不得恢复 A 的修改');
});

test('T19 小说：代次守卫，连续打开只有最后一次生效；A → 书架 → B 不串正文或运行（P3）', async (t) => {
  const pending = new Map();
  const runA = makeNovelRun({ status: 'running' });
  const runB = makeNovelRun({ runId: 'r-20261216-xyz789', status: 'cancelled', active: false });
  const { container, fetchCalls } = await mountNovelWorkbench(t, {
    fakeTimers: true,
    works: [NOVEL_A, NOVEL_B],
    handlers: {
      novel_status: (body) => {
        const work = body.novelId === NOVEL_B.novelId ? NOVEL_B : NOVEL_A;
        const run = work === NOVEL_B ? runB : runA;
        return initializedNovelStatus(work.title, 1, { runs: [run], currentRun: run });
      },
      novel_scan: (body) => (body.novelId === NOVEL_B.novelId
        ? novelScan([chapter(1, 10)])
        : novelScan([chapter(1), chapter(2), chapter(3)])),
      novel_committed_summary: () => committedNovelSummary([chapter(1)]),
      novel_file_read: (body, init) => {
        if (body.novelId === NOVEL_B.novelId) return { ok: true, content: '# B 的正文' };
        if (body.path === '正文/第1章.md') return { ok: true, content: '# 第1章 磁盘' };
        return new Promise((resolve) => { pending.set(body.path, { resolve, signal: init.signal }); });
      },
    },
  });
  await flush();
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'running');
  await click(btnByText(container, '写作编辑'));

  const files = [...container.querySelectorAll('.mc-file-btn')];
  await click(files[1]);
  await click(files[2]);
  await act(async () => { pending.get('正文/第3章.md').resolve({ ok: true, content: '第三章内容' }); });
  await flush();
  assert.equal(editorOf(container).value, '第三章内容', '最后一次点击的章节生效');

  await act(async () => { pending.get('正文/第2章.md').resolve({ ok: true, content: '第二章内容' }); });
  await flush();
  assert.equal(editorOf(container).value, '第三章内容', '先发出但后返回的响应不得覆盖后一次');

  await click(files[1]);
  const lateRead = pending.get('正文/第2章.md');
  assert.equal(lateRead.signal.aborted, false, 'A 的读取仍在途');
  await click(btnByText(container, '我的作品'));
  await flush();
  assert.equal(lateRead.signal.aborted, true, '返回书架中止 A 的读取');
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_library_list').length, 2, '返回书架重新请求作品摘要');
  const shelfHeading = container.querySelector('.mc-novel-library > h1');
  assert.equal(shelfHeading?.textContent, '我的作品');
  assert.equal(container.ownerDocument.activeElement, shelfHeading, '返回时焦点移至书架标题');
  await openNovelWork(container, NOVEL_B);
  assert.ok(fetchCalls.some(({ action, novelId }) => action === 'novel_scan' && novelId === NOVEL_B.novelId), '进入 B 必须重新扫描');
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'cancelled', 'B 只显示自己的运行记录');
  await click(btnByText(container, '写作编辑'));
  assert.equal(editorOf(container).value, '# B 的正文');

  await act(async () => { lateRead.resolve({ ok: true, content: 'A 的过期内容' }); });
  await flush();
  assert.equal(editorOf(container).value, '# B 的正文', '切换作品后即使旧响应送达也不能覆盖 B');
  assert.equal(fetchCalls.some(({ action }) => action === 'novel_run_cancel'), false, '离开 A 不主动取消流水线');

  await click(btnByText(container, '我的作品'));
  await openNovelWork(container, NOVEL_A);
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'running', '重开 A 恢复其运行状态');
});

test('T20 小说：保存冲突三选，且无冲突时直接保存（P4）', async (t) => {
  let disk = '磁盘原文';
  const writes = [];
  const { container, dom } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([chapter(1)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1, Array.from(disk).length)]),
      novel_file_read: () => ({ ok: true, content: disk }),
      novel_file_write: (body) => {
        writes.push({ path: body.path, content: body.content });
        disk = body.content;
        return { ok: true, path: body.path, bytes: body.content.length };
      },
    },
  });
  await flush();
  await click(btnByText(container, '写作编辑'));

  await act(async () => { setInputValue(dom, editorOf(container), '第一次修改'); });
  await click(btnByText(container, '保存修改'));
  await flush();
  assert.equal(writes.length, 1, '无冲突时直接保存');
  assert.equal(writes[0].content, '第一次修改');
  assert.equal(btnByText(container, '保存修改').disabled, true, '保存后未保存标记清除');
  assert.match(container.querySelector('.mc-novel-files-toolbar').textContent, /全书字数\s*5.*正文章节\s*1/, '原地保存必须刷新正式字数，不增加章数');

  disk = '外部改写';
  await act(async () => { setInputValue(dom, editorOf(container), '第二次修改'); });
  await click(btnByText(container, '保存修改'));
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '磁盘被外部修改时必须提示冲突');
  assert.ok(dialogAction(container, 'overwrite'), '必须提供覆盖磁盘');
  assert.ok(dialogAction(container, 'reload'), '必须提供放弃本地');
  assert.ok(dialogAction(container, 'save-as'), '必须提供另存为副本');
  assert.equal(writes.length, 1, '冲突未处理前不得写盘');

  await click(dialogAction(container, 'reload'));
  await flush();
  assert.equal(editorOf(container).value, '外部改写', '放弃本地修改后载入磁盘内容');
  assert.equal(writes.length, 1, '放弃本地修改不得写盘');

  disk = '再次外部改写';
  await act(async () => { setInputValue(dom, editorOf(container), '第三次修改'); });
  await click(btnByText(container, '保存修改'));
  await flush();
  await click(dialogAction(container, 'overwrite'));
  await flush();
  assert.equal(writes.length, 2, '覆盖磁盘后才写盘');
  assert.equal(writes[1].path, '正文/第1章.md');
  assert.equal(writes[1].content, '第三次修改');

  disk = '第三次外部改写';
  await act(async () => { setInputValue(dom, editorOf(container), '第四次修改'); });
  await click(btnByText(container, '保存修改'));
  await flush();
  await click(dialogAction(container, 'save-as'));
  await flush();
  assert.equal(writes.length, 3, '另存为副本必须写盘');
  assert.match(writes[2].path, /副本/, '副本必须写入新路径');
  assert.notEqual(writes[2].path, '正文/第1章.md');
});

test('T21 游戏：新建项目后选中新项目，扫描失败也不回退（P6）', async (t) => {
  const oldGame = {
    dir: 'old-game',
    title: 'Old Game',
    buildPath: 'old-game/build/index.html',
    orientation: 'landscape',
    slots: [],
    lastBuild: null,
    versionsCount: 0,
  };
  const scaffold = () => ({
    ok: true,
    project: 'starlight-dodger',
    built: { html: '<h1>NEW-PROJECT</h1>', buildId: 'b1', bytes: 2048, outPath: 'starlight-dodger/build/index.html' },
    created: [],
  });

  const ok = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => ({ ok: true, exists: true, games: [oldGame], files: [], summary: { fileCount: 0, totalWords: 0, gameCount: 1 } }),
      workspace_read: (body) => ({ ok: true, content: `<h1>OLD ${body.path}</h1>` }),
      workspace_scaffold: scaffold,
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(ok.container);
  await flush();
  assert.match(ok.container.querySelector('iframe').getAttribute('srcdoc') || '', /NEW-PROJECT/, '预览必须来自新建项目');
  assert.match(ok.container.querySelector('.mc-select-trigger').textContent, /starlight-dodger/, '选择器必须选中新项目');

  let scans = 0;
  const failing = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => {
        scans += 1;
        if (scans > 1) return { ok: false, error: { message: '扫描失败' } };
        return { ok: true, exists: true, games: [oldGame], files: [], summary: { fileCount: 0, totalWords: 0, gameCount: 1 } };
      },
      workspace_read: (body) => ({ ok: true, content: `<h1>OLD ${body.path}</h1>` }),
      workspace_scaffold: scaffold,
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(failing.container);
  await flush();
  assert.match(failing.container.querySelector('iframe').getAttribute('srcdoc') || '', /NEW-PROJECT/, '扫描失败不得回退到旧项目预览');
  assert.match(failing.container.querySelector('.mc-select-trigger').textContent, /starlight-dodger/, '扫描失败不得改变当前选择');
  assert.match(failing.container.querySelector('.mc-notice.error').textContent, /扫描失败/, '必须显示扫描失败提示');
});

test('T22 游戏：预览消息校验、错误去重、视口持久化与导出错误分类（P7–P9）', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: [{ dir: 'old-game', title: 'Old Game', buildPath: 'old-game/build/index.html', orientation: 'landscape', slots: [], lastBuild: null, versionsCount: 0 }],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: 1 },
      }),
      workspace_read: (body) => ({ ok: true, content: `<h1>OLD ${body.path}</h1>` }),
      workspace_scaffold: () => ({
        ok: true,
        project: 'starlight-dodger',
        built: { html: '<h1>NEW-PROJECT</h1>', buildId: 'b1', bytes: 2048, outPath: 'starlight-dodger/build/index.html' },
        created: [],
      }),
      game_build: () => ({ ok: true, html: '<h1>BUILT</h1>', buildId: 'b2', bytes: 4096, outPath: 'starlight-dodger/build/index.html' }),
      game_export_zip: () => ({ ok: false, error: { code: 'EACCES', message: "EACCES: permission denied, open 'starlight-dodger/export'" } }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(container);
  await flush();

  const iframe = container.querySelector('iframe');
  assert.ok(iframe, '新建后必须立即展示构建产物');

  const post = (data, source) => act(async () => {
    dom.window.dispatchEvent(new dom.window.MessageEvent('message', { data, source }));
  });
  await post({ type: 'mycreator-game-error', message: '外部伪造报错' }, dom.window);
  await post({ source: 'mycreator-game', type: 'state', phase: 'playing', score: 99 }, dom.window);
  await flush();
  assert.equal(container.querySelector('.mc-btn.danger'), null, '非预览窗口的消息必须被忽略');
  assert.equal(container.textContent.includes('得分 99'), false, '外部遥测不得写入界面');

  const frameWindow = iframe.contentWindow;
  for (let i = 0; i < 6; i += 1) await post({ type: 'mycreator-game-error', message: 'TypeError: x is not a function' }, frameWindow);
  await flush();
  assert.match(container.querySelector('.mc-notice.error').textContent, /运行报错 \(1\)/, '相同错误必须去重');

  for (let i = 0; i < 7; i += 1) await post({ type: 'mycreator-game-error', message: `Error ${i}` }, frameWindow);
  await post({ source: 'mycreator-game', type: 'state', phase: 'playing', score: 12 }, frameWindow);
  await flush();
  assert.match(container.querySelector('.mc-notice.error').textContent, /运行报错 \(5\)/, '错误列表最多保留最近 5 条');
  assert.match(container.textContent, /得分 12/, '预览遥测必须更新');

  const fixButton = btnByText(container, '让 AI 修复');
  assert.ok(fixButton, '存在运行报错时应提供 AI 修复入口');
  await click(fixButton);
  await flush();
  const fixModal = container.querySelector('.mc-session-modal');
  assert.ok(fixModal, '修复入口必须打开会话选择弹窗');
  assert.equal(fetchCalls.some((body) => ['session_create', 'session_prompt'].includes(body.action)), false, '未确认前不得发送修复提示词');
  await click(fixModal.querySelector('.mc-session-cancel'));
  await flush();

  await click(btnByText(container, '竖屏'));
  await flush();
  assert.equal(dom.window.localStorage.getItem('mycreator.game.viewport.v1'), 'portrait', '视口预设必须持久化');

  await click(btnByText(container, '构建试玩'));
  await flush();
  assert.match(container.querySelector('.mc-notice.info').textContent, /#b2 · 4 KB/, '构建完成后必须显示构建标识与体积');

  await click(btnByText(container, '导出 ZIP'));
  await flush();
  const failure = container.querySelector('.mc-notice.error').textContent;
  assert.match(failure, /无权限写入/, '导出错误必须区分无权限');
  assert.match(failure, /\/tmp\/game\/starlight-dodger\/export/, '导出错误必须带出路径');
  assert.equal(btnByText(container, '导出 ZIP').disabled, false, '失败后导出按钮恢复可用');

  const restored = await mountWorkbench(t, {
    seed: { ...GAME_SEED, 'mycreator.game.viewport.v1': 'portrait' },
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: [{ dir: 'old-game', title: 'Old Game', buildPath: 'old-game/build/index.html', orientation: 'landscape', slots: [], lastBuild: null, versionsCount: 0 }],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: 1 },
      }),
      workspace_read: () => ({ ok: true, content: '<h1>OLD</h1>' }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  const active = restored.container.querySelector('.mc-pane-head .mc-btn.active');
  assert.ok(active && active.textContent.includes('竖屏'), '重新进入必须恢复上次的视口预设');
});

test('P2 回归：草稿按「作品 ID + 文件」键自动保存且仅同一作品可恢复', async (t) => {
  const handlers = {
    novel_scan: () => novelScan([chapter(1)]),
    novel_committed_summary: () => committedNovelSummary([chapter(1)]),
    novel_file_read: () => ({ ok: true, content: '磁盘正文' }),
  };
  const first = await mountNovelWorkbench(t, { fakeTimers: true, handlers });
  await flush();
  await click(btnByText(first.container, '写作编辑'));
  await act(async () => { setInputValue(first.dom, editorOf(first.container), '草稿正文'); });
  await act(async () => { await first.runNextTimer((s) => s.ms === 400); });

  const key = novelDraftKey(NOVEL_A, '正文/第1章.md');
  const raw = first.dom.window.localStorage.getItem(key);
  assert.ok(raw, '草稿必须写入以作品 ID 与文件为键的本地存储');
  assert.equal(JSON.parse(raw).content, '草稿正文');

  const legacyKey = 'mycreator.novel.draft.v1:/tmp/novel:正文/第1章.md';
  const second = await mountNovelWorkbench(t, {
    works: [NOVEL_A, NOVEL_B], work: NOVEL_B,
    seed: { 'mycreator.active_workspace.v1': '/tmp/novel', [key]: raw, [legacyKey]: raw }, handlers,
  });
  await click(btnByText(second.container, '写作编辑'));
  assert.equal(dialogAction(second.container, 'restore'), null, 'B 的同名文件不得读取 A 或旧路径草稿');
  assert.equal(editorOf(second.container).value, '磁盘正文');
  assert.equal(second.dom.window.localStorage.getItem(legacyKey), raw, '不清理旧路径草稿');

  await click(btnByText(second.container, '我的作品'));
  await openNovelWork(second.container, NOVEL_A, { recoverDraft: true });
  assert.ok(second.container.querySelector('.mc-modal'), '重新打开同一文件时必须提示存在本地草稿');
  await act(async () => second.dom.window.dispatchEvent(new second.dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true })));
  assert.equal(dialogAction(second.container, 'restore'), null, '关闭提示不等于丢弃');
  assert.equal(second.dom.window.localStorage.getItem(key), raw);
  await click(btnByText(second.container, '我的作品'));
  await openNovelWork(second.container, NOVEL_A, { recoverDraft: true });
  assert.equal(second.dom.window.localStorage.getItem(key), raw, '重新打开时恢复记录仍在');
  await click(dialogAction(second.container, 'restore'));
  await flush();
  await click(btnByText(second.container, '写作编辑'));
  assert.equal(editorOf(second.container).value, '草稿正文', '恢复后编辑器载入草稿');
  assert.equal(btnByText(second.container, '保存修改').disabled, false, '恢复的草稿视为未保存修改');
});

test('P5 回归：章节自然序、首末章禁用与统计口径同源', async (t) => {
  const reads = [];
  const copy = { ...chapter(2, 800), name: '第2章.副本.md', path: '正文/第2章.副本.md' };
  const draft = { path: '.novel/runs/fixture/draft.md', name: 'draft.md', view: 'runs', ext: '.md', words: 900, readonly: true };
  const files = [
    chapter(1), chapter(10, 300), chapter(2, 200), chapter(11), copy, draft,
    { path: '素材/封面.png', name: '封面.png', view: 'other', ext: '.png', size: 900000 },
  ];
  let unavailable = false;
  const { container, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan(files),
      novel_status: () => initializedNovelStatus('测试小说', 11, { counts: { chapterCount: 11, totalWords: 9200 } }),
      novel_committed_summary: () => unavailable ? { ok: false, error: { code: 'novel_read_failed', message: '无法读取已提交的第 10 章' } }
        : committedNovelSummary([chapter(10, 300), chapter(2, 200)]),
      novel_file_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}` }; },
    },
  });
  await flush();
  assert.deepEqual(reads, [chapter(2).path], '默认选最早已提交章，不选同目录的未提交第 1 章');
  const chapterNames = [...container.querySelectorAll('.mc-file-btn .mc-ellipsis')]
    .map((n) => n.textContent)
    .filter((name) => name.endsWith('章.md'));
  assert.deepEqual(chapterNames, ['第1章.md', '第2章.md', '第10章.md', '第11章.md'], '物理文件仍按自然序显示');
  assert.deepEqual([...container.querySelectorAll('.mc-novel-card-index')].map((n) => n.textContent), ['02', '10']);
  const filePanel = container.querySelector('.mc-novel-files');
  assert.match(filePanel.textContent, /全书字数\s*500.*正文章节\s*2/, '正式字数和章数都来自已提交清单');
  assert.match(filePanel.textContent, /仅已提交正文计入字数/);

  const prev = btnByText(filePanel, '上一章');
  const next = btnByText(filePanel, '下一章');
  assert.equal(prev.disabled, true, '首章禁用上一章');
  assert.equal(next.disabled, false, '首章可点下一章');

  await click(next);
  assert.equal(reads.at(-1), chapter(10).path, '第2章之后是第10章，排除副本等文件');
  assert.equal(next.disabled, true, '末章禁用下一章');
  assert.equal(prev.disabled, false, '末章可点上一章');
  const copyRow = btnByText(filePanel, copy.name);
  assert.match(copyRow.textContent, /未提交/);
  await click(copyRow);
  assert.equal(reads.at(-1), copy.path);
  assert.equal(prev.disabled && next.disabled, true, '非正式文件不能参加章导航');
  await click(btnByText(filePanel, draft.name));
  assert.equal(reads.at(-1), draft.path);

  unavailable = true;
  await click(btnByText(filePanel.querySelector('.mc-novel-files-toolbar'), '刷新'));
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_committed_summary').length, 2);
  assert.equal(container.querySelector('.mc-novel-card-index'), null);
  assert.equal(filePanel.querySelector('.mc-status-pill'), null, '查询失败时既不回退扫描也不伪装为零');
  assert.match(filePanel.querySelector('.mc-novel-summary-error').textContent, /无法读取已提交的第 10 章/);
  assert.equal(btnByText(filePanel, draft.name).getAttribute('aria-current'), 'true', '摘要失败不清空物理文件选择');
});

test('小说文件默认预览首章细纲，隐藏阅读注释且不修改编辑源文', async (t) => {
  const first = novelOutlineFile(1);
  const longName = `${'超长路径'.repeat(40)}.json`;
  const longFile = { path: `追踪/${longName}`, name: longName, view: 'tracking', readonly: true };
  const source = '# 本章目标\n\n<!-- 模板说明\n```\n隐藏多行注释\n-->\n读<!-- 行内说明 -->者与 `<!-- 行内字面量 -->`\n\n````md\n```\n<!-- 围栏字面量 -->\n````\n<img src="https://example.invalid/should-not-load">';
  const { container, fetchCalls, dom } = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => initializedNovelStatus(NOVEL_A.title, 0, { templateId: 'wuxia-jinyong', outline: readyNovelOutline(1) }),
      novel_scan: () => novelScan([novelOutlineFile(10), chapter(1), first, longFile]),
      novel_file_read: () => ({ ok: true, content: source }),
    },
  });
  assert.equal(btnByText(container, '收起文件面板').getAttribute('aria-expanded'), 'true');
  const quickPrompt = container.querySelector('.mc-novel-quick-instruction');
  const manualPrompt = container.querySelector('.mc-novel-manual details');
  assert.equal(quickPrompt.open, false, '补充要求保持选填和可折叠');
  assert.equal(manualPrompt.open, false, '手动写作与快捷写作相互独立');
  await click(quickPrompt.querySelector('summary'));
  await click(manualPrompt.querySelector('summary'));
  const quickInput = quickPrompt.querySelector('.mc-novel-prompt-field .mc-textarea');
  const manualInput = manualPrompt.querySelector('.mc-novel-prompt-field .mc-textarea');
  assert.equal(quickPrompt.open, true);
  assert.equal(quickInput.maxLength, 1500);
  assert.equal(manualInput.maxLength, quickInput.maxLength);
  assert.equal(quickInput.parentElement.className, manualInput.parentElement.className, '共用小说输入容器');
  await act(async () => { quickInput.focus(); });
  assert.ok(container.ownerDocument.activeElement === quickInput, '展开后可聚焦输入');
  await act(async () => { setInputValue(dom, quickInput, '快捷草稿'); });
  await act(async () => { setInputValue(dom, manualInput, '手动草稿'); });
  await click(quickPrompt.querySelector('summary'));
  await click(quickPrompt.querySelector('summary'));
  assert.equal(quickInput.value, '快捷草稿');
  assert.equal(manualInput.value, '手动草稿');
  assert.equal(dom.window.sessionStorage.getItem(`mycreator.novel.quick.draft.v1:${NOVEL_A.novelId}`), '快捷草稿');
  assert.equal(dom.window.localStorage.getItem(novelPromptKey(NOVEL_A)), '手动草稿');
  const promptCss = container.querySelector('style[data-plugin]').textContent;
  assert.match(promptCss, /\.mc-novel-prompt-field \.mc-textarea[^}]*width:\s*100%[^}]*min-width:\s*0/);
  assert.match(promptCss, /\.mc-novel-prompt-field:focus-within[^}]*var\(--mc-control-focus\)/);
  assert.deepEqual(fetchCalls.filter(({ action }) => action === 'novel_file_read').map(({ path }) => path), [first.path]);
  assert.equal(container.querySelector('.mc-file-btn[aria-current="true"] .mc-ellipsis').title, first.path);
  const reader = container.querySelector('.mc-novel-reader');
  assert.equal(reader.querySelector('h1').textContent, '本章目标');
  assert.match(reader.textContent, /读者与/);
  assert.doesNotMatch(reader.textContent, /模板说明|隐藏多行注释|行内说明/);
  assert.equal(reader.querySelector('p code').textContent, '<!-- 行内字面量 -->');
  assert.equal(reader.querySelector('pre code').textContent, '```\n<!-- 围栏字面量 -->');
  assert.equal(reader.querySelector('img'), null, '原始 HTML 不执行');
  assert.equal(container.querySelector(`.mc-file-btn .mc-ellipsis[title="${longFile.path}"]`).textContent, longName);
  assert.match(btnByText(container, longName).querySelector('.mc-readonly-tag').textContent, /只读/);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-novel-files\s*\{[^}]*gap:\s*var\(--mc-space-3\)/);
  assert.match(css, /\.mc-novel-files\s+\.mc-split\.files-first\s*\{[^}]*minmax\(0,\s*2fr\)\s+minmax\(0,\s*5fr\)/);
  assert.match(css, /\[data-layout="compact"\]\s+\.mc-novel-files\s+\.mc-split\.files-first\s*\{[^}]*minmax\(0,\s*1fr\)/);
  assert.match(css, /\.mc-novel-files\s+\.mc-file-btn:focus-visible\s*\{[^}]*var\(--mc-control-focus\)/);
  await click(btnByText(container, '写作编辑'));
  assert.equal(editorOf(container).value, source);
  assert.equal(fetchCalls.some(({ action }) => action === 'novel_file_write'), false);
});

test('小说文件默认选择期间以人工和折叠为准，空目录无额外读取', async (t) => {
  const outline = novelOutlineFile(1);
  const selected = novelOutlineFile(2);
  const held = [];
  const { container, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([outline, selected]),
      novel_file_read: (body, init) => body.path === outline.path ? new Promise((resolve) => { held.push({ resolve, signal: init.signal }); })
        : { ok: true, content: '人工选择内容' },
    },
  });
  await click(btnByText(container, selected.name));
  assert.equal(held[0].signal.aborted, true, '人工选择取消过期自动读取');
  await act(async () => held[0].resolve({ ok: true, content: '过期预览' }));
  assert.equal(container.querySelector('.mc-novel-reader').textContent, '人工选择内容');
  await click(btnByText(container, '我的作品'));
  await openNovelWork(container, NOVEL_A);
  assert.equal(held.length, 2, '新详情重新执行默认加载');

  await click(btnByText(container, '收起文件面板'));
  assert.equal(held[1].signal.aborted, true, '折叠取消尚未完成的预览');
  await act(async () => held[1].resolve({ ok: true, content: '折叠后的迟到预览' }));
  await click(btnByText(container.querySelector('.mc-novel-files-toolbar'), '刷新'));
  assert.equal(btnByText(container, '展开文件面板').getAttribute('aria-expanded'), 'false');
  assert.equal(container.querySelector('.mc-file-btn'), null);
  await click(btnByText(container, '展开文件面板'));
  assert.equal(container.querySelector('.mc-file-btn[aria-current="true"]'), null);
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_file_read').length, 3, '重新展开不重启取消的自动选择');
  const empty = await mountNovelWorkbench(t, { handlers: { novel_scan: () => novelScan([]) } });
  assert.equal(btnByText(empty.container, '收起文件面板').getAttribute('aria-expanded'), 'true');
  assert.ok(empty.container.querySelector('.mc-novel-files .mc-pane-body .mc-empty-inline'));
  assert.equal(empty.fetchCalls.some(({ action }) => action === 'novel_file_read'), false);
});

test('小说保存回执只清除保存的快照，保留等待期间新编辑', async (t) => {
  const writes = [];
  const path = chapter(1).path;
  let finishSave;
  const { container, dom, runNextTimer } = await mountNovelWorkbench(t, {
    fakeTimers: true,
    handlers: {
      novel_scan: () => novelScan([chapter(1)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1)]),
      novel_file_read: () => ({ ok: true, content: '初始磁盘内容' }),
      novel_file_write: (body) => new Promise((resolve) => { writes.push(body.content); finishSave = resolve; }),
    },
  });
  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '发送保存的文字'); });
  await act(async () => { await runNextTimer(({ ms }) => ms === 400); });
  await click(btnByText(container, '保存修改'));
  assert.deepEqual(writes, ['发送保存的文字']);
  await act(async () => { setInputValue(dom, editorOf(container), '等待时又继续输入'); });
  await act(async () => { await runNextTimer(({ ms }) => ms === 400); });
  await act(async () => finishSave({ ok: true, path }));
  assert.equal(editorOf(container).value, '等待时又继续输入');
  assert.equal(btnByText(container, '保存修改').disabled, false);
  assert.equal(JSON.parse(dom.window.localStorage.getItem(novelDraftKey(NOVEL_A, path))).content, '等待时又继续输入');
});


/* ===== 阶段 5.9 对话交接测试 T23–T25 ===== */

test('T23 游戏返回对话：优先恢复 handoff，持久化后切主区；布局不可用时可见失败', async (t) => {
  const handoff = { mode: 'game', workspace: '/tmp/handoff-game', sessionId: 'session-game', savedAt: 1 };
  const restored = await mountWorkbench(t, {
    seed: {
      'mycreator.handoff.v1': JSON.stringify(handoff),
      'mycreator.active_mode.v1': 'image',
      'mycreator.active_workspace.v1': '/tmp/stale',
    },
  });
  await flush();
  assert.equal(restored.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '游戏');
  assert.equal(restored.container.querySelector('.mc-workspace-bar .mc-input').value, '/tmp/handoff-game');
  await click(btnByText(restored.container, '返回对话'));
  await flush();
  assert.deepEqual(restored.layoutCalls, [null]);
  const saved = JSON.parse(restored.dom.window.localStorage.getItem('mycreator.handoff.v1'));
  assert.equal(saved.mode, 'game');
  assert.equal(saved.workspace, '/tmp/handoff-game');
  assert.equal(saved.sessionId, 'session-game');
  assert.match(restored.dom.window.document.querySelector('[data-mc-page-notice]').textContent, /未找到该工作区的会话/);

  const unavailable = await mountWorkbench(t, {
    withLayout: false,
    seed: { 'mycreator.handoff.v1': JSON.stringify(handoff) },
  });
  await flush();
  await click(btnByText(unavailable.container, '返回对话'));
  await flush();
  assert.deepEqual(unavailable.layoutCalls, []);
  assert.match(unavailable.container.querySelector('.mc-banner').textContent, /未挂载 layout/);
});

test('T23 小说旧路径交接与外部打开只进入书架，不改游戏目录', async (t) => {
  const handoff = { mode: 'novel', workspace: '/tmp/legacy-novel', sessionId: 'legacy-session', savedAt: 1 };
  const restored = await mountNovelWorkbench(t, {
    work: null,
    seed: {
      'mycreator.handoff.v1': JSON.stringify(handoff),
      'mycreator.active_mode.v1': 'image',
      'mycreator.active_workspace.v1': '/tmp/game',
    },
  });
  assert.equal(restored.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '小说');
  assert.ok(restored.container.querySelector('.mc-novel-library'));
  assert.equal(restored.container.querySelector('.mc-novel-composer'), null);
  assert.equal(restored.dom.window.localStorage.getItem('mycreator.active_workspace.v1'), '/tmp/game');

  const command = { action: 'open', mode: 'novel', workspace: '/tmp/legacy-novel', seq: 1 };
  for (const allModes of [true, false]) {
    let heartbeats = 0;
    const opened = await mountWorkbench(t, {
      allModes,
      seed: GAME_SEED,
      handlers: {
        novel_library_list: () => ({ ok: true, works: [NOVEL_A] }),
        // The first two heartbeats register the Client before the shell subscribes.
        heartbeat: () => ({ ok: true, heartbeat: {}, uiCommand: ++heartbeats === 3 ? command : null }),
      },
    });
    assert.deepEqual(opened.layoutCalls, ['mycreator']);
    assert.equal(opened.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, allModes ? '小说' : '灵感');
    assert.equal(Boolean(opened.container.querySelector('.mc-novel-library')), allModes);
    assert.equal(opened.container.querySelector('.mc-workspace-bar'), null);
    assert.equal(opened.container.querySelector('.mc-novel-composer'), null);
    assert.equal(opened.dom.window.localStorage.getItem('mycreator.active_workspace.v1'), '/tmp/game');
    assert.equal(opened.fetchCalls.some((body) => body.workspace === command.workspace || body.activeWorkspace === command.workspace || body.action === 'novel_scan'), false);
  }
});

const aiWaitReply = (text = '优化后的提示词') => (body) => ({
  ok: true,
  completed: true,
  reason: 'idle',
  sessionId: body.sessionId,
  text,
});

const pendingResponse = (init) => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  return { promise, resolve, reject };
};

async function openPolishDialog(t, options = {}, prompt = '一只猫') {
  const mounted = await mountWorkbench(t, options);
  await flush();
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  assert.ok(textarea, '媒体提示词输入框应存在');
  await act(async () => { setInputValue(mounted.dom, textarea, prompt); });
  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal, 'AI 润色应打开会话选择弹窗');
  return { ...mounted, modal };
}

test('AI 润色先打开会话选择弹窗，Escape/取消/遮罩均不创建会话或投递', async (t) => {
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
  });
  let modal = mounted.modal;
  assert.equal(modal.querySelectorAll('select').length, 0, '会话弹窗不得使用原生 select');
  assert.match(modal.textContent, /A 会话/);
  assert.match(modal.textContent, /新建会话/);
  assert.equal(modal.querySelector('.mc-session-confirm').disabled, true, '未选会话时不可确认');
  assert.equal(modal.contains(mounted.dom.window.document.activeElement), true, '打开后焦点应进入弹窗');
  await act(async () => {
    mounted.dom.window.dispatchEvent(new mounted.dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
  });
  assert.equal(
    mounted.dom.window.document.activeElement,
    modal.querySelector('.mc-session-cancel'),
    '焦点陷阱应在首尾控件间循环',
  );
  const sessionCalls = () => mounted.fetchCalls.filter((body) => ['session_prepare_images', 'session_create', 'session_prompt'].includes(body.action));
  assert.equal(sessionCalls().length, 0, '确认前不得调用会话 Host 动作');

  await act(async () => {
    mounted.dom.window.dispatchEvent(new mounted.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(sessionCalls().length, 0);
  assert.match(mounted.container.querySelector('.mc-toast').textContent, /已取消，AI 指令未发送/);

  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(modal.querySelector('.mc-session-cancel'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(sessionCalls().length, 0);

  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(modal.parentElement);
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(sessionCalls().length, 0);
});

test('选择已有会话投递润色提示词，等待完成后回填并查看对话或返回交接', async (t) => {
  const prompts = [];
  const waits = [];
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => {
        prompts.push(body);
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 12 };
      },
      session_wait: (body) => {
        waits.push(body);
        return { ok: true, completed: true, reason: 'idle', sessionId: body.sessionId, text: '优化后的猫提示词' };
      },
    },
  });
  const modal = mounted.modal;
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  assert.equal(modal.querySelector('.mc-session-confirm').disabled, false);
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(prompts.length, 1);
  assert.equal(waits.length, 1);
  assert.deepEqual(waits[0], { action: 'session_wait', sessionId: 'session-a', afterSeq: 12 });
  assert.equal(prompts[0].sessionId, 'session-a');
  assert.equal(
    prompts[0].prompt,
    '请帮我把以下图片提示词润色得更具画面感和镜头细节：\n一只猫\n\n最后只需要给出润色提示词，不需要其他信息。',
  );
  assert.equal(typeof prompts[0].requestId, 'string');
  assert.ok(prompts[0].requestId.length > 0);
  assert.equal(mounted.fetchCalls.some((body) => body.action === 'session_create'), false);
  assert.equal(mounted.container.querySelector('.mc-composer .mc-textarea').value, '优化后的猫提示词');

  const success = mounted.container.querySelector('.mc-dispatch-success');
  assert.ok(success, '成功提示必须持久显示');
  assert.match(success.textContent, /已发送到对话/);
  assert.ok(mounted.container.querySelector('.mc-composer'), '工作台不得被自动切走');
  await click(btnByText(success, '查看对话'));
  await flush();
  assert.deepEqual(mounted.openSessionCalls, ['session-a']);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), success, '投递成功提示不应因缺少跳转能力回滚');

  await click(btnByText(mounted.container, '返回对话'));
  await flush();
  const saved = JSON.parse(mounted.dom.window.localStorage.getItem('mycreator.handoff.v1'));
  assert.equal(saved.sessionId, 'session-a');
});

test('会话列表为空时仍可新建会话，并按创建、受理、等待依次完成发送', async (t) => {
  const sequence = [];
  const prompts = [];
  const waits = [];
  let finishWait;
  const mounted = await openPolishDialog(t, {
    handlers: {
      session_create: () => {
        sequence.push('create');
        return { ok: true, sessionId: 'session-new' };
      },
      session_prompt: (body) => {
        sequence.push('prompt');
        prompts.push(body);
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 8 };
      },
      session_wait: (body, init) => {
        sequence.push('wait');
        waits.push(body);
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
    },
  });
  const modal = mounted.modal;
  assert.match(modal.textContent, /暂无可选会话/);
  const newOption = modal.querySelector('.mc-session-option-new');
  assert.ok(newOption);
  await click(newOption);
  assert.equal(modal.querySelector('.mc-session-confirm').disabled, false);
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.deepEqual(sequence, ['create', 'prompt', 'wait']);
  assert.equal(prompts[0].sessionId, 'session-new');
  assert.deepEqual(waits[0], { action: 'session_wait', sessionId: 'session-new', afterSeq: 8 });
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  const veil = mounted.container.querySelector('.mc-composer-input > .mc-ai-veil');
  assert.ok(veil);
  assert.match(veil.textContent, /正在等待「session-new」回复/);
  await click(btnByText(veil, '打开 DeepSeek 对话'));
  assert.deepEqual(mounted.openSessionCalls, ['session-new'], '新建会话的遮罩按钮必须跳到该新会话');
  assert.ok(finishWait);
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'session-new', text: '新建会话润色结果' });
  });
  await flush();
  assert.match(mounted.container.querySelector('.mc-dispatch-success').textContent, /已发送到对话/);
  assert.equal(textarea.value, '新建会话润色结果');
});

test('新建会话后投递失败保留弹窗，重试复用同一会话与 requestId', async (t) => {
  let promptAttempts = 0;
  const prompts = [];
  const mounted = await openPolishDialog(t, {
    handlers: {
      session_create: () => ({ ok: true, sessionId: 'session-retry' }),
      session_prompt: (body) => {
        prompts.push(body);
        promptAttempts += 1;
        return promptAttempts === 1
          ? { ok: false, error: { message: '投递暂时失败' } }
          : { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 9 };
      },
      session_wait: aiWaitReply('重试后的润色结果'),
    },
  });
  const modal = mounted.modal;
  await click(modal.querySelector('.mc-session-option-new'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.ok(mounted.container.querySelector('.mc-session-modal'), '失败后弹窗必须保留');
  assert.match(modal.querySelector('.mc-notice.error').textContent, /投递暂时失败/);
  const confirm = modal.querySelector('.mc-session-confirm');
  assert.match(confirm.textContent, /重试发送/);
  assert.equal(confirm.disabled, false);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);

  await click(confirm);
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.fetchCalls.filter((body) => body.action === 'session_create').length, 1);
  assert.equal(prompts.length, 2);
  assert.equal(prompts[0].sessionId, 'session-retry');
  assert.equal(prompts[1].sessionId, 'session-retry');
  assert.equal(prompts[0].requestId, prompts[1].requestId);
  assert.equal(mounted.fetchCalls.filter((body) => body.action === 'session_wait').length, 1);
  assert.equal(mounted.fetchCalls.find((body) => body.action === 'session_wait').afterSeq, 9);
  assert.match(mounted.container.querySelector('.mc-dispatch-success').textContent, /已发送到对话/);
  assert.equal(mounted.container.querySelector('.mc-composer .mc-textarea').value, '重试后的润色结果');
});

test('媒体润色携带上传参考图与作品图，按落盘路径生成关联图片提示词', async (t) => {
  const work = {
    id: 'work-image',
    submissionId: 'submission-image',
    type: 'image',
    status: 'succeeded',
    prompt: '森林角色',
    model: 'image-01',
    channelId: 'minimax',
    createdAt: 1,
    artifacts: [{ url: '/api/mycreator/asset?path=work.png', state: 'available', kind: 'image' }],
  };
  let prepareRequest;
  const prompts = [];
  const imageBrowser = pngBrowserFixture();
  const mounted = await mountWorkbench(t, {
    imageBrowser: imageBrowser.globals,
    seed: {
      'mycreator.active_workspace.v1': '/tmp/ws',
      'mycreator.works.v1': JSON.stringify([work]),
    },
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/ws' }],
    handlers: {
      session_prepare_images: (body) => {
        prepareRequest = body;
        return {
          ok: true,
          images: body.images.map((image, index) => ({
            role: image.role,
            name: image.name,
            path: `/tmp/ws/.mycreator/attachments/${index === 0 ? 'work.png' : 'upload.png'}`,
          })),
        };
      },
      session_prompt: (body) => {
        prompts.push(body);
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 17 };
      },
      session_wait: aiWaitReply('猫的优化提示词'),
    },
  });
  await flush();
  await click(btnByText(mounted.container, '设为参考'));

  assert.equal(mounted.container.querySelector('.mc-ref-strip input[type="file"]'), null, '槽位不得再直接放置文件输入');
  const openPicker = mounted.container.querySelector('.mc-ref-add[data-slot-role="reference"]');
  assert.ok(openPicker, '应存在打开参考图选择器的入口');
  await click(openPicker);
  const picker = mounted.container.querySelector('.mc-image-picker');
  assert.ok(picker, '应打开图片选择弹窗');
  const fileInput = picker.querySelector('input[type="file"]');
  assert.ok(fileInput, '弹窗内应提供本地图片输入');
  await chooseImageFiles(mounted.dom, fileInput, [new File([pngFixture()], 'upload.png', { type: 'image/png' })]);
  for (let waited = 0; waited < 20 && !picker.querySelector('.mc-image-picker-card[data-source="local"]'); waited += 1) {
    await flush();
  }
  const localCard = picker.querySelector('.mc-image-picker-card[data-source="local"]');
  assert.ok(localCard, '本地图片应成为候选卡片');
  assert.equal(mounted.container.querySelectorAll('.mc-ref-slot.filled').length, 1, '确认前不得写入草稿');
  await click(localCard);
  await click(picker.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(mounted.container.querySelectorAll('.mc-ref-slot.filled').length, 2, '作品图与上传图都应成为参考图');

  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await act(async () => { setInputValue(mounted.dom, textarea, '一只猫'); });
  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(prepareRequest.workspace, '/tmp/ws');
  assert.equal(prepareRequest.images.length, 2);
  assert.equal(prepareRequest.images[0].role, 'reference');
  assert.equal(prepareRequest.images[0].url, '/api/mycreator/asset?path=work.png');
  assert.match(prepareRequest.images[1].url, /^data:image\/png;base64,/);
  assert.equal(prompts.length, 1);
  assert.equal(
    prompts[0].prompt,
    '关联图片：/tmp/ws/.mycreator/attachments/work.png,/tmp/ws/.mycreator/attachments/upload.png，基于 “一只猫” 提示词优化\n\n最后只需要给出润色提示词，不需要其他信息。',
  );
  assert.equal(prompts[0].prompt.includes('data:image'), false);
  assert.equal(textarea.value, '猫的优化提示词');
  assert.equal(mounted.container.querySelectorAll('.mc-ref-slot.filled').length, 2, '回填提示词不得清空参考图');
});

test('无当前工作区时带图润色仍按 Host 返回的落盘路径投递', async (t) => {
  const work = {
    id: 'work-image-no-workspace',
    submissionId: 'submission-image-no-workspace',
    type: 'image',
    status: 'succeeded',
    prompt: '森林角色',
    createdAt: 1,
    artifacts: [{ url: '/api/mycreator/asset?path=work.png', state: 'available', kind: 'image' }],
  };
  let prepareRequest;
  const prompts = [];
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([work]) },
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prepare_images: (body) => {
        prepareRequest = body;
        return { ok: true, images: body.images.map((image, index) => ({ ...image, path: `/tmp/state/attachments/img-${index}.png` })) };
      },
      session_prompt: (body) => {
        prompts.push(body);
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 18 };
      },
      session_wait: aiWaitReply('无工作区润色结果'),
    },
  });
  await flush();
  await click(btnByText(mounted.container, '设为参考'));
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await act(async () => { setInputValue(mounted.dom, textarea, '一只猫'); });
  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(Object.hasOwn(prepareRequest, 'workspace'), false);
  assert.equal(prompts.length, 1);
  assert.equal(
    prompts[0].prompt,
    '关联图片：/tmp/state/attachments/img-0.png，基于 “一只猫” 提示词优化\n\n最后只需要给出润色提示词，不需要其他信息。',
  );
  assert.equal(textarea.value, '无工作区润色结果');
});

test('图片准备失败时保留弹窗且不创建会话或调用 prompt', async (t) => {
  const work = {
    id: 'work-image-fail',
    submissionId: 'submission-image-fail',
    type: 'image',
    status: 'succeeded',
    prompt: '森林角色',
    createdAt: 1,
    artifacts: [{ url: '/api/mycreator/asset?path=work.png', state: 'available', kind: 'image' }],
  };
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([work]) },
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prepare_images: () => ({ ok: false, error: { message: '图片落盘失败' } }),
      session_create: () => {
        throw new Error('图片失败后不得创建会话');
      },
      session_prompt: () => {
        throw new Error('图片失败后不得投递提示词');
      },
    },
  });
  await flush();
  await click(btnByText(mounted.container, '设为参考'));
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await act(async () => { setInputValue(mounted.dom, textarea, '一只猫'); });
  await click(btnByText(mounted.container, 'AI 润色'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.ok(mounted.container.querySelector('.mc-session-modal'), '图片失败后必须保留弹窗');
  assert.match(modal.querySelector('.mc-notice.error').textContent, /图片落盘失败/);
  assert.deepEqual(
    mounted.fetchCalls
      .filter((body) => ['session_prepare_images', 'session_create', 'session_prompt'].includes(body.action))
      .map((body) => body.action),
    ['session_prepare_images'],
  );
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
});

test('投递中取消会中止 Host 请求，重复确认不会重复入队', async (t) => {
  let promptSignal;
  let markStarted;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (_body, init) => {
        promptSignal = init?.signal;
        markStarted();
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('请求已取消'), { name: 'AbortError' }));
          }, { once: true });
        });
      },
    },
  });
  const modal = mounted.modal;
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  const confirm = modal.querySelector('.mc-session-confirm');
  await act(async () => { confirm.click(); confirm.click(); });
  await started;
  assert.equal(mounted.fetchCalls.filter((body) => body.action === 'session_prompt').length, 1);
  assert.equal(confirm.disabled, true);
  await click(modal.querySelector('.mc-session-cancel'));
  await flush();
  assert.equal(promptSignal.aborted, true, '取消必须传播到 Host 请求信号');
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  assert.match(mounted.container.querySelector('.mc-toast').textContent, /已取消/);
});

test('查看对话在 uiWorkspace 缺失时回退布局并提示手动选择，成功提示保持不变', async (t) => {
  const mounted = await openPolishDialog(t, {
    withUiWorkspace: false,
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 19 }),
      session_wait: aiWaitReply('回退路径的润色结果'),
    },
  });
  const modal = mounted.modal;
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  const success = mounted.container.querySelector('.mc-dispatch-success');
  assert.ok(success);
  await click(btnByText(success, '查看对话'));
  await flush();
  assert.deepEqual(mounted.layoutCalls, [null]);
  assert.equal(mounted.openSessionCalls.length, 0);
  assert.match(success.textContent, /已发送到对话/);
  assert.match(mounted.container.textContent, /已返回对话，请手动选择目标会话/);
});

test('媒体润色等待期间在提示词输入框显示遮罩，完成后回填并随后显示成功提示', async (t) => {
  let waitRequest;
  let finishWait;
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 21 }),
      session_wait: (body, init) => {
        waitRequest = body;
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
    },
  });
  const modal = mounted.modal;
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  const polishButton = btnByText(mounted.container, 'AI 润色');
  assert.ok(polishButton);
  assert.equal(polishButton.disabled, true, 'AI 等待期间发起按钮必须禁用');
  assert.equal(polishButton.getAttribute('aria-disabled'), 'true');
  assert.equal(polishButton.getAttribute('aria-busy'), null, '发起按钮不得显示 loading 状态');
  assert.equal(polishButton.querySelector('.mc-spinner'), null);
  const generateButton = mounted.container.querySelector('.mc-send-circle');
  assert.ok(generateButton);
  assert.equal(generateButton.disabled, true, 'AI 等待期间立即生成必须置灰不可点击');
  assert.match(generateButton.textContent, /立即生成/);
  const promptHost = textarea.closest('.mc-composer-input');
  const promptVeil = promptHost?.querySelector('.mc-ai-veil');
  assert.ok(promptVeil, '等待期间必须用遮罩覆盖提示词输入框');
  assert.match(promptVeil.textContent, /正在等待「A 会话」回复/);
  assert.equal(textarea.readOnly, true);
  const css = mounted.container.querySelector('style[data-plugin]')?.textContent || '';
  assert.match(css, /--mc-ai-veil:\s*rgba\(/, '输入遮罩必须使用灰色主题变量');
  assert.match(css, /\.mc-ai-veil\s*\{[^}]*background:\s*var\(--mc-ai-veil\)/, '输入遮罩必须消费灰色主题变量');
  await click(btnByText(promptVeil, '打开 DeepSeek 对话'));
  assert.deepEqual(mounted.openSessionCalls, ['session-a'], '遮罩按钮必须跳到目标会话');
  assert.equal(textarea.value, '一只猫', '等待期间不得提前回填');
  assert.deepEqual(waitRequest, { action: 'session_wait', sessionId: 'session-a', afterSeq: 21 });

  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'session-a', text: '等待完成后的提示词' });
  });
  await flush();

  const success = mounted.container.querySelector('.mc-dispatch-success');
  assert.ok(success, '等待完成后才显示成功提示');
  assert.match(success.textContent, /已发送到对话/);
  assert.equal(textarea.value, '等待完成后的提示词');
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '等待完成后必须移除输入遮罩');
  assert.equal(textarea.readOnly, false);
  assert.equal(btnByText(mounted.container, 'AI 润色').getAttribute('aria-busy'), null);
  assert.equal(btnByText(mounted.container, 'AI 处理中'), undefined);
  assert.equal(btnByText(mounted.container, 'AI 润色').disabled, false);
  assert.equal(mounted.container.querySelector('.mc-send-circle').disabled, false);
});

test('媒体生成进行期间禁用 AI 润色入口，生成结束后恢复', async (t) => {
  let finishGenerate;
  let generateRequest;
  const mounted = await mountWorkbench(t, {
    handlers: {
      prepare: (body) => ({ ok: true, submission: { id: body.submissionId } }),
      generate: (body, init) => {
        generateRequest = body;
        const pending = pendingResponse(init);
        finishGenerate = pending.resolve;
        return pending.promise;
      },
    },
  });
  await flush();
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await act(async () => { setInputValue(mounted.dom, textarea, '生成并发检查'); });
  assert.equal(btnByText(mounted.container, 'AI 润色').disabled, false);
  await click(mounted.container.querySelector('.mc-send-circle'));
  await flush();

  assert.ok(generateRequest, '应立即发起生成请求');
  const polish = btnByText(mounted.container, 'AI 润色');
  assert.equal(polish.disabled, true, '媒体生成期间必须禁用 AI 润色入口');
  assert.equal(polish.getAttribute('aria-busy'), null);
  await click(polish);
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  await act(async () => {
    finishGenerate({
      ok: true,
      submission: {
        id: generateRequest.submissionId,
        state: 'accepted',
        task: { id: 'task-concurrency', status: 'queued', artifacts: [] },
      },
    });
  });
  await flush();
  assert.equal(btnByText(mounted.container, 'AI 润色').disabled, false, '生成结束后恢复 AI 入口');
});

test('等待超时移除输入遮罩、显示查看对话提示且不回填', async (t) => {
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 22 }),
      session_wait: (body) => ({ ok: true, completed: false, reason: 'timeout', sessionId: body.sessionId }),
    },
  });
  const modal = mounted.modal;
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  assert.equal(textarea.value, '一只猫');
  const notice = mounted.container.querySelector('.mc-dispatch-incomplete');
  assert.ok(notice, '未完成必须显示回退提示');
  assert.match(notice.textContent, /等待 AI 回复超时（10 分钟）/);
  assert.equal(mounted.fetchCalls.filter((body) => body.action === 'session_prompt').length, 1, '超时不得重发提示词');
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '等待结束后移除输入遮罩');
  assert.equal(mounted.openSessionCalls.length, 0);
  await click(btnByText(notice, '查看对话'));
  assert.deepEqual(mounted.openSessionCalls, ['session-a']);
});

test('等待需要审批或提问时移除输入遮罩、提示查看对话且不回填', async (t) => {
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 23 }),
      session_wait: (body) => ({ ok: true, completed: false, reason: 'input-required', sessionId: body.sessionId }),
    },
  });
  const modal = mounted.modal;
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  assert.equal(textarea.value, '一只猫');
  const notice = mounted.container.querySelector('.mc-dispatch-incomplete');
  assert.ok(notice);
  assert.match(notice.textContent, /确认或回答/);
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '等待结束后移除输入遮罩');
});

test('等待读取失败时移除输入遮罩、提示查看对话且不显示成功', async (t) => {
  const mounted = await openPolishDialog(t, {
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 24 }),
      session_wait: () => ({ ok: false, error: { message: '等待失败' } }),
    },
  });
  const modal = mounted.modal;
  const textarea = mounted.container.querySelector('.mc-composer .mc-textarea');
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  assert.equal(textarea.value, '一只猫');
  const notice = mounted.container.querySelector('.mc-dispatch-incomplete');
  assert.ok(notice);
  assert.match(notice.textContent, /未能确认 AI 回复/);
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '等待结束后移除输入遮罩');
});

test('等待期间发起另一个 AI 动作会被拒绝并提示忙碌', async (t) => {
  let finishWait;
  const mounted = await openPolishDialog(t, {
    seed: { 'mycreator.active_mode.v1': 'image', 'mycreator.active_workspace.v1': '/tmp/game' },
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: [{ dir: 'game-a', title: 'Game A', buildPath: 'game-a/build/index.html', hasBuild: true, slots: [] }],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: 1 },
      }),
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      preflight: () => ({ ok: true, report: {} }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 80 }),
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
    },
  });
  const modal = mounted.modal;
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('A 会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.ok(finishWait);
  await click([...mounted.container.querySelectorAll('.mc-mode-pill')].find((button) => button.textContent === '游戏'));
  await flush();
  const upgrade = btnByText(mounted.container, '让 AI 升级玩法与美术');
  assert.ok(upgrade, '切换游戏模式后应出现升级入口');
  await click(upgrade);
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null, '等待期间不得打开第二个会话选择弹窗');
  assert.match(mounted.container.querySelector('.mc-toast').textContent, /已有 AI 任务正在等待回复/);
  assert.equal(mounted.fetchCalls.filter((body) => body.action === 'session_wait').length, 1);
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'session-a', text: '媒体结果' });
  });
  await flush();
});

test('媒体润色图片收集按参考图、首帧、末帧排序并生成路径提示词', async () => {
  const ai = await import(pathToFileURL(new URL('../src/client/domain/ai-dispatch.ts', import.meta.url).pathname).href);
  const images = ai.collectMediaPolishImages({
    prompt: '',
    refs: [{ url: 'data:image/png;base64,AAA', name: 'upload.png', type: 'image' }],
    frames: {
      first: { url: '/api/mycreator/asset?path=first.png', name: 'first.png' },
      last: { url: '/api/mycreator/asset?path=last.png', name: 'last.png' },
    },
  });
  assert.deepEqual(images.map((image) => image.role), ['reference', 'first_frame', 'last_frame']);
  const text = ai.composeAiDispatchPrompt(
    { prompt: '请润色：\n一只猫', imagePrompt: '一只猫', images },
    ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png'],
  );
  assert.equal(text, '关联图片：/tmp/a.png,/tmp/b.png,/tmp/c.png，基于 “一只猫” 提示词优化');
  assert.equal(text.includes('data:'), false);
  assert.equal(ai.composeAiDispatchPrompt({ prompt: '请润色：\n一只猫', images: [] }, []), '请润色：\n一只猫');
  const outputOnly = '最后只需要给出润色提示词，不需要其他信息。';
  assert.equal(
    ai.composeAiDispatchPrompt({ prompt: '请润色：\n一只猫', imagePrompt: '一只猫', images, finalInstruction: outputOnly }, ['/tmp/a.png']),
    '关联图片：/tmp/a.png，基于 “一只猫” 提示词优化\n\n最后只需要给出润色提示词，不需要其他信息。',
  );
  assert.equal(
    ai.composeAiDispatchPrompt({ prompt: '请润色：\n一只猫', images: [], finalInstruction: outputOnly }, []),
    '请润色：\n一只猫\n\n最后只需要给出润色提示词，不需要其他信息。',
  );
});

test('参考图可直接删除，作品使用大弹窗且保存请求会打开本地目录', async (t) => {
  const items = [{
    id: 'w1',
    submissionId: 's1',
    taskId: 't1',
    type: 'image',
    status: 'succeeded',
    prompt: '森林角色',
    model: 'image-01',
    channelId: 'minimax',
    createdAt: 1,
    artifacts: [{ url: 'https://example.com/forest.png', state: 'available', kind: 'image' }],
  }];
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      pick_output_directory: () => ({ ok: true, kind: 'native', path: '/tmp/mycreator-output', cancelled: false }),
      download: () => ({ ok: true, dir: '/tmp/mycreator-output', saved: [{ index: 0, path: '/tmp/mycreator-output/forest.png' }], revealed: true }),
    },
  });
  await flush();

  await click(btnByText(container, '设为参考'));
  await click(container.querySelector('.mc-ref-slot.filled[data-slot-role="reference"] img'));
  assert.equal(container.querySelector('.mc-image-picker'), null, '点击参考图缩略图本体不得打开选择器');
  const remove = container.querySelector('.mc-ref-remove[aria-label^="删除参考图"]');
  assert.ok(remove, '参考图应有独立且具名的删除按钮');
  await click(remove);
  assert.equal(container.querySelector('.mc-ref-slot.filled'), null, '点击后参考图立即移除');
  assert.equal(container.querySelector('.mc-image-picker'), null, '删除参考图不得打开图片选择弹窗');

  await click(container.querySelector('.mc-tile-media'));
  const modal = container.querySelector('.mc-work-modal');
  assert.ok(modal, '作品详情必须使用大尺寸 Modal');
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-work-modal\s*\{[^}]*width:\s*min\(1120px, 96vw\)/);
  assert.match(css, /\.mc-lightbox-grid\s*\{[^}]*flex-direction:\s*column/);
  assert.ok(modal.querySelector('.mc-lightbox-media').compareDocumentPosition(modal.querySelector('.mc-lightbox-meta')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, '媒体必须位于提示词与操作区上方');
  await click([...modal.querySelectorAll('button')].find((button) => button.textContent?.includes('保存到本地')));
  await flush();
  assert.equal(fetchCalls.some((body) => body.action === 'pick_output_directory'), true, '保存前必须请求系统目录选择器');
  const download = fetchCalls.find((body) => body.action === 'download');
  assert.equal(download.outputDir, '/tmp/mycreator-output', '下载必须写入用户选择的目录');
  assert.equal(download.reveal, true, '保存到本地必须请求 Host 打开输出目录');
});

test('图片选择器只列可用图片作品，参考图按上限多选并标记已添加', async (t) => {
  const works = [
    { id: 'work-a', type: 'image', status: 'succeeded', prompt: '作品 A', model: 'model-a', createdAt: 40, artifacts: [{ url: 'https://example.com/a.png', state: 'available', kind: 'image' }] },
    { id: 'work-b', type: 'image', status: 'succeeded', prompt: '作品 B', model: 'model-b', createdAt: 30, artifacts: [{ url: 'https://example.com/b.png', state: 'available', kind: 'image' }] },
    { id: 'work-c', type: 'image', status: 'succeeded', prompt: '作品 C', model: 'model-c', createdAt: 20, artifacts: [{ url: 'https://example.com/c.png', state: 'available', kind: 'image' }] },
    { id: 'work-d', type: 'image', status: 'succeeded', prompt: '作品 D', model: 'model-d', createdAt: 10, artifacts: [{ url: 'https://example.com/d.png', state: 'available', kind: 'image' }] },
    { id: 'failed-work', type: 'image', status: 'failed', prompt: '失败作品', createdAt: 50, artifacts: [{ url: 'https://example.com/failed.png', state: 'available', kind: 'image' }] },
    { id: 'pending-work', type: 'image', status: 'running', prompt: '生成中作品', createdAt: 60, artifacts: [{ url: 'https://example.com/pending.png', state: 'available', kind: 'image' }] },
    { id: 'video-work', type: 'video', status: 'succeeded', prompt: '纯视频作品', createdAt: 70, artifacts: [{ url: 'https://example.com/video.mp4', state: 'available', kind: 'video' }] },
  ];
  const { container } = await mountWorkbench(t, {
    seed: {
      'mycreator.active_mode.v1': 'video',
      'mycreator.works.v1': JSON.stringify(works),
    },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();

  assert.equal(container.querySelector('.mc-ref-strip input[type="file"]'), null, '槽位不得直接放置文件输入');
  const openReference = container.querySelector('.mc-ref-add[data-slot-role="reference"]');
  assert.ok(openReference, '视频模式应提供添加参考图入口');
  await click(openReference);
  const dialog = container.querySelector('.mc-image-picker');
  assert.ok(dialog, '点击添加参考图应打开选择器');
  assert.equal(dialog.getAttribute('role'), 'dialog');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(dialog.getAttribute('aria-label'), '选择参考图');
  assert.equal(dialog.querySelector('input[type="file"]').multiple, true, '参考图应允许一次选择多个本地图片');
  const pickerCss = container.querySelector('style[data-plugin]').textContent;
  assert.match(pickerCss, /\.mc-image-picker\s*\{[^}]*width:\s*min\(920px, 96vw\)/);
  assert.match(pickerCss, /\.mc-image-picker \.mc-modal-body\s*\{[^}]*flex:\s*1/, '候选区在弹窗主体内滚动');
  assert.match(pickerCss, /\.mc-image-picker-grid\s*\{[^}]*display:\s*grid/);
  assert.match(pickerCss, /\.mc-image-picker-card\s*\{[^}]*cursor:\s*pointer/);

  const workCards = [...dialog.querySelectorAll('.mc-image-picker-card[data-source="work"]')];
  assert.deepEqual(
    workCards.map((card) => card.querySelector('.mc-image-picker-prompt').textContent.trim()),
    ['作品 A', '作品 B', '作品 C', '作品 D'],
    '只列出可用图片作品并按时间倒序，跨当前视频模式取图',
  );
  assert.match(dialog.textContent, /还可选择 3 张/, '视频模型默认参考图上限为 3');
  const confirm = dialog.querySelector('.mc-image-picker-confirm');
  assert.equal(confirm.disabled, true, '未选择候选时不得确认');
  const cardA = pickerCardByPrompt(dialog, '作品 A');
  await click(cardA);
  assert.equal(cardA.getAttribute('aria-pressed'), 'true');
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"]').length, 0, '确认前不得写入草稿');
  await click(confirm);
  await flush();
  assert.equal(container.querySelector('.mc-image-picker'), null, '确认后关闭弹窗');
  assert.deepEqual(
    [...container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"] img')].map((img) => img.getAttribute('src')),
    ['https://example.com/a.png'],
  );

  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const second = container.querySelector('.mc-image-picker');
  assert.match(second.textContent, /还可选择 2 张/);
  const alreadyAdded = pickerCardByPrompt(second, '作品 A');
  assert.equal(alreadyAdded.disabled, true, '草稿已有参考图不得重复选择');
  assert.match(alreadyAdded.textContent, /已添加/);
  await click(pickerCardByPrompt(second, '作品 B'));
  await click(pickerCardByPrompt(second, '作品 C'));
  const overLimit = pickerCardByPrompt(second, '作品 D');
  assert.equal(overLimit.disabled, true, '达到剩余上限后其余候选禁用');
  assert.match(overLimit.textContent, /已达上限/);
  await click(overLimit);
  await click(second.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.deepEqual(
    [...container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"] img')].map((img) => img.getAttribute('src')),
    ['https://example.com/a.png', 'https://example.com/b.png', 'https://example.com/c.png'],
    '参考图按选择顺序追加',
  );
  assert.equal(container.querySelector('.mc-ref-add[data-slot-role="reference"]'), null, '达到上限后不再提供添加入口');
});

test('本地图导入时即按 2 MiB 压缩，润色与生成复用同一版参考图', async (t) => {
  const imageBrowser = pngBrowserFixture();
  const staged = new Map();
  let polishRequest;
  const maxBytes = 2 * 1024 * 1024;
  const mounted = await mountWorkbench(t, {
    imageBrowser: imageBrowser.globals,
    sessionRows: [{ id: 'session-a', title: '图片润色测试会话', cwd: '/tmp/ws' }],
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
      session_prepare_images: (body) => {
        polishRequest = body;
        if (body.images.some(({ url }) => Buffer.from(url.split(',')[1], 'base64').length > maxBytes)) {
          return { ok: false, error: { code: 'attachment_too_large', message: '上传图片超过 2 MiB 上限' } };
        }
        return { ok: true, images: body.images.map(({ role }, index) => ({ role, path: `/tmp/ws/ref-${index}.png` })) };
      },
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 17 }),
      session_wait: aiWaitReply('参考图润色成功'),
      media_stage_reference: (body) => {
        const assetId = `30000000-0000-4000-8000-${String(staged.size + 1).padStart(12, '0')}`;
        staged.set(assetId, body);
        return { ok: true, assetId };
      },
      generate: acceptedMediaFixture,
    },
  });
  const { container, dom, fetchCalls } = mounted;
  await flush();
  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const dialog = container.querySelector('.mc-image-picker');
  assert.ok(dialog);
  assert.match(dialog.querySelector('.mc-image-picker-empty').textContent, /暂无可选图片作品/);
  const localAdd = dialog.querySelector('.mc-image-picker-local-add');
  assert.equal(localAdd.disabled, false, '无作品时不得禁用本地图片添加');
  const input = dialog.querySelector('input[type="file"]');
  const confirm = dialog.querySelector('.mc-image-picker-confirm');
  assert.equal(confirm.disabled, true);

  const invalid = new File(['not image'], 'notes.txt', { type: 'text/plain' });
  const edgeImage = pngFixture(512, 512, maxBytes + 1);
  const largeImage = pngFixture(640, 640, 6 * 1024 * 1024);
  const fitsImage = pngFixture(400, 400, maxBytes);
  await chooseImageFiles(dom, input, [
    invalid,
    new File([edgeImage], 'edge.png', { type: 'image/png' }),
    new File([largeImage], 'large.png', { type: 'image/png' }),
    new File([fitsImage], 'fits.png', { type: 'image/png' }),
  ]);
  for (let waited = 0; waited < 30 && dialog.querySelectorAll('.mc-image-picker-card[data-source="local"]').length < 3; waited += 1) {
    await flush();
  }
  assert.match(dialog.querySelector('.mc-notice.error').textContent, /notes\.txt|仅支持上传图片格式/);
  assert.equal(dialog.querySelectorAll('.mc-image-picker-card[data-source="local"]').length, 3, '同批错误不妨碍合法图片导入');
  assert.match(pickerCardByPrompt(dialog, 'edge.png').textContent, /已按当前限制压缩/, '超过 2 MiB 一字节也在选图阶段压缩');
  assert.match(pickerCardByPrompt(dialog, 'large.png').textContent, /已按当前限制压缩/);
  assert.doesNotMatch(pickerCardByPrompt(dialog, 'fits.png').textContent, /已按当前限制压缩/);
  assert.equal(pickerCardByPrompt(dialog, 'edge.png').getAttribute('aria-pressed'), 'false', '本地候选不得自动选中');
  assert.equal(confirm.disabled, true);
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '确认前不得写入草稿');
  await click(pickerCardByPrompt(dialog, 'large.png'));
  await click(btnByText(dialog, '取消'));
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '取消不修改角色绑定');

  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const reopened = container.querySelector('.mc-image-picker');
  assert.equal(reopened.querySelectorAll('.mc-image-picker-card[data-source="local"]').length, 3, '同一工作台重开后可以复选');
  assert.match(reopened.querySelector('.mc-image-picker-empty').textContent, /暂无可选图片作品/);
  assert.equal(pickerCardByPrompt(reopened, 'large.png').getAttribute('aria-pressed'), 'false', '取消仅丢弃本次勾选');
  await click(pickerCardByPrompt(reopened, 'large.png'));
  await click(pickerCardByPrompt(reopened, 'edge.png'));
  await click(pickerCardByPrompt(reopened, 'fits.png'));
  await click(reopened.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"]').length, 3);
  assert.equal(JSON.parse(dom.window.localStorage.getItem('mycreator.works.v1') || '[]').length, 0, '本地图片不得写入作品库');
  assert.equal(fetchCalls.some((body) => ['media_stage_reference', 'prepare', 'generate'].includes(body.action)), false, '仅选图不上传也不提交');

  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const populated = container.querySelector('.mc-image-picker');
  for (const name of ['large.png', 'edge.png', 'fits.png']) {
    const card = pickerCardByPrompt(populated, name);
    assert.equal(card.disabled, true, '已绑定的本地图可见且不可重复添加');
    assert.match(card.textContent, /已添加/);
  }
  await click(btnByText(populated, '取消'));

  const encodeCountAtConfirm = imageBrowser.encoded.length;
  const [snapshot] = await mediaSnapshot(mounted, '生成时提交已确认的本地图');
  assert.deepEqual(snapshot.references.map(({ role, type }) => [role, type]), Array.from({ length: 3 }, () => ['reference', 'image']));
  assert.equal(staged.size, 3);
  assert.ok(imageBrowser.encoded.some(({ width, height }) => width <= 640 && height <= 640), '超出实际预算的图应进入 Canvas 压缩');
  assert.equal(snapshot.references.every((ref) => ref.leaseId && staged.get(ref.stagedId)?.leaseId === ref.leaseId && !ref.url), true, '快照只用私有引用，不带预览 URL');
  const generationData = snapshot.references.map((ref) => staged.get(ref.stagedId).dataUrl);
  const [compressed, boundaryCompressed, original] = generationData.map((dataUrl) => {
    assert.match(dataUrl, /^data:image\/png;base64,/);
    return Buffer.from(dataUrl.split(',')[1], 'base64');
  });
  assert.ok(compressed.length <= maxBytes && boundaryCompressed.length <= maxBytes);
  assert.deepEqual(original, fitsImage, '正好 2 MiB 且已合规的图片必须保留原字节');

  await click(btnByText(container, 'AI 润色'));
  for (let waited = 0; waited < 20 && !container.querySelector('.mc-session-modal'); waited += 1) await flush();
  const modal = container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click([...modal.querySelectorAll('.mc-session-option')].find((button) => button.textContent.includes('图片润色测试会话')));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.deepEqual(polishRequest.images.map(({ url }) => url), generationData, '润色附件必须与生成暂存使用同一份选图结果，顺序不变');
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, '参考图润色成功');
  assert.equal(imageBrowser.encoded.length, encodeCountAtConfirm, '点击润色和生成不应重新编码确认时的压缩结果');
});

test('Host 拒绝暂存参考图时展示实际阶段和原因，不误报读取失败', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    imageBrowser: pngBrowserFixture().globals,
    handlers: {
      media_stage_reference: () => ({ ok: false, error: { code: 'invalid_reference', message: '/private/path/fake-file.png' } }),
    },
  });
  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const dialog = container.querySelector('.mc-image-picker');
  await chooseImageFiles(dom, dialog.querySelector('input[type="file"]'), [new File([pngFixture(32)], 'local.png', { type: 'image/png' })]);
  for (let i = 0; i < 20 && !pickerCardByPrompt(dialog, 'local.png'); i++) await flush();
  await click(pickerCardByPrompt(dialog, 'local.png'));
  await click(dialog.querySelector('.mc-image-picker-confirm'));
  await act(async () => setInputValue(dom, container.querySelector('.mc-composer .mc-textarea'), '暂存格式失败'));
  await click(container.querySelector('.mc-send-circle'));
  for (let i = 0; i < 20 && !container.querySelector('.mc-composer .mc-notice.error'); i++) await flush();
  const failure = container.querySelector('.mc-composer .mc-notice.error').textContent;
  assert.match(failure, /第 1 张参考素材：.*暂存时未通过图片格式校验/);
  assert.doesNotMatch(failure, /读取图片失败|\/private\/path/);
  assert.equal(fetchCalls.some((call) => call.action === 'prepare' || call.action === 'generate'), false);
});

test('首帧与尾帧选择器单张选择、可替换且互不改写', async (t) => {
  const works = [
    { id: 'frame-a', type: 'image', status: 'succeeded', prompt: '首帧候选 A', model: 'model-a', createdAt: 30, artifacts: [{ url: 'https://example.com/a.png', state: 'available', kind: 'image' }] },
    { id: 'frame-b', type: 'image', status: 'succeeded', prompt: '首帧候选 B', model: 'model-b', createdAt: 20, artifacts: [{ url: 'https://example.com/b.png', state: 'available', kind: 'image' }] },
    { id: 'frame-c', type: 'image', status: 'succeeded', prompt: '尾帧候选 C', model: 'model-c', createdAt: 10, artifacts: [{ url: 'https://example.com/c.png', state: 'available', kind: 'image' }] },
  ];
  const { container } = await mountWorkbench(t, {
    seed: {
      'mycreator.active_mode.v1': 'video',
      'mycreator.works.v1': JSON.stringify(works),
    },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();

  await click(container.querySelector('.mc-ref-add[data-slot-role="first"]'));
  const firstDialog = container.querySelector('.mc-image-picker');
  assert.equal(firstDialog.getAttribute('aria-label'), '选择首帧');
  assert.equal(firstDialog.querySelector('input[type="file"]').multiple, false, '首帧一次只能添加一个本地文件');
  await click(pickerCardByPrompt(firstDialog, '首帧候选 A'));
  await click(pickerCardByPrompt(firstDialog, '首帧候选 B'));
  assert.equal(pickerCardByPrompt(firstDialog, '首帧候选 A').getAttribute('aria-pressed'), 'false');
  assert.equal(pickerCardByPrompt(firstDialog, '首帧候选 B').getAttribute('aria-pressed'), 'true');
  assert.match(firstDialog.querySelector('.mc-image-picker-confirm').textContent, /设为首帧/);
  await click(firstDialog.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(
    container.querySelector('.mc-ref-slot.filled[data-slot-role="first"] img').getAttribute('src'),
    'https://example.com/b.png',
  );
  assert.ok(container.querySelector('.mc-ref-add[data-slot-role="last"]'), '设置首帧不得改写尾帧槽位');

  await click(container.querySelector('.mc-ref-add[data-slot-role="last"]'));
  const lastDialog = container.querySelector('.mc-image-picker');
  assert.equal(lastDialog.getAttribute('aria-label'), '选择尾帧');
  await click(pickerCardByPrompt(lastDialog, '尾帧候选 C'));
  await click(lastDialog.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(
    container.querySelector('.mc-ref-slot.filled[data-slot-role="last"] img').getAttribute('src'),
    'https://example.com/c.png',
  );

  await click(container.querySelector('.mc-ref-slot.filled[data-slot-role="first"] .mc-ref-replace'));
  const replaceDialog = container.querySelector('.mc-image-picker');
  assert.equal(replaceDialog.getAttribute('aria-label'), '选择首帧');
  assert.equal(pickerCardByPrompt(replaceDialog, '首帧候选 B').disabled, true, '当前槽位图片不可重复选择');
  await click(pickerCardByPrompt(replaceDialog, '首帧候选 A'));
  await click(replaceDialog.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(
    container.querySelector('.mc-ref-slot.filled[data-slot-role="first"] img').getAttribute('src'),
    'https://example.com/a.png',
    '点击首帧缩略图可替换首帧',
  );
  assert.equal(
    container.querySelector('.mc-ref-slot.filled[data-slot-role="last"] img').getAttribute('src'),
    'https://example.com/c.png',
    '替换首帧不得修改尾帧',
  );
});

test('图片选择器关闭与取消不改草稿，Escape 关闭后回焦到触发按钮', async (t) => {
  const works = [
    { id: 'cancel-work', type: 'image', status: 'succeeded', prompt: '取消候选', model: 'model-a', createdAt: 1, artifacts: [{ url: 'https://example.com/cancel.png', state: 'available', kind: 'image' }] },
  ];
  const { container, dom } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  const trigger = container.querySelector('.mc-ref-add[data-slot-role="reference"]');
  await act(async () => trigger.focus());
  await click(trigger);
  let dialog = container.querySelector('.mc-image-picker');
  assert.ok(dialog.contains(dom.window.document.activeElement), '打开后焦点应进入弹窗');
  const closeButton = dialog.querySelector('.mc-modal-head .mc-btn');
  assert.equal(dom.window.document.activeElement, closeButton, '焦点应落在弹窗首个可操作控件');
  await act(async () => {
    closeButton.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
  });
  assert.ok(dialog.contains(dom.window.document.activeElement), 'Tab 不得离开弹窗');
  assert.notEqual(dom.window.document.activeElement, closeButton, 'Shift+Tab 应在弹窗内循环');
  await act(async () => {
    dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  assert.equal(container.querySelector('.mc-image-picker'), null);
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, 'Escape 不得修改草稿');
  assert.equal(dom.window.document.activeElement, trigger, '关闭后应回焦到触发按钮');

  const reopen = async () => {
    await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
    const next = container.querySelector('.mc-image-picker');
    await click(pickerCardByPrompt(next, '取消候选'));
    return next;
  };

  dialog = await reopen();
  await click(dialog.querySelector('.mc-modal-head .mc-btn'));
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '关闭按钮不得修改草稿');

  dialog = await reopen();
  await click(btnByText(dialog, '取消'));
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '取消不得修改草稿');

  dialog = await reopen();
  await click(dialog.parentElement);
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '点击遮罩不得修改草稿');

  dialog = await reopen();
  await click(dialog.querySelector('.mc-image-picker-confirm'));
  await flush();
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"]').length, 1);
  assert.equal(
    container.querySelector('.mc-ref-slot.filled[data-slot-role="reference"] img').getAttribute('src'),
    'https://example.com/cancel.png',
  );
});

test('失败与加载作品卡使用正常行高并完整换行，成功媒体卡保持铺满', async (t) => {
  const longChinese = '生成失败：上游返回了很长的错误说明，请检查提示词、参考图与渠道配置后重试。'.repeat(3);
  const longToken = 'https://provider.example.com/generation/errors/code=CONTENT_POLICY_WITHOUT_ANY_SPACES_0123456789';
  const works = [
    {
      id: 'layout-failed',
      submissionId: 'layout-failed',
      type: 'image',
      status: 'failed',
      prompt: '失败作品',
      model: 'image-01',
      createdAt: 3,
      artifacts: [],
      error: { code: 'generation_failed', message: `${longChinese}\n${longToken}` },
    },
    {
      id: 'layout-pending',
      submissionId: 'layout-pending',
      type: 'image',
      status: 'queued',
      prompt: '正在排队',
      model: 'image-01',
      createdAt: 2,
      artifacts: [],
      recoveryRequired: false,
    },
    {
      id: 'layout-ok',
      submissionId: 'layout-ok',
      type: 'image',
      status: 'succeeded',
      prompt: '成功作品',
      model: 'image-01',
      createdAt: 1,
      artifacts: [{ url: 'https://example.com/layout-ok.png', state: 'available', kind: 'image' }],
    },
  ];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  const fallback = container.querySelector('.mc-tile-fallback');
  assert.ok(fallback);
  assert.match(fallback.textContent, /生成失败/);
  assert.match(fallback.textContent, /CONTENT_POLICY_WITHOUT_ANY_SPACES/);
  assert.ok(container.querySelector('.mc-tile-loading'), '进行中作品仍显示加载态');
  assert.equal(container.querySelectorAll('.mc-tile-media img').length, 1, '成功媒体仍由图片铺满');
  assert.equal(container.querySelectorAll('.mc-tile-media.empty .mc-tile-badge').length, 2, '失败与加载卡保留状态徽标');

  const css = container.querySelector('style[data-plugin]').textContent;
  assert.equal(/\.mc-tile-media\s*\{[^}]*line-height:\s*0/.test(css), false, '媒体容器不得再用零行高影响占位文本');
  assert.match(css, /\.mc-tile-fallback\s*\{[^}]*line-height:\s*1\.5/);
  assert.match(css, /\.mc-tile-fallback\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.mc-tile-fallback\s*\{[^}]*padding:\s*36px 20px 24px/, '失败文案为右上角徽标预留空间');
  assert.match(css, /\.mc-tile-loading\s*\{[^}]*line-height:\s*1\.5/);
  assert.match(css, /\.mc-tile-loading\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.equal(/\.mc-tile-media\.empty\s*\{[^}]*aspect-ratio:/.test(css), false, '空态不得用固定比例裁切长错误');
  assert.match(css, /\.mc-tile-media img, \.mc-tile-media video\s*\{[^}]*display:\s*block/, '成功媒体继续由块级元素撑开');
});

test('空游戏工作区可勾选图片和视频并选择会话交给 AI 创建，项目进入我的作品卡片', async (t) => {
  const works = [
    {
      id: 'image-work', submissionId: 'image-sub', taskId: 'image-task', type: 'image', status: 'succeeded', prompt: '主角立绘', createdAt: 2,
      artifacts: [{ url: 'https://example.com/hero.png', state: 'available', kind: 'image' }],
    },
    {
      id: 'video-work', submissionId: 'video-sub', taskId: 'video-task', type: 'video', status: 'succeeded', prompt: '胜利动画', createdAt: 1,
      artifacts: [{ url: 'https://example.com/win.mp4', state: 'available', kind: 'video' }],
    },
  ];
  let created = false;
  let importRequest;
  let agentRequest;
  let finishWait;
  const { container, dom, openSessionCalls } = await mountWorkbench(t, {
    seed: { ...GAME_SEED, 'mycreator.works.v1': JSON.stringify(works) },
    sessionRows: [{ id: 'game-session', title: 'Game Session', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: created ? [{ dir: 'my-game', title: '星光冒险', buildPath: 'my-game/build/index.html', hasBuild: true, slots: [] }] : [],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: created ? 1 : 0 },
      }),
      workspace_scaffold: () => {
        created = true;
        return { ok: true, project: 'my-game', built: { html: '<h1>GAME</h1>', buildId: 'b1', bytes: 100, outPath: 'my-game/build/index.html' }, created: [] };
      },
      game_import_assets: (body) => {
        importRequest = body;
        return { ok: true, assets: [{ path: 'my-game/assets/hero.png', kind: 'image' }, { path: 'my-game/assets/win.mp4', kind: 'video' }] };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      session_prompt: (body) => {
        agentRequest = body;
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 30 };
      },
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  assert.match(container.textContent, /当前工作区暂无小游戏项目/);
  await click(btnByText(container, '新建小游戏项目'));
  const dialog = container.querySelector('.mc-create-modal');
  assert.ok(dialog, '空状态应能打开新建弹窗');
  const options = dialog.querySelectorAll('.mc-asset-option input[type="checkbox"]');
  assert.equal(options.length, 2, '图片和视频作品都应可勾选');
  await click(options[0]);
  await click(options[1]);
  await act(async () => { setInputValue(dom, dialog.querySelector('.mc-game-prompt'), '用主角立绘做收集玩法，胜利时播放动画'); });
  await click(btnByText(dialog, 'AI 创建游戏'));
  await flush();

  assert.equal(importRequest.assets.length, 2, '两项素材都必须提交导入');
  assert.deepEqual(importRequest.assets.map((asset) => asset.artifactIndex), [0, 0]);
  assert.equal(agentRequest, undefined, '会话确认前不得自动投递');
  assert.ok(container.querySelector('.mc-create-modal'), '等待会话选择时游戏新建弹窗必须保持打开');
  const agentCreateButton = btnByText(dialog, 'AI 创建游戏');
  assert.ok(agentCreateButton);
  assert.equal(agentCreateButton.disabled, true, 'AI 创建等待期间发起按钮必须禁用');
  assert.equal(agentCreateButton.getAttribute('aria-busy'), null, '发起按钮不得显示 loading 状态');
  assert.equal(agentCreateButton.querySelector('.mc-spinner'), null);
  const createPrompt = dialog.querySelector('.mc-game-prompt');
  const createVeilBefore = dialog.querySelector('.mc-ai-input .mc-ai-veil');
  assert.ok(createVeilBefore, '玩法需求输入区必须显示 loading 遮罩');
  assert.equal(createPrompt.readOnly, true);
  assert.equal(createVeilBefore.querySelector('.mc-ai-veil-open'), null, '会话尚未确定时不得显示跳转按钮');
  const sessionModal = container.querySelector('.mc-session-modal');
  assert.ok(sessionModal, '游戏创建后应打开会话选择弹窗');
  await click(btnByText(sessionModal, 'Game Session'));
  await click(sessionModal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(container.querySelector('.mc-session-modal'), null);
  assert.ok(container.querySelector('.mc-create-modal'), '会话弹窗关闭后，等待期间游戏新建弹窗仍应保持打开');
  const createVeil = dialog.querySelector('.mc-ai-input .mc-ai-veil');
  assert.ok(createVeil, '等待期间玩法需求输入区遮罩必须保持显示');
  assert.match(createVeil.textContent, /正在等待「Game Session」回复/);
  await click(btnByText(createVeil, '打开 DeepSeek 对话'));
  assert.deepEqual(openSessionCalls, ['game-session'], '遮罩按钮必须跳到目标游戏会话');
  assert.equal(container.querySelector('.mc-dispatch-success'), null);
  assert.ok(finishWait, '等待请求应已发出');
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'game-session', text: '游戏 AI 已更新项目' });
  });
  await flush();
  assert.equal(container.querySelector('.mc-create-modal'), null, '等待结束后应关闭游戏新建弹窗');
  assert.equal(container.querySelector('.mc-ai-veil'), null, '等待结束后移除玩法需求遮罩');
  assert.equal(agentRequest.sessionId, 'game-session');
  assert.match(agentRequest.prompt, /my-game\/assets\/hero.png/);
  assert.match(agentRequest.prompt, /my-game\/assets\/win.mp4/);
  assert.match(agentRequest.prompt, /收集玩法/);
  assert.equal(agentRequest.prompt.includes('最后只需要给出润色提示词'), false, '游戏动作不得附加媒体润色输出约束');
  const card = container.querySelector('.mc-project-card');
  assert.ok(card, '创建后游戏应出现在我的作品卡片列表');
  assert.equal(card.getAttribute('aria-pressed'), 'true');
  assert.match(container.querySelector('.mc-project-gallery').textContent, /我的作品/);
  assert.ok(container.querySelector('.mc-dispatch-success'), '等待完成后显示成功提示');
});

test('游戏和小说作品卡片可切换当前项目与章节', async (t) => {
  const game = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: [
          { dir: 'game-a', title: 'Game A', buildPath: 'game-a/build/index.html', hasBuild: true, slots: [] },
          { dir: 'game-b', title: 'Game B', buildPath: 'game-b/build/index.html', hasBuild: true, slots: [] },
        ],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: 2 },
      }),
      workspace_read: (body) => ({ ok: true, content: `<h1>${body.path}</h1>` }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  const gameCards = game.container.querySelectorAll('.mc-project-card');
  assert.equal(gameCards.length, 2);
  await click(gameCards[1]);
  await flush();
  assert.equal(gameCards[1].getAttribute('aria-pressed'), 'true');
  assert.match(game.container.querySelector('iframe').getAttribute('srcdoc'), /game-b\/build\/index.html/);
  const gameModal = game.container.querySelector('.mc-work-modal');
  assert.ok(gameModal, '游戏作品卡片应打开大弹窗详情');
  assert.ok(gameModal.querySelector('.mc-game-lightbox-frame'), '游戏预览应位于弹窗上方');
  assert.match(gameModal.querySelector('.mc-lightbox-actions').textContent, /让 AI 升级玩法与美术/);
  assert.match(gameModal.querySelector('.mc-lightbox-actions').textContent, /导出 HTML/);
  await click(btnByText(gameModal, '让 AI 升级玩法与美术'));
  await flush();
  const upgradeModal = game.container.querySelector('.mc-session-modal');
  assert.ok(upgradeModal, '升级入口必须打开会话选择弹窗');
  assert.equal(game.fetchCalls.some((body) => ['session_create', 'session_prompt'].includes(body.action)), false, '未确认前不得发送升级提示词');
  await click(upgradeModal.querySelector('.mc-session-cancel'));
  await flush();

  const reads = [];
  const novel = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([chapter(1), chapter(2)]),
      novel_committed_summary: () => committedNovelSummary([chapter(1), chapter(2)]),
      novel_status: () => initializedNovelStatus('测试小说', 2),
      novel_file_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}` }; },
    },
  });
  await flush();
  const novelCards = novel.container.querySelectorAll('.mc-project-card.novel');
  assert.equal(novelCards.length, 2, '作品详情保留正文章节卡片');
  await click(novelCards[1]);
  await flush();
  assert.equal(reads.at(-1), '正文/第2章.md');
  assert.equal(novelCards[1].getAttribute('aria-pressed'), 'true');
});

test('游戏 AI 修复等待期间在预览区显示遮罩，完成后重新扫描并清除运行错误', async (t) => {
  let created = false;
  let finishWait;
  let scans = 0;
  let fixPrompt = '';
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'game-session', title: 'Game Session', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => {
        scans += 1;
        return {
          ok: true,
          exists: true,
          games: created ? [{ dir: 'my-game', title: '星光冒险', buildPath: 'my-game/build/index.html', hasBuild: true, slots: [] }] : [],
          files: [],
          summary: { fileCount: 0, totalWords: 0, gameCount: created ? 1 : 0 },
        };
      },
      workspace_scaffold: () => {
        created = true;
        return { ok: true, project: 'my-game', built: { html: '<h1>GAME</h1>', buildId: 'b1', bytes: 100, outPath: 'my-game/build/index.html' }, created: [] };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      session_prompt: (body) => {
        fixPrompt = body.prompt;
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 70 };
      },
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(mounted.container);
  await flush();
  const iframe = mounted.container.querySelector('iframe');
  assert.ok(iframe, '需要预览 iframe 注入运行错误');
  await act(async () => {
    mounted.dom.window.dispatchEvent(new mounted.dom.window.MessageEvent('message', {
      source: iframe.contentWindow,
      data: { type: 'mycreator-game-error', message: 'TypeError: broken' },
    }));
  });
  await flush();
  const fixButton = btnByText(mounted.container, '让 AI 修复');
  assert.ok(fixButton);
  const before = scans;
  await click(fixButton);
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(btnByText(modal, 'Game Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.ok(finishWait);
  assert.equal(fixButton.getAttribute('aria-busy'), null, '修复按钮不得显示 loading 状态');
  assert.equal(fixButton.querySelector('.mc-spinner'), null);
  assert.equal(fixButton.disabled, true, '修复等待期间发起按钮必须禁用');
  assert.equal(btnByText(mounted.container, '新建小游戏项目').disabled, true, 'AI 等待期间新建项目必须禁用');
  assert.equal(btnByText(mounted.container, '构建试玩').disabled, true, 'AI 等待期间构建必须禁用');
  assert.equal(btnByText(mounted.container, '导出 HTML').disabled, true, 'AI 等待期间导出 HTML 必须禁用');
  assert.equal(btnByText(mounted.container, '导出 ZIP').disabled, true, 'AI 等待期间导出 ZIP 必须禁用');
  const previewVeil = mounted.container.querySelector('.mc-ai-host.fill .mc-ai-veil');
  assert.ok(previewVeil, '修复等待期间必须用遮罩覆盖游戏预览区');
  assert.match(previewVeil.textContent, /正在等待「Game Session」回复/);
  await click(btnByText(previewVeil, '打开 DeepSeek 对话'));
  assert.deepEqual(mounted.openSessionCalls, ['game-session'], '预览遮罩按钮必须跳到目标游戏会话');
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'game-session', text: '已修复' });
  });
  await flush();
  assert.match(fixPrompt, /TypeError: broken/);
  assert.ok(scans > before, '修复完成后必须重新扫描项目');
  assert.equal(mounted.container.querySelector('.mc-btn.danger'), null, '修复完成后清除运行错误');
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '修复完成后移除预览遮罩');
});

test('游戏详情 AI 升级等待期间在详情预览区显示遮罩，完成后刷新并关闭详情', async (t) => {
  let finishWait;
  let scans = 0;
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'game-session', title: 'Game Session', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => {
        scans += 1;
        return {
          ok: true,
          exists: true,
          games: [{ dir: 'game-a', title: 'Game A', buildPath: 'game-a/build/index.html', hasBuild: true, slots: [] }],
          files: [],
          summary: { fileCount: 0, totalWords: 0, gameCount: 1 },
        };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 71 }),
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await click(mounted.container.querySelector('.mc-project-card'));
  await flush();
  const details = mounted.container.querySelector('.mc-work-modal');
  assert.ok(details);
  const before = scans;
  const detailsUpgrade = btnByText(details, '让 AI 升级玩法与美术');
  assert.ok(detailsUpgrade);
  await click(detailsUpgrade);
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(btnByText(modal, 'Game Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.ok(finishWait);
  assert.ok(mounted.container.querySelector('.mc-work-modal'), '等待期间游戏详情必须保持打开');
  assert.equal(detailsUpgrade.getAttribute('aria-busy'), null, '详情升级按钮不得显示 loading 状态');
  assert.equal(detailsUpgrade.querySelector('.mc-spinner'), null);
  assert.equal(detailsUpgrade.disabled, true, '详情升级等待期间发起按钮必须禁用');
  assert.equal(btnByText(details, '关闭').disabled, true, 'AI 等待期间详情弹窗不得关闭');
  assert.equal(btnByText(details, '构建试玩').disabled, true, 'AI 等待期间详情构建必须禁用');
  assert.equal(btnByText(details, '导出 HTML').disabled, true, 'AI 等待期间详情导出 HTML 必须禁用');
  assert.equal(btnByText(details, '导出 ZIP').disabled, true, 'AI 等待期间详情导出 ZIP 必须禁用');
  const detailsVeil = details.querySelector('.mc-game-lightbox-media .mc-ai-veil');
  assert.ok(detailsVeil, '详情升级等待期间必须用遮罩覆盖详情预览区');
  assert.match(detailsVeil.textContent, /正在等待「Game Session」回复/);
  await click(btnByText(detailsVeil, '打开 DeepSeek 对话'));
  assert.deepEqual(mounted.openSessionCalls, ['game-session'], '详情预览遮罩按钮必须跳到目标游戏会话');
  assert.equal(mounted.container.querySelector('.mc-dispatch-success'), null);
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'game-session', text: '已升级' });
  });
  await flush();
  assert.ok(scans > before, '升级完成后必须重新扫描项目');
  assert.equal(mounted.container.querySelector('.mc-work-modal'), null, '升级完成后关闭游戏详情');
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '升级完成后移除预览遮罩');
});

test('游戏 AI 等待期间切换项目不刷新原目标并提示', async (t) => {
  let finishWait;
  let scans = 0;
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'game-session', title: 'Game Session', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => {
        scans += 1;
        return {
          ok: true,
          exists: true,
          games: [
            { dir: 'game-a', title: 'Game A', buildPath: 'game-a/build/index.html', hasBuild: true, slots: [] },
            { dir: 'game-b', title: 'Game B', buildPath: 'game-b/build/index.html', hasBuild: true, slots: [] },
          ],
          files: [],
          summary: { fileCount: 0, totalWords: 0, gameCount: 2 },
        };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 72 }),
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  const mainUpgrade = btnByText(mounted.container, '让 AI 升级玩法与美术');
  assert.ok(mainUpgrade);
  await click(mainUpgrade);
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(btnByText(modal, 'Game Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.ok(finishWait);
  assert.equal(mainUpgrade.getAttribute('aria-busy'), null, '主视图升级按钮不得显示 loading 状态');
  assert.equal(mainUpgrade.querySelector('.mc-spinner'), null);
  assert.equal(mainUpgrade.disabled, true, '主视图升级等待期间发起按钮必须禁用');
  assert.ok(mounted.container.querySelector('.mc-ai-host.fill .mc-ai-veil'), '主视图升级等待期间应覆盖游戏预览区');

  await click(mounted.container.querySelector('[aria-label="选择游戏项目"]'));
  const gameB = [...mounted.container.querySelectorAll('.mc-popover-item')].find((item) => item.textContent.includes('Game B'));
  assert.ok(gameB);
  await click(gameB);
  await flush();
  const scansAfterSwitch = scans;
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'game-session', text: '已升级' });
  });
  await flush();

  assert.equal(scans, scansAfterSwitch, '切换项目后不得把结果刷新到新项目');
  assert.match(mounted.container.querySelector('.mc-toast').textContent, /当前项目或工作区已切换/);
});


test('生成中的作品卡片中央显示旋转 Loading 和本地化状态', async (t) => {
  const pending = [{
    id: 'pending-work',
    submissionId: 'pending-sub',
    type: 'image',
    status: 'Processing',
    prompt: '正在生成的图片',
    createdAt: 1,
    artifacts: [],
    recoveryRequired: false,
  }];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(pending) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  const loading = container.querySelector('.mc-tile-media .mc-tile-loading[role="status"]');
  assert.ok(loading, 'pending 卡片必须显示 Loading 容器');
  assert.ok(loading.querySelector('.mc-loading-spinner'), '卡片中央必须有旋转圆圈');
  assert.match(loading.textContent, /正在生成作品/);
  const mod = await import(worksModuleUrl);
  for (const status of ['pending', 'Processing', 'accepted', 'preparing', 'queueing', 'running']) {
    assert.equal(mod.isPending({ status, recoveryRequired: false }), true, `${status} 必须被识别为生成中`);
  }
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /@keyframes mc-loading-spin/);
  assert.match(css, /\.mc-loading-spinner\s*\{[^}]*animation:\s*mc-loading-spin/);
});

test('输入与搜索框只有单焦点边界，主题主按钮使用高对比前景', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.equal(css.includes(':is(button, .mc-input):focus-visible'), false, 'input 不得再叠加全局 outline');
  assert.match(css, /\.mc-input:focus, \.mc-input:focus-visible\s*\{[^}]*outline:\s*none/);
  assert.match(css, /\.mc-popover-search:focus-within\s*\{[^}]*outline:\s*none/);
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-cta-from\), var\(--mc-cta-to\)\)/);
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*color:\s*var\(--mc-cta-text\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-cta-from\), var\(--mc-cta-to\)\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*color:\s*var\(--mc-cta-text\)/);
});

test('中英文词典键、占位符与数据白名单一致，英文缺失键不回退中文', async (t) => {
  await mountWorkbench(t, { language: 'en-US' });
  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  const locale = createConsoleLocale();
  const zhKeys = Object.keys(locale.ZH).sort();
  const enKeys = Object.keys(locale.EN).sort();
  assert.deepEqual(enKeys, zhKeys);
  const placeholders = (value) => [...String(value).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1]);
  for (const key of zhKeys) {
    assert.deepEqual(placeholders(locale.EN[key]), placeholders(locale.ZH[key]), key);
  }
  const cjkKeys = Object.entries(locale.EN)
    .filter(([, value]) => /[\u4e00-\u9fff]/.test(String(value)))
    .map(([key]) => key)
    .sort();
  assert.deepEqual(cjkKeys, ['novelConventions', 'novelEmptyDesc'].sort());
  assert.equal(locale.EN.ratioAdaptive, 'Adaptive');
  assert.equal(locale.ZH.ratioAdaptive, '自适应');
  assert.equal(locale.EN.durationUnit, 's');
  assert.equal(locale.ZH.durationUnit, '秒');
  assert.equal(locale.EN.countUnit, 'image(s)');
  assert.equal(locale.EN.probeSuccessWithCount.includes('models found'), false);

  const documentLanguage = document.documentElement.lang;
  const savedEnglish = locale.EN.panelLabel;
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => { warnings.push(args.join(' ')); };
  let fallback;
  try {
    document.documentElement.lang = 'en-US';
    delete locale.EN.panelLabel;
    fallback = locale.t('panelLabel');
  } finally {
    locale.EN.panelLabel = savedEnglish;
    document.documentElement.lang = documentLanguage;
    console.warn = originalWarn;
  }
  assert.equal(/[\u4e00-\u9fff]/.test(fallback), false, '英文缺失键不得回退中文');
  assert.notEqual(fallback, locale.ZH.panelLabel);
  assert.ok(warnings.some((line) => line.includes('missing locale key')));
});

test('中文显示自适应、英文显示 Adaptive 且提交原始 adaptive 枚举', async (t) => {
  const model = {
    id: 'adaptive-video', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'video',
    parameters: {
      aspect_ratio: { enum: ['adaptive', '16:9'], default: 'adaptive' },
      resolution: { enum: ['768P'], default: '768P' },
      duration: { enum: [6], default: 6 },
    },
  };
  const makeHandlers = (sink) => ({
    models: (body) => ({ ok: true, models: body.category === 'video' ? [model] : [] }),
    prepare: (body) => {
      sink.push(body);
      return { ok: true, submission: { id: body.submissionId } };
    },
    generate: (body) => ({ ok: true, submission: { id: body.submissionId, state: 'accepted', task: { id: 'adaptive-1', status: 'queued', artifacts: [] } } }),
  });
  const submitVideo = async (mounted, prompt, expectedLabel, ariaLabel) => {
    await flush();
    await click(mounted.container.querySelectorAll('.mc-mode-pill')[2]);
    await flush();
    const ratio = mounted.container.querySelector(`.mc-composer-bar [aria-label="${ariaLabel}"]`);
    assert.equal(ratio.querySelector('.mc-select-value').textContent, expectedLabel);
    await click(ratio);
    const labels = [...mounted.container.querySelectorAll('.mc-popover-item')].map((node) => node.textContent.trim());
    assert.ok(labels.includes(expectedLabel));
    assert.equal(labels.includes(expectedLabel === '自适应' ? 'Adaptive' : '自适应'), false);
    await click([...mounted.container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.trim() === expectedLabel));
    await act(async () => { setInputValue(mounted.dom, mounted.container.querySelector('.mc-textarea'), prompt); });
    await click(mounted.container.querySelector('.mc-send-circle'));
    await flush();
  };

  const zhPrepare = [];
  const zh = await mountWorkbench(t, { handlers: makeHandlers(zhPrepare) });
  await submitVideo(zh, '中文比例测试', '自适应', '比例');
  assert.equal(zhPrepare[0]?.snapshot?.params?.aspect_ratio, 'adaptive');

  const enPrepare = [];
  const en = await mountWorkbench(t, { language: 'en-US', handlers: makeHandlers(enPrepare) });
  await submitVideo(en, 'English ratio test', 'Adaptive', 'Ratio');
  assert.equal(enPrepare[0]?.snapshot?.params?.aspect_ratio, 'adaptive');
});

test('英文时长、张数与连接成功数量文案使用本地化单位', async (t) => {
  const { container } = await mountWorkbench(t, {
    language: 'en-US',
    handlers: { probe: () => ({ ok: true, provider: 'minimax', models: [{ id: 'image-01', type: 'image' }] }) },
  });
  await flush();
  const count = container.querySelector('.mc-composer-bar [aria-label="Count"]');
  await click(count);
  const counts = [...container.querySelectorAll('.mc-popover-item')].map((node) => node.textContent.trim());
  assert.ok(counts.includes('1 image(s)'));
  assert.ok(counts.includes('2 image(s)'));
  assert.equal(counts.some((label) => /^1 images$/.test(label)), false);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.trim() === '2 image(s)'));

  await click(container.querySelector('button[aria-label="Channels & Console Settings"]'));
  const dialog = container.querySelector('[role="dialog"]');
  await click(btnByText(dialog, 'Test Connection'));
  await flush();
  assert.match(dialog.textContent, /Connection successful, 1 model\(s\) found/);
  assert.equal(/1 models found/.test(dialog.textContent), false);
  await click(btnByText(dialog, 'Close'));

  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  await flush();
  const duration = container.querySelector('.mc-composer-bar [aria-label="Duration"]');
  await click(duration);
  const durations = [...container.querySelectorAll('.mc-popover-item')].map((node) => node.textContent.trim());
  assert.ok(durations.includes('10s'));
  assert.equal(durations.some((label) => label.includes('秒')), false);
});

test('工作区同路径点击也会刷新，空路径可见提示且不发起扫描', async (t) => {
  let scans = 0;
  const { container, dom } = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => {
        scans += 1;
        return { ok: true, exists: true, games: [], files: [], summary: { fileCount: 0, totalWords: 0, gameCount: 0 } };
      },
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  assert.equal(scans, 1);
  const input = container.querySelector('.mc-workspace-bar .mc-input');
  assert.equal(input.value, '/tmp/game');
  await click(btnByText(container, '切换工作区'));
  await flush();
  assert.equal(scans, 2, '同路径点击切换必须重新扫描');
  assert.match(container.querySelector('.mc-toast').textContent, /已切换并刷新工作区/);

  await act(async () => { setInputValue(dom, input, '   '); });
  await click(btnByText(container, '切换工作区'));
  await flush();
  assert.equal(scans, 2, '空路径不得发起扫描');
  assert.match(container.querySelector('.mc-banner:not(.workspace)').textContent, /请先输入工作区目录路径/);
});


test('JSON 游戏模板优先展示并自动填充作品名、项目名和 AI 提示词', async (t) => {
  let created = false;
  let scaffoldRequest;
  let agentRequest;
  const { container, dom } = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'template-session', title: 'Template Session', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: created ? [{ dir: 'kids-game-702', title: '合成大西瓜', buildPath: 'kids-game-702/build/index.html', hasBuild: true, slots: [] }] : [],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: created ? 1 : 0 },
      }),
      workspace_scaffold: (body) => {
        created = true;
        scaffoldRequest = body;
        return { ok: true, project: body.name, built: { html: '<h1>GAME</h1>', buildId: 'b1', bytes: 100, outPath: `${body.name}/build/index.html` }, created: [] };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      session_prompt: (body) => {
        agentRequest = body;
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 31 };
      },
      session_wait: aiWaitReply('游戏模板已更新'),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await click(btnByText(container, '新建小游戏项目'));
  const dialog = container.querySelector('.mc-create-modal');
  const controls = dialog.querySelector('.mc-template-controls');
  const titleInput = dialog.querySelectorAll('.mc-grid-2 input')[0];
  const nameInput = dialog.querySelectorAll('.mc-grid-2 input')[1];
  assert.ok(controls.compareDocumentPosition(titleInput) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, '难度和模板必须位于作品名之前');
  assert.equal(titleInput.value, '旋转拼图');
  assert.equal(nameInput.value, 'kids-game-001');
  assert.match(dialog.querySelector('.mc-game-prompt').value, /《旋转拼图》/);

  await click(dialog.querySelector('[aria-label="难度"]'));
  const complex = [...container.querySelectorAll('.mc-popover-item')].find((option) => option.textContent.includes('复杂'));
  await click(complex);
  await click(dialog.querySelector('[aria-label="游戏模板"]'));
  const search = container.querySelector('.mc-popover-search input');
  await act(async () => { setInputValue(dom, search, '合成大西瓜'); });
  const target = [...container.querySelectorAll('.mc-popover-item')].find((option) => option.textContent.includes('合成大西瓜'));
  assert.ok(target, '复杂分类中应能搜索到合成大西瓜');
  await click(target);

  assert.equal(titleInput.value, '合成大西瓜');
  assert.equal(nameInput.value, 'kids-game-702');
  assert.match(dialog.querySelector('.mc-game-prompt').value, /相同水果相碰合成更大的水果/);
  const create = btnByText(dialog, 'AI 创建游戏');
  assert.equal(create.disabled, false, '模板自动加载提示词后可直接创作');
  await click(create);
  await flush();
  assert.equal(create.disabled, true, ' AI 创建等待期间发起按钮必须禁用');
  assert.equal(create.getAttribute('aria-busy'), null, '发起按钮不得显示 loading 状态');
  assert.equal(create.querySelector('.mc-spinner'), null);
  assert.ok(dialog.querySelector('.mc-ai-input .mc-ai-veil'), '创建等待期间玩法需求输入区应覆盖 loading 遮罩');

  assert.equal(scaffoldRequest.name, 'kids-game-702');
  assert.equal(scaffoldRequest.title, '合成大西瓜');
  assert.equal(scaffoldRequest.template, 'collector');
  assert.equal(agentRequest, undefined, '会话确认前不得自动投递');
  const sessionModal = container.querySelector('.mc-session-modal');
  assert.ok(sessionModal, '模板游戏创建后应打开会话选择弹窗');
  await click(btnByText(sessionModal, 'Template Session'));
  await click(sessionModal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(container.querySelector('.mc-create-modal'), null);
  assert.match(agentRequest.prompt, /合成大西瓜 · 复杂 · 数字合成/);
  assert.match(agentRequest.prompt, /相同水果相碰合成更大的水果/);
});

test('游戏 AI 创建在会话选择弹窗取消时保留项目且不发送指令', async (t) => {
  let created = false;
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => ({
        ok: true,
        exists: true,
        games: created ? [{ dir: 'my-game', title: '星光冒险', buildPath: 'my-game/build/index.html', hasBuild: true, slots: [] }] : [],
        files: [],
        summary: { fileCount: 0, totalWords: 0, gameCount: created ? 1 : 0 },
      }),
      workspace_scaffold: () => {
        created = true;
        return { ok: true, project: 'my-game', built: { html: '<h1>GAME</h1>', buildId: 'b1', bytes: 100, outPath: 'my-game/build/index.html' }, created: [] };
      },
      workspace_read: () => ({ ok: true, content: '<h1>GAME</h1>' }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await click(btnByText(container, '新建小游戏项目'));
  const dialog = container.querySelector('.mc-create-modal');
  assert.ok(dialog);
  await act(async () => { setInputValue(dom, dialog.querySelector('.mc-game-prompt'), '创建一个收集游戏'); });
  await click(btnByText(dialog, 'AI 创建游戏'));
  await flush();

  const modal = container.querySelector('.mc-session-modal');
  assert.ok(modal, '游戏创建完成后应等待用户选择会话');
  assert.equal(fetchCalls.some((body) => ['session_create', 'session_prompt'].includes(body.action)), false, '未确认前不得创建或投递');
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
  });
  assert.equal(
    dom.window.document.activeElement,
    modal.querySelector('.mc-session-cancel'),
    '嵌套游戏弹窗不得抢走会话弹窗的键盘焦点',
  );
  await click(modal.querySelector('.mc-session-cancel'));
  await flush();

  assert.equal(container.querySelector('.mc-session-modal'), null);
  assert.ok(container.querySelector('.mc-project-card'), '取消会话选择后已创建的游戏项目必须保留');
  assert.match(container.querySelector('.mc-toast').textContent, /游戏项目已创建，但 AI 指令未发送/);
  assert.equal(fetchCalls.some((body) => ['session_create', 'session_prompt'].includes(body.action)), false);
});

test('媒体作品按当前模式过滤，紧凑卡片只显示状态粗点且清理不跨类型', async (t) => {
  const works = [
    { id: 'image-ok', submissionId: 'image-ok', type: 'image', status: 'succeeded', prompt: '成功图片', createdAt: 4, artifacts: [{ url: 'https://example.com/image-ok.png', state: 'available', kind: 'image' }] },
    { id: 'image-failed', submissionId: 'image-failed', type: 'image', status: 'failed', prompt: '失败图片', createdAt: 3, artifacts: [], error: { message: 'failed' } },
    { id: 'video-ok', submissionId: 'video-ok', type: 'video', status: 'succeeded', prompt: '成功视频', createdAt: 2, artifacts: [{ url: 'https://example.com/video-ok.mp4', state: 'available', kind: 'video' }] },
    { id: 'video-pending', submissionId: 'video-pending', type: 'video', status: 'pending', prompt: '生成中视频', createdAt: 1, artifacts: [], recoveryRequired: false },
  ];
  const { container, dom } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 2, '图片模式只显示两张图片');
  assert.match(container.querySelector('.mc-gallery-head h2').textContent, /我的作品 \(2\)/);
  const badges = [...container.querySelectorAll('.mc-tile .mc-work-badge')];
  assert.equal(badges.every((badge) => /^(已完成|失败)$/.test(badge.textContent.trim())), true, '作品卡片右上角显示状态文字，不显示图片/视频文字');
  assert.equal(badges.every((badge) => badge.querySelector('.mc-tile-status-dot') !== null), true);
  assert.equal(badges.some((badge) => /图片|视频|succeeded|failed/.test(badge.textContent)), false, '徽标不得拼接类型或原始状态');
  assert.equal(container.querySelectorAll('.mc-tile-status-dot.failed').length, 1, '失败图片使用红色粗点');
  assert.equal(container.querySelectorAll('.mc-tile-status-dot:not(.failed)').length, 1, '成功图片使用绿色粗点');
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-tile-media img, \.mc-tile-media video\s*\{[^}]*height:\s*auto/, '实际媒体必须由自然宽高比撑开');
  assert.equal(/\.mc-tile-media\s*\{[^}]*aspect-ratio:/.test(css), false, '实际媒体容器不得使用统一比例造成留边');
  assert.equal(/\.mc-tile-media\.empty\s*\{[^}]*aspect-ratio:/.test(css), false, '无媒体占位不得用固定比例裁切错误与状态文案');
  assert.match(css, /\.mc-tile-media\.empty\s*\{[^}]*min-height:\s*160px/, '无媒体占位保留最小高度');
  assert.match(css, /\.mc-tile-media \.mc-tile-badge\s*\{[^}]*right:\s*9px/);

  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 2, '视频模式只显示两条视频');
  assert.match(container.querySelector('.mc-gallery-head h2').textContent, /我的作品 \(2\)/);
  assert.equal(
    [...container.querySelectorAll('.mc-tile .mc-work-badge')].every((badge) => badge.textContent.trim().length > 0 && !/图片|视频/.test(badge.textContent)),
    true,
    '视频作品卡片同样只显示状态文字',
  );
  await click(btnByText(container, '清理已完成'));
  await click(btnByText(container.querySelector('[role="dialog"]'), '确认移除'));
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 1, '视频已完成被清理，生成中视频保留');
  assert.match(container.querySelector('.mc-tile-prompt').textContent, /生成中视频/);

  await click(container.querySelectorAll('.mc-mode-pill')[1]);
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 2, '视频清理不得删除任何图片作品');
  assert.equal(JSON.parse(dom.window.localStorage.getItem('mycreator.works.v1')).length >= 3, true);
  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  assert.equal(createConsoleLocale().ZH.panelLabel, '创作控制台');
});


test('图片与视频瀑布流按可用宽度动态减列并从起始边排列', async (t) => {
  const items = Array.from({ length: 8 }, (_, index) => ({
    id: `responsive-${index}`,
    submissionId: `responsive-${index}`,
    type: 'image',
    status: 'succeeded',
    prompt: `作品 ${index + 1}`,
    createdAt: index + 1,
    artifacts: [{ url: `https://example.com/${index}.png`, state: 'available', kind: 'image' }],
  }));
  const { container, dom } = await mountWorkbench(t, {
    innerWidth: 1200,
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: { chat_works: () => ({ ok: true, submissions: [] }) },
  });
  await flush();
  const grid = container.querySelector('.mc-grid');
  const cases = [
    [1200, 4],
    [900, 3],
    [700, 2],
    [400, 1],
  ];
  for (const [width, columns] of cases) {
    Object.defineProperty(dom.window, 'innerWidth', { value: width, configurable: true });
    await act(async () => { dom.window.dispatchEvent(new dom.window.Event('resize')); });
    await flush();
    assert.equal(container.querySelectorAll('.mc-waterfall-column').length, columns, `${width}px 应显示 ${columns} 列`);
    assert.equal(grid.style.gridTemplateColumns, `repeat(${columns}, minmax(0, 1fr))`);
    assert.equal(grid.style.width, '', '不再用固定整组宽度居中');
  }
  const mod = await import(worksModuleUrl);
  assert.deepEqual([1200, 900, 700, 400].map(mod.waterfallColumnCount), [4, 3, 2, 1]);
  assert.equal(mod.waterfallColumnCount(240), 1, '小于单卡宽度也必须保持单列');
  assert.match(container.querySelector('style[data-plugin]').textContent, /\.mc-grid\s*\{[^}]*max-width:\s*100%/);
});


test('图片与视频分别提供 6 条不同的灵感提示词', async (t) => {
  const { container } = await mountWorkbench(t);
  await flush();
  const imageIdeas = [...container.querySelectorAll('.mc-ideas .mc-idea')].map((node) => node.textContent);
  assert.equal(imageIdeas.length, 6);

  await click(container.querySelectorAll('.mc-mode-pill')[2]);
  await flush();
  const videoIdeas = [...container.querySelectorAll('.mc-ideas .mc-idea')].map((node) => node.textContent);
  assert.equal(videoIdeas.length, 6);
  assert.notDeepEqual(videoIdeas, imageIdeas);
  assert.equal(videoIdeas.some((idea) => /镜头|运镜|推近|环绕|航拍/.test(idea)), true);

  const css = container.querySelector('style[data-plugin]').textContent;
  const ideaRules = [...css.matchAll(/\.mc-ideas\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(ideaRules.length > 0, '必须存在 .mc-ideas 样式规则');
  assert.ok(ideaRules.some((rule) => /flex-wrap:\s*wrap/.test(rule)), '灵感提示词行必须允许换行');
  for (const rule of ideaRules) {
    assert.doesNotMatch(rule, /flex-wrap:\s*nowrap/, '灵感提示词行不得禁止换行');
    assert.doesNotMatch(rule, /overflow-x:\s*(auto|scroll)/, '灵感提示词行不得横向滚动');
  }
});

test('浏览后端先弹出目录选择框，确认后才保存到所选目录', async (t) => {
  const items = [{
    id: 'browse-save', submissionId: 'browse-save', taskId: 'task-browse', type: 'image', status: 'succeeded',
    prompt: '浏览保存', model: 'image-01', channelId: 'minimax', createdAt: 1,
    artifacts: [{ url: 'https://example.com/browse.png', state: 'available', kind: 'image' }],
  }];
  const { container, fetchCalls } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      pick_output_directory: () => ({ ok: true, kind: 'browse' }),
      list_output_directory: (body) => ({
        ok: true, path: body.path || '/tmp', home: '/tmp', crumbs: [{ name: '/', path: '/', hidden: false }, { name: 'tmp', path: '/tmp', hidden: false }],
        entries: body.path ? [] : [{ name: 'chosen', path: '/tmp/chosen', hidden: false }], truncated: false,
      }),
      download: () => ({ ok: true, dir: '/tmp/chosen', saved: [{ index: 0, path: '/tmp/chosen/browse.png' }], revealed: true }),
    },
  });
  await flush();
  await click(btnByText(container, '保存到本地'));
  await flush();
  const dialog = container.querySelector('.mc-directory-modal');
  assert.ok(dialog, '浏览后端必须显示应用内目录选择框');
  assert.equal(fetchCalls.some((body) => body.action === 'download'), false, '选择目录前不得下载');
  await click(btnByText(dialog, 'chosen'));
  await flush();
  await click(btnByText(dialog, '保存到此目录'));
  await flush();
  const download = fetchCalls.find((body) => body.action === 'download');
  assert.equal(download.outputDir, '/tmp/chosen');
});

test('服务商文档链接随 MiniMax、Vidu、Google 和 Metaso 切换', async (t) => {
  const { container } = await mountWorkbench(t);
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const select = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  const docs = () => dialog.querySelector('.mc-doc-link');
  assert.equal(docs().href, 'https://platform.minimax.io/docs');
  assert.equal(docs().target, '_blank');
  assert.equal(docs().rel, 'noopener noreferrer');
  for (const [label, href] of [
    ['秘塔 AI（Metaso）', 'https://metaso.cn/minimax-h3/api-docs'],
    ['Vidu', 'https://platform.vidu.cn/docs'],
    ['Google Gemini', 'https://ai.google.dev/gemini-api/docs/image-generation'],
  ]) {
    await click(select);
    await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes(label)));
    assert.equal(docs().href, href);
    assert.equal(docs().getAttribute('aria-label'), '查看官方文档');
    assert.equal(dialog.querySelectorAll('select').length, 0);
  }
});

test('默认图片与视频模型按已验证服务商 Tab 保存，切换 Tab 更新模型目录', async (t) => {
  let saved;
  const state = {
    ok: true, configured: true, canEditConfig: false, defaultWorkspace: '', imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3',
    imageChannelId: 'minimax', videoChannelId: 'minimax',
    channels: [
      { id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimax.io', configured: true, enabled: true, verified: true },
      { id: 'metaso', name: '秘塔 AI（Metaso）', driver: 'metaso', baseUrl: 'https://metaso.cn', configured: true, enabled: true, verified: true },
      { id: 'vidu', name: 'Vidu', driver: 'vidu', baseUrl: 'https://api.vidu.cn', configured: true, enabled: true, verified: false },
    ],
    providerPresets: TEST_PROVIDER_PRESETS,
  };
  const { container } = await mountWorkbench(t, {
    handlers: {
      state: () => state,
      config: (body) => {
        saved = body;
        return {
          ok: true, configured: true, ...body.patch,
          channels: body.patch.channels.map((channel) => ({
            ...channel, apiKey: undefined, configured: channel.enabled,
            verified: state.channels.find((item) => item.id === channel.id)?.verified === true,
          })),
        };
      },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const tabs = () => [...dialog.querySelectorAll('[role="tab"]')];
  assert.deepEqual(tabs().map((node) => node.textContent), ['MiniMax Global', '秘塔 AI（Metaso）']);
  assert.equal(tabs().some((node) => node.textContent.includes('Vidu')), false);

  await click(dialog.querySelector('[aria-label="默认图片模型"]'));
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent === 'image-01-live'));
  await click(dialog.querySelector('[aria-label="默认视频模型"]'));
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent === 'MiniMax-H3'));

  const service = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('Vidu')));
  assert.equal(dialog.querySelector('[role="tab"][aria-selected="true"]').textContent, 'MiniMax Global');
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'image-01-live');
  assert.equal(dialog.querySelector('[aria-label="默认视频模型"] .mc-select-value').textContent, 'MiniMax-H3');

  await click(tabs().find((node) => node.textContent === '秘塔 AI（Metaso）'));
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'MiniMax-H3-Image');
  assert.equal(dialog.querySelector('[aria-label="默认视频模型"] .mc-select-value').textContent, 'MiniMax-H3');

  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存渠道与模型'));
  await flush();
  assert.ok(saved);
  assert.equal(saved.patch.imageChannelId, 'metaso');
  assert.equal(saved.patch.videoChannelId, 'metaso');
  assert.equal(saved.patch.imageModel, 'MiniMax-H3-Image');
  assert.equal(saved.patch.videoModel, 'MiniMax-H3');
  assert.deepEqual([...saved.patch.verifiedChannels].sort(), ['metaso', 'minimax']);
  for (const id of ['minimax', 'metaso', 'vidu']) {
    assert.equal(saved.patch.channels.find((channel) => channel.id === id).enabled, true, `${id} 已配置服务商不得被保存禁用`);
  }
});

test('OpenAI 与 SiliconFlow 禁用视频默认，百度显示高级输入要求', async (t) => {
  let saved;
  const channels = ['minimax', 'openai', 'siliconflow', 'baidu'].map((id) => {
    const preset = TEST_PROVIDER_PRESETS.find((item) => item.id === id);
    return {
      id, name: preset.name, driver: id === 'openai' || id === 'siliconflow' ? 'openai-images' : id,
      baseUrl: preset.baseUrl, configured: true, enabled: true, verified: true,
    };
  });
  const state = {
    ok: true, configured: true, canEditConfig: false, defaultWorkspace: '', imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3',
    imageChannelId: 'minimax', videoChannelId: 'minimax',
    channels,
    providerPresets: TEST_PROVIDER_PRESETS,
  };
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      state: () => state,
      config: (body) => {
        saved = body;
        return { ok: true, configured: true, ...body.patch, channels: body.patch.channels.map((channel) => ({ ...channel, apiKey: undefined, configured: channel.enabled, verified: true })) };
      },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const tab = (label) => [...dialog.querySelectorAll('[role="tab"]')].find((node) => node.textContent === label);

  await click(tab('OpenAI Images'));
  const video = dialog.querySelector('[aria-label="默认视频模型"]');
  assert.equal(video.disabled, true);
  assert.equal(video.querySelector('.mc-select-value').textContent, '当前预设不支持视频');
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存渠道与模型'));
  await flush();
  assert.equal(saved.patch.imageChannelId, 'openai');
  assert.equal(saved.patch.videoModel, '');
  assert.equal(saved.patch.videoChannelId, '');

  await click(tab('SiliconFlow'));
  assert.equal(dialog.querySelector('[aria-label="默认视频模型"]').disabled, true);

  await click(tab('百度千帆'));
  assert.match(dialog.textContent, /人物、分镜、音频和台词/);
});

test('默认模型只列已验证服务商，无验证时显示引导空态', async (t) => {
  const state = testState([testChannel('minimax', { configured: true, verified: false })]);
  const { container, dom } = await mountWorkbench(t, { handlers: { state: () => state } });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelectorAll('[role="tab"]').length, 0);
  assert.equal(dialog.querySelector('.mc-default-models'), null);
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"]'), null);
  const empty = dialog.querySelector('.mc-default-models-empty');
  assert.ok(empty);
  assert.match(empty.textContent, /连接测试/);
  await click(btnByText(empty, '配置服务商'));
  assert.equal(dom.window.document.activeElement?.id, 'mc-channel-api-key');
});

test('已保存密钥连接测试成功后默认模型出现该服务商 Tab', async (t) => {
  let state = testState([testChannel('minimax'), testChannel('openai', { verified: false })]);
  const { container } = await mountWorkbench(t, {
    handlers: {
      state: () => state,
      probe: () => {
        state = {
          ...state,
          channels: state.channels.map((channel) => (channel.id === 'openai' ? { ...channel, verified: true } : channel)),
        };
        return {
          ok: true, provider: 'openai-images', models: [{ id: 'gpt-image-2.6-flare', type: 'image' }],
          verifiedPersisted: true, channels: state.channels,
        };
      },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const tabLabels = () => [...dialog.querySelectorAll('[role="tab"]')].map((node) => node.textContent);
  assert.deepEqual(tabLabels(), ['MiniMax Global']);
  const service = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('OpenAI Images')));
  await click(btnByText(dialog, '测试连接'));
  await flush();
  assert.deepEqual(tabLabels(), ['MiniMax Global', 'OpenAI Images']);
  assert.equal(dialog.querySelector('[role="tab"][aria-selected="true"]').textContent, 'MiniMax Global');
  await click([...dialog.querySelectorAll('[role="tab"]')].find((node) => node.textContent === 'OpenAI Images'));
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'gpt-image-2.6-flare');
});

test('未保存新密钥测试成功获得临时 Tab，修改密钥撤销并在保存时持久化', async (t) => {
  let saved;
  let state = testState([
    testChannel('minimax', { configured: true, verified: false }),
    testChannel('siliconflow', { configured: false, enabled: false, verified: false }),
  ]);
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      state: () => state,
      probe: () => ({ ok: true, provider: 'siliconflow', models: [{ id: 'Kwai-Kolors/Kolors', type: 'image' }] }),
      config: (body) => {
        saved = body;
        state = {
          ...state,
          channels: state.channels.map((channel) => (
            channel.id === 'siliconflow'
              ? { ...channel, configured: true, enabled: true, verified: true }
              : channel
          )),
        };
        return { ok: true, configured: true, ...body.patch, channels: state.channels };
      },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const tabLabels = () => [...dialog.querySelectorAll('[role="tab"]')].map((node) => node.textContent);
  const service = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('SiliconFlow')));
  const input = dialog.querySelector('#mc-channel-api-key');
  await act(async () => { setInputValue(dom, input, 'new-key'); });
  assert.equal(tabLabels().length, 0);
  await click(btnByText(dialog, '测试连接'));
  await flush();
  assert.deepEqual(tabLabels(), ['SiliconFlow']);
  assert.match(dialog.querySelector('.mc-status-pill').textContent, /未配置密钥/);
  assert.equal(dialog.querySelector('[role="tab"][aria-selected="true"]').textContent, 'SiliconFlow');
  await act(async () => { setInputValue(dom, input, 'changed-key'); });
  assert.equal(tabLabels().length, 0);
  assert.ok(dialog.querySelector('.mc-default-models-empty'));
  await act(async () => { setInputValue(dom, input, 'new-key'); });
  await click(btnByText(dialog, '测试连接'));
  await flush();
  assert.deepEqual(tabLabels(), ['SiliconFlow']);
  await click(btnByText(dialog, '保存'));
  await flush();
  assert.ok(saved);
  const silicon = saved.patch.channels.find((channel) => channel.id === 'siliconflow');
  assert.equal(silicon.apiKey, 'new-key');
  assert.equal(silicon.enabled, true);
  assert.deepEqual(saved.patch.verifiedChannels, ['siliconflow']);
  assert.ok(tabLabels().includes('SiliconFlow'));
});

test('保存设置保留遗留自定义渠道的启用语义', async (t) => {
  let saved;
  const state = testState([
    testChannel('minimax'),
    {
      id: 'legacy-custom', name: 'Legacy', driver: 'mote', baseUrl: 'http://127.0.0.1:8188',
      models: ['legacy-image'], configured: true, enabled: true, verified: false,
    },
  ]);
  const { container } = await mountWorkbench(t, {
    handlers: {
      state: () => state,
      config: (body) => { saved = body; return { ok: true, configured: true, ...body.patch, channels: state.channels }; },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存渠道与模型'));
  await flush();
  assert.ok(saved);
  const legacy = saved.patch.channels.find((channel) => channel.id === 'legacy-custom');
  assert.equal(legacy.enabled, true, '保存预置服务商不得禁用遗留自定义渠道');
  assert.equal(legacy.apiKey, '', 'Client 不得回传或清空既有密钥');
});

test('保存其他渠道时不覆盖已有百炼业务空间端点', async (t) => {
  const preset = { id: 'aliyun', provider: 'aliyun', name: '百炼', baseUrl: 'https://dashscope.aliyuncs.com/api/v1', imageModel: 'qwen-image-3.0-pro', videoModel: 'wan3.0-video', models: [{ id: 'qwen-image-3.0-pro', type: 'image' }, { id: 'wan3.0-video', type: 'video' }] };
  const stored = 'https://workspace-example.cn-beijing.maas.aliyuncs.com/api/v1';
  const state = testState([testChannel('minimax'), testChannel('aliyun', { baseUrl: stored })], { providerPresets: [...TEST_PROVIDER_PRESETS, preset] });
  let saved;
  const { container } = await mountWorkbench(t, { handlers: {
    state: () => state,
    config: (body) => { saved = body.patch; return { ok: true, ...state }; },
  } });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(btnByText(container.querySelector('[role="dialog"]'), '保存'));
  await flush();
  assert.equal(saved.channels.find((channel) => channel.id === 'aliyun').baseUrl, stored);
});

test('默认模型 Tab 支持键盘切换与 ARIA，初始优先 imageChannelId', async (t) => {
  const state = testState([testChannel('minimax'), testChannel('metaso')]);
  const { container, dom } = await mountWorkbench(t, { handlers: { state: () => state } });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const tabs = () => [...dialog.querySelectorAll('[role="tab"]')];
  assert.deepEqual(tabs().map((node) => node.textContent), ['MiniMax Global', '秘塔 AI（Metaso）']);
  const press = (node, key) => act(async () => {
    node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  tabs()[0].focus();
  await press(tabs()[0], 'ArrowRight');
  assert.equal(tabs()[1].getAttribute('aria-selected'), 'true');
  assert.equal(dom.window.document.activeElement, tabs()[1]);
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'MiniMax-H3-Image');
  await press(tabs()[1], 'Home');
  assert.equal(tabs()[0].getAttribute('aria-selected'), 'true');
  await press(tabs()[0], 'ArrowLeft');
  assert.equal(tabs()[1].getAttribute('aria-selected'), 'true');
  assert.equal(dialog.querySelector('[role="tablist"]').getAttribute('aria-label'), '默认模型服务商');
  const panel = dialog.querySelector('[role="tabpanel"]');
  assert.ok(panel);
  assert.equal(tabs()[1].getAttribute('aria-controls'), panel.id);

  const priority = testState([testChannel('minimax'), testChannel('metaso')], {
    imageChannelId: 'metaso', videoChannelId: 'minimax',
  });
  const second = await mountWorkbench(t, { handlers: { state: () => priority } });
  await flush();
  await click(second.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const secondDialog = second.container.querySelector('[role="dialog"]');
  assert.equal(
    secondDialog.querySelector('[role="tab"][aria-selected="true"]').textContent,
    '秘塔 AI（Metaso）',
  );
});

test('渠道设置只需预设和 API Key，并自动构造默认图片与视频模型', async (t) => {
  let configRequest;
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      state: () => ({
        ok: true, configured: false, canEditConfig: false, defaultWorkspace: '', imageModel: 'image-01', videoModel: 'MiniMax-Hailuo-2.3',
        channels: [{ id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimax.io', configured: false, enabled: true }],
      }),
      config: (body) => {
        configRequest = body;
        return {
          ok: true, configured: true, canEditConfig: false, imageModel: body.patch.imageModel, videoModel: body.patch.videoModel,
          channels: body.patch.channels.map((channel) => ({ ...channel, apiKey: undefined, configured: channel.enabled })),
        };
      },
    },
  });
  await flush();
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelectorAll('input[type="password"]').length, 1, '设置页只保留一个 API Key 输入框');
  assert.equal(dialog.querySelector('input[type="password"]').type, 'password');
  assert.equal(dialog.querySelectorAll('.mc-settings-modes input[type="checkbox"]').length, 2, '模式显示区提供游戏和小说两个独立开关');
  assert.equal(dialog.querySelector('input[aria-label="接口地址"]'), null);
  assert.equal(dialog.querySelector('input[aria-label="模型列表（逗号分隔）"]'), null);
  assert.equal(btnByText(dialog, '保存').disabled, true, '未配置且未填密钥时不能保存');

  await act(async () => { setInputValue(dom, dialog.querySelector('input[type="password"]'), 'preset-secret'); });
  await click(btnByText(dialog, '保存'));
  await flush();
  assert.ok(configRequest);
  assert.equal(configRequest.patch.imageModel, 'image-01');
  assert.equal(configRequest.patch.videoModel, 'MiniMax-Hailuo-2.3');
  assert.equal(configRequest.patch.imageChannelId, 'minimax');
  assert.equal(configRequest.patch.videoChannelId, 'minimax');
  const minimax = configRequest.patch.channels.find((channel) => channel.id === 'minimax');
  assert.equal(minimax.apiKey, 'preset-secret');
  assert.equal(minimax.baseUrl, 'https://api.minimax.io');
  assert.equal(minimax.driver, 'minimax');
  assert.equal(minimax.enabled, true);
  assert.equal(Object.hasOwn(configRequest.patch, 'outputDir'), false, '保存目录不再属于渠道设置');
});


test('T29 style.css 是唯一主题来源且原样注入 Client', async (t) => {
  const source = await readFile(new URL('../src/client/styles/style.css', import.meta.url), 'utf8');
  const { container } = await mountWorkbench(t);
  const injected = container.querySelector('style[data-plugin="dsh-mycreator-plugin"]').textContent;
  assert.equal(injected.trim(), source.trim());
  await assert.rejects(readFile(new URL('../src/client/styles/console.ts', import.meta.url), 'utf8'));
  assert.equal(injected.includes('export const CONSOLE_CSS'), false);
  const libFiles = await readdir(new URL('../lib', import.meta.url));
  assert.equal(libFiles.includes('style.css'), false, 'CSS 应嵌入 client.js，不产生额外资源请求');

  const { checkArtifacts } = await import('../scripts/build.mjs');
  const original = await readFile(clientUrl, 'utf8');
  try {
    await writeFile(clientUrl, `${original}\n// stale style.css artifact\n`, 'utf8');
    await assert.rejects(checkArtifacts(), /lib\/client\.js is missing or out of date/);
  } finally {
    await writeFile(clientUrl, original, 'utf8');
  }
  await checkArtifacts();
});

test('T30 普通按钮使用灰色边框，立即生成与返回对话使用主题色', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /--mc-button-bg:\s*var\(--dsw-alias-bg-layer-1, #ffffff\)/);
  assert.match(css, /--mc-button-bg-hover:\s*var\(--dsw-alias-interactive-bg-hover, rgba\(15, 23, 42, 0\.05\)\)/);
  assert.match(css, /--mc-button-text:\s*var\(--dsw-alias-label-primary, #0f172a\)/);
  assert.match(css, /--mc-button-border:\s*var\(--dsw-alias-border-l2, #d1d5db\)/);
  assert.match(css, /\.mc-btn\s*\{[^}]*border:\s*1px solid var\(--mc-button-border\)[^}]*background:\s*var\(--mc-button-bg\)[^}]*color:\s*var\(--mc-button-text\)/);
  assert.match(css, /\.mc-btn:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--mc-button-bg-hover\)[^}]*color:\s*var\(--mc-button-text-hover\)[^}]*border-color:\s*var\(--mc-button-border\)/);
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-cta-from\), var\(--mc-cta-to\)\)[^}]*color:\s*var\(--mc-cta-text\)/);
  assert.match(css, /\.mc-btn\.primary:hover:not\(:disabled\)\s*\{[^}]*background:\s*linear-gradient[^}]*color:\s*var\(--mc-cta-text\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-cta-from\), var\(--mc-cta-to\)\)[^}]*color:\s*var\(--mc-cta-text\)/);
  assert.match(css, /\.mc-send-circle:hover:not\(:disabled\)\s*\{[^}]*background:\s*linear-gradient[^}]*color:\s*var\(--mc-cta-text\)/);
  assert.ok(btnByText(container, '立即生成').classList.contains('mc-send-circle'));
  assert.ok(btnByText(container, '返回对话').classList.contains('primary'));
  assert.equal(css.includes(':is(.mc-btn,'), false, '批量规则不得重新给按钮加黑边');
});

test('T31 全部输入控件共享白色输入语义', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /--mc-input-bg:\s*var\(--dsw-alias-bg-layer-1, #ffffff\)/);
  assert.match(css, /--mc-input-text:\s*var\(--dsw-alias-label-primary, #0f172a\)/);
  assert.match(css, /--mc-input-placeholder:\s*var\(--dsw-alias-label-secondary, #5a6678\)/);
  for (const selector of ['mc-input', 'mc-select-trigger', 'mc-popover-search', 'mc-textarea', 'mc-game-prompt', 'mc-editor']) {
    const rule = css.match(new RegExp(`\\.${selector}\\s*\\{([^}]+)\\}`))?.[1] || '';
    assert.match(rule, /background:\s*var\(--mc-input-bg\)/, selector);
    assert.match(rule, /color:\s*var\(--mc-input-text\)/, selector);
  }
});

test('T32 顶部五模式使用全局文本与交互颜色', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /--mc-nav-text:\s*var\(--dsw-alias-label-primary, #0f172a\)/);
  assert.match(css, /\.mc-mode-pill\s*\{[^}]*color:\s*var\(--mc-nav-text\)/);
  assert.match(css, /\.mc-mode-pill:hover\s*\{[^}]*color:\s*var\(--mc-nav-text\)[^}]*background:\s*var\(--mc-nav-hover-bg\)/);
  const active = css.match(/\.mc-mode-pill\[aria-pressed="true"\]\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(active, /background:\s*var\(--mc-nav-active-bg\)/);
  assert.match(active, /color:\s*var\(--mc-nav-text\)/);
  assert.equal(/linear-gradient|box-shadow/.test(active), false);
  const modes = [...container.querySelectorAll('.mc-mode-pill')];
  assert.equal(modes.length, 5);
  for (const [index, mode] of modes.entries()) {
    assert.equal(mode.querySelector('svg').getAttribute('stroke'), 'currentColor');
    await click(mode);
    assert.equal(container.querySelectorAll('.mc-mode-pill[aria-pressed="true"]').length, 1);
    assert.equal(container.querySelectorAll('.mc-mode-pill')[index].getAttribute('aria-pressed'), 'true');
  }
});

test('图片和视频提示词输入框增高 50%，其他编辑区保持原高度', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-composer \.mc-textarea\s*\{[^}]*min-height:\s*111px/);
  assert.match(css, /\.mc-textarea\s*\{[^}]*min-height:\s*74px[^}]*resize:\s*vertical/);
  assert.match(css, /\.mc-game-prompt\s*\{[^}]*min-height:\s*104px/);

  for (const label of ['图片', '视频']) {
    await click([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === label));
    const textarea = container.querySelector('.mc-composer .mc-textarea');
    assert.ok(textarea, `${label}模式应显示媒体提示词输入框`);
    assert.equal(textarea.closest('.mc-composer') !== null, true);
  }
});

test('T33 已配置密钥显示固定掩码且保存不会提交掩码', async (t) => {
  let configRequest;
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      config: (body) => {
        configRequest = body;
        return { ok: true, configured: true, ...body.patch, channels: body.patch.channels.map((channel) => ({ ...channel, configured: channel.enabled })) };
      },
    },
  });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const input = dialog.querySelector('#mc-channel-api-key');
  assert.equal(input.placeholder, '********');
  assert.equal(input.value, '');
  assert.ok(input.getAttribute('aria-describedby'));
  await act(async () => { setInputValue(dom, input, 'replacement-secret'); });
  await act(async () => { setInputValue(dom, input, ''); });
  assert.equal(input.placeholder, '********');
  await click(btnByText(dialog, '保存'));
  const minimax = configRequest.patch.channels.find((channel) => channel.id === 'minimax');
  assert.equal(minimax.apiKey, '');
  assert.notEqual(minimax.apiKey, '********');
  assert.equal(JSON.stringify(configRequest).includes('replacement-secret'), false);
});

test('T34 密钥行探测分别使用已存密钥与新密钥且不自动保存', async (t) => {
  const probes = [];
  let configCalls = 0;
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      probe: (body) => {
        probes.push(body);
        return { ok: true, provider: 'minimax', models: [{ id: 'image-01', type: 'image' }] };
      },
      config: () => { configCalls += 1; return { ok: true }; },
    },
  });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  const input = dialog.querySelector('#mc-channel-api-key');
  const probeButton = btnByText(dialog, '测试连接');
  assert.equal(probeButton.type, 'button');
  assert.ok(probeButton.closest('.mc-key-row').contains(input));
  await click(probeButton);
  assert.equal(Object.hasOwn(probes[0], 'apiKey'), false);
  assert.match(dialog.textContent, /连接成功.*1/);
  assert.equal(configCalls, 0);

  const service = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('OpenAI Images')));
  await act(async () => { setInputValue(dom, input, 'new-unsaved-secret'); });
  await click(btnByText(dialog, '测试连接'));
  assert.equal(probes[1].channelId, 'openai');
  assert.equal(probes[1].driver, 'openai-images');
  assert.equal(probes[1].apiKey, 'new-unsaved-secret');
  assert.equal(configCalls, 0);
  assert.ok(dialog.querySelector('.mc-key-row .mc-status-pill').textContent.includes('未配置密钥'), '新密钥探测成功不得写成已保存');
});

test('T35 切换服务商会取消旧探测并忽略迟到结果', async (t) => {
  let resolveProbe;
  let probeSignal;
  const { container } = await mountWorkbench(t, {
    handlers: {
      probe: (_body, init) => {
        probeSignal = init.signal;
        return new Promise((resolve) => { resolveProbe = resolve; });
      },
    },
  });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  await click(btnByText(dialog, '测试连接'));
  assert.equal(btnByText(dialog, '测试中…').disabled, true, '探测中不得重复发起');
  assert.equal(btnByText(dialog, '保存').disabled, true, '探测与保存不得并发');
  const service = dialog.querySelector('.mc-settings-channels .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('秘塔 AI（Metaso）')));
  assert.equal(probeSignal.aborted, true);
  await act(async () => { resolveProbe({ ok: true, provider: 'minimax', models: [{ id: 'late', type: 'image' }] }); });
  await flush();
  assert.equal(dialog.textContent.includes('连接成功'), false);
});


test('T34 探测失败与不支持状态均可见且不会误报成功', async (t) => {
  const results = [
    { ok: false, error: { message: '鉴权失败', code: 'authorization_failed' } },
    { ok: false, error: { message: 'unsupported', code: 'probe_unsupported' } },
  ];
  const { container } = await mountWorkbench(t, {
    handlers: { probe: () => results.shift() },
  });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  await click(btnByText(dialog, '测试连接'));
  assert.match(dialog.querySelector('.mc-probe-result.error').textContent, /探测失败.*鉴权失败/);
  await click(btnByText(dialog, '测试连接'));
  assert.match(dialog.querySelector('.mc-probe-result.unsupported').textContent, /暂不支持自动探测/);
  assert.equal(dialog.textContent.includes('连接成功'), false);
});

test('T35 关闭弹窗会取消探测并忽略卸载后的响应', async (t) => {
  let resolveProbe;
  let probeSignal;
  const { container } = await mountWorkbench(t, {
    handlers: {
      probe: (_body, init) => {
        probeSignal = init.signal;
        return new Promise((resolve) => { resolveProbe = resolve; });
      },
    },
  });
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  await click(btnByText(dialog, '测试连接'));
  await click(btnByText(dialog, '关闭'));
  assert.equal(probeSignal.aborted, true);
  assert.equal(container.querySelector('[role="dialog"]'), null);
  await act(async () => { resolveProbe({ ok: true, provider: 'minimax', models: [{ id: 'late', type: 'image' }] }); });
  await flush();
  assert.equal(container.textContent.includes('连接成功'), false);
});

/* ===== 灵感模式与做同款 ===== */

test('灵感模式常驻、不受游戏小说开关影响且可持久化恢复', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频']);
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(container.querySelector('[role="dialog"] input[aria-label="显示游戏"]'));
  await flush();
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['灵感', '图片', '视频', '游戏']);
  assert.equal([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '灵感').getAttribute('aria-pressed'), 'true');

  const reloaded = await mountWorkbench(t, { allModes: false });
  await flush();
  await click([...reloaded.container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '灵感'));
  await flush();
  assert.equal(reloaded.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(reloaded.dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');

  const fromHandoff = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.handoff.v1': JSON.stringify({ mode: 'inspiration', workspace: '/tmp/insp-workspace', sessionId: '' }) },
  });
  await flush();
  assert.equal(fromHandoff.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(fromHandoff.dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');
});

test('灵感页使用 MyCreator 控件与主题，支持案例库切换、检索筛选、收藏和键盘可达的做同款按钮', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  assert.ok(section, '灵感模式应渲染素材库');
  assert.equal(container.querySelectorAll('select').length, 0, '灵感页不得出现原生 select');
  assert.equal(section.querySelectorAll('.mc-insp-toolbar .mc-select-trigger').length, 0, '分类只由分类标签选择，不再重复提供下拉');
  assert.equal(section.textContent.includes('全部风格'), false);
  assert.equal(section.textContent.includes('全部场景'), false);
  assert.deepEqual([...section.querySelectorAll('.mc-insp-source')].map((node) => node.textContent), ['GPT Images', 'Nano Banana', '风格图鉴', 'Seedance', '广告视频', '其他视频']);
  assert.equal(section.querySelector('.mc-insp-source[aria-selected="true"]').textContent, 'GPT Images');
  assert.equal(fetchCalls.filter((body) => body.action === 'inspirations').length, 1);
  assert.deepEqual(fetchCalls.filter((body) => body.action === 'inspiration-library').map((body) => body.libraryId), ['gpt-images'], '首屏只加载当前案例库');
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 2);
  assert.equal(section.querySelectorAll('.mc-insp-card [data-action="make-same"]').length, 2);
  const firstMake = section.querySelector('.mc-insp-card [data-action="make-same"]');
  assert.equal(firstMake.tagName, 'BUTTON', '做同款标签必须是可聚焦按钮');
  assert.equal(firstMake.disabled, false);
  const cardMeta = section.querySelector('.mc-insp-card-meta');
  assert.ok(cardMeta, '卡片标签与做同款应在同一行');
  assert.equal(cardMeta.querySelector('[data-action="make-same"]'), firstMake, '做同款按钮必须位于标签行右侧');
  assert.equal(cardMeta.querySelector('span')?.textContent, '图片·海报排版', '标签行左侧应按「媒体类型·分类」展示');
  assert.equal(section.querySelector('.mc-insp-card-foot'), null, '不得保留独立的做同款行');
  firstMake.focus();
  assert.equal(dom.window.document.activeElement, firstMake, '做同款按钮可聚焦');
  assert.equal(section.querySelector('.mc-insp-head'), null, '不得显示顶部标题说明区');
  assert.equal(section.textContent.includes('Prompt inspiration'), false);
  assert.equal(section.textContent.includes('灵感素材'), false);
  assert.equal(section.querySelectorAll('.mc-insp-toolbar > *').length, 2, '搜索区只保留搜索与收藏筛选');
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-insp-card\s*\{/);
  assert.equal(css.includes('.mc-insp-card-foot'), false, '构建样式不得残留独立做同款行规则');
  assert.equal(css.includes('.dsh-ig-'), false, '不得复用参考页样式前缀');
  assert.match(css, /\.mc-insp-toolbar\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0, 1fr\) max-content/);
  const inspToolbarRule = css.match(/\.mc-insp-toolbar\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.doesNotMatch(inspToolbarRule, /\bborder(?:-radius)?\s*:/, '灵感搜索工具栏不得保留外层边框或圆角外框');
  assert.doesNotMatch(inspToolbarRule, /\bbackground(?:-color)?\s*:/, '灵感搜索工具栏不得保留外层背景色');
  assert.doesNotMatch(inspToolbarRule, /\bpadding(?:-[a-z]+)?\s*:/, '灵感搜索工具栏不得保留外层内边距');
  assert.match(css, /\.mc-insp-toolbar \.mc-insp-search\s*\{[^}]*width:\s*100%/);
  assert.match(section.querySelector('.mc-insp-visual img').getAttribute('src'), /\/api\/mycreator\/inspiration-image\?libraryId=gpt-images&caseId=awesome-gpt-image-2%3A%3A544&variant=thumbnail/);
  assert.equal(section.querySelectorAll('.mc-insp-visual img')[1].getAttribute('src'), 'https://example.invalid/case545.jpg', '远程图片地址应直接使用');
  assert.match(section.querySelector('.mc-insp-inspector-image img').getAttribute('src'), /variant=thumbnail/);
  assert.equal([...section.querySelectorAll('img')].some((node) => node.getAttribute('src') === '/images/case544.webp'), false, '打开灯箱前不得加载原图');
  assert.equal(section.querySelector('.mc-insp-card-source').textContent, 'Awesome GPT Image 2');
  assert.match(section.querySelector('.mc-insp-desc').textContent, /child-friendly educational vocabulary/);
  assert.match(section.querySelector('.mc-insp-extra-sources').textContent, /EvoLink GPT Image 2 Prompts/);

  const search = section.querySelector('.mc-insp-search input');
  await act(async () => { setInputValue(dom, search, 'floating train'); });
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1, '搜索必须匹配完整 Prompt');
  await act(async () => { setInputValue(dom, search, ''); });
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 2);

  const categoryOption = [...section.querySelectorAll('.mc-insp-catnav button')].find((node) => node.textContent?.includes('海报排版'));
  assert.ok(categoryOption, '分类标签必须显示翻译后的分类');
  await click(categoryOption);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1, '分类筛选必须收敛结果');

  await click(section.querySelectorAll('.mc-insp-source')[2]);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1, '切换案例库后使用新案例库数据');
  assert.ok(section.querySelector('.mc-insp-card-title').textContent.includes('Playful Deadpan Doodle'));
  assert.equal(section.querySelector('.mc-insp-search input').value, '', '切换案例库必须清空搜索与筛选');
  assert.deepEqual(fetchCalls.filter((body) => body.action === 'inspiration-library').map((body) => body.libraryId), ['gpt-images', 'styles']);

  const favoriteButton = section.querySelector('.mc-insp-card-fav');
  await click(favoriteButton);
  await flush();
  const storedFavorites = JSON.parse(dom.window.localStorage.getItem('mycreator.inspiration_favorites.v1'));
  assert.deepEqual(storedFavorites, ['handraw-style::s-001']);
  assert.ok(section.querySelector('.mc-insp-card-fav').classList.contains('active'));
  await click(section.querySelector('.mc-insp-fav-filter'));
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1);
  assert.equal(fetchCalls.some((body) => body.action === 'generate'), false, '浏览与收藏不得触发生成');

  const reloaded = await mountWorkbench(t, {
    allModes: false,
    seed: {
      'mycreator.active_mode.v1': 'inspiration',
      'mycreator.inspiration_favorites.v1': JSON.stringify(storedFavorites),
    },
  });
  await flush();
  await click(reloaded.container.querySelectorAll('.mc-insp-source')[2]);
  await flush();
  assert.ok(reloaded.container.querySelector('.mc-insp-card-fav').classList.contains('active'), '收藏必须跨重新打开保留');
});

test('灵感页六个案例库页签按中英文显示且不包含旧视频创作库', async (t) => {
  const zh = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const zhTabs = [...zh.container.querySelectorAll('.mc-insp-source')].map((node) => node.textContent);
  assert.deepEqual(zhTabs, ['GPT Images', 'Nano Banana', '风格图鉴', 'Seedance', '广告视频', '其他视频']);
  assert.equal(zhTabs.includes('视频创作'), false);

  const en = await mountWorkbench(t, {
    allModes: false,
    language: 'en-US',
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const enTabs = [...en.container.querySelectorAll('.mc-insp-source')].map((node) => node.textContent);
  assert.deepEqual(enTabs, ['GPT Images', 'Nano Banana', 'Style Guide', 'Seedance', 'Video Ads', 'Other Videos']);
  assert.equal(enTabs.includes('Video Creation'), false);
  assert.equal(en.container.querySelector('.mc-insp-source[aria-selected="true"]').textContent, 'GPT Images');
});

test('三个视频库按需加载与缓存，搜索和分类只作用于当前视频库', async (t) => {
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  const tabs = () => [...section.querySelectorAll('.mc-insp-source')];
  const loads = () => fetchCalls
    .filter((body) => body.action === 'inspiration-library')
    .map((body) => body.libraryId);
  const search = () => section.querySelector('.mc-insp-search input');

  await click(tabs()[3]);
  await flush();
  assert.deepEqual(loads(), ['gpt-images', 'seedance']);
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 3);
  assert.ok([...section.querySelectorAll('.mc-insp-card-meta')].every((node) => node.textContent.includes('视频')));
  const footer = section.querySelector('.mc-insp-footer').textContent;
  assert.match(footer, /Ofox AI Video Prompts/);
  assert.match(footer, /CC0-1\.0/);
  assert.match(footer, /Kinovi Seedance 2\.5 Video Prompts/);
  assert.match(section.querySelector('.mc-insp-source-meta').textContent, /CC0-1\.0/);
  assert.match(section.querySelector('.mc-insp-origin').textContent, /Ofox AI Video Prompts/);
  const firstCover = section.querySelector('.mc-insp-card .mc-insp-visual img');
  await act(async () => { firstCover.dispatchEvent(new dom.window.Event('error', { bubbles: true })); });
  await flush();
  assert.ok(section.querySelector('.mc-insp-card .mc-insp-image-fail'), '视频封面失败时必须显示占位');

  await act(async () => { setInputValue(dom, search(), 'hailuo'); });
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 0, '搜索不得命中其他视频库');

  await click(tabs()[5]);
  await flush();
  assert.deepEqual(loads(), ['gpt-images', 'seedance', 'other-videos']);
  assert.equal(search().value, '', '切换视频库必须清空搜索');
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 2);
  await act(async () => { setInputValue(dom, search(), 'hailuo'); });
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1);
  assert.match(section.querySelector('.mc-insp-card-title').textContent, /海螺海浪飞鸟/);

  await click(tabs()[4]);
  await flush();
  assert.deepEqual(loads(), ['gpt-images', 'seedance', 'other-videos', 'ad-video']);
  assert.equal(search().value, '');
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1);
  await click(tabs()[3]);
  await flush();
  assert.equal(loads().length, 4, '切回已加载的视频库不得重新请求');
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 3);
  assert.ok([...section.querySelectorAll('.mc-insp-card-meta > span')].every((node) => /^视频·/.test(node.textContent ?? '')), '视频卡片标签行必须以视频类型开头');

  const categoryOption = [...section.querySelectorAll('.mc-insp-catnav button')].find((node) => node.textContent?.includes('场景故事'));
  assert.ok(categoryOption, '视频案例库必须显示分类筛选');
  await click(categoryOption);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1);
  assert.match(section.querySelector('.mc-insp-card-title').textContent, /霓虹雨夜列车镜头/);
});

test('灵感页只加载当前案例库，切换后复用已加载案例并隔离单库错误', async (t) => {
  const { container, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  assert.deepEqual(fetchCalls.filter((body) => body.action === 'inspiration-library').map((body) => body.libraryId), ['gpt-images']);
  const section = container.querySelector('.mc-insp');
  await click(section.querySelectorAll('.mc-insp-source')[1]);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 1);
  assert.match(section.querySelector('.mc-insp-card-title').textContent, /浮世绘闪卡/);
  assert.deepEqual(fetchCalls.filter((body) => body.action === 'inspiration-library').map((body) => body.libraryId), ['gpt-images', 'nano-banana']);
  await click(section.querySelectorAll('.mc-insp-source')[0]);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 2);
  assert.equal(fetchCalls.filter((body) => body.action === 'inspiration-library').length, 2, '切回已加载案例库不得重新请求');

  const broken = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
    handlers: {
      'inspiration-library': async (body) => (body.libraryId === 'nano-banana'
        ? { ok: false, error: { code: 'inspiration-package-invalid', message: 'broken package' } }
        : { ok: true, library: TEST_INSPIRATION_LIBRARIES[body.libraryId] }),
    },
  });
  await flush();
  await click(broken.container.querySelectorAll('.mc-insp-source')[1]);
  await flush();
  const error = broken.container.querySelector('.mc-insp-empty.error');
  assert.ok(error, '单库加载失败应显示错误');
  assert.ok(error.querySelector('button'), '失败后应提供重试');
  await click(broken.container.querySelectorAll('.mc-insp-source')[0]);
  await flush();
  assert.equal(broken.container.querySelectorAll('.mc-insp-card').length, 2, '其他案例库仍可浏览');
});

test('单个视频库加载失败只影响当前视频库', async (t) => {
  const { container } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
    handlers: {
      'inspiration-library': async (body) => (body.libraryId === 'ad-video'
        ? { ok: false, error: { code: 'inspiration-package-invalid', message: 'broken video package' } }
        : { ok: true, library: TEST_INSPIRATION_LIBRARIES[body.libraryId] }),
    },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  await click(section.querySelectorAll('.mc-insp-source')[4]);
  await flush();
  const error = section.querySelector('.mc-insp-empty.error');
  assert.ok(error, '广告视频库失败应显示错误');
  assert.ok(error.querySelector('button'), '失败后应提供重试');
  await click(section.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 3, '其他视频库仍可浏览');
  assert.equal(section.querySelector('.mc-insp-empty.error'), null);
});

test('视频案例收藏按案例 ID 持久化，存储不可用时降级为会话收藏', async (t) => {
  const favoriteId = TEST_INSPIRATION_LIBRARIES.seedance.cases[0].id;
  const first = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const firstSection = first.container.querySelector('.mc-insp');
  await click(firstSection.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  await click(firstSection.querySelector('.mc-insp-card-fav'));
  await flush();
  assert.deepEqual(
    JSON.parse(first.dom.window.localStorage.getItem('mycreator.inspiration_favorites.v1')),
    [favoriteId],
  );

  const reloaded = await mountWorkbench(t, {
    allModes: false,
    seed: {
      'mycreator.active_mode.v1': 'inspiration',
      'mycreator.inspiration_favorites.v1': JSON.stringify([favoriteId]),
    },
  });
  await flush();
  const reloadedSection = reloaded.container.querySelector('.mc-insp');
  await click(reloadedSection.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  assert.ok(reloadedSection.querySelector('.mc-insp-card-fav').classList.contains('active'));
  await click(reloadedSection.querySelector('.mc-insp-fav-filter'));
  await flush();
  assert.equal(reloadedSection.querySelectorAll('.mc-insp-card').length, 1);

  const noPersist = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const noPersistSection = noPersist.container.querySelector('.mc-insp');
  await click(noPersistSection.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  const storage = noPersist.dom.window.localStorage;
  const storagePrototype = Object.getPrototypeOf(storage);
  const originalSetItem = storagePrototype.setItem;
  storagePrototype.setItem = function setItem(key, value) {
    if (key === 'mycreator.inspiration_favorites.v1') throw new Error('denied');
    return originalSetItem.call(this, key, value);
  };
  await click(noPersistSection.querySelector('.mc-insp-card-fav'));
  await flush();
  assert.ok(noPersistSection.querySelector('.mc-insp-card-fav').classList.contains('active'));
  assert.equal(noPersist.dom.window.localStorage.getItem('mycreator.inspiration_favorites.v1'), null);
  await click(noPersistSection.querySelector('.mc-insp-fav-filter'));
  await flush();
  assert.equal(noPersistSection.querySelectorAll('.mc-insp-card').length, 1, '会话内收藏筛选仍须生效');
});

test('灵感卡片做同款按图片/视频媒体类型切换并带入提示词，不触发生成', async (t) => {
  const { container, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const imageMake = container.querySelector('[data-inspiration-id="awesome-gpt-image-2::544"] [data-action="make-same"]');
  await click(imageMake);
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, TEST_INSPIRATION_LIBRARIES['gpt-images'].cases[0].prompt);
  assert.equal(fetchCalls.some((body) => body.action === 'generate'), false);

  await click([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '灵感'));
  await flush();
  assert.equal(fetchCalls.filter((body) => body.action === 'inspirations').length, 1, '灵感目录成功加载后应在会话内复用');
  assert.equal(fetchCalls.filter((body) => body.action === 'inspiration-library').length, 1, '当前案例库加载后应在会话内复用');
  const section = container.querySelector('.mc-insp');
  await click(section.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 3, 'Seedance 案例库必须使用独立案例数据');
  const videoMake = section.querySelector('[data-inspiration-id="awesome-ai-video-prompts::seedance-2.5:1"] [data-action="make-same"]');
  assert.ok(videoMake, '视频媒体类型的灵感卡片必须显示做同款');
  await click(videoMake);
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '视频');
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, TEST_INSPIRATION_LIBRARIES.seedance.cases[0].prompt);
  assert.equal(fetchCalls.some((body) => body.action === 'generate'), false);
});

test('视频案例详情复制 Prompt 显示成功与失败反馈', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  await click(section.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  const copied = [];
  Object.defineProperty(dom.window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { copied.push(text); } },
  });
  const copyButton = section.querySelector('.mc-insp-actions button');
  assert.equal(copyButton.textContent, '复制 Prompt');
  await click(copyButton);
  await flush();
  assert.deepEqual(copied, [TEST_INSPIRATION_LIBRARIES.seedance.cases[0].prompt]);
  assert.equal(section.querySelector('.mc-insp-actions button').textContent, '已复制');

  Object.defineProperty(dom.window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => { throw new Error('denied'); } },
  });
  dom.window.document.execCommand = () => false;
  await click(section.querySelector('.mc-insp-actions button'));
  await flush();
  assert.equal(section.querySelector('.mc-insp-actions button').textContent, '复制失败');
});

test('视频灵感做同款只更新提示词，不修改视频模型、比例与时长', async (t) => {
  const { container, fetchCalls } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'video' },
  });
  await flush();
  const modelTrigger = container.querySelector('.mc-composer .mc-select-trigger[aria-label="模型"]');
  const modelBefore = modelTrigger.textContent;
  await click(container.querySelector('.mc-composer .mc-select-trigger[aria-label*="比例"]'));
  const ratioOption = [...container.querySelectorAll('.mc-popover .mc-popover-item')].find((node) => node.textContent?.trim() === '9:16');
  assert.ok(ratioOption);
  await click(ratioOption);
  await flush();
  await click(container.querySelector('.mc-composer .mc-select-trigger[aria-label*="时长"]'));
  const durationOption = [...container.querySelectorAll('.mc-popover .mc-popover-item')].find((node) => node.textContent?.trim() === '10秒');
  assert.ok(durationOption);
  await click(durationOption);
  await flush();

  await click([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '灵感'));
  await flush();
  const section = container.querySelector('.mc-insp');
  await click(section.querySelectorAll('.mc-insp-source')[3]);
  await flush();
  await click(section.querySelector('[data-inspiration-id="awesome-ai-video-prompts::seedance-2.5:1"] [data-action="make-same"]'));
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '视频');
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, TEST_INSPIRATION_LIBRARIES.seedance.cases[0].prompt);
  assert.equal(container.querySelector('.mc-composer .mc-select-trigger[aria-label="模型"]').textContent, modelBefore);
  assert.match(container.querySelector('.mc-composer .mc-select-trigger[aria-label*="比例"]').textContent, /9:16/);
  assert.match(container.querySelector('.mc-composer .mc-select-trigger[aria-label*="时长"]').textContent, /10秒/);
  assert.equal(fetchCalls.some((body) => body.action === 'generate'), false);
});

test('从灵感做同款回到图片模式时保留模型比例等草稿参数', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'image' },
  });
  await flush();
  const ratioTrigger = container.querySelector('.mc-composer .mc-select-trigger[aria-label*="比例"]');
  assert.ok(ratioTrigger);
  await click(ratioTrigger);
  const ratioOption = [...container.querySelectorAll('.mc-popover .mc-popover-item')].find((node) => node.textContent?.trim() === '16:9');
  assert.ok(ratioOption);
  await click(ratioOption);
  await flush();
  assert.match(ratioTrigger.textContent, /16:9/);

  await click([...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '灵感'));
  await flush();
  const imageMake = container.querySelector('[data-inspiration-id="awesome-gpt-image-2::544"] [data-action="make-same"]');
  await click(imageMake);
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, TEST_INSPIRATION_LIBRARIES['gpt-images'].cases[0].prompt);
  assert.match(container.querySelector('.mc-composer .mc-select-trigger[aria-label*="比例"]').textContent, /16:9/, '做同款只更新提示词，不得重置比例');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'image');
});

test('灵感图片加载失败显示占位和重试，不阻断 Prompt 浏览', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  const image = section.querySelector('.mc-insp-visual img');
  await act(async () => { image.dispatchEvent(new dom.window.Event('error', { bubbles: true })); });
  await flush();
  const fallback = section.querySelector('.mc-insp-visual .mc-insp-image-fail');
  assert.ok(fallback, '图片失败时必须显示占位');
  assert.match(fallback.textContent, /图片暂时无法读取/);
  const retry = fallback.querySelector('.mc-insp-image-retry');
  assert.ok(retry, '图片失败时必须提供重试');
  await click(retry);
  await flush();
  const retried = section.querySelector('.mc-insp-visual img');
  assert.match(retried.getAttribute('src'), /variant=thumbnail&retry=1/);
  assert.equal(section.querySelectorAll('.mc-insp-card').length, 2, '图片失败不得隐藏 Prompt 案例');
});

test('顶栏品牌只展示 MyCreator，我的作品类型标签缩小且不影响通用徽标', async (t) => {
  const { container } = await mountWorkbench(t, { allModes: false });
  assert.equal(container.querySelector('.mc-brand-sub'), null, '顶栏不得再渲染副标题徽标');
  assert.equal(container.querySelector('.mc-brand').textContent.includes('DeepSeek'), false);
  assert.ok(container.querySelector('.mc-brand').textContent.includes('MyCreator'));
  const settingsButton = container.querySelector('button[aria-label="渠道与控制台设置"]');
  assert.ok(settingsButton, '顶栏应保留设置入口');
  assert.equal(settingsButton.textContent.trim(), '设置', '设置入口应显示文字「设置」');
  assert.equal(settingsButton.textContent.includes('⚙'), false, '设置入口不得再显示齿轮图标');
  assert.equal(settingsButton.classList.contains('mc-icon-btn'), false, '设置入口应使用普通文字按钮样式');
  const enSettings = await mountWorkbench(t, { allModes: false, language: 'en-US' });
  assert.equal(
    enSettings.container.querySelector('button[aria-label="Channels & Console Settings"]')?.textContent.trim(),
    'Settings',
    '英文界面设置入口应显示 Settings',
  );
  const sources = await readClientSources();
  assert.equal(sources.includes('brandSubtitle'), false, '源码不得残留 brandSubtitle');
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.equal(css.includes('mc-brand-sub'), false, '构建样式不得残留副标题规则');
  assert.equal(css.includes('.mc-icon-btn'), false, '构建样式不得残留仅图标按钮规则');
  assert.match(css, /\.mc-work-badge\s*\{[^}]*gap:\s*4px[^}]*padding:\s*2px 6px[^}]*font-size:\s*10px/);
  assert.match(css, /\.mc-tile-actions \.mc-btn\s*\{[^}]*padding:\s*3px 9px[^}]*font-size:\s*11px/);
  assert.match(css, /\.mc-insp-make\s*\{[^}]*padding:\s*3px 9px[^}]*font-size:\s*11px/);
  assert.match(css, /\.mc-work-badge \.mc-tile-status-dot\s*\{[^}]*width:\s*6px[^}]*height:\s*6px/);
  assert.match(css, /\.mc-tile-badge\s*\{[^}]*padding:\s*3px 9px[^}]*font-size:\s*11px/);
  assert.match(css, /\.mc-tile-status-dot\s*\{[^}]*width:\s*10px[^}]*height:\s*10px/);
});

test('灵感灯箱支持关闭按钮与 Escape 并回焦到触发图片', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const trigger = container.querySelector('.mc-insp-visual');
  trigger.focus();
  await click(trigger);
  await flush();
  const lightbox = container.querySelector('.mc-insp-lightbox');
  assert.ok(lightbox, '点击图片打开灯箱');
  assert.match(lightbox.querySelector('.mc-insp-lightbox-image img').getAttribute('src'), /\/api\/mycreator\/inspiration-image\?libraryId=gpt-images&caseId=awesome-gpt-image-2%3A%3A544$/);
  await act(async () => { dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await flush();
  assert.equal(container.querySelector('.mc-insp-lightbox'), null, 'Escape 必须关闭灯箱');
  assert.equal(dom.window.document.activeElement, trigger, '关闭后必须回焦触发图片');
});

test('六个案例库预览使用缩略图，点击灯箱才加载原始远程 URL', async (t) => {
  const { container } = await mountWorkbench(t, {
    allModes: false,
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
  });
  await flush();
  const section = container.querySelector('.mc-insp');
  for (let index = 0; index < 6; index += 1) {
    await click(section.querySelectorAll('.mc-insp-source')[index]);
    await flush();
    const image = section.querySelector('.mc-insp-card .mc-insp-visual img');
    assert.match(image.getAttribute('src'), /variant=thumbnail/, `第 ${index + 1} 个案例库的卡片必须使用缩略图`);
  }
  await click(section.querySelectorAll('.mc-insp-source')[1]);
  await flush();
  const original = 'https://example.invalid/nano-pro-1.jpg';
  assert.equal([...section.querySelectorAll('img')].some((node) => node.getAttribute('src') === original), false, '打开灯箱前不得请求远程原图');
  await click(section.querySelector('.mc-insp-visual'));
  await flush();
  assert.equal(section.querySelector('.mc-insp-lightbox-image img').getAttribute('src'), original, '灯箱必须加载原始远程 URL');
});

/* ===== 小说流水线工作台契约 ===== */

const readyNovelOutline = (chapter = 2) => ({
  chapter,
  found: true,
  ready: true,
  path: `大纲/细纲_第${String(chapter).padStart(3, '0')}章.md`,
  chars: 120,
  ambiguous: false,
  candidates: [`大纲/细纲_第${String(chapter).padStart(3, '0')}章.md`],
  reason: 'ready',
});

const makeNovelStages = (overrides = {}) => Object.fromEntries(
  ['brief', 'context_pack', 'draft', 'checks', 'review', 'commit', 'projection'].map((stage) => [stage, { status: overrides[stage] || 'pending' }]),
);

const makeNovelRun = (overrides = {}) => ({
  schema_version: 1,
  runId: 'r-20261216-abc123',
  action: 'write_next',
  chapter: 2,
  instruction: '测试要求',
  status: 'running',
  currentStage: 'draft',
  sessionId: 'novel-session',
  stateRevisionAtStart: 2,
  startedAt: '2026-12-16T00:00:00.000Z',
  updatedAt: '2026-12-16T00:00:00.000Z',
  stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'running' }),
  artifacts: ['context-pack.json', 'context-pack.md'],
  active: true,
  ...overrides,
});

function novelReviewReadHandler(run, draft, extra = {}) {
  const base = `.novel/runs/${run.runId}`;
  const files = {
    [`${base}/review-verified.json`]: JSON.stringify({
      schema_version: 1,
      runId: run.runId,
      chapter: run.chapter,
      targetHash: 'sha256-12:test',
      summary: { blocker: 1, major: 0, minor: 0, source_mismatch: 1, findings: 2 },
      findings: extra.findings || [],
    }),
    [`${base}/checks.json`]: JSON.stringify({
      schema_version: 1,
      runId: run.runId,
      chapter: run.chapter,
      target: 'draft.md',
      checkedAt: '2026-12-16T00:00:00.000Z',
      errors: extra.errors || [],
      warnings: extra.warnings || [],
      stats: { chars: 2100, paragraphs: 5, repetitionRatio: 0 },
    }),
    [`${base}/draft.md`]: draft,
  };
  if (extra.revisionText) files[`${base}/revision.md`] = extra.revisionText;
  if (extra.revisionNotes) files[`${base}/revision-notes.json`] = JSON.stringify({ schema_version: 1, notes: extra.revisionNotes });
  if (extra.revisionErrors) files[`${base}/checks-revision.json`] = JSON.stringify({ schema_version: 1, errors: extra.revisionErrors, warnings: [], stats: {} });
  return (body) => {
    if (typeof files[body.path] === 'string') return { ok: true, content: files[body.path] };
    return { ok: true, content: '' };
  };
}

test('小说工作台：对话框式输入卡、上下文条、自定义选择器与键盘提交', async (t) => {
  const runStarts = [];
  let runs = [];
  const outline = readyNovelOutline(2);
  const work = { ...NOVEL_A, title: '长夜行舟' };
  const baseStatus = initializedNovelStatus(work.title, 1, {
    stateRevision: 2,
    openForeshadows: 2,
    outlines: [outline],
    outline,
    counts: { chapterCount: 1, totalWords: 2100 },
  });
  const mounted = await mountNovelWorkbench(t, {
    works: [work, NOVEL_B], work,
    sessionRows: [
      { id: 'novel-session', title: 'Novel Session', cwd: '/tmp/novel', workspaceId: work.workspaceId },
      { id: 'other-book-session', title: 'Other Book Session', cwd: '/tmp/novel-b', workspaceId: NOVEL_B.workspaceId },
      { id: 'changed-cwd-session', title: 'Changed CWD Session', cwd: '/tmp/other', workspaceId: work.workspaceId },
    ],
    handlers: {
      novel_status: () => ({ ...baseStatus, runs, currentRun: runs[0] || null }),
      novel_scan: () => novelScan([chapter(1)]),
      novel_file_read: () => ({ ok: true, content: '# 第1章\n\n正文' }),
      novel_session_choices: () => ({ ok: true, sessionIds: ['novel-session'] }),
      novel_run_start: (body) => {
        runStarts.push(body);
        const run = makeNovelRun({ chapter: body.chapter, sessionId: body.sessionId, status: 'running', stages: makeNovelStages({ brief: 'running' }) });
        runs = [run];
        return { ok: true, run };
      },
    },
  });
  await flush();
  const { container, dom, fetchCalls } = mounted;
  assert.equal(container.querySelectorAll('select').length, 0, '小说工作台不得出现原生 select');
  assert.ok(container.querySelector('.mc-composer .mc-textarea'), '应有对话框式多行输入');
  assert.ok(container.querySelector('.mc-send-circle'), '应有圆形提交按钮');
  assert.ok(container.querySelectorAll('.mc-composer-bar .mc-select-trigger').length >= 2, '动作与章节应使用 JimengSelect');
  const contextText = container.querySelector('.mc-novel-context').textContent;
  assert.match(contextText, /长夜行舟/);
  assert.match(contextText, /rev 2/);
  assert.match(contextText, /未回收伏笔 2/);
  assert.match(contextText, /细纲_第002章\.md/);
  assert.equal(container.querySelector('.mc-send-circle').disabled, true, '空输入时主提交禁用');

  const textarea = container.querySelector('.mc-composer .mc-textarea');
  await act(async () => { setInputValue(dom, textarea, '请写第 2 章，收紧节奏'); });
  assert.equal(container.querySelector('.mc-send-circle').disabled, false, '填写写作要求后可提交');
  await act(async () => {
    textarea.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
  });
  await flush();
  const modal = container.querySelector('.mc-session-modal');
  assert.ok(modal, '提交前必须打开统一会话选择弹窗');
  assert.equal(runStarts.length, 0, '确认会话前不得调用 novel_run_start');
  assert.match(modal.textContent, /选择小说流水线会话/);
  assert.doesNotMatch(modal.textContent, /Other Book Session|Changed CWD Session/, '只呈现 Host 验证过的会话');
  assert.deepEqual(fetchCalls.filter((body) => body.action === 'novel_session_choices'), [{ action: 'novel_session_choices', novelId: work.novelId }]);
  await click(btnByText(modal, 'Novel Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(runStarts.length, 1);
  assert.equal(runStarts[0].runAction, 'write_next');
  assert.equal(runStarts[0].chapter, 2);
  assert.equal(runStarts[0].instruction, '请写第 2 章，收紧节奏');
  assert.equal(runStarts[0].sessionId, 'novel-session');
  assert.equal(fetchCalls.some((body) => ['session_create', 'novel_session_create'].includes(body.action)), false, '选择已有会话不得创建新会话');
  assert.equal(dom.window.localStorage.getItem(novelPromptKey(work)), null, '提交成功后清空写作要求草稿');
  assert.ok(container.querySelector('.mc-novel-run-card'), '启动后应显示七阶段流水线卡片');
});

test('小说工作台：新建会话经 novel_session_create 后携带 sessionId 启动，取消零副作用', async (t) => {
  const calls = [];
  let runs = [];
  const outline = readyNovelOutline(2);
  const status = initializedNovelStatus('长夜行舟', 1, { stateRevision: 2, outlines: [outline], outline });
  const mounted = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => ({ ...status, runs, currentRun: runs[0] || null }),
      novel_scan: () => novelScan([]),
      novel_session_create: (body) => { calls.push(['create', body]); return { ok: true, sessionId: 'created-session' }; },
      novel_run_start: (body) => {
        calls.push(['start', body]);
        const run = makeNovelRun({ sessionId: body.sessionId });
        runs = [run];
        return { ok: true, run };
      },
    },
  });
  await flush();
  const { container, dom, fetchCalls } = mounted;
  await act(async () => { setInputValue(dom, container.querySelector('.mc-composer .mc-textarea'), '写第二章'); });
  await flush();
  await click(container.querySelector('.mc-send-circle'));
  await flush();
  let modal = container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(modal.querySelector('.mc-session-cancel'));
  await flush();
  assert.equal(calls.length, 0, '取消会话选择不得创建会话或启动运行');
  assert.equal(fetchCalls.some((body) => body.action === 'session_create'), false, '小说不得使用通用新建会话路由');
  assert.equal(container.querySelector('.mc-session-modal'), null);

  await click(container.querySelector('.mc-send-circle'));
  await flush();
  modal = container.querySelector('.mc-session-modal');
  await click(modal.querySelector('.mc-session-option-new'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ['create', { action: 'novel_session_create', novelId: NOVEL_A.novelId }]);
  assert.equal(calls[1][0], 'start');
  assert.equal(calls[1][1].sessionId, 'created-session');
});

test('小说工作台：七阶段顺序、查看对话按 ID 交接、取消与失败重试', async (t) => {
  let current = makeNovelRun();
  const cancelCalls = [];
  const resumeCalls = [];
  const outline = readyNovelOutline(2);
  const baseStatus = initializedNovelStatus('长夜行舟', 1, { stateRevision: 2, outlines: [outline], outline });
  const mounted = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => ({ ...baseStatus, runs: [current], currentRun: current }),
      novel_scan: () => novelScan([]),
      novel_run_cancel: (body) => {
        cancelCalls.push(body);
        current = { ...current, status: 'cancelled', stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'failed' }), error: { code: 'novel_run_cancelled', message: '运行已取消' } };
        return { ok: true, run: current, cancelled: true };
      },
      novel_run_resume: (body) => {
        resumeCalls.push(body);
        current = { ...current, status: 'running', error: undefined, stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'running' }) };
        return { ok: true, run: current, resumed: true };
      },
    },
  });
  await flush();
  const { container, dom, openSessionCalls, remount } = mounted;
  const stages = [...container.querySelectorAll('.mc-novel-stage')];
  assert.deepEqual(stages.map((node) => node.getAttribute('data-stage')), ['brief', 'context_pack', 'draft', 'checks', 'review', 'commit', 'projection']);
  assert.equal(stages[2].getAttribute('data-stage-status'), 'running');
  assert.match(container.querySelector('.mc-novel-stage.running .mc-novel-stage-state').textContent, /运行中/);
  assert.ok(container.querySelector('.mc-novel-waiting'), 'AI 等待期间卡片应显示等待态');
  await click(btnByText(container.querySelector('.mc-novel-waiting'), '查看对话'));
  assert.deepEqual(openSessionCalls, ['novel-session']);
  const handoff = JSON.parse(dom.window.localStorage.getItem('mycreator.handoff.v1'));
  assert.equal(handoff.mode, 'novel');
  assert.equal(handoff.workspace, '', '小说交接不持久化目录');
  assert.equal(handoff.sessionId, 'novel-session');
  assert.equal(dom.window.sessionStorage.getItem('mycreator.novel.handoff.v1'), NOVEL_A.novelId);

  await remount();
  await flush();
  assert.match(container.querySelector('.mc-novel-context').textContent, new RegExp(NOVEL_A.title));
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'running');
  assert.equal(dom.window.sessionStorage.getItem('mycreator.novel.handoff.v1'), null, '恢复只消费一次交接');

  await click(btnByText(container.querySelector('.mc-novel-run-card'), '取消运行'));
  await flush();
  assert.equal(cancelCalls.length, 0, '确认前不发送取消');
  await click(container.querySelector('[data-mc-action="confirm-cancel"]'));
  await flush();
  assert.equal(cancelCalls.length, 1);
  assert.equal(cancelCalls[0].runId, current.runId);
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'cancelled');
  assert.ok(btnByText(container.querySelector('.mc-novel-run-card'), '从失败阶段重试'));
  await click(btnByText(container.querySelector('.mc-novel-run-card'), '从失败阶段重试'));
  await flush();
  assert.equal(resumeCalls.length, 1);
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'running');

  await remount();
  assert.ok(container.querySelector('.mc-novel-library'), '交接已消费后，普通打开回到书架');
  assert.equal(container.querySelector('.mc-novel-run-card'), null);
});

test('小说工作台：轮询推进阶段状态并在终态停止', async (t) => {
  let current = makeNovelRun();
  let runStatusCalls = 0;
  const baseStatus = initializedNovelStatus('长夜行舟', 1, { stateRevision: 2, outlines: [readyNovelOutline(2)], outline: readyNovelOutline(2) });
  const mounted = await mountNovelWorkbench(t, {
    fakeTimers: true,
    handlers: {
      novel_status: () => ({ ...baseStatus, runs: [current], currentRun: current }),
      novel_scan: () => novelScan([novelOutlineFile(2)]),
      novel_file_read: () => ({ ok: true, content: '细纲预览' }),
      novel_run_status: () => {
        runStatusCalls += 1;
        if (runStatusCalls === 1) return { ok: true, run: current };
        current = {
          ...current,
          status: 'succeeded',
          currentStage: 'projection',
          stages: makeNovelStages({
            brief: 'succeeded', context_pack: 'succeeded', draft: 'succeeded', checks: 'succeeded',
            review: 'succeeded', commit: 'succeeded', projection: 'succeeded',
          }),
        };
        return { ok: true, run: current, runs: [current] };
      },
    },
  });
  await flush();
  const { container, fetchCalls } = mounted;
  const countSummaryRequests = () => fetchCalls.filter(({ action }) => action === 'novel_committed_summary').length;
  assert.equal(runStatusCalls, 0, '挂载时只读 novel_status，不立即轮询');
  assert.equal(container.querySelector('.mc-novel-reader').textContent, '细纲预览');
  await click(btnByText(container, '收起文件面板'));
  assert.ok(mounted.scheduled.some((item) => item.ms === 1500 && !item.cleared && !item.used), '运行中应安排 1.5 秒轮询');
  await act(async () => { await mounted.runNextTimer((item) => item.ms === 1500); });
  assert.equal(runStatusCalls, 1);
  assert.equal(countSummaryRequests(), 1, '运行中轮询不加载正式清单');
  await act(async () => { await mounted.runNextTimer((item) => item.ms === 1500); });
  assert.equal(runStatusCalls, 2);
  assert.equal(countSummaryRequests(), 2, '已提交终态更新正式清单');
  assert.equal(mounted.container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'succeeded');
  assert.equal(btnByText(container, '展开文件面板').getAttribute('aria-expanded'), 'false');
  await click(btnByText(container, '展开文件面板'));
  assert.equal(container.querySelector('.mc-novel-reader').textContent, '细纲预览');
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_file_read').length, 2, '首次预览一次，提交终态重读打开的文件一次');
  const pendingPoll = mounted.scheduled.filter((item) => item.ms === 1500 && !item.cleared && !item.used);
  assert.equal(pendingPoll.length, 0, '终态后不得继续调度轮询');
});

test('小说工作台：已提交章节的投影恢复仅针对当前作品和运行', async (t) => {
  let run = makeNovelRun({ status: 'projection_pending', currentStage: 'projection', active: false });
  const outline = readyNovelOutline(3);
  const { container, dom, fetchCalls } = await mountNovelWorkbench(t, {
    works: [NOVEL_A, NOVEL_B], work: NOVEL_B,
    handlers: {
      novel_status: () => initializedNovelStatus(NOVEL_B.title, 2, {
        pendingProjection: run.status === 'projection_pending', runs: [run], currentRun: run, outlines: [outline], outline,
      }),
      novel_scan: () => novelScan([chapter(1), chapter(2)]),
      novel_project_rebuild: () => {
        run = { ...run, status: 'succeeded' };
        return { ok: true, run };
      },
    },
  });
  const submit = container.querySelector('.mc-send-circle');
  await act(async () => { setInputValue(dom, container.querySelector('.mc-novel-composer .mc-textarea'), '下一章的写作要求'); });
  assert.equal(submit.disabled, true, '投影未完成时不得启动后续章节');
  await click(btnByText(container.querySelector('.mc-novel-run-card'), '重建投影'));
  await flush();
  assert.deepEqual(fetchCalls.filter(({ action }) => action === 'novel_project_rebuild'), [
    { action: 'novel_project_rebuild', novelId: NOVEL_B.novelId, runId: run.runId },
  ]);
  assert.equal(container.querySelector('.mc-novel-run-card').getAttribute('data-run-status'), 'succeeded');
  assert.equal(submit.disabled, false, '投影恢复并重新读取状态后可继续创作');
});

test('小说工作台：审稿证据、豁免阻断、source_mismatch 与提交参数', async (t) => {
  const outline = readyNovelOutline(2);
  const draftText = '他握紧玉佩，把裂纹凑到灯下细看。\n\n夜色沉沉，灯火初明。';
  const findings = [
    {
      id: 'R-001', severity: 'blocker', category: 'timeline',
      message: '与第 2 章设定矛盾', suggestion: '改为只注意到裂纹',
      evidence: { quote: '他握紧玉佩，把裂纹凑到灯下细看' }, verified: true, source_mismatch: false, source_line: 1, source_offset: 0,
    },
    {
      id: 'R-003', severity: 'blocker', category: 'logic',
      message: '引用不存在的原文', suggestion: '补充依据',
      evidence: { quote: '不存在的句子' }, verified: false, source_mismatch: true,
    },
  ];
  const run = makeNovelRun({
    status: 'awaiting_commit', currentStage: 'commit',
    stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'succeeded', checks: 'succeeded', review: 'succeeded', commit: 'waiting' }),
    artifacts: ['draft.md', 'checks.json', 'review-verified.json'], acceptedArtifact: 'draft.md', active: false,
  });
  const commits = [];
  const baseStatus = initializedNovelStatus('长夜行舟', 1, {
    stateRevision: 2, outlines: [outline], outline, runs: [run], currentRun: run,
  });
  const readHandler = novelReviewReadHandler(run, draftText, {
    findings,
    warnings: [{ rule: 'state_drift', message: '正文与 state content_hash 不一致', evidence: [] }],
  });
  const mounted = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => baseStatus,
      novel_scan: () => novelScan([chapter(1)]),
      novel_committed_summary: () => committedNovelSummary(commits.length ? [chapter(1), chapter(2, 220)] : [chapter(1)]),
      novel_file_read: (body) => body.path === chapter(1).path ? { ok: true, content: '上一章正文' } : readHandler(body),
      novel_commit: (body) => { commits.push(body); return { ok: true, run: { ...run, status: 'succeeded' }, commit: { commitId: 'c-0002-rev3-12345678' }, stateRevision: 3, idempotent: false }; },
    },
  });
  await flush();
  const { container, dom } = mounted;
  assert.ok(container.querySelector('.mc-novel-review'));
  assert.match(container.querySelector('.mc-novel-files-toolbar').textContent, /全书字数\s*100.*正文章节\s*1/);
  assert.equal(container.querySelectorAll('.mc-novel-finding').length, 2);
  const mismatch = container.querySelector('.mc-novel-finding[data-source-mismatch="true"]');
  assert.ok(mismatch && mismatch.textContent.includes('来源不匹配'));
  assert.equal(container.querySelector('.mc-novel-finding[data-finding-id="R-001"] mark, .mc-novel-draft-preview mark') !== null, true, '命中证据应在草稿中高亮');
  const commitButton = container.querySelector('button.mc-novel-commit');
  assert.equal(commitButton.disabled, true, '未豁免 blocker 时禁止提交');
  await click(container.querySelector('input[aria-label*="R-001"]'));
  await flush();
  assert.equal(commitButton.disabled, true, '只勾选豁免但未填写原因仍禁止提交');
  await act(async () => { setInputValue(dom, container.querySelector('input[aria-label*="豁免原因 R-001"]'), '作者确认此处可保留'); });
  await flush();
  assert.equal(commitButton.disabled, false, '填写豁免原因后应可提交（source_mismatch 不阻断）');
  await click(commitButton);
  await flush();
  assert.equal(commits.length, 1);
  assert.equal(commits[0].runId, run.runId);
  assert.equal(commits[0].expectedStateRevision, 2);
  assert.equal(commits[0].acceptedArtifact, 'draft.md');
  assert.deepEqual(commits[0].waivers, [{ findingId: 'R-001', reason: '作者确认此处可保留' }]);
  assert.match(container.querySelector('.mc-novel-files-toolbar').textContent, /全书字数\s*320.*正文章节\s*2/);
  assert.equal(container.querySelectorAll('.mc-project-card.novel').length, 2);
  assert.equal(container.querySelector('.mc-file-btn[aria-current="true"] .mc-ellipsis').title, chapter(1).path);
});

test('小说工作台：检查 error 禁用提交、采纳修订与丢弃修订候选', async (t) => {
  const outline = readyNovelOutline(2);
  const draftText = '他握紧玉佩，把裂纹凑到灯下细看。';
  const findings = [{
    id: 'R-001', severity: 'blocker', category: 'timeline', message: '矛盾', suggestion: '改',
    evidence: { quote: '他握紧玉佩，把裂纹凑到灯下细看' }, verified: true, source_mismatch: false,
  }];
  const run = makeNovelRun({
    status: 'awaiting_commit', currentStage: 'commit',
    stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'succeeded', checks: 'succeeded', review: 'succeeded', commit: 'waiting' }),
    artifacts: ['draft.md', 'checks.json', 'review-verified.json', 'revision.md', 'revision-notes.json', 'checks-revision.json'],
    acceptedArtifact: 'revision.md', active: false,
  });
  const baseStatus = initializedNovelStatus('长夜行舟', 1, {
    stateRevision: 2, outlines: [outline], outline, runs: [run], currentRun: run,
  });
  const readHandler = novelReviewReadHandler(run, draftText, {
    findings,
    errors: [{ rule: 'length', message: '字数不足' }],
    revisionText: '他握紧玉佩，只注意到裂纹。',
    revisionNotes: [{ findingId: 'R-001', disposition: 'applied', note: '已改' }],
    revisionErrors: [],
  });
  const mounted = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => baseStatus,
      novel_scan: () => novelScan([chapter(1)]),
      novel_file_read: readHandler,
    },
  });
  await flush();
  const { container } = mounted;
  const commitButton = container.querySelector('button.mc-novel-commit');
  assert.equal(container.querySelector('.mc-novel-artifact-choice button[aria-pressed="true"]').textContent.includes('revision'), true, '默认采纳 revision.md');
  assert.equal(commitButton.disabled, false, '采用通过检查且消除 blocker 的修订稿后可提交');
  await click(btnByText(container, '丢弃修订候选'));
  await flush();
  assert.ok(container.querySelector('[data-check-rule="length"]'), '采用 draft 后应显示确定性检查 error');
  assert.equal(commitButton.disabled, true, '丢弃修订候选并回到 draft 后，未豁免 blocker 应阻断');
  assert.equal(container.querySelector('.mc-novel-artifact-choice button[aria-pressed="true"]').textContent.includes('draft'), true, '丢弃后采用 draft.md');
});

test('小说工作台：提交冲突提示且不覆盖', async (t) => {
  const outline = readyNovelOutline(2);
  const run = makeNovelRun({
    status: 'awaiting_commit', currentStage: 'commit',
    stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'succeeded', checks: 'succeeded', review: 'succeeded', commit: 'waiting' }),
    artifacts: ['draft.md', 'checks.json', 'review-verified.json'], active: false,
  });
  const status = initializedNovelStatus('长夜行舟', 1, { stateRevision: 2, outlines: [outline], outline, runs: [run], currentRun: run });
  const conflictMount = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => status,
      novel_scan: () => novelScan([chapter(1)]),
      novel_file_read: novelReviewReadHandler(run, '他握紧玉佩，把裂纹凑到灯下细看。', {
        findings: [],
        errors: [],
      }),
      novel_commit: () => ({ ok: false, error: { code: 'state_revision_conflict', message: '状态版本冲突：请刷新后重试' } }),
    },
  });
  await flush();
  await click(conflictMount.container.querySelector('button.mc-novel-commit'));
  await flush();
  assert.ok(conflictMount.container.querySelector('.mc-novel-review .mc-notice.error'), '提交失败必须展示原因');
  assert.match(conflictMount.container.querySelector('.mc-novel-review .mc-notice.error').textContent, /状态版本冲突/);
  assert.ok(conflictMount.container.querySelector('.mc-novel-review'), '失败后保留审稿面板');
});

test('小说工作台：异常登记仅允许重查，不从创作详情初始化目录', async (t) => {
  const unavailableStatus = initializedNovelStatus(NOVEL_A.title, 0, {
    initialized: false, stateValid: false, stateError: '缺少小说状态文件', missing: ['追踪/state.json'],
  });
  const recoveredStatus = initializedNovelStatus(NOVEL_A.title, 0, { outlines: [readyNovelOutline(1)], outline: readyNovelOutline(1) });
  let recovered = false;
  const { container, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => (recovered ? recoveredStatus : unavailableStatus),
      novel_scan: () => novelScan([]),
    },
  });
  await flush();
  assert.equal(container.querySelector('.mc-composer'), null, '状态异常不得显示可提交输入');
  assert.equal(btnByText(container, '初始化小说目录'), undefined, '创建流程由书架专测覆盖，详情不直接初始化');
  const notice = container.querySelector('.mc-novel-init');
  assert.match(notice.textContent, /缺少小说状态文件/);
  const refreshButton = btnByText(notice, '刷新');
  assert.ok(refreshButton, '异常状态必须提供本地化的刷新入口');
  recovered = true;
  await click(refreshButton);
  await flush();
  assert.equal(fetchCalls.filter(({ action }) => action === 'novel_status').length, 2);
  assert.ok(container.querySelector('.mc-composer .mc-textarea'), '状态修复后应显示写作输入卡');
  assert.match(container.querySelector('.mc-novel-context').textContent, /细纲_第001章\.md/);
});

test('小说工作台：文件面板按细化契约分组并标记只读，提示词草稿按作品 ID 恢复', async (t) => {
  const outline = readyNovelOutline(2);
  const status = initializedNovelStatus('长夜行舟', 1, {
    stateRevision: 2, outlines: [outline], outline,
    counts: { chapterCount: 2, totalWords: 300 },
  });
  const files = [
    { path: '设定/世界观.md', name: '世界观.md', view: 'settings', ext: '.md', words: 50, size: 200 },
    { path: '大纲/总纲.md', name: '总纲.md', view: 'outline', ext: '.md', words: 60, size: 240 },
    { path: '大纲/细纲_第002章.md', name: '细纲_第002章.md', view: 'outline', ext: '.md', words: 120, size: 360 },
    { path: '正文/第001章.md', name: '第001章.md', view: 'body', ext: '.md', words: 100, size: 600 },
    { path: '正文/第002章.md', name: '第002章.md', view: 'body', ext: '.md', words: 200, size: 800 },
    { path: '追踪/state.json', name: 'state.json', view: 'tracking', ext: '.json', size: 500, readonly: true, readonlyReason: 'state' },
    { path: '追踪/上下文.md', name: '上下文.md', view: 'tracking', ext: '.md', readonly: true, readonlyReason: 'projection' },
    { path: '.novel/runs/r-20261216-abc123/run.json', name: 'run.json', view: 'runs', ext: '.json', size: 400, readonly: true, readonlyReason: 'run_artifact' },
  ];
  const mounted = await mountNovelWorkbench(t, {
    works: [NOVEL_A, NOVEL_B], work: NOVEL_B,
    seed: {
      'mycreator.active_workspace.v1': '/tmp/novel',
      'mycreator.novel.prompt.v1:/tmp/novel': '旧目录的写作要求',
      [novelPromptKey(NOVEL_A)]: '恢复的写作要求',
    },
    handlers: {
      novel_status: () => status,
      novel_scan: () => novelScan(files, { totalWords: 300, chapterCount: 2 }),
      novel_committed_summary: () => committedNovelSummary(files.filter(({ view }) => view === 'body')),
      novel_file_read: (body) => ({ ok: true, content: body.path.endsWith('.json') ? '{"schema_version":1}' : `# ${body.path}\n\n正文` }),
    },
  });
  await flush();
  const { container, dom } = mounted;
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, '', 'B 不恢复 A 或旧路径的提示词草稿');
  assert.equal(dom.window.localStorage.getItem('mycreator.novel.prompt.v1:/tmp/novel'), '旧目录的写作要求', '不清理旧路径提示词');
  await click(btnByText(container, '我的作品'));
  await openNovelWork(container, NOVEL_A);
  assert.equal(container.querySelector('.mc-composer .mc-textarea').value, '恢复的写作要求', '按作品 ID 恢复提示词草稿');
  const groups = [...container.querySelectorAll('.mc-file-group')].map((node) => node.getAttribute('data-view'));
  assert.deepEqual(groups, ['settings', 'outline', 'body', 'tracking', 'runs']);
  const filePanel = container.querySelector('.mc-novel-files');
  assert.match(filePanel.textContent, /全书字数\s*300/);
  assert.match(filePanel.textContent, /正文章节\s*2/);
  const stateButton = [...container.querySelectorAll('.mc-file-btn')].find((node) => node.textContent.includes('state.json'));
  await click(stateButton);
  await flush();
  assert.equal(btnByText(container, '写作编辑').disabled, true, 'state.json 必须只读');
  assert.match(container.querySelector('.mc-pane').textContent, /权威状态|只读/);
  const bodyButtons = [...container.querySelectorAll('.mc-file-btn')].filter((node) => node.textContent.includes('第002章.md') || node.textContent.includes('第001章.md'));
  const bodyButton = bodyButtons.find((node) => node.textContent.includes('第001章.md'));
  assert.ok(bodyButton);
  await click(bodyButton);
  await flush();
  assert.equal(btnByText(container, '写作编辑').disabled, false, '正文章节可编辑');
  assert.match(container.querySelector('.mc-editor')?.value || container.querySelector('.mc-novel-reader')?.textContent || '', /正文/);
});

test('B2 审稿裁决输入在状态刷新后保留，稿件变化时才重置', async (t) => {
  const outline = readyNovelOutline(2);
  let draftText = '他握紧玉佩，把裂纹凑到灯下细看。';
  const findings = [{
    id: 'R-001', severity: 'blocker', category: 'timeline', message: '矛盾', suggestion: '改',
    evidence: { quote: '他握紧玉佩' }, verified: true, source_mismatch: false,
  }];
  const run = makeNovelRun({
    status: 'awaiting_commit', currentStage: 'commit',
    stages: makeNovelStages({ brief: 'succeeded', context_pack: 'succeeded', draft: 'succeeded', checks: 'succeeded', review: 'succeeded', commit: 'waiting' }),
    artifacts: ['draft.md', 'checks.json', 'review-verified.json', 'revision.md', 'revision-notes.json', 'checks-revision.json'],
    acceptedArtifact: 'revision.md', active: false,
  });
  const read = (body) => novelReviewReadHandler(run, draftText, {
    findings, revisionText: '他握紧玉佩。', revisionNotes: [], revisionErrors: [],
  })(body);
  const { container, dom, fetchCalls } = await mountNovelWorkbench(t, {
    handlers: {
      // Every refresh returns a new run object with the same identity, as the Host does.
      novel_status: () => structuredClone(initializedNovelStatus('长夜行舟', 1, { stateRevision: 2, outlines: [outline], outline, runs: [run], currentRun: run })),
      novel_scan: () => novelScan([chapter(1)]),
      novel_file_read: read,
    },
  });
  await flush();
  const reason = () => container.querySelector('input[aria-label*="豁免原因 R-001"]');
  const waive = () => container.querySelector('input[type="checkbox"][aria-label*="R-001"]');
  const pressed = () => container.querySelector('.mc-novel-artifact-choice button[aria-pressed="true"]').textContent;
  const draftChoice = [...container.querySelectorAll('.mc-novel-artifact-choice button')][0];
  await click(draftChoice);
  await click(waive());
  await act(async () => { setInputValue(dom, reason(), '作者确认保留'); });
  const chosen = pressed();
  const statusReads = () => fetchCalls.filter(({ action }) => action === 'novel_status').length;
  const before = statusReads();
  await click(container.querySelector('.mc-novel-files-toolbar > button.mc-btn:not([aria-controls])'));
  await flush();
  assert.ok(statusReads() > before, '刷新确实重新取了状态');
  assert.equal(reason().value, '作者确认保留');
  assert.equal(waive().checked, true);
  assert.equal(pressed(), chosen);

  draftText = '他松开玉佩，稿件已经重新生成。';
  await click(container.querySelector('.mc-novel-files-toolbar > button.mc-btn:not([aria-controls])'));
  await flush();
  assert.equal(reason().value, '', '稿件变化后旧理由不再适用');
  assert.equal(waive().checked, false);
});

test('B6 刷新后重读打开的文件，但不覆盖未保存的编辑', async (t) => {
  const disk = new Map([['追踪/上下文.md', '# 上下文\n\n提交前'], [chapter(1).path, '正文第一版']]);
  const tracking = { path: '追踪/上下文.md', name: '上下文.md', view: 'tracking', ext: '.md', size: 64 };
  const { container, dom } = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([chapter(1), tracking]),
      novel_committed_summary: () => committedNovelSummary([chapter(1)]),
      novel_file_read: (body) => ({ ok: true, content: disk.get(body.path) }),
    },
  });
  await flush();
  const refresh = async () => {
    await click(container.querySelector('.mc-novel-files-toolbar > button.mc-btn:not([aria-controls])'));
    await flush();
  };
  const fileButton = (name) => [...container.querySelectorAll('.mc-file-btn')].find((node) => node.textContent.includes(name));
  await click(fileButton('上下文.md'));
  await flush();
  assert.match(container.querySelector('.mc-novel-reader').textContent, /提交前/);
  disk.set('追踪/上下文.md', '# 上下文\n\n提交后');
  await refresh();
  assert.match(container.querySelector('.mc-novel-reader').textContent, /提交后/);

  await click(fileButton('第1章.md'));
  await flush();
  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '我还没保存的改写'); });
  disk.set(chapter(1).path, '别处改过的正文');
  await refresh();
  assert.equal(editorOf(container).value, '我还没保存的改写');
});

const chatRecord = (id) => ({ id, state: 'accepted', kind: 'image', createdAt: 5, creation: { prompt: `对话作品 ${id}` }, task: { id: `task-${id}`, status: 'succeeded', artifacts: [{ url: `https://example.com/${id}.png`, state: 'available', kind: 'image' }] } });
const mediaRecord = (id, status, extra = {}) => ({ id, submissionId: id, type: 'image', status, prompt: `记录 ${id}`, createdAt: 1, artifacts: [], ...extra });
const prompts = (container) => [...container.querySelectorAll('.mc-tile-prompt')].map((node) => node.textContent).sort();

test('B3 清理先确认范围，取消不变；清理和删除过的对话作品重新进入后不复活', async (t) => {
  const works = [
    mediaRecord('done', 'succeeded'), mediaRecord('failed', 'failed'), mediaRecord('stopped', 'cancelled'),
    mediaRecord('running', 'running'), mediaRecord('unknown', 'submission_unknown'),
  ];
  const { container, dom } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [chatRecord('chat-a'), chatRecord('chat-b')] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  assert.equal(prompts(container).length, 7);
  const dialogButton = (name) => [...container.querySelectorAll('[role="dialog"] button')].find((node) => node.textContent.trim() === name);

  await click(btnByText(container, '清理已完成'));
  const text = container.querySelector('[role="dialog"]').textContent;
  assert.match(text, /将移除 5 条记录（已完成 3、失败 1、已取消 1）/);
  assert.match(text, /进行中和结果未知的记录保留/);
  assert.match(text, /已保存到本地的文件不受影响/);
  await click(dialogButton('取消'));
  assert.equal(container.querySelector('[role="dialog"]'), null);
  assert.equal(prompts(container).length, 7, '取消后一条不少');

  const chatTile = [...container.querySelectorAll('.mc-tile')].find((node) => node.textContent.includes('对话作品 chat-a'));
  await click(chatTile.querySelector('.mc-tile-remove'));
  assert.equal(prompts(container).length, 7, '确认前不删除');
  await click(dialogButton('确认移除'));
  await click(btnByText(container, '清理已完成'));
  await click(dialogButton('确认移除'));
  await flush();
  assert.deepEqual(prompts(container), ['记录 running', '记录 unknown']);

  const pill = (name) => [...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent.includes(name));
  await click(pill('灵感'));
  await flush();
  await click(pill('图片'));
  await flush();
  assert.deepEqual(prompts(container), ['记录 running', '记录 unknown'], '重新进入后对话作品不复活');
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('mycreator.hidden_chat.v1')).sort(), ['chat-a', 'chat-b']);
});

test('B13 复制诊断只有写入剪贴板成功后才提示已复制', async (t) => {
  let allow = false;
  const { container, dom } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([mediaRecord('done', 'succeeded')]) },
    handlers: { chat_works: () => ({ ok: true, submissions: [] }) },
  });
  Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true, value: {
    writeText: () => allow ? Promise.resolve() : Promise.reject(new Error('denied')),
  } });
  await flush();
  await click(container.querySelector('.mc-tile-media'));
  await click(btnByText(container, '复制诊断'));
  await flush();
  assert.match(container.querySelector('.mc-toast').textContent, /复制失败/);
  allow = true;
  await click(btnByText(container, '复制诊断'));
  await flush();
  assert.match(container.querySelector('.mc-toast').textContent, /已复制/);
});

test('B4 游戏弹窗内的失败显示在弹窗内，并指向实际项目目录', async (t) => {
  const game = { dir: 'old-game', title: 'Old Game', buildPath: 'old-game/build/index.html', orientation: 'landscape', slots: [], lastBuild: null, versionsCount: 0 };
  const { container } = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => ({ ok: true, exists: true, games: [game], files: [], summary: { fileCount: 0, totalWords: 0, gameCount: 1 } }),
      workspace_read: () => ({ ok: true, content: '<h1>OLD</h1>' }),
      workspace_scaffold: () => ({ ok: false, error: { code: 'EACCES', message: 'permission denied' } }),
      game_export_zip: () => ({ ok: false, error: { code: 'EACCES', message: 'zip denied' } }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  await createTemplateGame(container);
  await flush();
  const createModal = container.querySelector('.mc-create-modal');
  assert.ok(createModal, '失败后弹窗保持打开');
  const projectName = createModal.querySelectorAll('input.mc-input')[1].value;
  const alert = createModal.querySelector('[role="alert"]');
  assert.match(alert.textContent, /permission denied/);
  assert.ok(alert.textContent.includes(`/tmp/game/${projectName}`), alert.textContent);
  assert.equal(container.querySelectorAll('.mc-notice.error').length, 1, '不在弹窗背后重复显示');

  await click(btnByText(createModal, '关闭'));
  await click(container.querySelector('.mc-project-card'));
  await flush();
  const details = container.querySelector('.mc-work-modal');
  assert.equal(details.querySelector('[role="alert"]'), null, '打开详情时不带入上一次的错误');
  await click(btnByText(details, '导出 ZIP'));
  await flush();
  assert.match(details.querySelector('[role="alert"]').textContent, /zip denied/);
  assert.match(details.querySelector('[role="alert"]').textContent, /old-game/);
});

test('B7/B8 设置弹窗切换开关焦点不跳走、关闭回到触发按钮，并说明哪些设置即时生效', async (t) => {
  const { container, dom } = await mountWorkbench(t, { allModes: false });
  const trigger = container.querySelector('button[aria-label="渠道与控制台设置"]');
  trigger.focus();
  await click(trigger);
  await flush();
  const dialog = container.querySelector('[role="dialog"]');
  const toggle = dialog.querySelector('input[aria-label="显示小说"]');
  toggle.focus();
  await click(toggle);
  await flush();
  assert.equal(toggle.checked, true);
  assert.ok(dom.window.document.activeElement === toggle, '父级重绘后焦点仍在开关上');

  assert.match(dialog.querySelector('.mc-settings-modes').textContent, /即时生效/);
  assert.equal(dialog.querySelector('button[type="submit"]').textContent, '保存渠道与模型');
  assert.equal([...dialog.querySelectorAll('button')].some((node) => node.textContent === '取消'), false, '不提供会让人以为能撤销外观改动的按钮');
  await click([...dialog.querySelectorAll('.mc-modal-foot button')].find((node) => node.textContent === '关闭'));
  await flush();
  assert.equal(container.querySelector('[role="dialog"]'), null);
  assert.ok(dom.window.document.activeElement === trigger);
  assert.ok([...container.querySelectorAll('.mc-mode-pill')].some((node) => node.textContent.includes('小说')), '开关改动保留');
});

test('B1 对话工具卡不依赖工作台即自带样式，缩略图尺寸受限', async (t) => {
  const h = await loadClientHarness();
  const host = h.dom.window.document.getElementById('mount');
  const root = createRoot(host);
  t.after(async () => { await act(async () => root.unmount()); h.dom.window.close(); });
  const view = (key) => h.registrations.find((r) => r.options.name === 'tool.call.toolview' && r.options.key === key).Component;
  const result = { meta: { ok: true, uiAction: 'open', task: { artifacts: [{ kind: 'image', url: 'https://example.com/big.png' }] } } };
  for (const key of ['mycreator_image', 'mycreator_open', 'mycreator_project']) {
    await act(async () => root.render(React.createElement(view(key), { phase: 'result', block: result, toolName: key })));
    assert.equal(host.querySelector('.mc-root'), null);
    const css = [...host.querySelectorAll('style')].map((node) => node.textContent).join('\n');
    assert.match(css, /\.mc-tool-row\s*\{[^}]*display:\s*inline-flex/, key);
    assert.match(css, /\.mc-tool-row \.mc-tool-thumb\s*\{[^}]*width:\s*28px;[^}]*height:\s*28px/, key);
    assert.match(css, /\.mc-tool-row \.mc-btn\s*\{/, key);
    assert.equal(css.includes('var(--mc-'), false, '工作台变量在对话页不存在');
  }
});

test('B9/B10/B12 结果未知单独呈现，状态与渠道用界面名称，作品可用键盘打开', async (t) => {
  const works = [
    mediaRecord('unknown', 'submission_unknown', { channelId: 'minimax' }),
    mediaRecord('stopped', 'cancelled', { channelId: 'minimax' }),
    mediaRecord('running', 'running', { channelId: 'gone-channel' }),
    mediaRecord('done', 'succeeded', { channelId: 'minimax', artifacts: [{ url: 'https://example.com/done.png', state: 'available', kind: 'image' }] }),
  ];
  const { container, dom } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: { chat_works: () => ({ ok: true, submissions: [] }), submissions: () => ({ ok: true, submissions: [] }) },
  });
  await flush();
  const tile = (id) => [...container.querySelectorAll('.mc-tile')].find((node) => node.querySelector('.mc-tile-prompt').textContent === `记录 ${id}`);
  assert.match(tile('unknown').querySelector('.mc-tile-media').textContent, /结果未知/);
  assert.equal(tile('unknown').querySelector('.mc-loading-spinner'), null);
  assert.ok(btnByText(tile('unknown'), '恢复查询'));
  assert.match(tile('stopped').querySelector('.mc-tile-media').textContent, /已取消/);
  assert.doesNotMatch(tile('stopped').textContent, /cancelled/);
  assert.match(tile('stopped').querySelector('.mc-tile-meta').textContent, /MiniMax/);
  assert.match(tile('running').querySelector('.mc-tile-meta').textContent, /gone-channel/, '没有名称时回退到标识');

  const filter = (name) => [...container.querySelectorAll('.mc-gallery-head .mc-btn')].find((node) => node.textContent === name);
  await click(filter('进行中'));
  assert.deepEqual(prompts(container), ['记录 running']);
  await click(filter('异常'));
  assert.deepEqual(prompts(container), ['记录 unknown']);
  await click(filter('全部'));

  const media = tile('done').querySelector('.mc-tile-media');
  assert.equal(media.getAttribute('role'), 'button');
  assert.equal(media.tabIndex, 0);
  assert.match(media.getAttribute('aria-label'), /记录 done/);
  for (const key of ['Enter', ' ']) {
    media.focus();
    await act(async () => media.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
    const dialog = container.querySelector('.mc-work-modal');
    assert.ok(dialog, `${JSON.stringify(key)} 打开详情`);
    assert.match(dialog.textContent, /状态: 已完成/);
    assert.match(dialog.textContent, /渠道: MiniMax/);
    await click(btnByText(dialog, '关闭'));
    assert.ok(dom.window.document.activeElement === media, '关闭后回到原卡片');
  }
});

test('B5/B16 详情栏限高可滚动，输入区只有一层框且空参考条不占行', async (t) => {
  const { container } = await mountWorkbench(t);
  await flush();
  const css = container.querySelector('style[data-plugin="dsh-mycreator-plugin"]').textContent;
  assert.match(css, /\.mc-insp-inspector\s*\{[^}]*max-height:\s*var\(--mc-insp-max[^}]*overflow-y:\s*auto/);
  assert.ok(container.querySelector('.mc-composer-top.mc-composer-input .mc-textarea'));
  assert.match(css, /\.mc-composer-top\.mc-composer-input\s*\{\s*border:\s*1px solid/);
  assert.match(css, /\.mc-composer-input \.mc-textarea\s*\{\s*background:\s*transparent/);
  assert.match(css, /\.mc-composer-input > \.mc-ref-strip:empty\s*\{\s*display:\s*none/);
});

const quickCard = (container, name) => [...container.querySelectorAll('.mc-quick-card')].find((node) => node.querySelector('.mc-quick-title').textContent === name);
const pressedMode = (container) => container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent;

test('B14 参考图与首尾帧快捷卡进入对应的图片选择', async (t) => {
  const { container } = await mountWorkbench(t);
  await flush();
  await click(quickCard(container, '参考图生图'));
  await flush();
  assert.match(pressedMode(container), /图片/);
  assert.ok(container.querySelector('.mc-image-picker, [role="dialog"]'), '打开参考图选择');
  await click(btnByText(container.querySelector('[role="dialog"]'), '取消'));
  await click(quickCard(container, '首尾帧视频'));
  await flush();
  assert.match(pressedMode(container), /视频/);
  assert.match(container.querySelector('[role="dialog"]').getAttribute('aria-label') ?? container.querySelector('[role="dialog"]').textContent, /首帧/);
});

test('B14 当前模型不支持或尚未配置时快捷卡说明原因', async (t) => {
  const plain = [{ id: 'text-only', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'image', parameters: {} }];
  const unsupported = await mountWorkbench(t, { handlers: { models: (body) => ({ ok: true, models: body.category === 'image' ? plain : [] }) } });
  await flush();
  await click(quickCard(unsupported.container, '参考图生图'));
  await flush();
  assert.equal(unsupported.container.querySelector('[role="dialog"]'), null);
  assert.match(unsupported.container.querySelector('.mc-toast').textContent, /当前模型不支持参考图/);

  const unconfigured = await mountWorkbench(t, {
    handlers: { state: () => ({ ok: true, configured: false, channels: [], providerPresets: TEST_PROVIDER_PRESETS }) },
  });
  await flush();
  await click(quickCard(unconfigured.container, '首尾帧视频'));
  await flush();
  assert.match(unconfigured.container.querySelector('[role="dialog"]').textContent, /服务预设/, '打开渠道设置');
  assert.match(unconfigured.container.querySelector('.mc-toast').textContent, /需要先配置/);
});

test('B15 副标题不提外部产品与隐藏模式，模板作品的空运行提示指向快捷生成', async (t) => {
  const { container } = await mountWorkbench(t, { allModes: false });
  await flush();
  const subtitle = container.querySelector('.mc-hero p').textContent;
  assert.doesNotMatch(subtitle, /即梦|小说|游戏/);

  const novel = await mountNovelWorkbench(t, {
    handlers: {
      novel_status: () => initializedNovelStatus(NOVEL_A.title, 0, { templateId: 'wuxia-jinyong', outline: readyNovelOutline(1) }),
      novel_scan: () => novelScan([]),
    },
  });
  await flush();
  const panel = novel.container.querySelector('.mc-novel-run-panel').textContent;
  assert.match(panel, /模板快捷生成/);
  assert.doesNotMatch(panel, /填写写作要求/);
});

/* ===== harden-mycreator-frontend-ux：工作延续、目标正确与操作反馈 ===== */

const pill = (container, text) => [...container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === text);
const typeInto = async (mounted, element, value) => {
  await act(async () => { setInputValue(mounted.dom, element, value); });
};
const composer = (mounted) => mounted.container.querySelector('.mc-composer .mc-textarea');

async function startPolish(t, options = {}) {
  let wait;
  const mounted = await openPolishDialog(t, {
    ...options,
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/a' }],
    handlers: {
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 3 }),
      session_wait: (_body, init) => { wait = pendingResponse(init); wait.signal = init.signal; return wait.promise; },
      ...options.handlers,
    },
  });
  await click(btnByText(mounted.modal, 'A 会话'));
  await click(mounted.modal.querySelector('.mc-session-confirm'));
  await flush();
  const reply = async (text) => {
    wait.resolve({ ok: true, completed: true, reason: 'idle', sessionId: 'session-a', text });
    await flush();
  };
  return { ...mounted, reply, waitSignal: () => wait.signal };
}

test('F1 批量生图时切走页面仍逐个提交，排队项不提供重复提交', async (t) => {
  const releases = [];
  const generated = [];
  const mounted = await mountWorkbench(t, {
    handlers: {
      prepare: () => ({ ok: true }),
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
      generate: (body) => new Promise((resolve) => {
        generated.push(body.submissionId);
        releases.push(() => resolve({ ok: true, submission: { id: body.submissionId, state: 'accepted', kind: 'image' } }));
      }),
    },
  });
  await flush();
  await typeInto(mounted, composer(mounted), '一只猫');
  await click(mounted.container.querySelector('.mc-composer-bar .mc-select-trigger[aria-label="张数"]'));
  await click([...mounted.container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('4')));
  await click(mounted.container.querySelector('.mc-send-circle'));
  await flush();
  assert.equal(generated.length, 1);
  assert.equal(btnByText(mounted.container, '继续提交'), undefined, '排队中的项不得手动再提交');

  await click(pill(mounted.container, '灵感'));
  await flush();
  while (releases.length) {
    await act(async () => releases.shift()());
    await flush();
  }
  assert.equal(generated.length, 4, '离开页面后本批次仍全部提交');
  assert.equal(new Set(generated).size, 4, '不得重复提交');
});

test('F22 未在发送的待提交记录不显示进行中动画', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([{ id: 'p1', submissionId: 'p1', type: 'image', status: 'prepared', prompt: 'x', createdAt: 1, artifacts: [] }]) },
  });
  await flush();
  const tile = mounted.container.querySelector('.mc-tile');
  assert.equal(tile.querySelector('.mc-loading-spinner'), null);
  assert.ok(btnByText(tile, '继续提交'));
});

test('F3 离开工作台再返回，草稿保留', async (t) => {
  const mounted = await mountWorkbench(t);
  await flush();
  await typeInto(mounted, composer(mounted), '离开前写的提示词');
  await mounted.remount();
  await flush();
  assert.equal(composer(mounted).value, '离开前写的提示词');
});

test('F2/F4 润色受理后离开或切页签，结果回来后仍能取得', async (t) => {
  const left = await startPolish(t);
  await left.remount();
  await flush();
  assert.equal(left.waitSignal().aborted, false, '离开工作台不得中止已受理的等待');
  assert.ok(left.container.querySelector('.mc-ai-veil'), '返回后仍显示等待');
  await left.reply('离开后返回的结果');
  assert.equal(composer(left).value, '离开后返回的结果');

  const switched = await startPolish(t);
  await click(pill(switched.container, '灵感'));
  await flush();
  await switched.reply('在灵感页时返回的结果');
  await click(pill(switched.container, '图片'));
  await flush();
  assert.equal(composer(switched).value, '在灵感页时返回的结果');
});

test('F4 等待期间提示词被改过时保留现文，由作者决定是否使用结果', async (t) => {
  const mounted = await startPolish(t);
  await click(pill(mounted.container, '灵感'));
  await flush();
  await click(mounted.container.querySelector('.mc-insp-card [data-action="make-same"]'));
  await flush();
  const replaced = composer(mounted).value;
  await mounted.reply('迟到的润色结果');
  assert.equal(composer(mounted).value, replaced);
  const offer = mounted.container.querySelector('[data-mc-offer]');
  assert.ok(offer);
  await click(btnByText(offer, '使用结果'));
  assert.equal(composer(mounted).value, '迟到的润色结果');
});

test('F15 停止等待解除锁定且不取消 Agent', async (t) => {
  const mounted = await startPolish(t);
  await click(btnByText(mounted.container, '停止等待'));
  await flush();
  assert.equal(mounted.waitSignal().aborted, true);
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null);
  assert.equal(composer(mounted).readOnly, false);
  assert.equal(composer(mounted).value, '一只猫');
  assert.match(mounted.container.querySelector('.mc-dispatch-incomplete').textContent, /已停止等待/);
  assert.equal(mounted.fetchCalls.some((body) => /cancel/.test(body.action)), false);
});

const gameRow = (dir, title) => ({ dir, title, buildPath: `${dir}/build/index.html`, orientation: 'landscape', slots: [], lastBuild: null, versionsCount: 0 });

test('F5/F35 切换游戏项目时不显示旧内容、禁用导出，详情弹窗只运行一个实例', async (t) => {
  let hold = false;
  const releases = [];
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: {
      workspace_scan: () => {
        const result = { ok: true, games: [gameRow('alpha', '甲游戏'), gameRow('beta', '乙游戏')] };
        return hold ? new Promise((resolve) => releases.push(() => resolve(result))) : result;
      },
      workspace_read: (body) => ({ ok: true, content: `<h1>${body.path}</h1>` }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  assert.match(mounted.container.querySelector('iframe').getAttribute('srcdoc'), /alpha/);
  hold = true;
  await click([...mounted.container.querySelectorAll('.mc-project-card')][1]);
  await flush();
  assert.equal(mounted.container.querySelectorAll('iframe').length, 0, '乙的内容到达前不得显示甲');
  const dialog = mounted.container.querySelector('[role="dialog"]');
  assert.equal(btnByText(dialog, '导出 HTML').disabled, true);
  hold = false;
  await act(async () => releases.splice(0).forEach((release) => release()));
  await flush();
  const frames = mounted.container.querySelectorAll('iframe');
  assert.equal(frames.length, 1, '同一时刻只运行一个试玩实例');
  assert.match(frames[0].getAttribute('srcdoc'), /beta/);
  await act(async () => {
    mounted.dom.window.dispatchEvent(new mounted.dom.window.MessageEvent('message', {
      data: { type: 'mycreator-game-error', message: '弹窗里的错误' }, source: frames[0].contentWindow,
    }));
  });
  assert.match(dialog.textContent, /弹窗里的错误/);
});

test('F21 换模板保留手写需求，点遮罩不关闭新建弹窗', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    handlers: { workspace_scan: () => ({ ok: true, games: [] }), preflight: () => ({ ok: true, report: {} }) },
  });
  await flush();
  await click(btnByText(mounted.container, '新建小游戏项目'));
  const dialog = () => mounted.container.querySelector('.mc-create-modal');
  const prompt = () => dialog().querySelector('#mc-game-requirements');
  const title = () => dialog().querySelectorAll('input.mc-input')[0].value;
  const firstTitle = title();
  await typeInto(mounted, prompt(), '我自己写的玩法');
  await click(dialog().querySelector('.mc-select-trigger[aria-label="难度"]') || dialog().querySelector('.mc-select-trigger'));
  await click([...mounted.container.querySelectorAll('.mc-popover-item')][1]);
  await flush();
  assert.equal(prompt().value, '我自己写的玩法');
  assert.notEqual(title(), firstTitle, '未改过的字段跟随新模板');
  await click(dialog().parentElement);
  assert.ok(dialog(), '点遮罩不得丢掉已输入内容');
});

test('F18/F19/F20 无匹配空状态、参考图上限与撤销灵感词', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([{ id: 'w1', type: 'image', status: 'succeeded', prompt: '一只猫', createdAt: 1, artifacts: [{ state: 'available', kind: 'image', url: 'https://example.invalid/a.png' }] }]) },
  });
  await flush();
  await typeInto(mounted, composer(mounted), '我写的');
  const idea = mounted.container.querySelector('.mc-idea');
  await click(idea);
  assert.notEqual(composer(mounted).value, '我写的');
  await click(btnByText(mounted.container.querySelector('[data-mc-undo]'), '撤销'));
  assert.equal(composer(mounted).value, '我写的');

  const search = mounted.container.querySelector('.mc-search-input');
  await typeInto(mounted, search, 'zzz');
  assert.match(mounted.container.querySelector('.mc-gallery .mc-empty').textContent, /没有匹配的作品/);
  await click(btnByText(mounted.container, '清除搜索和筛选'));
  assert.equal(mounted.container.querySelectorAll('.mc-tile').length, 1);

  for (let index = 0; index < 20; index += 1) await click(btnByText(mounted.container.querySelector('.mc-tile'), '设为参考'));
  assert.match(mounted.container.querySelector('.mc-toast').textContent, /上限|不支持/);
  const count = mounted.container.querySelectorAll('[data-slot-role="reference"].filled').length;
  await click(btnByText(mounted.container.querySelector('.mc-tile'), '设为参考'));
  assert.equal(mounted.container.querySelectorAll('[data-slot-role="reference"].filled').length, count);
});

test('F17/F27 下载失败显示在详情弹窗内，轻提示区域可被读出', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify([{ id: 'w1', taskId: 't1', type: 'image', status: 'succeeded', prompt: 'x', createdAt: 1, artifacts: [{ state: 'available', kind: 'image', url: 'https://example.invalid/a.png' }] }]) },
    handlers: {
      pick_output_directory: () => ({ ok: true, kind: 'native', path: '/tmp/out' }),
      download: () => ({ ok: false, error: { message: '磁盘已满' } }),
    },
  });
  await flush();
  await click(mounted.container.querySelector('.mc-tile-media'));
  const dialog = () => mounted.container.querySelector('.mc-work-modal');
  await click(btnByText(dialog(), '保存到本地'));
  await flush();
  assert.match(dialog().querySelector('[role="alert"]').textContent, /磁盘已满/);
  assert.equal(mounted.container.querySelector('.mc-toast-region').getAttribute('aria-live'), 'polite');
});

test('F27 配置读取失败在页面上持续可见并可重试', async (t) => {
  let fail = true;
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.active_mode.v1': 'inspiration' },
    handlers: { state: () => (fail ? { ok: false, error: { message: '路由未就绪' } } : { ok: true, configured: false, channels: [] }) },
  });
  await flush();
  const banner = mounted.container.querySelector('.mc-state-error');
  assert.match(banner.textContent, /路由未就绪/);
  await click(mounted.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  assert.equal(btnByText(mounted.container.querySelector('[role="dialog"]'), '保存渠道与模型').disabled, true, 'F8 未读到配置不得保存');
  fail = false;
  await click(btnByText(banner, '重试'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-state-error'), null);
});

test('F8/F9 保存设置原样带回其他渠道、自定义模型和未选择过的默认值', async (t) => {
  const patches = [];
  const channels = [
    testChannel('minimax', { models: ['image-01', 'my-custom-model'] }),
    testChannel('openai', { enabled: false, name: '我的 OpenAI', models: ['gpt-image-x'], baseUrl: 'https://proxy.example' }),
  ];
  const mounted = await mountWorkbench(t, {
    handlers: {
      state: () => testState(channels, { videoChannelId: 'minimax' }),
      config: (body) => { patches.push(body.patch); return testState(channels); },
    },
  });
  await flush();
  await click(mounted.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = mounted.container.querySelector('[role="dialog"]');
  await typeInto(mounted, dialog.querySelector('#mc-channel-api-key'), 'sk-new');
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  const [patch] = patches;
  assert.equal(patch.channels.length, 2, '不得补入或删掉渠道');
  assert.deepEqual(patch.channels[0].models, ['image-01', 'my-custom-model']);
  assert.equal(patch.channels[0].apiKey, 'sk-new');
  assert.deepEqual(
    { name: patch.channels[1].name, enabled: patch.channels[1].enabled, apiKey: patch.channels[1].apiKey, models: patch.channels[1].models, baseUrl: patch.channels[1].baseUrl },
    { name: '我的 OpenAI', enabled: false, apiKey: '', models: ['gpt-image-x'], baseUrl: 'https://proxy.example' },
  );
  for (const key of ['imageModel', 'videoModel', 'imageChannelId', 'videoChannelId']) assert.equal(Object.hasOwn(patch, key), false, key);
});

test('F10 有副作用的请求传输失败时只发一次，只读请求仍换地址重试', async () => {
  const { createHostClient } = await import('../src/client/api/host-client.ts');
  const attempts = async (action, payload) => {
    const urls = [];
    const client = createHostClient({
      fetchRequest: async (url) => { urls.push(url); throw new Error('socket hang up'); },
      getBaseURI: () => 'http://127.0.0.1:1/',
      getOrigin: () => 'http://127.0.0.1:1',
    });
    await assert.rejects(client.call(action, payload));
    return urls.length;
  };
  for (const action of ['session_create', 'novel_library_create', 'game_import_assets', 'config', 'novel_run_cancel']) {
    assert.equal(await attempts(action), 1, action);
  }
  assert.equal(await attempts('novel_library_cover', { cover: null }), 1, '移除封面会写入');
  assert.ok(await attempts('novel_library_cover', { novelId: 'x' }) > 1);
  assert.ok(await attempts('novel_library_list') > 1);
});

test('F11 打开指令确认后清除、超时作废', async (t) => {
  const { createUiBridge } = await import('../src/host/ui/bridge.ts');
  const bridge = createUiBridge();
  bridge.recordHeartbeat({ mainSlotReady: true });
  const { command } = bridge.requestUiAction('open', { mode: 'video' });
  assert.equal(bridge.getUiState().uiCommand.seq, command.seq);
  bridge.recordHeartbeat({ mainSlotReady: true, ackSeq: command.seq });
  assert.equal(bridge.getUiState().uiCommand, null, '刷新后不再重放');
  t.mock.timers.enable({ apis: ['Date'] });
  bridge.recordHeartbeat({ mainSlotReady: true });
  bridge.requestUiAction('open', { mode: 'image' });
  t.mock.timers.tick(61_000);
  assert.equal(bridge.getUiState().uiCommand, null);
});

test('F12 工作台未打开时收到的指令，打开后仍按指定模式呈现', async (t) => {
  let sent = false;
  const mounted = await mountWorkbench(t, {
    handlers: {
      heartbeat: (body) => {
        if (sent) return { ok: true, uiCommand: null, acked: body.ackSeq };
        sent = true;
        return { ok: true, uiCommand: { action: 'open', mode: 'video', seq: 7 } };
      },
    },
  });
  await flush();
  assert.equal(pill(mounted.container, '视频').getAttribute('aria-pressed'), 'true');
  assert.ok(mounted.fetchCalls.some((body) => body.action === 'heartbeat' && body.ackSeq === 7), '执行后立即确认');
});

test('F13 交接快照只用一次', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: { 'mycreator.handoff.v1': JSON.stringify({ mode: 'image', workspace: '', sessionId: '' }) },
  });
  await flush();
  assert.equal(mounted.dom.window.localStorage.getItem('mycreator.handoff.v1'), null);
  await click(pill(mounted.container, '视频'));
  await mounted.remount();
  await flush();
  assert.equal(pill(mounted.container, '视频').getAttribute('aria-pressed'), 'true');
});

test('返回对话选会话：当前已匹配则保持，其次本台最近使用，再次最近更新', async () => {
  const { pickReturnSession } = await import('../src/client/domain/return-session.ts');
  const row = (id, extra = {}) => [id, { id, updatedAt: 1, retainedBy: {}, ...extra }];
  const workspaces = {
    items: [{ workspaceId: 'w-a', path: '/a', sessionIds: ['used', 'latest', 'archived', 'blank', 'side'] }],
    archivedSessionIds: ['archived'],
  };
  const sessions = Object.fromEntries([
    row('used'), row('latest', { updatedAt: 5 }), row('archived', { updatedAt: 9 }),
    row('blank', { updatedAt: 9, blank: true }), row('side', { updatedAt: 9, origin: 'side' }),
    row('elsewhere', { retainedBy: { mainView: 1 } }),
  ]);
  const pick = (extra) => pickReturnSession({ sessions, workspaces, path: '/a', ...extra });
  assert.deepEqual(pick({ preferred: 'used' }), { kind: 'open', sessionId: 'used' });
  assert.deepEqual(pick({ preferred: 'archived' }), { kind: 'open', sessionId: 'latest' });
  assert.deepEqual(pick({ path: undefined, workspaceId: 'w-a' }), { kind: 'open', sessionId: 'latest' });
  assert.deepEqual(pickReturnSession({ sessions: { ...sessions, used: { ...sessions.used, retainedBy: { mainView: 1 } } }, workspaces, path: '/a', preferred: 'latest' }), { kind: 'keep' });
  assert.deepEqual(pick({ path: '/none' }), { kind: 'none' });
  assert.deepEqual(pick({ path: '' }), { kind: 'keep' });
});

test('返回对话切到当前工作区的会话；服务缺失时只切回对话', async (t) => {
  const options = {
    seed: { ...GAME_SEED },
    sessionRows: [
      { id: 'other', cwd: '/tmp/other', updatedAt: 9, retainedBy: { mainView: 1 } },
      { id: 'mine', cwd: '/tmp/game', updatedAt: 2, retainedBy: {} },
    ],
    workspaceState: { items: [{ workspaceId: 'w', path: '/tmp/game', sessionIds: ['mine'] }], archivedSessionIds: [] },
    handlers: { workspace_scan: () => ({ ok: true, games: [] }), preflight: () => ({ ok: true, report: {} }) },
  };
  const mounted = await mountWorkbench(t, options);
  await flush();
  await click(btnByText(mounted.container, '返回对话'));
  await flush();
  assert.deepEqual(mounted.openSessionCalls, ['mine']);
  assert.equal(mounted.dom.window.document.querySelector('[data-mc-page-notice]'), null);

  const without = await mountWorkbench(t, { ...options, withUiWorkspace: false });
  await flush();
  await click(btnByText(without.container, '返回对话'));
  await flush();
  assert.deepEqual(without.layoutCalls, [null]);
});

test('F14 输入法组合中的回车不选中下拉项', async (t) => {
  const mounted = await mountWorkbench(t);
  await flush();
  const trigger = mounted.container.querySelector('.mc-composer .mc-select-trigger[aria-label="模型"]');
  await click(trigger);
  const search = mounted.container.querySelector('.mc-popover-search');
  await act(async () => {
    search.focus();
    search.dispatchEvent(new mounted.dom.window.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
  });
  assert.ok(mounted.container.querySelector('.mc-popover-search'), '下拉保持打开');
});

test('F16 项目工具失败时对话卡片显示失败', async (t) => {
  const h = await loadClientHarness();
  const view = h.registrations.find((entry) => entry.options.key === 'mycreator_project').Component;
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);
  t.after(async () => { await act(async () => root.unmount()); h.dom.window.close(); });
  await act(async () => root.render(React.createElement(view, { phase: 'result', toolName: 'mycreator_project', block: { meta: { ok: false, error: '缺少工作区' } } })));
  assert.match(container.textContent, /失败: 缺少工作区/);
  assert.doesNotMatch(container.textContent, /完成/);
});

test('F25 灵感页保留案例库与搜索', async (t) => {
  const mounted = await mountWorkbench(t, { seed: { 'mycreator.active_mode.v1': 'inspiration' } });
  await flush();
  await click(mounted.container.querySelectorAll('.mc-insp-source')[1]);
  await flush();
  await typeInto(mounted, mounted.container.querySelector('.mc-insp-search input'), '浮世绘');
  await click(pill(mounted.container, '图片'));
  await click(pill(mounted.container, '灵感'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-insp-source[aria-selected="true"]').textContent, 'Nano Banana');
  assert.equal(mounted.container.querySelector('.mc-insp-search input').value, '浮世绘');
});

test('F28 样式引用的 MyCreator 变量都有定义', async () => {
  const css = await readFile(new URL('../src/client/styles/style.css', import.meta.url), 'utf8');
  const defined = new Set([...css.matchAll(/(--mc-[\w-]+)\s*:/g)].map((match) => match[1]));
  // Set at runtime from the scroller height.
  defined.add('--mc-insp-max');
  const missing = [...new Set([...css.matchAll(/var\((--mc-[\w-]+)\s*\)/g)].map((match) => match[1]))].filter((name) => !defined.has(name));
  assert.deepEqual(missing, []);
});

test('F30 阅读视图保留有序列表、表格与四级标题', async (t) => {
  const output = await bundleSource({
    absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
    stdin: { contents: "export { MarkdownReader } from './src/client/ui/MarkdownReader.tsx';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, write: false, format: 'cjs', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
  });
  const jsxRuntime = await import('react/jsx-runtime');
  const module = { exports: {} };
  vm.runInNewContext(output.outputFiles[0].text, { module, exports: module.exports, require: (name) => (name === 'react' ? React : jsxRuntime) });
  const { renderToStaticMarkup } = await import('react-dom/server');
  const html = renderToStaticMarkup(React.createElement(module.exports.MarkdownReader, {
    content: '#### 四级\n\n3. 甲\n4. 乙\n\n- 丙\n\n| 名 | 值 |\n|---|---|\n| a | b \\| c |\n\n| 不是表格 |',
  }));
  assert.match(html, /<h4>四级<\/h4>/);
  assert.match(html, /<ol start="3"><li>甲<\/li><li>乙<\/li><\/ol><ul><li>丙<\/li><\/ul>/);
  assert.match(html, /<th>名<\/th>.*<td>b \| c<\/td>/);
  assert.match(html, /<p>\| 不是表格 \|<\/p>/);
});

test('F6/F7 小说：点当前页签无副作用，未保存时不能发起运行；章节卡滚动到正文', async (t) => {
  const outline = novelOutlineFile(2);
  const body = chapter(1);
  const mounted = await mountNovelWorkbench(t, {
    handlers: {
      novel_scan: () => novelScan([body, outline]),
      novel_status: () => initializedNovelStatus(NOVEL_A.title, 1, { outline: { chapter: 2, found: true, ready: true, path: outline.path, chars: 80, ambiguous: false, candidates: [] } }),
      novel_committed_summary: () => committedNovelSummary([body]),
      novel_file_read: ({ path }) => ({ ok: true, content: `# ${path}` }),
    },
  });
  await flush();
  const scrolled = [];
  mounted.dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this); };
  await click(mounted.container.querySelector('.mc-project-card.novel'));
  await flush();
  assert.ok(scrolled.some((node) => node.querySelector('.mc-pane-head')), '打开章节后滚动到阅读区');

  await click(btnByText(mounted.container, '写作编辑'));
  const editor = mounted.container.querySelector('.mc-editor');
  await typeInto(mounted, editor, '改过的正文');
  await click(pill(mounted.container, '小说'));
  assert.equal(mounted.container.querySelector('[role="dialog"]'), null, '点当前页签不询问');
  assert.equal(mounted.container.querySelector('.mc-editor').value, '改过的正文');
  assert.equal(mounted.container.querySelector('.mc-novel-composer .mc-send-circle').disabled, true);
  assert.match(mounted.container.querySelector('[data-novel-submit-hint]').textContent, /请先保存当前文件/);
});

test('F5 游戏 AI 等待中切换工作区，不把旧项目带到新工作区', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: (body) => ({ ok: true, games: [gameRow(body.workspace === '/tmp/game' ? 'alpha' : 'gamma', '游戏')] }),
      workspace_read: (body) => ({ ok: true, content: `<h1>${body.path}</h1>` }),
      preflight: () => ({ ok: true, report: {} }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 1 }),
      session_wait: (_body, init) => pendingResponse(init).promise,
    },
  });
  await flush();
  await click(btnByText(mounted.container, '让 AI 升级'));
  await click(btnByText(mounted.container.querySelector('.mc-session-modal'), 'A 会话'));
  await click(mounted.container.querySelector('.mc-session-confirm'));
  await flush();
  assert.ok(mounted.container.querySelector('.mc-ai-veil'));
  await typeInto(mounted, mounted.container.querySelector('.mc-workspace-bar input'), '/tmp/elsewhere');
  await click(btnByText(mounted.container, '切换工作区'));
  await flush();
  assert.match(mounted.container.querySelector('iframe')?.getAttribute('srcdoc') || '', /gamma/);
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '遮罩只属于发起它的工作区');
});

/* AI 协作模型区域 */

const AGENT_MODEL_CATALOG = {
  ok: true,
  available: true,
  applySupported: true,
  groups: [
    {
      id: 'deepseek-account', name: 'DeepSeek 账号',
      models: [
        { id: 'deepseek-chat', name: 'DeepSeek Chat', efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High', description: '默认平衡' }], defaultEffort: 'high' },
        { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', description: '推理模型', efforts: [] },
      ],
    },
    {
      id: 'deepseek-official', name: 'DeepSeek API',
      models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat (API)', efforts: [{ id: 'max', name: 'Max' }], defaultEffort: 'max' }],
    },
    {
      id: 'my-gateway', name: 'My Gateway',
      models: [{ id: 'custom-model', name: 'Custom Model', efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' }],
    },
  ],
  failures: [],
  dshDefault: { provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' },
};

const popoverLabels = (container) => [...container.querySelectorAll('.mc-popover-item')]
  .map((node) => node.querySelector('.mc-popover-item-text > span')?.textContent);
const popoverItem = (container, label) => [...container.querySelectorAll('.mc-popover-item')]
  .find((node) => node.querySelector('.mc-popover-item-text > span')?.textContent === label);

async function openAgentModelSettings(t, { catalog = AGENT_MODEL_CATALOG, state, config, handlers: extraHandlers = {} } = {}) {
  const saved = [];
  const mounted = await mountWorkbench(t, {
    handlers: {
      state: () => state || testState([testChannel('minimax')]),
      agent_models: () => (typeof catalog === 'function' ? catalog() : catalog),
      config: (body) => {
        saved.push(body);
        if (config) return config(body);
        return {
          ok: true, configured: true, ...body.patch,
          channels: testState([testChannel('minimax')]).channels,
          providerPresets: TEST_PROVIDER_PRESETS,
        };
      },
      ...extraHandlers,
    },
  });
  await flush();
  await click(mounted.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await flush();
  const dialog = mounted.container.querySelector('[role="dialog"]');
  return { ...mounted, dialog, saved, region: dialog.querySelector('.mc-agent-model') };
}

test('AI 协作模型区域按路由列出全部模型与推理等级，默认跟随 DSH 默认', async (t) => {
  const { container, region } = await openAgentModelSettings(t);
  assert.ok(region, '设置应包含 AI 协作模型区域');
  const model = region.querySelector('[aria-label="AI 模型"]');
  const reasoning = region.querySelector('[aria-label="推理等级"]');
  assert.equal(model.querySelector('.mc-select-value').textContent, '跟随 DSH 默认');
  assert.equal(reasoning.disabled, true, '未选择模型时不编辑推理等级');
  assert.match(region.textContent, /当前 DSH 默认：deepseek-account \/ deepseek-chat/);

  await click(model);
  assert.deepEqual([...container.querySelectorAll('.mc-popover-head')].map((node) => node.textContent), ['DeepSeek 账号', 'DeepSeek API', 'My Gateway']);
  assert.deepEqual(popoverLabels(container), ['跟随 DSH 默认', 'DeepSeek Chat', 'DeepSeek Reasoner', 'DeepSeek Chat (API)', 'Custom Model']);
  await click(popoverItem(container, 'DeepSeek Chat'));
  assert.equal(model.querySelector('.mc-select-value').textContent, 'DeepSeek Chat');
  assert.equal(reasoning.disabled, false);

  await click(reasoning);
  assert.deepEqual(popoverLabels(container), ['跟随模型默认', 'Off', 'High']);
  assert.match(popoverItem(container, 'High').textContent, /默认平衡/);
});

test('AI 协作模型区域对未声明推理等级的模型禁用等级下拉', async (t) => {
  const { container, region } = await openAgentModelSettings(t);
  await click(region.querySelector('[aria-label="AI 模型"]'));
  await click(popoverItem(container, 'DeepSeek Reasoner'));
  const reasoning = region.querySelector('[aria-label="推理等级"]');
  assert.equal(reasoning.disabled, true);
  assert.equal(reasoning.querySelector('.mc-select-value').textContent, '跟随模型默认');
});

test('AI 模型目录不可用或读取失败时显示原因且不渲染下拉', async (t) => {
  const unavailable = await openAgentModelSettings(t, {
    catalog: { ok: true, available: false, applySupported: true, reason: '当前 DSH 没有可用的模型', groups: [], failures: [] },
  });
  assert.ok(unavailable.region);
  assert.equal(unavailable.region.querySelector('[aria-label="AI 模型"]'), null);
  assert.match(unavailable.region.textContent, /当前 DSH 没有可用的模型/);
  assert.equal(/DeepSeek 模型目录|没有可用的 DeepSeek 模型/.test(unavailable.region.textContent), false, '状态文案不限定 DeepSeek 路由');

  const loading = await openAgentModelSettings(t, { catalog: () => new Promise(() => {}) });
  assert.equal(loading.region.querySelector('[aria-label="AI 模型"]'), null);
  assert.match(loading.region.textContent, /正在读取模型目录/);
  assert.equal(/DeepSeek/.test(loading.region.textContent), false, '加载文案不限定 DeepSeek 路由');

  const failed = await openAgentModelSettings(t, { catalog: () => { throw new Error('network down'); } });
  assert.equal(failed.region.querySelector('[aria-label="AI 模型"]'), null);
  assert.match(failed.region.textContent, /network down/);
});

test('Host 标明不支持切换会话模型时 AI 协作模型区域显示降级提醒', async (t) => {
  const { region } = await openAgentModelSettings(t, { catalog: { ...AGENT_MODEL_CATALOG, applySupported: false } });
  assert.match(region.textContent, /使用会话自身的模型/);
  assert.ok(region.querySelector('[aria-label="AI 模型"]'), '目录可用时仍可选择模型');
});

test('AI 协作模型区域回显已保存的模型与推理等级', async (t) => {
  const { region } = await openAgentModelSettings(t, {
    state: testState([testChannel('minimax')], { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' }),
  });
  assert.equal(region.querySelector('[aria-label="AI 模型"] .mc-select-value').textContent, 'DeepSeek Chat');
  assert.equal(region.querySelector('[aria-label="推理等级"] .mc-select-value').textContent, 'High');
});

test('AI 协作模型区域回显并保存自定义路由的模型', async (t) => {
  const { container, dialog, region, saved } = await openAgentModelSettings(t, {
    state: testState([testChannel('minimax')], { agentProvider: 'my-gateway', agentModel: 'custom-model', agentReasoningEffort: 'high' }),
  });
  assert.equal(region.querySelector('[aria-label="AI 模型"] .mc-select-value').textContent, 'Custom Model');
  assert.equal(region.querySelector('[aria-label="推理等级"] .mc-select-value').textContent, 'High');

  await click(region.querySelector('[aria-label="AI 模型"]'));
  await click(popoverItem(container, 'Custom Model'));
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.equal(saved.length, 1);
  assert.deepEqual(
    [saved[0].patch.agentProvider, saved[0].patch.agentModel, saved[0].patch.agentReasoningEffort],
    ['my-gateway', 'custom-model', 'high'],
  );
});

test('AI 协作模型保存所选模型与等级，选回跟随 DSH 默认保存空值，未改动时不提交字段', async (t) => {
  const { container, dialog, region, saved } = await openAgentModelSettings(t);
  const save = () => btnByText(dialog, '保存渠道与模型');

  await click(save());
  await flush();
  assert.equal(saved.length, 1);
  assert.equal(Object.hasOwn(saved[0].patch, 'agentProvider'), false, '未改动时不得提交 AI 模型字段');
  assert.equal(Object.hasOwn(saved[0].patch, 'agentReasoningEffort'), false);

  await click(region.querySelector('[aria-label="AI 模型"]'));
  await click(popoverItem(container, 'DeepSeek Chat'));
  await click(region.querySelector('[aria-label="推理等级"]'));
  await click(popoverItem(container, 'High'));
  await click(save());
  await flush();
  assert.equal(saved.length, 2);
  assert.deepEqual(
    [saved[1].patch.agentProvider, saved[1].patch.agentModel, saved[1].patch.agentReasoningEffort],
    ['deepseek-account', 'deepseek-chat', 'high'],
  );

  await click(region.querySelector('[aria-label="AI 模型"]'));
  await click(popoverItem(container, '跟随 DSH 默认'));
  await click(save());
  await flush();
  assert.equal(saved.length, 3);
  assert.deepEqual(
    [saved[2].patch.agentProvider, saved[2].patch.agentModel, saved[2].patch.agentReasoningEffort],
    ['', '', ''],
  );
});

test('Host 拒绝 AI 模型保存时在 AI 协作模型区域内显示原因', async (t) => {
  const { container, dialog, region } = await openAgentModelSettings(t, {
    config: () => ({ ok: false, error: { code: 'agent_model_invalid', message: '模型 "deepseek-chat" 不属于服务商 "deepseek-official"' } }),
  });
  await click(region.querySelector('[aria-label="AI 模型"]'));
  await click(popoverItem(container, 'DeepSeek Chat (API)'));
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.match(region.textContent, /不属于服务商 "deepseek-official"/);
  assert.equal(region.querySelector('[aria-label="AI 模型"] .mc-select-value').textContent, 'DeepSeek Chat (API)', '拒绝后保留用户选择');
});

/* 设置弹窗分区与边缘对齐 */

test('设置弹窗按功能分区：带标题区域按序排列、固定底栏，控件与提示归属区域', async (t) => {
  const { container, dialog } = await openAgentModelSettings(t, {
    handlers: { probe: () => ({ ok: true, provider: 'minimax', models: [{ id: 'image-01', type: 'image' }] }) },
  });
  const sections = [...dialog.querySelectorAll('.mc-settings-section')];
  assert.deepEqual(
    sections.map((node) => node.querySelector('.mc-settings-section-title').textContent),
    ['模式显示', '媒体服务商与密钥', '默认媒体模型', '作品保存', 'AI 协作模型'],
  );
  for (const section of sections) {
    assert.equal(section.getAttribute('role'), 'group');
    const labelId = section.getAttribute('aria-labelledby');
    assert.ok(labelId && section.querySelector(`#${labelId}`), '区域必须关联自己的标题');
    assert.equal(section.querySelector('fieldset, legend'), null, '不再使用浮在边框上的 legend');
  }
  assert.ok(sections[0].querySelector('input[aria-label="显示游戏"]'));
  assert.ok(sections[0].querySelector('input[aria-label="显示小说"]'));
  assert.ok(sections[1].querySelector('[aria-label="服务商"]'));
  assert.ok(sections[1].querySelector('#mc-channel-api-key'));
  assert.ok(sections[2].querySelector('[aria-label="默认图片模型"]'));
  assert.ok(sections[3].querySelector('input[aria-label="自动保存生成结果"]'));
  assert.ok(sections[4].querySelector('[aria-label="AI 模型"]'));
  assert.equal(dialog.querySelector('.mc-settings-section .mc-settings-section'), null, '区域内不得再嵌套区域');

  const form = dialog.querySelector('form');
  const body = dialog.querySelector('.mc-modal-body');
  const foot = dialog.querySelector('.mc-modal-foot');
  assert.equal(foot.parentElement === form, true, '底栏必须是表单直接子元素');
  assert.equal(body.contains(foot), false, '底栏不得位于滚动正文内');
  assert.equal(form.lastElementChild === foot, true);
  assert.ok(dialog.querySelector('.mc-modal-head'));
  assert.equal(dialog.querySelectorAll('button[type="submit"]').length, 1);

  await click(btnByText(dialog, '测试连接'));
  await flush();
  const probe = dialog.querySelector('.mc-probe-result');
  assert.ok(probe, '探测结果应显示');
  assert.ok(sections[1].contains(probe), '探测结果属于媒体服务商与密钥区域');
  assert.equal(container.querySelector('[role="dialog"]'), dialog);
});

test('设置弹窗边缘对齐：头部、正文、底栏共用内边距，控件统一宽度且无内嵌卡片', async (t) => {
  const { container } = await openAgentModelSettings(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const block = (pattern) => css.match(new RegExp(`${pattern}\\s*\\{([^}]*)\\}`))?.[1] || '';

  assert.match(css, /\.mc-settings-modal\s*\{[^}]*--mc-settings-inset-x:/);
  for (const selector of ['\\.mc-settings-head', '\\.mc-settings-body', '\\.mc-settings-foot']) {
    assert.match(block(selector), /padding:\s*var\(--mc-settings-inset-y\)\s+var\(--mc-settings-inset-x\)/, selector);
  }
  assert.match(block('\\.mc-settings-form'), /flex:\s*1 1 auto/);
  assert.match(block('\\.mc-settings-form'), /min-height:\s*0/);
  assert.match(block('\\.mc-settings-body'), /overflow-y:\s*auto/);
  assert.match(block('\\.mc-settings-foot'), /flex-shrink:\s*0/);
  assert.match(block('\\.mc-settings-foot'), /border-top:\s*1px solid var\(--mc-border\)/);

  assert.match(block('\\.mc-settings-grid'), /grid-template-columns:\s*var\(--mc-settings-label-col\)\s+minmax\(0,\s*1fr\)/);
  assert.match(css, /@media \(max-width: 600px\)\s*\{\s*\.mc-settings-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(block('\\.mc-settings-row-control \\.mc-select-trigger'), /width:\s*100%/);
  assert.match(block('\\.mc-settings-row-control \\.mc-select-trigger'), /max-width:\s*none/);

  assert.equal(/\.mc-default-models\s*>\s*div\s*\{/.test(css), false, '默认模型区不得保留内嵌卡片样式');
  assert.equal(/\.mc-channel-card\s*\{/.test(css), false, '渠道卡片重复边框应移除');
  assert.equal(/\.mc-fieldset\s*\{/.test(css), false, 'fieldset 样式应移除');

  const source = await readFile(new URL('../src/client/features/channels/SettingsDialog.tsx', import.meta.url), 'utf8');
  assert.equal(/\bwidth=\{\s*\d+\s*\}/.test(source), false, '设置内控件不得再传固定 width');
});

/* AI 动作文案改名 */

test('AI 动作文案统一为「AI + 动作」，对话空间与产品名指代保留 DeepSeek', async (t) => {
  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  const locale = createConsoleLocale();
  const actionKeys = [
    'polishButton', 'gameFixWithAi', 'gameAskUpgrade', 'gameCreateWithAgent', 'novelSendAi',
    'gameRequirementsLabel', 'gameEmptyDesc', 'gameAssetPickerHint', 'novelGreetingSubtitle', 'novelWaitingAi',
  ];
  for (const key of actionKeys) {
    assert.equal(/DeepSeek/.test(locale.ZH[key]), false, `${key} 中文不得把 DeepSeek 写成动作执行者`);
    assert.equal(/DeepSeek/.test(locale.EN[key]), false, `${key} 英文不得把 DeepSeek 写成动作执行者`);
  }
  assert.equal(locale.ZH.polishButton, 'AI 润色');
  assert.equal(locale.ZH.gameFixWithAi, '让 AI 修复');
  assert.equal(locale.ZH.gameAskUpgrade, '让 AI 升级玩法与美术');
  assert.equal(locale.ZH.gameCreateWithAgent, 'AI 创建游戏');
  assert.equal(locale.ZH.novelSendAi, '让 AI 续写/审校');
  assert.equal(locale.ZH.gameRequirementsLabel, '玩法需求（AI 创建时必填）');
  assert.match(locale.ZH.gameEmptyDesc, /交给 AI 完成$/);
  assert.match(locale.ZH.gameAssetPickerHint, /交给 AI。$/);
  assert.match(locale.ZH.novelGreetingSubtitle, /交给 AI 起草/);
  assert.equal(locale.ZH.novelWaitingAi, '正在等待 AI {stage}，完成后自动进入下一阶段');
  assert.equal(locale.EN.polishButton, 'Polish with AI');
  assert.equal(locale.EN.gameFixWithAi, 'Ask AI to Fix');
  assert.equal(locale.EN.gameAskUpgrade, 'Ask AI to upgrade gameplay & art');
  assert.equal(locale.EN.gameCreateWithAgent, 'Create with AI');
  assert.equal(locale.EN.novelSendAi, 'Ask AI');
  assert.equal(locale.EN.gameRequirementsLabel, 'Gameplay requirements (required for AI creation)');
  assert.match(locale.EN.gameEmptyDesc, /ask AI to finish it\.$/);
  assert.match(locale.EN.gameAssetPickerHint, /before AI receives the paths and requirements\.$/);
  assert.match(locale.EN.novelGreetingSubtitle, /let AI draft/);
  assert.equal(locale.EN.novelWaitingAi, 'Waiting for AI to finish {stage}; the next stage starts automatically');

  const keepKeys = [
    'aiDispatchTitle', 'aiDispatchHint', 'aiDispatchOpenUnavailable', 'aiOpenConversation',
    'novelSessionHint', 'novelLibraryFolderUse', 'novelTemplateTargetUnavailable',
  ];
  for (const key of keepKeys) {
    assert.match(locale.ZH[key], /DeepSeek/, key);
    assert.match(locale.EN[key], /DeepSeek/, key);
  }
  const accounted = new Set([...actionKeys, ...keepKeys]);
  // DeepSeek 作为模型目录限定语（如「DeepSeek 模型目录」）保留；只拦截把 DeepSeek 写成动作执行者的文案。
  const actionPerformer = /(?:[让交给等待请]\s*DeepSeek|DeepSeek\s*(?:润色|修复|升级|创建|续写|审校|起草|完成))/;
  for (const [key, value] of Object.entries(locale.ZH)) {
    if (accounted.has(key)) continue;
    assert.equal(actionPerformer.test(String(value)), false, `ZH ${key} 不应把 DeepSeek 写成动作执行者`);
  }
  for (const [key, value] of Object.entries(locale.EN)) {
    if (accounted.has(key)) continue;
    assert.equal(actionPerformer.test(String(value)), false, `EN ${key} 不应把 DeepSeek 写成动作执行者`);
  }

  assert.equal(locale.ZH.polishAskImage, '请帮我把以下图片提示词润色得更具画面感和镜头细节：');
  assert.equal(locale.ZH.polishAskVideo, '请帮我把以下视频提示词润色得更具画面感和镜头细节：');
  assert.equal(locale.ZH.polishOutputOnly, '最后只需要给出润色提示词，不需要其他信息。');
  assert.equal(locale.ZH.aiOpenConversation, '打开 DeepSeek 对话');
});

test('中英文界面的润色入口显示「AI 润色」且不再出现「DeepSeek 润色」', async (t) => {
  const zh = await mountWorkbench(t);
  await flush();
  assert.ok(btnByText(zh.container, 'AI 润色'), '中文界面显示 AI 润色');
  assert.equal(btnByText(zh.container, 'DeepSeek 润色'), undefined);
  const en = await mountWorkbench(t, { language: 'en-US' });
  await flush();
  assert.ok(btnByText(en.container, 'Polish with AI'), '英文界面显示 Polish with AI');
  assert.equal(btnByText(en.container, 'Polish with DeepSeek'), undefined);
});

/* 移除外观的浅色 / 深色控件 */

test('设置不含外观选择器，工作台不读取外观偏好且不输出 data-mc-scheme', async (t) => {
  const { container, dom } = await mountWorkbench(t, { seed: { 'mycreator.appearance.v1': 'dark' } });
  await flush();
  const root = container.querySelector('.mc-root');
  assert.equal(root.hasAttribute('data-mc-scheme'), false, '工作台不输出 data-mc-scheme');
  assert.equal(root.style.colorScheme, '', '不通过内联样式切换配色');
  assert.equal(dom.window.localStorage.getItem('mycreator.appearance.v1'), 'dark', '历史偏好值保留且不被改写');

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await flush();
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelector('[aria-label="外观"]'), null, '设置不含外观选择器');
  assert.equal(dialog.querySelector('.mc-settings-modes .mc-select-trigger'), null, '模式显示区没有下拉');
  assert.deepEqual(
    [...dialog.querySelectorAll('.mc-settings-section-title')].map((node) => node.textContent),
    ['模式显示', '媒体服务商与密钥', '默认媒体模型', '作品保存', 'AI 协作模型'],
  );
  assert.equal(dialog.querySelectorAll('.mc-settings-modes .mc-toggle-row input[type="checkbox"]').length, 2);
});

test('注入的样式不含 data-mc-scheme 规则，浅色与深色块只跟随外壳', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.equal(/data-mc-scheme/.test(css), false, '样式表不保留按 data-mc-scheme 区分的规则');
  assert.match(css, /body:not\(\[data-ds-dark-theme\]\) \.mc-root\s*\{/);
  assert.match(css, /body\[data-ds-dark-theme\] \.mc-root\s*\{/);

  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  const locale = createConsoleLocale();
  for (const key of ['appearanceTitle', 'appearanceAuto', 'appearanceLight', 'appearanceDark', 'appearanceSectionTitle']) {
    assert.equal(Object.hasOwn(locale.ZH, key), false, `ZH 不应保留 ${key}`);
    assert.equal(Object.hasOwn(locale.EN, key), false, `EN 不应保留 ${key}`);
  }
  assert.equal(locale.ZH.modesSectionTitle, '模式显示');
  assert.equal(locale.EN.modesSectionTitle, 'Modes');
});

/* 主题令牌与状态可辨性 */

const pluginCss = async () => {
  const [main, novel, tools] = await Promise.all([
    readFile(new URL('../src/client/styles/style.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/client/features/narrative/novel-library.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/client/features/chat/tool-views.css', import.meta.url), 'utf8'),
  ]);
  return { main, novel, tools, all: `${main}\n${novel}\n${tools}` };
};
const rule = (css, selector) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] || '';
const tokenValue = (block, name) => block.match(new RegExp(`--mc-${name}:\\s*([^;]+);`))?.[1] || '';

test('激活态按钮使用独立令牌并带非颜色线索，悬停与静止不同', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const active = rule(css, '.mc-btn.active');
  assert.match(active, /background:\s*var\(--mc-button-bg-active\)/);
  assert.match(active, /border-color:\s*var\(--mc-control-focus\)/);
  assert.match(active, /font-weight:\s*600/);
  for (const selector of ['.mc-root', 'body:not([data-ds-dark-theme]) .mc-root']) {
    const block = rule(css, selector);
    assert.ok(tokenValue(block, 'button-bg-active'), `${selector} 缺少 --mc-button-bg-active`);
    assert.notEqual(tokenValue(block, 'button-bg-active'), tokenValue(block, 'button-bg'), selector);
    assert.notEqual(tokenValue(block, 'button-bg-active'), tokenValue(block, 'button-bg-hover'), selector);
    assert.notEqual(tokenValue(block, 'button-bg-hover'), tokenValue(block, 'button-bg'), `${selector} 悬停必须与静止不同`);
  }
});

test('样式表中的 --dsw-alias-* 引用都带 fallback，警告色统一走 --mc-warning', async (t) => {
  const { all } = await pluginCss();
  const bare = [...all.matchAll(/var\((--dsw-alias-[a-z0-9-]+)\s*\)/g)].map((match) => match[1]);
  assert.deepEqual(bare, [], '每个别名引用都必须带 fallback');
  assert.equal(/--dsw-alias-state-warning-primary/.test(all), false, '不再引用不存在的警告令牌');
  assert.match(tokenValue(rule(all, '.mc-root'), 'warning'), /^var\(--dsw-alias-state-warn-primary,\s*.+\)$/);
  assert.ok(tokenValue(rule(all, 'body:not([data-ds-dark-theme]) .mc-root'), 'warning'), '浅色块必须定义 --mc-warning');
  for (const selector of [
    '.mc-novel-stage.waiting .mc-novel-stage-state',
    '.mc-status-badge.awaiting_commit',
    '.mc-novel-finding.major',
    '.mc-finding-severity.major',
    '.mc-notice.warning',
    '.mc-dot.bad',
  ]) {
    const block = rule(all, selector);
    assert.ok(block, selector);
    assert.match(block, /var\(--mc-warning\)/, selector);
  }
});

test('主按钮、成功文字与媒体井使用专用令牌', async (t) => {
  const { main } = await pluginCss();
  const base = rule(main, '.mc-root');
  for (const name of ['cta-from', 'cta-to', 'cta-text', 'success-text', 'media-well']) {
    assert.ok(tokenValue(base, name), `缺少 --mc-${name}`);
  }
  for (const selector of ['.mc-btn.primary', '.mc-send-circle']) {
    const block = rule(main, selector);
    assert.match(block, /linear-gradient\(135deg,\s*var\(--mc-cta-from\),\s*var\(--mc-cta-to\)\)/, selector);
    assert.match(block, /color:\s*var\(--mc-cta-text\)/, selector);
  }
  for (const selector of [
    '.mc-novel-stage.succeeded .mc-novel-stage-state',
    '.mc-status-badge.succeeded',
    '.mc-project-status.ready',
    '.mc-novel-reader h2',
    '.mc-preflight-state.ok',
    '.mc-slot-state.ok',
    '.mc-probe-result.success',
    '.mc-finding-flag.good',
    '.mc-ref-chip.good',
    '.mc-popover-item.active',
    '.mc-file-btn[aria-current="true"]',
    '.mc-novel-card-index',
  ]) {
    assert.match(rule(main, selector), /color:\s*var\(--mc-success-text\)/, selector);
  }
  for (const selector of ['.mc-image-picker-thumb', '.mc-project-cover', '.mc-asset-thumb', '.mc-novel-card-index']) {
    assert.match(rule(main, selector), /background:\s*var\(--mc-media-well\)/, selector);
  }
  assert.match(rule(main, '.mc-tile-badge'), /background:\s*rgba\(15,\s*23,\s*42,\s*0\.55\)/, '媒体上的徽标使用遮罩底色');
  assert.match(rule(main, '.mc-tile-badge'), /color:\s*#fff/);
});

/* 共享控件尺寸与作品区 */

test('控件高度令牌统一按钮、选择器、输入、状态胶囊与发送按钮', async (t) => {
  const { main } = await pluginCss();
  const base = rule(main, '.mc-root');
  assert.equal(tokenValue(base, 'control-h'), '32px');
  assert.equal(tokenValue(base, 'control-h-lg'), '36px');
  for (const [selector, token] of [
    ['.mc-btn', 'control-h'],
    ['.mc-select-trigger', 'control-h'],
    ['.mc-input', 'control-h'],
    ['.mc-status-pill', 'control-h'],
    ['.mc-send-circle', 'control-h-lg'],
  ]) {
    assert.match(rule(main, selector), new RegExp(`height:\\s*var\\(--mc-${token}\\)`), selector);
  }
  const noticeBtn = rule(main, '.mc-notice .mc-btn');
  assert.match(noticeBtn, /white-space:\s*nowrap/, '提示条内按钮不换行');
  assert.match(noticeBtn, /flex:\s*0 0 auto/, '提示条内按钮不被压缩');
  assert.match(rule(main, '.mc-ai-veil'), /inset:\s*0/);
  assert.match(rule(main, '.mc-composer-top'), /position:\s*relative/, '输入框作为遮罩的定位容器');
});

test('作品瀑布流填满容器，卡片删除入口不在主操作行，状态可辨', async (t) => {
  const works = [
    { id: 'ok', type: 'image', status: 'succeeded', prompt: '成功', model: 'image-01', createdAt: 4, artifacts: [{ url: 'https://example.com/a.png', state: 'available', kind: 'image' }] },
    { id: 'bad', type: 'image', status: 'failed', prompt: '失败', error: { message: '生成失败' }, createdAt: 3, artifacts: [] },
    { id: 'unknown', type: 'image', status: 'submission_unknown', prompt: '未知', recoveryRequired: true, createdAt: 2, artifacts: [] },
    { id: 'cancelled', type: 'image', status: 'cancelled', prompt: '取消', createdAt: 1, artifacts: [] },
  ];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  const grid = container.querySelector('.mc-grid');
  assert.match(grid.style.gridTemplateColumns, /^repeat\(\d+, minmax\(0, 1fr\)\)$/, '列宽随容器拉伸');
  const tile = container.querySelector('.mc-tile');
  assert.equal(
    [...tile.querySelectorAll('.mc-tile-actions .mc-btn')].some((button) => button.textContent.includes('删除')),
    false,
    '删除入口不在主操作行',
  );
  assert.ok(tile.querySelector('.mc-tile-remove'), '删除入口在卡片角标');
  assert.ok(tile.querySelector('.mc-work-badge').textContent.trim().length > 0, '状态徽标带文字');
  assert.ok(container.querySelector('.mc-tile-fallback.error'), '失败卡片有状态变体');
  assert.ok(container.querySelector('.mc-tile-fallback.unknown'), '结果未知卡片有状态变体');
  assert.ok(container.querySelector('.mc-tile-fallback.cancelled'), '已取消卡片有状态变体');
});

/* 对话框契约 */

test('对话框宽度变体在基础规则之后生效，确认对话框使用窄宽度，底栏右对齐', async (t) => {
  const { main } = await pluginCss();
  const baseIndex = main.search(/\n\.mc-modal\s*\{/);
  assert.ok(baseIndex >= 0, '必须存在 .mc-modal 基础规则');
  for (const selector of ['.mc-directory-modal', '.mc-confirm-modal', '.mc-session-modal', '.mc-work-modal']) {
    const index = main.search(new RegExp(`\\n${selector.replace(/\./g, '\\.')}\\s*\\{`));
    assert.ok(index > baseIndex, `${selector} 必须声明在 .mc-modal 基础规则之后`);
  }
  assert.match(rule(main, '.mc-confirm-modal'), /width:\s*min\(480px/);
  assert.match(rule(main, '.mc-directory-modal'), /width:\s*min\(680px/);
  assert.match(rule(main, '.mc-work-modal'), /height:\s*auto/);
  assert.match(rule(main, '.mc-modal-foot'), /justify-content:\s*flex-end/);
});

test('目录选择器底栏在弹窗上而不随正文滚动，确认对话框使用窄宽度类', async (t) => {
  const items = [{
    id: 'browse-save', submissionId: 'browse-save', taskId: 'task-browse', type: 'image', status: 'succeeded',
    prompt: '浏览保存', model: 'image-01', channelId: 'minimax', createdAt: 1,
    artifacts: [{ url: 'https://example.com/browse.png', state: 'available', kind: 'image' }],
  }];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      pick_output_directory: () => ({ ok: true, kind: 'browse' }),
      list_output_directory: (body) => ({
        ok: true, path: body.path || '/tmp', home: '/tmp', crumbs: [{ name: '/', path: '/', hidden: false }, { name: 'tmp', path: '/tmp', hidden: false }],
        entries: [], truncated: false,
      }),
    },
  });
  await flush();
  await click(btnByText(container, '保存到本地'));
  await flush();
  const picker = container.querySelector('.mc-directory-modal');
  assert.ok(picker, '浏览后端显示应用内目录选择框');
  const foot = picker.querySelector('.mc-modal-foot');
  assert.equal(foot.parentElement === picker, true, '底栏是弹窗直接子元素');
  assert.equal(picker.querySelector('.mc-modal-body').contains(foot), false, '底栏不在滚动正文内');

  await click(btnByText(picker, '取消'));
  await flush();
  await click(container.querySelector('.mc-tile-remove'));
  const confirm = container.querySelector('.mc-confirm-modal');
  assert.ok(confirm, '确认对话框使用窄宽度类');
  assert.equal(confirm.querySelector('.mc-modal-foot').parentElement === confirm, true);
});

/* 游戏、灵感、工具卡片与顶栏 */

test('游戏、灵感与顶栏的控件规则：勾选框在上、输入框有边框、宽度受控、窄宽度两行', async (t) => {
  const { main } = await pluginCss();
  assert.match(rule(main, '.mc-asset-option input'), /z-index:\s*var\(--mc-z-/, '素材勾选框必须在缩略图之上');
  assert.match(rule(main, '.mc-game-prompt'), /border:\s*1px solid var\(--mc-input-border\)/, '玩法需求输入框有可见边框');
  assert.match(rule(main, '.mc-game-prompt:focus-visible'), /outline:\s*2px solid var\(--mc-control-focus\)/, '玩法需求输入框有焦点环');
  assert.match(rule(main, '.mc-workspace-bar .mc-input'), /max-width:\s*520px/);
  assert.match(rule(main, '.mc-workspace-bar .mc-select-trigger'), /width:\s*220px/);
  assert.match(rule(main, '.mc-root[data-layout="narrow"] .mc-modes'), /flex-basis:\s*100%/);
  assert.match(rule(main, '.mc-root[data-layout="narrow"] .mc-header-actions'), /margin-left:\s*auto/);
  assert.match(rule(main, '.mc-insp-actions button'), /border-radius:\s*999px/, '检查器按钮使用共享胶囊样式');
  assert.match(rule(main, '.mc-insp-actions button'), /height:\s*var\(--mc-control-h\)/);
  assert.match(rule(main, '.mc-insp-actions .wide'), /grid-column:\s*1 \/ -1/, '无来源链接时复制按钮占满整行');
  const tools = await readFile(new URL('../src/client/features/chat/tool-views.css', import.meta.url), 'utf8');
  assert.match(tools, /\.mc-tool-row\.mc-tool-row--error\s*\{/);
  const bare = [...tools.matchAll(/var\((--dsw-alias-[a-z0-9-]+)\s*\)/g)].map((match) => match[1]);
  assert.deepEqual(bare, [], '工具卡片样式的别名引用必须带 fallback');
});

test('游戏工具条只保留一个主按钮', async (t) => {
  const mounted = await mountWorkbench(t, {
    seed: GAME_SEED,
    sessionRows: [{ id: 'session-a', title: 'A 会话', cwd: '/tmp/game' }],
    handlers: {
      workspace_scan: (body) => ({ ok: true, games: [gameRow(body.workspace === '/tmp/game' ? 'alpha' : 'gamma', '游戏')] }),
      workspace_read: (body) => ({ ok: true, content: `<h1>${body.path}</h1>` }),
      preflight: () => ({ ok: true, report: {} }),
    },
  });
  await flush();
  const primaries = [...mounted.container.querySelectorAll('.mc-workbench-bar .mc-btn.primary')];
  assert.equal(primaries.length, 1, '同一工具条只保留一个主按钮');
  assert.match(primaries[0].textContent, /新建/);
});

test('对话工具卡对失败的调用使用错误样式变体', async (t) => {
  const h = await loadClientHarness();
  const host = h.dom.window.document.getElementById('mount');
  const root = createRoot(host);
  t.after(async () => { await act(async () => root.unmount()); h.dom.window.close(); });
  const view = (key) => h.registrations.find((r) => r.options.name === 'tool.call.toolview' && r.options.key === key).Component;
  await act(async () => root.render(React.createElement(view('mycreator_image'), { phase: 'result', block: { isError: true, meta: { summary: '生成失败' } }, toolName: 'mycreator_image' })));
  assert.ok(host.querySelector('.mc-tool-row.mc-tool-row--error'), '失败调用使用错误样式');
  await act(async () => root.render(React.createElement(view('mycreator_image'), { phase: 'result', block: { meta: { ok: true, task: { artifacts: [] } } }, toolName: 'mycreator_image' })));
  assert.equal(host.querySelector('.mc-tool-row--error'), null, '成功调用不使用错误样式');
});

/* 小说工作台 */

test('小说创建、封面设置与详情标题的呈现规则', async (t) => {
  const { main } = await pluginCss();
  const novelCss = (await pluginCss()).novel;
  assert.match(rule(novelCss, '.mc-novel-library-field > .mc-input'), /width:\s*100%/, '书名输入框铺满字段宽度');
  assert.match(rule(novelCss, '.mc-novel-library-cover-settings'), /grid-template-columns:\s*160px minmax\(0,\s*1fr\)/, '封面设置为两列布局');
  assert.match(rule(main, '.mc-novel-detail-head h1:focus'), /outline:\s*none/);
  assert.match(rule(main, '.mc-novel-detail-head h1:focus-visible'), /outline:\s*2px solid var\(--mc-control-focus\)/, '详情标题使用插件焦点环');
});

/* 文案与状态顺手项 */

test('传输错误文案不含端点路径与动作名', async () => {
  const { createHostClient } = await import(pathToFileURL(new URL('../src/client/api/host-client.ts', import.meta.url).pathname).href);
  const base = { getBaseURI: () => 'http://localhost/app/', getOrigin: () => 'http://localhost' };
  const offline = createHostClient({
    ...base,
    fetchRequest: async () => { throw new Error('POST http://localhost/api/mycreator · list_output_directory failed'); },
  });
  await assert.rejects(offline.call('list_output_directory'), (error) => {
    assert.equal(/\/api\/mycreator/.test(error.message), false, '不暴露端点路径');
    assert.equal(/list_output_directory/.test(error.message), false, '不暴露动作名');
    assert.equal(/localhost/.test(error.message), false, '不暴露主机地址');
    return true;
  });
  const badJson = createHostClient({
    ...base,
    fetchRequest: async () => new Response('<html>state</html>', { status: 500, statusText: 'Server Error' }),
  });
  await assert.rejects(badJson.call('state'), (error) => {
    assert.match(error.message, /HTTP 500/);
    assert.equal(/api\/mycreator/.test(error.message), false, '不暴露端点路径');
    assert.equal(/state/.test(error.message), false, '不暴露动作名');
    return true;
  });
});

test('host-client 透传错误 details，小说只读预检/查询可传输重试而放弃操作不重试', async () => {
  const { createHostClient } = await import(pathToFileURL(new URL('../src/client/api/host-client.ts', import.meta.url).pathname).href);
  const base = { getBaseURI: () => '', getOrigin: () => 'http://localhost' };
  const jsonResponse = (body) => new Response(JSON.stringify(body), { status: 200 });

  const overlapClient = createHostClient({
    ...base,
    fetchRequest: async () => jsonResponse({ ok: false, error: { code: 'novel_directory_overlap', message: '重叠', details: { conflictKind: 'pending' } } }),
  });
  await assert.rejects(overlapClient.call('novel_library_create', {}), (error) => {
    assert.equal(error.code, 'novel_directory_overlap');
    assert.deepEqual(error.details, { conflictKind: 'pending' });
    return true;
  });
  const plainClient = createHostClient({
    ...base,
    fetchRequest: async () => jsonResponse({ ok: false, error: { code: 'novel_not_found', message: '不存在' } }),
  });
  await assert.rejects(plainClient.call('novel_library_create', {}), (error) => {
    assert.equal(error.code, 'novel_not_found');
    assert.equal(Object.hasOwn(error, 'details'), false, '无 details 时错误对象不带该键');
    return true;
  });

  for (const action of ['novel_library_pending', 'novel_library_validate_directory']) {
    let calls = 0;
    const client = createHostClient({
      ...base,
      fetchRequest: async () => {
        calls += 1;
        if (calls === 1) throw new Error('network down');
        return jsonResponse({ ok: true, value: action });
      },
    });
    const result = await client.call(action, {});
    assert.equal(result.value, action);
    assert.equal(calls, 2, `${action} 只读接口在传输失败后重试下一端点`);
  }

  let discardCalls = 0;
  const discardClient = createHostClient({
    ...base,
    fetchRequest: async () => { discardCalls += 1; throw new Error('network down'); },
  });
  await assert.rejects(discardClient.call('novel_library_discard_pending', { novelId: 'x', confirm: true }));
  assert.equal(discardCalls, 1, '放弃操作非只读，不在传输不确定时自动重试');
});

test('目录读取失败显示空态', async (t) => {
  const items = [{
    id: 'browse-save', type: 'image', status: 'succeeded', prompt: '浏览保存', model: 'image-01', createdAt: 1,
    artifacts: [{ url: 'https://example.com/browse.png', state: 'available', kind: 'image' }],
  }];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(items) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      pick_output_directory: () => ({ ok: true, kind: 'browse' }),
      list_output_directory: () => { throw new Error('读取失败'); },
    },
  });
  await flush();
  await click(btnByText(container, '保存到本地'));
  await flush();
  const picker = container.querySelector('.mc-directory-modal');
  assert.match(picker.querySelector('.mc-directory-list .mc-empty-inline').textContent, /目录读取失败/, '失败时列表区显示空态');
  assert.ok(picker.querySelector('.mc-notice.error'), '保留错误提示与重试');
});

test('模型目录失败时选择器标签与提示一致，点击可重试', async (t) => {
  let calls = 0;
  let failing = true;
  const { container } = await mountWorkbench(t, {
    handlers: {
      models: (body) => {
        calls += 1;
        if (failing) throw new Error('boom');
        return { ok: true, models: [{ id: body.category === 'video' ? 'MiniMax-Hailuo-2.3' : 'image-01', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: body.category === 'video' ? 'video' : 'image', parameters: {}, references: [] }] };
      },
    },
  });
  await flush();
  const trigger = container.querySelector('.mc-composer-bar .mc-select-trigger--unknown');
  assert.ok(trigger, '目录失败时显示占位触发器');
  assert.match(trigger.textContent, /模型目录加载失败/);
  assert.equal(/未配置渠道/.test(trigger.textContent), false, '不得与提示矛盾');
  assert.match(container.querySelector('.mc-composer .mc-notice.warning').textContent, /未能加载最新模型目录/);
  const before = calls;
  failing = false;
  await click(trigger);
  await flush();
  assert.ok(calls > before, '点击触发器重试');
  assert.equal(container.querySelector('.mc-composer-bar .mc-select-trigger--unknown'), null, '重试成功后显示真实选择器');
});

test('文案不出现英文占位词，快捷生成空态不引用不存在的按钮名', async () => {
  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  const locale = createConsoleLocale();
  assert.equal(/[A-Za-z]/.test(locale.ZH.gameSlotAbsent), false, '缺失槽位不出现英文占位词');
  assert.equal(/[A-Za-z]/.test(locale.ZH.gameSlotPresent), false, '存在槽位不出现英文占位词');
  assert.equal(/生成首章/.test(locale.ZH.novelNoRunsTemplate), false, '快捷生成空态不引用按钮名');
  assert.match(locale.ZH.novelNoRunsTemplate, /模板快捷生成/);
  assert.equal(locale.ZH.mediaCatalogFailedShort, '模型目录加载失败');
});

/* ===== add-mycreator-auto-download：Client ===== */

async function openSaveSettings(t, { state: stateOverrides = {}, handlers = {}, config } = {}) {
  const base = testState([testChannel('minimax')], {
    autoSaveEnabled: true,
    outputDir: '/ws/mycreator-output',
    outputDirConfigured: '',
    ...stateOverrides,
  });
  const saved = [];
  const mounted = await mountWorkbench(t, {
    handlers: {
      state: () => base,
      agent_models: () => AGENT_MODEL_CATALOG,
      config: (body) => {
        saved.push(body);
        if (config) return config(body);
        return {
          ...base,
          ...body.patch,
          ok: true,
          outputDir: body.patch.outputDir === undefined ? base.outputDir : (body.patch.outputDir || '/ws/mycreator-output'),
          outputDirConfigured: body.patch.outputDir === undefined ? base.outputDirConfigured : body.patch.outputDir,
        };
      },
      ...handlers,
    },
  });
  await flush();
  await click(mounted.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await flush();
  const dialog = mounted.container.querySelector('[role="dialog"]');
  return { ...mounted, dialog, saved, region: dialog.querySelector('.mc-settings-save') };
}

test('设置「作品保存」区域展示开关与默认目录，选择目录与恢复默认随保存写入', async (t) => {
  const { dialog, saved, region } = await openSaveSettings(t, {
    handlers: { pick_output_directory: () => ({ ok: true, kind: 'native', path: '/tmp/chosen-out', cancelled: false }) },
  });
  assert.ok(region, '设置应包含作品保存区域');
  assert.equal(region.querySelector('.mc-settings-section-title').textContent, '作品保存');
  const toggle = region.querySelector('input[aria-label="自动保存生成结果"]');
  assert.ok(toggle, '有自动保存开关');
  assert.equal(toggle.checked, true, '默认开启');
  assert.match(region.textContent, /默认：\/ws\/mycreator-output/, '未配置时展示默认解析路径并标明默认');

  await click(btnByText(region, '选择目录'));
  await flush();
  assert.match(region.textContent, /\/tmp\/chosen-out/);
  await click(toggle);
  assert.equal(toggle.checked, false);
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].patch.outputDir, '/tmp/chosen-out', '保存选定目录');
  assert.equal(saved[0].patch.autoSaveEnabled, false, '保存开关');

  await click(btnByText(region, '恢复默认'));
  assert.match(region.textContent, /默认：\/ws\/mycreator-output/, '恢复默认回到默认解析路径');
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.equal(saved.length, 2);
  assert.equal(saved[1].patch.outputDir, '', '恢复默认提交空目录');
});

test('设置「作品保存」区域未改动时不提交 autoSaveEnabled 与 outputDir', async (t) => {
  const { dialog, saved, region } = await openSaveSettings(t, {
    state: { autoSaveEnabled: false, outputDir: '/tmp/saved-out', outputDirConfigured: '/tmp/saved-out' },
  });
  assert.equal(region.querySelector('input[aria-label="自动保存生成结果"]').checked, false, '回显已保存的开关');
  assert.match(region.textContent, /\/tmp\/saved-out/);
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.equal(saved.length, 1);
  assert.equal(Object.hasOwn(saved[0].patch, 'autoSaveEnabled'), false);
  assert.equal(Object.hasOwn(saved[0].patch, 'outputDir'), false);
});

test('设置「作品保存」区域在 Host 拒绝时显示原因', async (t) => {
  const { dialog, region } = await openSaveSettings(t, {
    handlers: { pick_output_directory: () => ({ ok: true, kind: 'native', path: 'relative/path', cancelled: false }) },
    config: () => ({ ok: false, error: { message: '保存目录必须是绝对路径', code: 'invalid_output_dir' } }),
  });
  await click(btnByText(region, '选择目录'));
  await flush();
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  const alert = region.querySelector('[role="alert"]');
  assert.ok(alert, '拒绝原因显示在作品保存区域');
  assert.match(alert.textContent, /绝对路径/);
});

test('设置「作品保存」区域可经应用内目录浏览选择保存目录', async (t) => {
  const { container, dialog, region, saved } = await openSaveSettings(t, {
    handlers: {
      pick_output_directory: () => ({ ok: true, kind: 'browse' }),
      list_output_directory: (body) => ({
        ok: true, path: body.path || '/tmp', home: '/tmp',
        crumbs: [{ name: '/', path: '/', hidden: false }, { name: 'tmp', path: '/tmp', hidden: false }],
        entries: body.path ? [] : [{ name: 'chosen', path: '/tmp/browse-chosen', hidden: false }], truncated: false,
      }),
    },
  });
  await click(btnByText(region, '选择目录'));
  await flush();
  const picker = container.querySelector('.mc-directory-modal');
  assert.ok(picker, 'browse 能力在设置内打开目录浏览');
  await click(picker.querySelector('.mc-directory-entry'));
  await flush();
  await click(btnByText(picker, '保存到此目录'));
  await flush();
  assert.match(region.textContent, /\/tmp\/browse-chosen/);
  await click(btnByText(dialog, '保存渠道与模型'));
  await flush();
  assert.equal(saved[0].patch.outputDir, '/tmp/browse-chosen');
});

test('作品保存状态：已保存隐藏保存按钮并显示目录，失败显示原因且按钮可用', async (t) => {
  const works = [
    {
      id: 'w-saved', submissionId: 's-saved', type: 'image', status: 'succeeded', prompt: '已保存', model: 'image-01', createdAt: 5,
      artifacts: [{ url: 'https://example.com/saved.png', state: 'available', kind: 'image' }],
      save: { status: 'saved', dir: '/tmp/out', files: [{ index: 0, path: '/tmp/out/saved.png' }] },
    },
    {
      id: 'w-failed', submissionId: 's-failed', type: 'image', status: 'succeeded', prompt: '保存失败', model: 'image-01', createdAt: 4,
      artifacts: [{ url: 'https://example.com/failed.png', state: 'available', kind: 'image' }],
      save: { status: 'failed', error: 'EACCES: permission denied' },
    },
    {
      id: 'w-saving', submissionId: 's-saving', type: 'image', status: 'succeeded', prompt: '正在保存', model: 'image-01', createdAt: 3,
      artifacts: [{ url: 'https://example.com/saving.png', state: 'available', kind: 'image' }],
      save: { status: 'saving' },
    },
    {
      id: 'w-none', type: 'image', status: 'succeeded', prompt: '未保存', model: 'image-01', createdAt: 2,
      artifacts: [{ url: 'https://example.com/none.png', state: 'available', kind: 'image' }],
    },
  ];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: { chat_works: () => ({ ok: true, submissions: [] }), submissions: () => ({ ok: true, submissions: [] }) },
  });
  await flush();
  const tile = (prompt) => [...container.querySelectorAll('.mc-tile')].find((node) => node.querySelector('.mc-tile-prompt')?.textContent === prompt);
  const downloadBtn = (node) => [...node.querySelectorAll('button')].find((button) => /保存到本地/.test(button.textContent));

  assert.equal(downloadBtn(tile('已保存')), undefined, '已保存的作品不显示保存到本地');
  assert.match(tile('已保存').textContent, /已保存/);
  assert.match(tile('已保存').textContent, /\/tmp\/out/);

  const failedBtn = downloadBtn(tile('保存失败'));
  assert.ok(failedBtn, '失败仍显示保存按钮');
  assert.equal(failedBtn.disabled, false, '失败后按钮可用');
  assert.match(tile('保存失败').textContent, /自动保存失败/);
  assert.match(tile('保存失败').textContent, /EACCES/);

  const savingBtn = downloadBtn(tile('正在保存'));
  assert.ok(savingBtn, '保存中显示保存按钮');
  assert.equal(savingBtn.disabled, true, '自动保存进行中禁用保存按钮');
  assert.match(tile('正在保存').textContent, /正在自动保存/);

  const noneBtn = downloadBtn(tile('未保存'));
  assert.ok(noneBtn);
  assert.equal(noneBtn.disabled, false);

  // 详情弹窗同样规则
  await click(tile('已保存').querySelector('.mc-tile-media'));
  let dialog = container.querySelector('.mc-work-modal');
  assert.equal(downloadBtn(dialog), undefined, '详情弹窗的已保存作品不显示保存按钮');
  assert.match(dialog.textContent, /已保存/);
  await click(btnByText(dialog, '关闭'));
  await click(tile('保存失败').querySelector('.mc-tile-media'));
  dialog = container.querySelector('.mc-work-modal');
  const detailBtn = downloadBtn(dialog);
  assert.ok(detailBtn, '详情弹窗仍显示保存按钮');
  assert.equal(detailBtn.disabled, false);
  assert.match(dialog.textContent, /EACCES/);
});

test('保存中的作品继续轮询，自动保存完成后隐藏保存按钮', async (t) => {
  const work = {
    id: 'w-saving', submissionId: 's-saving', type: 'image', status: 'succeeded', prompt: '自动保存中', model: 'image-01', createdAt: 1,
    artifacts: [{ url: 'https://example.com/saving.png', state: 'available', kind: 'image' }],
    save: { status: 'saving' },
  };
  let submissionsCalls = 0;
  const { container, fetchCalls } = await mountWorkbench(t, {
    fakeTimers: true,
    seed: { 'mycreator.works.v1': JSON.stringify([work]) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => {
        submissionsCalls += 1;
        return {
          ok: true,
          submissions: [{
            id: 's-saving',
            submission: {
              id: 's-saving', state: 'accepted', kind: 'image', model: 'image-01', createdAt: 1,
              task: { id: 't-saving', status: 'succeeded', artifacts: [{ url: 'https://example.com/saving.png', state: 'available', kind: 'image' }] },
              save: { status: 'saved', dir: '/tmp/out', files: [{ index: 0, path: '/tmp/out/saving.png' }] },
            },
          }],
        };
      },
    },
  });
  await flush();
  assert.ok(submissionsCalls >= 1, '任务已成功但保存中时仍继续轮询');
  assert.ok(fetchCalls.some((body) => body.action === 'submissions'));
  const tile = container.querySelector('.mc-tile');
  assert.equal([...tile.querySelectorAll('button')].some((button) => /保存到本地/.test(button.textContent)), false, '保存完成后隐藏按钮');
  assert.match(tile.textContent, /\/tmp\/out/);
});

test('手动保存成功后隐藏保存到本地按钮', async (t) => {
  const works = [{
    id: 'w-manual', submissionId: 's-manual', type: 'image', status: 'succeeded', prompt: '手动保存', model: 'image-01', createdAt: 1,
    artifacts: [{ url: 'https://example.com/manual.png', state: 'available', kind: 'image' }],
  }];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
      pick_output_directory: () => ({ ok: true, kind: 'native', path: '/tmp/manual-out', cancelled: false }),
      download: () => ({ ok: true, dir: '/tmp/manual-out', saved: [{ index: 0, path: '/tmp/manual-out/manual.png' }], revealed: true }),
    },
  });
  await flush();
  const tile = container.querySelector('.mc-tile');
  const btn = [...tile.querySelectorAll('button')].find((button) => /保存到本地/.test(button.textContent));
  assert.ok(btn, '未保存的作品显示保存按钮');
  await click(btn);
  await flush();
  assert.equal([...tile.querySelectorAll('button')].some((node) => /保存到本地/.test(node.textContent)), false, '手动保存成功后不再显示按钮');
  assert.match(tile.textContent, /已保存/);
});

test('自动保存开关关闭时全部作品都显示保存到本地按钮', async (t) => {
  const works = [
    {
      id: 'w-s1', submissionId: 's-1', type: 'image', status: 'succeeded', prompt: '曾经保存过', model: 'image-01', createdAt: 2,
      artifacts: [{ url: 'https://example.com/s1.png', state: 'available', kind: 'image' }],
      save: { status: 'saved', dir: '/tmp/out', files: [{ index: 0, path: '/tmp/out/s1.png' }] },
    },
    {
      id: 'w-s2', type: 'image', status: 'succeeded', prompt: '未保存', model: 'image-01', createdAt: 1,
      artifacts: [{ url: 'https://example.com/s2.png', state: 'available', kind: 'image' }],
    },
  ];
  const { container } = await mountWorkbench(t, {
    seed: { 'mycreator.works.v1': JSON.stringify(works) },
    handlers: {
      state: () => testState([testChannel('minimax')], { autoSaveEnabled: false, outputDir: '/tmp/out' }),
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
  await flush();
  for (const tile of container.querySelectorAll('.mc-tile')) {
    const btn = [...tile.querySelectorAll('button')].find((node) => /保存到本地/.test(node.textContent));
    assert.ok(btn, `开关关闭时作品「${tile.querySelector('.mc-tile-prompt').textContent}」显示保存按钮`);
    assert.equal(btn.disabled, false);
  }
});
