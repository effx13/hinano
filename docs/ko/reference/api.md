# API

`@hinano/devtools`의 공개 API를 요약했어요. 모든 export에 자세한 JSDoc이 있어서 에디터에서 전체 설명과 예제를 볼 수 있어요.

## 함수 {#functions}

### `init(options?)`

기본 패널과 넘긴 플러그인으로 hinano를 시작하고, `document.body`가 생기면 런처 버튼을 붙여요. 실행 중인 [인스턴스](#hinanoinstance)를 돌려줘요.

초기화 중의 콘솔 출력, 에러, 요청까지 기록하려면 가능한 한 일찍 호출하세요. 인스턴스는 한 번에 하나뿐이라, `init`을 다시 호출하면 같은 인스턴스를 돌려주고 새 옵션은 무시해요.

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

### `get()`

`init`이 만든 인스턴스를 돌려줘요. hinano가 실행 중이 아니면 `undefined`예요. hinano를 직접 시작하면 안 되는 코드에서 쓰세요.

### `destroy()`

UI를 제거하고, 모든 플러그인의 정리 함수를 실행하고, 세션을 끊어요. `init`이 만든 페이지 에이전트도 정리되어서 감쌌던 `console`, `fetch`, XHR, 스토리지 API가 원래대로 돌아가요. `options.agent`로 넘긴 에이전트는 그대로 두어요. hinano가 실행 중이 아니면 아무 일도 하지 않아요.

### `mount(options?)`

컴포넌트를 위한, 참조 횟수를 세는 `init`이에요. 첫 호출이 개발자 도구를 만들고, 이후 호출은 그걸 다시 써요. 해제 함수를 돌려주고, 모든 해제 함수가 호출된 뒤 한 태스크가 지나면 hinano를 종료해요. 그래서 바로 다시 마운트되는 컴포넌트(React Strict Mode, 핫 리로드)도 같은 인스턴스를 유지해요. [프레임워크 컴포넌트](../guide/frameworks)가 이걸 써요.

### `defaultPlugins()`

기본 패널(Console, Elements, Network, Resources, Sources, Info, Settings)의 새 인스턴스를 만들어요. `init({ defaults: false })`와 함께 써서 걸러 내거나 순서를 바꿀 수 있어요.

### `agentDomains(plugins)`

넘긴 플러그인들의 페이지 쪽 프로토콜 도메인에 `Runtime` 도메인을 더해 모아요. 결과를 `@hinano/agent`의 `createAgent`에 넘기면 UI가 생기기 전부터 기록을 시작할 수 있어요.

```ts
import { createAgent } from '@hinano/agent'
import { agentDomains, defaultPlugins, init } from '@hinano/devtools'

const plugins = defaultPlugins()
const agent = createAgent({ domains: agentDomains(plugins) })
init({ defaults: false, plugins, agent })
```

### `installEarlyHooks()`

프레임워크용 초기 훅을 설치해요. Settings에서 끈 훅은 건너뛰어요. hinano를 나중에 시작한다면 프레임워크가 로드되기 전에 호출하세요.

### `createHinano(version, options?)`

기본 패널 없이, 넘긴 플러그인만으로 인스턴스를 만들어요. 커스텀 빌드용이고, 대부분의 앱은 `init`을 쓰면 돼요.

### 그 밖의 export {#also-exported}

- `definePlugin`, `registerPlugin`: [플러그인 만들기](./writing-plugins)를 참고하세요.
- 기본 패널 팩토리: `consolePlugin`, `elementsPlugin`, `networkPlugin`, `resourcesPlugin`, `sourcesPlugin`, `infoPlugin`, `settingsPlugin`
- `version`: 설치된 패키지 버전
- 타입: `InitOptions`, `HinanoOptions`, `HinanoInstance`, `HinanoPlugin`, `PluginContext`, `PluginManifest`

## 옵션 {#options}

`init`, `mount`, `Hinano.init`, 프레임워크 컴포넌트가 받는 옵션이에요.

| 옵션            | 기본값                      | 설명                                                                                                                                                  |
| --------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defaults`      | `true`                      | 기본 패널을 넣을지 정해요. `false`면 `plugins`만으로 시작해요. (`init`, `mount` 전용)                                                                 |
| `plugins`       | `[]`                        | 기본 패널 뒤에 순서대로 추가할 플러그인이에요. hinano 시작 전에 `registerPlugin`으로 대기열에 넣은 플러그인이 먼저 들어가요.                          |
| `defaultOpen`   | 마지막 상태                 | 창을 열린 채로 시작할지 정해요. 생략하면 페이지를 마지막으로 떠날 때 열려 있었는지에 따라 다시 열어요.                                                |
| `theme`         | 마지막 선택 또는 `'system'` | `'light'`, `'dark'`, `'system'` 중 하나예요. 여기서 넘긴 값이 Settings에 저장된 선택을 대체해요.                                                      |
| `nonce`         | —                           | hinano가 넣는 스크립트와 대체 스타일에 쓸 CSP nonce예요. 플러그인에는 `context.ui.nonce`로 전달돼요.                                                  |
| `container`     | `document.documentElement`  | 개발자 도구 호스트 요소를 붙일 곳이에요. 기본값은 `<body>` 바깥이라 body를 통째로 바꾸는 앱(Turbo, htmx)이나 body의 transform에도 영향을 받지 않아요. |
| `hooks`         | `true`                      | `false`면 프레임워크용 초기 훅을 설치하지 않아요.                                                                                                     |
| `agent`         | 새 에이전트                 | 미리 만든 에이전트를 재사용해서, UI가 시작되기 전에 기록한 내용을 패널에 보여 줘요.                                                                   |
| `manifests`     | `[]`                        | 나중에 id로 불러올 수 있고 Settings에 나오는 번들 플러그인 목록이에요. 스크립트 태그 빌드가 채워 주니까 npm 사용자는 거의 쓸 일이 없어요.             |
| `pluginBaseUrl` | —                           | 번들 플러그인 파일을 제공하는 기본 URL이에요. `/`로 끝나야 해요. id가 `react`인 매니페스트는 `<pluginBaseUrl>react.js`에서 받아와요.                  |

## HinanoInstance

`init`, `get`, `createHinano`, `Hinano.init()`이 돌려주는 객체예요.

| 멤버                      | 설명                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                 | hinano 빌드 버전이에요.                                                                                                                                 |
| `session`                 | 페이지 에이전트와 연결된 프로토콜 세션이에요. 플러그인이 받는 것과 같아요.                                                                              |
| `agent`                   | 콘솔 출력, 에러, 요청을 기록하는 페이지 쪽 에이전트예요.                                                                                                |
| `plugins`                 | 플러그인을 나열하고 불러오고 제거하며, 자동 로드를 관리해요. `context.plugins`와 같아요.                                                                |
| `show(pluginId?)`         | 창을 열어요. 탭을 지정할 수도 있어요.                                                                                                                   |
| `hide()`                  | 창을 닫아요. 기록은 계속돼요.                                                                                                                           |
| `toggle()`                | 닫혀 있으면 열고, 열려 있으면 닫아요.                                                                                                                   |
| `add(plugin)`             | 실행 중에 플러그인을 추가해요. 같은 id가 있으면 교체하고, 더 새 API 버전으로 만든 플러그인은 경고와 함께 거부해요.                                      |
| `remove(pluginId)`        | 플러그인과 그 탭, 페이지 쪽 도메인을 제거해요.                                                                                                          |
| `load(idOrUrl, options?)` | 번들 플러그인을 id로, 또는 아무 스크립트나 모듈을 URL로 불러와요. `{ type: 'module' }`이면 ES 모듈로 import해서 `default`나 `plugin` export를 추가해요. |
| `destroy()`               | UI를 제거하고, 플러그인 정리 함수를 실행하고, 세션을 끊어요. 에이전트는 정리하지 않아요.                                                                |

## 스크립트 태그 전역 객체 {#script-tag-global}

스크립트 태그 빌드는 `Hinano.init`, `Hinano.get`, `Hinano.destroy`, `Hinano.definePlugin`, `Hinano.registerPlugin`, `Hinano.version`을 제공해요. [스크립트 태그](../guide/script-tag#the-hinano-global)를 참고하세요. npm의 `destroy`와 달리 `Hinano.destroy()`는 기록을 멈추지 않아요.

## 다른 패키지 {#other-packages}

- `@hinano/bundler-plugin`: 옵션은 [번들러 플러그인](../guide/bundlers#options)을 참고하세요.
- `@hinano/react`, `@hinano/vue`, `@hinano/svelte`, `@hinano/solid`, `@hinano/preact`: [프레임워크 컴포넌트](../guide/frameworks)를 참고하세요.
- `@hinano/plugin-kit`: [플러그인 만들기](./writing-plugins)를 참고하세요.
