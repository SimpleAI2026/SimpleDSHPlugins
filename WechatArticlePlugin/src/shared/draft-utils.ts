/** 标题派生：取 Markdown 中第一处一级标题，不解析其余结构。Host 与 Client 共用。 */
export function deriveDraftTitle(markdown: string, fallback = '未命名文章'): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  const title = match?.[1]?.replace(/\s+#+\s*$/, '').trim() ?? '';
  return title || fallback;
}
