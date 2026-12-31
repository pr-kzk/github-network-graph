import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { trackEvent as aptabaseTrackEvent } from '@aptabase/web';
import { useEffect } from 'react';
import { mountApp } from './mountApp';
import { resetTelemetryForTest, trackEvent } from './telemetry';
import { useLocalValue } from './useLocalValue';

vi.mock('@aptabase/web', () => ({
  init: vi.fn<() => void>(),
  trackEvent: vi.fn<typeof aptabaseTrackEvent>(() => Promise.resolve()),
}));

function EventOnMount() {
  useEffect(() => trackEvent('graph_refresh'), []);
  return null;
}

function ModeProbe() {
  return <p>mode:{useLocalValue('graphPrefs').mode}</p>;
}

describe('mountApp', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
  });

  afterEach(() => {
    document.documentElement.classList.remove('theme-dark', 'theme-light');
    document.documentElement.lang = '';
  });

  it('renders with the saved preferences on the very first paint', async () => {
    await chrome.storage.local.set({ graphPrefs: { mode: 'repo-only', theme: 'light' } });

    await mountApp(<ModeProbe />);

    expect(await screen.findByText('mode:repo-only')).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('theme-light');
  });

  it('paints dark on the first frame when no preferences were saved', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

    await mountApp(<ModeProbe />);

    expect(document.documentElement).toHaveClass('theme-dark');
  });

  it('sets the document language from the UI language', async () => {
    vi.mocked(chrome.i18n.getUILanguage).mockReturnValue('ja');

    await mountApp(<ModeProbe />);

    await waitFor(() => expect(document.documentElement.lang).toBe('ja'));
  });

  it('sends events fired by the first render', async () => {
    vi.stubEnv('VITE_APTABASE_APP_KEY', 'A-US-0000000000');

    await mountApp(<EventOnMount />);

    await waitFor(() =>
      expect(aptabaseTrackEvent).toHaveBeenCalledWith('graph_refresh', undefined),
    );
    resetTelemetryForTest();
    vi.unstubAllEnvs();
  });

  it('still renders with defaults when storage cannot be read', async () => {
    let prefsReadFailed = false;
    const get = vi.fn<(keys: Record<string, unknown>) => Promise<Record<string, unknown>>>(
      (keys) => {
        if ('graphPrefs' in keys && !prefsReadFailed) {
          prefsReadFailed = true;
          return Promise.reject(new Error('unavailable'));
        }
        return Promise.resolve({ ...keys });
      },
    );
    vi.stubGlobal('chrome', {
      ...chrome,
      storage: { ...chrome.storage, local: { ...chrome.storage.local, get } },
    });

    await mountApp(<ModeProbe />);

    expect(await screen.findByText('mode:network')).toBeInTheDocument();
  });
});
