import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { build as bundleSource } from 'esbuild';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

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

async function loadClientHarness({ language = 'zh-CN', withLayout = true, withUiWorkspace = true, duplicateImage = false, duplicateOption = false, seed = {}, handlers = {}, innerWidth = 0, fakeTimers = false, matchMedia, theme } = {}) {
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

  for (const [key, value] of Object.entries(seed)) dom.window.localStorage.setItem(key, value);
  if (innerWidth) Object.defineProperty(dom.window, 'innerWidth', { value: innerWidth, configurable: true });
  if (matchMedia) dom.window.matchMedia = matchMedia;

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
        ? [{ id: 'MiniMax-Hailuo-2.3', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'video', parameters: { aspect_ratio: { enum: ['16:9', '9:16'] }, resolution: { enum: ['768P', '1080P'] }, duration: { enum: [6, 10] } } }]
        : [{ id: 'image-01', channelId: 'minimax', channelName: 'MiniMax', driver: 'minimax', type: 'image', parameters: { aspect_ratio: { enum: ['1:1', '16:9', '9:16'] }, resolution: { enum: ['1K', '2K'] } } }];
      if (duplicateImage && cat === 'image') models.push({ ...models[0], channelId: 'second', channelName: 'MiniMax Second' });
      if (duplicateOption && cat === 'image') models.push({ ...models[0] });
      return new Response(JSON.stringify({ ok: true, models }), { status: 200 });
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
    FileReader: dom.window.FileReader,
    fetch: dom.window.fetch,
    Response,
    Request,
    AbortController: dom.window.AbortController,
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
      if (name === 'theme') return theme;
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

test('Workbench renders 5 modes (image/video/inspiration/game/novel), uses custom JimengSelect (no native <select>), has no Agent drawer, and returns to chat', async (t) => {
  const h = await loadClientHarness({ seed: { [MODE_VISIBILITY_KEY]: JSON.stringify(ALL_MODES_VISIBILITY) } });
  t.after(() => h.dom.window.close());

  const main = h.registrations.find((r) => r.options.name === 'main');
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(main.Component, {}));
  });

  const modeButtons = [...container.querySelectorAll('.mc-mode-pill')];
  assert.equal(modeButtons.length, 5, 'only 5 creator modes (图片/视频/灵感/游戏/小说) must render');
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
  await act(async () => root.render(React.createElement(main.Component, sessionProps)));
  return { ...h, container };
}

test('默认展示图片、视频和灵感，外观开关缺省为关闭', async (t) => {
  const { container } = await mountWorkbench(t, { allModes: false });
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感']);
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  const dialog = container.querySelector('[role="dialog"]');
  assert.equal(dialog.querySelector('input[aria-label="显示游戏"]').checked, false);
  assert.equal(dialog.querySelector('input[aria-label="显示小说"]').checked, false);
});

test('损坏的模式偏好回退双关闭，已保存的隐藏模式回退图片', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: {
      [MODE_VISIBILITY_KEY]: '{broken',
      'mycreator.active_mode.v1': 'novel',
    },
  });
  await flush();
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感']);
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'image');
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
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感', '游戏']);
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
  assert.deepEqual([...reloaded.container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感', '游戏']);
  assert.equal(reloaded.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '游戏');

  await click(reloaded.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(reloaded.container.querySelector('[role="dialog"] input[aria-label="显示游戏"]'));
  await flush();
  assert.deepEqual([...reloaded.container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感']);
  assert.equal(reloaded.container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(reloaded.dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'image');
});

test('交接快照中的隐藏模式回退图片并保留工作区', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    allModes: false,
    seed: {
      'mycreator.handoff.v1': JSON.stringify({ mode: 'novel', workspace: '/tmp/hidden-novel', sessionId: 'session-hidden' }),
    },
  });
  await flush();
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'image');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_workspace.v1'), '/tmp/hidden-novel');
});

test('外部打开命令指向隐藏模式时回退图片', async (t) => {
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
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '图片');
  assert.equal(container.querySelector('.mc-workspace-bar'), null);
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'image');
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
      const select = dialog.querySelector('.mc-channel-card .mc-select-trigger');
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
  const select = dialog.querySelector('.mc-channel-card .mc-select-trigger');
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

test('Light appearance separates control outlines from decorative borders', async (t) => {
  const { container } = await mountWorkbench(t);
  const css = container.querySelector('style[data-plugin]').textContent;
  const light = css.match(/body:not\(\[data-ds-dark-theme\]\) \.mc-root:not\(\[data-mc-scheme\]\),\s*\.mc-root\[data-mc-scheme="light"\]\s*\{([^}]+)\}/)?.[1];
  assert.ok(light, 'automatic and manual light appearance must share the control palette');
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
  assert.match(css, /body\[data-ds-dark-theme\] \.mc-root:not\(\[data-mc-scheme\]\)/);
  assert.match(css, /body:not\(\[data-ds-dark-theme\]\) \.mc-root:not\(\[data-mc-scheme\]\)/);
  assert.match(css, /\.mc-root\[data-mc-scheme="light"\]/);
  assert.match(css, /\.mc-root\[data-mc-scheme="dark"\]/);
  assert.match(css, /\.mc-root\s*\{[^}]*color-scheme: light dark/);
  for (const name of ['bg', 'surface', 'popover-bg', 'text', 'muted', 'media-bg', 'stage-bg', 'editor-bg', 'mask', 'shadow-1', 'shadow-2', 'aurora-1', 'aurora-2', 'badge-bg', 'control-border', 'control-focus']) {
    const declarations = [...css.matchAll(new RegExp(`--mc-${name}:\\s*([^;]+);`, 'g'))].map((match) => match[1]);
    assert.ok(declarations.length >= 2, `${name} 应在深浅主题中定义`);
    for (const value of declarations) assert.match(value, /--dsw-alias-/, `${name} 必须引用 DSH token`);
  }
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
  assert.equal(dialog.querySelectorAll('.mc-toggle-check').length, 2);
  const input = dialog.querySelector('input[aria-label="显示游戏"]');
  await click(input);
  assert.equal(input.checked, true);
});

test('Appearance persists manual scheme and rejects invalid stored values', async (t) => {
  const dark = await mountWorkbench(t, { seed: { 'mycreator.appearance.v1': 'dark' } });
  assert.equal(dark.container.querySelector('.mc-root').getAttribute('data-mc-scheme'), 'dark');
  assert.equal(dark.container.querySelector('.mc-root').style.colorScheme, 'dark');
  assert.equal(dark.dom.window.localStorage.getItem('mycreator.appearance.v1'), 'dark');

  const invalid = await mountWorkbench(t, { seed: { 'mycreator.appearance.v1': 'invalid' } });
  assert.equal(invalid.container.querySelector('.mc-root').hasAttribute('data-mc-scheme'), false);
  await click(invalid.container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(invalid.container.querySelector('.mc-fieldset .mc-select-trigger[aria-label="外观"]'));
  const light = [...invalid.container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent === '浅色');
  await click(light);
  assert.equal(invalid.container.querySelector('.mc-root').getAttribute('data-mc-scheme'), 'light');
  assert.equal(invalid.dom.window.localStorage.getItem('mycreator.appearance.v1'), 'light');
});

test('Auto appearance follows media changes and removes listeners on unmount', async (t) => {
  let matches = true;
  let change;
  let removals = 0;
  const listener = () => { change = listener; };
  const matchMedia = () => ({
    get matches() { return matches; },
    addEventListener: (_type, fn) => { change = fn; },
    removeEventListener: () => { removals += 1; },
  });
  const h = await loadClientHarness({ matchMedia });
  t.after(() => h.dom.window.close());
  const container = h.dom.window.document.getElementById('mount');
  const root = createRoot(container);
  t.after(async () => { await act(async () => root.unmount()); });
  const main = h.registrations.find((r) => r.options.name === 'main');
  await act(async () => root.render(React.createElement(main.Component, {})));
  assert.equal(container.querySelector('.mc-root').hasAttribute('data-mc-scheme'), false);
  assert.equal(container.querySelector('.mc-root').style.colorScheme, 'dark');
  assert.equal(typeof change, 'function');
  matches = false;
  await act(async () => change({ matches }));
  assert.equal(container.querySelector('.mc-root').style.colorScheme, 'light');
  await act(async () => root.unmount());
  assert.equal(removals, 1);
  h.dom.window.close();
});

test('Selector popover escapes backdrop-filter ancestors', async (t) => {
  const { container } = await mountWorkbench(t);
  await click(container.querySelector('.mc-composer-bar [aria-label="清晰度"]'));
  const popover = container.querySelector('.mc-popover');
  assert.ok(popover);
  assert.equal(container.querySelector('.mc-composer').contains(popover), false, 'composer must not be the containing block');
  assert.ok(container.querySelector('.mc-root').contains(popover), 'popover stays inside the theme root');

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(container.querySelector('.mc-channel-card .mc-select-trigger'));
  const modal = container.querySelector('[role="dialog"]');
  const settingsPopover = container.querySelector('.mc-popover');
  assert.equal(modal.contains(settingsPopover), false, 'modal must not clip the popover');
  assert.ok(container.querySelector('.mc-root').contains(settingsPopover));
});

test('A non-searchable selector confirms the keyboard-highlighted option', async (t) => {
  const { container, dom } = await mountWorkbench(t);
  await click(container.querySelectorAll('.mc-mode-pill')[1]);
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

  await click(container.querySelectorAll('.mc-mode-pill')[1]);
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
  await click(dialog.querySelector('.mc-channel-card .mc-select-trigger'));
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
  await click(container.querySelectorAll('.mc-mode-pill')[1]);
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
  await click(container.querySelectorAll('.mc-mode-pill')[1]);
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

test('Media draft resets model and parameters when the selected model disappears', async (t) => {
  const first = { id: 'image-01', channelId: 'minimax', driver: 'minimax', type: 'image', parameters: { resolution: { enum: ['1K', '2K'], default: '2K' } } };
  const alternate = { ...first, id: 'image-alternate', parameters: { resolution: { enum: ['4K'], default: '4K' } } };
  let available = [first, alternate];
  let currentState = {
    ok: true, configured: true, canEditConfig: false, defaultWorkspace: '', imageModel: 'image-01', videoModel: '',
    channels: [{ id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimax.io', configured: true, enabled: true, verified: true }],
  };
  const { container } = await mountWorkbench(t, {
    handlers: {
      state: () => currentState,
      models: (body) => ({ ok: true, models: body.category === 'image' ? available : [] }),
      config: () => {
        available = [first];
        currentState = { ...currentState, imageModel: 'image-01' };
        return currentState;
      },
    },
  });
  const modelSelect = container.querySelector('.mc-composer-bar [aria-label="模型"]');
  await click(modelSelect);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('image-alternate')));
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="清晰度"] .mc-select-value').textContent, '4K');
  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click([...container.querySelectorAll('[role="dialog"] button')].find((node) => node.textContent === '保存'));
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="模型"] .mc-select-value').textContent, 'image-01');
  assert.equal(container.querySelector('.mc-composer-bar [aria-label="清晰度"] .mc-select-value').textContent, '2K');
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
  assert.match(css, /\.mc-grid\s*\{[^}]*margin:\s*0 auto/, '整组作品卡必须居中');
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

  const del = [...container.querySelectorAll('.mc-tile-actions .mc-btn')].find((b) => b.textContent?.includes('删除'));
  assert.ok(del, '应存在删除按钮');
  await click(del);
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
  const { container, fetchCalls } = await mountWorkbench(t, {
    seed: { 'mycreator.active_mode.v1': 'novel', 'mycreator.active_workspace.v1': '/tmp/novel' },
    handlers: {
      workspace_scan: () => ({
        ok: true,
        files: [
          { path: '正文/第1章.md', name: '第1章.md', view: 'body', ext: '.md', words: 120, size: 2048 },
          { path: '正文/第2章.md', name: '第2章.md', view: 'body', ext: '.md', words: 90, size: 1536 },
        ],
        summary: { fileCount: 2, totalWords: 210 },
      }),
      workspace_read: (body) => ({ ok: true, content: `# ${body.path}\n\n正文内容` }),
    },
  });
  await flush();
  const scans = () => fetchCalls.filter((body) => body.action === 'workspace_scan').length;
  const before = scans();
  assert.ok(before >= 1, '进入小说模式应完成一次扫描');
  const fileButtons = [...container.querySelectorAll('.mc-file-btn')];
  assert.equal(fileButtons.length, 2);
  await click(fileButtons[1]);
  await flush();
  assert.equal(scans(), before, '打开章节不得触发重新扫描（P1）');
});

/* ===== 阶段 2.9 视觉体系测试 T1–T6 ===== */

function cssBlocks(css) {
  const dark = css.match(/\.mc-root\[data-mc-scheme="dark"\]\s*\{([^}]+)\}/)?.[1] || '';
  const light = css.match(/body:not\(\[data-ds-dark-theme\]\)[^{]*\{([^}]+)\}/)?.[1] || '';
  const base = css.match(/\n\.mc-root\s*\{([^}]+)\}/)?.[1] || '';
  return { dark, light, base };
}

test('T1 控件边框与焦点色在深浅两色都显式定义', async (t) => {
  const { container } = await mountWorkbench(t);
  const { dark, light, base } = cssBlocks(container.querySelector('style[data-plugin]').textContent);
  for (const name of ['--mc-control-border', '--mc-control-focus']) {
    assert.match(base, new RegExp(`${name}:`), `默认块缺少 ${name}`);
    assert.match(dark, new RegExp(`${name}:`), `深色块缺少 ${name}`);
    assert.match(light, new RegExp(`${name}:`), `浅色块缺少 ${name}`);
  }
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

const NOVEL_SEED = { 'mycreator.active_mode.v1': 'novel', 'mycreator.active_workspace.v1': '/tmp/novel' };
const GAME_SEED = { 'mycreator.active_mode.v1': 'game', 'mycreator.active_workspace.v1': '/tmp/game' };

const chapter = (n, words = 100) => ({
  path: `正文/第${n}章.md`,
  name: `第${n}章.md`,
  view: 'body',
  ext: '.md',
  words,
  size: 2048,
});

const novelScan = (files) => ({
  ok: true,
  exists: true,
  files,
  summary: { fileCount: files.length, totalWords: files.reduce((sum, f) => sum + (f.words || 0), 0), gameCount: 0 },
});

const btnByText = (container, text) => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const dialogAction = (container, key) => container.querySelector(`[data-mc-action="${key}"]`);
const editorOf = (container) => container.querySelector('.mc-editor');

test('T17 小说：打开章节不重扫，未保存内容不被静默覆盖（P1）', async (t) => {
  const reads = [];
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => novelScan([chapter(1), chapter(2)]),
      workspace_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}\n磁盘内容` }; },
    },
  });
  await flush();

  const scans = () => fetchCalls.filter((body) => body.action === 'workspace_scan').length;
  assert.equal(scans(), 1, '进入小说模式只扫描一次');

  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '未保存的正文修改'); });
  assert.equal(btnByText(container, '保存修改').disabled, false, '有修改时保存按钮可用');

  const files = [...container.querySelectorAll('.mc-file-btn')];
  await click(files[1]);
  await flush();

  assert.ok(container.querySelector('.mc-modal'), '存在未保存修改时必须先询问');
  assert.equal(reads.filter((p) => p === '正文/第2章.md').length, 0, '询问期间不得读取目标章节');
  assert.equal(scans(), 1, '打开章节不得触发重新扫描（P1）');
  assert.equal(editorOf(container).value, '未保存的正文修改', '未保存内容不得被磁盘内容静默覆盖');
});

test('T18 小说：切章节/切工作区/切模式/关闭前必须先处理未保存修改（P2）', async (t) => {
  const { container, dom, fetchCalls, layoutCalls } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => novelScan([chapter(1), chapter(2)]),
      workspace_read: () => ({ ok: true, content: '正文' }),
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

  await act(async () => { setInputValue(dom, container.querySelector('.mc-workspace-bar .mc-input'), '/tmp/other'); });
  await click(btnByText(container, '切换工作区'));
  await flush();
  assert.ok(container.querySelector('.mc-modal'), '切换工作区前必须询问');
  await click(dialogAction(container, 'cancel'));
  await flush();
  assert.equal(fetchCalls.some((b) => b.action === 'workspace_scan' && b.workspace === '/tmp/other'), false, '取消后不得切换工作区');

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
});

test('T19 小说：代次守卫，连续打开只有最后一次生效，切工作区丢弃旧响应（P3）', async (t) => {
  const pending = new Map();
  const { container, dom, fetchCalls } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: (body) => (body.workspace === '/tmp/other'
        ? novelScan([chapter(9, 10)])
        : novelScan([chapter(1), chapter(2), chapter(3)])),
      workspace_read: (body) => {
        if (body.workspace === '/tmp/other') return { ok: true, content: '# 第9章' };
        if (body.path === '正文/第1章.md') return { ok: true, content: '# 第1章 磁盘' };
        return new Promise((resolve) => { pending.set(body.path, resolve); });
      },
    },
  });
  await flush();
  await click(btnByText(container, '写作编辑'));

  const files = [...container.querySelectorAll('.mc-file-btn')];
  await click(files[1]);
  await click(files[2]);
  await act(async () => { pending.get('正文/第3章.md')({ ok: true, content: '第三章内容' }); });
  await flush();
  assert.equal(editorOf(container).value, '第三章内容', '最后一次点击的章节生效');

  await act(async () => { pending.get('正文/第2章.md')({ ok: true, content: '第二章内容' }); });
  await flush();
  assert.equal(editorOf(container).value, '第三章内容', '先返回的响应不得覆盖后一次');

  await click(files[1]);
  await act(async () => { setInputValue(dom, container.querySelector('.mc-workspace-bar .mc-input'), '/tmp/other'); });
  await click(btnByText(container, '切换工作区'));
  await flush();
  assert.ok(fetchCalls.some((b) => b.action === 'workspace_scan' && b.workspace === '/tmp/other'), '新工作区必须重新扫描');

  await act(async () => { pending.get('正文/第2章.md')?.({ ok: true, content: '过期内容' }); });
  await flush();
  assert.equal(container.textContent.includes('过期内容'), false, '切工作区后的旧响应必须被丢弃');
});

test('T20 小说：保存冲突三选，且无冲突时直接保存（P4）', async (t) => {
  let disk = '磁盘原文';
  const writes = [];
  const { container, dom } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => novelScan([chapter(1)]),
      workspace_read: () => ({ ok: true, content: disk }),
      workspace_write: (body) => {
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

  const fixButton = btnByText(container, '让 DeepSeek 修复');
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
  const active = restored.container.querySelector('.mc-btn.compact.active');
  assert.ok(active && active.textContent.includes('竖屏'), '重新进入必须恢复上次的视口预设');
});

test('P2 回归：草稿按「工作区+文件」键自动保存并提供恢复入口', async (t) => {
  const handlers = {
    workspace_scan: () => novelScan([chapter(1)]),
    workspace_read: () => ({ ok: true, content: '磁盘正文' }),
  };
  const first = await mountWorkbench(t, { fakeTimers: true, seed: NOVEL_SEED, handlers });
  await flush();
  await click(btnByText(first.container, '写作编辑'));
  await act(async () => { setInputValue(first.dom, editorOf(first.container), '草稿正文'); });
  await act(async () => { await first.runNextTimer((s) => s.ms === 400); });

  const key = 'mycreator.novel.draft.v1:/tmp/novel:正文/第1章.md';
  const raw = first.dom.window.localStorage.getItem(key);
  assert.ok(raw, '草稿必须写入以工作区与文件为键的本地存储');
  assert.equal(JSON.parse(raw).content, '草稿正文');

  const second = await mountWorkbench(t, { seed: { ...NOVEL_SEED, [key]: raw }, handlers });
  await flush();
  assert.ok(second.container.querySelector('.mc-modal'), '重新打开同一文件时必须提示存在本地草稿');
  await click(dialogAction(second.container, 'restore'));
  await flush();
  await click(btnByText(second.container, '写作编辑'));
  assert.equal(editorOf(second.container).value, '草稿正文', '恢复后编辑器载入草稿');
  assert.equal(btnByText(second.container, '保存修改').disabled, false, '恢复的草稿视为未保存修改');
});

test('P5 回归：章节自然序、首末章禁用与统计口径同源', async (t) => {
  const reads = [];
  const files = [
    { path: '正文/第1章.md', name: '第1章.md', view: 'body', ext: '.md', words: 100, size: 1024 },
    { path: '正文/第10章.md', name: '第10章.md', view: 'body', ext: '.md', words: 300, size: 3072 },
    { path: '正文/第2章.md', name: '第2章.md', view: 'body', ext: '.md', words: 200, size: 2048 },
    { path: '素材/封面.png', name: '封面.png', view: 'other', ext: '.png', size: 900000 },
  ];
  const { container } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => ({ ok: true, exists: true, files, summary: { fileCount: 4, totalWords: 600, gameCount: 0 } }),
      workspace_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}` }; },
    },
  });
  await flush();

  const chapterNames = [...container.querySelectorAll('.mc-file-btn .mc-ellipsis')]
    .map((n) => n.textContent)
    .filter((name) => name.endsWith('章.md'));
  assert.deepEqual(chapterNames, ['第1章.md', '第2章.md', '第10章.md'], '章节必须按自然序排列');

  assert.match(container.querySelector('.mc-workbench-bar').textContent, /全书字数\s*600/, '全书字数来自同一次扫描');
  assert.match(container.querySelector('.mc-notice.info').textContent, /1 个文件未计入字数/, '必须提示统计口径');

  const prev = btnByText(container, '上一章');
  const next = btnByText(container, '下一章');
  assert.equal(prev.disabled, true, '首章禁用上一章');
  assert.equal(next.disabled, false, '首章可点下一章');

  await click(next);
  await flush();
  assert.equal(reads.at(-1), '正文/第2章.md', '下一章按自然序前进');
  await click(next);
  await flush();
  assert.equal(reads.at(-1), '正文/第10章.md', '第2章之后是第10章');
  assert.equal(next.disabled, true, '末章禁用下一章');
  assert.equal(prev.disabled, false, '末章可点上一章');
});


/* ===== 阶段 5.9 对话交接测试 T23–T25 ===== */

test('T23 返回对话：优先恢复 handoff，持久化后切主区；布局不可用时可见失败', async (t) => {
  const handoff = { mode: 'novel', workspace: '/tmp/handoff-novel', sessionId: 'session-novel', savedAt: 1 };
  const restored = await mountWorkbench(t, {
    seed: {
      'mycreator.handoff.v1': JSON.stringify(handoff),
      'mycreator.active_mode.v1': 'image',
      'mycreator.active_workspace.v1': '/tmp/stale',
    },
    handlers: { workspace_scan: () => novelScan([chapter(1)]) },
  });
  await flush();
  assert.equal([...restored.container.querySelectorAll('.mc-mode-pill')].find((node) => node.textContent === '小说').getAttribute('aria-pressed'), 'true');
  assert.equal(restored.container.querySelector('.mc-workspace-bar .mc-input').value, '/tmp/handoff-novel');
  await click(btnByText(restored.container, '返回对话'));
  await flush();
  assert.deepEqual(restored.layoutCalls, [null]);
  const saved = JSON.parse(restored.dom.window.localStorage.getItem('mycreator.handoff.v1'));
  assert.equal(saved.mode, 'novel');
  assert.equal(saved.workspace, '/tmp/handoff-novel');
  assert.equal(saved.sessionId, 'session-novel');
  assert.match(restored.container.querySelector('.mc-banner').textContent, /未找到该工作区的会话/);

  const unavailable = await mountWorkbench(t, {
    withLayout: false,
    seed: { 'mycreator.handoff.v1': JSON.stringify({ ...handoff, mode: 'game' }) },
  });
  await flush();
  await click(btnByText(unavailable.container, '返回对话'));
  await flush();
  assert.deepEqual(unavailable.layoutCalls, []);
  assert.match(unavailable.container.querySelector('.mc-banner').textContent, /未挂载 layout/);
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
  await click(btnByText(mounted.container, 'DeepSeek 润色'));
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

  await click(btnByText(mounted.container, 'DeepSeek 润色'));
  await flush();
  modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(modal.querySelector('.mc-session-cancel'));
  await flush();
  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  assert.equal(sessionCalls().length, 0);

  await click(btnByText(mounted.container, 'DeepSeek 润色'));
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
  const veil = mounted.container.querySelector('.mc-ai-input .mc-ai-veil');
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
  const mounted = await mountWorkbench(t, {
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
  const file = new mounted.dom.window.File(
    [new mounted.dom.window.Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    'upload.png',
    { type: 'image/png' },
  );
  Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
  await act(async () => { fileInput.dispatchEvent(new mounted.dom.window.Event('change', { bubbles: true })); });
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
  await click(btnByText(mounted.container, 'DeepSeek 润色'));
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
  await click(btnByText(mounted.container, 'DeepSeek 润色'));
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
  await click(btnByText(mounted.container, 'DeepSeek 润色'));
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
  const polishButton = btnByText(mounted.container, 'DeepSeek 润色');
  assert.ok(polishButton);
  assert.equal(polishButton.disabled, true, 'AI 等待期间发起按钮必须禁用');
  assert.equal(polishButton.getAttribute('aria-disabled'), 'true');
  assert.equal(polishButton.getAttribute('aria-busy'), null, '发起按钮不得显示 loading 状态');
  assert.equal(polishButton.querySelector('.mc-spinner'), null);
  const generateButton = mounted.container.querySelector('.mc-send-circle');
  assert.ok(generateButton);
  assert.equal(generateButton.disabled, true, 'AI 等待期间立即生成必须置灰不可点击');
  assert.match(generateButton.textContent, /立即生成/);
  const promptHost = textarea.closest('.mc-ai-input');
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
  assert.equal(btnByText(mounted.container, 'DeepSeek 润色').getAttribute('aria-busy'), null);
  assert.equal(btnByText(mounted.container, 'AI 处理中'), undefined);
  assert.equal(btnByText(mounted.container, 'DeepSeek 润色').disabled, false);
  assert.equal(mounted.container.querySelector('.mc-send-circle').disabled, false);
});

test('媒体生成进行期间禁用 DeepSeek 润色入口，生成结束后恢复', async (t) => {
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
  assert.equal(btnByText(mounted.container, 'DeepSeek 润色').disabled, false);
  await click(mounted.container.querySelector('.mc-send-circle'));
  await flush();

  assert.ok(generateRequest, '应立即发起生成请求');
  const polish = btnByText(mounted.container, 'DeepSeek 润色');
  assert.equal(polish.disabled, true, '媒体生成期间必须禁用 DeepSeek 润色入口');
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
  assert.equal(btnByText(mounted.container, 'DeepSeek 润色').disabled, false, '生成结束后恢复 AI 入口');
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
  assert.match(notice.textContent, /等待 AI 回复超时/);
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
  const upgrade = btnByText(mounted.container, '让 DeepSeek 升级玩法与美术');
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

test('图片选择器空作品时仍可添加本地图片，候选不自动选中且不进入作品库', async (t) => {
  const { container, dom } = await mountWorkbench(t, {
    handlers: {
      chat_works: () => ({ ok: true, submissions: [] }),
      submissions: () => ({ ok: true, submissions: [] }),
    },
  });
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

  const invalid = new dom.window.File(['not image'], 'notes.txt', { type: 'text/plain' });
  await chooseImageFiles(dom, input, [invalid]);
  await flush();
  assert.match(dialog.querySelector('.mc-notice.error').textContent, /仅支持上传图片格式/);
  assert.equal(dialog.querySelector('.mc-image-picker-card[data-source="local"]'), null);
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '非法图片不得修改草稿');

  const oversized = { name: 'huge.png', type: 'image/png', size: 2 * 1024 * 1024 + 1 };
  const valid = new dom.window.File(
    [new dom.window.Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    'upload.png',
    { type: 'image/png' },
  );
  await chooseImageFiles(dom, input, [oversized, valid]);
  for (let waited = 0; waited < 20 && !dialog.querySelector('.mc-image-picker-card[data-source="local"]'); waited += 1) {
    await flush();
  }
  const localCard = dialog.querySelector('.mc-image-picker-card[data-source="local"]');
  assert.ok(localCard, '合法本地图片应成为候选');
  assert.match(localCard.querySelector('.mc-image-picker-prompt').textContent, /upload\.png/);
  assert.match(dialog.querySelector('.mc-notice.error').textContent, /单张参考图请小于 2 MiB/);
  assert.equal(dialog.querySelectorAll('.mc-image-picker-card[data-source="local"]').length, 1, '超限文件不得新增候选');
  assert.equal(localCard.getAttribute('aria-pressed'), 'false', '本地候选不得自动选中');
  assert.equal(confirm.disabled, true);
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled').length, 0, '确认前不得写入草稿');
  await click(localCard);
  await click(confirm);
  await flush();
  assert.equal(container.querySelectorAll('.mc-ref-slot.filled[data-slot-role="reference"]').length, 1);
  assert.equal(JSON.parse(dom.window.localStorage.getItem('mycreator.works.v1') || '[]').length, 0, '本地图片不得写入作品库');

  await click(container.querySelector('.mc-ref-add[data-slot-role="reference"]'));
  const reopened = container.querySelector('.mc-image-picker');
  assert.equal(reopened.querySelector('.mc-image-picker-card[data-source="local"]'), null, '重新打开不保留上次本地候选');
  assert.match(reopened.querySelector('.mc-image-picker-empty').textContent, /暂无可选图片作品/);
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

test('空游戏工作区可勾选图片和视频并选择会话交给 DeepSeek 创建，项目进入我的作品卡片', async (t) => {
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
  await click(btnByText(dialog, 'DeepSeek 创建游戏'));
  await flush();

  assert.equal(importRequest.assets.length, 2, '两项素材都必须提交导入');
  assert.deepEqual(importRequest.assets.map((asset) => asset.artifactIndex), [0, 0]);
  assert.equal(agentRequest, undefined, '会话确认前不得自动投递');
  assert.ok(container.querySelector('.mc-create-modal'), '等待会话选择时游戏新建弹窗必须保持打开');
  const agentCreateButton = btnByText(dialog, 'DeepSeek 创建游戏');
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
  assert.match(gameModal.querySelector('.mc-lightbox-actions').textContent, /让 DeepSeek 升级玩法与美术/);
  assert.match(gameModal.querySelector('.mc-lightbox-actions').textContent, /导出 HTML/);
  await click(btnByText(gameModal, '让 DeepSeek 升级玩法与美术'));
  await flush();
  const upgradeModal = game.container.querySelector('.mc-session-modal');
  assert.ok(upgradeModal, '升级入口必须打开会话选择弹窗');
  assert.equal(game.fetchCalls.some((body) => ['session_create', 'session_prompt'].includes(body.action)), false, '未确认前不得发送升级提示词');
  await click(upgradeModal.querySelector('.mc-session-cancel'));
  await flush();

  const reads = [];
  const novel = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => novelScan([chapter(1), chapter(2)]),
      workspace_read: (body) => { reads.push(body.path); return { ok: true, content: `# ${body.path}` }; },
    },
  });
  await flush();
  const novelCards = novel.container.querySelectorAll('.mc-project-card.novel');
  assert.equal(novelCards.length, 2, '正文章节必须呈现为我的作品卡片');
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
  const fixButton = btnByText(mounted.container, '让 DeepSeek 修复');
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
  const detailsUpgrade = btnByText(details, '让 DeepSeek 升级玩法与美术');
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
  const mainUpgrade = btnByText(mounted.container, '让 DeepSeek 升级玩法与美术');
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
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-action-green\), var\(--mc-action-blue\)\)/);
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*color:\s*var\(--mc-on-accent\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-action-green\), var\(--mc-action-blue\)\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*color:\s*var\(--mc-on-accent\)/);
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
    await click(mounted.container.querySelectorAll('.mc-mode-pill')[1]);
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

  await click(container.querySelectorAll('.mc-mode-pill')[1]);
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


test('JSON 游戏模板优先展示并自动填充作品名、项目名和 DeepSeek 提示词', async (t) => {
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
  const create = btnByText(dialog, 'DeepSeek 创建游戏');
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
  await click(btnByText(dialog, 'DeepSeek 创建游戏'));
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

test('小说 AI 续写入口先打开会话选择弹窗，确认后投递提示词', async (t) => {
  const prompts = [];
  const { container, fetchCalls } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    sessionRows: [{ id: 'novel-session', title: 'Novel Session', cwd: '/tmp/novel' }],
    handlers: {
      workspace_scan: () => novelScan([chapter(1)]),
      workspace_read: () => ({ ok: true, content: '# 第一章\n夜色沉沉' }),
      session_prompt: (body) => {
        prompts.push(body);
        return { ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 77 };
      },
      session_wait: aiWaitReply('续写结果'),
    },
  });
  await flush();
  const fileButton = container.querySelector('.mc-file-btn');
  assert.ok(fileButton, '小说正文应出现在文件列表中');
  await click(fileButton);
  await flush();
  const aiButton = btnByText(container, '让 DeepSeek 续写/审校');
  assert.ok(aiButton, '打开章节后应提供小说 AI 入口');
  await click(aiButton);
  await flush();

  const modal = container.querySelector('.mc-session-modal');
  assert.ok(modal, '小说 AI 入口必须打开会话选择弹窗');
  assert.equal(fetchCalls.some((body) => body.action === 'session_prompt'), false, '未确认前不得投递');
  await click(btnByText(modal, 'Novel Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].sessionId, 'novel-session');
  assert.match(prompts[0].prompt, /请基于以下工作区与文件协助续写或润色/);
  assert.match(prompts[0].prompt, /\/tmp\/novel \/ 正文\/第1章\.md/);
  assert.match(prompts[0].prompt, /夜色沉沉/);
  assert.equal(prompts[0].prompt.includes('最后只需要给出润色提示词'), false, '小说动作不得附加媒体润色输出约束');
  await click(btnByText(container, '写作编辑'));
  assert.equal(editorOf(container).value, '# 第一章\n夜色沉沉续写结果');
});

test('小说 AI 等待期间在章节内容区显示遮罩，完成后在光标处插入并标记未保存', async (t) => {
  let finishWait;
  const mounted = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    sessionRows: [{ id: 'novel-session', title: 'Novel Session', cwd: '/tmp/novel' }],
    handlers: {
      workspace_scan: () => novelScan([chapter(1)]),
      workspace_read: () => ({ ok: true, content: '前面后面' }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 42 }),
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
    },
  });
  await flush();
  await click(mounted.container.querySelector('.mc-file-btn'));
  await flush();
  await click(btnByText(mounted.container, '写作编辑'));
  await flush();
  const editor = editorOf(mounted.container);
  assert.equal(editor.value, '前面后面');
  await act(async () => { editor.focus(); editor.setSelectionRange(2, 2); });
  await click(btnByText(mounted.container, '让 DeepSeek 续写/审校'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(btnByText(modal, 'Novel Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();

  assert.equal(mounted.container.querySelector('.mc-session-modal'), null);
  const novelAiButton = btnByText(mounted.container, '让 DeepSeek 续写/审校');
  assert.ok(novelAiButton);
  assert.equal(novelAiButton.disabled, true, 'AI 等待期间小说发起按钮必须禁用');
  assert.equal(novelAiButton.getAttribute('aria-busy'), null, '小说 AI 发起按钮不得显示 loading 状态');
  assert.equal(novelAiButton.querySelector('.mc-spinner'), null);
  const paneVeil = mounted.container.querySelector('.mc-ai-host.fill .mc-ai-veil');
  assert.ok(paneVeil, '小说 AI 等待期间必须用遮罩覆盖章节内容区');
  assert.match(paneVeil.textContent, /正在等待「Novel Session」回复/);
  assert.equal(editorOf(mounted.container).readOnly, true);
  await click(btnByText(paneVeil, '打开 DeepSeek 对话'));
  assert.deepEqual(mounted.openSessionCalls, ['novel-session'], '章节遮罩按钮必须跳到目标小说会话');
  assert.equal(editorOf(mounted.container).value, '前面后面');
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'novel-session', text: '【续写片段】' });
  });
  await flush();

  assert.equal(editorOf(mounted.container).value, '前面【续写片段】后面');
  assert.equal(mounted.container.querySelector('.mc-ai-veil'), null, '等待完成后移除章节遮罩');
  assert.equal(editorOf(mounted.container).readOnly, false);
  assert.equal(btnByText(mounted.container, '保存修改').disabled, false, '插入后应标记未保存');
});

test('小说保存进行期间禁用 AI 续写/审校入口，保存完成后恢复', async (t) => {
  let finishWrite;
  let writeRequest;
  const { container, dom } = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    handlers: {
      workspace_scan: () => novelScan([chapter(1)]),
      workspace_read: () => ({ ok: true, content: '原始正文' }),
      workspace_write: (body, init) => {
        writeRequest = body;
        const pending = pendingResponse(init);
        finishWrite = pending.resolve;
        return pending.promise;
      },
    },
  });
  await flush();
  await click(btnByText(container, '写作编辑'));
  await act(async () => { setInputValue(dom, editorOf(container), '已修改正文'); });
  assert.equal(btnByText(container, '让 DeepSeek 续写/审校').disabled, false);
  await click(btnByText(container, '保存修改'));
  await flush();

  assert.ok(writeRequest, '应已进入保存请求');
  const aiButton = btnByText(container, '让 DeepSeek 续写/审校');
  assert.equal(aiButton.disabled, true, '保存期间必须禁用 AI 入口');
  await click(aiButton);
  assert.equal(container.querySelector('.mc-session-modal'), null);
  await act(async () => {
    finishWrite({ ok: true, path: writeRequest.path, bytes: writeRequest.content.length });
  });
  await flush();
  assert.equal(btnByText(container, '让 DeepSeek 续写/审校').disabled, false, '保存结束后恢复 AI 入口');
});

test('小说 AI 等待期间切换章节不写入新章节并提示未写入', async (t) => {
  let finishWait;
  const mounted = await mountWorkbench(t, {
    seed: NOVEL_SEED,
    sessionRows: [{ id: 'novel-session', title: 'Novel Session', cwd: '/tmp/novel' }],
    handlers: {
      workspace_scan: () => novelScan([chapter(1), chapter(2)]),
      workspace_read: (body) => ({ ok: true, content: body.path === '正文/第2章.md' ? '第二章正文' : '第一章正文' }),
      session_prompt: (body) => ({ ok: true, accepted: true, sessionId: body.sessionId, requestId: body.requestId, beforeSeq: 51 }),
      session_wait: (_body, init) => {
        const pending = pendingResponse(init);
        finishWait = pending.resolve;
        return pending.promise;
      },
    },
  });
  await flush();
  await click(mounted.container.querySelectorAll('.mc-file-btn')[0]);
  await flush();
  await click(btnByText(mounted.container, '让 DeepSeek 续写/审校'));
  await flush();
  const modal = mounted.container.querySelector('.mc-session-modal');
  assert.ok(modal);
  await click(btnByText(modal, 'Novel Session'));
  await click(modal.querySelector('.mc-session-confirm'));
  await flush();
  assert.ok(finishWait, '等待请求应已发出');
  await click(mounted.container.querySelectorAll('.mc-file-btn')[1]);
  await flush();
  await act(async () => {
    finishWait({ ok: true, completed: true, reason: 'idle', sessionId: 'novel-session', text: '不应写入新章节' });
  });
  await flush();

  assert.match(mounted.container.querySelector('.mc-toast').textContent, /AI 结果未写入/);
  await click(btnByText(mounted.container, '写作编辑'));
  assert.equal(editorOf(mounted.container).value, '第二章正文');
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
  assert.equal(badges.every((badge) => badge.textContent.trim() === ''), true, '作品卡片右上角只保留状态粗点，不得再显示图片/视频文字');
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

  await click(container.querySelectorAll('.mc-mode-pill')[1]);
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 2, '视频模式只显示两条视频');
  assert.match(container.querySelector('.mc-gallery-head h2').textContent, /我的作品 \(2\)/);
  assert.equal([...container.querySelectorAll('.mc-tile .mc-work-badge')].every((badge) => badge.textContent.trim() === ''), true, '视频作品卡片同样只保留状态粗点');
  await click(btnByText(container, '清理已完成'));
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 1, '视频已完成被清理，生成中视频保留');
  assert.match(container.querySelector('.mc-tile-prompt').textContent, /生成中视频/);

  await click(container.querySelectorAll('.mc-mode-pill')[0]);
  await flush();
  assert.equal(container.querySelectorAll('.mc-tile').length, 2, '视频清理不得删除任何图片作品');
  assert.equal(JSON.parse(dom.window.localStorage.getItem('mycreator.works.v1')).length >= 3, true);
  const { createConsoleLocale } = await import(pathToFileURL(new URL('../src/client/i18n.ts', import.meta.url).pathname).href);
  assert.equal(createConsoleLocale().ZH.panelLabel, '创作控制台');
});


test('图片与视频瀑布流按可用宽度动态减列并以实际列宽居中', async (t) => {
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
    [1200, 4, 1082],
    [900, 3, 808],
    [700, 2, 534],
    [400, 1, 260],
  ];
  for (const [width, columns, gridWidth] of cases) {
    Object.defineProperty(dom.window, 'innerWidth', { value: width, configurable: true });
    await act(async () => { dom.window.dispatchEvent(new dom.window.Event('resize')); });
    await flush();
    assert.equal(container.querySelectorAll('.mc-waterfall-column').length, columns, `${width}px 应显示 ${columns} 列`);
    assert.equal(grid.style.gridTemplateColumns, `repeat(${columns}, minmax(0, 1fr))`);
    assert.equal(grid.style.width, `${gridWidth}px`, '整组宽度必须等于卡片与间距的累计宽度');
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

  await click(container.querySelectorAll('.mc-mode-pill')[1]);
  await flush();
  const videoIdeas = [...container.querySelectorAll('.mc-ideas .mc-idea')].map((node) => node.textContent);
  assert.equal(videoIdeas.length, 6);
  assert.notDeepEqual(videoIdeas, imageIdeas);
  assert.equal(videoIdeas.some((idea) => /镜头|运镜|推近|环绕|航拍/.test(idea)), true);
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
  const select = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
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

  const service = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
  await click(service);
  await click([...container.querySelectorAll('.mc-popover-item')].find((node) => node.textContent.includes('Vidu')));
  assert.equal(dialog.querySelector('[role="tab"][aria-selected="true"]').textContent, 'MiniMax Global');
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'image-01-live');
  assert.equal(dialog.querySelector('[aria-label="默认视频模型"] .mc-select-value').textContent, 'MiniMax-H3');

  await click(tabs().find((node) => node.textContent === '秘塔 AI（Metaso）'));
  assert.equal(dialog.querySelector('[aria-label="默认图片模型"] .mc-select-value').textContent, 'MiniMax-H3-Image');
  assert.equal(dialog.querySelector('[aria-label="默认视频模型"] .mc-select-value').textContent, 'MiniMax-H3');

  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存'));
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
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存'));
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
  const service = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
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
  const service = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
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
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === '保存'));
  await flush();
  assert.ok(saved);
  const legacy = saved.patch.channels.find((channel) => channel.id === 'legacy-custom');
  assert.equal(legacy.enabled, true, '保存预置服务商不得禁用遗留自定义渠道');
  assert.equal(legacy.apiKey, '', 'Client 不得回传或清空既有密钥');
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
  assert.equal(dialog.querySelectorAll('input[type="checkbox"]').length, 2, '外观区提供游戏和小说两个独立开关');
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
  assert.match(css, /--mc-button-bg-hover:\s*var\(--dsw-alias-bg-layer-1, #ffffff\)/);
  assert.match(css, /--mc-button-text:\s*var\(--dsw-alias-label-primary, #0f172a\)/);
  assert.match(css, /--mc-button-border:\s*var\(--dsw-alias-border-l2, #d1d5db\)/);
  assert.match(css, /\.mc-btn\s*\{[^}]*border:\s*1px solid var\(--mc-button-border\)[^}]*background:\s*var\(--mc-button-bg\)[^}]*color:\s*var\(--mc-button-text\)/);
  assert.match(css, /\.mc-btn:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--mc-button-bg-hover\)[^}]*color:\s*var\(--mc-button-text-hover\)[^}]*border-color:\s*var\(--mc-button-border\)/);
  assert.match(css, /\.mc-btn\.primary\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-action-green\), var\(--mc-action-blue\)\)[^}]*color:\s*var\(--mc-on-accent\)/);
  assert.match(css, /\.mc-btn\.primary:hover:not\(:disabled\)\s*\{[^}]*background:\s*linear-gradient[^}]*color:\s*var\(--mc-on-accent\)/);
  assert.match(css, /\.mc-send-circle\s*\{[^}]*background:\s*linear-gradient\(135deg, var\(--mc-action-green\), var\(--mc-action-blue\)\)[^}]*color:\s*var\(--mc-on-accent\)/);
  assert.match(css, /\.mc-send-circle:hover:not\(:disabled\)\s*\{[^}]*background:\s*linear-gradient[^}]*color:\s*var\(--mc-on-accent\)/);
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

  const service = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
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
  const service = dialog.querySelector('.mc-channel-card .mc-select-trigger[aria-label="服务商"]');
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
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感']);
  assert.equal(container.querySelector('.mc-mode-pill[aria-pressed="true"]').textContent, '灵感');
  assert.equal(dom.window.localStorage.getItem('mycreator.active_mode.v1'), 'inspiration');

  await click(container.querySelector('button[aria-label="渠道与控制台设置"]'));
  await click(container.querySelector('[role="dialog"] input[aria-label="显示游戏"]'));
  await flush();
  assert.deepEqual([...container.querySelectorAll('.mc-mode-pill')].map((node) => node.textContent), ['图片', '视频', '灵感', '游戏']);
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
  assert.equal(section.querySelectorAll('.mc-insp-toolbar .mc-select-trigger').length, 1, '搜索区只保留分类 JimengSelect，不得再提供全部风格/全部场景选择');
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
  assert.equal(section.querySelectorAll('.mc-insp-toolbar > *').length, 3, '搜索区只保留搜索、收藏筛选与分类三个控件');
  const css = container.querySelector('style[data-plugin]').textContent;
  assert.match(css, /\.mc-insp-card\s*\{/);
  assert.equal(css.includes('.mc-insp-card-foot'), false, '构建样式不得残留独立做同款行规则');
  assert.equal(css.includes('.dsh-ig-'), false, '不得复用参考页样式前缀');
  assert.match(css, /\.mc-insp-toolbar\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0, 1fr\) max-content minmax\(150px, 200px\)/);
  assert.match(css, /\.mc-insp-toolbar \.mc-insp-search, \.mc-insp-toolbar \.mc-select-wrap\s*\{[^}]*width:\s*100%/);
  assert.match(css, /\.mc-insp-toolbar \.mc-select-trigger\s*\{[^}]*width:\s*100%/);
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

  const categoryTrigger = section.querySelector('.mc-insp-toolbar .mc-select-trigger[aria-label="全部分类"]');
  await click(categoryTrigger);
  const categoryOption = [...container.querySelectorAll('.mc-popover .mc-popover-item')].find((node) => node.textContent?.includes('海报排版'));
  assert.ok(categoryOption, '分类 JimengSelect 必须显示翻译后的分类');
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

  await click(section.querySelector('.mc-insp-toolbar .mc-select-trigger[aria-label="全部分类"]'));
  const categoryOption = [...container.querySelectorAll('.mc-popover .mc-popover-item')].find((node) => node.textContent?.includes('场景故事'));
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
