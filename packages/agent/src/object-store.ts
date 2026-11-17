export class ObjectStore {
  private nextId = 1
  private readonly objects = new Map<string, unknown>()
  private readonly groups = new Map<string, Set<string>>()

  register(value: unknown, group: string): string {
    const id = `${this.nextId++}`
    this.objects.set(id, value)
    let ids = this.groups.get(group)
    if (!ids) this.groups.set(group, (ids = new Set()))
    ids.add(id)
    return id
  }

  has(id: string): boolean {
    return this.objects.has(id)
  }

  get(id: string): unknown {
    return this.objects.get(id)
  }

  groupOf(id: string): string {
    for (const [group, ids] of this.groups) if (ids.has(id)) return group
    return 'console'
  }

  release(id: string): void {
    this.objects.delete(id)
    this.groups.forEach((ids) => ids.delete(id))
  }

  releaseGroup(group: string): void {
    this.groups.get(group)?.forEach((id) => this.objects.delete(id))
    this.groups.delete(group)
  }

  clear(): void {
    this.objects.clear()
    this.groups.clear()
  }
}
