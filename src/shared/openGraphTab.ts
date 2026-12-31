import { focusExistingGraphTab } from './graphTabFocus';
import { recordRecentRepo } from './storage';
import type { PopupSource } from './telemetry';

export async function openGraphTab(
  owner: string,
  repo: string,
  source: PopupSource,
): Promise<void> {
  void recordRecentRepo(owner, repo);
  // The graph page reports the open, not the popup: the popup closes as the tab appears, which
  // can cancel its request.
  if (await focusExistingGraphTab(owner, repo, source)) return;
  const url = chrome.runtime.getURL(
    `src/graph/index.html?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&source=${source}`,
  );
  await chrome.tabs.create({ url });
}
