import { describe, expect, it } from 'vitest'
import { createWallPair } from '../src/wall'
import type { WallMessage } from '../src/wall'

const realm = globalThis as unknown as Window
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('wall pair', () => {
  it('delivers messages to the other side as copies', async () => {
    const pair = createWallPair(realm, realm)
    const received: WallMessage[] = []
    pair.backend.listen((message) => received.push(message))

    const payload = { id: 1, nested: { name: 'App' } }
    pair.frontend.send('inspect', payload)
    expect(received).toHaveLength(0)

    await flush()
    expect(received).toEqual([{ event: 'inspect', payload }])
    expect(received[0]!.payload).not.toBe(payload)
  })

  it('does not echo to the sender', async () => {
    const pair = createWallPair(realm, realm)
    const own: WallMessage[] = []
    pair.frontend.listen((message) => own.push(message))
    pair.frontend.send('ping', null)
    await flush()
    expect(own).toHaveLength(0)
  })

  it('stops delivery after unlisten and close', async () => {
    const pair = createWallPair(realm, realm)
    const received: WallMessage[] = []
    const off = pair.frontend.listen((message) => received.push(message))

    pair.backend.send('a', 1)
    await flush()
    off()
    pair.backend.send('b', 2)
    await flush()
    expect(received.map((m) => m.event)).toEqual(['a'])

    pair.frontend.listen((message) => received.push(message))
    pair.backend.send('c', 3)
    pair.close()
    await flush()
    expect(received.map((m) => m.event)).toEqual(['a'])
  })
})
