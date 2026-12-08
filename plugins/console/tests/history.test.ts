import { afterEach, describe, expect, it } from 'vitest'
import { readHistory, writeHistory } from '../src/history'

afterEach(() => localStorage.clear())

describe('prompt history', () => {
  it('round-trips commands and keeps the newest', () => {
    writeHistory(Array.from({ length: 150 }, (_, index) => `run(${index})`))
    const history = readHistory()
    expect(history).toHaveLength(100)
    expect(history[99]).toBe('run(149)')
  })

  it.each(['{"a":1}', '1', 'null', '"text"', '{bad json', '[1,{"x":2},null]'])(
    'returns no commands for %s',
    (stored) => {
      localStorage.setItem('hinano:history', stored)
      expect(readHistory()).toEqual([])
    },
  )

  it('drops entries that are not strings', () => {
    localStorage.setItem('hinano:history', '["a",1,null,"b"]')
    expect(readHistory()).toEqual(['a', 'b'])
  })
})
