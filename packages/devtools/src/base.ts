const VERSIONED = /(\/@hinano\/devtools)@[^/]*(?:\/(.*))?$/
const CDN = /^https?:\/\/(?:[^/]*\.)?(?:jsdelivr\.net|unpkg\.com|esm\.sh)\//i
const BARE = /^([a-z]+:\/\/[^/]+(?:\/npm)?\/@hinano\/devtools)(?:\/(.*))?$/i

/**
 * Finds the directory that `hinano-ui.js` and `plugins/` load from, given the URL of the
 * running `hinano.js`.
 *
 * The lazy files are verified against integrity hashes fixed at build time, so they must
 * come from exactly this build. A CDN URL with a version range, such as
 * `https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js`, can resolve to a newer
 * release between two requests, so the range is replaced with the exact version. A package
 * URL without a path, such as `https://unpkg.com/@hinano/devtools`, resolves to `dist/`.
 *
 * @param src - The script's `src`, or an empty string for an inline or module script.
 * @param version - The exact version of this build.
 * @returns The base URL, ending with a slash.
 *
 * @remarks
 * Only jsDelivr, unpkg and esm.sh URLs are pinned: one whose path contains
 * `@hinano/devtools@<anything>/`, or names the package without a version as the first path
 * segment or after `/npm/`. Every other URL, such as a self-hosted copy, a mirror of the npm
 * layout or `/node_modules/@hinano/devtools/dist/hinano.js`, keeps its own directory.
 *
 * @example
 * resolveBase('https://unpkg.com/@hinano/devtools@^1/dist/hinano.js', '1.2.3')
 * // 'https://unpkg.com/@hinano/devtools@1.2.3/dist/'
 */
export function resolveBase(src: string, version: string): string {
  const pin = (_: string, prefix: string, path?: string) =>
    `${prefix}@${version}/${path || 'dist/hinano.js'}`
  const clean = (
    src || `https://cdn.jsdelivr.net/npm/@hinano/devtools@${version}/dist/hinano.js`
  ).replace(/[?#].*$/, '')
  const url = CDN.test(clean) ? clean.replace(VERSIONED, pin).replace(BARE, pin) : clean
  return url.slice(0, url.lastIndexOf('/') + 1)
}
