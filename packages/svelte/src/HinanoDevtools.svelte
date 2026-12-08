<script>
  import { onMount } from 'svelte'

  export let defaultOpen = undefined
  export let theme = undefined
  export let plugins = undefined
  export let nonce = undefined

  onMount(() => {
    let release
    let cancelled = false
    import('@hinano/devtools').then((devtools) => {
      if (!cancelled) release = devtools.mount({ defaultOpen, theme, plugins, nonce })
    })
    return () => {
      cancelled = true
      release?.()
    }
  })
</script>
