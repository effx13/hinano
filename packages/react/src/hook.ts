// Side-effect entry: import it before react-dom so the React tab sees every root.
import { installHooks } from '@noah/hooks'

if (process.env.NODE_ENV === 'development') installHooks({ include: ['react'] })
