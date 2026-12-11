// node scripts/install-check.mjs: packs every public package, installs only those tarballs in an empty
// project, and checks that imports, types and app bundles work there. Needs a build first.
import { spawnSync } from 'node:child_process'
import {
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// From the workspace: Windows cannot delete the project while a native module in it is loaded.
const require = createRequire(resolve('packages/devtools/package.json'))
const { build } = await import(pathToFileURL(require.resolve('vite')).href)

const { svelte } = await import(
  pathToFileURL(
    resolve('examples/frameworks/node_modules/@sveltejs/vite-plugin-svelte/src/index.js'),
  ).href
)

const work = mkdtempSync(join(tmpdir(), 'hinano-install-'))
const app = join(work, 'app')
const failures = []

// npm and pnpm are .cmd shims on Windows, which only a shell can start.
function run(command, args, cwd, { allowFailure = false } = {}) {
  const shell = process.platform === 'win32'
  const line = [command, ...args].map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
  const result = spawnSync(shell ? line : command, shell ? [] : args, {
    cwd,
    shell,
    encoding: 'utf8',
  })
  const output = `${result.stdout}${result.stderr}`
  if (result.status !== 0 && !allowFailure) throw new Error(`${line} failed:\n${output}`)
  return { ok: result.status === 0, output }
}

function check(name, ok, details = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  if (ok) return
  failures.push(name)
  if (details) console.log(details)
}

const write = (name, content) => writeFileSync(join(app, name), content)

const manifests = globSync('{packages,plugins}/*/package.json').map((file) => ({
  ...JSON.parse(readFileSync(file, 'utf8')),
  dir: dirname(file),
}))
const published = manifests.filter((pkg) => !pkg.private)
const privateNames = manifests.filter((pkg) => pkg.private).map((pkg) => pkg.name)
const subpaths = (name) =>
  Object.entries(published.find((pkg) => pkg.name === name).exports)
    .filter(([, target]) => typeof target === 'object')
    .map(([path]) => name + path.slice(1))

function versionOf(name, from) {
  const file = join(from, 'node_modules', name, 'package.json')
  return JSON.parse(readFileSync(file, 'utf8')).version
}

const IMPORT =
  /^(?!\s*(?:\*|\/\/)).*?(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*|\bmodule\s+)["'](@hinano\/[^"']+)["']/gm

// A chunk for every import, so nothing is dropped, and nothing is minified, so it can be searched.
async function bundle(name, code, env = 'production') {
  write(`${name}.ts`, code)
  const { output } = await build({
    root: app,
    configFile: false,
    logLevel: 'error',
    mode: env,
    plugins: [svelte({ configFile: false })],
    resolve: { conditions: ['module', 'browser', 'svelte', env] },
    define: { 'process.env.NODE_ENV': JSON.stringify(env) },
    build: { minify: false, write: false, rolldownOptions: { input: join(app, `${name}.ts`) } },
  })
  return output.map((chunk) => chunk.code ?? '').join('\n')
}

async function main() {
  mkdirSync(join(app), { recursive: true })
  const tarballs = {}
  for (const pkg of published) {
    const destination = join(work, pkg.name.replace('/', '-'))
    run('pnpm', ['pack', '--pack-destination', destination], pkg.dir)
    tarballs[pkg.name] = `file:${join(destination, readdirSync(destination)[0])}`
  }

  write(
    'package.json',
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: {
        ...tarballs,
        '@tanstack/query-core': versionOf('@tanstack/query-core', 'plugins/tanstack-query'),
        '@tanstack/router-core': versionOf('@tanstack/router-core', 'plugins/tanstack-router'),
        '@types/node': versionOf('@types/node', 'packages/devtools'),
        '@types/react': versionOf('@types/react', 'packages/react'),
        preact: versionOf('preact', 'packages/preact'),
        react: versionOf('react', 'packages/react'),
        'solid-js': versionOf('solid-js', 'packages/solid'),
        svelte: versionOf('svelte', 'examples/frameworks'),
        typescript: versionOf('typescript', 'packages/devtools'),
        vite: versionOf('vite', 'packages/devtools'),
        vue: versionOf('vue', 'packages/vue'),
      },
    }),
  )
  run('npm', ['install', '--no-audit', '--no-fund'], app)

  const installed = globSync('**/@hinano/*/package.json', { cwd: join(app, 'node_modules') })
  check(
    `the ${published.length} public packages are installed, once each`,
    installed.length === published.length,
    installed.join('\n'),
  )

  for (const pkg of published) {
    const dir = join(app, 'node_modules', pkg.name)
    const files = globSync('**/*.{js,cjs,mjs,ts,cts,svelte}', { cwd: dir })
    const bad = files.flatMap((file) =>
      [...readFileSync(join(dir, file), 'utf8').matchAll(IMPORT)]
        .map(([, specifier]) => specifier)
        .filter((specifier) => privateNames.includes(specifier.split('/', 2).join('/')))
        .map((specifier) => `${file}: ${specifier}`),
    )
    const { dependencies, peerDependencies } = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf8'),
    )
    bad.push(
      ...Object.keys({ ...dependencies, ...peerDependencies }).filter((name) =>
        privateNames.includes(name),
      ),
    )
    check(`${pkg.name} refers to no private package`, bad.length === 0, bad.join('\n'))
  }

  const entries = published.flatMap(({ name }) => subpaths(name))
  write('types.ts', TYPES + entries.map((name, i) => `export * as e${i} from '${name}'`).join('\n'))
  for (const [module, resolution] of [
    ['esnext', 'bundler'],
    ['nodenext', 'nodenext'],
  ]) {
    const args = [
      '--noEmit',
      '--strict',
      '--target',
      'es2022',
      '--jsx',
      'preserve',
      '--types',
      'node',
      '--module',
      module,
    ]
    const { ok, output } = run(
      'npx',
      ['tsc', ...args, '--moduleResolution', resolution, 'types.ts'],
      app,
      { allowFailure: true },
    )
    const own = output.split('\n').filter((line) => /hinano|^types\.ts/.test(line))
    check(
      `types resolve with moduleResolution ${resolution}`,
      own.length === 0 && (ok || /^node_modules/m.test(output)),
      own.join('\n') || output,
    )
  }

  write(
    'node.mjs',
    subpaths('@hinano/bundler-plugin')
      .map((name) => `await import('${name}'); createRequire(import.meta.url)('${name}')`)
      .join('\n')
      .replace(/^/, `import { createRequire } from 'node:module'\n`),
  )
  const node = run('node', ['node.mjs'], app, { allowFailure: true })
  check('bundler-plugin loads in Node as ESM and CommonJS', node.ok, node.output)

  const count = (code, text) => code.split(text).length - 1
  // Unminified bundles name the file of each module they contain.
  const contains = (code, id) => count(code, `@hinano/devtools/dist/${id}.js`)
  const optional = manifests.filter((pkg) => pkg.hinano?.plugin).map((pkg) => pkg.hinano.plugin.id)
  const base = await bundle(
    'base',
    `import { init } from '@hinano/devtools'\nimport '@hinano/plugin-kit'\ninit()\n`,
  )
  const unwanted = optional.filter((id) => contains(base, id) > 0)
  check('an app bundles the default panels', contains(base, 'network') === 1)
  check(
    'an app bundles no optional panel it does not import',
    unwanted.length === 0,
    unwanted.join('\n'),
  )
  const agent = (code) =>
    ['function createAgent(', 'function disguise(', 'function createSession('].map((text) =>
      count(code, text),
    )
  const plugin = await bundle(
    'plugin',
    `import { init } from '@hinano/devtools'
import { swrPlugin } from '@hinano/devtools/swr'
import { definePlugin, patchMethod } from '@hinano/plugin-kit'
import { createAgent } from '@hinano/plugin-kit/agent'
import { createSession } from '@hinano/plugin-kit/protocol'
init({ plugins: [swrPlugin, definePlugin({ id: 'x', name: 'x' })] })
console.log(patchMethod, createAgent, createSession)
`,
  )
  check('an imported panel is bundled once', contains(plugin, 'swr') === 1)
  check(
    'agent and protocol are bundled once',
    agent(plugin).every((times) => times === 1),
    agent(plugin).join(),
  )
  for (const name of ['react', 'vue', 'svelte', 'solid', 'preact'].map((id) => `@hinano/${id}`)) {
    const mount = (path) =>
      `import { HinanoDevtools } from '${path}'\nconsole.log(HinanoDevtools)\n`
    const bundles = [
      await bundle('mount', mount(name), 'development'),
      await bundle('mount', mount(name)),
      await bundle('mount', mount(`${name}/production`)),
    ]
    const found = bundles.map((code) => contains(code, 'index')).join()
    check(`${name} starts hinano in development, or on purpose`, found === '1,0,1', found)
  }
  for (const name of entries.filter((entry) => !entry.startsWith('@hinano/bundler-plugin'))) {
    const code = await bundle(
      'entry',
      `export * from '${name}'\nimport * as all from '${name}'\nconsole.log(all)\n`,
    ).catch((error) => error)
    check(`${name} bundles`, !(code instanceof Error), String(code))
  }
}

const TYPES = `
import { init } from '@hinano/devtools'
import { swrPlugin } from '@hinano/devtools/swr'
import { tanstackQueryPlugin } from '@hinano/devtools/tanstack-query'
import { definePlugin } from '@hinano/plugin-kit'
import { defineDomain } from '@hinano/plugin-kit/agent'

declare module '@hinano/plugin-kit/protocol' {
  interface ProtocolMethods {
    'Todo.add': { params: { text: string }; result: { id: number } }
  }
}

const todo = definePlugin({
  id: 'todo',
  name: 'Todo',
  agent: defineDomain(() => ({ names: ['Todo'], handlers: { 'Todo.add': ({ text }) => ({ id: text.length }) } })),
  setup(context) {
    const added = context.session.send('Todo.add', { text: 'a' }).then(({ id }) => id.toFixed())
    const urls = context.services.get('network')?.list().map((entry) => entry.url.length)
    // @ts-expect-error unknown protocol method
    void context.session.send('Todo.missing', {})
    void [added, urls]
  },
})

init({ plugins: [swrPlugin, tanstackQueryPlugin(), todo] }).show('todo')
`

try {
  await main()
} finally {
  if (process.argv.includes('--keep')) console.log(app)
  else rmSync(work, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\nInstall check failed: ${failures.join(', ')}`)
  process.exit(1)
}
console.log(`\nInstall check passed for ${published.length} packages.`)
