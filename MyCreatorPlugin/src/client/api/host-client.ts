/** Safe to send twice: these only read. Anything else may already have taken effect. */
const READ_ONLY_ACTIONS = new Set([
  'state', 'selftest', 'heartbeat', 'models', 'inspirations', 'inspiration-library', 'llm_models', 'media_preferences',
  'submission', 'submissions', 'tasks', 'chat_works', 'workspace_scan', 'workspace_read', 'preflight',
  'list_output_directory', 'media_submission_reference', 'novel_library_list', 'novel_library_templates',
  'novel_template_preview', 'novel_library_read', 'novel_scan', 'novel_status', 'novel_file_read',
  'novel_committed_summary', 'novel_run_status', 'novel_session_choices',
]);

export function createHostClient({
  fetchRequest = (...args: Parameters<typeof fetch>) => window.fetch(...args),
  getBaseURI = () => document.baseURI,
  getOrigin = () => window.location.origin,
} = {}) {
  let activeEndpoint: string | null = null;

  function endpointCandidates(): string[] {
    const out: string[] = [];
    if (activeEndpoint) out.push(activeEndpoint);
    try {
      const base = getBaseURI() || '';
      if (base.endsWith('/')) out.push(new URL('api/mycreator', base).href);
    } catch {
      /* fall through */
    }
    out.push(`${getOrigin()}/api/mycreator`);
    out.push('/api/mycreator');
    return out.filter((url, index) => out.indexOf(url) === index);
  }

  async function call(action: string, payload?: Record<string, unknown>, signal?: AbortSignal): Promise<any> {
    const paid = action === 'generate';
    const unknown = (message: string) =>
      Object.assign(new Error(message), { code: 'submission_unknown', submissionUnknown: true });
    const body = JSON.stringify({ action, ...(payload || {}) });
    let lastError: Error | null = null;

    for (const url of endpointCandidates()) {
      let response: Response;
      try {
        response = await fetchRequest(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          credentials: 'same-origin',
          signal,
        });
      } catch (cause) {
        if (signal?.aborted) throw cause;
        lastError = new Error(`${url} · ${cause instanceof Error ? cause.message : String(cause)}`);
        if (paid) throw unknown(lastError.message);
        // An observed session may already have used its wait budget. Do not start
        // a second long wait after an uncertain transport failure.
        // A request with side effects may have been handled before the connection dropped.
        if (!READ_ONLY_ACTIONS.has(action) && !(action === 'novel_library_cover' && !(payload && Object.hasOwn(payload, 'cover')))) throw lastError;
        continue;
      }
      let text: string;
      try {
        text = await response.text();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (paid) throw unknown(msg);
        throw err;
      }
      let data: any = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      if (data === null) {
        lastError = Object.assign(new Error(`HTTP ${response.status} ${response.statusText || ''} @ ${url} · ${text.slice(0, 140)}`), {
          httpStatus: response.status,
        });
        if (paid) throw unknown(lastError.message);
        if (response.status === 404) continue;
        throw lastError;
      }
      activeEndpoint = url;
      if (data.ok !== true) {
        throw Object.assign(new Error(data.error?.message || 'request failed'), {
          code: data.error?.code,
          httpStatus: response.status,
          submissionUnknown: paid && data.error?.submissionUnknown === true,
        });
      }
      return data;
    }
    throw lastError || new Error('MyCreator Host endpoint unreachable');
  }

  return { call };
}
