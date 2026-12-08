/**
 * What an installed early hook leaves in the hook registry. Integrations read it with
 * `getHook(id)` from `@hinano/plugin-kit`; hook-specific handles add more fields, such as
 * {@link ReactHookHandle.stub}.
 */
export interface HookHandle {
  /**
   * Whether the hook has seen its framework on this page, for example a React renderer
   * registering itself. The Settings panel uses it to suggest the matching integration.
   * Errors thrown here are treated as `false`.
   */
  detected(): boolean
}

/** An early framework hook that {@link installHooks} can install. */
export interface HookDefinition<T extends HookHandle = HookHandle> {
  /**
   * Hook id, such as `react`. Matches {@link PluginManifest.hook} of the integration that
   * uses it, and the ids accepted by {@link InstallHooksOptions}.
   */
  readonly id: string
  /**
   * Installs the hook on the given global object, usually by defining the global a
   * framework's devtools integration looks for.
   *
   * @param target - The window to install into.
   * @returns The handle to store in the registry, or `undefined` when there is nothing to
   * install, in which case the hook is skipped.
   */
  install(target: typeof globalThis): T | undefined
}
