import { formatBytes } from '@hinano/plugin-kit'
import type { ExtraRows } from './extra'
import type { PageInfo, TimingPhase } from '@hinano/protocol'

export type Row = readonly [string, string]

export interface Group {
  title: string
  rows: Row[]
  phases?: TimingPhase[]
}

const yesNo = (value: boolean) => (value ? 'Yes' : 'No')

const size = (value: { width: number; height: number }) => `${value.width} × ${value.height}`

/** Formats milliseconds as `12 ms` or `1.25 s`. */
export function ms(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`
}

function defined(rows: Array<readonly [string, string | undefined]>): Row[] {
  return rows.filter((row): row is Row => row[1] !== undefined && row[1] !== '')
}

/** Groups page info into labelled rows, shared by the panel and the copied text. */
export function infoGroups(info: PageInfo, version: string, extra: ExtraRows = {}): Group[] {
  const { connection, memory, navigation } = info

  const groups: Group[] = [
    {
      title: 'Page',
      rows: defined([
        ['URL', info.url],
        ['Title', info.title || '(none)'],
        ['Referrer', info.referrer || '(none)'],
        ['Ready state', info.readyState],
        ['Charset', info.charset],
        ['Secure context', yesNo(info.secureContext)],
        ['Standalone (PWA)', yesNo(info.standalone)],
      ]),
    },
    {
      title: 'Browser',
      rows: defined([
        ['User agent', info.userAgent],
        ['Platform', info.platform],
        ['Vendor', info.vendor],
        ['Language', info.language],
        ['Languages', info.languages.join(', ')],
        ['Time zone', info.timezone],
        ['Cookies enabled', yesNo(info.cookieEnabled)],
        ['CPU cores', info.hardwareConcurrency?.toString()],
        ['Device memory', info.deviceMemory ? `${info.deviceMemory} GB` : undefined],
      ]),
    },
    {
      title: 'Display',
      rows: defined([
        ['Viewport', size(info.viewport)],
        [
          'Visual viewport',
          info.visualViewport
            ? `${size(info.visualViewport)} @ ${info.visualViewport.scale}x`
            : undefined,
        ],
        ['Screen', size(info.screen)],
        ['Available screen', `${info.screen.availWidth} × ${info.screen.availHeight}`],
        ['Device pixel ratio', String(info.devicePixelRatio)],
        ['Orientation', info.screen.orientation],
        ['Color scheme', info.colorScheme],
        ['Reduced motion', yesNo(info.reducedMotion)],
        ['Touch points', String(info.touchPoints)],
      ]),
    },
    {
      title: 'Network',
      rows: defined([
        ['Online', yesNo(info.online)],
        ['Effective type', connection?.effectiveType],
        ['Connection type', connection?.type],
        [
          'Downlink',
          connection?.downlink !== undefined ? `${connection.downlink} Mb/s` : undefined,
        ],
        ['RTT', connection?.rtt !== undefined ? `${connection.rtt} ms` : undefined],
        ['Save data', connection?.saveData !== undefined ? yesNo(connection.saveData) : undefined],
      ]),
    },
    {
      title: 'Performance',
      rows: defined([
        ['Navigation type', navigation?.type],
        ['Load time', navigation?.duration ? ms(navigation.duration) : undefined],
        [
          'Transferred',
          navigation?.transferSize ? formatBytes(navigation.transferSize) : undefined,
        ],
        ['JS heap used', memory ? formatBytes(memory.usedJSHeapSize) : undefined],
        ['JS heap total', memory ? formatBytes(memory.totalJSHeapSize) : undefined],
        ['JS heap limit', memory ? formatBytes(memory.jsHeapSizeLimit) : undefined],
      ]),
      phases: navigation?.phases,
    },
    { title: 'hinano', rows: [['Version', version]] },
  ]
  return groups.map((group) => ({ ...group, rows: [...group.rows, ...(extra[group.title] ?? [])] }))
}

/** Plain text version of all groups, for the clipboard. */
export function infoText(groups: readonly Group[]): string {
  return groups
    .map((group) => {
      const rows = group.rows.map(([key, value]) => `${key}: ${value}`)
      const phases = (group.phases ?? []).map(
        (phase) => `${phase.name}: ${ms(phase.start)} – ${ms(phase.end)}`,
      )
      return [`# ${group.title}`, ...rows, ...phases].join('\n')
    })
    .join('\n\n')
}
