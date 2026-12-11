---
'@hinano/core': patch
'@hinano/devtools': patch
---

Fix `plugins.load(url)` doing nothing for a plugin that was loaded from that URL and then removed. Scripts hinano loads are also read as UTF-8 on pages without a charset.
