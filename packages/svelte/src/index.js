import { DEV } from 'esm-env'
import Empty from './Empty.svelte'
import Devtools from './NoahDevtools.svelte'

export const NoahDevtools = DEV ? Devtools : Empty
