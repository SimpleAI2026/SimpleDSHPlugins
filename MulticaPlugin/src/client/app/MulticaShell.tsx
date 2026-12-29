import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMulticaEvents, useWorkspaces } from '../api/multica-data.ts';
import { useRuntimes } from '../api/team-data.ts';
import type { HostCall } from '../types.ts';
import type { UiIntent } from '../../host/tools/ui-intents.ts';
import { AppShellProvider } from '@multica/views/layout/app-shell-context';
import { IssueSurface } from '@multica/views/issues/surface/issue-surface';
import { InboxPage } from '@multica/views/inbox/components/inbox-page';
import { AgentsPage } from '@multica/views/agents/components/agents-page';
import { RuntimesPage } from '@multica/views/runtimes/components/runtimes-page';
import { MemberDetailPage } from '@multica/views/members/member-detail-page';
import { SquadsPage } from '@multica/views/squads/components/squads-page';
import { inboxCountOptions } from '@multica/core/inbox/queries';
import { Button } from '../ui/Button.tsx';
import { Select } from '../ui/Select.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Notice } from '../ui/Notice.tsx';
import { UiIcon } from '../ui/Icons.tsx';
import { AreaIcon } from '../ui/AreaIcon.tsx';
import { useMulticaLocale, type LanguagePreference, type LocaleCode } from './locale.ts';
import { WorkspaceCreateDialog } from './WorkspaceCreateDialog.tsx';
import { ActivityMenu } from './ActivityMenu.tsx';
import { QuickOpen } from './QuickOpen.tsx';
import { shortcutFor } from './shortcuts.ts';

export type MulticaArea = 'inbox' | 'issues' | 'team';
export type TeamSection = 'agents' | 'runtimes' | 'squads' | 'members';
type Locale = LocaleCode;
type LayoutSize = 'wide' | 'medium' | 'narrow' | 'compact';

const AREAS: readonly MulticaArea[] = ['inbox', 'issues', 'team'];
const TEAM_SECTIONS: readonly TeamSection[] = ['agents', 'runtimes', 'squads', 'members'];
const AREA_STORAGE_KEY = 'multica.area.v1';
const TEAM_STORAGE_KEY = 'multica.team-section.v1';

function storedValue(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function initialArea(): MulticaArea {
  const value = storedValue(AREA_STORAGE_KEY);
  return AREAS.includes(value as MulticaArea) ? value as MulticaArea : 'issues';
}

function initialTeamSection(): TeamSection {
  const value = storedValue(TEAM_STORAGE_KEY);
  return TEAM_SECTIONS.includes(value as TeamSection) ? value as TeamSection : 'agents';
}

function layoutForWidth(width: number): LayoutSize {
  return width < 500 ? 'compact' : width < 780 ? 'narrow' : width < 1140 ? 'medium' : 'wide';
}

export interface MulticaShellProps {
  onReturn: () => void;
  call: HostCall;
  intent?: UiIntent | null;
}

export function MulticaShell({ onReturn, call, intent }: MulticaShellProps) {
  const rootRef = useRef<HTMLElement>(null);
  const teamId = useId();
  const handledIntentRef = useRef<UiIntent | null>(null);
  const [layoutSize, setLayoutSize] = useState<LayoutSize>('wide');
  const [area, setArea] = useState<MulticaArea>(initialArea);
  const [teamSection, setTeamSection] = useState<TeamSection>(initialTeamSection);
  const [showWorkspaceCreate, setShowWorkspaceCreate] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [createRequested, setCreateRequested] = useState(false);
  const [teamFocus, setTeamFocus] = useState<{ section: TeamSection; id: string } | null>(null);
  const [resolvedIntent, setResolvedIntent] = useState<{ issueId?: string; runId?: string; workspaceId: string } | null>(null);
  const localeRuntime = useMulticaLocale();
  const preference = localeRuntime.languagePreference;
  const queryClient = useQueryClient();
  const workspaceQuery = useWorkspaces(call);
  const workspaceId = workspaceQuery.data?.currentWorkspaceId ?? undefined;
  const inboxCountQuery = useQuery({ ...inboxCountOptions(call, workspaceId ?? ''), enabled: Boolean(workspaceId) });
  const runtimeQuery = useRuntimes(call, workspaceId);
  const configuredLocale = workspaceQuery.data?.locale;
  const locale = localeRuntime.locale;
  const t = {
    inbox: localeRuntime.t('shell.area.inbox'), issues: localeRuntime.t('shell.area.issues'), team: localeRuntime.t('shell.area.team'),
    returnToChat: localeRuntime.t('shell.action.return'),
    agents: localeRuntime.t('shell.team.agents'), runtimes: localeRuntime.t('shell.team.runtimes'), squads: localeRuntime.t('shell.team.squads'), members: localeRuntime.t('shell.team.members'),
    loading: localeRuntime.t('shell.loading.workspace'), workspaceError: localeRuntime.t('shell.error.workspace'), retry: localeRuntime.t('common.retry'),
  };
  useMulticaEvents(call, workspaceId);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const update = () => setLayoutSize(layoutForWidth(element.getBoundingClientRect().width || window.innerWidth));
    update();
    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(update);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(AREA_STORAGE_KEY, area); } catch { /* optional storage */ }
  }, [area]);
  useEffect(() => {
    try { window.localStorage.setItem(TEAM_STORAGE_KEY, teamSection); } catch { /* optional storage */ }
  }, [teamSection]);
  useEffect(() => { localeRuntime.setConfigLocale(configuredLocale); }, [localeRuntime, configuredLocale]);
  const consumeResolvedIntent = useCallback(() => setResolvedIntent(null), []);
  const consumeCreate = useCallback(() => setCreateRequested(false), []);
  const consumeTeamFocus = useCallback(() => setTeamFocus(null), []);
  const inboxGuard = useRef<((action: () => void) => void) | null>(null);
  /** Shortcuts and quick open leave the inbox detail without a click on it, so it is asked first. */
  const navigate = useCallback((action: () => void) => { if (inboxGuard.current) inboxGuard.current(action); else action(); }, []);
  const requestCreate = useCallback(() => navigate(() => { setArea('issues'); setCreateRequested(true); }), [navigate]);
  const shownArea = useRef(`${area}/${teamSection}`);
  useEffect(() => {
    const view = `${area}/${teamSection}`;
    if (shownArea.current === view) return;
    shownArea.current = view;
    const root = rootRef.current;
    // The control that had focus may have left with the previous section; shortcuts need it inside.
    if (root && root.ownerDocument.activeElement === root.ownerDocument.body) root.focus();
  }, [area, teamSection]);

  // A native listener sees only keys pressed inside the workbench; dialogs live outside it.
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = shortcutFor(event, element.ownerDocument);
      if (!shortcut) return;
      event.preventDefault();
      event.stopPropagation();
      if (shortcut === 'quick-open') setQuickOpen(true);
      else requestCreate();
    };
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  }, [requestCreate]);

  useEffect(() => {
    if (!intent) {
      handledIntentRef.current = null;
      return;
    }
    if (handledIntentRef.current === intent || !workspaceQuery.data || !workspaceId) return;
    handledIntentRef.current = intent;
    let cancelled = false;
    void (async () => {
      const targetWorkspaceId = intent.workspaceId ?? workspaceId;
      if (!workspaceQuery.data.workspaces.some((workspace) => workspace.id === targetWorkspaceId)) {
        setWorkspaceError(localeRuntime.errorMessage({ code: 'workspace_not_found' }));
        return;
      }
      if (targetWorkspaceId !== workspaceId) {
        try { await switchWorkspace(targetWorkspaceId); }
        catch (cause) {
          if (!cancelled) setWorkspaceError(localeRuntime.errorMessage(cause));
          return;
        }
      }
      if (cancelled) return;
      if (intent.teamSection) setTeamSection(intent.teamSection);
      setArea(intent.area);
      setResolvedIntent({ issueId: intent.issueId, runId: intent.runId, workspaceId: targetWorkspaceId });
    })();
    return () => { cancelled = true; };
  }, [intent, workspaceQuery.data, workspaceId, localeRuntime]);

  async function switchWorkspace(targetWorkspaceId: string) {
    if (!targetWorkspaceId) return;
    setWorkspaceError('');
    try {
      await call('workspace.switch', { clientId: 'web' }, { workspaceId: targetWorkspaceId });
    } finally {
      await queryClient.invalidateQueries();
    }
  }

  function selectWorkspace(targetWorkspaceId: string) {
    setResolvedIntent(null);
    void switchWorkspace(targetWorkspaceId).catch((cause) => setWorkspaceError(localeRuntime.errorMessage(cause)));
  }

  function onNavKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const current = AREAS.indexOf(area);
    const next = AREAS[(current + (event.key === 'ArrowRight' ? 1 : -1) + AREAS.length) % AREAS.length]!;
    setArea(next);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-area]');
    Array.from(buttons).find((button) => button.dataset.area === next)?.focus();
  }

  function onTeamKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = TEAM_SECTIONS.indexOf(teamSection);
    const length = TEAM_SECTIONS.length;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? length - 1
      : event.key === 'ArrowLeft' ? (index + length - 1) % length
      : event.key === 'ArrowRight' ? (index + 1) % length : -1;
    if (next < 0) return;
    event.preventDefault();
    setTeamSection(TEAM_SECTIONS[next]!);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  const runtimes = Array.isArray(runtimeQuery.data) ? runtimeQuery.data : [];
  const onlineRuntimes = runtimes.filter((runtime) => runtime.status === 'online').length;

  return (
    <section ref={rootRef} tabIndex={-1} className="multica-plugin" lang={locale} aria-label="Multica" data-layout={layoutSize}>
      <header className="multica-header">
        <div className="multica-workspace-controls">
          <Select className="multica-workspace" fieldClassName="multica-workspace-field" aria-label={localeRuntime.t('shell.workspace.label')} value={workspaceId ?? ''} onChange={(event) => selectWorkspace(event.target.value)} disabled={!workspaceQuery.data}>
            {(workspaceQuery.data?.workspaces ?? []).map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </Select>
          <Button variant="icon" aria-label={localeRuntime.t('shell.workspace.create.action')} title={localeRuntime.t('shell.workspace.create.action')} onClick={() => setShowWorkspaceCreate(true)} disabled={!workspaceQuery.data}><UiIcon name="plus" size={14} /></Button>
        </div>
        <nav className="multica-top-nav" aria-label={localeRuntime.t('shell.nav.aria')} onKeyDown={onNavKeyDown}>
          {AREAS.map((item) => (
            <button key={item} type="button" data-area={item} className="multica-top-nav-item" aria-label={t[item]} aria-pressed={area === item} onClick={() => setArea(item)}>
              <AreaIcon area={item} size={14} />
              <span>{t[item]}</span>
              {item === 'inbox' && (inboxCountQuery.data?.unread ?? 0) > 0 ? <span className="multica-top-nav-count">{inboxCountQuery.data?.unread}</span> : null}
            </button>
          ))}
        </nav>
        <div className="multica-header-actions">
          {runtimeQuery.isError ? <button type="button" className="multica-status-pill" data-state="error" aria-label={`${localeRuntime.t('shell.status.unavailable')} · ${t.runtimes}`} title={t.runtimes} onClick={() => { setTeamSection('runtimes'); setArea('team'); }}>{localeRuntime.t('shell.status.unavailable')}<UiIcon name="chevron" size={12} /></button>
            : null}
          <ActivityMenu key={workspaceId} call={call} workspaceId={workspaceId} online={onlineRuntimes} total={runtimes.length} state={runtimeQuery.isError ? 'failed' : runtimeQuery.isPending ? 'loading' : 'ready'}
            onOpenIssueRun={(issueId, runId) => { setResolvedIntent({ issueId, runId, workspaceId: workspaceId! }); setArea('issues'); }}
            onOpenRuntimes={() => { setTeamSection('runtimes'); setArea('team'); }} />
          <Select className="multica-language-select" fieldClassName="multica-language-select-field" aria-label={localeRuntime.t('shell.language.label')} value={preference} onChange={(event) => localeRuntime.setPreference(event.target.value as LanguagePreference)}>
            <option value="followDSH">{localeRuntime.t('shell.language.follow')}</option><option value="zh-CN">中文</option><option value="en">English</option>
          </Select>
          <Button className="multica-return-to-chat" onClick={onReturn}>{t.returnToChat}</Button>
        </div>
      </header>
      <div className="multica-body">
        <main className="multica-main">
          {area === 'team' && <div className="multica-team-tabs" role="tablist" aria-label={t.team} onKeyDown={onTeamKeyDown}>{TEAM_SECTIONS.map((section) => <button key={section} id={`${teamId}-tab-${section}`} aria-controls={`${teamId}-panel-${section}`} type="button" role="tab" tabIndex={teamSection === section ? 0 : -1} aria-selected={teamSection === section} className="multica-team-tab" onClick={() => setTeamSection(section)}>{t[section]}</button>)}</div>}
          {area === 'inbox' && workspaceId && <InboxPage call={call} workspaceId={workspaceId} leaveGuard={inboxGuard} onOpenIssue={(issueId) => { setResolvedIntent({ issueId, workspaceId }); setArea('issues'); }} />}
          {area === 'issues' && workspaceId && <IssueSurface key={workspaceId} call={call} workspaceId={workspaceId} intentIssueId={resolvedIntent?.workspaceId === workspaceId ? resolvedIntent.issueId : null} intentRunId={resolvedIntent?.workspaceId === workspaceId ? resolvedIntent.runId : null} onIntentConsumed={consumeResolvedIntent} createRequested={createRequested} onCreateConsumed={consumeCreate} />}
          {area === 'issues' && workspaceQuery.isPending && <EmptyState title={t.loading} loading />}
          {workspaceError && <Notice tone="error" onDismiss={() => setWorkspaceError('')} dismissLabel={localeRuntime.t('common.close')}>{workspaceError}</Notice>}
          {workspaceQuery.isError && <Notice tone="error" actions={<Button onClick={() => void workspaceQuery.refetch()}>{t.retry}</Button>}>{localeRuntime.errorMessage(workspaceQuery.error) || t.workspaceError}</Notice>}
          {area === 'team' && TEAM_SECTIONS.map((section) => <div key={section} className="multica-team-panel" role="tabpanel" id={`${teamId}-panel-${section}`} aria-labelledby={`${teamId}-tab-${section}`} hidden={teamSection !== section}>
            {teamSection === section && workspaceId && (
              section === 'agents' ? <AgentsPage call={call} workspaceId={workspaceId} locale={locale} focusId={teamFocus?.section === 'agents' ? teamFocus.id : null} onFocusConsumed={consumeTeamFocus} />
              : section === 'runtimes' ? <RuntimesPage call={call} workspaceId={workspaceId} locale={locale} />
              : section === 'members' ? <MemberDetailPage call={call} workspaceId={workspaceId} locale={locale} onNavigate={setTeamSection} />
              : <SquadsPage call={call} workspaceId={workspaceId} locale={locale} focusId={teamFocus?.section === 'squads' ? teamFocus.id : null} onFocusConsumed={consumeTeamFocus} />
            )}
          </div>)}
        </main>
      </div>
      {quickOpen && workspaceId && <QuickOpen call={call} workspaceId={workspaceId} onClose={() => setQuickOpen(false)}
        actions={[
          { id: 'new-issue', label: localeRuntime.t('issues.create'), run: requestCreate },
          ...AREAS.filter((item) => item !== 'team').map((item) => ({ id: item, label: localeRuntime.t('quick.goto', { name: t[item] }), run: () => navigate(() => setArea(item)) })),
          ...TEAM_SECTIONS.map((section) => ({ id: section, label: localeRuntime.t('quick.goto', { name: t[section] }), run: () => navigate(() => { setTeamSection(section); setArea('team'); }) })),
        ]}
        onOpenIssue={(issueId) => navigate(() => { setResolvedIntent({ issueId, workspaceId }); setArea('issues'); })}
        onOpenAssignee={(type, id) => navigate(() => { const section = type === 'agent' ? 'agents' : 'squads'; setTeamFocus({ section, id }); setTeamSection(section); setArea('team'); })} />}
      {showWorkspaceCreate && <WorkspaceCreateDialog call={call} onSwitch={async (workspace) => { await switchWorkspace(workspace.id); }} onClose={() => setShowWorkspaceCreate(false)} />}
    </section>
  );
}

export { AppShellProvider };
