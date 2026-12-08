import type { JSX } from 'solid-js'
import { createMemo, createSignal, For, Show } from 'solid-js'

/**
 * Describes one column of a {@link DataGrid}: its header, width, how to read a
 * cell value from a row and, optionally, how to render the cell.
 *
 * @example
 * const status: DataGridColumn<Request> = {
 *   id: 'status',
 *   title: 'Status',
 *   width: '64px',
 *   align: 'end',
 *   value: (request) => request.status,
 * }
 */
export interface DataGridColumn<T> {
  /**
   * Stable identifier of the column. The grid uses it to remember which column
   * is sorted, so keep it the same when you rebuild the `columns` array.
   */
  id: string
  /** Header text. */
  title: string
  /**
   * CSS width of the column, such as `80px` or `30%`. Columns without a width
   * share the remaining space.
   */
  width?: string
  /**
   * Reads the cell's primitive value from a row. It is used for sorting and,
   * when there is no `render`, as the cell text (`undefined` renders as an empty
   * cell). A column without `value` cannot be sorted.
   */
  value?: (row: T) => string | number | undefined
  /**
   * Custom cell content, such as a status badge or a name with an icon. When it
   * is set, `value` is still used for sorting but not for display.
   */
  render?: (row: T) => JSX.Element
  /**
   * Set to `false` to stop the header from toggling sort order. Columns are
   * sortable by default as long as they have a `value`.
   *
   * @default true
   */
  sortable?: boolean
  /**
   * Horizontal alignment of the header and cells. Use `'end'` for numbers such
   * as sizes and durations.
   *
   * @default 'start'
   */
  align?: 'start' | 'end'
}

/** Props of {@link DataGrid}. */
export interface DataGridProps<T> {
  /**
   * Columns to show, in order. The array may change over time, for example to
   * hide columns when a details pane takes up space.
   */
  columns: ReadonlyArray<DataGridColumn<T>>
  /**
   * Rows to show, in their natural order. Filter them before passing them in;
   * the grid only sorts. Every row is rendered (there is no virtualization), so
   * cap very long lists yourself.
   */
  rows: readonly T[]
  /**
   * Returns a unique, stable key for a row. It is compared against `selected`
   * with `===`.
   */
  rowKey: (row: T) => string | number
  /**
   * Key of the selected row, as returned by `rowKey`. The selected row gets the
   * `selected` class and `aria-selected="true"`. Leave it `undefined` when
   * nothing is selected.
   */
  selected?: string | number
  /**
   * Called when a row is clicked or tapped. Selection is controlled: the grid
   * does not change `selected` itself, so update it here, and clear it when the
   * same row is clicked again if you want clicks to toggle.
   */
  onSelect?: (row: T) => void
  /**
   * Extra class names for a row, such as `'failed'` or `'pending'`, to style
   * its state from your panel's CSS.
   */
  rowClass?: (row: T) => string | undefined
  /**
   * Content shown below the header when `rows` is empty, typically an
   * `EmptyState` from `@hinano/ui/layout`.
   */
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
 *
 * Clicking a sortable header cycles through ascending, descending and the
 * original row order. The sort state lives inside the grid and is reset when
 * the grid is unmounted. Values compare with `<`, so strings sort by code unit
 * rather than locale, and `undefined` values go last in ascending order and
 * first in descending order.
 *
 * @param props - See {@link DataGridProps}.
 * @returns A scrollable table element.
 *
 * @remarks
 * Selection is fully controlled through `selected` and `onSelect`. Rows get
 * larger padding on touch screens (`pointer: coarse`) so they are easy to tap.
 * The grid relies on `uiStyles` from `@hinano/ui/styles`, which the hinano shell
 * already injects into the devtools shadow root.
 *
 * @example
 * import { DataGrid } from '@hinano/ui/data-grid'
 * import type { DataGridColumn } from '@hinano/ui/data-grid'
 * import { EmptyState } from '@hinano/ui/layout'
 *
 * const columns: DataGridColumn<Entry>[] = [
 *   { id: 'key', title: 'Key', value: (entry) => entry.key },
 *   { id: 'size', title: 'Size', width: '72px', align: 'end', value: (entry) => entry.size },
 * ]
 *
 * function Entries(props: { entries: Entry[] }) {
 *   const [selected, setSelected] = createSignal<string>()
 *   return (
 *     <DataGrid
 *       columns={columns}
 *       rows={props.entries}
 *       rowKey={(entry) => entry.key}
 *       selected={selected()}
 *       onSelect={(entry) => setSelected(entry.key === selected() ? undefined : entry.key)}
 *       empty={<EmptyState title="No entries" />}
 *     />
 *   )
 * }
 *
 * @see `SplitView` from `@hinano/ui/split-view` to show the selected row's
 * details next to the grid.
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
    <div class="grid-scroll" tabindex="0">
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
