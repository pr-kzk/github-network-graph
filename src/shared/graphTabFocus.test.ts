import { describe, expect, it, vi } from 'vitest';
import { answerFocusRequests, focusExistingGraphTab } from './graphTabFocus';
import { openGraphTab } from './openGraphTab';
import type * as Telemetry from './telemetry';
import { trackEvent } from './telemetry';

vi.mock('./telemetry', async (importOriginal) => ({
  ...(await importOriginal<typeof Telemetry>()),
  trackEvent: vi.fn<typeof trackEvent>(),
}));

describe('focusExistingGraphTab', () => {
  it('reports no tab when no graph page is listening', async () => {
    expect(await focusExistingGraphTab('numpy', 'numpy', 'manual')).toBe(false);
  });

  it('brings the graph tab showing the same repository to the front', async () => {
    answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));

    expect(await focusExistingGraphTab('NumPy', 'numpy', 'manual')).toBe(true);
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(1, { focused: true });
  });

  it('ignores graph tabs showing a different repository', async () => {
    answerFocusRequests(() => ({ owner: 'facebook', repo: 'react' }));

    expect(await focusExistingGraphTab('numpy', 'numpy', 'manual')).toBe(false);
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('answers with the repository the tab shows at request time', async () => {
    let shown = { owner: 'facebook', repo: 'react' };
    answerFocusRequests(() => shown);
    shown = { owner: 'numpy', repo: 'numpy' };

    expect(await focusExistingGraphTab('numpy', 'numpy', 'manual')).toBe(true);
  });

  it('ignores requests sent by another extension', async () => {
    const addListener = vi.spyOn(chrome.runtime.onMessage, 'addListener');
    const stop = answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));
    const respond = vi.fn<(response: unknown) => void>();
    const listener = addListener.mock.calls.at(-1)?.[0];

    const handled = listener?.(
      { type: 'focus-graph-tab', owner: 'numpy', repo: 'numpy', source: 'manual' },
      { id: 'some-other-extension' },
      respond,
    );
    stop();

    expect(handled).toBeFalsy();
    expect(respond).not.toHaveBeenCalled();
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('ignores malformed messages', async () => {
    answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));

    expect(await chrome.runtime.sendMessage({ type: 'focus-graph-tab', owner: 1 })).toBeUndefined();
    expect(await chrome.runtime.sendMessage(null)).toBeUndefined();
  });

  it('stops answering once the listener is removed', async () => {
    const stop = answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));
    stop();

    expect(await focusExistingGraphTab('numpy', 'numpy', 'manual')).toBe(false);
  });
});

describe('openGraphTab', () => {
  it('creates a tab when the repository is not open yet', async () => {
    await openGraphTab('numpy', 'numpy', 'manual');

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: expect.stringContaining('owner=numpy&repo=numpy&source=manual'),
    });
  });

  it('leaves reporting to the graph page, which outlives the popup', async () => {
    vi.mocked(trackEvent).mockClear();
    await openGraphTab('numpy', 'numpy', 'manual');
    expect(trackEvent).not.toHaveBeenCalled();

    answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));
    await openGraphTab('numpy', 'numpy', 'recent');
    expect(trackEvent).toHaveBeenCalledWith('graph_focus', { source: 'recent' });
  });

  it('reuses the open tab instead of creating another', async () => {
    answerFocusRequests(() => ({ owner: 'numpy', repo: 'numpy' }));

    await openGraphTab('numpy', 'numpy', 'recent');

    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });
});
