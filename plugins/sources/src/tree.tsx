import { formatBytes } from '@hinano/plugin-kit'
import type { FrameResource } from '@hinano/protocol'
import { EmptyState } from '@hinano/ui/layout'
import { createMemo, createSignal, For, Show } from 'solid-js'
import type { JSX } from 'solid-js'

export interface ResourceGroup {
  origin: string
  items: FrameResource[]
}

const BADGES: Partial<Record<FrameResource['type'], string>> = {
  Script: 'JS',
  Stylesheet: 'CSS',
  Document: 'HTML',
  Image: 'IMG',
  Font: 'FONT',
  Media: 'MEDIA',
  Fetch: 'DATA',
  XHR: 'DATA',
}

const INLINE = 'Inline'

function parse(url: string): URL | undefined {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

/** File name shown for a resource: the last path segment, or what kind of inline block it is. */
export function resourceLabel(resource: FrameResource): string {
  if (resource.inline) {
    const [kind, index] = resource.id.replace('inline-', '').split(':')
    return `<${kind}> #${Number(index) + 1}`
  }
  const url = parse(resource.url)
  if (!url) return resource.url
  const name = url.pathname.split('/').filter(Boolean).pop()
  return decodeURIComponent(name ?? '') || (resource.type === 'Document' ? '(index)' : url.host)
}

function directory(resource: FrameResource): string {
  if (resource.inline) return ''
  const url = parse(resource.url)
  if (!url) return ''
  return url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1) + url.search
}

/** Groups resources by origin, the page's origin and inline blocks first, then by path. */
export function groupResources(
  resources: readonly FrameResource[],
  pageOrigin: string,
): ResourceGroup[] {
  const groups = new Map<string, FrameResource[]>()
  for (const resource of resources) {
    const origin = resource.inline ? INLINE : (parse(resource.url)?.origin ?? 'other')
    const list = groups.get(origin) ?? []
    list.push(resource)
    groups.set(origin, list)
  }

  const rank = (origin: string) => (origin === pageOrigin ? 0 : origin === INLINE ? 1 : 2)
  return Array.from(groups, ([origin, items]) => ({
    origin,
    items: items.sort((a, b) =>
      a.inline
        ? 0
        : (parse(a.url)?.pathname ?? a.url).localeCompare(parse(b.url)?.pathname ?? b.url),
    ),
  })).sort((a, b) => rank(a.origin) - rank(b.origin) || a.origin.localeCompare(b.origin))
}

export function ResourceTree(props: {
  groups: ResourceGroup[]
  selected?: string
  onSelect: (resource: FrameResource) => void
  children?: JSX.Element
}) {
  const [collapsed, setCollapsed] = createSignal(new Set<string>())

  const toggle = (origin: string) => {
    const next = new Set(collapsed())
    if (next.has(origin)) next.delete(origin)
    else next.add(origin)
    setCollapsed(next)
  }

  const total = createMemo(() => props.groups.reduce((sum, group) => sum + group.items.length, 0))

  return (
    <div class="src-tree" role="tree">
      <Show when={total()} fallback={<EmptyState title="No files" />}>
        <For each={props.groups}>
          {(group) => (
            <div role="none">
              <button
                type="button"
                role="treeitem"
                aria-level={1}
                class="src-origin"
                aria-expanded={!collapsed().has(group.origin)}
                onClick={() => toggle(group.origin)}
              >
                <span class="src-caret" />
                <span class="src-origin-name">{group.origin}</span>
                <span class="src-origin-count">{group.items.length}</span>
              </button>
              <Show when={!collapsed().has(group.origin)}>
                <div role="group">
                  <For each={group.items}>
                    {(resource) => (
                      <button
                        type="button"
                        role="treeitem"
                        aria-level={2}
                        class="src-item"
                        aria-selected={props.selected === resource.id}
                        title={resource.url}
                        onClick={() => props.onSelect(resource)}
                      >
                        <span
                          class={`src-badge src-badge-${(BADGES[resource.type] ?? 'other').toLowerCase()}`}
                        >
                          {BADGES[resource.type] ?? '…'}
                        </span>
                        <span class="src-item-main">
                          <span class="src-item-name">{resourceLabel(resource)}</span>
                          <Show when={directory(resource)}>
                            <span class="src-item-dir">{directory(resource)}</span>
                          </Show>
                        </span>
                        <Show when={resource.contentSize}>
                          <span class="src-item-size">{formatBytes(resource.contentSize!)}</span>
                        </Show>
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          )}
        </For>
      </Show>
      {props.children}
    </div>
  )
}
