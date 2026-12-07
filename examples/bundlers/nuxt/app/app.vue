<script setup>
onMounted(() => {
  console.log('noah-fixture nuxt ready')
  fetch(location.href).then((response) => console.log('noah-fixture fetch', response.status))
})
</script>

<template>
  <h1>noah + Nuxt</h1>
</template>
