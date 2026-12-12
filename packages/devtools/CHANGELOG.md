# @hinano/devtools

## 2.0.1

### Patch Changes

- [#50](https://github.com/effx13/hinano/pull/50) [`61cad57`](https://github.com/effx13/hinano/commit/61cad577a339e47aae1e365f1581d1c647ad3a60) Thanks [@effx13](https://github.com/effx13)! - The documentation moved to https://docs.hinano.dev/. Links to the old address redirect there.
- Updated dependencies [[`61cad57`](https://github.com/effx13/hinano/commit/61cad577a339e47aae1e365f1581d1c647ad3a60)]:
  - @hinano/plugin-kit@2.0.1

## 2.0.0

### Major Changes

- [#45](https://github.com/effx13/hinano/pull/45) [`501c3d5`](https://github.com/effx13/hinano/commit/501c3d587e2bc2ab01b04ec01789cf291426cd3f) Thanks [@effx13](https://github.com/effx13)! - Publish 8 packages instead of 50. The panels now come with `@hinano/devtools`: import `@hinano/plugin-<id>` from `@hinano/devtools/<id>`, and `@hinano/hooks` from `@hinano/devtools/hooks`. `@hinano/agent` and `@hinano/protocol` are now `@hinano/plugin-kit/agent` and `@hinano/plugin-kit/protocol`. `@hinano/core`, `@hinano/ui` and `@hinano/inspector` are internal. The script tag, the bookmarklet and the bundler plugin work as before. See the [migration guide](https://effx13.github.io/hinano/guide/migration).

### Patch Changes

- Updated dependencies [[`501c3d5`](https://github.com/effx13/hinano/commit/501c3d587e2bc2ab01b04ec01789cf291426cd3f)]:
  - @hinano/plugin-kit@2.0.0

## 1.1.0

### Minor Changes

- [#16](https://github.com/effx13/hinano/pull/16) [`1d4994b`](https://github.com/effx13/hinano/commit/1d4994b9338025b247a7a20ee64003c059d9b253) Thanks [@effx13](https://github.com/effx13)! - Add an Accessibility panel (`@hinano/plugin-accessibility`) that scans the page with axe-core, shows its heading outline, landmarks and tab order with accessible names, and copies the results as a report.

- [#18](https://github.com/effx13/hinano/pull/18) [`179d263`](https://github.com/effx13/hinano/commit/179d26309613e8c6a9df46c7e323a940a2fc983e) Thanks [@effx13](https://github.com/effx13)! - Add the Changes plugin, a panel that shows the style, CSS rule, attribute, text, HTML and storage edits made in hinano as a diff, copies them as CSS and reverts them.

- [#20](https://github.com/effx13/hinano/pull/20) [`77381ac`](https://github.com/effx13/hinano/commit/77381ac04bd229d4a5ab50e66a21fce35d7097c6) Thanks [@effx13](https://github.com/effx13)! - Add the CSS overview panel: colors, contrast issues, fonts, unused declarations and media queries of the page, plus CSS coverage with copyable unused rules.

- [#42](https://github.com/effx13/hinano/pull/42) [`d4891fd`](https://github.com/effx13/hinano/commit/d4891fd8f7481ad804f596e5aae960c2e9ea0b70) Thanks [@effx13](https://github.com/effx13)! - Settings › Integrations groups the optional plugins into developer tools, frameworks and libraries, in a fixed order.

- [#25](https://github.com/effx13/hinano/pull/25) [`0d43608`](https://github.com/effx13/hinano/commit/0d43608ce13b8d4b44d9b167bdcedb83275bd712) Thanks [@effx13](https://github.com/effx13)! - Add the Media panel (`@hinano/plugin-media`), which lists the page's audio and video players with their state, events and errors.

- [#28](https://github.com/effx13/hinano/pull/28) [`89dfc1f`](https://github.com/effx13/hinano/commit/89dfc1fc6ccab301a92c3128832994fb1fa72d18) Thanks [@effx13](https://github.com/effx13)! - Add the Performance monitor plugin: live graphs of frame rate, main-thread load, memory, DOM size, requests and layout shifts, with an optional mini graph on the page while hinano is closed.

- [#29](https://github.com/effx13/hinano/pull/29) [`245e56d`](https://github.com/effx13/hinano/commit/245e56d06d15e991b6eb029641292ee50fa2e2ce) Thanks [@effx13](https://github.com/effx13)! - Add the Prefetch plugin: list prefetches, preloads and speculation rules with their size and use, and outline links on the page by prefetch status.

- [#30](https://github.com/effx13/hinano/pull/30) [`c8d88bb`](https://github.com/effx13/hinano/commit/c8d88bba1d3784b92e37b5a682309f8265918640) Thanks [@effx13](https://github.com/effx13)! - Add a React Hook Form panel that lists the forms on the page with their state, field values and errors, without any change to the app.

- [#31](https://github.com/effx13/hinano/pull/31) [`2ce0f5b`](https://github.com/effx13/hinano/commit/2ce0f5be4958c43df50c9aa695122bcfb932b324) Thanks [@effx13](https://github.com/effx13)! - Add the Recorder plugin, which records what you do on a page, replays it and exports it as Chrome Recorder JSON, a Playwright test or a Puppeteer script.

- [#33](https://github.com/effx13/hinano/pull/33) [`9664ccc`](https://github.com/effx13/hinano/commit/9664ccc756a81bc2c8bdb9ebaa135fccbd99dffe) Thanks [@effx13](https://github.com/effx13)! - Add the Request conditions plugin, which throttles the network and blocks, throttles, delays, fails or mocks fetch and XMLHttpRequest calls by URL.

- [#35](https://github.com/effx13/hinano/pull/35) [`f705b81`](https://github.com/effx13/hinano/commit/f705b81db8f352fca9d70789a95d4362530aeb79) Thanks [@effx13](https://github.com/effx13)! - Add an optional Search panel that searches the page's HTML, scripts, stylesheets, requests and recorded responses, with `sources.open` and `network.reveal` commands that open a result in the Sources and Network panels.

- [#38](https://github.com/effx13/hinano/pull/38) [`1103c4b`](https://github.com/effx13/hinano/commit/1103c4bfb9b798f3c0f3ff1e6e847a2a5d203188) Thanks [@effx13](https://github.com/effx13)! - Add an SWR panel that lists cache keys with their state, data, errors and request history, and can revalidate or delete them.

- [#39](https://github.com/effx13/hinano/pull/39) [`d232ecf`](https://github.com/effx13/hinano/commit/d232ecfe5befdc2ef06dd151d26f99a85c86e7c9) Thanks [@effx13](https://github.com/effx13)! - Add a TanStack Form panel (`@hinano/plugin-tanstack-form`) that shows every form's values, status, field errors and submissions, and can reset or force-submit a form.

- [#40](https://github.com/effx13/hinano/pull/40) [`bd45af4`](https://github.com/effx13/hinano/commit/bd45af475ce7c88fc64046e085de03847b961c36) Thanks [@effx13](https://github.com/effx13)! - Add the WebAudio plugin: audio contexts with resume and suspend, the node graph with live parameter values, an output level meter, and explanations for contexts that make no sound.

### Patch Changes

- [#15](https://github.com/effx13/hinano/pull/15) [`86878bf`](https://github.com/effx13/hinano/commit/86878bf8f3bf87c95e6a4afcad3164dc49a8d790) Thanks [@effx13](https://github.com/effx13)! - Fix `plugins.load(url)` doing nothing for a plugin that was loaded from that URL and then removed. Scripts hinano loads are also read as UTF-8 on pages without a charset.
- Updated dependencies [[`579999a`](https://github.com/effx13/hinano/commit/579999af3fb497abe260779e8838aa9324960aea), [`86878bf`](https://github.com/effx13/hinano/commit/86878bf8f3bf87c95e6a4afcad3164dc49a8d790), [`06c92dd`](https://github.com/effx13/hinano/commit/06c92ddd7f14225cb2479446ffe9d188edd4a193), [`9de3c59`](https://github.com/effx13/hinano/commit/9de3c5969eac32b297d3687acbbedc4ab575abd3), [`d4891fd`](https://github.com/effx13/hinano/commit/d4891fd8f7481ad804f596e5aae960c2e9ea0b70), [`a901f98`](https://github.com/effx13/hinano/commit/a901f989644b4971e0971d592696ad24dad6411e), [`f41dbe4`](https://github.com/effx13/hinano/commit/f41dbe476fa6bc631b21281a10e1279b24c41885), [`e3f8c22`](https://github.com/effx13/hinano/commit/e3f8c22854a8de68d7bb031d40736cae72b27d9b), [`3d587b5`](https://github.com/effx13/hinano/commit/3d587b5d8c9ae481781cd02116fba484c699473e), [`f705b81`](https://github.com/effx13/hinano/commit/f705b81db8f352fca9d70789a95d4362530aeb79), [`8e69d48`](https://github.com/effx13/hinano/commit/8e69d48cad2dac42edfddb1f19b30785857e57fc), [`1103c4b`](https://github.com/effx13/hinano/commit/1103c4bfb9b798f3c0f3ff1e6e847a2a5d203188), [`d232ecf`](https://github.com/effx13/hinano/commit/d232ecfe5befdc2ef06dd151d26f99a85c86e7c9)]:
  - @hinano/plugin-console@1.1.0
  - @hinano/agent@1.1.0
  - @hinano/ui@1.1.0
  - @hinano/protocol@1.1.0
  - @hinano/core@1.1.0
  - @hinano/plugin-elements@1.1.0
  - @hinano/plugin-info@1.1.0
  - @hinano/plugin-kit@1.1.0
  - @hinano/plugin-settings@1.1.0
  - @hinano/plugin-issues@1.1.0
  - @hinano/plugin-network@1.1.0
  - @hinano/plugin-performance@1.1.0
  - @hinano/plugin-resources@1.1.0
  - @hinano/plugin-sources@1.1.0
  - @hinano/hooks@1.1.0

## 1.0.1

### Patch Changes

- [#9](https://github.com/effx13/hinano/pull/9) [`a3db206`](https://github.com/effx13/hinano/commit/a3db2067881d93e88ed5fc5e4b461d4f8adf0d07) Thanks [@effx13](https://github.com/effx13)! - Update development dependencies. The packages are now published with npm trusted publishing.
- Updated dependencies [[`e2dd11e`](https://github.com/effx13/hinano/commit/e2dd11eb0dbd90505704b437e91fbb5c0b234d5d)]:
  - @hinano/agent@1.0.1
  - @hinano/core@1.0.1
  - @hinano/plugin-kit@1.0.1
  - @hinano/plugin-elements@1.0.1
  - @hinano/plugin-info@1.0.1
  - @hinano/plugin-network@1.0.1
  - @hinano/plugin-resources@1.0.1
  - @hinano/plugin-sources@1.0.1
  - @hinano/hooks@1.0.1
  - @hinano/ui@1.0.1
  - @hinano/plugin-console@1.0.1
  - @hinano/plugin-issues@1.0.1
  - @hinano/plugin-performance@1.0.1
  - @hinano/plugin-settings@1.0.1
  - @hinano/protocol@1.0.1

## 1.0.0

### Major Changes

- First release.
