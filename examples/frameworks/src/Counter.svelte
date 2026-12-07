<script lang="ts">
  let { label }: { label: string } = $props()
  let count = $state(3)
</script>

<button id="counter" onclick={() => count++}>{label}: {count}</button>
