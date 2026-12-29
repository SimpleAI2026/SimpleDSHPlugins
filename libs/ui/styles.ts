import { scopeCss } from './style.ts';
import components from './components.css';
import tokens from './tokens.css';
import diagram from './diagram.css';

/** 公共样式（令牌 + 基础组件），限定在指定插件的作用域内。 */
export const sharedCss = (scope: string): string => scopeCss(`${tokens}\n${components}`, scope);

/** 图表界面样式；包含基础公共样式，仅由使用图表能力的插件引入。 */
export const diagramCss = (scope: string): string => scopeCss(`${tokens}\n${components}\n${diagram}`, scope);
