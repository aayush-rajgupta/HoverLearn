export class LruCache {
  private readonly entries = new Map<string, { value: string; expires: number }>();
  constructor(
    private readonly size: number,
    private readonly ttlMs: number,
    private readonly clock = Date.now,
  ) {}
  get(key: string) {
    const item = this.entries.get(key);
    if (!item) return;
    this.entries.delete(key);
    if (item.expires <= this.clock()) return;
    this.entries.set(key, item);
    return item.value;
  }
  set(key: string, value: string) {
    if (this.size === 0) return;
    this.entries.delete(key);
    this.entries.set(key, { value, expires: this.clock() + this.ttlMs });
    if (this.entries.size > this.size) this.entries.delete(this.entries.keys().next().value!);
  }
  clear() {
    this.entries.clear();
  }
}
