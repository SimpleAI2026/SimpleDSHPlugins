import { scopeCss } from '../ui/style.ts';
import markdown from './markdown.css';

/** Markdown 阅读样式；需与 ui/styles.ts 的公共样式一起使用。 */
export const markdownCss = (scope: string): string => scopeCss(markdown, scope);
