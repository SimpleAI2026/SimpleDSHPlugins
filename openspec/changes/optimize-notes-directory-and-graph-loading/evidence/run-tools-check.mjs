import fs from 'node:fs/promises';

const bundlePath = process.argv[2];
const vaultRoot = process.argv[3];
const outPath = process.argv[4];

const mod = await import(bundlePath + '?t=' + Date.now());
const tools = new Map();
const preExec = [];
const routes = new Map();
const effects = [];

const ctx = {
  storageDomain: {
    async open(spec) {
      let value = structuredClone(spec.global.initial);
      return {
        global: {
          get: () => value,
          set: async (next) => { value = structuredClone(next); },
        },
        close: async () => {},
      };
    },
  },
  tools: {
    register(t) {
      tools.set(t.name, t);
      return () => tools.delete(t.name);
    },
  },
  get(key) {
    if (key === 'connection') {
      return { fetch: { register(r) { routes.set(r.path, r); return async () => { routes.delete(r.path); }; } } };
    }
    return undefined;
  },
  inject(deps, fn) {
    if (deps.includes('connection')) fn(ctx);
  },
  on(event, listener) {
    if (event === 'tools/pre-execute') preExec.push(listener);
    return () => {};
  },
  effect(fn) {
    const d = fn();
    if (typeof d === 'function') effects.push(d);
  },
};

(mod.apply ?? mod.default.apply)(ctx, { agentWriteEnabled: true });

const expectedNames = ['kb_append', 'kb_backlinks', 'kb_create', 'kb_list', 'kb_read', 'kb_search', 'kb_update'];
const actualNames = [...tools.keys()].sort();

const route = routes.get('/api/knowledge-notes');
const addResp = await route.fetch(new Request('http://127.0.0.1/api/knowledge-notes', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ contractVersion: 2, action: 'vault.add', payload: { rootPath: vaultRoot, name: 'feature' } }),
}));
const addRes = await addResp.json();
const vid = addRes.result.id;

// Ensure metadata indexed so backlinks/tags/search warm
await route.fetch(new Request('http://127.0.0.1/api/knowledge-notes', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ contractVersion: 2, action: 'overview.get', vaultId: vid, payload: {} }),
}));

async function callTool(name, args) {
  const t = tools.get(name);
  if (!t) throw new Error(`missing tool ${name}`);
  const fn = t.execute ?? t.handler ?? t.run;
  if (typeof fn !== 'function') throw new Error(`tool ${name} has no execute fn; keys=${Object.keys(t)}`);
  return fn.call(t, args, { signal: new AbortController().signal, toolCallId: 'tc-1' });
}

function parseToolResult(r) {
  if (typeof r === 'string') return JSON.parse(r);
  if (r && Array.isArray(r.content)) {
    const txt = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
    try { return JSON.parse(txt); } catch { return { text: txt, raw: r }; }
  }
  return r;
}

const readChecks = {};
for (const [name, args] of [
  ['kb_list', { vaultId: vid }],
  ['kb_read', { vaultId: vid, path: 'a/dup.md' }],
  ['kb_search', { vaultId: vid, query: 'Dup' }],
  ['kb_backlinks', { vaultId: vid, path: 'old-target.md' }],
]) {
  try {
    readChecks[name] = parseToolResult(await callTool(name, args));
  } catch (e) {
    readChecks[name] = { error: String(e) };
  }
}

const gateResults = {};
for (const name of expectedNames) {
  let nextCalled = false;
  const next = async () => { nextCalled = true; return { kind: 'allow' }; };
  const results = [];
  for (const l of preExec) {
    results.push(await l({ name, args: { vaultId: vid, path: 'gate-probe.md', content: 'x' } }, next));
  }
  const askOut = results.find((r) => r && typeof r === 'object' && r.kind === 'ask');
  gateResults[name] = {
    nextCalled,
    askReturned: Boolean(askOut),
    isAskBlock: Boolean(askOut) && nextCalled === false,
    passesThrough: nextCalled === true,
    reason: askOut?.reason,
  };
}

for (const d of effects.splice(0)) { try { await d(); } catch {} }

const writeTools = ['kb_create', 'kb_update', 'kb_append'];
const readTools = ['kb_list', 'kb_search', 'kb_read', 'kb_backlinks'];
const allNamesMatch = JSON.stringify(actualNames) === JSON.stringify(expectedNames);
const writeGateOk = writeTools.every((n) => gateResults[n]?.isAskBlock);
const readGateOk = readTools.every((n) => gateResults[n]?.passesThrough);
const readExecOk = readTools.every((n) => readChecks[n] && !readChecks[n].error && readChecks[n].ok !== false);

const report = {
  bundlePath,
  actualNames,
  allNamesMatch,
  writeGateOk,
  readGateOk,
  readExecOk,
  gateResults,
  readSummary: Object.fromEntries(Object.entries(readChecks).map(([k, v]) => [k, JSON.stringify(v).slice(0, 400)])),
  pass: allNamesMatch && writeGateOk && readGateOk && readExecOk,
};
await fs.writeFile(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: report.pass, allNamesMatch, writeGateOk, readGateOk, readExecOk, actualNames, readSummary: report.readSummary }, null, 2));
process.exit(report.pass ? 0 : 1);
