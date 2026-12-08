/**
 * Makes a wrapper around a page function look like the function it wraps: the same `name`
 * and `length`, and `toString()` returns the original's source, such as
 * `function fetch() { [native code] }`.
 *
 * hinano wraps `console`, `fetch`, `XMLHttpRequest`, `WebSocket` and `history` methods to
 * capture what the page does. Some libraries look at those functions before using them, for
 * example error trackers that only trust a native `fetch`, so the wrappers should not stand
 * out.
 *
 * @param wrapper - The replacement function.
 * @param original - The function it wraps.
 * @returns `wrapper`, changed in place.
 *
 * @remarks
 * `Function.prototype.toString.call(wrapper)` still shows the wrapper's source. Changing
 * that would mean patching `Function.prototype.toString` for the whole page, which is more
 * intrusive than the problem it solves.
 *
 * @example
 * const original = window.fetch
 * window.fetch = disguise(function (...args) {
 *   record(args)
 *   return original.apply(this, args)
 * }, original)
 */
export function disguise<T extends (...args: never[]) => unknown>(
  wrapper: T,
  original: unknown,
): T {
  if (typeof original !== 'function') return wrapper
  try {
    Object.defineProperties(wrapper, {
      name: { value: original.name, configurable: true },
      length: { value: original.length, configurable: true },
      toString: {
        value: Function.prototype.toString.bind(original),
        configurable: true,
        writable: true,
      },
    })
  } catch {}
  return wrapper
}
