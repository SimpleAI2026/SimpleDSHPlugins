'use strict';
const ah = require('node:async_hooks');
const fs = require('node:fs');
const traceFile = process.env.KB_WORKER_TRACE_FILE;

if (traceFile) {
  let active = 0;
  const started = new WeakSet();
  const stopped = new WeakSet();
  const write = (obj) => {
    try { fs.appendFileSync(traceFile, JSON.stringify({ ...obj, ts: Date.now(), pid: process.pid }) + '\n'); } catch {}
  };
  const hook = ah.createHook({
    init(id, type, trigger, resource) {
      if (type !== 'WORKER' || !resource) return;
      if (typeof resource.startThread === 'function') {
        const origStart = resource.startThread;
        resource.startThread = function (...args) {
          const stack = String(new Error('worker-start').stack || '').split('\n').slice(1, 14);
          if (!started.has(this)) {
            started.add(this);
            active += 1;
          }
          write({ event: 'worker-start', active, stack });
          return origStart.apply(this, args);
        };
      }
      if (typeof resource.stopThread === 'function') {
        const origStop = resource.stopThread;
        resource.stopThread = function (...args) {
          if (!stopped.has(this)) {
            stopped.add(this);
            active = Math.max(0, active - 1);
            write({ event: 'worker-stop', active });
          }
          return origStop.apply(this, args);
        };
      }
    },
  });
  hook.enable();
}
