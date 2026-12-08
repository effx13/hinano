import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function launch({
  chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  port = 9404,
} = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'hinano-react-e2e-'))
  const proc = spawn(chrome, [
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
      if (targets.some((t) => t.type === 'page')) break
    } catch {}
    await sleep(200)
  }

  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve))

  let id = 0
  const pending = new Map()
  const logs = []
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      logs.push('exception: ' + msg.params.exceptionDetails.exception?.description)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      logs.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description).join(' '))
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id
      pending.set(mid, resolve)
      ws.send(JSON.stringify({ id: mid, method, params }))
    })

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res.result.exceptionDetails) {
      return (
        'ERR ' +
        (res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
      )
    }
    return res.result.result.value
  }

  const touch = (type, x, y) =>
    send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })

  const tap = async (x, y, wait = 400) => {
    await touch('touchStart', x, y)
    await touch('touchEnd', x, y)
    await sleep(wait)
  }

  const screenshot = async (path) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path, Buffer.from(shot.result.data, 'base64'))
  }

  const waitUntil = async (expression, timeout = 10_000) => {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const value = await evaluate(expression)
      if (value && !(typeof value === 'string' && value.startsWith('ERR'))) return value
      await sleep(150)
    }
    console.log(`timed out waiting for: ${expression.slice(0, 160)}`)
    return null
  }

  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await send('Runtime.enable')
  await send('Page.enable')

  return {
    send,
    evaluate,
    tap,
    touch,
    screenshot,
    waitUntil,
    logs,
    close() {
      ws.close()
      proc.kill()
    },
  }
}
