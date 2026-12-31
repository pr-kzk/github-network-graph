import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as Telemetry from '@/shared/telemetry';
import { trackEvent } from '@/shared/telemetry';
import { stubClientSize } from '../../test/graphPage';
import { GraphPage } from './GraphPage';
import type * as NetworkApi from './lib/networkApi';
import type { FetchedInitialPage } from './lib/networkApi.types';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const SECRET_REPO = 'secret-repo';

const PAGE: FetchedInitialPage = {
  meta: {
    nethash: 'h',
    focus: 0,
    dates: [],
    users: [{ name: 'o', repo: SECRET_REPO, heads: [{ name: 'main', id: B }] }],
  },
  commits: [
    {
      id: B,
      author: 0,
      time: 2,
      space: 0,
      parents: [{ sha: A, space: 0 }],
      message: 'Second',
      authorName: 'Bob',
    },
    { id: A, author: 0, time: 1, space: 0, parents: [], message: 'Initial', authorName: 'Alice' },
  ],
  nextEnd: 0,
};

const fetchInitialPage = vi.hoisted(() => vi.fn<() => Promise<unknown>>());

vi.mock('./lib/networkApi', async (importOriginal) => ({
  ...(await importOriginal<typeof NetworkApi>()),
  createGithubNetworkClient: () => ({
    fetchInitialPage,
    fetchOlderPage: async () => ({ commits: [], nextEnd: 0 }),
  }),
}));
vi.mock(
  './hooks/useCommitDetailExtra',
  async () => (await import('../../test/graphPage')).idleCommitDetailExtra,
);
vi.mock('./lib/clipboard', () => ({ copyToClipboard: async () => true }));
vi.mock('@/shared/telemetry', async (importOriginal) => ({
  ...(await importOriginal<typeof Telemetry>()),
  trackEvent: vi.fn<typeof trackEvent>(),
}));

stubClientSize();

beforeEach(() => {
  vi.mocked(trackEvent).mockClear();
  fetchInitialPage.mockReset().mockResolvedValue(PAGE);
  window.history.replaceState(null, '', `/?owner=o&repo=${SECRET_REPO}&source=recent`);
});

const events = () => vi.mocked(trackEvent).mock.calls;

async function renderReady() {
  render(<GraphPage initialOwner="o" initialRepo={SECRET_REPO} />);
  await screen.findByRole('list', { name: 'Commits' });
}

function row(sha: string): Element {
  const element = document.querySelector(`[data-sha="${sha}"]`);
  if (!element) throw new Error(`row ${sha} not rendered`);
  return element;
}

describe('GraphPage telemetry', () => {
  it('reports that the graph finished loading', async () => {
    await renderReady();
    expect(events()).toContainEqual(['graph_loaded']);
  });

  it('tells a failed first load from a failed refresh', async () => {
    fetchInitialPage.mockRejectedValueOnce(new Error('boom'));
    render(<GraphPage initialOwner="o" initialRepo={SECRET_REPO} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await screen.findByRole('list', { name: 'Commits' });
    fetchInitialPage.mockRejectedValueOnce(new Error('boom'));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() =>
      expect(events().filter(([name]) => name === 'graph_error')).toEqual([
        ['graph_error', expect.objectContaining({ phase: 'init' })],
        ['graph_error', expect.objectContaining({ phase: 'refresh' })],
      ]),
    );
    expect(events()).toContainEqual(['retry', { target: 'graph' }]);
    expect(events().filter(([name]) => name === 'graph_refresh')).toHaveLength(1);
  });

  it('reports how a commit was selected', async () => {
    await renderReady();
    fireEvent.click(row(B));
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(events().filter(([name]) => name === 'commit_select')).toEqual([
      ['commit_select', { via: 'row' }],
      ['commit_select', { via: 'keyboard' }],
    ]);
  });

  it('reports a search once per query, as soon as typing starts', async () => {
    await renderReady();
    await userEvent.type(screen.getByRole('textbox'), 'Initial');
    expect(events().filter(([name]) => name === 'search_used')).toHaveLength(1);
  });

  it('never includes repository names, SHAs, search text or copied text', async () => {
    await renderReady();
    fireEvent.click(row(B));
    await userEvent.type(screen.getByRole('textbox'), 'Initial');
    await userEvent.click(screen.getByRole('button', { name: 'Copy SHA' }));
    await waitFor(() => expect(events()).toContainEqual(['copy', { target: 'sha', result: 'ok' }]));
    expect(JSON.stringify(events())).not.toMatch(new RegExp(`${SECRET_REPO}|${B}|Initial`));
  });

  it('drops the open source from the address so shared links do not carry it', async () => {
    await renderReady();
    expect(window.location.search).not.toContain('source');
  });
});
