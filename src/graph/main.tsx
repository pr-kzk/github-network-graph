import { GraphPage } from './GraphPage';
import { parseGraphOpenSource, parseGraphUrlState } from './lib/graphUrlState';
import { mountApp } from '@/shared/mountApp';
import { trackEvent } from '@/shared/telemetry';
import '@/styles/globals.css';

const { search } = window.location;
const params = new URLSearchParams(search);
const owner = params.get('owner') ?? '';
const repo = params.get('repo') ?? '';

void mountApp(
  <GraphPage
    initialOwner={owner}
    initialRepo={repo}
    initialUrlState={parseGraphUrlState(search)}
  />,
).then(() => {
  if (owner && repo) trackEvent('graph_open', { source: parseGraphOpenSource(search) });
});
