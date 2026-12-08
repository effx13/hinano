import type { JSX } from 'solid-js'

/**
 * Props shared by {@link Icon} and every built-in icon such as
 * {@link RefreshIcon}.
 */
export interface IconProps {
  /**
   * Width and height in CSS pixels. The 24×24 artwork scales to fit.
   *
   * @default 16
   */
  size?: number
  /**
   * Accessible name. With a title the icon gets `role="img"` and a `<title>`
   * element (which browsers also show as a tooltip); without one it is
   * `aria-hidden`, which is right when the surrounding control already has a
   * label, as `ToolbarButton` from `@hinano/ui/toolbar` does.
   */
  title?: string
}

/**
 * Base 24×24 stroke icon that every built-in icon is drawn with: no fill,
 * 2px round strokes in `currentColor`, so it takes the text color of its
 * parent. Wrap your own SVG paths in it so custom icons match the built-in
 * set.
 *
 * @param props.size - See {@link IconProps.size}.
 * @param props.title - See {@link IconProps.title}.
 * @param props.children - SVG shapes drawn in a `0 0 24 24` view box.
 * @returns An `<svg>` element with the `icon` class.
 *
 * @example
 * import { Icon } from '@hinano/ui/icons'
 *
 * const BugIcon = () => (
 *   <Icon>
 *     <rect x="7" y="6" width="10" height="14" rx="5" />
 *     <path d="M12 10v6M4 13h3M17 13h3" />
 *   </Icon>
 * )
 */
export function Icon(props: IconProps & { children: JSX.Element }) {
  return (
    <svg
      class="icon"
      viewBox="0 0 24 24"
      width={props.size ?? 16}
      height={props.size ?? 16}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={props.title ? undefined : 'true'}
      role={props.title ? 'img' : undefined}
    >
      {props.title ? <title>{props.title}</title> : null}
      {props.children}
    </svg>
  )
}

function icon(paths: () => JSX.Element) {
  return (props: IconProps) => <Icon {...props}>{paths()}</Icon>
}

/** Prompt chevron with an underscore. Used for the floating launcher button that opens hinano. */
export const TerminalIcon = icon(() => (
  <>
    <path d="m4 17 6-5-6-5" />
    <path d="M12 19h8" />
  </>
))

/** Diagonal cross, for closing a details pane or removing a filter. */
export const CloseIcon = icon(() => (
  <>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </>
))

/** Circle with a slash, for clearing a log such as the console or the network list. */
export const ClearIcon = icon(() => (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m5.7 5.7 12.6 12.6" />
  </>
))

/** Right-pointing triangle, for running code or resuming. */
export const PlayIcon = icon(() => <path d="m7 4 13 8-13 8z" />)

/** Two vertical bars, for pausing a live view. */
export const PauseIcon = icon(() => (
  <>
    <path d="M8 5v14" />
    <path d="M16 5v14" />
  </>
))

/** Circle, for toggling recording. Pair it with the `active` prop of `ToolbarButton`. */
export const RecordIcon = icon(() => <circle cx="12" cy="12" r="6" />)

/** Circular arrow, for reloading data from the page. */
export const RefreshIcon = icon(() => (
  <>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </>
))

/** Magnifying glass, for search fields and search toggles. */
export const SearchIcon = icon(() => (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
))

/** Funnel, for showing filter options. */
export const FilterIcon = icon(() => <path d="M3 5h18l-7 8v6l-4-2v-4z" />)

/** Trash can, for deleting stored entries such as a cache or a database. */
export const TrashIcon = icon(() => (
  <>
    <path d="M4 7h16" />
    <path d="M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M9 7V4h6v3" />
  </>
))

/** Two overlapping sheets, for copying to the clipboard. */
export const CopyIcon = icon(() => (
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>
))

/** Arrow into a tray, for saving content as a file. */
export const DownloadIcon = icon(() => (
  <>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M5 20h14" />
  </>
))

/** Right chevron, for collapsed tree items and "open" or "next" actions. */
export const ChevronRightIcon = icon(() => <path d="m9 6 6 6-6 6" />)

/** Down chevron, for expanded tree items and dropdowns. */
export const ChevronDownIcon = icon(() => <path d="m6 9 6 6 6-6" />)

/** Left chevron, for "back" buttons that leave a details view on narrow screens. */
export const ChevronLeftIcon = icon(() => <path d="m15 6-6 6 6 6" />)

/** Cursor in a selection frame, for picking an element on the page. */
export const InspectIcon = icon(() => (
  <>
    <path d="M4 4h7M4 4v7M20 20h-7M20 20v-7" />
    <path d="m10 10 10 4-4 2-2 4z" />
  </>
))

/** Gear drawn as a hub with spokes, for opening settings. */
export const SettingsIcon = icon(() => (
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
  </>
))

/** Arrow leaving a box, for opening something in a new tab or another panel. */
export const ExternalIcon = icon(() => (
  <>
    <path d="M14 4h6v6" />
    <path d="M20 4 10 14" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </>
))

/** Plus sign, for adding an entry. */
export const PlusIcon = icon(() => <path d="M12 5v14M5 12h14" />)

/** Pencil, for editing a value in place. */
export const EditIcon = icon(() => (
  <>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="m13 7 4 4" />
  </>
))
