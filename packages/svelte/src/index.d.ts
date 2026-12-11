import type { InitOptions } from '@hinano/devtools'
import type { SvelteComponent } from 'svelte'

/**
 * Props for {@link HinanoDevtools}: every option of `init` from `@hinano/devtools` except
 * `agent`. Read once, when the first instance mounts.
 */
export interface HinanoDevtoolsProps {
  /** Opens the panel right away instead of showing only the launcher button. */
  defaultOpen?: boolean
  /** Default theme, used until the user picks one in Settings. The user's choice wins. */
  theme?: InitOptions['theme']
  /** Extra plugins to add, for example your own or `@hinano/devtools/*` integrations. */
  plugins?: InitOptions['plugins']
  /** CSP nonce for the scripts and styles hinano adds. */
  nonce?: string
  /** Element the devtools host element is appended to. Defaults to `<html>`. */
  container?: InitOptions['container']
  /** Set to `false` to skip installing the early framework hooks. */
  hooks?: boolean
  /** Set to `false` to start without the default panels, with only `plugins`. */
  defaults?: boolean
  /** Bundled plugins that can be loaded later by id and are listed in Settings. */
  manifests?: InitOptions['manifests']
  /** Base URL, ending with a slash, that the `manifests` files are served from. */
  pluginBaseUrl?: string
}

/**
 * Adds hinano to a Svelte 4 or 5 app (including SvelteKit). Place it once, for example in the
 * root `+layout.svelte`. It renders nothing; the devtools attach their own element outside
 * the app when the component mounts in the browser.
 *
 * In production builds this is an empty component and the bundler drops every hinano module,
 * based on `esm-env`'s `DEV` flag. Import from `@hinano/svelte/production` to ship hinano on
 * purpose, for example in a staging build.
 *
 * @example
 * ```svelte
 * <script>
 *   import { HinanoDevtools } from '@hinano/svelte'
 * </script>
 *
 * <slot />
 * <HinanoDevtools theme="dark" />
 * ```
 */
export declare class HinanoDevtools extends SvelteComponent<HinanoDevtoolsProps> {}
