import { formatBytes } from '@hinano/plugin-kit'
import type { CacheEntry, Session } from '@hinano/protocol'
import { ChevronRightIcon, RefreshIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ToolbarButton } from '@hinano/ui/toolbar'
import { createEffect, createSignal, For, on, Show } from 'solid-js'
import { ConfirmButton, Crumbs, errorMessage, Notice, Pager } from './common'

const PAGE_SIZE = 50

function shortUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.origin === location.origin ? parsed.pathname + parsed.search : url
  } catch {
    return url
  }
}

function CacheList(props: { session: Session; onOpen: (name: string) => void }) {
  const [names, setNames] = createSignal<string[]>([])
  const [unsupported, setUnsupported] = createSignal(false)
  const [error, setError] = createSignal('')

  const load = async () => {
    try {
      const result = await props.session.send('CacheStorage.requestCacheNames', {})
      setNames(result.caches)
      setUnsupported(!!result.unsupported)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  load()

  return (
    <>
      <Crumbs trail={['Cache Storage']}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
      </Crumbs>
      <Notice text={error()} />
      <div class="rs-scroll">
        <Show
          when={!unsupported()}
          fallback={
            <EmptyState
              title="Cache Storage is unavailable"
              description="It needs a secure context (https or localhost)."
            />
          }
        >
          <Show when={names().length} fallback={<EmptyState title="No caches" />}>
            <For each={names()}>
              {(name) => (
                <button type="button" class="rs-row" onClick={() => props.onOpen(name)}>
                  <span class="rs-row-main">{name}</span>
                  <ChevronRightIcon />
                </button>
              )}
            </For>
          </Show>
        </Show>
      </div>
    </>
  )
}

function CacheView(props: { session: Session; name: string; onBack: () => void }) {
  const [skip, setSkip] = createSignal(0)
  const [entries, setEntries] = createSignal<CacheEntry[]>([])
  const [total, setTotal] = createSignal(0)
  const [error, setError] = createSignal('')

  const load = async () => {
    try {
      const result = await props.session.send('CacheStorage.requestEntries', {
        cacheName: props.name,
        skipCount: skip(),
        pageSize: PAGE_SIZE,
      })
      setEntries(result.cacheDataEntries)
      setTotal(result.returnCount)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  createEffect(on(skip, load))

  const removeEntry = async (entry: CacheEntry) => {
    try {
      await props.session.send('CacheStorage.deleteEntry', {
        cacheName: props.name,
        request: entry.requestURL,
      })
      await load()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  const removeCache = async () => {
    try {
      await props.session.send('CacheStorage.deleteCache', { cacheName: props.name })
      props.onBack()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  return (
    <>
      <Crumbs trail={['Cache Storage', props.name]} onBack={props.onBack}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
        <ConfirmButton label="Delete cache" confirm="Delete?" onConfirm={removeCache} />
      </Crumbs>
      <div class="toolbar rs-subbar">
        <span class="toolbar-spacer" />
        <Pager
          skip={skip()}
          size={PAGE_SIZE}
          shown={entries().length}
          total={total()}
          onChange={setSkip}
        />
      </div>
      <Notice text={error()} />
      <div class="rs-scroll">
        <Show when={entries().length} fallback={<EmptyState title="No entries" />}>
          <For each={entries()}>
            {(entry) => (
              <div class="rs-entry rs-entry-row">
                <span class="rs-row-main">
                  <span class="rs-url" title={entry.requestURL}>
                    {shortUrl(entry.requestURL)}
                  </span>
                  <span class="rs-row-sub">
                    {entry.requestMethod} · {entry.responseStatus || '—'} · {entry.responseType}
                    {entry.contentType ? ` · ${entry.contentType}` : ''}
                    {entry.contentLength ? ` · ${formatBytes(entry.contentLength)}` : ''}
                  </span>
                </span>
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
        </Show>
      </div>
    </>
  )
}

/** Caches from the Cache API and their requests. */
export function CacheStorageView(props: { session: Session }) {
  const [cache, setCache] = createSignal<string>()

  return (
    <div class="rs-view">
      <Show when={cache()} fallback={<CacheList session={props.session} onOpen={setCache} />}>
        {(name) => (
          <CacheView session={props.session} name={name()} onBack={() => setCache(undefined)} />
        )}
      </Show>
    </div>
  )
}
