import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { GraphData } from '../shared/contracts.ts';
import { KbError } from './errors.ts';
import { LAYOUT_VERSION, computeSeedPositions, createChunkedLayout, layoutParamsForCount } from './graph-layout-core.ts';

export const compareCodeUnitStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface PositionsRecord {
  [id: string]: [number, number];
}

interface WorkerLike {
  postMessage(msg: unknown, transferList?: unknown[]): void;
  on(event: string, listener: (...args: never[]) => void): unknown;
  once?(event: string, listener: (...args: never[]) => void): unknown;
  terminate(): Promise<number> | number;
}

export interface LayoutManagerOptions {
  prelayoutEnabled?: boolean;
  persistentIndexCache?: boolean;
  timeoutMs?: number;
  workerPath?: string;
  workerFactory?: (workerPath: string) => WorkerLike;
}

interface PendingJob {
  jobId: string;
  layoutKey: string;
  resolve: (flat: ArrayLike<number>) => void;
  reject: (err: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
  epoch: number;
}

export function computeGraphLayoutKey(graph: GraphData): string {
  const nodeIds = graph.nodes.map((n) => n.id).sort(compareCodeUnitStr);
  const edgeKeys = graph.edges.map((e) => `${e.source}\u0000${e.target}`).sort(compareCodeUnitStr);
  const hash = createHash('sha1');
  hash.update(`v${LAYOUT_VERSION}\n`);
  hash.update(nodeIds.join('\u0000'));
  hash.update('\u0001');
  hash.update(edgeKeys.join('\u0001'));
  return hash.digest('hex').slice(0, 32);
}

function positionsToRecord(ids: string[], flat: ArrayLike<number>): PositionsRecord {
  const out: PositionsRecord = {};
  for (let i = 0; i < ids.length; i++) {
    const x = Number(flat[2 * i]);
    const y = Number(flat[2 * i + 1]);
    out[ids[i]!] = [Number.isFinite(x) ? Math.round(x * 10) / 10 : 0, Number.isFinite(y) ? Math.round(y * 10) / 10 : 0];
  }
  return out;
}

export function flatSeedRecord(graph: GraphData): PositionsRecord {
  const ids = graph.nodes.map((n) => n.id).sort(compareCodeUnitStr);
  const groups = graph.nodes.map((n) => n.group);
  const flat = computeSeedPositions(ids.length, groups);
  return positionsToRecord(ids, flat);
}

export class LayoutManager {
  private options: LayoutManagerOptions;
  private worker: WorkerLike | null = null;
  private workerReady = false;
  private memoryCache = new Map<string, PositionsRecord>();
  private inFlight = new Map<string, Promise<PositionsRecord>>();
  private epochs = new Map<string, number>();
  private pendingJobs = new Map<string, PendingJob>();
  private activeTimeouts = new Set<ReturnType<typeof setTimeout>>();
  private workerFailures = 0;
  private jobCounter = 0;
  private disposed = false;

  constructor(options: LayoutManagerOptions = {}) {
    this.options = options;
  }

  private workerFilePath(): string {
    if (this.options.workerPath) return this.options.workerPath;
    return fileURLToPath(new URL('./graph-layout-worker.js', import.meta.url));
  }

  layoutKeyOf(graph: GraphData): string {
    return computeGraphLayoutKey(graph);
  }

  memorySize(): number {
    return this.memoryCache.size;
  }

  activeWorkerCount(): number {
    return this.worker ? 1 : 0;
  }

  clearMemoryCacheForLayout(layoutKey: string): void {
    this.memoryCache.delete(layoutKey);
  }

  private touchMemoryCache(key: string, value: PositionsRecord): void {
    if (this.memoryCache.has(key)) this.memoryCache.delete(key);
    this.memoryCache.set(key, value);
    while (this.memoryCache.size > 12) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest === undefined) break;
      this.memoryCache.delete(oldest);
    }
  }

  async getLayout(input: {
    graph: GraphData;
    vaultRoot: string;
    force?: boolean;
    signal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<{ layoutKey: string; state: 'ready' | 'disabled'; positions: PositionsRecord }> {
    if (this.disposed) throw new KbError('CANCELLED', 'Layout manager disposed');
    const graph = input.graph;
    const layoutKey = computeGraphLayoutKey(graph);
    if (this.options.prelayoutEnabled === false) {
      return { layoutKey, state: 'disabled', positions: {} };
    }

    const work = this.getOrCompute(layoutKey, graph, input.force === true, input.vaultRoot, input.timeoutMs);
    const positions = await waitForPromiseCancelable(work, input.signal);
    if (this.disposed) throw new KbError('CANCELLED', 'Layout manager disposed');
    return { layoutKey, state: 'ready', positions };
  }

  private async getOrCompute(layoutKey: string, graph: GraphData, force: boolean, vaultRoot: string, timeoutMs?: number): Promise<PositionsRecord> {
    if (!force) {
      const cached = this.memoryCache.get(layoutKey);
      if (cached) {
        this.touchMemoryCache(layoutKey, cached);
        return cached;
      }
      if (this.options.persistentIndexCache) {
        const disk = await this.readDiskLayout(vaultRoot, layoutKey, graph);
        if (disk) {
          this.touchMemoryCache(layoutKey, disk);
          return disk;
        }
      }
    }

    const existing = this.inFlight.get(layoutKey);
    if (existing && !force) return existing;

    const epoch = (this.epochs.get(layoutKey) ?? 0) + 1;
    this.epochs.set(layoutKey, epoch);

    const promise = this.computeWithFallback(layoutKey, graph, timeoutMs).then((positions) => {
      if (this.epochs.get(layoutKey) === epoch && !this.disposed) {
        this.touchMemoryCache(layoutKey, positions);
        if (this.options.persistentIndexCache) void this.writeDiskLayout(vaultRoot, layoutKey, graph, positions).catch(() => {});
      }
      return positions;
    }).finally(() => {
      if (this.inFlight.get(layoutKey) === promise) this.inFlight.delete(layoutKey);
    });
    promise.catch(() => {});
    this.inFlight.set(layoutKey, promise);
    return promise;
  }

  private async computeWithFallback(layoutKey: string, graph: GraphData, timeoutMs?: number): Promise<PositionsRecord> {
    if (this.workerFailures >= 3) {
      return this.runChunkedFallback(graph);
    }
    try {
      const flat = await this.runWorkerJob(layoutKey, graph, timeoutMs);
      this.workerFailures = 0;
      return positionsToRecord(graph.nodes.map((n) => n.id), flat);
    } catch (err) {
      if (this.disposed || (err instanceof KbError && err.code === 'CANCELLED' && err.message === 'Layout manager disposed')) {
        throw err;
      }
      this.workerFailures++;
      await this.teardownWorker();
      return this.runChunkedFallback(graph);
    }
  }

  private buildWorkerInput(graph: GraphData): { count: number; edges: number[]; groups: string[]; initial?: Float64Array } {
    const nodes = graph.nodes;
    const indexById = new Map<string, number>();
    for (let i = 0; i < nodes.length; i++) indexById.set(nodes[i]!.id, i);
    const edges: number[] = [];
    for (const e of graph.edges) {
      const s = indexById.get(e.source);
      const t = indexById.get(e.target);
      if (s === undefined || t === undefined || s === t) continue;
      edges.push(s, t);
    }
    return { count: nodes.length, edges, groups: nodes.map((n) => n.group) };
  }

  private ensureWorker(): WorkerLike {
    if (this.worker && this.workerReady) return this.worker;
    const factory = this.options.workerFactory ?? ((p: string) => new Worker(p) as unknown as WorkerLike);
    const w = factory(this.workerFilePath());
    this.worker = w;
    this.workerReady = true;
    w.on('message', ((raw: unknown) => {
      const msg = raw as { type?: string; jobId?: string; positions?: ArrayLike<number>; message?: string };
      if (!msg || !msg.jobId) return;
      const job = this.pendingJobs.get(msg.jobId);
      if (!job) return;
      if (msg.type === 'done' && msg.positions) {
        this.pendingJobs.delete(msg.jobId);
        clearTimeout(job.timer);
        this.activeTimeouts.delete(job.timer);
        job.resolve(msg.positions);
      } else {
        this.pendingJobs.delete(msg.jobId);
        clearTimeout(job.timer);
        this.activeTimeouts.delete(job.timer);
        job.reject(new Error(msg.message || 'Worker layout error'));
      }
    }) as never);
    w.on('error', ((err: unknown) => {
      this.failAllPendingJobs(err instanceof Error ? err : new Error(String(err)));
    }) as never);
    w.on('exit', ((code: number) => {
      if (code !== 0 || this.pendingJobs.size > 0) {
        this.failAllPendingJobs(new Error(`Layout worker exited with code ${code}`));
      }
      if (this.worker === w) { this.worker = null; this.workerReady = false; }
    }) as never);
    return w;
  }

  private runWorkerJob(layoutKey: string, graph: GraphData, timeoutMs?: number): Promise<ArrayLike<number>> {
    const w = this.ensureWorker();
    const jobId = `job-${++this.jobCounter}-${randomUUID().slice(0, 6)}`;
    const limitMs = timeoutMs ?? this.options.timeoutMs ?? 15000;

    return new Promise<ArrayLike<number>>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pendingJobs.has(jobId)) return;
        this.pendingJobs.delete(jobId);
        this.activeTimeouts.delete(timer);
        reject(new Error('Layout worker timed out'));
        void this.teardownWorker();
      }, limitMs);
      this.activeTimeouts.add(timer);
      const pending: PendingJob = {
        jobId,
        layoutKey,
        resolve,
        reject,
        timer,
        epoch: this.epochs.get(layoutKey) ?? 0,
      };
      this.pendingJobs.set(jobId, pending);
      try {
        w.postMessage({
          type: 'run',
          jobId,
          layoutKey,
          input: this.buildWorkerInput(graph),
        });
      } catch (err) {
        clearTimeout(timer);
        this.activeTimeouts.delete(timer);
        this.pendingJobs.delete(jobId);
        reject(err);
      }
    });
  }

  private failAllPendingJobs(err: unknown): void {
    for (const [jobId, job] of [...this.pendingJobs.entries()]) {
      this.pendingJobs.delete(jobId);
      clearTimeout(job.timer);
      this.activeTimeouts.delete(job.timer);
      job.reject(err);
    }
  }

  private async teardownWorker(): Promise<void> {
    this.failAllPendingJobs(new KbError('CANCELLED', 'Layout worker terminated'));
    const w = this.worker;
    this.worker = null;
    this.workerReady = false;
    if (w) {
      try { await w.terminate(); } catch {}
    }
  }

  private fallbackChain: Promise<unknown> = Promise.resolve();

  private runChunkedFallback(graph: GraphData): Promise<PositionsRecord> {
    const run = this.fallbackChain.then(async () => {
      if (this.disposed) throw new KbError('CANCELLED', 'Layout manager disposed');
      const input = this.buildWorkerInput(graph);
      const stepper = createChunkedLayout({ count: input.count, edges: input.edges, groups: input.groups });
      while (!this.disposed) {
        const r = stepper.step(12);
        if (r.done) break;
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const flat = stepper.result();
      return positionsToRecord(graph.nodes.map((n) => n.id), flat);
    });
    this.fallbackChain = run.catch(() => {});
    return run;
  }

  private layoutFilePath(vaultRoot: string, layoutKey: string): string {
    return path.join(vaultRoot, '.foam', 'cache', `layout-${layoutKey}.json`);
  }

  private async readDiskLayout(vaultRoot: string, layoutKey: string, graph: GraphData): Promise<PositionsRecord | null> {
    try {
      const file = this.layoutFilePath(vaultRoot, layoutKey);
      const raw = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(raw) as { layoutKey?: string; nodeCount?: number; positions?: PositionsRecord };
      if (!parsed || parsed.layoutKey !== layoutKey || parsed.nodeCount !== graph.nodes.length || !parsed.positions || typeof parsed.positions !== 'object') return null;
      const out: PositionsRecord = {};
      for (const node of graph.nodes) {
        const pair = parsed.positions[node.id];
        if (!Array.isArray(pair) || pair.length !== 2 || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) return null;
        out[node.id] = [pair[0], pair[1]];
      }
      return out;
    } catch {
      return null;
    }
  }

  private async writeDiskLayout(vaultRoot: string, layoutKey: string, graph: GraphData, positions: PositionsRecord): Promise<void> {
    try {
      const cacheDir = path.join(vaultRoot, '.foam', 'cache');
      await fs.mkdir(cacheDir, { recursive: true });
      const target = this.layoutFilePath(vaultRoot, layoutKey);
      const tmp = path.join(cacheDir, `.layout-${process.pid}-${randomUUID()}.tmp`);
      const payload = JSON.stringify({ layoutKey, nodeCount: graph.nodes.length, positions });
      try {
        await fs.writeFile(tmp, payload, { flag: 'wx' });
        await fs.rename(tmp, target);
      } catch (err) {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw err;
      }
      await this.pruneOldLayouts(cacheDir, 4);
    } catch {
      // Disk layout cache is best-effort
    }
  }

  private async pruneOldLayouts(cacheDir: string, keep: number): Promise<void> {
    const entries = await fs.readdir(cacheDir).catch(() => [] as string[]);
    const files = entries.filter((name) => name.startsWith('layout-') && name.endsWith('.json'));
    if (files.length <= keep) return;
    const withStat = await Promise.all(files.map(async (name) => {
      const full = path.join(cacheDir, name);
      const st = await fs.stat(full).catch(() => null);
      return { full, mtime: st ? st.mtimeMs : 0 };
    }));
    withStat.sort((a, b) => b.mtime - a.mtime);
    for (const item of withStat.slice(keep)) {
      await fs.rm(item.full, { force: true }).catch(() => {});
    }
  }

  async disposeVault(vaultRoot: string): Promise<void> {
    this.failAllPendingJobs(new KbError('CANCELLED', 'Vault disposed'));
    await this.teardownWorker();
    void vaultRoot;
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const timer of this.activeTimeouts) clearTimeout(timer);
    this.activeTimeouts.clear();
    this.failAllPendingJobs(new KbError('CANCELLED', 'Layout manager disposed'));
    await this.teardownWorker();
    this.inFlight.clear();
    this.memoryCache.clear();
  }
}

export function waitForPromiseCancelable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new KbError('CANCELLED', 'Request cancelled'));
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new KbError('CANCELLED', 'Request cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => { if (done) return; done = true; cleanup(); resolve(val); },
      (err) => { if (done) return; done = true; cleanup(); reject(err); },
    );
  });
}
