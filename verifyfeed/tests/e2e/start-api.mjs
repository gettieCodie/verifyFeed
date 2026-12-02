// Starts a throwaway API for connected-mode E2E tests: fresh SQLite DB,
// Alembic migrations, seeded accounts, REAL analysis mode.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const work = join(root, '.e2e');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

export const E2E_PASSWORD = 'e2e-password-123';
const env = {
  ...process.env,
  APP_ENV: 'development',
  ANALYSIS_MODE: 'real',
  DATABASE_URL: 'sqlite:///./.e2e/api.db',
  LOCAL_STORAGE_DIR: './.e2e/storage',
  CORS_ORIGINS: 'http://localhost:5174',
  PUBLIC_BASE_URL: 'http://localhost:8010',
  QUEUE_BACKEND: 'inline',
};
const py = (args, opts = {}) => spawnSync(process.execPath, [join(root, 'scripts', 'py.mjs'), ...args], { env, cwd: root, stdio: 'inherit', ...opts });

if (py(['-m', 'alembic', '-c', 'infrastructure/migrations/alembic.ini', 'upgrade', 'head']).status !== 0) process.exit(1);
if (py(['-m', 'verifyfeed_api.cli', 'seed-demo', '--password', E2E_PASSWORD]).status !== 0) process.exit(1);

const server = spawn(process.execPath, [join(root, 'scripts', 'py.mjs'), '-m', 'uvicorn', 'verifyfeed_api.main:app', '--port', '8010'], { env, cwd: root, stdio: 'inherit' });
const stop = () => server.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => process.exit(code ?? 0));
