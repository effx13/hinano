/** A reference that does not keep its target alive, like the built-in `WeakRef`. */
export interface WeakReference<T extends object> {
  /** Returns the target, or `undefined` once it was garbage collected. */
  deref(): T | undefined
}

interface WeakRefConstructor {
  new <T extends object>(value: T): WeakReference<T>
}

/**
 * Creates a weak reference to an object, to keep a list of page objects without keeping the
 * objects themselves alive.
 *
 * @param value - The object to refer to.
 * @returns A `WeakRef` where the browser has one.
 *
 * @remarks
 * Browsers without `WeakRef` (Safari before 14.1, Chrome before 84) get a reference that
 * keeps the object alive, so drop the references yourself when they are no longer needed.
 *
 * @example
 * const seen = new Set<WeakReference<Animation>>()
 * seen.add(weakRef(animation))
 * seen.forEach((ref) => ref.deref()?.cancel())
 */
export function weakRef<T extends object>(value: T): WeakReference<T> {
  const Ref = (globalThis as { WeakRef?: WeakRefConstructor }).WeakRef
  return Ref ? new Ref(value) : { deref: () => value }
}
