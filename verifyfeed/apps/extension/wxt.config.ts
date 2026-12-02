import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

const demoMediaDir = resolve(import.meta.dirname, '../../packages/contracts/demo-media');

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'VerifyFeed',
    short_name: 'VerifyFeed',
    description: 'Check images, video, audio and claims in your feed, and send doubtful posts to human fact-checkers.',
    // Least privilege:
    //  - activeTab + scripting: read the current page only after a user gesture
    //    (popup click or context menu); no always-on content scripts.
    //  - contextMenus, storage, sidePanel: core UI.
    //  - Host access only to the API origin the user configures, requested at
    //    runtime from the options page (optional_host_permissions).
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage', 'sidePanel'],
    optional_host_permissions: ['http://localhost/*', 'http://127.0.0.1/*', 'https://*/*'],
    action: { default_title: 'VerifyFeed' },
    minimum_chrome_version: '116',
  },
  vite: () => ({
    plugins: [tailwindcss()],
    // Windows: a lower-case drive letter in the cwd (c:\ vs C:\) makes symlinked
    // workspace packages resolve React under a second module id. Force one copy.
    resolve: { dedupe: ['react', 'react-dom'] },
  }),
  hooks: {
    'build:publicAssets': (_wxt, assets) => {
      // Demo artwork used by seeded demo-mode history.
      for (const file of readdirSync(demoMediaDir)) {
        assets.push({ absoluteSrc: resolve(demoMediaDir, file), relativeDest: `demo-media/${file}` });
      }
    },
  },
});
