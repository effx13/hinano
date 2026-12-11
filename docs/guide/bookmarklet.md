# Bookmarklet

A bookmarklet is a bookmark whose address is a bit of JavaScript. Tap it on any page and hinano appears, with no change to the site. It is the easiest way to debug a page you don't own, or to help someone else debug on their own phone.

## The code

Copy this whole line. It loads hinano from jsDelivr and opens it, or just opens it if it's already on the page:

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

On a desktop browser you can drag this link to the bookmarks bar instead: <a href="javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()">hinano</a>

## Add it on iOS Safari

Safari can't create a bookmark with a custom address directly, so you bookmark any page and then edit it:

1. Open any page, tap the **Share** button, then **Add Bookmark**. Name it `hinano` and save.
2. Open the bookmarks (the book icon), tap **Edit**, and select the `hinano` bookmark.
3. Replace the address with the code above and tap **Done**.

To use it, open the page you want to debug, open the bookmarks, and tap **hinano**.

## Add it on Android Chrome

1. Open any page, tap **⋮**, then the **☆** star to bookmark it.
2. Tap **Edit** in the toast that appears (or find it later under **⋮ › Bookmarks** and long-press it).
3. Set the name to `hinano` and replace the URL with the code above. Save.

Android Chrome doesn't show a bookmarks bar, so the quickest way to run it is from the address bar:

1. On the page you want to debug, tap the address bar and type the bookmark name, `hinano`.
2. Tap the bookmark in the suggestions (the one with the star). Chrome runs it on the current page.

## Typing it in the address bar

You can also skip the bookmark and type the code straight into the address bar. A few caveats:

- **Android Chrome** removes the `javascript:` prefix when you _paste_ it. Paste the code, then type `javascript:` back at the start by hand and press Enter. The bookmark trick above is usually faster.
- **iOS Safari** does not run `javascript:` addresses from the address bar at all; it shows an error or searches for them instead. Use the bookmark.
- **Desktop browsers** behave like Android Chrome: retype the `javascript:` prefix after pasting.

## Limitations

- **It starts late.** A bookmarklet runs after the page has loaded, so console output and requests from page startup are not captured, and framework panels may not see roots created before hinano's hooks existed. Reload-sensitive bugs need the [script tag](./script-tag) or the [bundler plugin](./bundlers).
- **Content Security Policy.** Sites whose CSP doesn't allow scripts from `cdn.jsdelivr.net`, or that enforce Trusted Types, will block it. Nothing appears, and you'll usually find a CSP error in the browser's own log.
- **Self-hosted copies.** To use your own copy, replace the `s.src` URL. Keep `hinano-ui.js` and `plugins/` from the same release next to `hinano.js`.
