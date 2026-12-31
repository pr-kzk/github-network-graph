#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { submitToStore } from './lib/chrome-web-store.mjs';

const requireEnv = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

const { outcome, state, warnings } = await submitToStore({
  publisherId: requireEnv('CWS_PUBLISHER_ID'),
  extensionId: requireEnv('CWS_EXTENSION_ID'),
  accessToken: requireEnv('CWS_ACCESS_TOKEN'),
  version,
  zip: readFileSync(resolve(root, 'releases', `github-network-graph-v${version}.zip`)),
});

for (const { reason, description } of warnings) {
  console.log(`::warning::${reason}: ${description}`);
}
console.log(`[store] v${version}: ${outcome}${state ? ` (${state})` : ''}`);
