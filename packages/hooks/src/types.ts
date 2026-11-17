export interface HookHandle {
  detected(): boolean
}

export interface HookDefinition<T extends HookHandle = HookHandle> {
  readonly id: string
  install(target: typeof globalThis): T | undefined
}
