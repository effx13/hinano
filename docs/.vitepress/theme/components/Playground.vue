<script setup lang="ts">
import type { HinanoInstance, HinanoOptions } from '@hinano/devtools'
import { useData, withBase } from 'vitepress'
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { messages } from './playground-messages'
import type { ActionKey, CardKey } from './playground-messages'

declare global {
  interface Window {
    Hinano?: {
      init(options?: HinanoOptions): Promise<HinanoInstance>
      destroy(): void
    }
  }
}

interface Action {
  key: ActionKey
  run: () => unknown
  danger?: boolean
}

interface Card {
  id: CardKey
  panels: Array<{ id: string; name: string }>
  actions: Action[]
}

const PLUGINS = ['sensors', 'rendering', 'animations']
const PREFIX = 'hinano-playground:'
const DATABASE = 'hinano-playground'
const COOKIE = 'hinano-playground'

const { lang, isDark } = useData()
const t = computed(() => messages[lang.value.slice(0, 2) as keyof typeof messages] ?? messages.en)

const ready = ref(false)
const out = reactive<Record<CardKey, string>>({
  console: '',
  network: '',
  elements: '',
  resources: '',
  performance: '',
  motion: '',
  sensors: '',
  plugins: '',
})

const sandbox = ref<HTMLElement[]>()
const track = ref<HTMLElement[]>()
const runner = ref<HTMLElement[]>()
const nodes = ref([1, 2, 3].map((id) => ({ id, text: '' })))
const active = ref(false)
const hue = ref(340)
const imageSrc = ref('')
const brokenSrc = ref('')
const shifted = ref(false)
const place = ref('')
const tilt = ref('')

let alive = false
let hinano: HinanoInstance | undefined
let database: IDBDatabase | undefined
let animation: Animation | undefined
let listening = false
let nextNode = 4
const timers = new Set<number>()

class Cart {
  items = ['tea', 'cup']
  total = 12.5
  constructor(readonly owner: string) {}
}

function later(task: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id)
    task()
  }, ms)
  timers.add(id)
}

function asset(path: string) {
  return withBase(`/playground/${path}`)
}

// The script-tag build, so that Settings › Integrations works as it does on a real page.
function loadHinano() {
  if (window.Hinano) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = withBase('/devtools/hinano.js')
    script.dataset.auto = 'false'
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error(`Failed to load ${script.src}`)))
    document.head.append(script)
  })
}

function open(panel?: string) {
  hinano?.show(panel)
}

async function run(card: CardKey, action: Action) {
  const label = t.value.actions[action.key]
  out[card] = `${label} …`
  let result: unknown
  try {
    result = (await action.run()) ?? t.value.done
  } catch (error) {
    result = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  if (alive) out[card] = `${label} → ${result}`
}

function logGroup() {
  console.group('Checkout')
  console.log('Validating cart')
  console.groupCollapsed('Payment')
  console.info('Card ending in 4242')
  console.groupEnd()
  console.log('Order placed')
  console.groupEnd()
}

function logTime() {
  console.time('playground timer')
  later(() => console.timeEnd('playground timer'), 250)
}

function throwError() {
  later(() => {
    throw new Error('Intentional uncaught error from the hinano playground')
  }, 0)
}

function rejectPromise() {
  void Promise.reject(new Error('Intentional unhandled rejection from the hinano playground'))
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(asset(path), init)
  const body = await response.text()
  return `${response.status} ${response.statusText}, ${body.length.toLocaleString('en')} chars`
}

function post() {
  return request('echo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hello: 'hinano', sentAt: new Date().toISOString() }),
  })
}

function xhr() {
  return new Promise<string>((resolve) => {
    const req = new XMLHttpRequest()
    req.open('GET', asset('data.json?via=xhr'))
    req.addEventListener('loadend', () => resolve(`${req.status} ${req.statusText}`))
    req.send()
  })
}

async function abortRequest() {
  const controller = new AbortController()
  const pending = fetch(asset('records.csv?aborted'), { signal: controller.signal })
  controller.abort()
  await pending
}

function loadImage() {
  imageSrc.value = asset(`image.svg?t=${Date.now()}`)
}

function addNode() {
  nodes.value.push({ id: nextNode, text: '' })
  nextNode += 1
  return nodes.value.length
}

function removeNode() {
  nodes.value.pop()
  return nodes.value.length
}

function editText() {
  const last = nodes.value.at(-1)
  if (last) last.text = `${t.value.edited} ${new Date().toLocaleTimeString(lang.value)}`
}

function toggleClass() {
  active.value = !active.value
  return active.value ? '.is-active' : 'class removed'
}

function recolor() {
  hue.value = (hue.value + 47) % 360
  return `hsl(${hue.value} 70% 50%)`
}

function store(storage: 'localStorage' | 'sessionStorage', write: boolean) {
  const area = window[storage]
  if (!write) {
    area.removeItem(`${PREFIX}visit`)
    area.removeItem(`${PREFIX}profile`)
    return
  }
  area.setItem(`${PREFIX}visit`, new Date().toISOString())
  area.setItem(`${PREFIX}profile`, JSON.stringify({ name: 'Hina', theme: 'dark', visits: 3 }))
}

function setCookie(write: boolean) {
  const value = write ? `${Date.now()}; max-age=3600` : '; max-age=0'
  document.cookie = `${COOKIE}=${value}; path=/; SameSite=Lax`
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (database) return resolve(database)
    const req = indexedDB.open(DATABASE, 1)
    req.addEventListener('upgradeneeded', () => {
      req.result.createObjectStore('notes', { keyPath: 'id', autoIncrement: true })
    })
    req.addEventListener('error', () => reject(req.error))
    req.addEventListener('success', () => {
      if (!alive) {
        req.result.close()
        return reject(new Error('Playground closed'))
      }
      database = req.result
      resolve(database)
    })
  })
}

async function addRecord() {
  const db = await openDatabase()
  return new Promise<string>((resolve, reject) => {
    const transaction = db.transaction('notes', 'readwrite')
    const add = transaction
      .objectStore('notes')
      .add({ text: 'Note from the playground', createdAt: new Date().toISOString() })
    transaction.addEventListener('complete', () => resolve(`notes #${String(add.result)}`))
    transaction.addEventListener('error', () => reject(transaction.error))
  })
}

function deleteDatabase() {
  database?.close()
  database = undefined
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DATABASE)
    req.addEventListener('success', () => resolve())
    req.addEventListener('error', () => reject(req.error))
  })
}

function block() {
  const start = performance.now()
  let spins = 0
  while (performance.now() - start < 300) spins += 1
  return `${Math.round(performance.now() - start)} ms, ${spins.toLocaleString('en')} loops`
}

function shift() {
  later(() => {
    shifted.value = !shifted.value
  }, 600)
}

function loadBroken() {
  brokenSrc.value = asset(`broken-${Date.now()}.png`)
}

function animate() {
  const lane = track.value?.[0]
  const box = runner.value?.[0]
  if (!lane || !box) return
  const distance = lane.clientWidth - box.offsetWidth
  animation?.cancel()
  animation = box.animate(
    [
      { transform: 'translateX(0) rotate(0deg)' },
      { transform: `translateX(${distance}px) rotate(360deg)` },
    ],
    {
      id: 'playground-runner',
      duration: 1400,
      iterations: 4,
      direction: 'alternate',
      easing: 'ease-in-out',
    },
  )
}

function locate() {
  if (!('geolocation' in navigator)) return (place.value = t.value.unsupported)
  place.value = t.value.waiting
  return new Promise<string>((resolve) => {
    const settle = (text: string) => {
      if (alive) place.value = text
      resolve(text)
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        settle(
          `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)} (±${Math.round(coords.accuracy)} m)`,
        ),
      (error) => settle(error.code === error.PERMISSION_DENIED ? t.value.denied : error.message),
      { timeout: 10_000 },
    )
  })
}

function degrees(value: number | null) {
  return `${Math.round(value ?? 0)}°`
}

function onOrientation(event: DeviceOrientationEvent) {
  if (event.alpha === null && event.beta === null && event.gamma === null) return
  tilt.value = `α ${degrees(event.alpha)} · β ${degrees(event.beta)} · γ ${degrees(event.gamma)}`
}

async function readOrientation() {
  const source = window.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> })
    | undefined
  if (!source) return (tilt.value = t.value.unsupported)
  if (source.requestPermission && (await source.requestPermission()) !== 'granted') {
    return (tilt.value = t.value.denied)
  }
  if (!alive) return
  if (!listening) {
    listening = true
    tilt.value = t.value.listening
    window.addEventListener('deviceorientation', onOrientation)
  }
  return tilt.value
}

const cards: Card[] = [
  {
    id: 'console',
    panels: [{ id: 'console', name: 'Console' }],
    actions: [
      {
        key: 'primitives',
        run: () => {
          console.log('Hello from the hinano playground')
          console.log(42, 3.14, -0, 10n, true, null, undefined, Symbol('hinano'))
        },
      },
      {
        key: 'object',
        run: () => {
          console.log({
            user: { name: 'Hina', tags: ['mobile', 'devtools'] },
            visits: 3,
            nested: { deep: { deeper: { deepest: true } } },
            createdAt: new Date(),
            pattern: /hinano/gi,
          })
          console.log(['a', 1, { b: 2 }, [3, 4], () => 'fn'])
        },
      },
      {
        key: 'collections',
        run: () => {
          console.log(
            new Map<string, unknown>([
              ['ios', { safari: 18 }],
              ['android', { chrome: 140 }],
            ]),
          )
          console.log(new Set(['console', 'elements', 'network']))
        },
      },
      { key: 'instance', run: () => console.log(new Cart('hina')) },
      { key: 'node', run: () => console.log(sandbox.value?.[0]) },
      {
        key: 'table',
        run: () =>
          console.table([
            { panel: 'Console', lazy: false, size: 12 },
            { panel: 'Elements', lazy: true, size: 31 },
            { panel: 'Network', lazy: true, size: 24 },
          ]),
      },
      { key: 'warn', run: () => console.warn('Storage is almost full', { used: '4.8 MB' }) },
      { key: 'error', run: () => console.error(new TypeError('Something went wrong on purpose')) },
      { key: 'group', run: logGroup },
      {
        key: 'styled',
        run: () =>
          console.log(
            '%chinano%c styled with %c%%c',
            'background:#e05a8a;color:#fff;padding:2px 8px;border-radius:4px;font-weight:700',
            '',
            'font-family:monospace;color:#e05a8a',
          ),
      },
      { key: 'time', run: logTime },
      { key: 'throwError', run: throwError, danger: true },
      { key: 'reject', run: rejectPromise, danger: true },
    ],
  },
  {
    id: 'network',
    panels: [{ id: 'network', name: 'Network' }],
    actions: [
      { key: 'fetchJson', run: () => request('data.json') },
      { key: 'post', run: post },
      { key: 'xhr', run: xhr },
      { key: 'missing', run: () => request('missing.json') },
      { key: 'large', run: () => request('records.csv') },
      { key: 'abort', run: abortRequest },
      { key: 'image', run: loadImage },
    ],
  },
  {
    id: 'elements',
    panels: [{ id: 'elements', name: 'Elements' }],
    actions: [
      { key: 'addNode', run: addNode },
      { key: 'removeNode', run: removeNode },
      { key: 'editText', run: editText },
      { key: 'toggleClass', run: toggleClass },
      { key: 'recolor', run: recolor },
    ],
  },
  {
    id: 'resources',
    panels: [{ id: 'resources', name: 'Resources' }],
    actions: [
      { key: 'setLocal', run: () => store('localStorage', true) },
      { key: 'removeLocal', run: () => store('localStorage', false) },
      { key: 'setSession', run: () => store('sessionStorage', true) },
      { key: 'removeSession', run: () => store('sessionStorage', false) },
      { key: 'setCookie', run: () => setCookie(true) },
      { key: 'clearCookie', run: () => setCookie(false) },
      { key: 'addRecord', run: addRecord },
      { key: 'deleteDb', run: deleteDatabase },
    ],
  },
  {
    id: 'performance',
    panels: [
      { id: 'performance', name: 'Performance' },
      { id: 'issues', name: 'Issues' },
    ],
    actions: [
      { key: 'block', run: block },
      { key: 'shift', run: shift },
      { key: 'brokenImage', run: loadBroken },
    ],
  },
  {
    id: 'motion',
    panels: [
      { id: 'animations', name: 'Animations' },
      { id: 'rendering', name: 'Rendering' },
    ],
    actions: [{ key: 'animate', run: animate }],
  },
  {
    id: 'sensors',
    panels: [{ id: 'sensors', name: 'Sensors' }],
    actions: [
      { key: 'locate', run: locate },
      { key: 'orientation', run: readOrientation },
    ],
  },
  { id: 'plugins', panels: [{ id: 'settings', name: 'Settings' }], actions: [] },
]

onMounted(async () => {
  alive = true
  await loadHinano()
  if (!alive) return
  hinano = await window.Hinano!.init({ theme: isDark.value ? 'dark' : 'light' })
  if (!alive) return window.Hinano!.destroy()
  await Promise.all(PLUGINS.map((id) => hinano!.load(id)))
  if (!alive) return
  ready.value = true
})

onUnmounted(() => {
  alive = false
  timers.forEach((id) => window.clearTimeout(id))
  timers.clear()
  animation?.cancel()
  database?.close()
  database = undefined
  if (listening) window.removeEventListener('deviceorientation', onOrientation)
  hinano = undefined
  window.Hinano?.destroy()
})
</script>

<template>
  <div class="pg">
    <div class="pg-head">
      <div>
        <h1 class="pg-title">{{ t.title }}</h1>
        <p class="pg-lead">{{ t.lead }}</p>
      </div>
      <button type="button" class="pg-open" :disabled="!ready" @click="open()">
        {{ ready ? t.open : t.loading }}
      </button>
    </div>

    <div class="pg-grid">
      <section
        v-for="card in cards"
        :key="card.id"
        class="pg-card"
        :aria-labelledby="`pg-${card.id}`"
      >
        <h2 :id="`pg-${card.id}`" class="pg-card-title">{{ t.cards[card.id].title }}</h2>
        <p class="pg-hint">{{ t.cards[card.id].hint }}</p>
        <div class="pg-panels">
          <button
            v-for="panel in card.panels"
            :key="panel.id"
            type="button"
            class="pg-link"
            :disabled="!ready"
            @click="open(panel.id)"
          >
            {{ t.openPanel.replace('{panel}', panel.name) }}
          </button>
        </div>

        <div
          v-if="card.id === 'elements'"
          id="hinano-playground-sandbox"
          ref="sandbox"
          class="pg-sandbox"
          :class="{ 'is-active': active }"
          role="group"
          :aria-label="t.sandbox"
        >
          <ul class="pg-tree">
            <li v-for="node in nodes" :key="node.id" :data-node="node.id">
              {{ node.text || `${t.node} ${node.id}` }}
            </li>
          </ul>
          <div class="pg-box" :style="{ borderColor: `hsl(${hue} 70% 50%)` }">
            {{ t.inlineBox }}
          </div>
        </div>

        <p v-if="card.id === 'performance' && shifted" class="pg-banner">{{ t.shiftBanner }}</p>

        <template v-if="card.id === 'motion'">
          <div class="pg-stage">
            <span class="pg-pulse" aria-hidden="true"></span>
            <div ref="track" class="pg-track">
              <span ref="runner" class="pg-runner" aria-hidden="true"></span>
            </div>
          </div>
          <dl class="pg-readout">
            <dt>prefers-color-scheme</dt>
            <dd>
              <span class="pg-scheme-light">light</span>
              <span class="pg-scheme-dark">dark</span>
            </dd>
            <dt>prefers-reduced-motion</dt>
            <dd>
              <span class="pg-motion-none">no-preference</span>
              <span class="pg-motion-reduce">reduce</span>
            </dd>
          </dl>
        </template>

        <dl v-if="card.id === 'sensors'" class="pg-readout">
          <dt>{{ t.location }}</dt>
          <dd>{{ place || t.idle }}</dd>
          <dt>{{ t.orientation }}</dt>
          <dd>{{ tilt || t.idle }}</dd>
        </dl>

        <div class="pg-actions">
          <button
            v-for="action in card.actions"
            :key="action.key"
            type="button"
            class="pg-button"
            :class="{ danger: action.danger }"
            @click="run(card.id, action)"
          >
            {{ t.actions[action.key] }}
          </button>
        </div>

        <img
          v-if="card.id === 'network' && imageSrc"
          class="pg-image"
          :src="imageSrc"
          :alt="t.loadedImage"
          width="96"
          height="64"
        />
        <img
          v-if="card.id === 'performance' && brokenSrc"
          class="pg-image"
          :src="brokenSrc"
          :alt="t.brokenImage"
          width="96"
          height="64"
        />

        <p class="pg-out" role="status">
          <span v-if="out[card.id]">{{ out[card.id] }}</span>
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pg {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 24px 64px;
}

.pg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px 24px;
  margin-bottom: 24px;
}

.pg-title {
  font-size: 32px;
  font-weight: 600;
  line-height: 40px;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.pg-lead {
  max-width: 640px;
  margin-top: 8px;
  font-size: 16px;
  line-height: 26px;
  color: var(--vp-c-text-2);
}

.pg-open {
  min-height: 40px;
  padding: 0 20px;
  border-radius: 20px;
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-bg);
  background: var(--vp-c-text-1);
  transition: opacity 0.2s;
}

.pg-open:hover:not(:disabled) {
  opacity: 0.85;
}

.pg-open:disabled {
  color: var(--vp-c-text-2);
  background: var(--vp-c-default-soft);
  cursor: progress;
}

.pg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;
}

.pg-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.pg-card-title {
  font-size: 18px;
  font-weight: 600;
  line-height: 24px;
  color: var(--vp-c-text-1);
}

.pg-hint {
  font-size: 14px;
  line-height: 22px;
  color: var(--vp-c-text-2);
}

.pg-panels,
.pg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pg-panels {
  gap: 4px 16px;
}

.pg-link {
  min-height: 28px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
}

.pg-link::after {
  content: ' →';
}

.pg-link:hover:not(:disabled) {
  text-decoration: underline;
}

.pg-link:disabled {
  color: var(--vp-c-text-2);
  cursor: progress;
}

.pg-button {
  min-height: 36px;
  padding: 4px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  transition:
    border-color 0.2s,
    color 0.2s;
}

.pg-button:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.pg-button.danger {
  color: var(--vp-c-danger-1);
}

.pg-button.danger:hover {
  border-color: var(--vp-c-danger-1);
}

.pg-open:focus-visible,
.pg-link:focus-visible,
.pg-button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.pg-out {
  min-height: 20px;
  margin-top: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-2);
  overflow-wrap: anywhere;
}

.pg-sandbox {
  padding: 12px;
  border: 1px dashed var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
  transition: border-color 0.2s;
}

.pg-sandbox.is-active {
  border-style: solid;
  border-color: var(--vp-c-brand-1);
}

.pg-tree {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 28px;
}

.pg-tree li {
  padding: 2px 10px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 24px;
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}

.pg-box {
  margin-top: 10px;
  padding: 8px 12px;
  border: 3px solid;
  border-radius: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-1);
}

.pg-banner {
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-1);
  background: var(--vp-c-warning-soft);
}

.pg-image {
  width: 96px;
  height: 64px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--vp-c-text-2);
}

.pg-stage {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 8px;
  background: var(--vp-c-bg);
}

.pg-pulse {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  animation: pg-pulse 1.6s ease-in-out infinite alternate;
}

.pg-track {
  flex: 1;
  min-width: 0;
  border-radius: 6px;
  background: var(--vp-c-default-soft);
}

.pg-runner {
  display: block;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--vp-c-brand-2);
}

.pg-readout {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 12px;
  font-size: 13px;
  line-height: 20px;
}

.pg-readout dt {
  color: var(--vp-c-text-2);
}

.pg-readout dd {
  margin: 0;
  color: var(--vp-c-text-1);
  overflow-wrap: anywhere;
}

.pg-scheme-dark,
.pg-motion-reduce {
  display: none;
}

@keyframes pg-pulse {
  from {
    transform: scale(0.5);
    opacity: 0.5;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

@media (prefers-color-scheme: dark) {
  .pg-scheme-light {
    display: none;
  }

  .pg-scheme-dark {
    display: inline;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pg-motion-none {
    display: none;
  }

  .pg-motion-reduce {
    display: inline;
  }

  .pg-pulse {
    animation: none;
  }
}

@media (max-width: 480px) {
  .pg {
    padding: 24px 16px 48px;
  }

  .pg-card {
    padding: 16px;
  }

  .pg-title {
    font-size: 28px;
    line-height: 36px;
  }
}
</style>
