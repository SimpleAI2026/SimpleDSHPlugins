import { useEffect, useRef } from 'react';
import { Badge } from './Badge.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export function MulticaToolView(props: { phase: string; block?: { meta?: unknown; isError?: boolean; args?: { action?: string } }; toolName: string; onIntentMetadata: (metadata: unknown) => void }) {
  const { phase, block, toolName, onIntentMetadata } = props;
  const locale = useMulticaLocale();
  const firstPhase = useRef(phase);
  const metadata = phase === 'result' ? block?.meta : undefined;
  useEffect(() => {
    if (phase !== 'result' || firstPhase.current === 'result') return;
    onIntentMetadata(metadata);
  }, [phase, metadata, onIntentMetadata]);
  const action = block?.args?.action;
  const actionText = action && locale.has(`toolview.action.${action}`) ? ` · ${locale.t(`toolview.action.${action}`)}` : '';
  const failed = block?.isError === true || (metadata && typeof metadata === 'object' && (metadata as { ok?: unknown }).ok === false);
  const stateText = phase !== 'result' ? locale.t('toolview.running') : failed ? locale.t(toolName === 'multica_open' ? 'toolview.clientUnavailable' : 'toolview.failed') : locale.t('toolview.done');
  const summary = `${toolName}${actionText} · ${stateText}`;
  return <div className="multica-tool-view" data-tool={toolName} data-status={failed ? 'failed' : phase === 'result' ? 'done' : 'running'}><strong>Multica</strong><Badge tone={failed ? 'danger' : phase === 'result' ? 'success' : 'neutral'}>{summary}</Badge></div>;
}
