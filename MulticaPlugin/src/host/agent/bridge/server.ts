import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
import { AGENT_BRIDGE_MAX_MESSAGE_BYTES, AGENT_BRIDGE_VERSION, bridgeRequestSchema, type BridgeResponse } from '../../../shared/agent-bridge-protocol/index.ts';
import { DomainError } from '../../modules/issue/rules.ts';
import type { RunService } from '../../modules/run/service.ts';
import type { AgentBridgeService } from './service.ts';
import { RunTokenStore } from './token.ts';

interface ActiveBridge {
  server: Server;
  socketPath: string;
  connections: Set<Socket>;
}

interface AgentBridgeServerOptions {
  tokens?: RunTokenStore;
  platform?: NodeJS.Platform;
}

export class AgentBridgeServer {
  private readonly stateDir: string;
  private readonly runs: RunService;
  private readonly service: AgentBridgeService;
  private readonly tokens: RunTokenStore;
  private readonly platform: NodeJS.Platform;
  private readonly active = new Map<string, ActiveBridge>();

  constructor(stateDir: string, runs: RunService, service: AgentBridgeService, options: AgentBridgeServerOptions = {}) {
    this.stateDir = stateDir;
    this.runs = runs;
    this.service = service;
    this.tokens = options.tokens ?? new RunTokenStore();
    this.platform = options.platform ?? process.platform;
  }

  async start(runId: string): Promise<{ token: string; socketPath: string }> {
    if (this.active.has(runId)) throw new Error('A bridge is already active for this Run');
    const runHash = createHash('sha256').update(runId).digest('hex').slice(0, 24);
    const preferredPath = path.join(this.stateDir, 'bridge', `${runHash}.sock`);
    const shortPath = path.join(
      '/tmp',
      `dshm-${createHash('sha256').update(this.stateDir).digest('hex').slice(0, 12)}`,
      `${runHash.slice(0, 16)}.sock`,
    );
    const socketPath = this.platform === 'win32'
      ? `\\\\.\\pipe\\dsh-multica-${runHash}`
      : Buffer.byteLength(preferredPath) < 100 ? preferredPath : shortPath;
    if (this.platform !== 'win32') {
      mkdirSync(path.dirname(socketPath), { recursive: true, mode: 0o700 });
      chmodSync(path.dirname(socketPath), 0o700);
      rmSync(socketPath, { force: true });
    }
    const token = this.tokens.issue(runId);
    const connections = new Set<Socket>();
    const server = createServer((socket) => {
      connections.add(socket);
      socket.on('close', () => connections.delete(socket));
      socket.on('error', () => undefined);
      this.consume(runId, socket);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(socketPath, () => {
          server.off('error', reject);
          resolve();
        });
      });
      if (this.platform !== 'win32') chmodSync(socketPath, 0o600);
    } catch (cause) {
      this.tokens.revoke(runId);
      if (this.platform !== 'win32') rmSync(socketPath, { force: true });
      throw cause;
    }
    server.unref();
    this.active.set(runId, { server, socketPath, connections });
    return { token, socketPath };
  }

  private consume(runId: string, socket: Socket): void {
    socket.setEncoding('utf8');
    let buffer = '';
    let settled = false;
    const respond = (response: BridgeResponse) => {
      if (settled) return;
      settled = true;
      socket.end(`${JSON.stringify(response)}\n`);
    };
    const fail = (code: string, message: string, requestId: string | null = null) => respond({
      version: AGENT_BRIDGE_VERSION, requestId, ok: false, error: { code, message, retryable: false },
    });
    const process = async (line: string) => {
      if (Buffer.byteLength(line) > AGENT_BRIDGE_MAX_MESSAGE_BYTES) {
        fail('message_too_large', `Bridge message exceeds ${AGENT_BRIDGE_MAX_MESSAGE_BYTES} bytes`);
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        fail('invalid_json', 'Bridge message must be valid JSONL');
        return;
      }
      const parsed = bridgeRequestSchema.safeParse(raw);
      if (!parsed.success) {
        fail('invalid_request', 'Bridge request does not match protocol version 1');
        return;
      }
      const request = parsed.data;
      if (!this.tokens.verify(runId, request.token)) {
        fail('invalid_token', 'Bridge token is invalid or revoked', request.requestId);
        return;
      }
      try {
        const run = this.runs.get(request.workspaceId, request.runId);
        if (!run || run.id !== runId) throw new DomainError('run_inactive', 'The Run-scoped bridge credential has expired');
        const result = await this.service.handle(run, request);
        respond({ version: AGENT_BRIDGE_VERSION, requestId: request.requestId, ok: true, result });
      } catch (cause) {
        respond({
          version: AGENT_BRIDGE_VERSION,
          requestId: request.requestId,
          ok: false,
          error: {
            code: cause instanceof DomainError ? cause.code : 'bridge_failed',
            message: cause instanceof DomainError ? cause.message : 'Bridge request failed',
            retryable: cause instanceof DomainError ? cause.retryable : false,
          },
        });
      }
    };
    socket.on('data', (chunk: string) => {
      if (settled) return;
      buffer += chunk;
      const newline = buffer.indexOf('\n');
      if (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = '';
        void process(line);
      } else if (Buffer.byteLength(buffer) > AGENT_BRIDGE_MAX_MESSAGE_BYTES) {
        fail('message_too_large', `Bridge message exceeds ${AGENT_BRIDGE_MAX_MESSAGE_BYTES} bytes`);
      }
    });
    socket.on('end', () => {
      if (!settled && buffer) void process(buffer);
    });
  }

  async stop(runId: string): Promise<void> {
    this.tokens.revoke(runId);
    const active = this.active.get(runId);
    if (!active) return;
    this.active.delete(runId);
    for (const socket of active.connections) socket.destroy();
    await new Promise<void>((resolve) => active.server.close(() => resolve()));
    if (this.platform !== 'win32') rmSync(active.socketPath, { force: true });
  }

  async stopAll(): Promise<void> {
    const ids = [...this.active.keys()];
    for (const id of ids) await this.stop(id);
    this.tokens.clear();
  }
}
