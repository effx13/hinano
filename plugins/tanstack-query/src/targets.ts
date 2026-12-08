import { createState, onGlobalAssigned } from '@hinano/plugin-kit'
import type { State } from '@hinano/plugin-kit'

export interface Target<T> {
  id: number
  label: string
  value: T
}

export interface Targets<T> {
  readonly list: State<Array<Target<T>>>
  readonly selected: State<Target<T> | undefined>
  add(value: T, label: string): void
  select(id: number): void
}

const MAX_TARGETS = 8

export function createTargets<T>(): Targets<T> {
  const list = createState<Array<Target<T>>>([])
  const selected = createState<Target<T> | undefined>(undefined)
  let nextId = 1

  return {
    list,
    selected,

    add(value, label) {
      if (!value || list.get().some((target) => target.value === value)) return

      const target = { id: nextId++, label, value }
      let next = [...list.get(), target]

      if (next.length > MAX_TARGETS) {
        const oldest = next.find((item) => item !== selected.get())
        next = next.filter((item) => item !== oldest)
      }

      list.set(next)
      if (!selected.get()) selected.set(target)
    },

    select(id) {
      const target = list.get().find((item) => item.id === id)
      if (target) selected.set(target)
    },
  }
}

// Every value the page assigns to the global becomes a target, labelled in assignment order.
export function collectGlobal<T>(targets: Targets<T>, name: string): () => void {
  let count = 0

  return onGlobalAssigned<T>(name, (value) => {
    count += 1
    targets.add(value, count === 1 ? `window.${name}` : `window.${name} #${count}`)
  })
}
