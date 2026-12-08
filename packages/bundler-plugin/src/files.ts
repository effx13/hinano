import { existsSync, readFileSync, readdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { ResolvedOptions } from './options'

export interface DevtoolsFile {
  name: string
  path: string
}

const require = createRequire(import.meta.url)

let cachedDir: string | undefined

export function devtoolsDir(): string {
  if (!cachedDir) cachedDir = dirname(require.resolve('@hinano/devtools/package.json'))
  return cachedDir
}

export function devtoolsVersion(): string {
  const pkg = JSON.parse(readFileSync(join(devtoolsDir(), 'package.json'), 'utf8'))
  return pkg.version as string
}

export function devtoolsFiles(): DevtoolsFile[] {
  const dist = join(devtoolsDir(), 'dist')
  const bundle = join(dist, 'hinano.js')
  if (!existsSync(bundle)) {
    throw new Error(`[hinano] ${bundle} is missing. Is @hinano/devtools installed and built?`)
  }

  const files = ['hinano.js', 'hinano.js.map', 'hinano-ui.js', 'hinano-ui.js.map'].filter((name) =>
    existsSync(join(dist, name)),
  )
  const plugins = join(dist, 'plugins')
  if (existsSync(plugins)) {
    for (const name of readdirSync(plugins)) {
      if (name.endsWith('.js') || name.endsWith('.js.map')) files.push(`plugins/${name}`)
    }
  }
  return files.map((name) => ({ name, path: join(dist, name) }))
}

export function contentType(name: string): string {
  return name.endsWith('.map') ? 'application/json' : 'text/javascript; charset=utf-8'
}

export function scriptUrl(options: ResolvedOptions, base: string): string {
  if (options.source === 'cdn') {
    return `https://cdn.jsdelivr.net/npm/@hinano/devtools@${devtoolsVersion()}/dist/hinano.js`
  }
  if (options.source !== 'local') return options.source
  return `${base.endsWith('/') ? base : `${base}/`}${options.path}hinano.js`
}

export function servesLocalFiles(options: ResolvedOptions): boolean {
  return options.source === 'local'
}

type Next = (error?: unknown) => void

interface Middlewares {
  use(handler: (request: IncomingMessage, response: ServerResponse, next: Next) => void): unknown
}

export function serveDevtoolsFiles(middlewares: Middlewares, prefix: string): void {
  middlewares.use((request, response, next) => {
    const pathname = (request.url ?? '').split('?')[0]!
    if (!pathname.startsWith(prefix)) return next()
    const file = devtoolsFiles().find((entry) => `${prefix}${entry.name}` === pathname)
    if (!file) return next()
    response.setHeader('content-type', contentType(file.name))
    response.setHeader('cache-control', 'no-cache')
    response.end(readFileSync(file.path))
  })
}
