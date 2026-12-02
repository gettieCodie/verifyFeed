/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_VERIFYFEED_MODE?: 'demo' | 'connected';
  readonly VITE_API_BASE_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
