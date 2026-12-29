import { scopeCss } from '../ui/style.ts';
import graph from './graph.css';

/** 关系图样式；需与 ui/styles.ts 的公共样式一起使用。 */
export const graphCss = (scope: string): string => scopeCss(graph, scope);

import forceGraph from './force-graph.css';

/** ForceGraphView 样式；需与 ui/styles.ts 的公共样式一起使用。 */
export const forceGraphCss = (scope: string): string => scopeCss(forceGraph, scope);
