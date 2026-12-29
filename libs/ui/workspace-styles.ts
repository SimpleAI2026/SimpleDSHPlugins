import { scopeCss } from './style.ts';
import workspace from './workspace.css';

/** 树、列表弹窗、分隔条样式；需与 ui/styles.ts 的公共样式一起使用。 */
export const workspaceCss = (scope: string): string => scopeCss(workspace, scope);
