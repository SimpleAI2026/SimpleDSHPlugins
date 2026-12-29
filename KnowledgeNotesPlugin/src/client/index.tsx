import type { Context } from '@deepseek-ai/cordis';
import { registerPanel } from '../../../libs/client/panel.ts';
import { forceGraphCss } from '../../../libs/graph/styles.ts';
import { markdownCss } from '../../../libs/markdown/styles.ts';
import { diagramCss } from '../../../libs/ui/styles.ts';
import { workspaceCss } from '../../../libs/ui/workspace-styles.ts';
import { KnowledgeWorkbench } from './KnowledgeWorkbench.tsx';
import styles from './styles.css';

export const PANEL_KEY = 'knowledge-notes';
export const PANEL_LABEL = '笔记';
/** 公共样式的作用域名，与面板根节点的 data-dshx 一致。 */
export const UI_SCOPE = 'knowledge-notes';
export const name = 'knowledge-notes-client';
export const inject = ['slots'];

function NotesIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8 7h6M8 11h8" />
    </svg>
  );
}

export function apply(ctx: Context): void {
  registerPanel(ctx, {
    plugin: 'dsh-knowledge-notes-plugin',
    panelKey: PANEL_KEY,
    label: PANEL_LABEL,
    order: 35,
    icon: NotesIcon,
    css: [diagramCss(UI_SCOPE), workspaceCss(UI_SCOPE), markdownCss(UI_SCOPE), forceGraphCss(UI_SCOPE), styles].join('\n'),
    render: (returnToChat) => <KnowledgeWorkbench scope={UI_SCOPE} onReturnToChat={returnToChat} />,
  });
}

export default { name, inject, apply };
