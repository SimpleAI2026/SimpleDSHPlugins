import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import {
  cleanText,
  extractFirstCodeFence,
  extractImageTags,
  extractMarkdownImages,
  firstFenceAfter,
  firstHttpUrl,
  firstUrlLabel,
  githubRawUrl,
  makeSlug,
  markdownOutline,
  blocksFromHeadings,
  normalizeCase,
  normalizePrompt,
  readJson,
  resolveImageReference,
  safeHttpUrl,
  stableHash,
  summarizePrompt,
} from './util.mjs';
import {
  classifyCategory,
  ensureModelCategory,
  mapEvoLinkCategory,
  mapGlideaCategory,
  mapGptImage2SkillCategory,
  mapYouMindCategory,
  mapZeroLuGptCategory,
  mapZeroLuNanoCategory,
  youMindCategoryFromTitle,
} from './categories.mjs';

function emptyDropped() {
  return { noPrompt: 0, noImage: 0, noName: 0, noNativeId: 0, invalid: 0, safety: 0 };
}

function makeResult(rawCount) {
  return { rawCount, cases: [], dropped: emptyDropped() };
}

function pushCandidate(result, source, candidate) {
  if (!candidate.nativeId) {
    result.dropped.noNativeId += 1;
    return;
  }
  if (!candidate.name) {
    result.dropped.noName += 1;
    return;
  }
  if (!candidate.prompt) {
    result.dropped.noPrompt += 1;
    return;
  }
  if (!candidate.image) {
    result.dropped.noImage += 1;
    return;
  }
  const normalized = normalizeCase(candidate, { source });
  if (!normalized) {
    result.dropped.invalid += 1;
    return;
  }
  result.cases.push(normalized);
}

function markdownImageCandidates(text) {
  const out = [];
  for (const tag of extractImageTags(text)) {
    const alt = tag.tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? '';
    out.push({ src: tag.src, alt });
  }
  for (const image of extractMarkdownImages(text)) out.push({ src: image.src, alt: image.alt });
  return out;
}

function selectZeroLuImage(prePrompt, preferGptImage = false) {
  const images = markdownImageCandidates(prePrompt);
  if (!images.length) return undefined;
  if (preferGptImage) {
    const gpt = images.find((item) => /gpt[- ]?image/i.test(item.alt));
    if (gpt) return gpt.src;
    if (images.length >= 2 && /gpt[- ]?image/i.test(prePrompt)) return images[images.length - 1]?.src;
  }
  return images[0]?.src;
}

function chooseFirstOutputImage(body) {
  const tags = extractImageTags(body);
  const withAlt = tags.map((tag) => ({
    src: tag.src,
    alt: tag.tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? '',
  }));
  const output = withAlt.find((item) => /输出|output/i.test(item.alt) || /output/i.test(item.src));
  if (output) return output.src;
  const markdown = extractMarkdownImages(body).find((item) => /输出|output/i.test(item.alt) || /output/i.test(item.src));
  if (markdown) return markdown.src;
  return tags[0]?.src ?? extractMarkdownImages(body)[0]?.src;
}

function cleanHeadingForName(title) {
  return cleanText(title).slice(0, 240);
}

function sourceUrlFromLine(text) {
  return firstHttpUrl(text);
}

async function extractFreestyleFly(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const raw = await readJson(join(sourceRoot, 'data/cases.json'));
  const cases = Array.isArray(raw.cases) ? raw.cases : [];
  const result = makeResult(cases.length);
  for (const item of cases) {
    const imagePath = typeof item.image === 'string' && item.image.startsWith('/images/')
      ? `data/images/${item.image.slice('/images/'.length)}`
      : '';
    const imageFile = imagePath ? join(sourceRoot, imagePath) : '';
    const image = imagePath && existsSync(imageFile)
      ? githubRawUrl(source, imagePath)
      : resolveImageReference(item.image, source)?.url;
    pushCandidate(result, source, {
      nativeId: item.id,
      name: item.title,
      prompt: item.prompt,
      description: item.promptPreview,
      category: ensureModelCategory(item.category),
      sourceCategory: item.category,
      image,
      imageAlt: item.imageAlt || item.title,
      sourceUrl: safeHttpUrl(item.sourceUrl) ?? safeHttpUrl(item.githubUrl),
      author: item.sourceLabel,
      tags: [...(Array.isArray(item.styles) ? item.styles : []), ...(Array.isArray(item.scenes) ? item.scenes : [])],
      featured: item.featured === true,
    });
  }
  return result;
}

async function extractEvoLink(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const files = [
    ['ad-creative', 'Posters & Typography'],
    ['character', 'Characters & People'],
    ['comparison', 'Other Use Cases'],
    ['ecommerce', 'Products & E-commerce'],
    ['portrait', 'Photography & Realism'],
    ['poster', 'Posters & Typography'],
    ['ui', 'UI & Interfaces'],
  ];
  const result = makeResult(0);
  for (const [slug] of files) {
    const text = (await readFile(join(sourceRoot, 'cases', `${slug}.md`), 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
    const matches = [...text.matchAll(/^### Case (\d+):\s*(.*)$/gm)];
    result.rawCount += matches.length;
    for (let index = 0; index < matches.length; index += 1) {
      const caseMatch = matches[index];
      const body = text.slice(caseMatch.index, matches[index + 1]?.index ?? text.length);
      const header = caseMatch[2];
      const caseMatchNumber = caseMatch[1];
      if (!caseMatch) continue;
      const rawTitle = header;
      const link = firstUrlLabel(rawTitle);
      const title = link?.label ?? cleanText(rawTitle.replace(/\(by \[[^\]]+\]\([^)]+\)\)\s*$/, ''));
      const author = rawTitle.match(/\(by \[([^\]]+)\]/)?.[1];
      const sourceUrl = link?.url ?? firstHttpUrl(body.split('**Prompt:**')[0]);
      const prompt = firstFenceAfter(body, '**Prompt:**');
      const prePrompt = body.split('**Prompt:**')[0] ?? body;
      const imageCandidate = chooseFirstOutputImage(prePrompt);
      const resolved = imageCandidate ? resolveImageReference(imageCandidate, source, 'cases') : undefined;
      pushCandidate(result, source, {
        nativeId: `${slug}:${caseMatchNumber}:${stableHash(title)}`,
        name: title,
        prompt,
        description: summarizePrompt(prompt, 240),
        category: mapEvoLinkCategory(slug),
        sourceCategory: slug,
        image: resolved?.url,
        sourceUrl: safeHttpUrl(sourceUrl),
        author,
        tags: [slug],
        imageAlt: title,
      });
    }
  }
  return result;
}

async function extractGptImage2Skill(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const refsDir = join(sourceRoot, 'skills/gpt-image/references');
  const files = (await import('node:fs/promises')).readdir(refsDir, { withFileTypes: true });
  const entries = await files;
  const galleryFiles = entries.filter((entry) => entry.isFile() && /^gallery-.+\.md$/.test(entry.name)).map((entry) => entry.name).sort();
  const result = makeResult(0);
  for (const fileName of galleryFiles) {
    const text = await readFile(join(refsDir, fileName), 'utf8');
    const headings = markdownOutline(text).filter((heading) => heading.level === 3 && /^No\. \d+ · /.test(heading.title));
    const blocks = blocksFromHeadings(text, headings);
    result.rawCount += blocks.length;
    for (const block of blocks) {
      const match = block.title.match(/^No\. (\d+) · (.+)$/);
      if (!match) continue;
      const metadataLine = block.body.match(/^-\s+Metadata:\s*(.+)$/m)?.[1] ?? '';
      const metadata = metadataLine.split(' · ').map((part) => cleanText(part));
      const rawLabel = metadata[0] ?? '';
      const imageRel = block.body.match(/^-\s+Image:\s*`([^`]+)`/m)?.[1];
      const prompt = extractFirstCodeFence(block.body);
      const author = metadataLine.match(/Author:\s*([^·]+)/)?.[1]?.trim();
      const sourceUrl = metadataLine.match(/Source:\s*\[[^\]]*\]\((https?:\/\/[^)]+)\)/)?.[1];
      const image = imageRel ? resolveImageReference(imageRel, source)?.url : undefined;
      pushCandidate(result, source, {
        nativeId: match[1],
        name: cleanHeadingForName(match[2]),
        prompt,
        description: summarizePrompt(prompt, 240),
        category: mapGptImage2SkillCategory(rawLabel),
        sourceCategory: rawLabel,
        image,
        sourceUrl: safeHttpUrl(sourceUrl),
        author,
        tags: [rawLabel],
        imageAlt: cleanHeadingForName(match[2]),
      });
    }
  }
  return result;
}

async function extractYouMind(source, { root, repoDir, kind }) {
  const sourceRoot = join(root, 'thirdparty', repoDir);
  const text = await readFile(join(sourceRoot, 'README.md'), 'utf8');
  const result = makeResult(0);
  const headings = markdownOutline(text);
  const featuredStart = headings.find((heading) => heading.level === 2 && heading.title.includes('Featured Prompts'))?.start ?? -1;
  const allStart = headings.find((heading) => heading.level === 2 && heading.title.includes('All Prompts'))?.start ?? -1;
  const levelTwoStarts = headings.filter((heading) => heading.level === 2).map((heading) => heading.start).sort((a, b) => a - b);
  const sections = [];
  if (featuredStart >= 0) {
    const end = allStart > featuredStart ? allStart : (levelTwoStarts.find((start) => start > featuredStart) ?? text.length);
    sections.push({ key: 'featured', start: featuredStart, end, featured: true });
  }
  if (allStart >= 0) {
    const end = levelTwoStarts.find((start) => start > allStart) ?? text.length;
    sections.push({ key: 'all', start: allStart, end, featured: false });
  }
  for (const section of sections) {
    const sectionHeadings = headings.filter((heading) => heading.level === 3 && heading.start >= section.start && heading.start < section.end && /^No\. \d+: /.test(heading.title));
    const blocks = blocksFromHeadings(text, sectionHeadings);
    result.rawCount += blocks.length;
    for (const block of blocks) {
      const match = block.title.match(/^No\. (\d+): (.*)$/);
      if (!match) continue;
      const rawTitle = match[2].trim();
      const categoryInfo = youMindCategoryFromTitle(rawTitle);
      const rawCategory = categoryInfo.category;
      const promptSection = block.body.split(/^####\s+.*Prompt.*$/m)[1] ?? block.body;
      const prompt = extractFirstCodeFence(promptSection);
      const description = cleanText(block.body.match(/^####\s+[^\n]*Description[^\n]*\n+([\s\S]*?)(?=\n####\s|$)/m)?.[1] ?? '');
      const imageTags = extractImageTags(block.body);
      const image = imageTags[0]?.src;
      const author = block.body.match(/\*\*Author:\*\*\s*(.+)/)?.[1]?.trim();
      const authorName = cleanText(author ?? '');
      const sourceUrl = block.body.match(/\*\*Source:\*\*\s*\[[^\]]*\]\((https?:\/\/[^)]+)\)/)?.[1];
      const category = rawCategory ? mapYouMindCategory(rawCategory) : classifyCategory(rawTitle, prompt);
      pushCandidate(result, source, {
        nativeId: `${section.key}-${match[1]}`,
        name: categoryInfo.name || rawTitle,
        prompt,
        description,
        category,
        sourceCategory: rawCategory || category,
        image,
        sourceUrl: safeHttpUrl(sourceUrl),
        author: authorName || undefined,
        imageAlt: categoryInfo.name || rawTitle,
        tags: rawCategory ? [rawCategory] : [],
        featured: section.featured,
      });
    }
  }
  return result;
}

async function extractZeroLu(source, { root, kind }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const text = await readFile(join(sourceRoot, 'README.md'), 'utf8');
  const result = makeResult(0);
  const headings = markdownOutline(text);
  const sections = headings.filter((heading) => heading.level === 2);
  const entries = headings.filter((heading) => heading.level === 3);
  for (const heading of entries) {
    let currentSection = '';
    for (const section of sections) if (section.start < heading.start) currentSection = section.title;
    const block = text.slice(heading.start, headings.find((h) => h.start > heading.start && h.level <= 3)?.start ?? text.length);
    const prompt = firstFenceAfter(block, '**Prompt:**');
    if (!prompt) continue;
    if (kind === 'gpt') {
      const rawCategory = currentSection.replace(/^[^\p{L}\p{N}]+/u, '').trim();
      const category = mapZeroLuGptCategory(rawCategory);
      if (!category) continue;
      result.rawCount += 1;
      const prePrompt = block.split('**Prompt:**')[0] ?? '';
      const imageSrc = selectZeroLuImage(prePrompt, true);
      const image = imageSrc ? resolveImageReference(imageSrc, source)?.url : undefined;
      const sourceUrlLine = block.match(/\*\*Source:\*\*[^\n]*/)?.[0] ?? '';
      const sourceLink = firstUrlLabel(sourceUrlLine);
      const title = cleanHeadingForName(heading.title);
      pushCandidate(result, source, {
        nativeId: `h-${stableHash(title, prompt)}`,
        name: title,
        prompt,
        description: summarizePrompt(prompt, 240),
        category: ensureModelCategory(category),
        sourceCategory: rawCategory,
        image,
        sourceUrl: safeHttpUrl(sourceLink?.url ?? firstHttpUrl(sourceUrlLine)),
        author: sourceLink?.label,
        imageAlt: title,
        tags: [rawCategory],
      });
    } else {
      const rawCategory = currentSection.replace(/^\d+\.\s*/, '').trim();
      if (!rawCategory) continue;
      const category = mapZeroLuNanoCategory(rawCategory);
      if (!category) continue;
      const nativeId = heading.title.match(/^\d+(?:\.\d+)?/)?.[0];
      if (!nativeId) continue;
      result.rawCount += 1;
      const prePrompt = block.split('**Prompt:**')[0] ?? '';
      const imageSrc = selectZeroLuImage(prePrompt, false);
      const image = imageSrc ? resolveImageReference(imageSrc, source)?.url : undefined;
      const description = cleanText(block.match(/^\*([^*\n].*)\*\s*$/m)?.[1] ?? '');
      const sourceUrlLine = block.match(/\*\*Source:\*\*[^\n]*/)?.[0] ?? '';
      const sourceLink = firstUrlLabel(sourceUrlLine);
      const title = cleanHeadingForName(heading.title.replace(/^\d+(?:\.\d+)?\.\s*/, ''));
      pushCandidate(result, source, {
        nativeId,
        name: title,
        prompt,
        description: description || summarizePrompt(prompt, 240),
        category,
        sourceCategory: rawCategory,
        image,
        sourceUrl: safeHttpUrl(sourceLink?.url ?? firstHttpUrl(sourceUrlLine)),
        author: sourceLink?.label,
        imageAlt: title,
        tags: [rawCategory],
      });
    }
  }
  return result;
}

export async function extractPicoTrex(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const text = await readFile(join(sourceRoot, 'README.md'), 'utf8');
  const result = makeResult(0);
  const headings = markdownOutline(text);
  const sections = headings.filter((heading) => heading.level === 2 && (heading.title.includes('Nano Banana Pro 例子') || heading.title.includes('Nano Banana 例子')));
  for (const section of sections) {
    const isPro = section.title.includes('Nano Banana Pro');
    const sectionEnd = headings.find((h) => h.start > section.start && h.level === 2)?.start ?? text.length;
    const entries = headings.filter((h) => h.level === 3 && h.start > section.start && h.start < sectionEnd && /^例 \d+:/.test(h.title));
    result.rawCount += entries.length;
    for (const heading of entries) {
      const match = heading.title.match(/^例 (\d+):\s*(.*)$/);
      if (!match) continue;
      const header = match[2];
      const link = firstUrlLabel(header);
      const title = link?.label ?? cleanText(header);
      const author = header.match(/（by \[@?([^\]]+)\]/)?.[1] ?? header.match(/\(by \[@?([^\]]+)\]/)?.[1];
      const end = headings.find((h) => h.start > heading.start && h.level <= 3)?.start ?? text.length;
      const block = text.slice(heading.start, end);
      const prompt = firstFenceAfter(block, '**提示词:**');
      const imageSrc = chooseFirstOutputImage(block.split('**提示词:**')[0] ?? block);
      const image = imageSrc ? resolveImageReference(imageSrc, source)?.url : undefined;
      pushCandidate(result, source, {
        nativeId: `${isPro ? 'pro' : 'case'}-${match[1]}`,
        name: title,
        prompt,
        description: summarizePrompt(prompt, 240),
        category: classifyCategory(title, prompt),
        sourceCategory: isPro ? 'Nano Banana Pro 例子' : 'Nano Banana 例子',
        image,
        sourceUrl: safeHttpUrl(link?.url),
        author,
        imageAlt: title,
        tags: [isPro ? 'Nano Banana Pro' : 'Nano Banana'],
      });
    }
  }
  return result;
}

export async function extractGlidea(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const items = await readJson(join(sourceRoot, 'prompts.json'));
  const result = makeResult(Array.isArray(items) ? items.length : 0);
  for (const item of Array.isArray(items) ? items : []) {
    if (item.category === 'NSFW') {
      result.dropped.safety += 1;
      continue;
    }
    const title = String(item.title ?? '');
    const prompt = String(item.prompt ?? '');
    const image = String(item.preview ?? '').replace(/@main\//, `@${source.commit}/`);
    const category = mapGlideaCategory(item.category, item.sub_category);
    const author = item.author && item.author !== 'Unknown' ? item.author : undefined;
    pushCandidate(result, source, {
      nativeId: `h-${stableHash(title, author ?? '', prompt)}`,
      name: title,
      prompt,
      description: summarizePrompt(prompt, 240),
      category: ensureModelCategory(category),
      sourceCategory: [item.category, item.sub_category].filter(Boolean).join(' / ') || undefined,
      image,
      sourceUrl: safeHttpUrl(item.link),
      author,
      imageAlt: title,
      tags: [item.category, item.sub_category].filter(Boolean),
    });
  }
  return result;
}

async function extractHandraw(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const refs = join(sourceRoot, 'skills/handdraw-style-prompter/references');
  const [styles, layouts, colors, legacy] = await Promise.all([
    readJson(join(refs, 'styles.json')),
    readJson(join(refs, 'layouts.json')),
    readJson(join(refs, 'colors.json')),
    readJson(join(root, 'MyCreatorPlugin/scripts/inspiration/handraw-legacy.json')),
  ]);
  const inverseLegacy = new Map(Object.entries(legacy.mapping).map(([oldId, number]) => [number, oldId]));
  const layoutGroups = {
    'social-card': '社媒卡',
    infographic: '信息图',
    'comic-storyboard': '漫画分镜',
    'ip-character': 'IP 设计',
    ecommerce: '电商',
    logo: 'Logo 设计',
  };
  const result = makeResult(styles.length + layouts.length + colors.length);
  for (const style of styles) {
    const id = inverseLegacy.get(style.number) ?? `style-${style.number.toLowerCase()}`;
    const prompt = `手绘风格 ${style.number} · ${style.generation_name}（原参考：${style.reference}）。\n核心风格特征：${style.traits}\n使用：把"主题：……"替换为你的主题；纯图模式直接生图，图文模式可让文字参与构图；可再叠加排版图型编号与主题色编号。`;
    const imagePath = `images/individual/${style.number.split('-')[0]}/${style.number}.webp`;
    pushCandidate(result, source, {
      nativeId: id,
      name: `${style.number} ${style.generation_name}`,
      prompt,
      description: style.traits,
      category: `风格 · ${style.group}`,
      sourceCategory: style.group,
      image: githubRawUrl(source, imagePath),
      author: style.reference,
      imageAlt: style.generation_name,
      tags: [style.group],
    });
  }
  for (const layout of layouts) {
    const imagePath = posix.normalize(posix.join('skills/handdraw-style-prompter/references', layout.image));
    const promptPath = join(refs, layout.prompt_file);
    const content = await readFile(promptPath, 'utf8');
    const zh = content.match(/<!--\s*zh\s*-->\s*([\s\S]*?)\s*<!--\s*en\s*-->/)?.[1]?.trim();
    const en = content.match(/<!--\s*en\s*-->\s*([\s\S]*)$/)?.[1]?.trim();
    const prompt = [zh, en].filter(Boolean).join('\n\n') || cleanText(content);
    const category = layoutGroups[layout.category] ?? layout.category;
    pushCandidate(result, source, {
      nativeId: `l-${layout.id.toLowerCase()}`,
      name: `${layout.id} ${layout.name}`,
      prompt,
      description: zh || summarizePrompt(prompt, 240),
      category: `排版 · ${category}`,
      sourceCategory: layout.category,
      image: githubRawUrl(source, imagePath),
      author: 'yang0/handraw-style',
      imageAlt: layout.name,
      tags: [layout.category, ...(Array.isArray(layout.keywords) ? layout.keywords.slice(0, 5) : [])],
    });
  }
  for (const color of colors) {
    const imagePath = posix.normalize(posix.join('skills/handdraw-style-prompter/references', color.image));
    const prompt = `主题色 ${color.id} · ${color.name_zh}（${color.name_en}）——${color.quote_zh}。\n主题色：${color.name_zh}（${color.name_en}）。\nTheme color: ${color.name_en}.\n约束：主题色仅用于画面配色，禁止把色名、色号或色值渲染成图内文字。`;
    pushCandidate(result, source, {
      nativeId: `c-${color.id.toLowerCase()}`,
      name: `${color.id} ${color.name_zh}`,
      prompt,
      description: color.quote_zh,
      category: `单色 · ${color.category_zh}`,
      sourceCategory: color.category_zh,
      image: githubRawUrl(source, imagePath),
      author: 'yang0/handraw-style',
      imageAlt: color.name_zh,
      tags: [color.category_zh],
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// 视频案例库（seedance / ad-video / other-videos）：所有案例 type 固定为 video，封面只用图片或远程图片 URL。
// ---------------------------------------------------------------------------

const VIDEO_SAFETY_PATTERNS = [
  /\bnsfw\b/i,
  /\bporn\w*/i,
  /\berotic\w*/i,
  /\btopless\b/i,
  /\bhentai\b/i,
  /\bnude\b(?![- ]?(?:pink|tone|colou?r|lips?|nails?|stockings?|beige|polish))/i,
  /\bnaked\b(?! eye)/i,
  /色情|情色|裸体|裸露身体/,
];

function isUnsafeVideoCase(name, prompt) {
  const text = `${name}\n${prompt}`;
  return VIDEO_SAFETY_PATTERNS.some((pattern) => pattern.test(text));
}

function pushVideoCandidate(result, source, candidate, libraryId) {
  if (candidate.prompt && candidate.name && isUnsafeVideoCase(candidate.name, candidate.prompt)) {
    result.dropped.safety += 1;
    return;
  }
  const before = result.cases.length;
  pushCandidate(result, source, { ...candidate, type: 'video' });
  if (libraryId && result.cases.length === before + 1) {
    result.cases[result.cases.length - 1].libraryId = libraryId;
  }
}

function firstNonBadgeImage(body) {
  const tags = markdownImageCandidates(body).filter((item) => !/img\.shields\.io/i.test(item.src));
  return tags[0]?.src;
}

function videoFence(body, markerPattern) {
  const marker = body.search(markerPattern);
  const scope = marker >= 0 ? body.slice(marker) : body;
  const match = scope.match(/(?:```|~~~~)[^\n]*\n([\s\S]*?)(?:```|~~~~)/);
  return match ? match[1].trim() : '';
}

async function extractYouMindVideo(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const text = await readFile(join(sourceRoot, 'README.md'), 'utf8');
  const result = makeResult(0);
  const headings = markdownOutline(text);
  const levelTwo = headings.filter((heading) => heading.level === 2);
  const featuredStart = levelTwo.find((heading) => heading.title.includes('Featured Prompts'))?.start ?? -1;
  const allStart = levelTwo.find((heading) => heading.title.includes('All Prompts'))?.start ?? -1;
  const sections = [];
  if (featuredStart >= 0) {
    const end = allStart > featuredStart ? allStart : (levelTwo.find((heading) => heading.start > featuredStart)?.start ?? text.length);
    sections.push({ key: 'featured', start: featuredStart, end, featured: true });
  }
  if (allStart >= 0) {
    const end = levelTwo.find((heading) => heading.start > allStart)?.start ?? text.length;
    sections.push({ key: 'all', start: allStart, end, featured: false });
  }
  for (const section of sections) {
    const entries = headings.filter((heading) => heading.level === 3 && heading.start > section.start && heading.start < section.end
      && !/more prompts not shown/i.test(heading.title));
    result.rawCount += entries.length;
    let ordinal = 0;
    for (const heading of entries) {
      ordinal += 1;
      const end = headings.find((h) => h.start > heading.start && h.level <= 3)?.start ?? section.end;
      const body = text.slice(heading.start, Math.min(end, section.end));
      const numbered = heading.title.match(/^No\. (\d+):\s*(.*)$/);
      const title = cleanHeadingForName(numbered ? numbered[2] : heading.title);
      const nativeId = numbered ? `${section.key}-${numbered[1]}` : `${section.key}-${ordinal}-${stableHash(title)}`;
      const prompt = videoFence(body, /^####\s+.*Prompt.*$/m);
      const description = cleanText(body.match(/^####\s+[^\n]*Description[^\n]*\n+([\s\S]*?)(?=\n####\s|$)/m)?.[1]
        ?? body.match(/^>\s+(.+)$/m)?.[1] ?? '');
      const image = firstNonBadgeImage(body);
      const author = cleanText(body.match(/\*\*Author:\*\*\s*(?:\[([^\]]+)\]|([^|\n]+))/i)?.slice(1).find(Boolean) ?? '');
      const sourceUrl = body.match(/\*\*Source:\*\*\s*\[[^\]]*\]\((https?:\/\/[^)]+)\)/i)?.[1];
      const youmindId = body.match(/https:\/\/youmind\.com\/[^)\s]*[?&]id=(\d+)/)?.[1];
      pushVideoCandidate(result, source, {
        nativeId: youmindId ? `${section.key}-${youmindId}` : nativeId,
        name: title,
        prompt,
        description: description || summarizePrompt(prompt, 240),
        category: classifyCategory(title, prompt),
        image: image ? resolveImageReference(image, source)?.url : undefined,
        sourceUrl: safeHttpUrl(sourceUrl),
        author: author || undefined,
        imageAlt: title,
        featured: section.featured,
      });
    }
  }
  return result;
}

async function extractKinoviSeedance25(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const text = await readFile(join(sourceRoot, 'README.md'), 'utf8');
  const result = makeResult(0);
  const headings = markdownOutline(text);
  // Featured 区块是 All Prompts 的重复展示，只抽取 All Prompts。
  const allStart = headings.find((heading) => heading.level === 2 && heading.title.includes('All Prompts'))?.start ?? -1;
  if (allStart < 0) throw new Error(`${source.id}: All Prompts section not found`);
  const allEnd = headings.find((heading) => heading.level === 2 && heading.start > allStart)?.start ?? text.length;
  const entries = headings.filter((heading) => heading.level === 3 && heading.start > allStart && heading.start < allEnd && /^No\. \d+: /.test(heading.title));
  result.rawCount = entries.length;
  for (const heading of entries) {
    const match = heading.title.match(/^No\. (\d+):\s*(.*)$/);
    const end = headings.find((h) => h.start > heading.start && h.level <= 3)?.start ?? allEnd;
    const body = text.slice(heading.start, Math.min(end, allEnd));
    const title = cleanHeadingForName(match[2]);
    const prompt = videoFence(body, /^####\s+.*Prompt.*$/m);
    const description = cleanText(body.match(/^####\s+[^\n]*Description[^\n]*\n+([\s\S]*?)(?=\n####\s|$)/m)?.[1] ?? '');
    const imageRel = firstNonBadgeImage(body);
    const image = imageRel ? resolveImageReference(imageRel, source)?.url : undefined;
    const sourceLine = body.match(/\*\*Source:\*\*\s*(.+)/)?.[1] ?? '';
    const sourceLink = firstUrlLabel(sourceLine);
    const rawCategory = cleanText(body.match(/\*\*Category:\*\*\s*(.+)/)?.[1] ?? '');
    pushVideoCandidate(result, source, {
      nativeId: match[1],
      name: title,
      prompt,
      description: description || summarizePrompt(prompt, 240),
      category: classifyCategory(`${title} ${rawCategory}`, prompt),
      sourceCategory: rawCategory || undefined,
      image,
      sourceUrl: safeHttpUrl(sourceLink?.url ?? firstHttpUrl(sourceLine)),
      author: sourceLink?.label,
      imageAlt: title,
    });
  }
  return result;
}

async function extractLichAmnesiaAdVideo(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const raw = await readJson(join(sourceRoot, 'prompts.json'));
  const groups = Array.isArray(raw?.sections) ? raw.sections : Array.isArray(raw) ? raw : [];
  const result = makeResult(0);

  for (const group of groups) {
    for (const item of Array.isArray(group.prompts) ? group.prompts : []) {
      result.rawCount += 1;
      const imagePath = `images/${item.slug}.png`;
      const image = existsSync(join(sourceRoot, imagePath)) ? githubRawUrl(source, imagePath) : undefined;
      pushVideoCandidate(result, source, {
        nativeId: item.slug,
        name: item.title,
        prompt: item.prompt,
        description: [group.brief, item.duration && item.aspect ? `${item.duration} · ${item.aspect}` : ''].filter(Boolean).join(' · ') || summarizePrompt(item.prompt, 240),
        category: 'Products & E-commerce',
        sourceCategory: group.name,
        image,
        author: 'LichAmnesia/awesome-ad-video-prompts',
        imageAlt: item.title,
        tags: [group.name, ...(Array.isArray(item.tags) ? item.tags : [])],
      });
    }
  }
  return result;
}

async function extractOfoxVideo(source, { root }) {
  const sourceRoot = join(root, 'thirdparty', source.id);
  const { readdir } = await import('node:fs/promises');
  const { readFile: rf } = await import('node:fs/promises');
  const models = [
    { dir: 'seedance-2.5', label: 'Seedance 2.5' },
    { dir: 'hailuo-3', label: 'MiniMax Hailuo 3' },
    { dir: 'wan-3', label: 'Wan 3.0' },
  ];
  const modelDirs = (await readdir(join(sourceRoot, 'models'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const knownDirs = new Set(models.map((model) => model.dir));
  for (const modelDir of modelDirs) {
    if (!knownDirs.has(modelDir)) throw new Error(`${source.id}: unregistered model directory ${modelDir}`);
  }
  for (const model of models) {
    if (!modelDirs.includes(model.dir)) throw new Error(`${source.id}: missing model directory ${model.dir}`);
  }
  const routes = Array.isArray(source.libraryRoutes) ? source.libraryRoutes : [];
  const routedModels = new Set();
  for (const route of routes) {
    for (const modelLabel of Array.isArray(route.models) ? route.models : []) {
      if (routedModels.has(modelLabel)) throw new Error(`${source.id}: duplicate library route for model ${modelLabel}`);
      if (!models.some((model) => model.label === modelLabel)) {
        throw new Error(`${source.id}: library route references unknown model ${modelLabel}`);
      }
      routedModels.add(modelLabel);
    }
  }
  const result = makeResult(0);
  for (const { dir: modelDir, label: modelLabel } of models) {
    const matchingRoutes = routes.filter((route) => Array.isArray(route.models) && route.models.includes(modelLabel));
    if (matchingRoutes.length !== 1) throw new Error(`${source.id}: missing library route for model ${modelLabel}`);
    const libraryId = matchingRoutes[0].library;
    const dir = join(sourceRoot, 'models', modelDir, 'cases');
    const files = (await readdir(dir)).filter((name) => name.endsWith('.md') && !/\.(zh-CN|ja)\.md$/.test(name)).sort();
    for (const fileName of files) {
      const categorySlug = fileName.replace(/\.md$/, '');
      const text = await rf(join(dir, fileName), 'utf8');
      const matches = [...text.matchAll(/^### Case (\d+):\s*(.*)$/gm)];
      result.rawCount += matches.length;
      for (let index = 0; index < matches.length; index += 1) {
        const body = text.slice(matches[index].index, matches[index + 1]?.index ?? text.length);
        const rawTitle = matches[index][2];
        const title = cleanText(rawTitle.replace(/\s+—\s+by\s+.*$/, ''));
        const author = rawTitle.match(/\s+—\s+by\s+(.+)$/)?.[1]?.trim();
        const prompt = videoFence(body, /<summary>/);
        const imgRel = body.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1];
        const resolved = imgRel ? resolveImageReference(imgRel, source, `models/${modelDir}/cases`) : undefined;
        const image = resolved?.path ? (existsSync(join(sourceRoot, resolved.path)) ? resolved.url : undefined) : resolved?.url;
        const sourceLine = body.match(/^\*\*来源\*\*：.*$/m)?.[0] ?? '';
        const sourceUrl = firstHttpUrl(sourceLine);
        pushVideoCandidate(result, source, {
          nativeId: `${modelDir}:${matches[index][1]}`,
          name: title,
          prompt,
          description: summarizePrompt(prompt, 240),
          category: classifyCategory(`${title} ${categorySlug.replace(/-/g, ' ')}`, prompt),
          sourceCategory: `${modelLabel} / ${categorySlug}`,
          image,
          sourceUrl: safeHttpUrl(sourceUrl),
          author,
          imageAlt: title,
          tags: [modelLabel, categorySlug],
        }, libraryId);
      }
    }
  }
  return result;
}

export async function extractSource(source, context) {
  switch (source.adapter) {
    case 'awesome-gpt-image-2':
      return extractFreestyleFly(source, context);
    case 'evolink':
      return extractEvoLink(source, context);
    case 'gpt-image2-skill':
      return extractGptImage2Skill(source, context);
    case 'zerolu-gpt-image':
      return extractZeroLu(source, { ...context, kind: 'gpt' });
    case 'youmind-gpt-image-2':
      return extractYouMind(source, { ...context, repoDir: source.id, kind: 'gpt' });
    case 'picotrex-nano-banana':
      return extractPicoTrex(source, context);
    case 'youmind-nano-banana-pro':
      return extractYouMind(source, { ...context, repoDir: source.id, kind: 'nano' });
    case 'zerolu-nano-banana':
      return extractZeroLu(source, { ...context, kind: 'nano' });
    case 'banana-prompt-quicker':
      return extractGlidea(source, context);
    case 'handraw-style':
      return extractHandraw(source, context);
    case 'youmind-video':
      return extractYouMindVideo(source, context);
    case 'kinovi-seedance-2-5':
      return extractKinoviSeedance25(source, context);
    case 'lichamnesia-ad-video':
      return extractLichAmnesiaAdVideo(source, context);
    case 'ofox-ai-video':
      return extractOfoxVideo(source, context);
    default:
      throw new Error(`No adapter for ${source.adapter}`);
  }
}
