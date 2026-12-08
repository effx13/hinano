import { DEV } from 'esm-env'
import Empty from './Empty.svelte'
import Devtools from './HinanoDevtools.svelte'

export const HinanoDevtools = DEV ? Devtools : Empty
