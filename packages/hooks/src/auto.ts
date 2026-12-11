/**
 * Side-effect entry that installs every early hook as soon as it is imported. Import it
 * before your framework so integrations such as React can find the app later.
 *
 * @example
 * import '@hinano/devtools/hooks/auto'
 * import { createRoot } from 'react-dom/client'
 *
 * @module
 */
import { installHooks } from './index'

installHooks()
