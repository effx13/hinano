import type { JSX } from 'solid-js'

export interface IconProps {
  size?: number
  title?: string
}

/** Base 24×24 stroke icon. Wrap your own paths in it to match the built-in set. */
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

export const TerminalIcon = icon(() => (
  <>
    <path d="m4 17 6-5-6-5" />
    <path d="M12 19h8" />
  </>
))

export const CloseIcon = icon(() => (
  <>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </>
))

export const ClearIcon = icon(() => (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m5.7 5.7 12.6 12.6" />
  </>
))

export const PlayIcon = icon(() => <path d="m7 4 13 8-13 8z" />)

export const PauseIcon = icon(() => (
  <>
    <path d="M8 5v14" />
    <path d="M16 5v14" />
  </>
))

export const RecordIcon = icon(() => <circle cx="12" cy="12" r="6" />)

export const RefreshIcon = icon(() => (
  <>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </>
))

export const SearchIcon = icon(() => (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
))

export const FilterIcon = icon(() => <path d="M3 5h18l-7 8v6l-4-2v-4z" />)

export const TrashIcon = icon(() => (
  <>
    <path d="M4 7h16" />
    <path d="M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M9 7V4h6v3" />
  </>
))

export const CopyIcon = icon(() => (
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>
))

export const DownloadIcon = icon(() => (
  <>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M5 20h14" />
  </>
))

export const ChevronRightIcon = icon(() => <path d="m9 6 6 6-6 6" />)

export const ChevronDownIcon = icon(() => <path d="m6 9 6 6 6-6" />)

export const ChevronLeftIcon = icon(() => <path d="m15 6-6 6 6 6" />)

export const InspectIcon = icon(() => (
  <>
    <path d="M4 4h7M4 4v7M20 20h-7M20 20v-7" />
    <path d="m10 10 10 4-4 2-2 4z" />
  </>
))

export const SettingsIcon = icon(() => (
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
  </>
))

export const ExternalIcon = icon(() => (
  <>
    <path d="M14 4h6v6" />
    <path d="M20 4 10 14" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </>
))

export const PlusIcon = icon(() => <path d="M12 5v14M5 12h14" />)

export const EditIcon = icon(() => (
  <>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="m13 7 4 4" />
  </>
))
