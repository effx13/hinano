import { copyText, formatBytes } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { ChevronLeftIcon, ClearIcon, CopyIcon, RecordIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSelect } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { createCoverage, rulesToCss } from './coverage'
import type { CoverageRule, CoverageSheet } from './coverage'

const PAGE = 100

const FILTERS = [
  { value: 'unused', label: 'Unused' },
  { value: 'used', label: 'Used' },
  { value: 'all', label: 'All' },
] as const

type Filter = (typeof FILTERS)[number]['value']

const unusedOf = (sheet: CoverageSheet) => sheet.total - sheet.used

const percent = (part: number, whole: number) =>
  whole ? `${Number(((part / whole) * 100).toFixed(1))}%` : '0%'

const unusedRules = (sheets: readonly CoverageSheet[]) =>
  sheets
    .map((sheet) => ({ sheet, rules: sheet.rules.filter((rule) => !rule.used) }))
    .filter(({ rules }) => rules.length)
    .map(({ sheet, rules }) => `/* ${sheet.url ?? sheet.name} */\n${rulesToCss(rules)}`)
    .join('\n\n')

/** The coverage tab: records which style rules the page uses. */
export function CoverageView(props: { context: PluginContext }) {
  const [version, setVersion] = createSignal(0)
  const [open, setOpen] = createSignal<CoverageSheet>()
  const [filter, setFilter] = createSignal<Filter>('unused')
  const [query, setQuery] = createSignal('')
  const [url, setUrl] = createSignal('')
  const [shown, setShown] = createSignal(PAGE)
  const [notice, setNotice] = createSignal('')
  const coverage = createCoverage(document, () => setVersion((value) => value + 1))
  onCleanup(() => coverage.dispose())

  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(noticeTimer))
  const copy = async (text: string) => {
    const ok = await copyText(text, props.context.ui.root)
    setNotice(ok ? 'Copied' : 'Copy failed')
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => setNotice(''), 2000)
  }

  const recording = () => (version(), coverage.recording())
  const sheets = createMemo(
    () => (
      version(),
      coverage
        .sheets()
        .slice()
        .sort((a, b) => unusedOf(b) - unusedOf(a))
    ),
  )
  const listed = createMemo(() => {
    const text = url().toLowerCase()
    return sheets().filter((sheet) => (sheet.url ?? sheet.name).toLowerCase().includes(text))
  })
  const totals = createMemo(() => {
    const total = listed().reduce((sum, sheet) => sum + sheet.total, 0)
    const used = listed().reduce((sum, sheet) => sum + sheet.used, 0)
    return { total, used, unused: total - used }
  })
  const largest = () => Math.max(1, ...sheets().map((sheet) => sheet.total))

  const show = (sheet: CoverageSheet | undefined) => {
    setQuery('')
    setShown(PAGE)
    setOpen(sheet)
  }

  const start = () => {
    show(undefined)
    coverage.start()
  }

  const rules = createMemo<CoverageRule[]>(() => {
    version()
    const text = query().toLowerCase()
    const kind = filter()
    return (open()?.rules ?? []).filter(
      (rule) =>
        (kind === 'all' || rule.used === (kind === 'used')) &&
        (!text ||
          [rule.selector, rule.declarations, ...rule.conditions].some((part) =>
            part.toLowerCase().includes(text),
          )),
    )
  })

  const Bar = (bar: { sheet: CoverageSheet }) => {
    const width = (bytes: number) => `${(bytes / largest()) * 100}%`
    return (
      <span class="cssov-bar" aria-hidden="true">
        <span class="cssov-bar-unused" style={{ width: (version(), width(unusedOf(bar.sheet))) }} />
        <span class="cssov-bar-used" style={{ width: (version(), width(bar.sheet.used)) }} />
      </span>
    )
  }

  const SheetRow = (row: { sheet: CoverageSheet }) => (
    <li>
      <button
        type="button"
        class="cssov-row cssov-sheet"
        disabled={(version(), !row.sheet.readable)}
        title={row.sheet.url}
        onClick={() => show(row.sheet)}
      >
        <span class="cssov-sheet-line">
          <span class="cssov-grow cssov-mono cssov-line">{row.sheet.name}</span>
          <Show when={row.sheet.url}>
            <span class="cssov-host muted">{new URL(row.sheet.url!).host}</span>
          </Show>
        </span>
        <Show
          when={(version(), row.sheet.readable)}
          fallback={<span class="muted">Not readable: cross-origin stylesheet</span>}
        >
          <span class="cssov-line">
            {(version(), formatBytes(unusedOf(row.sheet)))} of {formatBytes(row.sheet.total)} unused
            ({percent(unusedOf(row.sheet), row.sheet.total)})
          </span>
          <Bar sheet={row.sheet} />
        </Show>
      </button>
    </li>
  )

  const Rules = (detail: { sheet: CoverageSheet }) => (
    <>
      <Toolbar>
        <ToolbarButton label="Back to stylesheets" onClick={() => show(undefined)}>
          <ChevronLeftIcon />
        </ToolbarButton>
        <ToolbarSelect
          label="Rules to show"
          value={filter()}
          options={FILTERS}
          onChange={setFilter}
        />
        <FilterInput value={query()} onInput={setQuery} placeholder="Filter rules" />
        <ToolbarButton
          label="Copy the rules shown"
          disabled={!rules().length}
          onClick={() => void copy(rulesToCss(rules()))}
        >
          <CopyIcon />
        </ToolbarButton>
      </Toolbar>
      <div class="cssov-sheet-title cssov-mono" role="status">
        {notice() || detail.sheet.name}
      </div>
      <div class="cssov-scroll" tabindex="0" role="region" aria-label="Style rules">
        <Show
          when={rules().length}
          fallback={
            <EmptyState
              title={
                query()
                  ? 'No matching rules'
                  : filter() === 'used'
                    ? 'No used rules'
                    : filter() === 'unused'
                      ? 'No unused rules'
                      : 'No style rules'
              }
            />
          }
        >
          <ul class="cssov-list">
            <For each={rules().slice(0, shown())}>
              {(rule) => (
                <li class="cssov-rule" classList={{ 'cssov-used': (version(), rule.used) }}>
                  <span class="cssov-sr">{(version(), rule.used) ? 'Used' : 'Unused'}</span>
                  <pre>{rulesToCss([rule])}</pre>
                </li>
              )}
            </For>
          </ul>
          <Show when={rules().length > shown()}>
            <button type="button" class="cssov-row" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, rules().length - shown())} more of {rules().length}
            </button>
          </Show>
        </Show>
      </div>
    </>
  )

  const List = () => (
    <>
      <Toolbar>
        <ToolbarButton
          label={recording() ? 'Stop recording' : 'Start recording'}
          active={recording()}
          onClick={() => (recording() ? void coverage.stop() : start())}
        >
          <RecordIcon />
        </ToolbarButton>
        <ToolbarButton label="Clear" onClick={() => coverage.clear()}>
          <ClearIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Copy all unused rules"
          disabled={!totals().unused}
          onClick={() => void copy(unusedRules(listed()))}
        >
          <CopyIcon />
        </ToolbarButton>
        <FilterInput value={url()} onInput={setUrl} placeholder="Filter by URL" />
      </Toolbar>
      <div class="cssov-scroll" tabindex="0" role="region" aria-label="Stylesheets">
        <Show
          when={sheets().length}
          fallback={
            <EmptyState
              title={recording() ? 'No stylesheets yet' : 'Not recording'}
              description={
                recording()
                  ? undefined
                  : 'Record, then use the page: rules that match while recording count as used.'
              }
            >
              <Show when={!recording()}>
                <button type="button" class="button" onClick={start}>
                  Start recording
                </button>
              </Show>
            </EmptyState>
          }
        >
          <ul class="cssov-list">
            <For
              each={listed()}
              fallback={<li class="cssov-row muted">No matching stylesheets</li>}
            >
              {(sheet) => <SheetRow sheet={sheet} />}
            </For>
          </ul>
        </Show>
      </div>
      <div class="cssov-foot" role="status">
        {notice() ||
          (sheets().length
            ? `${formatBytes(totals().used)} of ${formatBytes(totals().total)} (${percent(totals().used, totals().total)}) used so far, ${formatBytes(totals().unused)} unused`
            : '')}
      </div>
    </>
  )

  return (
    <Show when={open()} keyed fallback={<List />}>
      {(sheet) => <Rules sheet={sheet} />}
    </Show>
  )
}
