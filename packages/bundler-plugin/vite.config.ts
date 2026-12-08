import { builtinModules } from 'node:module'
import { defineConfig } from 'vite'
import { readPackage } from '@hinano/vite-config'

const pkg = readPackage()
const external = [
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
  ...Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }),
]

const entries = [
  'index',
  'vite',
  'webpack',
  'rspack',
  'rsbuild',
  'rollup',
  'next',
  'next-script',
  'nuxt',
  'astro',
  'astro-middleware',
]

export default defineConfig({
  define: { __HINANO_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'node18',
    outDir: 'dist',
    sourcemap: true,
    minify: false,
    lib: {
      entry: Object.fromEntries(entries.map((name) => [name, `src/${name}.ts`])),
      formats: ['es', 'cjs'],
      fileName: (format, name) => `${name}.${format === 'es' ? 'js' : 'cjs'}`,
    },
    rolldownOptions: {
      platform: 'node',
      external: (id) => external.some((name) => id === name || id.startsWith(`${name}/`)),
    },
  },
  test: { environment: 'node' },
})
