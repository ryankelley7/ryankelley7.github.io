// Test support only; the app never imports this file.

/**
 * An in-memory localStorage. Set failWrites to make every write throw, as a full storage does, or
 * failWritesTo to make only writes to one key throw, as when there is room for a smaller one.
 */
export class MemoryStorage implements Storage {
  [name: string]: unknown;
  private items = new Map<string, string>();
  failWrites = false;
  failWritesTo = "";

  get length(): number {
    return this.items.size;
  }

  clear(): void {
    this.items.clear();
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites || key === this.failWritesTo) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    this.items.set(key, value);
  }
}
