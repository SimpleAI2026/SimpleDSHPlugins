/** 对任一草稿做复制与导出时用到的渲染和剪贴板工具（不依赖 React）。 */
import type { ArticleDraft } from '../shared/contracts.ts';
import { EXPOSED_THEMES } from '../shared/themes.ts';
import { renderArticleInClient, type ClientRenderOutput } from './renderer-client.ts';

export class ThemeUnavailableError extends Error {
  constructor(themeId: string) {
    super(`主题「${themeId}」不可用，请先为该草稿重新选择主题`);
    this.name = 'ThemeUnavailableError';
  }
}

/** 渲染结果由哪些内容决定；键相同时可以复用预览结果。 */
export function renderKey(draft: ArticleDraft): string {
  return JSON.stringify([draft.id, draft.markdown, draft.sourcePath ?? '', draft.themeId, draft.themeParams, draft.linkToFootnote]);
}

let tail: Promise<unknown> = Promise.resolve();

/** Mermaid 用全局实例：预览与按需渲染排队执行。 */
export function renderDraft(draft: ArticleDraft, signal?: AbortSignal): Promise<ClientRenderOutput> {
  const task = async () => {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const theme = EXPOSED_THEMES.find((t) => t.id === draft.themeId);
    if (!theme) throw new ThemeUnavailableError(draft.themeId);
    return renderArticleInClient(
      {
        markdown: draft.markdown,
        sourcePath: draft.sourcePath,
        themeId: theme.id,
        themeParams: draft.themeParams,
        linkToFootnote: draft.linkToFootnote,
      },
      { signal },
    );
  };
  const next = tail.then(task, task);
  tail = next.catch(() => {});
  return next;
}

export function plainTextFromHtml(html: string): string {
  return new window.DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

/**
 * 写剪贴板。内容以 Promise 传给 ClipboardItem，write 在点击处理中同步发起，
 * 异步读取草稿或渲染不会丢掉用户手势。调用方必须在任何 await 之前调用本函数。
 */
export async function writeClipboard(parts: Record<string, Promise<string>>): Promise<void> {
  const entries = Object.entries(parts);
  // 下面任何一条路径提前失败时，这些 Promise 仍需有人处理拒绝。
  for (const [, text] of entries) text.catch(() => {});

  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    const [type, text] = entries[0]!;
    if (entries.length === 1 && type === 'text/plain' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(await text);
      return;
    }
    throw new Error('当前环境不支持写入剪贴板');
  }

  let failure: unknown;
  const blobs = entries.map(([type, text]) => {
    const blob = text.then(
      (value) => new Blob([value], { type }),
      (err: unknown) => {
        failure = err;
        throw err;
      },
    );
    blob.catch(() => {});
    return [type, blob] as const;
  });
  try {
    await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(blobs))]);
  } catch (err) {
    // 浏览器只给出笼统的写入错误，优先抛出内容生成阶段的原因。
    throw failure ?? err;
  }
}
