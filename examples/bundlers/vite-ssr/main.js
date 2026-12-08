console.log('hinano-fixture vite-ssr ready')
fetch(location.href).then((response) => console.log('hinano-fixture fetch', response.status))
