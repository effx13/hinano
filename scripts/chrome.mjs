// Shared by the e2e suites: finds Chrome on Windows, macOS and Linux and starts it headless.
// Env: CHROME (binary path, wins over the lookup), CHROME_FLAGS (extra space-separated flags).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

function candidates() {
  if (process.platform === 'win32') {
    return [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean)
      .flatMap((base) => [
        join(base, 'Google/Chrome/Application/chrome.exe'),
        join(base, 'Chromium/Application/chrome.exe'),
      ])
  }
  if (process.platform === 'darwin') {
    return ['/Applications', join(homedir(), 'Applications')].flatMap((base) => [
      join(base, 'Google Chrome.app/Contents/MacOS/Google Chrome'),
      join(base, 'Chromium.app/Contents/MacOS/Chromium'),
    ])
  }
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].flatMap((name) =>
    dirs.map((dir) => join(dir, name)),
  )
}

/** Path of the Chrome binary: `CHROME` when set, otherwise the first install found for this OS. */
export function chromePath() {
  if (process.env.CHROME) return process.env.CHROME
  const found = candidates().find((path) => existsSync(path))
  if (!found) {
    throw new Error('Chrome not found. Install Chrome or set CHROME to the path of its binary.')
  }
  return found
}

/**
 * Headless Linux has no GPU, so WebGL needs the software renderer, and Chrome's sandbox cannot
 * start as root or on CI runners that restrict user namespaces.
 */
function linuxFlags() {
  if (process.platform !== 'linux') return []
  const flags = ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader']
  if (process.getuid?.() === 0 || process.env.CI) flags.push('--no-sandbox')
  return flags
}

/**
 * Starts headless Chrome with a throwaway profile and a remote debugging port. The browser and
 * its profile are removed when this process exits, however it exits.
 */
export function startChrome(port, name = 'e2e') {
  const path = chromePath()
  const profile = mkdtempSync(join(tmpdir(), `hinano-${name}-`))
  const chrome = spawn(
    path,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      ...linuxFlags(),
      ...(process.env.CHROME_FLAGS ?? '').split(/\s+/).filter(Boolean),
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  chrome.on('error', (error) => {
    console.error(`Could not start Chrome at ${path}: ${error.message}`)
    process.exit(1)
  })
  process.once('exit', () => {
    chrome.kill('SIGKILL')
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    } catch {}
  })
  return chrome
}
