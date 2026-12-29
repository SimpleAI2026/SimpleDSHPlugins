import ForceGraph from 'force-graph';
import type { ForceGraphFactory } from '../../../libs/graph/force-graph-types.ts';

export const createForceGraph: ForceGraphFactory = (el) => new ForceGraph(el);
