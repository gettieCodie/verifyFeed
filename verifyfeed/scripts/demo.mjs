// `npm run demo`: builds and serves the standalone demo. No backend needed;
// every analysis result is simulated and labelled as such.
//   Website   http://localhost:3000  (landing, pricing, install guide)
//   Dashboard http://localhost:4173  (scans, reports, fact-check queue, subscription)
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { serveStatic } from './serve-static.mjs';

const root = resolve(import.meta.dirname, '..');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });

console.log('\nBuilding the website and the dashboard (demo mode)…\n');
run('npm run build -w @verifyfeed/web');
run('npm run build:demo -w @verifyfeed/dashboard');

console.log('\nVerifyFeed demo is running (Ctrl+C to stop):');
serveStatic(resolve(root, 'apps/web/out'), 3000, { label: 'Website' });
serveStatic(resolve(root, 'apps/dashboard/dist-demo'), 4173, { spa: true, label: 'Dashboard' });
console.log('\n  Extension: npm run build:extension, then Load unpacked → apps/extension/.output/chrome-mv3\n');
