const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Formats a UTC offset in minutes east of UTC, such as `540`, as `UTC+09:00`.
 *
 * @param minutes - Offset in minutes; `-Date#getTimezoneOffset()` gives it.
 * @returns The formatted offset.
 */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+'
  const total = Math.abs(minutes)
  return `UTC${sign}${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/**
 * Time zone and locale details as the page sees them.
 *
 * @param date - Moment the offset is computed for.
 * @returns `[label, value]` rows.
 */
export function localeInfo(date = new Date()): Array<[string, string]> {
  const options = Intl.DateTimeFormat().resolvedOptions()
  const nav = globalThis.navigator
  return [
    ['Time zone', options.timeZone || 'Unknown'],
    ['UTC offset', formatOffset(-date.getTimezoneOffset())],
    ['Locale', options.locale],
    ['Languages', (nav?.languages ?? [nav?.language]).filter(Boolean).join(', ') || 'Unknown'],
    ['Local time', date.toLocaleString()],
  ]
}
