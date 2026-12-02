/** Minimal async key-value persistence used by the demo engine. */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  async get<T>(key: string) {
    const raw = this.map.get(key);
    return raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T) {
    this.map.set(key, JSON.stringify(value));
  }
  async remove(key: string) {
    this.map.delete(key);
  }
}

export class LocalStorageStore implements KeyValueStore {
  constructor(private readonly storage: Storage = globalThis.localStorage) {}
  async get<T>(key: string) {
    const raw = this.storage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T) {
    this.storage.setItem(key, JSON.stringify(value));
  }
  async remove(key: string) {
    this.storage.removeItem(key);
  }
}
