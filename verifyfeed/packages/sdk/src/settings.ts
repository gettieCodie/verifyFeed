/** Connection settings shared by extension and dashboard. */
export interface ConnectionSettings {
  mode: 'demo' | 'connected';
  apiBaseUrl: string;
}

export const DEFAULT_SETTINGS: ConnectionSettings = {
  mode: 'demo',
  apiBaseUrl: 'http://localhost:8000',
};
