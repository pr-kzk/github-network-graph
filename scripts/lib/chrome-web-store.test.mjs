import { describe, expect, it } from 'vitest';
import { submitToStore } from './chrome-web-store.mjs';

const revision = (state, crxVersion) => ({
  state,
  distributionChannels: [{ deployPercentage: 100, crxVersion }],
});

const fakeStore = ({ statuses = [{}], uploadState = 'SUCCEEDED', publish = {} } = {}) => {
  const calls = [];
  const remaining = [...statuses];
  const fetch = async (url, init) => {
    const action = url.split(':').at(-1);
    calls.push({ action, url, init });
    if (action === 'upload') return Response.json({ uploadState });
    if (action === 'publish') return Response.json({ state: 'PENDING_REVIEW', ...publish });
    return Response.json(remaining.length > 1 ? remaining.shift() : remaining[0]);
  };
  return { calls, fetch, actions: () => calls.map((call) => call.action) };
};

const submit = (fetch) =>
  submitToStore({
    publisherId: 'pub',
    extensionId: 'ext',
    accessToken: 'token',
    version: '1.4.0',
    zip: Buffer.from('zip'),
    fetch,
    pollIntervalMs: 0,
    maxPolls: 3,
  });

describe('submitToStore', () => {
  it('uploads the package and submits it for review', async () => {
    const store = fakeStore({
      statuses: [{ publishedItemRevisionStatus: revision('PUBLISHED', '1.3.0') }],
    });

    await expect(submit(store.fetch)).resolves.toMatchObject({
      outcome: 'submitted',
      state: 'PENDING_REVIEW',
    });
    expect(store.actions()).toEqual(['fetchStatus', 'upload', 'publish']);
    expect(store.calls[1].url).toBe(
      'https://chromewebstore.googleapis.com/upload/v2/publishers/pub/items/ext:upload',
    );
    expect(store.calls[1].init.headers.Authorization).toBe('Bearer token');
  });

  it('waits for an asynchronous upload before submitting', async () => {
    const store = fakeStore({
      uploadState: 'IN_PROGRESS',
      statuses: [
        {},
        { lastAsyncUploadState: 'IN_PROGRESS' },
        { lastAsyncUploadState: 'SUCCEEDED' },
      ],
    });

    await submit(store.fetch);

    expect(store.actions()).toEqual([
      'fetchStatus',
      'upload',
      'fetchStatus',
      'fetchStatus',
      'publish',
    ]);
  });

  it.each([
    ['fails', 'FAILED', {}],
    ['never finishes', 'IN_PROGRESS', { lastAsyncUploadState: 'IN_PROGRESS' }],
  ])('does not submit when the upload %s', async (_, uploadState, status) => {
    const store = fakeStore({ uploadState, statuses: [status] });

    await expect(submit(store.fetch)).rejects.toThrow('Upload did not succeed');
    expect(store.actions()).not.toContain('publish');
  });

  it.each(['PENDING_REVIEW', 'STAGED'])(
    'leaves another version untouched while it is %s',
    async (state) => {
      const store = fakeStore({
        statuses: [{ submittedItemRevisionStatus: revision(state, '1.3.1') }],
      });

      await expect(submit(store.fetch)).rejects.toThrow(state);
      expect(store.actions()).toEqual(['fetchStatus']);
    },
  );

  it.each([
    ['in review', { submittedItemRevisionStatus: revision('PENDING_REVIEW', '1.4.0') }],
    ['published', { publishedItemRevisionStatus: revision('PUBLISHED', '1.4.0') }],
  ])('succeeds without resubmitting a version already %s', async (_, status) => {
    const store = fakeStore({ statuses: [status] });

    await expect(submit(store.fetch)).resolves.toMatchObject({ outcome: 'already-submitted' });
    expect(store.actions()).toEqual(['fetchStatus']);
  });

  it('can resubmit a rejected version', async () => {
    const store = fakeStore({
      statuses: [{ submittedItemRevisionStatus: revision('REJECTED', '1.4.0') }],
    });

    await expect(submit(store.fetch)).resolves.toMatchObject({ outcome: 'submitted' });
  });

  it('reports the API response when a request is refused', async () => {
    const fetch = async () => new Response('permission denied', { status: 403 });

    await expect(submit(fetch)).rejects.toThrow('403): permission denied');
  });
});
