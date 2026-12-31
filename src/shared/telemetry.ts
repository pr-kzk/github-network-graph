import { init, trackEvent as aptabaseTrackEvent } from '@aptabase/web';
import type { CommitDetailErrorKind } from '@/graph/lib/commitDetailTypes';
import type { GraphErrorKind } from '@/graph/lib/networkApi';
import { localStore, parseLocalValue, type GraphMode, type Theme } from './storage';

export type PopupSource = 'detected' | 'manual' | 'recent';
export type GraphOpenSource = PopupSource | 'prompt' | 'direct';
export type GraphErrorPhase = 'init' | 'refresh' | 'older' | 'seek';
export type CommitSelectVia =
  | 'row'
  | 'keyboard'
  | 'search'
  | 'branch_menu'
  | 'context_menu'
  | 'detail';
export type CopyTarget = 'link' | 'sha' | 'short_sha' | 'subject';
type ExtensionPage = 'graph' | 'popup' | 'options' | 'unknown';
type UnexpectedErrorKind = 'error' | 'unhandled_rejection';

type TelemetryEvents = {
  graph_open: { source: GraphOpenSource };
  graph_focus: { source: PopupSource };
  graph_loaded: undefined;
  graph_refresh: undefined;
  graph_error: { phase: GraphErrorPhase; kind: GraphErrorKind };
  retry: { target: 'graph' | 'older' | 'commit_detail' };
  load_older: undefined;
  seek_start: undefined;
  seek_cancel: undefined;
  commit_select: { via: CommitSelectVia };
  commit_unavailable: { reason: 'not_found' | 'hidden_by_mode' };
  commit_detail_error: { kind: CommitDetailErrorKind };
  context_menu_open: undefined;
  branch_menu_open: undefined;
  detail_panel_toggle: { state: 'expanded' | 'collapsed' };
  repo_switch: undefined;
  repo_input_error: { from: 'popup' | 'prompt' | 'switcher' };
  recent_remove: { scope: 'one' | 'all' };
  copy: { target: CopyTarget; result: 'ok' | 'failed' };
  github_open: { target: 'commit' | 'repo' };
  shortcuts_open: undefined;
  search_used: undefined;
  mode_change: { mode: GraphMode; from: 'graph' | 'options' };
  mode_help_open: undefined;
  theme_change: { theme: Theme };
  unexpected_error: { page: ExtensionPage; kind: UnexpectedErrorKind };
};

export function isPopupSource(value: unknown): value is PopupSource {
  return value === 'detected' || value === 'manual' || value === 'recent';
}

type EventArgs<E extends keyof TelemetryEvents> = TelemetryEvents[E] extends undefined
  ? []
  : [props: TelemetryEvents[E]];

function appKey(): string | undefined {
  return import.meta.env.VITE_APTABASE_APP_KEY;
}

let enabled = false;
let initialized = false;
let errorListeners = new AbortController();

export function isTelemetryConfigured(): boolean {
  const key = appKey();
  return typeof key === 'string' && key.length > 0;
}

export async function initTelemetry(): Promise<void> {
  const key = appKey();
  if (!key) return;
  const prefs = await localStore.get('telemetry');
  enabled = prefs.enabled;
  if (initialized) return;
  initialized = true;
  init(key, { isDebug: import.meta.env.DEV, appVersion: chrome.runtime.getManifest().version });
  reportUnexpectedErrors();
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    const change = changes.telemetry;
    if (!change) return;
    enabled = parseLocalValue('telemetry', change.newValue).enabled;
  });
}

function currentPage(): ExtensionPage {
  const name = /\/src\/(\w+)\//.exec(window.location.pathname)?.[1];
  return name === 'graph' || name === 'popup' || name === 'options' ? name : 'unknown';
}

function reportUnexpectedErrors(): void {
  const reported = new Set<UnexpectedErrorKind>();
  // The message and stack are left out: they can contain repository names and URLs.
  const report = (kind: UnexpectedErrorKind) => {
    if (reported.has(kind)) return;
    reported.add(kind);
    trackEvent('unexpected_error', { page: currentPage(), kind });
  };
  const { signal } = errorListeners;
  window.addEventListener(
    'error',
    (event) => {
      if (!event.message.startsWith('ResizeObserver loop')) report('error');
    },
    { signal },
  );
  window.addEventListener('unhandledrejection', () => report('unhandled_rejection'), { signal });
}

export function trackEvent<E extends keyof TelemetryEvents>(name: E, ...args: EventArgs<E>): void {
  if (!enabled || !isTelemetryConfigured()) return;
  void aptabaseTrackEvent(name, args[0]).catch(() => {});
}

export function setTelemetryEnabled(value: boolean): Promise<void> {
  enabled = value;
  return localStore.update('telemetry', { enabled: value });
}

export function markTelemetryPromptSeen(): Promise<void> {
  return localStore.update('telemetry', { promptSeen: true });
}

export function declineTelemetry(): Promise<void> {
  enabled = false;
  return localStore.update('telemetry', { enabled: false, promptSeen: true });
}

export function resetTelemetryForTest(): void {
  enabled = false;
  initialized = false;
  errorListeners.abort();
  errorListeners = new AbortController();
}
