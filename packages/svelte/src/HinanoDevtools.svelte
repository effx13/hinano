<script>
  import { onMount } from 'svelte'

  export let defaultOpen = undefined
  export let theme = undefined
  export let plugins = undefined
  export let nonce = undefined
  export let container = undefined
  export let hooks = undefined
  export let defaults = undefined
  export let manifests = undefined
  export let pluginBaseUrl = undefined

  onMount(() => {
    let release
    let cancelled = false
    import('@hinano/devtools').then((devtools) => {
      if (cancelled) return
      const options = {
        defaultOpen,
        theme,
        plugins,
        nonce,
        container,
        hooks,
        defaults,
        manifests,
        pluginBaseUrl,
      }
      for (const key of Object.keys(options)) {
        if (options[key] === undefined) delete options[key]
      }
      release = devtools.mount(options)
    })
    return () => {
      cancelled = true
      release?.()
    }
  })
</script>
