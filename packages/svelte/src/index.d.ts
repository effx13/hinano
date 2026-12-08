import type { InitOptions } from '@hinano/devtools'
import type { SvelteComponent } from 'svelte'

/** Props for {@link HinanoDevtools}. Read once, when the first instance mounts. */
export interface HinanoDevtoolsProps {
  /** Opens the panel right away instead of showing only the launcher button. */
  defaultOpen?: boolean
  /** Initial theme; a theme picked in Settings takes precedence. */
  theme?: InitOptions['theme']
  /** Extra plugins to add, for example your own or `@hinano/plugin-*` integrations. */
  plugins?: InitOptions['plugins']
  /** CSP nonce for the scripts and styles hinano adds. */
  nonce?: string
}

/**
 * Adds hinano to a Svelte 4 or 5 app (including SvelteKit). Place it once, for example in the
 * root `+layout.svelte`. It renders nothing; the devtools attach their own element to
 * `document.body` when the component mounts in the browser.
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
