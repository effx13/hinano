import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withHinano } from '../src/next'

const publicDir = mkdtempSync(join(tmpdir(), 'hinano-next-'))
const hinanoFile = join(publicDir, '__hinano', 'hinano.js')
let saved: string | undefined

beforeEach(() => {
  saved = process.env.HINANO
  delete process.env.HINANO
})
afterEach(() => {
  if (saved === undefined) delete process.env.HINANO
  else process.env.HINANO = saved
})
afterAll(() => rmSync(publicDir, { recursive: true, force: true }))

describe('withHinano', () => {
  it('copies the files and sets HINANO_SCRIPT for next dev', async () => {
    const config = await withHinano({ basePath: '/app' }, { publicDir })(
      'phase-development-server',
      {},
    )
    expect(existsSync(hinanoFile)).toBe(true)
    expect(JSON.parse(config.env!.HINANO_SCRIPT!)).toMatchObject({ src: '/app/__hinano/hinano.js' })
  })

  it('leaves the files of a build alone for next start', async () => {
    process.env.HINANO = 'true'
    await withHinano({}, { publicDir })('phase-production-build', {})
    delete process.env.HINANO
    await withHinano({}, { publicDir })('phase-production-server', {})
    expect(existsSync(hinanoFile)).toBe(true)
  })

  it('removes the files for a default production build', async () => {
    const config = await withHinano(() => ({ reactStrictMode: true }), { publicDir })(
      'phase-production-build',
      {},
    )
    expect(existsSync(hinanoFile)).toBe(false)
    expect(config).toMatchObject({ reactStrictMode: true, env: { HINANO_SCRIPT: '' } })
  })
})
