interface NoahGlobal {
  get(): { load(name: string): Promise<void> } | undefined
}

declare const Noah: NoahGlobal

const actions: Record<string, () => void> = {
  log: () => console.log('hello', 42, true, null, undefined, 10n),
  format: () =>
    console.log(
      '%cstyled%c text with %o and %d%%',
      'color: #e91e63; font-weight: bold',
      '',
      { a: 1 },
      99.5,
    ),
  objects: () =>
    console.log(
      { nested: { deep: [1, 2, 3] }, fn() {}, date: new Date(), re: /x+/g },
      [1, 'two', { three: 3 }],
      new Map([['key', { value: 1 }]]),
      new Set([1, 2]),
      document.body,
    ),
  warn: () => console.warn('careful', { level: 'warning' }),
  error: () => console.error(new TypeError('Something broke')),
  group: () => {
    console.group('group')
    console.log('inside')
    console.groupEnd()
  },
  throw: () => {
    setTimeout(() => {
      throw new Error('uncaught from setTimeout')
    })
  },
  reject: () => void Promise.reject(new Error('rejected')),
  load: () => void Noah.get()?.load('tanstack-query'),
}

document.querySelector('.actions')?.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).dataset.action
  if (action) actions[action]?.()
})

const bookmarklet = document.getElementById('bookmarklet') as HTMLAnchorElement
const src = new URL('/noah.js', location.href).href
bookmarklet.href = `javascript:(function(){var s=document.createElement('script');s.src='${src}';document.body.appendChild(s)})()`

console.info('demo ready')
