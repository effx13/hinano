<script setup>
onMounted(() => {
  console.log('hinano-fixture nuxt ready')
  fetch(location.href).then((response) => console.log('hinano-fixture fetch', response.status))
})
</script>

<template>
  <h1>hinano + Nuxt</h1>
</template>
