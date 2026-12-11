import { copyText, formatBytes, formatDuration, formatTime } from '@hinano/plugin-kit'
import { ChevronLeftIcon, CloseIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { CodeView, EmptyState, KeyValueList, Section, Tabs } from '@hinano/ui/layout'
import type { TabItem } from '@hinano/ui/layout'
import { ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import {
  createMemo,
  createResource,
  createSignal,
  For,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js'
import { parseForm, parseJson, parseQuery, timeLabel, toCurl, toFetch } from './format'
import { phasesOf } from './har'
import { previewDocument } from './preview'
import type { NetworkEntry, NetworkStore, ResponseBody } from './store'

const NO_DATA = 'This request has no response data available'

type TabId = 'headers' | 'payload' | 'preview' | 'response' | 'messages' | 'timing' | 'initiator'

function isStream(entry: NetworkEntry): boolean {
  return entry.type === 'WebSocket' || entry.type === 'EventSource'
}

function headerItems(headers: Record<string, string> | undefined) {
  return Object.entries(headers ?? {}).sort(([a], [b]) => a.localeCompare(b))
}

function HeadersTab(props: { entry: NetworkEntry }) {
  const entry = () => props.entry
  const status = () => {
    const { status: code, statusText, failed } = entry()
    if (failed) return failed
    if (code === undefined) return 'Pending'
    return `${code} ${statusText ?? ''}`.trim()
  }

  return (
    <div class="details-scroll">
      <Section title="General">
        <KeyValueList
          items={[
            ['Request URL', entry().url],
            ['Request method', entry().method],
            [
              'Status code',
              <span
                classList={{ 'status-error': (entry().status ?? 0) >= 400 || !!entry().failed }}
              >
                {status()}
              </span>,
            ],
            ['Type', entry().type],
            ['Content type', entry().mimeType || undefined],
          ]}
        />
      </Section>
      <Section title={`Response headers (${headerItems(entry().responseHeaders).length})`}>
        <Show
          when={headerItems(entry().responseHeaders).length}
          fallback={<p class="muted pad">No response headers</p>}
        >
          <KeyValueList items={headerItems(entry().responseHeaders)} />
        </Show>
      </Section>
      <Section title={`Request headers (${headerItems(entry().requestHeaders).length})`}>
        <p class="muted">Only headers set by the page are shown</p>
        <KeyValueList items={headerItems(entry().requestHeaders)} />
      </Section>
    </div>
  )
}

function PayloadTab(props: { entry: NetworkEntry; store: NetworkStore }) {
  const query = () => parseQuery(props.entry.url)
  const [body] = createResource(
    () => props.entry.hasPostData && props.entry.id,
    async (id) => props.entry.postData ?? props.store.getRequestPostData(id).catch(() => ''),
  )
  const json = () => (body() ? parseJson(body()!) : undefined)
  const form = () => (body() && !json() ? parseForm(body()!) : undefined)

  return (
    <div class="details-scroll">
      <Show when={query().length}>
        <Section title={`Query string parameters (${query().length})`}>
          <KeyValueList items={query()} />
        </Section>
      </Show>
      <Show when={props.entry.hasPostData}>
        <Section title={form() ? `Form data (${form()!.length})` : 'Request payload'}>
          <Switch fallback={<CodeView code={body() ?? ''} wrap />}>
            <Match when={json()}>
              <div class="pad">
                <JsonTree value={json()!.value} expandDepth={2} />
              </div>
            </Match>
            <Match when={form()}>
              <KeyValueList items={form()!} />
            </Match>
          </Switch>
        </Section>
      </Show>
    </div>
  )
}

function PreviewTab(props: { entry: NetworkEntry; body: ResponseBody }) {
  const mime = () => props.entry.mimeType ?? ''
  const text = () => (props.body.base64Encoded ? '' : props.body.body)
  const json = createMemo(() => parseJson(text()))

  const image = () => {
    if (!mime().startsWith('image/')) return undefined
    const { base64Encoded, body } = props.body
    return `data:${mime()}${base64Encoded ? `;base64,${body}` : `,${encodeURIComponent(body)}`}`
  }

  return (
    <Switch fallback={<CodeView code={text() || '(binary data)'} wrap />}>
      <Match when={json()}>
        <div class="details-scroll pad">
          <JsonTree value={json()!.value} expandDepth={1} />
        </div>
      </Match>
      <Match when={image()}>
        <div class="details-scroll image-preview">
          <img src={image()} alt={props.entry.name} />
          <p class="muted">
            {mime()} · {formatBytes(props.entry.decodedSize ?? props.entry.size ?? 0)}
          </p>
        </div>
      </Match>
      <Match when={/html/.test(mime())}>
        <iframe
          class="html-preview"
          sandbox=""
          srcdoc={previewDocument(text())}
          title="HTML preview"
        />
      </Match>
    </Switch>
  )
}

function TimingTab(props: { entry: NetworkEntry }) {
  const phases = createMemo(() => {
    const timing = phasesOf(props.entry)
    const rows: Array<[label: string, value: number, start: number]> = []
    let start = 0
    const add = (label: string, value = 0) => {
      if (value > 0) rows.push([label, value, start])
      start += value
    }
    add('Queueing', timing.queueing)
    add('DNS lookup', timing.dns)
    add('Initial connection', timing.connect)
    if (timing.ssl) rows.push(['SSL', timing.ssl, start - timing.ssl])
    add('Waiting for server response', timing.waiting)
    if (!isStream(props.entry)) add('Content download', timing.download)
    return rows
  })
  const scale = () => Math.max(...phases().map(([, value, start]) => start + value)) / 100

  return (
    <div class="details-scroll pad">
      <p class="muted">Started at {formatTime(props.entry.start)}</p>
      <div class="timing">
        <For each={phases()}>
          {([label, value, start]) => (
            <div class="timing-row">
              <span class="timing-label">{label}</span>
              <span class="timing-bar">
                <span
                  style={{ 'margin-left': `${start / scale()}%`, width: `${value / scale()}%` }}
                />
              </span>
              <span class="timing-value">{formatDuration(value)}</span>
            </div>
          )}
        </For>
      </div>
      <p>
        Total: <b>{timeLabel(props.entry)}</b>
      </p>
      <Show when={!props.entry.timing}>
        <p class="muted">
          Detailed phases need Resource Timing data, which cross-origin servers may not expose.
        </p>
      </Show>
    </div>
  )
}

function MessagesTab(props: { entry: NetworkEntry }) {
  return (
    <div class="details-scroll messages">
      <Show when={props.entry.messages.length} fallback={<EmptyState title="No messages yet" />}>
        <For each={props.entry.messages}>
          {(message) => (
            <div class={`frame frame-${message.kind}`}>
              <span class="frame-dir" aria-label={message.kind}>
                {message.kind === 'sent' ? '↑' : '↓'}
              </span>
              <span class="frame-data">
                <Show when={message.eventName && message.eventName !== 'message'}>
                  <span class="frame-name">{message.eventName} </span>
                </Show>
                {message.data}
              </span>
              <span class="frame-time">{formatTime(message.timestamp)}</span>
            </div>
          )}
        </For>
      </Show>
      <Show when={props.entry.closed}>
        <div class="frame frame-closed muted">
          Connection closed{props.entry.closed?.code ? ` (${props.entry.closed.code})` : ''}
          {props.entry.closed?.reason ? `: ${props.entry.closed.reason}` : ''}
        </div>
      </Show>
    </div>
  )
}

function InitiatorTab(props: { entry: NetworkEntry }) {
  const frames = () => props.entry.initiator.stack?.callFrames ?? []
  return (
    <div class="details-scroll pad">
      <For each={frames()}>
        {(frame) => (
          <div class="stack-frame">
            <span>{frame.functionName || '(anonymous)'}</span>
            <span class="muted">
              {' '}
              {frame.url}:{frame.lineNumber + 1}:{frame.columnNumber + 1}
            </span>
          </div>
        )}
      </For>
    </div>
  )
}

export function Details(props: {
  entry: NetworkEntry
  store: NetworkStore
  narrow: boolean
  onClose: () => void
}) {
  const entry = () => props.entry
  const [tab, setTab] = createSignal<TabId>('headers')
  const [notice, setNotice] = createSignal('')
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(noticeTimer))

  const tabs = createMemo((): TabItem[] => {
    const current = entry()
    const items: TabItem[] = [{ id: 'headers', label: 'Headers' }]
    if (current.hasPostData || parseQuery(current.url).length)
      items.push({ id: 'payload', label: 'Payload' })
    if (isStream(current)) {
      items.push({ id: 'messages', label: 'Messages', badge: current.messages.length || undefined })
    } else {
      items.push({ id: 'preview', label: 'Preview' }, { id: 'response', label: 'Response' })
    }
    items.push({ id: 'timing', label: 'Timing' })
    if (current.initiator.stack?.callFrames.length)
      items.push({ id: 'initiator', label: 'Initiator' })
    return items
  })

  const active = createMemo(() => (tabs().some((item) => item.id === tab()) ? tab() : 'headers'))
  const wantsBody = () => {
    const current = entry()
    return (
      (active() === 'preview' || active() === 'response') &&
      current.finished &&
      !current.failed &&
      current.id
    )
  }
  const [body] = createResource(wantsBody, (id) => props.store.getResponseBody(id))

  const flash = (text: string) => {
    setNotice(text)
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => setNotice(''), 1500)
  }

  const copy = async (text: string | Promise<string>) => {
    try {
      flash((await copyText(await text)) ? 'Copied' : 'Copy failed')
    } catch {
      flash('Nothing to copy')
    }
  }

  const withBody = async () => {
    const current = entry()
    if (!current.hasPostData || current.postData !== undefined) return current
    return { ...current, postData: await props.store.getRequestPostData(current.id) }
  }

  const responseText = () => props.store.getResponseBody(entry().id).then((result) => result.body)

  const replay = () =>
    props.store.replay(entry().id).then(
      () => flash('Request sent again'),
      (error: Error) => flash(error.message),
    )

  const actions: Array<[string, () => void]> = [
    ['Copy URL', () => void copy(entry().url)],
    ['Copy as cURL', () => void copy(withBody().then(toCurl))],
    ['Copy as fetch', () => void copy(withBody().then(toFetch))],
    ['Copy response', () => void copy(responseText())],
    ['Replay', () => void replay()],
  ]

  const problem = (): string | undefined => {
    const { finished, failed, method, status } = entry()
    if (!finished) return 'Waiting for the response…'
    if (method === 'HEAD' || status === 204 || status === 304) return NO_DATA
    if (failed || body.error) return 'Failed to load response data'
    return body()?.body === '' ? NO_DATA : undefined
  }

  const bodyView = (render: (body: ResponseBody) => JSX.Element) => (
    <Show
      when={!problem()}
      fallback={<EmptyState title={problem()!} description={entry().failed} />}
    >
      <Show when={body()?.truncated}>
        <p class="truncated">
          Showing the first {body()!.base64Encoded ? '256 KB' : '1 MB'} of the body.
        </p>
      </Show>
      <Show when={body()}>{render(body()!)}</Show>
    </Show>
  )

  const views: Record<TabId, () => JSX.Element> = {
    headers: () => <HeadersTab entry={entry()} />,
    payload: () => <PayloadTab entry={entry()} store={props.store} />,
    preview: () => bodyView((value) => <PreviewTab entry={entry()} body={value} />),
    response: () =>
      bodyView((value) => (
        <CodeView
          code={
            value.base64Encoded
              ? `(binary data, base64)
${value.body}`
              : value.body
          }
          wrap
        />
      )),
    messages: () => <MessagesTab entry={entry()} />,
    timing: () => <TimingTab entry={entry()} />,
    initiator: () => <InitiatorTab entry={entry()} />,
  }

  return (
    <div class="details" classList={{ 'details-full': props.narrow }}>
      <div class="details-header">
        <ToolbarButton label="Close details" onClick={props.onClose}>
          {props.narrow ? <ChevronLeftIcon /> : <CloseIcon />}
        </ToolbarButton>
        <span class="details-title" title={entry().url}>
          {entry().name}
        </span>
        <Show when={notice()}>
          <span class="notice" role="status">
            {notice()}
          </span>
        </Show>
      </div>
      <div class="actions">
        <For each={actions}>
          {([label, run]) => (
            <button type="button" class="button action" onClick={run}>
              {label}
            </button>
          )}
        </For>
      </div>
      <Tabs tabs={tabs()} active={active()} onChange={(id) => setTab(id as TabId)} />
      <div class="details-body">{views[active()]()}</div>
    </div>
  )
}
