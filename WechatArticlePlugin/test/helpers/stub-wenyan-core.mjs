// 测试替身：themes.ts 只在真正渲染/解析主题时调用这些函数，UI 测试不需要它。
export function registerAllBuiltInThemes() {}
export function registerBuiltInHlThemes() {}
export function getAllHlThemes() { return []; }
export function getHlTheme() { return undefined; }
export function getTheme() { return undefined; }
export function createWenyanCore() { throw new Error('createWenyanCore is not used in this test'); }
export function createBrowserMermaidRenderer() { throw new Error('createBrowserMermaidRenderer is not used in this test'); }
