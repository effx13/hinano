# Built-in panels

These panels are always there, in this order. Console and Settings ship with the UI (`hinano-ui.js`); each of the others is a separate file that loads the first time you open its tab.

## Console

Logs, warnings and errors from page start, including uncaught exceptions and unhandled promise rejections.

- Objects, arrays, DOM nodes, maps and sets render as expandable trees.
- Each message shows where it was logged; tap the place for the stack trace. Repeated messages are merged with a count, and `console.group` folds.
- Filter by text and by level (errors, warnings, default levels or all). Put `-` before a word to exclude it.
- `%c` styling works. Only declarations that change how the text looks are applied; anything that could load a URL is dropped.
- A prompt at the bottom runs JavaScript in the page, with top-level `await`, autocomplete and a history that is kept across reloads.
- The tab shows an error count badge even before you open the panel.

## Elements

A live DOM tree, much like Chrome's.

- Tap the picker, then tap anything on the page to select it. The selected node is highlighted on the page.
- Edit attributes, text and whole nodes as HTML; add attributes, delete nodes, copy `outerHTML`, scroll into view, or store a node as a global variable for the Console.
- **Styles** shows the inline style, matched rules and inherited styles. Tap a declaration to edit it, clear its checkbox to switch it off, or tap **+** to add one. **Computed** shows the final values with a filter, and **Layout** the box model.
- Find nodes by text or CSS selector.

## Network

Every request the page makes from the first one: `fetch`, `XMLHttpRequest`, beacons, WebSockets, EventSource, and resources such as scripts, styles, images and fonts.

- Filter by type (Fetch/XHR, Doc, CSS, JS, Img, Font, Media and more) or by text. As in Chrome, several terms can be combined, `-` excludes matches, `/…/` is a regular expression, and `domain:`, `method:`, `status-code:`, `mime-type:`, `larger-than:`, `has-response-header:` and `is:running` match properties.
- Request details: headers, query string and payload, a preview of JSON, images and HTML, the raw response, initiator and timing. HTML previews are sandboxed: no scripts run and nothing is fetched.
- WebSocket and EventSource messages.
- Copy as cURL or as `fetch`, replay a request, and export the listed requests as a HAR file without `Authorization` headers.
- **Preserve log** in Settings keeps entries across navigations.

## Resources

Everything the page stores.

- Local storage and session storage, with editing.
- Cookies visible to scripts. Where the browser supports the Cookie Store API, you can also edit their path, domain, expiry, SameSite and Secure attributes.
- IndexedDB databases, object stores and indexes, with paging.
- Cache Storage entries with response previews, and service workers with their state, update and unregister.
- Storage usage and quota, and a button that clears the site's data.

## Sources

Files loaded by the page: documents, scripts, styles, images and others.

- View any file with line numbers, syntax highlighting and search. Type `:120` in the search field to go to line 120.
- Pretty-print minified code.
- Copy a file's contents.

### Snippets

The **Snippets** section of the Sources tree holds bits of code you want to run again and again.

- Create a snippet and edit it in a plain text editor. Rename it in place, and delete it after confirming in the panel.
- **Run** executes the snippet in the page and shows the result.
- **Benchmark** runs it 100, 1,000 or 10,000 times and reports how long it took, handy for comparing two approaches on the actual device.
- Snippets are saved per origin, in the page's `localStorage` under `hinano:snippets`, and stay in sync across tabs of the same origin.
- Running a snippet uses `eval`, so a CSP without `'unsafe-eval'` blocks it. See [Security & isolation](./security#content-security-policy).

## Performance

The page's Web Vitals and a performance monitor, after Chrome's.

- Live charts of frames per second, JS heap, DOM nodes and long-task blocking time over the last minute. Tap a metric to fold its chart.
- LCP, INP, CLS, FCP and TTFB, each rated good, needs improvement or poor. Open one to see what it is made of: the LCP element and where its time went, the latest interactions, or the latest layout shifts. Tap an element to find it in Elements.
- A page restored from the back/forward cache starts over, as in Chrome.
- Nothing is measured until you open the tab, and the charts sample only while the panel is on screen. Load metrics are still there when you open it late, because the browser keeps them. INP is the exception: browsers only keep interactions of 104 ms and longer, so faster ones count from the moment you first open the tab.
- Taps, layout shifts and paints of hinano's own UI are left out of the vitals.
- What you see depends on the browser: the JS heap, CLS and long tasks are Chromium-only.

## Issues

Problems the page has that don't show up as errors, like Chrome's Issues panel.

- Content Security Policy violations (enforced and report-only), mixed content, elements that failed to load, permissions policy violations, deprecated APIs and browser interventions.
- Quirks mode, form fields without an `id` or `name`, and labels without a field. These are checked when you open the panel.
- Collected from page start with the script tag, where `hinano.js` keeps the first 100 CSP violations and failed loads until the panel needs them, and from `init` with npm. Identical issues are merged with a count.
- The tab shows the number of distinct issues as a badge, even before you open the panel. The panel's file loads in the background as soon as there is something to list.
- Deprecation, intervention and permissions policy reports come from Chromium only; the rest works everywhere. Resources from `http://localhost` and other loopback addresses don't count as mixed content.

## Info

Device, browser, display, network, page and performance details at a glance. **Copy all** puts them on the clipboard in one go, ready to paste into a bug report.

## Settings

- **Appearance:** light, dark or system theme, the size of the panel's content, and a button that resets the launcher's position. Your choices are saved per origin, and the theme you pick wins over the theme the page configured.
- **Integrations:** the [optional plugins](./plugins) bundled with hinano, grouped into developer tools, frameworks and libraries. The ones found on the page are marked **detected**. Load one now, or tick **Load automatically** to load it on every page of the origin. Not shown with the npm package, which bundles no integrations.
- **Early hooks:** a checkbox for each [early framework hook](./plugins#framework-and-library-panels) (React, Vue, Preact, Solid, Svelte, Redux, three.js). Turn one off if it conflicts with your app. Hooks are installed before the page's frameworks load, so a change applies on the next reload.
- **Load script:** load a plugin, or any other script, from an `http:` or `https:` URL. The script runs with full access to the page, so only load code you trust.
- Sections added by panels, such as Network's **Preserve log**.
- **Plugins:** the plugins you added on top of the default panels, each with a **Remove** button.
