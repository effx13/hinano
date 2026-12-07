import type { ResolvedOptions } from './options'

export const MARKER = 'data-noah-injected'

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function scriptAttributes(options: ResolvedOptions, src: string): Record<string, string> {
  const attributes: Record<string, string> = { src, [MARKER]: '' }
  if (options.plugins.length > 0) attributes['data-plugins'] = options.plugins.join(',')
  if (options.open) attributes['data-open'] = 'true'
  if (options.theme) attributes['data-theme'] = options.theme
  if (!options.hooks) attributes['data-hooks'] = 'false'
  if (options.nonce) attributes.nonce = options.nonce
  if (/^https?:\/\//.test(src)) attributes.crossorigin = 'anonymous'
  return attributes
}

export function scriptTag(attributes: Record<string, string>): string {
  const rendered = Object.entries(attributes)
    .map(([name, value]) => (value === '' ? name : `${name}="${escapeAttribute(value)}"`))
    .join(' ')
  return `<script ${rendered}></script>`
}

const HEAD = /<head(?:\s[^>]*)?>/i
const HTML = /<html(?:\s[^>]*)?>/i

/**
 * Puts the tag first in `<head>` so it runs before every other script. Pages without a
 * `<head>` get it after `<html>`, or at the very start. Already injected pages are left alone.
 */
export function injectIntoHtml(html: string, tag: string): string {
  if (html.includes(MARKER)) return html
  const anchor = HEAD.exec(html) ?? HTML.exec(html)
  if (!anchor) return `${tag}${html}`
  const end = anchor.index + anchor[0].length
  return `${html.slice(0, end)}${tag}${html.slice(end)}`
}

export function canInject(html: string): boolean {
  return HEAD.test(html) || HTML.test(html)
}
