# Built-in panels

These panels are always there. Console ships with the UI; the others load the first time you open their tab.

## Console

Logs, warnings and errors from page start, including uncaught exceptions and unhandled promise rejections.

- Objects, arrays, DOM nodes, maps and sets render as expandable trees.
- Filter by text and by level (errors, warnings, default levels or all).
- A prompt at the bottom runs JavaScript in the page, with history and autocomplete.
- The tab shows an error count badge even before you open the panel.

## Elements

A live DOM tree, much like Chrome's.

- Tap the picker, then tap anything on the page to select it. The selected node is highlighted on the page.
- Edit attributes, text and whole nodes as HTML; add attributes, delete nodes, copy `outerHTML`, scroll into view, or store a node as a global variable for the Console.
- **Styles** shows matched rules and the inline style, **Computed** the final values with a filter, and **Layout** the box model.
- Find nodes by text or CSS selector.

## Network

Every request the page makes from the first one: `fetch`, `XMLHttpRequest`, beacons, WebSockets, EventSource, and resources such as scripts, styles, images and fonts.

- Filter by type (Fetch/XHR, Doc, CSS, JS, Img, Font, Media and more) or by text.
- Request details: headers, query string and payload, a preview of JSON, images and HTML, the raw response, initiator and timing.
- WebSocket and EventSource messages.
- Copy as cURL or as `fetch`, and replay a request.
- **Preserve log** in Settings keeps entries across navigations.

## Resources

Everything the page stores.

- Local storage and session storage, with editing.
- Cookies visible to scripts.
- IndexedDB databases, object stores and indexes, with paging.
- Cache Storage entries and service workers, with delete and unregister.
- Storage usage and quota.

## Sources

Files loaded by the page: documents, scripts, styles, images and others.

- View any file with line numbers, syntax highlighting and search.
- Pretty-print minified code.
- Copy a file's contents.

### Snippets

The Snippets section of the Sources tree holds bits of code you want to run again and again, saved in the page's `localStorage`.

- Create, rename and delete snippets, and edit them in a plain text editor.
- **Run** executes the snippet in the page and shows the result.
- **Benchmark** runs it 100, 1,000 or 10,000 times and reports how long it took, handy for comparing two approaches on the actual device.

## Info

Device, browser, display, network, page and performance details at a glance. **Copy all** puts them on the clipboard in one go, ready to paste into a bug report.

## Settings

- **Appearance:** light, dark or system theme, and resetting the launcher button's position.
- **Integrations:** the [optional plugins](./plugins) bundled with hinano. Load one now, or mark it to load automatically on every page.
- **Plugins:** load a plugin or any script by URL.
- Panels can add their own sections here, such as Network's **Preserve log**.
