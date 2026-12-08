// Loads the React plugin and prints an expression evaluated against the DevTools frame.
import { launch, sleep } from './cdp.mjs'

const origin = process.argv[2] ?? 'http://localhost:5304'
const out = process.argv[3] ?? '.'
const expression = process.argv[4]
const b = await launch()

await b.send('Page.navigate', { url: origin })
await b.waitUntil(`!!document.getElementById('increment')`)
console.log('detected', await b.evaluate(`Hinano.get().plugins.detectedHooks()`))
console.log(
  'load',
  await b.evaluate(`Hinano.get().load('react').then(() => 'ok', (e) => String(e))`),
)
await b.evaluate(`Hinano.get().show('react')`)
await sleep(3000)
await b.screenshot(`${out}/explore.png`)

const FRAME = `document.querySelector('hinano-devtools').shadowRoot.querySelector('iframe[title="React DevTools"]')`
console.log(
  await b.evaluate(`(() => {
    const frame = ${FRAME}
    const doc = frame.contentDocument
    return ${expression ?? 'doc.body.innerText.slice(0, 400)'}
  })()`),
)
console.log(b.logs.join('\n'))
b.close()
process.exit(0)
