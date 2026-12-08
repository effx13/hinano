import { init } from '@hinano/devtools'
import { helloPlugin } from '@hinano/plugin-hello'

const hinano = init({ defaultOpen: true, plugins: [helloPlugin] })

console.log('hinano %s initialised from ESM', hinano.version)
