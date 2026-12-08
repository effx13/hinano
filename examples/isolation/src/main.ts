const probe = document.getElementById('probe')!
const style = getComputedStyle(probe)

// What the page looked like before hinano rendered anything, for the e2e to compare against.
;(window as unknown as Record<string, unknown>).__probe = {
  color: style.color,
  font: style.fontFamily,
  sheets: document.styleSheets.length,
  adopted: document.adoptedStyleSheets.length,
  width: document.documentElement.scrollWidth,
}

document.getElementById('replace')!.addEventListener('click', () => {
  document.body.innerHTML = '<main><h1>Replaced</h1><p id="probe">Probe text</p></main>'
})
