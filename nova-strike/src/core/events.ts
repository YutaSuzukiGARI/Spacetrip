/**
 * 型付きイベントバス。sim（ルール層）はここへイベントを流すだけで、
 * 描画・音・UI は購読して演出する。sim は描画を知らない。
 */
export class EventBus<E extends { type: string }> {
  private handlers = new Map<string, Set<(e: never) => void>>();
  private any = new Set<(e: E) => void>();

  on<T extends E['type']>(type: T, fn: (e: Extract<E, { type: T }>) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as (e: never) => void);
    return () => set!.delete(fn as (e: never) => void);
  }

  onAny(fn: (e: E) => void): () => void {
    this.any.add(fn);
    return () => this.any.delete(fn);
  }

  emit(e: E): void {
    const set = this.handlers.get(e.type);
    if (set) for (const fn of set) (fn as (e: E) => void)(e);
    for (const fn of this.any) fn(e);
  }

  clear(): void {
    this.handlers.clear();
    this.any.clear();
  }
}
