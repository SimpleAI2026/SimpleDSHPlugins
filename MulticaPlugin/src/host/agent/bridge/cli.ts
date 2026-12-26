#!/usr/bin/env node
import { createConnection } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AGENT_BRIDGE_MAX_MESSAGE_BYTES, AGENT_BRIDGE_VERSION, bridgeRequestSchema, bridgeResponseSchema, type BridgeAction, type BridgeRequest } from '../../../shared/agent-bridge-protocol/index.ts';

export async function requestBridge(options: {
  action: BridgeAction;
  payload: BridgeRequest['payload'];
  socketPath?: string;
  token?: string;
  runId?: string;
  workspaceId?: string;
  requestId?: string;
}): Promise<unknown> {
  const socketPath = options.socketPath ?? process.env.DSH_MULTICA_BRIDGE_SOCKET;
  const token = options.token ?? process.env.DSH_MULTICA_BRIDGE_TOKEN;
  const runId = options.runId ?? process.env.DSH_MULTICA_RUN_ID;
  const workspaceId = options.workspaceId ?? process.env.DSH_MULTICA_WORKSPACE_ID;
  if (!socketPath || !token || !runId || !workspaceId) throw new Error('DSH_MULTICA bridge environment is incomplete');
  const request = bridgeRequestSchema.parse({
    version: AGENT_BRIDGE_VERSION,
    requestId: options.requestId ?? crypto.randomUUID(),
    runId,
    workspaceId,
    token,
    action: options.action,
    payload: options.payload,
  });
  const message = `${JSON.stringify(request)}\n`;
  if (Buffer.byteLength(message) > AGENT_BRIDGE_MAX_MESSAGE_BYTES) throw new Error('Bridge message is too large');
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    let buffer = '';
    const fail = (cause: Error) => {
      socket.destroy();
      reject(cause);
    };
    socket.setEncoding('utf8');
    socket.setTimeout(30000, () => fail(new Error('Bridge request timed out')));
    socket.on('connect', () => socket.write(message));
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > AGENT_BRIDGE_MAX_MESSAGE_BYTES * 2) fail(new Error('Bridge response is too large'));
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      try {
        const response = bridgeResponseSchema.parse(JSON.parse(buffer.slice(0, newline)));
        if (response.requestId !== request.requestId) throw new Error('Bridge response request ID does not match');
        socket.end();
        if (response.ok) resolve(response.result);
        else reject(new Error(response.error?.message ?? 'Bridge request failed'));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error(String(cause)));
      }
    });
    socket.on('end', () => {
      if (!buffer.trim()) reject(new Error('Bridge closed without a response'));
    });
    socket.on('error', reject);
  });
}

async function main(): Promise<void> {
  const action = process.argv[2] as BridgeAction | undefined;
  if (!action || !process.argv[3]) throw new Error('Usage: dsh-multica-bridge <action> <json-payload>');
  const result = await requestBridge({ action, payload: JSON.parse(process.argv[3]) as BridgeRequest['payload'] });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((cause) => {
    process.stderr.write(`${JSON.stringify({ error: cause instanceof Error ? cause.message : String(cause) })}\n`);
    process.exitCode = 1;
  });
}
