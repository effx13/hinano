const start = document.getElementById('start')!

start.addEventListener('click', () => {
  start.remove()
  void import('./main')
})
