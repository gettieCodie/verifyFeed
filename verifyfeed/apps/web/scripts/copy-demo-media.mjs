// Copies the shared demo artwork into public/ so previews can show it.
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const from = resolve(import.meta.dirname, '../../../packages/contracts/demo-media');
const to = resolve(import.meta.dirname, '../public/demo-media');
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
