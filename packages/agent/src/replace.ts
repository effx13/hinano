import { disguise } from './disguise'

/**
 * Puts `value` on `target[key]` as a hidden own property and returns a function that puts
 * back exactly what was there before: the original own property, or nothing, so the
 * prototype's method shows through again. Functions are disguised as the original.
 *
 * @param target - Object to patch, such as `navigator.geolocation`.
 * @param key - Property name.
 * @param value - Replacement value.
 * @returns A restore function. It leaves the property alone if someone replaced it since.
 *
 * @remarks
 * Unlike assigning to the property, this leaves no trace once restored: `hasOwnProperty`
 * and `Object.keys` answer as they did before the patch.
 *
 * @example
 * const restore = replaceProperty(navigator.geolocation, 'clearWatch', function (id) {
 *   forget(id)
 * })
 * restore()
 */
export function replaceProperty<T extends object>(
  target: T,
  key: keyof T & string,
  value: unknown,
): () => void {
  const own = Object.getOwnPropertyDescriptor(target, key)
  if (typeof value === 'function') disguise(value as () => void, target[key])
  Object.defineProperty(target, key, {
    configurable: true,
    writable: true,
    enumerable: own ? own.enumerable : false,
    value,
  })
  return () => {
    if (target[key] !== value) return
    if (own) Object.defineProperty(target, key, own)
    else delete target[key]
  }
}
