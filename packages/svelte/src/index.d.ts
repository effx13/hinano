import type { InitOptions } from '@noah/devtools'
import type { SvelteComponent } from 'svelte'

/** Props for {@link NoahDevtools}. Read once, when the first instance mounts. */
export interface NoahDevtoolsProps {
  /** Opens the panel right away instead of showing only the launcher button. */
  defaultOpen?: boolean
  /** Initial theme; a theme picked in Settings takes precedence. */
  theme?: InitOptions['theme']
  /** Extra plugins to add, for example your own or `@noah/plugin-*` integrations. */
  plugins?: InitOptions['plugins']
  /** CSP nonce for the scripts and styles noah adds. */
  nonce?: string
}

/**
 * Adds noah to a Svelte 4 or 5 app (including SvelteKit). Place it once, for example in the
 * root `+layout.svelte`. It renders nothing; the devtools attach their own element to
 * `document.body` when the component mounts in the browser.
 *
 * In production builds this is an empty component and the bundler drops every noah module,
 * based on `esm-env`'s `DEV` flag. Import from `@noah/svelte/production` to ship noah on
 * purpose, for example in a staging build.
 *
 * @example
 * ```svelte
 * <script>
 *   import { NoahDevtools } from '@noah/svelte'
 * </script>
 *
 * <slot />
 * <NoahDevtools theme="dark" />
 * ```
 */
export declare class NoahDevtools extends SvelteComponent<NoahDevtoolsProps> {}
