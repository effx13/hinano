# @hinano/agent

The page-side half of hinano. It captures console output and errors, evaluates code and turns live objects into remote objects that the UI can inspect. It also exports the helpers that page-side code uses to wrap page APIs discreetly (`disguise`, `replaceProperty`) and to reach the object store (`createObjectAccess`).

Plugins extend it with their own protocol domains, so the same page code can later serve a remote devtools UI.

Part of [hinano](https://github.com/effx13/hinano), in-page devtools for mobile browsers. See the [documentation](https://effx13.github.io/hinano/) for how to use it.
