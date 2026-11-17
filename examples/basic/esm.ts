import { init } from '@noah/devtools'
import { helloPlugin } from '@noah/plugin-hello'

const noah = init({ defaultOpen: true, plugins: [helloPlugin] })

console.log('noah %s initialised from ESM', noah.version)
