/** Ways to find one element, best first. Each is a path: every item but the last names a shadow host. */
export type Selectors = string[][]

/**
 * One step of a recording, in the format of Chrome's Recorder and `@puppeteer/replay`.
 * Properties hinano does not use are kept, so an imported recording exports unchanged.
 */
export interface Step {
  type: string
  selectors?: Selectors
  assertedEvents?: Array<{ type: string; url?: string; title?: string }>
  /** Set on a `change` step whose value is a secret. The value is never recorded. */
  masked?: boolean
  /** Set on a `change` step of a native `<select>`. */
  control?: 'select'
  url?: string
  value?: string
  key?: string
  x?: number
  y?: number
  offsetX?: number
  offsetY?: number
  width?: number
  height?: number
  timeout?: number
  count?: number
  operator?: string
  /** `false` on a `waitForElement` step that waits for the element to go away. */
  visible?: boolean
  attributes?: Record<string, string>
  properties?: Record<string, unknown>
  expression?: string
  /** Mouse button of a click, `primary` by default. */
  button?: string
  /** How long a click is held, in milliseconds. */
  duration?: number
  deviceType?: string
  [key: string]: unknown
}

/** A saved user flow. */
export interface Recording {
  id: string
  title: string
  /** When it was recorded or imported, in milliseconds since the epoch. */
  created: number
  steps: Step[]
}
