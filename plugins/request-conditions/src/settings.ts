/** What happens to a request that matches a {@link ConditionRule}. */
export type RuleAction = 'block' | 'throttle' | 'delay' | 'fail' | 'mock'

/** One entry of the rule list. The first enabled rule that matches a request applies. */
export interface ConditionRule {
  /** Identifies the rule in the hit counters. */
  id: string
  enabled: boolean
  /** Text to find in the absolute URL, ignoring case. `*` stands for any characters. */
  pattern: string
  /** Upper-case HTTP method, or an empty string for any method. */
  method: string
  action: RuleAction
  /** For `throttle`: the speed, which replaces the one that applies to all requests. */
  preset: PresetId
  /** For `delay`: the shortest time until the response arrives, in milliseconds. */
  delay: number
  /** For `fail` and `mock`: the status code, from 200 to 599. */
  status: number
  /** For `mock`: the `Content-Type` response header. */
  contentType: string
  /** For `mock`: the response body. */
  body: string
}

/** Network speed and reliability. Zero means no limit. */
export interface Throttle {
  /** Shortest time from the request to the response, in milliseconds. */
  latency: number
  /** Download speed in kilobits per second, shared by all requests. */
  download: number
  /** Upload speed in kilobits per second. */
  upload: number
  /** Percentage of requests that fail with a network error. */
  failure: number
}

/** Name of a throttling preset. */
export type PresetId = 'none' | 'fast4g' | 'slow4g' | '3g' | 'offline' | 'custom'

/** Everything the panel saves. */
export interface ConditionSettings {
  enabled: boolean
  preset: PresetId
  custom: Throttle
  /** Report `navigator.onLine` as `false` and dispatch `offline` while Offline is on. */
  reportOffline: boolean
  /** Value for `navigator.userAgent`, or an empty string to keep the real one. */
  userAgent: string
  rules: ConditionRule[]
}

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

const NO_LIMIT: Throttle = { latency: 0, download: 0, upload: 0, failure: 0 }

export const PRESETS: readonly { id: PresetId; label: string; throttle?: Throttle }[] = [
  { id: 'none', label: 'No throttling' },
  {
    id: 'fast4g',
    label: 'Fast 4G',
    throttle: { latency: 165, download: 9000, upload: 1350, failure: 0 },
  },
  {
    id: 'slow4g',
    label: 'Slow 4G',
    throttle: { latency: 563, download: 1440, upload: 675, failure: 0 },
  },
  { id: '3g', label: '3G', throttle: { latency: 2000, download: 400, upload: 400, failure: 0 } },
  { id: 'offline', label: 'Offline' },
  { id: 'custom', label: 'Custom' },
]

/** Presets a rule can throttle with. */
export const RULE_PRESETS = PRESETS.slice(0, 4)

const ACTIONS = new Set(['block', 'throttle', 'delay', 'fail', 'mock'])

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number.NaN
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback)

const record = (value: unknown) =>
  (typeof value === 'object' && value ? value : {}) as Record<string, unknown>

function cleanThrottle(value: unknown): Throttle {
  const item = record(value)
  return {
    latency: clampNumber(item.latency, 0, 600_000, 0),
    download: clampNumber(item.download, 0, 10_000_000, 0),
    upload: clampNumber(item.upload, 0, 10_000_000, 0),
    failure: clampNumber(item.failure, 0, 100, 0),
  }
}

export function newRuleId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

export function cleanRule(value: unknown): ConditionRule {
  const item = record(value)
  const method = text(item.method).toUpperCase()
  return {
    id: text(item.id) || newRuleId(),
    enabled: item.enabled !== false,
    pattern: text(item.pattern).trim(),
    method: METHODS.includes(method) ? method : '',
    action: ACTIONS.has(item.action as string) ? (item.action as RuleAction) : 'block',
    preset: RULE_PRESETS.find(({ id }) => id === item.preset)?.id ?? '3g',
    delay: clampNumber(item.delay, 0, 600_000, 2000),
    status: Math.round(clampNumber(item.status, 200, 599, item.action === 'fail' ? 500 : 200)),
    contentType: text(item.contentType, 'application/json').trim(),
    body: text(item.body),
  }
}

/** Turns whatever was stored into valid settings. */
export function cleanSettings(value: unknown): ConditionSettings {
  const item = record(value)
  return {
    enabled: item.enabled !== false,
    preset: PRESETS.some((preset) => preset.id === item.preset)
      ? (item.preset as PresetId)
      : 'none',
    custom: cleanThrottle(item.custom ?? { latency: 500, download: 1000, upload: 500 }),
    reportOffline: item.reportOffline !== false,
    userAgent: text(item.userAgent).trim(),
    rules: Array.isArray(item.rules) ? item.rules.map(cleanRule) : [],
  }
}

export function throttleOf(settings: ConditionSettings): Throttle {
  if (settings.preset === 'custom') return settings.custom
  return presetThrottle(settings.preset)
}

const presetOf = (id: PresetId) => PRESETS.find((preset) => preset.id === id)

export const presetThrottle = (id: PresetId): Throttle => presetOf(id)?.throttle ?? NO_LIMIT

function throttles(settings: ConditionSettings): boolean {
  const { latency, download, upload, failure } = throttleOf(settings)
  return settings.preset === 'offline' || latency + download + upload + failure > 0
}

const liveRules = (settings: ConditionSettings) =>
  settings.rules.filter((rule) => rule.enabled && rule.pattern).length

/** Short names of the conditions that apply while the master switch is on. */
export function activeConditions(settings: ConditionSettings): string[] {
  const names: string[] = []
  if (throttles(settings)) {
    names.push(
      settings.preset === 'custom' ? 'Custom throttling' : presetOf(settings.preset)!.label,
    )
  }
  const rules = liveRules(settings)
  if (rules) names.push(rules === 1 ? '1 rule' : `${rules} rules`)
  if (settings.userAgent) names.push('User agent')
  return names
}

/** Whether any request could be changed. */
export function affectsRequests(settings: ConditionSettings): boolean {
  return settings.enabled && (throttles(settings) || liveRules(settings) > 0)
}

function speed(kbps: number): string {
  if (!kbps) return 'no limit'
  return kbps >= 1000 ? `${+(kbps / 1000).toFixed(2)} Mbps` : `${kbps} kbps`
}

export function describeThrottle({ latency, download, upload }: Throttle): string {
  return `${latency} ms latency, ${speed(download)} down, ${speed(upload)} up`
}

export function describeRule(rule: ConditionRule): string {
  switch (rule.action) {
    case 'block':
      return 'Block'
    case 'throttle':
      return presetOf(rule.preset)!.label
    case 'delay':
      return `Delay ${rule.delay} ms`
    case 'fail':
      return `Fail with ${rule.status}`
    case 'mock':
      return `Mock ${rule.status}`
  }
}
