import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type * as Telemetry from '@/shared/telemetry';
import { trackEvent } from '@/shared/telemetry';
import { useTrackedSelection } from './useTrackedSelection';

vi.mock('@/shared/telemetry', async (importOriginal) => ({
  ...(await importOriginal<typeof Telemetry>()),
  trackEvent: vi.fn<typeof trackEvent>(),
}));

afterEach(() => {
  vi.mocked(trackEvent).mockClear();
});

function setup() {
  const select = vi.fn<(sha: string) => void>();
  const { result } = renderHook(() => useTrackedSelection(select));
  return { select, via: result.current };
}

describe('useTrackedSelection', () => {
  it('reports every row click', () => {
    const { via } = setup();
    via.row('a');
    via.row('b');
    expect(vi.mocked(trackEvent).mock.calls).toEqual([
      ['commit_select', { via: 'row' }],
      ['commit_select', { via: 'row' }],
    ]);
  });

  it('reports a run of keyboard steps once while still selecting each commit', () => {
    const { via, select } = setup();
    via.keyboard('a');
    via.keyboard('b');
    via.keyboard('c');
    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(select.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  it('reports keyboard navigation again after another way of selecting', () => {
    const { via } = setup();
    via.keyboard('a');
    via.detail('b');
    via.keyboard('c');
    expect(vi.mocked(trackEvent).mock.calls.map(([, props]) => props)).toEqual([
      { via: 'keyboard' },
      { via: 'detail' },
      { via: 'keyboard' },
    ]);
  });
});
