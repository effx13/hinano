export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: false },
  telemetry: false,
  devServer: { port: 5326, host: 'localhost' },
  app: { head: { title: 'noah + Nuxt' } },
  modules: ['@noah/bundler-plugin/nuxt'],
})
