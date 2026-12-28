import {
  getAllHlThemes,
  getHlTheme,
  getTheme,
  registerAllBuiltInThemes,
  registerBuiltInHlThemes,
} from '@wenyan-md/core';
import * as csstree from 'css-tree';
import type { ExposedThemeId, ThemeDescriptor, ThemeParams } from './contracts.ts';

let registered = false;

export function ensureThemesRegistered(): void {
  if (registered) return;
  registerAllBuiltInThemes();
  registerBuiltInHlThemes();
  registered = true;
}

export const EXPOSED_THEMES: readonly ThemeDescriptor[] = [
  {
    id: 'default',
    name: '经典默认 (Default)',
    description: '文颜默认公众号排版主题，简洁清晰、通用性强',
    license: 'Apache-2.0 (@wenyan-md/core)',
    defaultPrimaryColor: '#3f51b5',
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true,
  },
  {
    id: 'orangeheart',
    name: '暖橙之心 (OrangeHeart)',
    description: '温暖橙色调科技与深度长文排版主题',
    license: 'MIT (Typora OrangeHeart via @wenyan-md/core)',
    defaultPrimaryColor: '#ef7060',
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true,
  },
  {
    id: 'lapis',
    name: '青金石 (Lapis)',
    description: '雅致青蓝学术与技术博客主题（含 CSS 变量静态展开）',
    license: 'MIT (Typora Lapis via @wenyan-md/core)',
    defaultPrimaryColor: '#4870ac',
    defaultFontSize: 15,
    supportsPrimaryColor: true,
    supportsFontSize: true,
  },
];

export const EXPOSED_THEME_IDS = new Set<string>(EXPOSED_THEMES.map((t) => t.id));

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function validateThemeId(themeId: string): ExposedThemeId {
  if (!EXPOSED_THEME_IDS.has(themeId)) {
    throw new Error(`UNKNOWN_THEME: "${themeId}" is not in the audited theme set (${[...EXPOSED_THEME_IDS].join(', ')})`);
  }
  return themeId as ExposedThemeId;
}

export function validateThemeParams(params?: ThemeParams): ThemeParams {
  if (!params) return {};
  const validated: ThemeParams = {};
  if (params.primaryColor !== undefined && params.primaryColor !== '') {
    if (typeof params.primaryColor !== 'string' || !HEX_COLOR_RE.test(params.primaryColor.trim())) {
      throw new Error('INVALID_THEME_PARAM: primaryColor must be a 6-digit hex color like #4870ac');
    }
    validated.primaryColor = params.primaryColor.trim();
  }
  if (params.fontSize !== undefined) {
    if (typeof params.fontSize !== 'number' || !Number.isFinite(params.fontSize) || params.fontSize < 13 || params.fontSize > 20) {
      throw new Error('INVALID_THEME_PARAM: fontSize must be a number between 13 and 20');
    }
    validated.fontSize = Math.round(params.fontSize);
  }
  return validated;
}

/**
 * Parse theme CSS with css-tree, collect :root custom properties, resolve nested var(...)
 * statically, strip :root rules, and append validated theme parameter overrides.
 */
export function resolveThemeCss(rawCss: string, themeId: ExposedThemeId, params?: ThemeParams): string {
  const validParams = validateThemeParams(params);
  const ast = csstree.parse(rawCss);
  const vars = new Map<string, string>();

  // 1. Collect :root custom properties
  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      const sel = csstree.generate(node.prelude).trim();
      if (sel === ':root' || sel === '#wenyan') {
        csstree.walk(node.block, {
          visit: 'Declaration',
          enter(decl) {
            if (decl.property.startsWith('--')) {
              vars.set(decl.property, csstree.generate(decl.value).trim());
            }
          },
        });
      }
    },
  });

  // Override --primary-color if theme uses it and user specified primaryColor
  if (validParams.primaryColor && vars.has('--primary-color')) {
    vars.set('--primary-color', validParams.primaryColor);
  }

  // 2. Resolve var(--name, fallback) recursively with cycle detection
  const resolveVarString = (input: string, stack = new Set<string>()): string => {
    return input.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, varName: string, fallback?: string) => {
      if (stack.has(varName)) {
        throw new Error(`Cyclic CSS custom property detected: ${varName}`);
      }
      const rawVal = vars.get(varName);
      if (rawVal === undefined) {
        if (fallback !== undefined) return resolveVarString(fallback.trim(), stack);
        throw new Error(`Unresolvable CSS custom property in theme "${themeId}": ${varName}`);
      }
      const nextStack = new Set(stack);
      nextStack.add(varName);
      return resolveVarString(rawVal, nextStack);
    });
  };

  // 3. Rebuild declarations with resolved values, dropping :root and custom property declarations
  const resolvedRules: string[] = [];
  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      const sel = csstree.generate(node.prelude).trim();
      if (sel === ':root') return;
      const decls: string[] = [];
      csstree.walk(node.block, {
        visit: 'Declaration',
        enter(decl) {
          if (decl.property.startsWith('--')) return;
          const valStr = csstree.generate(decl.value).trim();
          const resolvedVal = valStr.includes('var(') ? resolveVarString(valStr) : valStr;
          decls.push(`${decl.property}: ${resolvedVal}${decl.important ? ' !important' : ''};`);
        },
      });
      if (decls.length > 0) {
        resolvedRules.push(`${sel} { ${decls.join(' ')} }`);
      }
    },
  });

  // 4. Append validated parameter overrides (bypassing buggy upstream createCssModifier)
  if (validParams.fontSize) {
    resolvedRules.push(`#wenyan { font-size: ${validParams.fontSize}px; }`);
    resolvedRules.push(`#wenyan p, #wenyan li, #wenyan blockquote { font-size: ${validParams.fontSize}px; }`);
  }
  if (validParams.primaryColor) {
    const c = validParams.primaryColor;
    resolvedRules.push(`#wenyan h1, #wenyan h2, #wenyan h3, #wenyan a { color: ${c}; }`);
    resolvedRules.push(`#wenyan blockquote { border-left-color: ${c}; }`);
  }

  return resolvedRules.join('\n');
}

export async function getResolvedThemeBundle(themeId: string, params?: ThemeParams): Promise<{
  themeId: ExposedThemeId;
  themeCss: string;
  hlThemeCss: string;
}> {
  ensureThemesRegistered();
  const validId = validateThemeId(themeId);
  const theme = getTheme(validId);
  if (!theme) {
    throw new Error(`UNKNOWN_THEME: theme "${validId}" failed to load from @wenyan-md/core`);
  }
  const rawCss = await theme.getCss();
  const themeCss = resolveThemeCss(rawCss, validId, params);

  const hl = getHlTheme('github') ?? getHlTheme('solarized-light') ?? getAllHlThemes()[0];
  const hlThemeCss = hl ? await hl.getCss() : '';
  return { themeId: validId, themeCss, hlThemeCss };
}
