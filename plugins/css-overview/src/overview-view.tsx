import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { ClearIcon, CloseIcon, InspectIcon, RefreshIcon } from '@hinano/ui/icons'
import { EmptyState, Section } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js'
import { bringIntoView, createElementLinks, labelOf } from './elements'
import { scanOverview } from './overview'
import type { Bucket, ContrastIssue, Overview } from './overview'
import { runSliced } from './slice'

const PAGE = 100

const plural = (count: number, word: string) =>
  `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`

const None = (item: { text: string }) => <div class="cssov-none muted">{item.text}</div>

/** The overview tab: captures the page's CSS and lists what it found. */
export function OverviewView(props: {
  context: PluginContext
  objects: ObjectAccess
  active: () => boolean
}) {
  const { context } = props
  const links = createElementLinks(context, props.objects)
  const [overview, setOverview] = createSignal<Overview>()
  const [progress, setProgress] = createSignal<number>()
  const [error, setError] = createSignal('')
  const [picked, setPicked] = createSignal<{ title: string; bucket: Bucket }>()
  const [marked, setMarked] = createSignal<Element>()
  const [shown, setShown] = createSignal(PAGE)
  let run = 0
  let body!: HTMLDivElement

  const mark = (element: Element | undefined) => {
    setError('')
    setMarked(element)
    if (element) bringIntoView(element, body.getBoundingClientRect().top)
    void links.highlight(element)
  }

  const pick = (title: string, bucket: Bucket) => {
    const same = picked()?.bucket === bucket
    mark(undefined)
    setShown(PAGE)
    setPicked(same ? undefined : { title, bucket })
  }

  const close = () => {
    mark(undefined)
    setPicked(undefined)
  }

  const clear = () => {
    close()
    setOverview(undefined)
  }

  const cancel = () => {
    run++
    setProgress(undefined)
  }

  const capture = async () => {
    const mine = ++run
    close()
    setProgress(0)
    const state = { done: 0, total: 0 }
    try {
      const result = await runSliced(scanOverview(document, state), {
        cancelled: () => mine !== run,
        onSlice: () => setProgress(state.total ? state.done / state.total : 0),
      })
      if (mine !== run) return
      setOverview(result)
    } catch (reason) {
      if (mine !== run) return
      setError(`Capture failed: ${(reason as Error).message}`)
    }
    setProgress(undefined)
  }

  let panelActive = true
  const refreshHighlight = () =>
    void links.highlight(panelActive && props.active() ? marked() : undefined)
  onCleanup(
    context.ui.onVisibilityChange((active) => {
      panelActive = active
      refreshHighlight()
    }),
  )
  createEffect(on(props.active, refreshHighlight, { defer: true }))
  onCleanup(() => {
    run++
    links.dispose()
  })

  const isPicked = (bucket: Bucket) => picked()?.bucket === bucket

  const Swatch = (item: { title: string; bucket: Bucket }) => (
    <button
      type="button"
      class="cssov-swatch"
      aria-pressed={isPicked(item.bucket)}
      onClick={() => pick(`${item.title}: ${item.bucket.label}`, item.bucket)}
    >
      <span
        class="cssov-color"
        style={{ 'background-color': item.bucket.label }}
        aria-hidden="true"
      />
      <span class="cssov-mono">{item.bucket.label}</span>
      <span class="muted">{plural(item.bucket.elements.length, 'element')}</span>
    </button>
  )

  const Row = (item: { title: string; bucket: Bucket }) => (
    <button
      type="button"
      class="cssov-row"
      aria-pressed={isPicked(item.bucket)}
      onClick={() => pick(`${item.title}: ${item.bucket.label}`, item.bucket)}
    >
      <span class="cssov-grow cssov-mono">{item.bucket.label}</span>
      <span class="muted">{plural(item.bucket.elements.length, 'element')}</span>
    </button>
  )

  const Contrast = (item: { issue: ContrastIssue }) => (
    <button
      type="button"
      class="cssov-row"
      aria-pressed={isPicked(item.issue)}
      onClick={() => pick(`Contrast: ${item.issue.label}`, item.issue)}
    >
      <span
        class="cssov-sample"
        style={{ color: item.issue.text, 'background-color': item.issue.background }}
        aria-hidden="true"
      >
        Aa
      </span>
      <span class="cssov-grow">
        <span class="cssov-mono cssov-line">{item.issue.label}</span>
        <span class="cssov-line">
          {(Math.floor(item.issue.ratio * 100) / 100).toFixed(2)}{' '}
          <span classList={{ 'cssov-bad': !item.issue.aa }}>
            {item.issue.aa ? 'fails AAA' : 'fails AA and AAA'}
          </span>
        </span>
      </span>
      <span class="muted">{plural(item.issue.elements.length, 'element')}</span>
    </button>
  )

  const Buckets = (item: { title: string; buckets: Bucket[] }) => (
    <>
      <h2 class="cssov-head">{item.title}</h2>
      <For each={item.buckets}>{(bucket) => <Row title={item.title} bucket={bucket} />}</For>
    </>
  )

  const Report = (report: { data: Overview }) => {
    const { data } = report
    return (
      <>
        <Section title="Overview summary">
          <dl class="cssov-summary">
            <For each={data.summary}>
              {([name, value]) => (
                <div>
                  <dt>{name}</dt>
                  <dd>{value.toLocaleString('en')}</dd>
                </div>
              )}
            </For>
          </dl>
          <Show when={data.unreadable.length}>
            <h2 class="cssov-head">Not readable (cross-origin)</h2>
            <For each={data.unreadable}>{(name) => <div class="cssov-text">{name}</div>}</For>
          </Show>
        </Section>
        <Section title="Colors">
          <For each={data.colors} fallback={<None text="No colors" />}>
            {(group) => (
              <Show when={group.buckets.length}>
                <h2 class="cssov-head">
                  {group.title}: {group.buckets.length}
                </h2>
                <div class="cssov-swatches">
                  <For each={group.buckets}>
                    {(bucket) => <Swatch title={group.title} bucket={bucket} />}
                  </For>
                </div>
              </Show>
            )}
          </For>
        </Section>
        <Section title={`Contrast issues (${data.contrast.length})`}>
          <For each={data.contrast} fallback={<None text="No contrast issues found" />}>
            {(issue) => <Contrast issue={issue} />}
          </For>
          <Show when={data.contrastSkipped}>
            <div class="cssov-none muted">
              {plural(data.contrastSkipped, 'text element')} not checked: the background color could
              not be determined.
            </div>
          </Show>
        </Section>
        <Section title="Font info">
          <For each={data.fonts} fallback={<None text="No fonts" />}>
            {(font) => (
              <div class="cssov-font">
                <div class="cssov-family">{font.family}</div>
                <Buckets title="Font size" buckets={font.sizes} />
                <Buckets title="Font weight" buckets={font.weights} />
                <Buckets title="Line height" buckets={font.lineHeights} />
              </div>
            )}
          </For>
        </Section>
        <Section title={`Unused declarations (${data.unused.length})`}>
          <For each={data.unused} fallback={<None text="No unused declarations" />}>
            {(bucket) => <Row title="Unused" bucket={bucket} />}
          </For>
        </Section>
        <Section title={`Media queries (${data.media.length})`}>
          <For each={data.media} fallback={<None text="No media queries" />}>
            {(item) => (
              <div class="cssov-row">
                <span class="cssov-grow">
                  <span class="cssov-mono">{item.query}</span>
                  <span class="cssov-source muted">{item.sources.join(', ')}</span>
                </span>
                <Show when={item.matches}>
                  <span class="cssov-tag">matches</span>
                </Show>
                <span class="muted">{item.count}</span>
              </div>
            )}
          </For>
        </Section>
      </>
    )
  }

  const Elements = (detail: { title: string; bucket: Bucket }) => (
    <div class="cssov-detail">
      <div class="cssov-detail-head">
        <h2>{detail.title}</h2>
        <ToolbarButton label="Close" onClick={close}>
          <CloseIcon />
        </ToolbarButton>
      </div>
      <div class="cssov-scroll" tabindex="0" role="region" aria-label="Elements">
        <ul class="cssov-list">
          <For each={detail.bucket.elements.slice(0, shown())}>
            {(element, index) => (
              <li class="cssov-element">
                <button
                  type="button"
                  class="cssov-row"
                  aria-pressed={marked() === element}
                  disabled={!element.isConnected}
                  onClick={() => mark(marked() === element ? undefined : element)}
                >
                  <span class="cssov-grow">
                    <span class="cssov-mono cssov-node cssov-line">{labelOf(element)}</span>
                    <Show when={detail.bucket.details?.[index()]}>
                      <span class="cssov-mono cssov-line">{detail.bucket.details![index()]}</span>
                    </Show>
                  </span>
                </button>
                <ToolbarButton
                  label={`Reveal ${labelOf(element)} in Elements`}
                  disabled={!element.isConnected}
                  onClick={() => void links.reveal(element).then((text) => setError(text ?? ''))}
                >
                  <InspectIcon />
                </ToolbarButton>
              </li>
            )}
          </For>
        </ul>
        <Show when={detail.bucket.elements.length > shown()}>
          <button type="button" class="cssov-row" onClick={() => setShown((n) => n + PAGE)}>
            Show {Math.min(PAGE, detail.bucket.elements.length - shown())} more of{' '}
            {detail.bucket.elements.length}
          </button>
        </Show>
      </div>
    </div>
  )

  return (
    <>
      <Toolbar>
        <Show
          when={progress() !== undefined}
          fallback={
            <>
              <ToolbarButton label="Capture overview" onClick={() => void capture()}>
                <RefreshIcon />
              </ToolbarButton>
              <ToolbarButton label="Clear overview" disabled={!overview()} onClick={clear}>
                <ClearIcon />
              </ToolbarButton>
            </>
          }
        >
          <ToolbarButton label="Cancel capture" onClick={cancel}>
            <CloseIcon />
          </ToolbarButton>
          <progress class="cssov-progress" aria-label="Capture progress" value={progress()} />
        </Show>
        <span class="cssov-status muted" role="status">
          {error() || (progress() === undefined ? '' : 'Capturing…')}
        </span>
      </Toolbar>
      <div class="cssov-body" ref={body}>
        <Show
          when={overview()}
          keyed
          fallback={
            <EmptyState
              title={progress() === undefined ? 'No overview yet' : 'Capturing…'}
              description="Colors, contrast, fonts, unused declarations and media queries of the page."
            >
              <Show when={progress() === undefined}>
                <button type="button" class="button" onClick={() => void capture()}>
                  Capture overview
                </button>
              </Show>
            </EmptyState>
          }
        >
          {(data) => (
            <SplitView
              first={
                <div class="cssov-scroll" tabindex="0" role="region" aria-label="CSS overview">
                  <Report data={data} />
                </div>
              }
              second={picked() && <Elements title={picked()!.title} bucket={picked()!.bucket} />}
            />
          )}
        </Show>
      </div>
    </>
  )
}
