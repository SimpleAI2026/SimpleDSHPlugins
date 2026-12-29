import { parentPort } from 'node:worker_threads';
import { computeForceLayout, type ForceLayoutInput } from './graph-layout-core.ts';

interface RunMessage {
  type: 'run';
  jobId: string;
  layoutKey: string;
  input: ForceLayoutInput;
}

if (!parentPort) {
  throw new Error('graph-layout-worker must be started inside worker_threads');
}

const port = parentPort;

port.on('message', (msg: RunMessage) => {
  if (!msg || msg.type !== 'run') return;
  try {
    const result = computeForceLayout(msg.input);
    port.postMessage(
      { type: 'done', jobId: msg.jobId, layoutKey: msg.layoutKey, positions: result.positions, ticks: result.ticks },
      [result.positions.buffer as ArrayBuffer],
    );
  } catch (err) {
    port.postMessage({
      type: 'error',
      jobId: msg.jobId,
      layoutKey: msg.layoutKey,
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
