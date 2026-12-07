/**
 * Holds page-side values behind string ids so clients can refer to them as
 * `RemoteObject.objectId`.
 *
 * @remarks
 * Every value belongs to one named group, so a UI can release everything it requested at
 * once (`Runtime.releaseObjectGroup`). The store keeps values alive (strong references)
 * until they are released, so domains that register objects should release their group
 * when the data is no longer shown.
 *
 * @example
 * ```ts
 * const id = context.store.register(element, 'my-panel')
 * context.store.get(id) === element
 * context.store.releaseGroup('my-panel')
 * ```
 */
export class ObjectStore {
  private nextId = 1
  private readonly objects = new Map<string, unknown>()
  private readonly groups = new Map<string, Set<string>>()

  /**
   * Stores a value under a new id.
   *
   * @param value - Any value. Registering the same value twice yields two ids.
   * @param group - Group to file it under.
   * @returns The new id (a decimal string, never reused).
   */
  register(value: unknown, group: string): string {
    const id = `${this.nextId++}`
    this.objects.set(id, value)
    let ids = this.groups.get(group)
    if (!ids) this.groups.set(group, (ids = new Set()))
    ids.add(id)
    return id
  }

  /**
   * Whether an id is still registered. Use it before {@link ObjectStore.get}, since a stored
   * value may itself be `undefined`.
   *
   * @param id - Object id.
   */
  has(id: string): boolean {
    return this.objects.has(id)
  }

  /**
   * Returns the value behind an id.
   *
   * @param id - Object id.
   * @returns The value, or `undefined` when the id is unknown or released.
   */
  get(id: string): unknown {
    return this.objects.get(id)
  }

  /**
   * Finds the group an id belongs to, so derived objects (such as properties) can be filed
   * next to their parent.
   *
   * @param id - Object id.
   * @returns The group name, or `'console'` when the id is not registered.
   */
  groupOf(id: string): string {
    for (const [group, ids] of this.groups) if (ids.has(id)) return group
    return 'console'
  }

  /**
   * Forgets one id. Unknown ids are ignored.
   *
   * @param id - Object id.
   */
  release(id: string): void {
    this.objects.delete(id)
    this.groups.forEach((ids) => ids.delete(id))
  }

  /**
   * Forgets every id in a group. Unknown groups are ignored.
   *
   * @param group - Group name.
   */
  releaseGroup(group: string): void {
    this.groups.get(group)?.forEach((id) => this.objects.delete(id))
    this.groups.delete(group)
  }

  /** Forgets everything. Ids keep counting up, so old ids never resolve again. */
  clear(): void {
    this.objects.clear()
    this.groups.clear()
  }
}
