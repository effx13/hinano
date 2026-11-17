import { definePlugin } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import type { AnyRouter } from '@tanstack/router-core'
import { renderEmbed } from './embed'
import { collectGlobal, createTargets } from './targets'
import type { Targets } from './targets'
import type { RouterFrameGlobals } from './types'

export interface TanstackRouterPluginOptions {
  /** The router to inspect, or several keyed by the name shown in the router picker. */
  router?: AnyRouter | Record<string, AnyRouter>
}

/** Global every TanStack Router assigns itself to in the browser, read by its devtools. */
export const ROUTER_GLOBAL = '__TSR_ROUTER__'

function isRouter(value: unknown): value is AnyRouter {
  return typeof (value as AnyRouter | undefined)?.navigate === 'function'
}

/**
 * The official TanStack Router devtools as a noah panel. Without options it shows the router
 * that TanStack Router registers on `window.__TSR_ROUTER__`.
 *
 * @example
 * init({ plugins: [tanstackRouterPlugin({ router })] })
 */
export function tanstackRouterPlugin(options: TanstackRouterPluginOptions = {}): NoahPlugin {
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
              text: 'Or pass it to the plugin when you install noah from npm:',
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
