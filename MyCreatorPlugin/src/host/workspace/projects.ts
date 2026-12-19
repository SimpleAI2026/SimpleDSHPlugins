import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CreatorMode } from '../types.ts';
import { classifyFiles } from './views.ts';
import { buildZip, sha12 } from './zip.ts';
import { countNovelWords } from '../novel/store.ts';
import { parseChapterFileName } from '../novel/schema.ts';
import { scaffoldNovel } from '../novel/scaffold.ts';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '.DS_Store', '__pycache__', '.studio', 'export']);

export interface WorkspaceFileItem {
  path: string;
  name: string;
  group: string;
  size: number;
  ext: string;
  words?: number;
  view?: string;
  label?: string;
  readonly?: boolean;
  readonlyReason?: string;
  counted?: boolean;
}

export interface GameSlotInfo {
  id: string;
  label: string;
  file: string;
  exists: boolean;
  bytes: number;
  previewDataUrl?: string;
}

export interface GameProjectInfo {
  name: string;
  dir: string;
  title: string;
  template?: string;
  orientation?: string;
  hasBuild: boolean;
  buildPath?: string;
  lastBuild?: { buildId: string; bytes: number; builtAt: string; note?: string } | null;
  versionsCount: number;
  slots: GameSlotInfo[];
}

function resolveBundledCollectorDir(): string | null {
  let cur = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i += 1) {
    const candidate = join(cur, 'templates', 'game', 'collector');
    if (existsSync(join(candidate, 'game.json'))) return candidate;
    cur = dirname(cur);
  }
  return null;
}

export function resolveInsideRoot(rootDir: string, relPath: string): string {
  const root = realpathSync(resolve(rootDir));
  const candidate = resolve(root, relPath);
  const rel = relative(root, candidate);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`路径越界：${relPath}`);
  }
  if (existsSync(candidate)) {
    const actual = realpathSync(candidate);
    const actualRel = relative(root, actual);
    if (!actualRel || actualRel.startsWith('..') || isAbsolute(actualRel)) {
      throw new Error(`符号链接越界：${relPath}`);
    }
    return actual;
  }
  const parent = dirname(candidate);
  if (existsSync(parent)) {
    const actualParent = realpathSync(parent);
    const parentRel = relative(root, actualParent);
    if (parentRel.startsWith('..') || isAbsolute(parentRel)) {
      throw new Error(`父目录越界：${relPath}`);
    }
  }
  return candidate;
}

function mimeOfAsset(file: string): string {
  const ext = extname(file).toLowerCase();
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  return 'application/octet-stream';
}

function inlineSafe(text: string): string {
  return text.replace(/<\/(script)/giu, '<\\/$1').replace(/<!--/gu, '<\\!--');
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
}

function walkFiles(baseDir: string, rootDir: string, maxFiles = 600, depth = 0, out: WorkspaceFileItem[] = []): WorkspaceFileItem[] {
  if (depth > 8 || out.length >= maxFiles || !existsSync(baseDir)) return out;
  let entries: any[];
  try {
    entries = readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.name.startsWith('.') && entry.name !== '.story' && entry.name !== '.novel') continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(baseDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, maxFiles, depth + 1, out);
      continue;
    }
    if (!entry.isFile()) continue;
    let size = 0;
    try {
      size = statSync(full).size;
    } catch {
      continue;
    }
    const rel = relative(rootDir, full).replace(/\\/g, '/');
    const ext = extname(entry.name).toLowerCase();
    const topGroup = rel.includes('/') ? rel.split('/')[0]! : '根目录';
    let words: number | undefined;
    if ((ext === '.md' || ext === '.txt') && size <= 512 * 1024) {
      try {
        const text = readFileSync(full, 'utf8');
        words = text.replace(/\s+/g, '').length;
      } catch {
        words = undefined;
      }
    }
    out.push({ path: rel, name: entry.name, group: topGroup, size, ext, words });
  }
  return out;
}

function findGameProjects(rootDir: string): GameProjectInfo[] {
  const results: GameProjectInfo[] = [];
  const checkDir = (dir: string, relName: string) => {
    const manifestPath = join(dir, 'game.json');
    if (!existsSync(manifestPath)) return;
    try {
      const data = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const buildFile = existsSync(join(dir, 'build', 'index.html'))
        ? join(dir, 'build', 'index.html')
        : existsSync(join(dir, 'dist', 'index.html'))
          ? join(dir, 'dist', 'index.html')
          : '';
      const buildRel = buildFile ? relative(rootDir, buildFile).replace(/\\/g, '/') : undefined;
      let lastBuild: GameProjectInfo['lastBuild'] = null;
      const lastBuildPath = join(dir, '.studio', 'last-build.json');
      if (existsSync(lastBuildPath)) {
        try {
          lastBuild = JSON.parse(readFileSync(lastBuildPath, 'utf8'));
        } catch {
          lastBuild = null;
        }
      }
      let versionsCount = 0;
      const versionsDir = join(dir, '.studio', 'versions');
      if (existsSync(versionsDir)) {
        try {
          versionsCount = readdirSync(versionsDir).filter((f) => f.endsWith('.json')).length;
        } catch {
          versionsCount = 0;
        }
      }
      const slotEntries = Object.entries((data.slots && typeof data.slots === 'object' ? data.slots : {}) as Record<string, any>);
      results.push({
        name: relName,
        dir: relName,
        title: typeof data.title === 'string' && data.title ? data.title : relName,
        template: typeof data.template === 'string' ? data.template : undefined,
        orientation: typeof data.orientation === 'string' ? data.orientation : 'landscape',
        hasBuild: Boolean(buildFile),
        buildPath: buildRel,
        lastBuild,
        versionsCount,
        slots: slotEntries.map(([id, spec]) => {
          const file = typeof spec?.file === 'string' ? spec.file : `assets/${id}.svg`;
          const full = join(dir, file);
          const exists = existsSync(full);
          let bytes = 0;
          let previewDataUrl: string | undefined;
          if (exists) {
            try {
              const buf = readFileSync(full);
              bytes = buf.byteLength;
              if (bytes <= 128 * 1024 && /\.(svg|png|jpe?g|webp|gif)$/i.test(file)) {
                previewDataUrl = `data:${mimeOfAsset(file)};base64,${buf.toString('base64')}`;
              }
            } catch {
              /* ignore */
            }
          }
          return {
            id,
            label: typeof spec?.label === 'string' ? spec.label : id,
            file,
            exists,
            bytes,
            ...(previewDataUrl ? { previewDataUrl } : {}),
          };
        }),
      });
    } catch {
      /* ignore malformed game.json */
    }
  };

  checkDir(rootDir, '.');
  try {
    for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      checkDir(join(rootDir, entry.name), entry.name);
      const gamesSub = join(rootDir, entry.name);
      if (entry.name === 'games' || entry.name === '互动游戏') {
        for (const nested of readdirSync(gamesSub, { withFileTypes: true })) {
          if (nested.isDirectory()) checkDir(join(gamesSub, nested.name), `${entry.name}/${nested.name}`);
        }
      }
    }
  } catch {
    /* ignore */
  }
  return results;
}

export function scanWorkspace(rootDir: string, mode: CreatorMode) {
  const emptySummary = { fileCount: 0, totalWords: 0, gameCount: 0 };
  if (!rootDir || !existsSync(rootDir)) {
    return { exists: false, reason: 'missing', rootDir, mode, empty: true, files: [], games: [], summary: emptySummary };
  }
  let absRoot: string;
  try {
    absRoot = realpathSync(resolve(rootDir));
  } catch (error: any) {
    const denied = error?.code === 'EACCES' || error?.code === 'EPERM';
    return { exists: false, reason: denied ? 'permission' : 'missing', rootDir, mode, empty: true, files: [], games: [], summary: emptySummary };
  }
  try {
    readdirSync(absRoot);
  } catch (error: any) {
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      // 路径存在但不可读：与「路径不存在」区分，供界面给出可操作提示
      return { exists: true, readable: false, reason: 'permission', rootDir: absRoot, mode, empty: true, files: [], games: [], summary: emptySummary };
    }
    throw error;
  }
  const allFiles = walkFiles(absRoot, absRoot);
  const games = findGameProjects(absRoot);

  let modeFiles = allFiles;
  if (mode === 'novel') {
    const filtered = allFiles.filter((f) => /^(大纲|设定|正文|追踪|人物|参考)/.test(f.path) || f.path.startsWith('.novel/'));
    if (filtered.length > 0) modeFiles = filtered;
  } else if (mode === 'game') {
    const filtered = allFiles.filter((f) => f.path.endsWith('game.json') || f.path.endsWith('game.js') || f.path.includes('/assets/') || f.path.endsWith('.html'));
    if (filtered.length > 0) modeFiles = filtered;
  }

  const isNovelBody = (rel: string) => rel === '正文.md' || (rel.startsWith('正文/') && parseChapterFileName(rel) !== null);
  const totalWords = mode === 'novel'
    ? countNovelWords(absRoot).totalWords
    : modeFiles.reduce((acc, f) => acc + (f.words || 0), 0);
  const empty = mode === 'game' ? games.length === 0 : modeFiles.length === 0;
  const classified = classifyFiles(modeFiles.map((f) => ({ path: f.path, type: 'file' as const })));
  const taggedFiles = modeFiles.map((f, idx) => {
    const counted = mode === 'novel' ? isNovelBody(f.path) : true;
    return {
      ...f,
      words: mode !== 'novel' || counted ? f.words : undefined,
      view: classified[idx]?.view || 'other',
      label: classified[idx]?.label || f.name,
      ...(classified[idx]?.readonly ? { readonly: true, readonlyReason: classified[idx]?.readonlyReason } : {}),
      counted,
    };
  });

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
      chapterCount: mode === 'novel' ? countNovelWords(absRoot).chapterCount : 0,
      gameCount: games.length,
    },
  };
}

export function readWorkspaceText(rootDir: string, relPath: string, maxBytes = 512 * 1024): { path: string; content: string; size: number } {
  const target = resolveInsideRoot(rootDir, relPath);
  const info = statSync(target);
  if (info.size > maxBytes) throw new Error(`文件过大（${info.size} bytes > ${maxBytes}）`);
  return { path: relPath, content: readFileSync(target, 'utf8'), size: info.size };
}

export function writeWorkspaceText(rootDir: string, relPath: string, content: string): { path: string; bytes: number } {
  const target = resolveInsideRoot(rootDir, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
  return { path: relPath, bytes: Buffer.byteLength(content, 'utf8') };
}

function arcadeGameSource(title: string): string {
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

function fallbackCollectorGameSource(title: string): string {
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

const GAME_CSP = [
  "default-src 'none'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  "connect-src 'none'",
  "form-action 'none'",
].join('; ');

export function buildGameHtml(rootDir: string, projectRel = '.'): { html: string; outPath: string; title: string; bytes: number; buildId: string } {
  const projectDir = projectRel === '.' ? realpathSync(resolve(rootDir)) : resolveInsideRoot(rootDir, projectRel);
  const manifestPath = join(projectDir, 'game.json');
  if (!existsSync(manifestPath)) throw new Error(`未找到 ${projectRel}/game.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const title = typeof manifest.title === 'string' && manifest.title ? manifest.title : 'MyCreator Game';
  const entryFile = typeof manifest.entry === 'string' && manifest.entry ? manifest.entry : 'game.js';
  const gameJsPath = join(projectDir, entryFile);
  if (!existsSync(gameJsPath)) throw new Error(`未找到游戏脚本 ${entryFile}`);
  const code = readFileSync(gameJsPath, 'utf8');

  // Inline declared assets into window.GAME (compatible with dsh-game-studio collector template)
  const assets: Record<string, string> = {};
  for (const [slot, spec] of Object.entries((manifest.slots || {}) as Record<string, any>)) {
    if (!spec?.file) continue;
    const assetPath = join(projectDir, spec.file);
    if (!existsSync(assetPath)) continue;
    const raw = readFileSync(assetPath);
    assets[slot] = `data:${mimeOfAsset(spec.file)};base64,${raw.toString('base64')}`;
  }
  const gamePayload = {
    title,
    rules: manifest.rules || {},
    slots: Object.fromEntries(
      Object.entries((manifest.slots || {}) as Record<string, any>).map(([slot, spec]) => [slot, { tile: spec?.tile === true, custom: false }]),
    ),
    assets,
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
  const buildDir = join(projectDir, 'build');
  mkdirSync(buildDir, { recursive: true });
  const outFile = join(buildDir, 'index.html');
  writeFileSync(outFile, html, 'utf8');
  const buildId = sha12(html);
  const bytes = Buffer.byteLength(html, 'utf8');

  const studioDir = join(projectDir, '.studio');
  const versionsDir = join(studioDir, 'versions');
  mkdirSync(versionsDir, { recursive: true });
  const record = { buildId, bytes, title, builtAt: new Date().toISOString(), artifact: 'build/index.html' };
  writeFileSync(join(versionsDir, `${buildId}.json`), JSON.stringify(record, null, 2), 'utf8');
  writeFileSync(join(studioDir, 'last-build.json'), JSON.stringify(record, null, 2), 'utf8');

  const outPath = relative(realpathSync(resolve(rootDir)), outFile).replace(/\\/g, '/');
  return { html, outPath, title, bytes, buildId };
}

export function importGameAsset(
  rootDir: string,
  projectRel: string,
  sourcePath: string,
  preferredName: string,
): { path: string; name: string; bytes: number } {
  const absRoot = realpathSync(resolve(rootDir));
  const projectDir = projectRel === '.' ? absRoot : resolveInsideRoot(absRoot, projectRel);
  if (!existsSync(join(projectDir, 'game.json'))) throw new Error(`未找到 ${projectRel}/game.json`);
  const source = realpathSync(resolve(sourcePath));
  if (!statSync(source).isFile()) throw new Error(`素材不是文件：${sourcePath}`);
  const ext = extname(source).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  const stem = preferredName.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'media';
  const filename = `${stem}${ext || '.bin'}`;
  const projectPrefix = projectRel === '.' ? '' : `${projectRel.replace(/\/+$/g, '')}/`;
  const target = resolveInsideRoot(absRoot, `${projectPrefix}assets/${filename}`);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  return {
    path: relative(absRoot, target).replace(/\\/g, '/'),
    name: filename,
    bytes: statSync(target).size,
  };
}

export function exportGameZip(rootDir: string, projectRel = '.'): { zipBase64: string; filename: string; outPath: string; bytes: number; entries: string[] } {
  const built = buildGameHtml(rootDir, projectRel);
  const projectDir = projectRel === '.' ? realpathSync(resolve(rootDir)) : resolveInsideRoot(rootDir, projectRel);
  const slug = (built.title || 'game')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'game';
  const entries: Array<{ name: string; data: Buffer | string }> = [
    { name: `${slug}/index.html`, data: built.html },
    { name: `${slug}/game.json`, data: readFileSync(join(projectDir, 'game.json')) },
    { name: `${slug}/game.js`, data: readFileSync(join(projectDir, 'game.js')) },
  ];
  const assetsDir = join(projectDir, 'assets');
  if (existsSync(assetsDir)) {
    for (const fileName of readdirSync(assetsDir)) {
      const full = join(assetsDir, fileName);
      if (statSync(full).isFile()) entries.push({ name: `${slug}/assets/${fileName}`, data: readFileSync(full) });
    }
  }
  const zipBuf = buildZip(entries);
  const exportDir = join(projectDir, 'export');
  mkdirSync(exportDir, { recursive: true });
  const zipFile = join(exportDir, `${slug}.zip`);
  writeFileSync(zipFile, zipBuf);
  const outPath = relative(realpathSync(resolve(rootDir)), zipFile).replace(/\\/g, '/');
  return {
    zipBase64: zipBuf.toString('base64'),
    filename: `${slug}.zip`,
    outPath,
    bytes: zipBuf.byteLength,
    entries: entries.map((e) => e.name),
  };
}

export function scaffoldProject(
  rootDir: string,
  mode: CreatorMode,
  options: { name?: string; title?: string; template?: string; confirm?: boolean } = {},
) {
  const absRoot = realpathSync(resolve(rootDir));
  const created: string[] = [];

  if (mode === 'game') {
    const slug = (options.name || 'my-game').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-game';
    const tpl = options.template === 'arcade' ? 'arcade' : 'collector';
    const dir = resolveInsideRoot(absRoot, slug);
    mkdirSync(join(dir, 'assets'), { recursive: true });

    const bundledCollector = tpl === 'collector' ? resolveBundledCollectorDir() : null;
    if (bundledCollector) {
      cpSync(join(bundledCollector, 'game.json'), join(dir, 'game.json'));
      cpSync(join(bundledCollector, 'game.js'), join(dir, 'game.js'));
      if (existsSync(join(bundledCollector, 'assets'))) {
        cpSync(join(bundledCollector, 'assets'), join(dir, 'assets'), { recursive: true });
      }
      if (options.title) {
        const parsed = JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'));
        parsed.title = options.title;
        writeFileSync(join(dir, 'game.json'), JSON.stringify(parsed, null, 2), 'utf8');
      }
    } else {
      const title = options.title || (tpl === 'arcade' ? '星际闪避' : '星光收集者');
      const heroSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#60a5fa"/><circle cx="25" cy="27" r="3" fill="#0f172a"/><circle cx="39" cy="27" r="3" fill="#0f172a"/></svg>';
      writeFileSync(join(dir, 'assets', 'hero.svg'), heroSvg, 'utf8');
      writeFileSync(join(dir, 'game.json'), JSON.stringify({
        title,
        template: tpl,
        orientation: 'landscape',
        entry: 'game.js',
        slots: { hero: { label: '主角', file: 'assets/hero.svg' } },
      }, null, 2), 'utf8');
      writeFileSync(join(dir, 'game.js'), tpl === 'arcade' ? arcadeGameSource(title) : fallbackCollectorGameSource(title), 'utf8');
    }

    const built = buildGameHtml(absRoot, slug);
    created.push(`${slug}/game.json`, `${slug}/game.js`, built.outPath);
    return { mode, project: slug, created, built };
  }

  if (mode === 'novel') {
    return scaffoldNovel(absRoot, { title: options.title, confirm: options.confirm });
  }

  return { mode, created };
}
