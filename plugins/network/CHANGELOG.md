# @hinano/plugin-network

## 1.1.0

### Minor Changes

- [#26](https://github.com/effx13/hinano/pull/26) [`f41dbe4`](https://github.com/effx13/hinano/commit/f41dbe476fa6bc631b21281a10e1279b24c41885) Thanks [@effx13](https://github.com/effx13)! - Network: the filter takes several terms, `-`, regular expressions and properties such as `status-code:404`; requests can be exported as HAR; cached responses are marked; and removing hinano no longer undoes `XMLHttpRequest`, `WebSocket`, `EventSource` or `history` patches installed after it.

- [#35](https://github.com/effx13/hinano/pull/35) [`f705b81`](https://github.com/effx13/hinano/commit/f705b81db8f352fca9d70789a95d4362530aeb79) Thanks [@effx13](https://github.com/effx13)! - Add an optional Search panel that searches the page's HTML, scripts, stylesheets, requests and recorded responses, with `sources.open` and `network.reveal` commands that open a result in the Sources and Network panels.

### Patch Changes

- Updated dependencies [[`579999a`](https://github.com/effx13/hinano/commit/579999af3fb497abe260779e8838aa9324960aea), [`d4891fd`](https://github.com/effx13/hinano/commit/d4891fd8f7481ad804f596e5aae960c2e9ea0b70), [`3d587b5`](https://github.com/effx13/hinano/commit/3d587b5d8c9ae481781cd02116fba484c699473e), [`8e69d48`](https://github.com/effx13/hinano/commit/8e69d48cad2dac42edfddb1f19b30785857e57fc)]:
  - @hinano/agent@1.1.0
  - @hinano/ui@1.1.0
  - @hinano/protocol@1.1.0
  - @hinano/plugin-kit@1.1.0

## 1.0.1

### Patch Changes

- Updated dependencies [[`e2dd11e`](https://github.com/effx13/hinano/commit/e2dd11eb0dbd90505704b437e91fbb5c0b234d5d)]:
  - @hinano/agent@1.0.1
  - @hinano/plugin-kit@1.0.1
  - @hinano/ui@1.0.1
  - @hinano/protocol@1.0.1
