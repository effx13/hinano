import type { ReactHookHandle } from '@hinano/hooks'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { asForm } from './form'
import type { FormMethods } from './form'
import { createHighlight } from './highlight'
import { ReactHookFormPanel } from './panel'
import css from './styles.css?inline'
import { createFormTracker } from './tracker'

/** Something with a React Hook Form `control`: what `useForm` or `createFormControl` returns. */
export interface ReactHookFormSource {
  /** The form's `control` object. */
  control: object
}

/** Options for {@link reactHookFormPlugin}. */
export interface ReactHookFormPluginOptions {
  /**
   * A form to list in addition to the ones found on the page, or several keyed by the name
   * shown in the form picker, such as `{ login: loginForm, search: searchForm }`.
   *
   * Pass the whole object `createFormControl` or `useForm` returned rather than
   * `{ control }`: validating needs its other methods. A form that is also found on the page
   * is listed once, under this name.
   *
   * @default undefined, so only forms found on the page are listed
   */
  form?: ReactHookFormSource | Record<string, ReactHookFormSource>
}

function namedForms(form: ReactHookFormPluginOptions['form']): Array<[string, FormMethods]> {
  const single = asForm(form)
  if (single) return [['', single]]
  return Object.entries(form ?? {}).flatMap(([name, value]): Array<[string, FormMethods]> => {
    const methods = asForm(value)
    return methods ? [[name, methods]] : []
  })
}

/**
 * Creates a panel for React Hook Form. It lists the forms mounted on the page without any
 * change to the app, and shows the selected form's state and every field with its value, error
 * and dirty, touched and validating flags. Fields can be filtered, shown in the page, validated
 * and reset.
 *
 * Forms are found by looking for `useForm` in the page's React trees, in development and
 * production builds. The panel follows forms only while it is visible.
 *
 * In the script-tag build it ships as a lazy bundled integration with id `react-hook-form`.
 * That copy is created without options.
 *
 * @remarks
 * Works with React Hook Form 7. React Hook Form computes parts of `formState` only when a
 * component reads them, and the panel never turns them on, because that would change how the
 * app renders and validates:
 *
 * - `isValid` is shown as "not tracked" until the app reads `formState.isValid`.
 * - Validating flags appear only when the app reads `isValidating` or `validatingFields`.
 * - `isDirty` and dirty flags the app does not read are worked out from the default values, so
 *   a value changed by `setValue` without `shouldDirty` counts as dirty.
 * - State read only through `form.subscribe()` counts as not read.
 *
 * Production builds usually minify component names, so there a form without an `id`, `name` or
 * `aria-label` is labelled by a minified name or its fields. The validate and reset actions
 * call the form's own `trigger`, `reset` and `resetField`, as if the app had.
 *
 * @param options - Extra forms to list. Defaults to `{}`.
 * @returns A new plugin instance with id `react-hook-form`.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { reactHookFormPlugin } from '@hinano/devtools/react-hook-form'
 *
 * init({ plugins: [reactHookFormPlugin()] })
 *
 * @example
 * export const checkout = createFormControl<CheckoutValues>({ mode: 'onBlur' })
 *
 * init({ plugins: [reactHookFormPlugin({ form: { checkout } })] })
 *
 * @see {@link ReactHookFormPluginOptions}
 */
export function reactHookFormPlugin(options: ReactHookFormPluginOptions = {}): HinanoPlugin {
  return definePlugin({
    id: 'react-hook-form',
    name: 'React Hook Form',

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const highlight = createHighlight(document)
      const track = (onChange: () => void) =>
        createFormTracker({
          win: window,
          hook: context.hook<ReactHookHandle>('react'),
          forms: namedForms(options.form),
          onChange,
        })
      const dispose = render(
        () => <ReactHookFormPanel ui={context.ui} highlight={highlight} track={track} />,
        container,
      )
      return () => {
        dispose()
        highlight.dispose()
        removeStyle()
      }
    },
  })
}

export default reactHookFormPlugin
