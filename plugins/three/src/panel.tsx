import type { ThreeHookHandle } from '@hinano/hooks'
import type { PluginContext } from '@hinano/plugin-kit'
import { ChevronDownIcon, ChevronRightIcon } from '@hinano/ui/icons'
import { EmptyState, KeyValueList, Section, Tabs } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarDivider } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import type { Material, Object3D, Renderer, Vector } from './scene'
import { countObjects, flatten, geometryStats, RAD_TO_DEG, round } from './scene'

const POLL_MS = 1000

// Polling refreshes values every second, so a field being edited keeps what is typed.
function NumberField(props: { label: string; value: number; onChange: (value: number) => void }) {
  const [editing, setEditing] = createSignal(false)
  let shown = props.value
  return (
    <input
      type="number"
      step="any"
      class="three-number"
      aria-label={props.label}
      value={editing() ? shown : (shown = props.value)}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onChange={(event) => {
        const value = Number(event.currentTarget.value)
        if (event.currentTarget.value !== '' && Number.isFinite(value)) props.onChange(value)
      }}
    />
  )
}

function VectorInput(props: {
  label: string
  vector: Vector
  scale?: number
  version: number
  onChange: () => void
}) {
  const axes = ['x', 'y', 'z'] as const
  const factor = () => props.scale ?? 1
  return (
    <div class="three-vector">
      <span class="three-vector-label">{props.label}</span>
      <For each={axes}>
        {(axis) => (
          <NumberField
            label={`${props.label} ${axis}`}
            value={(props.version, round(props.vector[axis] * factor()))}
            onChange={(value) => {
              props.vector[axis] = value / factor()
              props.onChange()
            }}
          />
        )}
      </For>
    </div>
  )
}

function Toggle(props: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label class="three-toggle">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />
      {props.label}
    </label>
  )
}

function MaterialView(props: { material: Material; version: number; onChange: () => void }) {
  const update = (apply: () => void) => {
    apply()
    props.material.needsUpdate = true
    props.onChange()
  }
  return (
    <Section title={`Material · ${props.material.type}`}>
      <KeyValueList
        items={[
          ['Name', props.material.name || undefined],
          ['Texture', props.material.map ? 'yes' : 'no'],
        ]}
      />
      <div class="three-controls">
        <Show when={props.material.color}>
          {(color) => (
            <label class="three-toggle">
              <input
                type="color"
                value={(props.version, `#${color().getHexString()}`)}
                onInput={(event) => update(() => color().set(event.currentTarget.value))}
              />
              Color
            </label>
          )}
        </Show>
        <Toggle
          label="Visible"
          checked={(props.version, props.material.visible)}
          onChange={(value) => update(() => (props.material.visible = value))}
        />
        <Show when={props.material.wireframe !== undefined}>
          <Toggle
            label="Wireframe"
            checked={(props.version, !!props.material.wireframe)}
            onChange={(value) => update(() => (props.material.wireframe = value))}
          />
        </Show>
        <Toggle
          label="Transparent"
          checked={(props.version, props.material.transparent)}
          onChange={(value) => update(() => (props.material.transparent = value))}
        />
        <label class="three-toggle">
          Opacity
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={(props.version, props.material.opacity)}
            onInput={(event) =>
              update(() => (props.material.opacity = Number(event.currentTarget.value)))
            }
          />
        </label>
      </div>
    </Section>
  )
}

function ObjectView(props: { object: Object3D; version: number; onChange: () => void }) {
  const materials = () => {
    const material = props.object.material
    return material ? (Array.isArray(material) ? material : [material]) : []
  }
  const set = (apply: () => void) => {
    apply()
    props.onChange()
  }

  return (
    <>
      <KeyValueList
        items={[
          ['Type', props.object.type],
          ['Name', props.object.name || undefined],
          ['Children', (props.version, props.object.children.length)],
          ['UUID', props.object.uuid],
        ]}
      />
      <Section title="Transform">
        <VectorInput
          label="Position"
          vector={props.object.position}
          version={props.version}
          onChange={props.onChange}
        />
        <VectorInput
          label="Rotation°"
          vector={props.object.rotation}
          scale={RAD_TO_DEG}
          version={props.version}
          onChange={props.onChange}
        />
        <VectorInput
          label="Scale"
          vector={props.object.scale}
          version={props.version}
          onChange={props.onChange}
        />
        <div class="three-controls">
          <Toggle
            label="Visible"
            checked={(props.version, props.object.visible)}
            onChange={(value) => set(() => (props.object.visible = value))}
          />
          <Toggle
            label="Frustum culled"
            checked={(props.version, props.object.frustumCulled)}
            onChange={(value) => set(() => (props.object.frustumCulled = value))}
          />
          <Toggle
            label="Cast shadow"
            checked={(props.version, props.object.castShadow)}
            onChange={(value) => set(() => (props.object.castShadow = value))}
          />
          <Toggle
            label="Receive shadow"
            checked={(props.version, props.object.receiveShadow)}
            onChange={(value) => set(() => (props.object.receiveShadow = value))}
          />
        </div>
      </Section>
      <Show when={props.object.geometry}>
        {(geometry) => (
          <Section title={`Geometry · ${geometry().type}`}>
            <KeyValueList
              items={[
                ['Vertices', geometryStats(geometry()).vertices],
                ['Triangles', geometryStats(geometry()).triangles],
                ['Indexed', geometry().index ? 'yes' : 'no'],
                ['Attributes', Object.keys(geometry().attributes ?? {}).join(', ')],
              ]}
            />
          </Section>
        )}
      </Show>
      <For each={materials()}>
        {(material) => (
          <MaterialView material={material} version={props.version} onChange={props.onChange} />
        )}
      </For>
    </>
  )
}

function RendererView(props: { renderer: Renderer; version: number }) {
  const info = () => (props.version, props.renderer.info)
  return (
    <KeyValueList
      items={[
        ['Kind', props.renderer.isWebGPURenderer ? 'WebGPU' : 'WebGL'],
        ['Draw calls', info()?.render?.calls],
        ['Triangles', info()?.render?.triangles],
        ['Points', info()?.render?.points],
        ['Lines', info()?.render?.lines],
        ['Frame', info()?.render?.frame],
        ['Geometries', info()?.memory?.geometries],
        ['Textures', info()?.memory?.textures],
        ['Programs', info()?.programs?.length],
        [
          'Canvas',
          props.renderer.domElement
            ? `${props.renderer.domElement.width}×${props.renderer.domElement.height}`
            : undefined,
        ],
        ['Pixel ratio', props.renderer.getPixelRatio?.()],
        ['Color space', props.renderer.outputColorSpace],
        [
          'Shadows',
          props.renderer.shadowMap ? (props.renderer.shadowMap.enabled ? 'on' : 'off') : undefined,
        ],
      ]}
    />
  )
}

export function ThreePanel(props: { context: PluginContext }) {
  const hook = props.context.hook<ThreeHookHandle>('three')
  const [version, setVersion] = createSignal(0)
  const [sceneIndex, setSceneIndex] = createSignal(0)
  const [rendererIndex, setRendererIndex] = createSignal(0)
  const [selected, setSelected] = createSignal<Object3D>()
  const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set())
  const [filter, setFilter] = createSignal('')
  const [tab, setTab] = createSignal<'object' | 'renderer'>('object')

  const bump = () => setVersion((value) => value + 1)
  let timer: ReturnType<typeof setInterval> | undefined
  const poll = (active: boolean) => {
    clearInterval(timer)
    timer = active ? setInterval(bump, POLL_MS) : undefined
  }
  poll(true)
  if (hook) onCleanup(hook.subscribe(bump))
  onCleanup(props.context.ui.onVisibilityChange((active) => (active && bump(), poll(active))))
  onCleanup(() => clearInterval(timer))

  const scenes = () => (version(), (hook?.scenes ?? []) as Object3D[])
  const renderers = () => (version(), (hook?.renderers ?? []) as Renderer[])
  const scene = () => scenes()[Math.min(sceneIndex(), scenes().length - 1)]
  const renderer = () => renderers()[Math.min(rendererIndex(), renderers().length - 1)]

  const rows = createMemo(() => {
    version()
    const root = scene()
    if (!root) return []
    const open = new Set(expanded())
    open.add(root.uuid)
    return flatten(root, open, filter())
  })

  const toggle = (object: Object3D) => {
    const next = new Set(expanded())
    if (next.has(object.uuid)) next.delete(object.uuid)
    else next.add(object.uuid)
    setExpanded(next)
  }

  return (
    <div class="three">
      <Show
        when={hook}
        fallback={
          <EmptyState
            title="The three.js hook is not installed"
            description="hinano has to load before three.js. Put the hinano script first in <head>, or use the bundler plugin, and keep data-hooks enabled."
          />
        }
      >
        <Show
          when={scene() || renderer()}
          fallback={
            <EmptyState
              title={
                hook?.revision
                  ? `three.js r${hook.revision}: no scenes yet`
                  : 'No three.js on this page yet'
              }
              description="Scenes and renderers show up here as soon as the app creates them."
            />
          }
        >
          <Toolbar>
            <Show when={scenes().length > 1}>
              <select
                class="select"
                aria-label="Scene"
                value={sceneIndex()}
                onChange={(event) => {
                  setSceneIndex(Number(event.currentTarget.value))
                  setSelected(undefined)
                }}
              >
                <For each={scenes()}>
                  {(item, index) => (
                    <option value={index()}>{item.name || `Scene ${index() + 1}`}</option>
                  )}
                </For>
              </select>
              <ToolbarDivider />
            </Show>
            <input
              type="search"
              class="filter"
              placeholder="Filter objects"
              aria-label="Filter objects"
              value={filter()}
              onInput={(event) => setFilter(event.currentTarget.value)}
            />
            <span class="three-count">
              {scene() ? `${(version(), countObjects(scene()!))} objects` : ''}
            </span>
          </Toolbar>
          <SplitView
            first={
              <ol class="three-tree" role="tree" aria-label="Scene graph">
                <For each={rows()}>
                  {(row) => (
                    <li
                      role="treeitem"
                      class="three-row"
                      aria-selected={row.object === selected()}
                      aria-expanded={
                        row.expandable
                          ? expanded().has(row.object.uuid) || row.depth === 0
                          : undefined
                      }
                      style={{ 'padding-left': `${row.depth * 14 + 4}px` }}
                      onClick={() => {
                        setSelected(row.object)
                        setTab('object')
                      }}
                    >
                      <button
                        type="button"
                        class="three-twisty"
                        aria-label="Expand"
                        disabled={!row.expandable || row.depth === 0}
                        onClick={(event) => {
                          event.stopPropagation()
                          toggle(row.object)
                        }}
                      >
                        <Show when={row.expandable}>
                          <Show
                            when={expanded().has(row.object.uuid) || row.depth === 0}
                            fallback={<ChevronRightIcon />}
                          >
                            <ChevronDownIcon />
                          </Show>
                        </Show>
                      </button>
                      <span
                        class="three-name"
                        classList={{ 'three-hidden': !(version(), row.object.visible) }}
                      >
                        {row.object.name || row.object.type}
                      </span>
                      <Show when={row.object.name}>
                        <span class="three-type">{row.object.type}</span>
                      </Show>
                    </li>
                  )}
                </For>
              </ol>
            }
            second={
              <div class="three-detail">
                <Tabs
                  tabs={[
                    { id: 'object', label: 'Object' },
                    { id: 'renderer', label: 'Renderer' },
                  ]}
                  active={tab()}
                  onChange={(id) => setTab(id as 'object' | 'renderer')}
                />
                <div class="three-body">
                  <Switch>
                    <Match when={tab() === 'object'}>
                      <Show
                        when={selected() ?? scene()}
                        keyed
                        fallback={<div class="three-note">Select an object.</div>}
                      >
                        {(object) => (
                          <ObjectView object={object} version={version()} onChange={bump} />
                        )}
                      </Show>
                    </Match>
                    <Match when={tab() === 'renderer'}>
                      <Show when={renderers().length > 1}>
                        <select
                          class="select three-renderer-select"
                          aria-label="Renderer"
                          value={rendererIndex()}
                          onChange={(event) => setRendererIndex(Number(event.currentTarget.value))}
                        >
                          <For each={renderers()}>
                            {(_, index) => <option value={index()}>Renderer {index() + 1}</option>}
                          </For>
                        </select>
                      </Show>
                      <Show
                        when={renderer()}
                        keyed
                        fallback={<div class="three-note">No renderer has been created.</div>}
                      >
                        {(item) => <RendererView renderer={item} version={version()} />}
                      </Show>
                    </Match>
                  </Switch>
                </div>
              </div>
            }
          />
        </Show>
      </Show>
    </div>
  )
}
