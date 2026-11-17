import type { JSX } from 'solid-js'
import { createMemo, createSignal, For, Show } from 'solid-js'

export interface DataGridColumn<T> {
  id: string
  title: string
  /** CSS width such as `80px` or `30%`. Columns without one share the rest. */
  width?: string
  /** Value used for sorting and as the default cell text. */
  value?: (row: T) => string | number | undefined
  /** Custom cell content. Falls back to `value`. */
  render?: (row: T) => JSX.Element
  sortable?: boolean
  align?: 'start' | 'end'
}

export interface DataGridProps<T> {
  columns: ReadonlyArray<DataGridColumn<T>>
  rows: readonly T[]
  rowKey: (row: T) => string | number
  selected?: string | number
  onSelect?: (row: T) => void
  rowClass?: (row: T) => string | undefined
  empty?: JSX.Element
}

type Sort = { id: string; direction: 1 | -1 } | undefined

function compare(a: string | number | undefined, b: string | number | undefined): number {
  if (a === b) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  return a < b ? -1 : 1
}

/**
 * Table with a sticky header, sortable columns and row selection. Built for
 * request lists, storage entries and similar logs.
 */
export function DataGrid<T>(props: DataGridProps<T>) {
  const [sort, setSort] = createSignal<Sort>()

  const rows = createMemo(() => {
    const current = sort()
    const column = current && props.columns.find((item) => item.id === current.id)
    if (!current || !column?.value) return props.rows

    const value = column.value
    return props.rows.slice().sort((a, b) => compare(value(a), value(b)) * current.direction)
  })

  const toggleSort = (column: DataGridColumn<T>) => {
    if (column.sortable === false || !column.value) return
    const current = sort()
    if (current?.id !== column.id) setSort({ id: column.id, direction: 1 })
    else if (current.direction === 1) setSort({ id: column.id, direction: -1 })
    else setSort(undefined)
  }

  return (
    <div class="grid-scroll">
      <table class="grid">
        <colgroup>
          <For each={props.columns}>{(column) => <col style={{ width: column.width }} />}</For>
        </colgroup>
        <thead>
          <tr>
            <For each={props.columns}>
              {(column) => (
                <th
                  scope="col"
                  classList={{
                    sortable: column.sortable !== false && !!column.value,
                    end: column.align === 'end',
                  }}
                  aria-sort={
                    sort()?.id === column.id
                      ? sort()!.direction === 1
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                  onClick={() => toggleSort(column)}
                >
                  {column.title}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={rows()}>
            {(row) => (
              <tr
                class={props.rowClass?.(row)}
                classList={{
                  selected: props.selected !== undefined && props.selected === props.rowKey(row),
                }}
                aria-selected={props.selected === props.rowKey(row)}
                onClick={() => props.onSelect?.(row)}
              >
                <For each={props.columns}>
                  {(column) => (
                    <td classList={{ end: column.align === 'end' }}>
                      {column.render ? column.render(row) : (column.value?.(row) ?? '')}
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <Show when={props.rows.length === 0 && props.empty}>{props.empty}</Show>
    </div>
  )
}
