#!/usr/bin/env node
// Not `pnpm version`: it shells out to npm, which a pnpm-only setup does not have.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LEVELS = ['major', 'minor', 'patch'];

const level = LEVELS.indexOf(process.argv[2] ?? 'patch');
if (level === -1) {
  console.error(`Usage: pnpm release [${LEVELS.join('|')}]`);
  process.exit(1);
}

const pkgPath = resolve(import.meta.dirname, '..', 'package.json');
const source = readFileSync(pkgPath, 'utf8');
const current = JSON.parse(source).version;
const next = current
  .split('.')
  .map((part, index) => (index < level ? part : index === level ? Number(part) + 1 : 0))
  .join('.');

writeFileSync(pkgPath, source.replace(`"version": "${current}"`, `"version": "${next}"`));
console.log(`${current} -> ${next}`);
