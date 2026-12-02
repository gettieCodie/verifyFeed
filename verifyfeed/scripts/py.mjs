#!/usr/bin/env node
// Runs the repository virtualenv's Python cross-platform: node scripts/py.mjs <args>
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  join(root, '.venv', 'Scripts', 'python.exe'),
  join(root, '.venv', 'bin', 'python'),
];
const python = candidates.find((p) => existsSync(p));
if (!python) {
  console.error('No .venv found. Create it first:\n  python -m venv .venv && .venv/bin/pip install -e "services/analysis[audio]" -e "apps/api[dev]"');
  process.exit(1);
}
const result = spawnSync(python, process.argv.slice(2), { stdio: 'inherit', cwd: root });
process.exit(result.status ?? 1);
