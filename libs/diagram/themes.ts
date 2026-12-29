export type DiagramPresetId = 'clean-light' | 'dark' | 'soft-blue' | 'warm';
export type DiagramFont = 'sans' | 'serif' | 'mono';
export type DiagramLook = 'classic' | 'handDrawn';
export type DiagramCurve = 'basis' | 'linear' | 'stepAfter';
export type DiagramDensity = 'compact' | 'standard' | 'loose';

/** 借鉴 beautiful-mermaid：以背景色和前景色为基础，可单独指定少量补充色。 */
export interface DiagramBaseColors {
  bg: string;
  fg: string;
  accent?: string;
  line?: string;
  muted?: string;
  surface?: string;
  border?: string;
}

export interface DiagramColors {
  background: string;
  nodeFill: string;
  nodeBorder: string;
  text: string;
  line: string;
  edgeLabelBackground: string;
  clusterFill: string;
  clusterBorder: string;
  accent: string;
}

export interface DiagramStyle {
  preset?: DiagramPresetId;
  /** 调用方提供的主色；存在时以该主色派生浅色配色，替代预设配色。 */
  primaryColor?: string;
  colors?: Partial<DiagramColors>;
  font?: DiagramFont;
  fontSize?: number;
  radius?: number;
  look?: DiagramLook;
  curve?: DiagramCurve;
  density?: DiagramDensity;
}

export interface ResolvedDiagramStyle {
  preset: DiagramPresetId;
  primaryColor?: string;
  colors: DiagramColors;
  font: DiagramFont;
  fontSize: number;
  radius: number;
  look: DiagramLook;
  curve: DiagramCurve;
  density: DiagramDensity;
}

export const DIAGRAM_FONTS: Readonly<Record<DiagramFont, { label: string; family: string }>> = {
  sans: { label: '系统无衬线', family: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Source Han Sans SC', Arial, sans-serif" },
  serif: { label: '系统衬线', family: "'Songti SC', 'STSong', 'SimSun', 'Noto Serif CJK SC', Georgia, serif" },
  mono: { label: '系统等宽', family: "'SF Mono', Menlo, Consolas, 'PingFang SC', 'Microsoft YaHei', monospace" },
};

export const DIAGRAM_PRESETS: Readonly<Record<DiagramPresetId, { label: string; base: DiagramBaseColors }>> = {
  'clean-light': { label: '简洁浅色', base: { bg: '#ffffff', fg: '#27272a', accent: '#3f3f46' } },
  dark: { label: '深色', base: { bg: '#18181b', fg: '#f4f4f5', accent: '#a5b4fc', surface: '#27272a', border: '#52525b' } },
  'soft-blue': { label: '柔和蓝色', base: { bg: '#f8fbff', fg: '#1e3a5f', accent: '#3b6fd8', surface: '#e8f0fe', border: '#8fb0e8', line: '#5b7db1' } },
  warm: { label: '暖色', base: { bg: '#fffaf3', fg: '#4a3426', accent: '#c2683d', surface: '#fcebd9', border: '#d9a47f', line: '#a9785a' } },
};

export const DIAGRAM_LIMITS = {
  fontSize: { min: 12, max: 24 },
  radius: { min: 0, max: 20 },
} as const;

const COLOR_KEYS: ReadonlyArray<keyof DiagramColors> = [
  'background', 'nodeFill', 'nodeBorder', 'text', 'line',
  'edgeLabelBackground', 'clusterFill', 'clusterBorder', 'accent',
];
const STYLE_KEYS = ['preset', 'primaryColor', 'colors', 'font', 'fontSize', 'radius', 'look', 'curve', 'density'];

export class DiagramStyleError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors.join('；'));
    this.name = 'DiagramStyleError';
    this.errors = errors;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function normalizeDiagramColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return ('#' + value[1] + value[1] + value[2] + value[2] + value[3] + value[3]).toLowerCase();
  }
  return null;
}

function requireColor(value: unknown, name: string): string {
  const color = normalizeDiagramColor(value);
  if (!color) throw new DiagramStyleError([name + ' 必须是 #rgb 或 #rrggbb 格式的颜色']);
  return color;
}

function channels(color: string): number[] {
  const c = requireColor(color, '颜色');
  return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
}

/** 返回 from 与 to 的混合色；amount 为 to 所占比例。 */
export function mixDiagramColors(from: string, to: string, amount: number): string {
  const a = channels(from);
  const b = channels(to);
  return '#' + a.map((v, i) => Math.round(v + (b[i]! - v) * amount).toString(16).padStart(2, '0')).join('');
}

export function isDarkDiagramColor(color: string): boolean {
  const [r, g, b] = channels(color).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.179;
}

export function deriveDiagramColors(base: DiagramBaseColors): DiagramColors {
  if (!isRecord(base)) throw new DiagramStyleError(['基础配色必须是对象']);
  const allowed = ['bg', 'fg', 'accent', 'line', 'muted', 'surface', 'border'];
  for (const key of Object.keys(base)) {
    if (!allowed.includes(key)) throw new DiagramStyleError(['未知的基础配色字段：' + key]);
  }
  const bg = requireColor(base.bg, 'bg');
  const fg = requireColor(base.fg, 'fg');
  const opt = (key: 'accent' | 'line' | 'muted' | 'surface' | 'border', fallback: string) =>
    base[key] === undefined ? fallback : requireColor(base[key], key);
  return {
    background: bg,
    nodeFill: opt('surface', mixDiagramColors(bg, fg, 0.04)),
    nodeBorder: opt('border', mixDiagramColors(bg, fg, 0.25)),
    text: fg,
    line: opt('line', mixDiagramColors(bg, fg, 0.55)),
    edgeLabelBackground: bg,
    clusterFill: mixDiagramColors(bg, fg, 0.025),
    clusterBorder: mixDiagramColors(bg, fg, 0.16),
    accent: opt('accent', mixDiagramColors(bg, fg, 0.85)),
  };
}

/** 调用方传入主色，生成以该主色为强调色的浅色配色。 */
export function deriveDiagramColorsFromPrimary(primary: string): DiagramColors {
  const accent = requireColor(primary, 'primaryColor');
  const bg = '#ffffff';
  return {
    ...deriveDiagramColors({
      bg,
      fg: mixDiagramColors('#1f2328', accent, 0.18),
      accent,
      surface: mixDiagramColors(bg, accent, 0.1),
      border: mixDiagramColors(bg, accent, 0.65),
      line: mixDiagramColors(bg, accent, 0.8),
    }),
    clusterFill: mixDiagramColors(bg, accent, 0.04),
    clusterBorder: mixDiagramColors(bg, accent, 0.3),
  };
}

export type DiagramStyleValidation =
  | { ok: true; value: ResolvedDiagramStyle }
  | { ok: false; errors: string[] };

export function validateDiagramStyle(input: unknown = {}): DiagramStyleValidation {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['图表样式必须是对象'] };
  for (const key of Object.keys(input)) {
    if (!STYLE_KEYS.includes(key)) errors.push('未知的图表样式字段：' + key);
  }
  const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const value = input[key];
    if (value === undefined) return fallback;
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) return value as T;
    errors.push(key + ' 的值无效');
    return fallback;
  };
  const num = (key: 'fontSize' | 'radius', fallback: number): number => {
    const value = input[key];
    if (value === undefined) return fallback;
    const { min, max } = DIAGRAM_LIMITS[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) return value;
    errors.push(key + ' 必须在 ' + min + ' 到 ' + max + ' 之间');
    return fallback;
  };

  const preset = pick('preset', Object.keys(DIAGRAM_PRESETS) as DiagramPresetId[], 'clean-light');
  const font = pick('font', ['sans', 'serif', 'mono'] as const, 'sans');
  const look = pick('look', ['classic', 'handDrawn'] as const, 'classic');
  const curve = pick('curve', ['basis', 'linear', 'stepAfter'] as const, 'basis');
  const density = pick('density', ['compact', 'standard', 'loose'] as const, 'standard');
  const fontSize = num('fontSize', 15);
  const radius = num('radius', 8);

  let primaryColor: string | undefined;
  if (input.primaryColor !== undefined) {
    const c = normalizeDiagramColor(input.primaryColor);
    if (c) primaryColor = c;
    else errors.push('primaryColor 必须是 #rgb 或 #rrggbb 格式的颜色');
  }

  const overrides: Partial<DiagramColors> = {};
  if (input.colors !== undefined) {
    if (!isRecord(input.colors)) errors.push('colors 必须是对象');
    else {
      for (const key of Object.keys(input.colors)) {
        if (!(COLOR_KEYS as readonly string[]).includes(key)) {
          errors.push('未知的颜色字段：' + key);
          continue;
        }
        const value = input.colors[key];
        if (value === undefined) continue;
        const c = normalizeDiagramColor(value);
        if (c) overrides[key as keyof DiagramColors] = c;
        else errors.push('colors.' + key + ' 必须是 #rgb 或 #rrggbb 格式的颜色');
      }
    }
  }
  if (errors.length) return { ok: false, errors };

  const presetBase = DIAGRAM_PRESETS[preset].base;
  let colors = primaryColor ? deriveDiagramColorsFromPrimary(primaryColor) : deriveDiagramColors(presetBase);
  if (overrides.background !== undefined || overrides.text !== undefined) {
    const bg = overrides.background ?? colors.background;
    const fg = overrides.text ?? colors.text;
    colors = deriveDiagramColors({ bg, fg, accent: colors.accent });
  }
  colors = { ...colors, ...overrides };
  const value: ResolvedDiagramStyle = { preset, colors, font, fontSize, radius, look, curve, density };
  if (primaryColor) value.primaryColor = primaryColor;
  return { ok: true, value };
}

export function resolveDiagramStyle(input: DiagramStyle = {}): ResolvedDiagramStyle {
  const result = validateDiagramStyle(input);
  if (!result.ok) throw new DiagramStyleError(result.errors);
  return result.value;
}

export interface DiagramMermaidConfig extends Record<string, unknown> {
  theme: 'base';
  themeVariables: Record<string, string | number | boolean>;
  themeCSS: string;
}

const SPACING: Record<DiagramDensity, number> = { compact: 30, standard: 50, loose: 80 };

/** 借鉴 modern_mermaid：base 主题 + themeVariables + 受限的 themeCSS。 */
export function createDiagramMermaidConfig(input: DiagramStyle = {}): DiagramMermaidConfig {
  const s = resolveDiagramStyle(input);
  const c = s.colors;
  const dark = isDarkDiagramColor(c.background);
  const fontFamily = DIAGRAM_FONTS[s.font].family;
  const secondary = mixDiagramColors(c.nodeFill, c.accent, 0.12);
  const tertiary = mixDiagramColors(c.background, c.accent, 0.06);

  const themeVariables: Record<string, string | number | boolean> = {
    darkMode: dark,
    background: c.background,
    primaryColor: c.nodeFill,
    mainBkg: c.nodeFill,
    nodeBkg: c.nodeFill,
    primaryBorderColor: c.nodeBorder,
    nodeBorder: c.nodeBorder,
    primaryTextColor: c.text,
    textColor: c.text,
    nodeTextColor: c.text,
    titleColor: c.text,
    secondaryColor: secondary,
    secondaryBorderColor: c.nodeBorder,
    secondaryTextColor: c.text,
    tertiaryColor: tertiary,
    tertiaryBorderColor: c.clusterBorder,
    tertiaryTextColor: c.text,
    lineColor: c.line,
    defaultLinkColor: c.line,
    arrowheadColor: c.line,
    edgeLabelBackground: c.edgeLabelBackground,
    clusterBkg: c.clusterFill,
    clusterBorder: c.clusterBorder,
    fontFamily,
    fontSize: s.fontSize + 'px',
    radius: s.radius,
    strokeWidth: 1.25,
    actorBkg: c.nodeFill,
    actorBorder: c.nodeBorder,
    actorTextColor: c.text,
    actorLineColor: c.line,
    signalColor: c.line,
    signalTextColor: c.text,
    labelBoxBkgColor: c.nodeFill,
    labelBoxBorderColor: c.nodeBorder,
    labelTextColor: c.text,
    loopTextColor: c.text,
    activationBkgColor: secondary,
    activationBorderColor: c.nodeBorder,
    noteBkgColor: tertiary,
    noteBorderColor: c.nodeBorder,
    noteTextColor: c.text,
    classText: c.text,
    stateLabelColor: c.text,
    stateBkg: c.nodeFill,
    transitionColor: c.line,
    transitionLabelColor: c.text,
    compositeBackground: c.clusterFill,
    compositeTitleBackground: c.clusterFill,
    compositeBorder: c.clusterBorder,
    specialStateColor: c.line,
    innerEndBackground: c.text,
    labelColor: c.text,
    labelBackgroundColor: c.nodeFill,
    rowOdd: c.background,
    rowEven: c.clusterFill,
    sectionBkgColor: c.clusterFill,
    altSectionBkgColor: tertiary,
    gridColor: c.clusterBorder,
    taskBkgColor: mixDiagramColors(c.background, c.accent, dark ? 0.35 : 0.25),
    taskBorderColor: c.accent,
    taskTextColor: c.text,
    taskTextLightColor: c.text,
    taskTextDarkColor: c.text,
    taskTextOutsideColor: c.text,
    activeTaskBkgColor: mixDiagramColors(c.background, c.accent, dark ? 0.45 : 0.35),
    activeTaskBorderColor: c.accent,
    doneTaskBkgColor: mixDiagramColors(c.background, c.text, 0.15),
    doneTaskBorderColor: c.nodeBorder,
    pieTitleTextColor: c.text,
    pieLegendTextColor: c.text,
    pieSectionTextColor: c.text,
    pieStrokeColor: c.background,
    pieOuterStrokeColor: c.nodeBorder,
    pieOpacity: 1,
    // 思维导图的中心节点取这两个值；默认文字色在深色下看不清。
    git0: mixDiagramColors(c.background, c.accent, dark ? 0.3 : 0.2),
    gitBranchLabel0: c.text,
  };

  const series = ['#4f7cac', '#d98b5f', '#5f9e83', '#9b7bb8', '#c9a646', '#c76d7e', '#5c9ea6', '#8a8f98'];
  series.forEach((color, i) => {
    const shade = i === 0 ? c.accent : color;
    themeVariables['pie' + (i + 1)] = mixDiagramColors(c.background, shade, dark ? 0.45 : 0.35);
    themeVariables['cScale' + i] = mixDiagramColors(c.background, shade, dark ? 0.3 : 0.2);
    themeVariables['cScaleLabel' + i] = c.text;
  });
  for (let i = 9; i <= 12; i++) {
    themeVariables['pie' + i] = mixDiagramColors(c.background, series[(i - 1) % series.length]!, dark ? 0.55 : 0.45);
  }

  // 只使用已校验的颜色；不使用 !important，保留作者的节点级样式。
  const themeCSS = [
    '.edgePath .path { stroke-linejoin: round; stroke-linecap: round; }',
    '.cluster text, .cluster-label text { fill: ' + c.text + '; }',
    '.edgeLabel text { fill: ' + mixDiagramColors(c.background, c.text, 0.9) + '; }',
    '.actor { stroke-width: 1.25px; }',
    // 思维导图圆形节点的文字从圆心起排，需要居中。
    '.mindmap-node circle ~ .label text { text-anchor: middle; }',
  ].join('\n');

  return {
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    theme: 'base',
    themeVariables,
    themeCSS,
    fontFamily,
    fontSize: s.fontSize,
    look: s.look,
    handDrawnSeed: 1,
    layout: 'dagre',
    flowchart: {
      htmlLabels: false,
      curve: s.curve,
      nodeSpacing: SPACING[s.density],
      rankSpacing: SPACING[s.density],
    },
    secure: [
      'secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges',
      'theme', 'themeVariables', 'themeCSS', 'fontFamily', 'fontSize', 'look', 'layout', 'htmlLabels', 'flowchart',
    ],
  };
}

const GLOBAL_STYLE_KEYS = ['theme', 'themeVariables', 'themeCSS', 'fontFamily', 'fontSize', 'look', 'layout', 'htmlLabels', 'flowchart'];

/** 检测源码中会被面板覆盖的全局样式设置；不修改源码。 */
export function detectDiagramStyleOverrides(source: string): string[] {
  const found = new Set<string>();
  const blocks: string[] = [];
  const directive = /%%\{\s*(?:init|initialize)\s*:([\s\S]*?)\}%%/g;
  let match: RegExpExecArray | null;
  while ((match = directive.exec(source))) blocks.push(match[1] ?? '');
  const front = /^\uFEFF?\s*---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(source);
  if (front) blocks.push(front[1] ?? '');
  for (const block of blocks) {
    for (const key of GLOBAL_STYLE_KEYS) {
      const re = new RegExp('(?:^|[\\s,{])[\'"]?' + key + '[\'"]?\\s*:');
      if (re.test(block)) found.add(key);
    }
  }
  return GLOBAL_STYLE_KEYS.filter((key) => found.has(key));
}
