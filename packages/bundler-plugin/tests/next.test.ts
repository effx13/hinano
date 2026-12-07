import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withNoah } from '../src/next'

const publicDir = mkdtempSync(join(tmpdir(), 'noah-next-'))
const noahFile = join(publicDir, '__noah', 'noah.js')
let saved: string | undefined

beforeEach(() => {
  saved = process.env.NOAH
  delete process.env.NOAH
})
afterEach(() => {
  if (saved === undefined) delete process.env.NOAH
  else process.env.NOAH = saved
})
afterAll(() => rmSync(publicDir, { recursive: true, force: true }))

describe('withNoah', () => {
  it('copies the files and sets NOAH_SCRIPT for next dev', async () => {
    const config = await withNoah({ basePath: '/app' }, { publicDir })(
      'phase-development-server',
      {},
    )
    expect(existsSync(noahFile)).toBe(true)
    expect(JSON.parse(config.env!.NOAH_SCRIPT!)).toMatchObject({ src: '/app/__noah/noah.js' })
  })

  it('leaves the files of a build alone for next start', async () => {
    process.env.NOAH = 'true'
    await withNoah({}, { publicDir })('phase-production-build', {})
    delete process.env.NOAH
    await withNoah({}, { publicDir })('phase-production-server', {})
    expect(existsSync(noahFile)).toBe(true)
  })

  it('removes the files for a default production build', async () => {
    const config = await withNoah(() => ({ reactStrictMode: true }), { publicDir })(
      'phase-production-build',
      {},
    )
    expect(existsSync(noahFile)).toBe(false)
    expect(config).toMatchObject({ reactStrictMode: true, env: { NOAH_SCRIPT: '' } })
  })
})
