import type { Context } from '@deepseek-ai/cordis';
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection';
import { API_PATH, CONTRACT_VERSION, type KbRequest, type KbResponse } from '../shared/contracts.ts';
import { KbError, toErrorEnvelope } from './errors.ts';
import type { KnowledgeService } from './service.ts';

function jsonResponse(body: KbResponse, status = 200): Response {
  return jsonTextResponse(JSON.stringify(body), status);
}

function jsonTextResponse(text: string, status = 200): Response {
  return new Response(text, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function createApiHandler(service: KnowledgeService) {
  const treeBodyCache = new Map<string, { revision: number; text: string }>();
  const graphBodyCache = new Map<string, { revision: number; text: string }>();

  return async (request: Request): Promise<Response> => {
    let req: KbRequest;
    try {
      req = (await request.json()) as KbRequest;
      if (!req || typeof req !== 'object' || typeof req.action !== 'string') {
        throw new KbError('INVALID_INPUT', 'Malformed JSON request');
      }
      if (req.contractVersion !== CONTRACT_VERSION) {
        throw new KbError('INVALID_INPUT', `Unsupported contractVersion: ${String(req.contractVersion)}`);
      }
    } catch (cause) {
      return jsonResponse({ ok: false, error: toErrorEnvelope(cause) }, 400);
    }

    const p = (req.payload ?? {}) as Record<string, unknown>;
    const vaultId = typeof req.vaultId === 'string' ? req.vaultId : (typeof p.vaultId === 'string' ? p.vaultId : undefined);
    const requireVaultId = (): string => {
      if (!vaultId) throw new KbError('INVALID_INPUT', 'vaultId is required');
      return vaultId;
    };

    try {
      if (req.action !== 'directory.pick') await service.ready();
      switch (req.action) {
        case 'vault.list': {
          const result = await service.listVaults();
          return jsonResponse({ ok: true, result });
        }
        case 'directory.pick': {
          const result = await service.pickDirectory(request.signal);
          return jsonResponse({ ok: true, result });
        }
        case 'vault.add': {
          const result = await service.addVault(String(p.rootPath ?? ''), typeof p.name === 'string' ? p.name : undefined);
          return jsonResponse({ ok: true, vaultId: result.id, revision: result.revision, result });
        }
        case 'vault.remove': {
          const vid = requireVaultId();
          const result = await service.removeVault(vid);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case 'vault.select': {
          const vid = requireVaultId();
          const result = await service.selectVault(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'preference.set': {
          const result = await service.setPreferences(p);
          return jsonResponse({ ok: true, result });
        }
        case 'tree.list': {
          const vid = requireVaultId();
          const result = await service.getTree(vid, request.signal);
          const hit = treeBodyCache.get(vid);
          if (hit && hit.revision === result.revision) return jsonTextResponse(hit.text);
          const text = JSON.stringify({ ok: true, vaultId: vid, revision: result.revision, result });
          if (treeBodyCache.size > 16) treeBodyCache.clear();
          treeBodyCache.set(vid, { revision: result.revision, text });
          return jsonTextResponse(text);
        }
        case 'graph.get': {
          const vid = requireVaultId();
          const result = await service.graph(vid, request.signal);
          const hit = graphBodyCache.get(vid);
          if (hit && hit.revision === result.revision) return jsonTextResponse(hit.text);
          const text = JSON.stringify({ ok: true, vaultId: vid, revision: result.revision, result: result.graph });
          if (graphBodyCache.size > 16) graphBodyCache.clear();
          graphBodyCache.set(vid, { revision: result.revision, text });
          return jsonTextResponse(text);
        }
        case 'index.status': {
          const vid = requireVaultId();
          const result = await service.indexStatus(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'tags.list': {
          const vid = requireVaultId();
          const out = await service.listTags(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: out.revision, result: out.tags });
        }
        case 'note.stat': {
          const vid = requireVaultId();
          const result = await service.statNote(vid, String(p.path ?? ''), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case 'graph.local': {
          const vid = requireVaultId();
          const depth = typeof p.depth === 'number' ? p.depth : 1;
          const result = await service.localGraph(vid, String(p.path ?? ''), depth, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case 'graph.layout': {
          const vid = requireVaultId();
          const result = await service.graphLayout(vid, p.force === true, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.graphRevision, result });
        }
        case 'note.resolveLink': {
          const vid = requireVaultId();
          const targets = Array.isArray(p.targets) ? p.targets.filter((t): t is string => typeof t === 'string') : [];
          const result = await service.resolveLinkTargets(vid, targets, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, result });
        }
        case 'folder.create': {
          const vid = requireVaultId();
          const result = await service.createFolder(vid, String(p.path ?? ''));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'index.refresh': {
          const vid = requireVaultId();
          const result = await service.refreshIndex(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'note.read': {
          const vid = requireVaultId();
          const result = await service.readNote(vid, String(p.path ?? ''), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.note });
        }
        case 'note.create': {
          const vid = requireVaultId();
          const result = await service.createNote(vid, String(p.path ?? ''), typeof p.content === 'string' ? p.content : '');
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'note.save': {
          const vid = requireVaultId();
          const result = await service.saveNote(vid, String(p.path ?? ''), String(p.content ?? ''), String(p.expectedVersion ?? ''));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'note.rename':
        case 'note.move': {
          const vid = requireVaultId();
          const result = await service.renameOrMoveNote(
            vid,
            String(p.oldPath ?? ''),
            String(p.newPath ?? ''),
            p.updateLinks !== false,
          );
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.result });
        }
        case 'note.delete': {
          const vid = requireVaultId();
          const result = await service.deleteNote(vid, String(p.path ?? ''));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.manifest });
        }
        case 'trash.list': {
          const vid = requireVaultId();
          const result = await service.listTrash(vid);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.items });
        }
        case 'trash.restore': {
          const vid = requireVaultId();
          const result = await service.restoreTrash(
            vid,
            String(p.trashId ?? ''),
            typeof p.targetPath === 'string' ? p.targetPath : undefined,
          );
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        case 'note.search': {
          const vid = requireVaultId();
          const tags = Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === 'string') : undefined;
          const limit = typeof p.limit === 'number' ? Math.min(Math.max(1, p.limit), 100) : 30;
          const result = await service.search(vid, String(p.query ?? ''), tags, limit, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.hits });
        }
        case 'note.quickOpen': {
          const vid = requireVaultId();
          const limit = typeof p.limit === 'number' ? Math.min(Math.max(1, p.limit), 50) : 20;
          const result = await service.quickOpen(vid, String(p.query ?? ''), limit, request.signal, p.forCompletion === true);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.hits });
        }
        case 'note.backlinks': {
          const vid = requireVaultId();
          const result = await service.backlinks(vid, String(p.path ?? ''), request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.items });
        }
        case 'overview.get': {
          const vid = requireVaultId();
          const result = await service.overview(vid, request.signal);
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result: result.overview });
        }
        case 'asset.read': {
          const vid = requireVaultId();
          const result = await service.readAsset(vid, String(p.path ?? ''));
          return jsonResponse({ ok: true, vaultId: vid, revision: result.revision, result });
        }
        default:
          throw new KbError('INVALID_INPUT', `Unknown action: ${String(req.action)}`);
      }
    } catch (cause) {
      const env = toErrorEnvelope(cause);
      const status =
        env.code === 'NOT_FOUND' || env.code === 'VAULT_NOT_FOUND'
          ? 404
          : env.code === 'STALE_VERSION' || env.code === 'NAME_CONFLICT'
            ? 409
            : env.code === 'PATH_OUTSIDE_VAULT' || env.code === 'SYMLINK_FORBIDDEN'
              ? 403
              : env.code === 'INVALID_INPUT'
                ? 400
                : env.code === 'STORAGE_UNAVAILABLE'
                  ? 503
                  : 500;
      return jsonResponse({ ok: false, vaultId, error: env }, status);
    }
  };
}

export function registerKnowledgeRoutes(ctx: Context, service: KnowledgeService) {
  const handler = createApiHandler(service);
  let disposeRoute: (() => Promise<void>) | null = null;

  const install = (scope: Context) => {
    if (disposeRoute) return;
    const connection = scope.get('connection') as unknown as HostConnectionHandle | undefined;
    if (!connection || typeof connection.fetch?.register !== 'function') return;
    disposeRoute = connection.fetch.register({
      path: API_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handler,
    });
  };

  install(ctx);
  ctx.inject(['connection'], (scope) => install(scope));

  return {
    async dispose() {
      const remove = disposeRoute;
      disposeRoute = null;
      if (remove) await remove();
    },
  };
}
