import { definePlugin } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import type { AnyRouter } from '@tanstack/router-core'
import { renderEmbed } from './embed'
import { collectGlobal, createTargets } from './targets'
import type { Targets } from './targets'
import type { RouterFrameGlobals } from './types'

/**
 * Options for {@link tanstackRouterPlugin}. Usually unnecessary, because TanStack Router
 * registers itself on {@link ROUTER_GLOBAL}.
 */
export interface TanstackRouterPluginOptions {
  /**
   * The router to inspect, or several keyed by the name shown in the router picker, such as
   * `{ app: router, docs: docsRouter }`.
   *
   * Pass it when the page creates more than one router, or when the router is created outside
   * the browser global (for example inside an iframe or a test harness). These are listed before
   * routers found on {@link ROUTER_GLOBAL}, and the first one is selected when the panel opens.
   * A single router is labelled `Router`. The picker appears once there are two or more routers;
   * at most 8 are kept, dropping the oldest one that is not selected.
   *
   * @default undefined, so only routers that registered on `window.__TSR_ROUTER__` are shown
   */
  router?: AnyRouter | Record<string, AnyRouter>
}

/**
 * Name of the global TanStack Router assigns every router to when it is created in the browser,
 * `__TSR_ROUTER__`, and that its own devtools read. {@link tanstackRouterPlugin} watches it, so
 * routers created before or after the plugin is added are picked up without options.
 *
 * Each router assigned to it becomes an entry in the picker, labelled `window.__TSR_ROUTER__`,
 * then `#2`, `#3` and so on. The same router assigned again is ignored.
 */
export const ROUTER_GLOBAL = '__TSR_ROUTER__'

function isRouter(value: unknown): value is AnyRouter {
  return typeof (value as AnyRouter | undefined)?.navigate === 'function'
}

/**
 * Creates a panel that runs the official TanStack Router devtools
 * (`@tanstack/router-devtools-core`) against the page's router: the route tree, active matches
 * with their params, search, loader data and status, and the current and pending locations. It
 * works with every adapter (React, Solid and others) and follows navigations, loads and loader
 * updates as they happen.
 *
 * During `setup` it registers the routers from `options` and starts watching
 * {@link ROUTER_GLOBAL}, which TanStack Router sets on its own, so most apps need no options.
 * Nothing heavy runs until the tab is first opened, when the devtools bundle is loaded into an
 * isolated frame. Until a router exists, the tab explains how to provide one.
 *
 * In the script-tag build it ships as a lazy bundled integration with id `tanstack-router`:
 * load it with `Hinano.init().load('tanstack-router')`, `data-plugins="tanstack-router"`, or the
 * Integrations list in Settings. That copy is created without options and relies on the global.
 *
 * @remarks
 * Requires `@tanstack/router-core` v1 (any v1 adapter brings it). On pages with a Content
 * Security Policy the devtools frame needs the nonce from the hinano script tag; otherwise the tab
 * reports that the page blocked its script. The plugin id is fixed, so add it only once per hinano
 * instance and pass every router through one `router` record.
 *
 * @param options - Routers to inspect. Defaults to `{}`.
 * @returns A new plugin instance with id `tanstack-router`.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { tanstackRouterPlugin } from '@hinano/devtools/tanstack-router'
 * import { createRouter } from '@tanstack/react-router'
 * import { routeTree } from './routeTree.gen'
 *
 * const router = createRouter({ routeTree })
 *
 * init({ plugins: [tanstackRouterPlugin({ router })] })
 *
 * @see {@link TanstackRouterPluginOptions}
 * @see {@link https://tanstack.com/router/latest/docs/framework/react/devtools | TanStack Router Devtools}
 */
export function tanstackRouterPlugin(options: TanstackRouterPluginOptions = {}): HinanoPlugin {
  let targets: Targets<AnyRouter> | undefined

  return definePlugin({
    id: 'tanstack-router',
    name: 'TanStack Router',
    order: 61,

    setup() {
      targets = createTargets<AnyRouter>()

      const { router } = options
      if (isRouter(router)) targets.add(router, 'Router')
      else for (const [name, value] of Object.entries(router ?? {})) targets.add(value, name)

      return collectGlobal(targets, ROUTER_GLOBAL)
    },

    render(container, context) {
      return renderEmbed<AnyRouter>(container, {
        context,
        targets: targets!,
        title: 'TanStack Router devtools',
        pickerLabel: 'Router',
        empty: {
          title: 'No TanStack Router found',
          steps: [
            {
              text: 'TanStack Router registers itself on window.__TSR_ROUTER__ when it is created in the browser. Create the router, then reopen this tab.',
              code: 'const router = createRouter({ routeTree })',
            },
            {
              text: 'Or pass it to the plugin when you install hinano from npm:',
              code: 'init({ plugins: [tanstackRouterPlugin({ router })] })',
            },
          ],
        },
        code: () => import('./frame-code').then((module) => module.default),
        globals: (router) => ({ router }),
        retarget: (globals, router) => (globals as RouterFrameGlobals).setRouter?.(router),
      })
    },
  })
}

export default tanstackRouterPlugin
