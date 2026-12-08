import { trustedHtml } from '@hinano/plugin-kit'

const POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'"

/**
 * Turns a captured HTML response into a document that is safe to show in the preview iframe:
 * it cannot fetch images, styles, fonts or anything else from the network, submit forms, or
 * redirect itself.
 *
 * The markup is parsed into an inert document, `<meta http-equiv>` elements (refresh and the
 * response's own policies) and `<base>` are removed, and a restrictive Content Security
 * Policy is inserted as the very first element of `<head>`, before anything it must cover.
 *
 * @param html - The response body.
 * @returns Markup for the iframe's `srcdoc`, as a `TrustedHTML` where the page enforces
 * Trusted Types. The original doctype is kept, so quirks-mode pages still render in quirks
 * mode.
 *
 * @remarks
 * Use it together with an empty `sandbox` attribute, which blocks scripts. The policy is what
 * stops passive requests, which a sandbox alone allows.
 *
 * @example
 * <iframe sandbox="" srcdoc={previewDocument(body)} title="HTML preview" />
 */
export function previewDocument(html: string): string {
  const doc = new DOMParser().parseFromString(trustedHtml(html), 'text/html')
  doc.querySelectorAll('meta[http-equiv],base').forEach((element) => element.remove())

  const meta = doc.createElement('meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute('content', POLICY)
  doc.head.insertBefore(meta, doc.head.firstChild)

  return trustedHtml((doc.doctype ? '<!doctype html>' : '') + doc.documentElement.outerHTML)
}
