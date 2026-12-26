import type { Context } from '@deepseek-ai/cordis';
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection';
import { API_PATH } from './api.ts';

export interface RouteDiagnostics {
  registered: boolean;
  connection: boolean;
  error: string | null;
}

export interface RegisteredRoutes extends RouteDiagnostics {
  dispose(): Promise<void>;
}

export function registerRoutes(ctx: Context, handler: (request: Request) => Promise<Response>): RegisteredRoutes {
  const diagnostics: RouteDiagnostics = { registered: false, connection: false, error: null };
  let disposeRoute: (() => Promise<void>) | null = null;

  const install = (scope: Context) => {
    if (disposeRoute) return;
    const connection = scope.get('connection') as unknown as HostConnectionHandle | undefined;
    diagnostics.connection = Boolean(connection);
    if (!connection || typeof connection.fetch?.register !== 'function') {
      diagnostics.error = 'connection.fetch.register is unavailable';
      return;
    }
    try {
      disposeRoute = connection.fetch.register({
        path: API_PATH,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: handler,
      });
      diagnostics.registered = true;
      diagnostics.error = null;
    } catch (cause) {
      diagnostics.error = cause instanceof Error ? cause.message : String(cause);
    }
  };

  const dispose = async () => {
    const remove = disposeRoute;
    disposeRoute = null;
    diagnostics.registered = false;
    if (remove) await remove();
  };
  install(ctx);
  ctx.inject(['connection'], (scope) => install(scope));
  return Object.assign(diagnostics, { dispose });
}
