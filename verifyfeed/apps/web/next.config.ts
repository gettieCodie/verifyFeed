import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Static export: the site is plain HTML/CSS/JS and can be hosted anywhere.
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@verifyfeed/ui', '@verifyfeed/contracts', '@verifyfeed/design-tokens'],
  turbopack: { root: resolve(import.meta.dirname, '../..') },
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
};

export default config;
