import { useData } from 'vitepress'
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { onMounted } from 'vue'
import Playground from './components/Playground.vue'
import { startDevtools } from './devtools'
import './style.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('Playground', Playground)
  },
  setup() {
    const { isDark } = useData()
    onMounted(() => {
      startDevtools(isDark.value).catch(() => undefined)
    })
  },
} satisfies Theme
