import { writeFileSync } from 'node:fs'
import { IDLE, openChrome } from '../../../scripts/chrome.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function launch() {
  const { ws, close } = await openChrome('react-e2e')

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

  // Sleeps, then waits for the page to catch up.
  const settle = async (ms) => {
    await sleep(ms)
    await evaluate(IDLE)
  }

  const touch = (type, x, y) =>
    send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })

  const tap = async (x, y, wait = 400) => {
    await touch('touchStart', x, y)
    await touch('touchEnd', x, y)
    await settle(wait)
  }

  const screenshot = async (path) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path, Buffer.from(shot.result.data, 'base64'))
  }

  const waitUntil = async (expression, timeout = 20_000) => {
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
    settle,
    logs,
    close,
  }
}
