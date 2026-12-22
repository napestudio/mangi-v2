import { KeyValueStore } from "./key-value-store";

interface Entry {
  value: string;
  expiresAt: number;
}

/**
 * Implementación en memoria para el servidor local del modo offline (un solo proceso, una sola
 * PC). Se pierde al reiniciar, igual que lo efímero de Redis: lo peor que pasa es que un refresh
 * token revocado vuelva a servir hasta que venza, en una red sin internet y de una sola terminal.
 */
export class MemoryKeyValueStore extends KeyValueStore {
  private readonly entries = new Map<string, Entry>();

  private read(key: string): Entry | undefined {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.read(key)?.value ?? null;
  }

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean> {
    if (this.read(key)) return false;
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
    return true;
  }

  async compareAndDelete(key: string, expected: string): Promise<void> {
    if (this.read(key)?.value === expected) this.entries.delete(key);
  }
}
