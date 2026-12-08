// Minimal CDP driver: headless Chrome at a 390x844 touch viewport, real input events.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function launch({ port = 9407, shots = '.' } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'hinano-e2e-'))
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    'about:blank',
  ])

  let targets = []
  for (let i = 0; i < 50; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      if (targets.some((target) => target.type === 'page')) break
    } catch {}
    await sleep(200)
  }

  const ws = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve))

  let nextId = 0
  const pending = new Map()
  const logs = []
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params.exceptionDetails
      logs.push(`exception ${(details.exception?.description ?? details.text).slice(0, 300)}`)
    } else if (
      msg.method === 'Runtime.consoleAPICalled' &&
      ['error', 'warning'].includes(msg.params.type)
    ) {
      logs.push(
        `${msg.params.type} ${msg.params.args
          .map((a) => a.value ?? a.description)
          .join(' ')
          .slice(0, 300)}`,
      )
    } else if (msg.method === 'Log.entryAdded') {
      logs.push(`log ${msg.params.entry.level} ${msg.params.entry.text.slice(0, 300)}`)
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++nextId
      pending.set(id, resolve)
      ws.send(JSON.stringify({ id, method, params }))
    })

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res.result?.exceptionDetails) {
      throw new Error(
        `evaluate failed: ${res.result.exceptionDetails.exception?.description ?? expression}`,
      )
    }
    return res.result?.result?.value
  }

  const tap = async ([x, y]) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await sleep(350)
  }

  const swipe = async ([x, y], [dx, dy], steps = 8) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= steps; i++) {
      const point = { x: x + (dx * i) / steps, y: y + (dy * i) / steps }
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
      await sleep(16)
    }
    // Hold still before lifting the finger so the swipe does not fling.
    await sleep(200)
    await send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx, y: y + dy }],
    })
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await sleep(350)
  }

  const type = async (text) => {
    await send('Input.insertText', { text })
    await sleep(300)
  }

  const screenshot = async (name) => {
    const { result } = await send('Page.captureScreenshot', { format: 'png' })
    const file = join(shots, `${name}.png`)
    writeFileSync(file, Buffer.from(result.data, 'base64'))
    return file
  }

  const waitFor = async (expression, timeout = 8000) => {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      try {
        const value = await evaluate(expression)
        if (value) return value
      } catch {}
      await sleep(100)
    }
    throw new Error(`timed out waiting for: ${expression}`)
  }

  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Page.enable')

  return {
    send,
    evaluate,
    tap,
    swipe,
    type,
    screenshot,
    waitFor,
    logs,
    async goto(url) {
      await send('Page.navigate', { url })
      await sleep(300)
      await waitFor(`document.readyState === 'complete' && typeof Hinano !== 'undefined'`, 30_000)
    },
    close() {
      ws.close()
      chrome.kill()
    },
  }
}

// Page-side helpers to find elements inside hinano's shadow root and inside a plugin's frame,
// returning viewport coordinates for real touch input.
export const PAGE_HELPERS = `
window.__hinano = () => document.querySelector('hinano-devtools').shadowRoot
window.__frame = () => {
  const view = [...__hinano().querySelectorAll('.view')].find((v) => !v.hidden)
  return view && view.querySelector('iframe')
}
window.__center = (el, frame) => {
  if (!el) return null
  const r = el.getBoundingClientRect()
  const off = frame ? frame.getBoundingClientRect() : { x: 0, y: 0 }
  return [Math.round(off.x + r.x + r.width / 2), Math.round(off.y + r.y + r.height / 2)]
}
window.__inFrame = (selector, text) => {
  const frame = __frame()
  if (!frame) return null
  const all = [...frame.contentDocument.querySelectorAll(selector)]
  const el = text === undefined ? all[0] : all.find((e) => e.textContent.trim() === text) || all.find((e) => e.textContent.includes(text))
  return el ? __center(el, frame) : null
}
window.__inHinano = (selector, text) => {
  const all = [...__hinano().querySelectorAll(selector)]
  const el = text === undefined ? all[0] : all.find((e) => e.textContent.trim() === text)
  return __center(el)
}
true
`
