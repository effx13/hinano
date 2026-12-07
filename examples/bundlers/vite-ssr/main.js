console.log('noah-fixture vite-ssr ready')
fetch(location.href).then((response) => console.log('noah-fixture fetch', response.status))
