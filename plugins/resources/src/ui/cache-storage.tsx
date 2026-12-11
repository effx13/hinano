import { formatBytes } from '@hinano/plugin-kit'
import type { CacheEntry, Session } from '@hinano/protocol'
import { TrashIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { CodeView, EmptyState, KeyValueList, Section } from '@hinano/ui/layout'
import { FilterInput } from '@hinano/ui/toolbar'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import { readCachedResponse } from '../page'
import type { CachedResponse } from '../page'
import { ConfirmButton, createPages, createTask, NameList, Page } from './common'

function shortUrl(url: string): string {
  return url.startsWith(`${location.origin}/`) ? url.slice(location.origin.length) : url
}

function preview({ image, json, text, size }: CachedResponse, entry: CacheEntry): JSX.Element {
  if (image) {
    const url = URL.createObjectURL(image)
    onCleanup(() => URL.revokeObjectURL(url))
    return <img class="rs-image" src={url} alt="Cached response" />
  }
  if (json !== undefined) return <JsonTree value={json} expandDepth={2} />
  if (text) return <CodeView code={text} maxLines={2000} wrap />
  return (
    <p class="rs-hint">
      {entry.responseType === 'opaque'
        ? 'Opaque response, so the page cannot read it.'
        : `${formatBytes(size)}, no preview.`}
    </p>
  )
}

function EntryView(props: { cache: string; entry: CacheEntry; onBack: () => void }) {
  const [response, setResponse] = createSignal<CachedResponse>()
  const [error, run] = createTask()
  run(async () => {
    setResponse(await readCachedResponse(caches, props.cache, props.entry.requestURL))
  })

  return (
    <Page
      trail={[props.cache, shortUrl(props.entry.requestURL)]}
      onBack={props.onBack}
      error={error()}
    >
      <Show when={response()} keyed>
        {(value) => (
          <>
            <Section title="Preview">
              <div class="rs-json">{preview(value, props.entry)}</div>
            </Section>
            <Section title="Headers">
              <KeyValueList
                items={[
                  ['Request URL', props.entry.requestURL],
                  ['Status', props.entry.responseStatus || undefined],
                  ...value.headers,
                ]}
              />
            </Section>
          </>
        )}
      </Show>
    </Page>
  )
}

function CacheView(props: { session: Session; name: string; onBack: () => void }) {
  const [filter, setFilter] = createSignal('')
  const [open, setOpen] = createSignal<CacheEntry>()
  const pages = createPages<CacheEntry>(async (range) => {
    const params = { cacheName: props.name, pathFilter: filter(), ...range }
    const result = await props.session.send('CacheStorage.requestEntries', params)
    return { items: result.cacheDataEntries, total: result.returnCount }
  })

  const removeEntry = (entry: CacheEntry) =>
    pages.change(() =>
      props.session.send('CacheStorage.deleteEntry', {
        cacheName: props.name,
        request: entry.requestURL,
      }),
    )

  const removeCache = () =>
    pages.run(async () => {
      await props.session.send('CacheStorage.deleteCache', { cacheName: props.name })
      props.onBack()
    })

  return (
    <Show
      when={!open()}
      fallback={<EntryView cache={props.name} entry={open()!} onBack={() => setOpen()} />}
    >
      <Page
        trail={['Cache Storage', props.name]}
        onBack={props.onBack}
        onRefresh={pages.load}
        actions={<ConfirmButton label="Delete cache" confirm="Delete?" onConfirm={removeCache} />}
        toolbar={
          <>
            <FilterInput
              value={filter()}
              onInput={(text) => {
                pages.first()
                setFilter(text)
              }}
              placeholder="Filter by path"
            />
            {pages.pager()}
          </>
        }
        error={pages.error()}
      >
        <For each={pages.items()} fallback={<EmptyState title="No entries" />}>
          {(entry) => (
            <div class="rs-entry rs-entry-row">
              <button type="button" class="rs-row-main rs-open" onClick={() => setOpen(entry)}>
                <span class="rs-url">{shortUrl(entry.requestURL)}</span>
                <span class="rs-row-sub">
                  {[
                    entry.requestMethod,
                    entry.responseStatus || '—',
                    entry.responseType,
                    entry.contentType,
                    entry.contentLength && formatBytes(entry.contentLength),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
              <button
                type="button"
                class="icon-button"
                aria-label="Delete entry"
                onClick={() => removeEntry(entry)}
              >
                <TrashIcon />
              </button>
            </div>
          )}
        </For>
      </Page>
    </Show>
  )
}

/** Caches from the Cache API and their requests. */
export function CacheStorageView(props: { session: Session }) {
  const [cache, setCache] = createSignal<string>()

  return (
    <div class="rs-view">
      <Show
        when={cache()}
        fallback={
          <NameList
            title="Cache Storage"
            load={async () => {
              const { caches: names, unsupported } = await props.session.send(
                'CacheStorage.requestCacheNames',
                {},
              )
              return { names, unsupported }
            }}
            empty="No caches"
            unsupported={
              <EmptyState
                title="Cache Storage is unavailable"
                description="It needs a secure context (https or localhost)."
              />
            }
            onOpen={setCache}
          />
        }
      >
        {(name) => (
          <CacheView session={props.session} name={name()} onBack={() => setCache(undefined)} />
        )}
      </Show>
    </div>
  )
}
