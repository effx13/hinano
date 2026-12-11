# API

`@hinano/devtools`의 공개 API를 정리한 문서입니다. 모든 export에 JSDoc이 자세히 작성돼 있어 에디터에서도 전체 설명과 예제를 볼 수 있습니다.

## 함수 {#functions}

### `init(options?)`

기본 패널과 전달한 플러그인으로 Hinano를 시작하고, `document.body`가 생기면 런처 버튼을 추가합니다. 실행 중인 [인스턴스](#hinanoinstance)를 반환합니다.

시작 시점의 콘솔 출력, 에러, 요청까지 기록하려면 가능한 한 일찍 호출하세요. 인스턴스는 한 번에 하나만 존재하므로, `init`을 다시 호출하면 같은 인스턴스를 반환하고 새 옵션은 무시합니다.

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

### `get()`

`init`이 만든 인스턴스를 반환하며, Hinano가 실행 중이 아니면 `undefined`를 반환합니다. Hinano를 직접 시작하면 안 되는 코드에서 쓰세요.

### `destroy()`

UI를 제거하고, 모든 플러그인의 정리 함수를 실행한 뒤 세션 연결을 끊습니다. `init`이 만든 페이지 에이전트도 정리하므로 패치했던 `console`, `fetch`, XHR, 스토리지 API가 복원됩니다. `options.agent`로 전달한 에이전트는 정리하지 않습니다. Hinano가 실행 중이 아니면 아무 일도 하지 않습니다.

### `mount(options?)`

참조 횟수를 세는 컴포넌트용 `init`입니다. 첫 호출에서 개발자 도구를 만들고, 이후 호출에서는 같은 인스턴스를 재사용합니다. 반환값은 해제 함수이며, 모든 해제 함수가 호출된 뒤 한 태스크가 지나면 Hinano를 종료합니다. 따라서 React Strict Mode나 핫 리로드처럼 컴포넌트가 곧바로 다시 마운트되는 경우에도 같은 인스턴스가 유지됩니다. [프레임워크 컴포넌트](../guide/frameworks)가 이 함수를 씁니다.

### `defaultPlugins()`

기본 패널(Console, Elements, Network, Resources, Sources, Performance, Issues, Info, Settings)의 새 인스턴스를 만듭니다. 일부를 빼거나 순서를 바꾸려면 `init({ defaults: false })`와 함께 쓰세요.

### `agentDomains(plugins)`

전달한 플러그인의 페이지 쪽 프로토콜 도메인을 모으고 `Runtime` 도메인을 더해 반환합니다. 결과를 `@hinano/plugin-kit/agent`의 `createAgent`에 넘기면 UI가 생기기 전부터 기록을 시작할 수 있습니다.

```ts
import { createAgent } from '@hinano/plugin-kit/agent'
import { agentDomains, defaultPlugins, init } from '@hinano/devtools'

const plugins = defaultPlugins()
const agent = createAgent({ domains: agentDomains(plugins) })
init({ defaults: false, plugins, agent })
```

### `installEarlyHooks()`

프레임워크용 초기 훅을 설치하며, **Settings › Early hooks**에서 끈 훅은 건너뜁니다. Hinano를 나중에 시작한다면 프레임워크가 로드되기 전에 호출하세요. 이미 설치된 훅은 그대로 둡니다.

### `createHinano(version, options?)`

기본 패널 없이, 전달한 플러그인만으로 인스턴스를 만듭니다. 커스텀 빌드를 위한 함수이므로 대부분의 앱에서는 `init`을 쓰면 됩니다.

### 그 밖의 export {#also-exported}

- `definePlugin`, `registerPlugin`: [플러그인 만들기](./writing-plugins) 참고
- 기본 패널 팩토리: `consolePlugin`, `elementsPlugin`, `networkPlugin`, `resourcesPlugin`, `sourcesPlugin`, `performancePlugin`, `issuesPlugin`, `infoPlugin`, `settingsPlugin`
- `version`: 설치된 패키지 버전
- 타입: `InitOptions`, `HinanoOptions`, `HinanoInstance`, `HinanoPlugin`, `PluginContext`, `PluginManifest`

## 옵션 {#options}

`init`, `mount`, `Hinano.init`, 프레임워크 컴포넌트가 받는 옵션입니다.

| 옵션            | 기본값                     | 설명                                                                                                                                                                                                                       |
| --------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defaults`      | `true`                     | 기본 패널 포함 여부입니다. `false`이면 `plugins`만으로 시작합니다. `Hinano.init`에서는 쓸 수 없으며 기본 패널이 항상 포함됩니다.                                                                                           |
| `plugins`       | `[]`                       | 기본 패널 뒤에 순서대로 추가할 플러그인입니다. Hinano를 시작하기 전에 `registerPlugin`으로 대기열에 넣은 플러그인이 먼저 추가됩니다.                                                                                       |
| `defaultOpen`   | 마지막 상태                | 창을 연 상태로 시작할지 여부입니다. 생략하면 페이지를 마지막으로 떠날 때 창이 열려 있었던 경우에 다시 엽니다.                                                                                                              |
| `theme`         | `'system'`                 | 기본 테마를 `'light'`, `'dark'`, `'system'` 중 하나로 지정합니다. 사용자가 Settings에서 테마를 고르기 전까지만 적용됩니다. 고른 테마는 origin별로 `localStorage`에 저장되어 항상 우선하며, 이 옵션으로 덮어쓸 수 없습니다. |
| `nonce`         | —                          | Hinano가 삽입하는 스크립트와 폴백 스타일에 쓸 CSP nonce입니다. 플러그인에는 `context.ui.nonce`로 전달됩니다.                                                                                                               |
| `container`     | `document.documentElement` | 개발자 도구의 호스트 요소를 추가할 위치입니다. 기본값은 `<body>` 바깥이므로, Turbo나 htmx처럼 body를 통째로 교체하는 앱이나 body의 transform에 영향을 받지 않습니다.                                                       |
| `hooks`         | `true`                     | `false`이면 프레임워크용 초기 훅을 설치하지 않습니다.                                                                                                                                                                      |
| `agent`         | 새 에이전트                | 미리 만든 에이전트를 재사용합니다. UI가 시작되기 전에 에이전트가 기록한 내용이 패널에 표시됩니다. 프레임워크 컴포넌트의 prop으로는 쓸 수 없습니다.                                                                         |
| `manifests`     | `[]`                       | 나중에 id로 불러올 수 있고 Settings에 표시되는 번들 플러그인 목록입니다. 스크립트 태그 빌드가 채우는 값이라 npm 패키지에서는 쓸 일이 거의 없습니다.                                                                        |
| `pluginBaseUrl` | —                          | 번들 플러그인 파일을 제공하는 기본 URL이며 `/`로 끝나야 합니다. id가 `react`인 매니페스트는 `<pluginBaseUrl>react.js`에서 불러옵니다.                                                                                      |

## HinanoInstance

`init`, `get`, `createHinano`, `Hinano.init()`이 반환하는 객체입니다.

| 멤버                      | 설명                                                                                                                                                                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                 | Hinano 빌드 버전입니다.                                                                                                                                                                                                                                                           |
| `session`                 | 페이지 에이전트와 연결된 프로토콜 세션입니다. 플러그인이 받는 세션과 같습니다.                                                                                                                                                                                                    |
| `agent`                   | 콘솔 출력, 에러, 요청을 기록하는 페이지 쪽 에이전트입니다.                                                                                                                                                                                                                        |
| `plugins`                 | 플러그인 목록 조회, 로드, 제거와 자동 로드·초기 훅 관리를 담당합니다. `context.plugins`와 같습니다. [아래](#plugins)를 참고하세요.                                                                                                                                                |
| `show(pluginId?)`         | 창을 엽니다. 열 탭을 지정할 수 있습니다.                                                                                                                                                                                                                                          |
| `hide()`                  | 창을 닫습니다. 기록은 계속됩니다.                                                                                                                                                                                                                                                 |
| `toggle()`                | 닫혀 있으면 열고, 열려 있으면 닫습니다.                                                                                                                                                                                                                                           |
| `add(plugin)`             | 실행 중에 플러그인을 추가합니다. id가 같은 플러그인이 있으면 교체하고, 더 새로운 API 버전으로 만든 플러그인은 경고를 출력하고 거부합니다.                                                                                                                                         |
| `remove(pluginId)`        | 플러그인과 해당 탭, 페이지 쪽 도메인을 제거합니다.                                                                                                                                                                                                                                |
| `load(idOrUrl, options?)` | 번들 플러그인은 id로, 그 밖의 스크립트나 모듈은 URL로 불러옵니다. `{ type: 'module' }`이면 URL을 ES 모듈로 import하고 `default`나 `plugin` export를 추가합니다. 번들 id는 항상 무결성 검사를 거치는 일반 스크립트로 불러옵니다. 이미 추가된 플러그인의 id이면 즉시 resolve됩니다. |
| `destroy()`               | UI를 제거하고, 플러그인 정리 함수를 실행한 뒤 세션 연결을 끊습니다. 에이전트는 정리하지 않습니다.                                                                                                                                                                                 |

### `plugins` {#plugins}

`hinano.plugins`로 접근하며, 플러그인에는 `context.plugins`로 전달됩니다.

| 멤버                          | 설명                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `list()`                      | 현재 추가된 플러그인을 순서대로 반환합니다. 형태는 `{ id, name, hasPanel, builtin, preset }`입니다.                                |
| `manifests()`                 | 이 빌드에 포함된 연동 목록을 로드 여부와 무관하게 반환합니다. npm 패키지에서는 비어 있습니다.                                      |
| `isLoaded(id)`                | 해당 id의 플러그인이 현재 추가돼 있는지 반환합니다.                                                                                |
| `load(idOrUrl, options?)`     | `hinano.load`와 같습니다.                                                                                                          |
| `remove(id)`                  | `hinano.remove`와 같습니다.                                                                                                        |
| `autoload()`                  | 다음 방문부터 자동으로 불러올 번들 플러그인의 id 목록을 반환합니다.                                                                |
| `setAutoload(id, enabled)`    | 번들 플러그인을 자동 로드 목록에 추가하거나 제거합니다. 번들에 없는 id는 무시하므로 URL이 자동 로드되는 일은 없습니다.             |
| `detectedHooks()`             | 이 페이지에서 프레임워크를 감지한 초기 훅의 id 목록을 반환합니다. 예: `react`                                                      |
| `hooks()`                     | 모든 초기 훅을 설치 순서대로 반환합니다. 형태는 `{ id, enabled }`입니다.                                                           |
| `setHookEnabled(id, enabled)` | 다음 페이지 로드부터 초기 훅을 켜거나 끕니다. **Settings › Early hooks**의 체크박스와 같으며, 즉시 설치하거나 제거하지는 않습니다. |
| `subscribe(listener)`         | 플러그인이 추가·제거되거나 자동 로드 목록, 켜진 훅이 바뀌면 `listener`를 호출합니다. 구독 해제 함수를 반환합니다.                  |

## 스크립트 태그 전역 객체 {#script-tag-global}

스크립트 태그 빌드는 `Hinano.init`, `Hinano.get`, `Hinano.destroy`, `Hinano.definePlugin`, `Hinano.registerPlugin`, `Hinano.version`을 제공합니다. [스크립트 태그](../guide/script-tag#the-hinano-global)를 참고하세요. npm의 `destroy`와 달리 `Hinano.destroy()`는 기록을 중단하지 않습니다.

## 다른 패키지 {#other-packages}

- `@hinano/bundler-plugin`: 옵션은 [번들러 플러그인](../guide/bundlers#options) 참고
- `@hinano/react`, `@hinano/vue`, `@hinano/svelte`, `@hinano/solid`, `@hinano/preact`: [프레임워크 컴포넌트](../guide/frameworks) 참고
- `@hinano/plugin-kit`: [플러그인 만들기](./writing-plugins) 참고. 페이지 에이전트와 프로토콜은 `@hinano/plugin-kit/agent`와 `@hinano/plugin-kit/protocol`에 있습니다.
- `@hinano/devtools/hooks`: 초기 훅을 골라서 설치하는 `installHooks`를 제공합니다. `@hinano/devtools/hooks/auto`를 import하면 모두 설치됩니다.
