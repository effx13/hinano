import { describe, expect, it } from 'vitest'
import { advance, createTrack, kindOf, nameOf, stateOf, toEntry } from '../src/entry'

describe('entries', () => {
  it('derives the state of a key', () => {
    expect(stateOf({})).toBe('idle')
    expect(stateOf({ data: null })).toBe('fresh')
    expect(stateOf({ data: 1, error: new Error('x') })).toBe('error')
    expect(stateOf({ data: 1, error: 'x', isValidating: true })).toBe('validating')
  })

  it('reads values that are not entries', () => {
    expect(toEntry(undefined)).toEqual({ data: undefined })
    expect(toEntry('text')).toEqual({ data: 'text' })
  })

  it('names keys', () => {
    expect(nameOf('/api/user', '/api/user')).toBe('/api/user')
    expect(nameOf('@"todos",1,', ['todos', 1])).toBe('["todos",1]')
    expect(nameOf('$inf$/api?page=0', '$inf$/api?page=0')).toBe('/api?page=0')
    const loop: unknown[] = []
    loop.push(loop)
    expect(nameOf('@1~,', loop)).toBe('@1~,')
    expect(nameOf('@', ['x'.repeat(500)])).toHaveLength(300)
  })

  it('recognises infinite and subscription keys', () => {
    expect(kindOf('$inf$/a')).toBe('infinite')
    expect(kindOf('$sub$/a')).toBe('subscription')
    expect(kindOf('/$inf$')).toBe('key')
  })
})

describe('advance', () => {
  it('records requests with their outcome and duration', () => {
    const data = { id: 1 }
    const track = createTrack({})
    advance(track, { isValidating: true, isLoading: true }, 100)
    advance(track, { data, isValidating: false }, 130)
    advance(track, { data, isValidating: true }, 200)
    advance(track, { data, isValidating: false }, 210)
    advance(track, { data, isValidating: true }, 300)
    advance(track, { data, isValidating: false, error: new Error('down') }, 350)
    expect(track.changes).toEqual([
      { time: 130, kind: 'updated', duration: 30 },
      { time: 210, kind: 'unchanged', duration: 10 },
      { time: 350, kind: 'error', duration: 50 },
    ])
    expect(track.updatedAt).toBe(350)
  })

  it('tells mutations from requests', () => {
    const track = createTrack({ data: 1 })
    advance(track, { data: 2 }, 10)
    advance(track, { data: 2, isValidating: true }, 20)
    advance(track, { data: 3, isValidating: true }, 25)
    advance(track, { data: 3, isValidating: false }, 30)
    expect(track.changes.map(({ kind }) => kind)).toEqual(['mutated', 'mutated', 'unchanged'])
  })

  it('leaves the duration out when the start was missed', () => {
    const track = createTrack({ isValidating: true })
    advance(track, { data: 1, isValidating: false }, 10)
    expect(track.changes).toEqual([{ time: 10, kind: 'updated', duration: undefined }])
  })

  it('ignores the same entry and bookkeeping writes', () => {
    const entry = { data: 1 }
    const track = createTrack(entry)
    expect(advance(track, entry, 10)).toBe(false)
    expect(advance(track, { data: 1, _k: '/a' }, 10)).toBe(true)
    expect(track.changes).toEqual([])
  })

  it('keeps the last 30 changes', () => {
    const track = createTrack({})
    for (let i = 0; i < 40; i++) advance(track, { data: i }, i)
    expect(track.changes).toHaveLength(30)
    expect(track.changes[0]!.time).toBe(10)
  })
})
