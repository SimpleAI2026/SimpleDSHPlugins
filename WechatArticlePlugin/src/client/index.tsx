import type { Context } from '@deepseek-ai/cordis';
import { registerPanel } from '../../../libs/client/panel.ts';
import { sharedCss } from '../../../libs/ui/styles.ts';
import { WechatWorkbench } from './WechatWorkbench.tsx';
import styles from './styles.css';

export const PANEL_KEY = 'wechat-article';
export const PANEL_LABEL = '文章排版';
/** 公共样式的作用域名，与面板根节点的 data-dshx 一致。 */
export const UI_SCOPE = 'wechat-article';
export const name = 'wechat-article-client';
export const inject = ['slots'];

function ArticleIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8M8 17h8" />
    </svg>
  );
}

export function apply(ctx: Context): void {
  registerPanel(ctx, {
    plugin: 'dsh-wechat-article-plugin',
    panelKey: PANEL_KEY,
    label: PANEL_LABEL,
    order: 36,
    icon: ArticleIcon,
    css: `${sharedCss(UI_SCOPE)}\n${styles}`,
    render: (returnToChat) => <WechatWorkbench scope={UI_SCOPE} onReturnToChat={returnToChat} />,
  });
}

export default { name, inject, apply };
