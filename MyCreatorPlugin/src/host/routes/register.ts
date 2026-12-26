import { ASSET_PATH } from '../media/artifacts.ts';
import { ROUTE_PATH, createRouteHandler } from './api.ts';
import { serveAsset } from './assets.ts';
import { createInspirationImageHandler, INSPIRATION_IMAGE_PATH } from './inspiration-image.ts';
import { createInspirationStore } from '../inspiration/store.ts';
import type { createMediaPreferencesStore } from '../config/media-preferences.ts';
import type { createNovelLibrary } from '../novel/library.ts';
import type { createNovelSessions } from '../novel/sessions.ts';

export function registerRoutes({
  ctx,
  media,
  diag,
  configStore,
  submissions,
  autoSave,
  uiBridge,
  novel,
  novelLibrary,
  novelSessions,
  mediaPreferences,
  getDefaultWorkspace,
  packageRoot,
}: {
  ctx: any;
  media: any;
  diag: { registered: boolean; error: string | null; connection: boolean };
  configStore: any;
  submissions: any;
  autoSave?: any;
  uiBridge: any;
  novel: any;
  novelLibrary: ReturnType<typeof createNovelLibrary>;
  novelSessions: ReturnType<typeof createNovelSessions>;
  mediaPreferences: ReturnType<typeof createMediaPreferencesStore>;
  getDefaultWorkspace: () => string | undefined;
  packageRoot: string;
}) {
  let disposeRoute: (() => void) | null = null;
  let disposeAsset: (() => void) | null = null;
  let disposeInspiration: (() => void) | null = null;
  const inspiration = createInspirationStore(packageRoot);

  const installAsset = (connection: any) => {
    if (disposeAsset !== null) return;
    try {
      disposeAsset = connection.fetch.register({
        path: ASSET_PATH,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: (request: Request) => serveAsset(request, media, getDefaultWorkspace, novelLibrary.containsPath),
      });
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };

  const installInspiration = (connection: any) => {
    if (disposeInspiration !== null) return;
    try {
      disposeInspiration = connection.fetch.register({
        path: INSPIRATION_IMAGE_PATH,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: createInspirationImageHandler({ inspiration }),
      });
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };

  const install = (scope: any) => {
    const connection = scope?.get?.('connection');
    diag.connection = Boolean(connection);
    if (!connection || typeof connection.fetch?.register !== 'function') {
      diag.error = 'connection service does not expose fetch.register()';
      return;
    }
    installAsset(connection);
    installInspiration(connection);
    if (diag.registered) return;
    try {
      // DSH's exact Fetch handler admits only authenticated owner Peers.
      // Do not mount this API as a standalone webServer route or hard-code
      // trust from browser headers inside the registered callback.
      disposeRoute = connection.fetch.register({
        path: ROUTE_PATH,
        methods: ['GET', 'POST'],
        requestBody: 'buffered',
        fetch: createRouteHandler({
          media, ctx, diag, configStore, submissions, autoSave, uiBridge, inspiration, novel, novelLibrary, novelSessions, mediaPreferences, getDefaultWorkspace,
        }),
      });
      diag.registered = true;
      diag.error = null;
    } catch (error) {
      diag.error = error instanceof Error ? error.message : String(error);
    }
  };

  install(ctx);
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['connection'], (scope: any) => {
        install(scope);
      });
    } catch {
      /* direct attempt already handled */
    }
  }

  ctx.effect(() => () => {
    for (const dispose of [disposeRoute, disposeAsset, disposeInspiration]) {
      if (dispose === null) continue;
      try {
        dispose();
      } catch {
        /* already disposed */
      }
    }
    disposeRoute = null;
    disposeAsset = null;
    disposeInspiration = null;
    diag.registered = false;
  }, 'mycreator: route cleanup');

  const mountWebServerProbe = (scope: any) => {
    const webServer = scope?.get?.('webServer');
    if (!webServer || typeof webServer.register !== 'function') return;
    scope.effect(
      () =>
        webServer.register({
          kind: 'exact',
          path: '/mycreator/status',
          handler: (request: any, response: any) => {
            const host = String(request.headers?.host || '');
            const secFetch = String(request.headers?.['sec-fetch-site'] || '').toLowerCase();
            const loopback = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host);
            if (!loopback || secFetch === 'cross-site') {
              response.writeHead(403);
              response.end('forbidden');
              return;
            }
            const body = {
              ok: true,
              route: ROUTE_PATH,
              assetRoute: ASSET_PATH,
              registered: diag.registered,
              connection: diag.connection,
              error: diag.error,
              configured: media.status().configured,
              channels: media.channels(),
              canEditConfig: configStore.canEditConfig(ctx),
              ...uiBridge.getUiState(),
            };
            response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            response.end(JSON.stringify(body));
          },
        }),
      'mycreator: status probe',
    );
  };

  if (ctx.get?.('webServer')) {
    mountWebServerProbe(ctx);
  } else if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['webServer'], (scope: any) => mountWebServerProbe(scope));
    } catch {
      /* optional service */
    }
  }
}
