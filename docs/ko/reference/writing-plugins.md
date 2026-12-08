# 플러그인 만들기

Console과 Network를 포함한 hinano의 모든 패널은 플러그인이에요. 직접 만드는 플러그인도 `@hinano/plugin-kit`의 같은 API를 써요.

```sh
npm install -D @hinano/plugin-kit
```

## 첫 플러그인

플러그인은 `id`, `name`, 그리고 탭이 있다면 `render` 함수를 가진 객체예요. 계약 버전을 찍어 주는 `definePlugin`으로 감싸세요.

```ts
import { definePlugin, evaluateValue } from '@hinano/plugin-kit'

export const buildInfoPlugin = definePlugin({
  id: 'build-info',
  name: 'Build',
  render(container, context) {
    const output = document.createElement('pre')
    container.append(output)
    evaluateValue<string>(context.session, 'window.APP_VERSION').then((version) => {
      output.textContent = `App ${version}\nhinano ${context.version}`
    })
    return () => output.remove()
  },
})
```

그리고 추가하면 돼요.

```ts
import { init } from '@hinano/devtools'
import { buildInfoPlugin } from './build-info'

init({ plugins: [buildInfoPlugin] })
```

저장소의 `plugins/hello`가 완성된 예제예요. 페이지 정보를 보여 주고 `Runtime.evaluate`로 페이지 에이전트를 호출하며, npm 모듈과 단독 스크립트를 둘 다 빌드해요.

## 생명 주기

1. 플러그인이 추가되면 `agent` 도메인이 페이지 에이전트에 설치되고, 이어서 `setup(context)`가 한 번 실행돼요. 탭을 한 번도 열지 않아도요. 리스너, 커맨드, 설정은 여기서 등록하세요.
2. 탭이 처음 보일 때 `render(container, context)`가 한 번 실행돼요. 숨겨져도 패널은 마운트된 채로 남기 때문에 탭을 오가도 상태가 유지돼요. `render`가 없는 플러그인은 탭이 생기지 않아요.
3. 플러그인이 제거되거나, 같은 id의 다른 플러그인으로 교체되거나, 개발자 도구가 종료되면 render 정리 함수, setup 정리 함수 순서로 실행되고, 마지막으로 agent 도메인이 제거돼요.

`setup`과 `render`는 각각 정리 함수를 반환할 수 있어요. `setup`에서 던진 에러는 로그로 남고 플러그인은 그대로 추가돼요. `render`에서 던진 에러는 패널 내용을 에러 메시지로 바꿔요.

### 플러그인 필드

| 필드         | 설명                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| `id`         | 고유 id예요. 스토리지 네임스페이스와 탭 선택에 써요. 이미 있는 id로 추가하면 기존 플러그인을 교체해요. |
| `name`       | 탭과 Settings에 보이는 이름이에요.                                                                     |
| `order`      | 탭 순서예요. 작을수록 앞이에요. 기본 패널은 10(Console)~60(Info), Settings는 1000이에요. 기본값 100.   |
| `agent`      | 페이지 쪽 프로토콜 도메인이에요. API를 감싸는 것처럼 페이지에서 실행돼야 하는 코드에 써요.             |
| `setup`      | 플러그인이 추가될 때 한 번 실행돼요.                                                                   |
| `render`     | 탭이 처음 열릴 때 패널을 그려요.                                                                       |
| `apiVersion` | `definePlugin`이 채워 줘요. 호스트보다 새 계약으로 만든 플러그인은 거부돼요.                           |

## 플러그인 컨텍스트

`setup`과 `render`는 같은 `context`를 받아요.

| 멤버                          | 용도                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `session`                     | 페이지 에이전트와 연결된 프로토콜 세션이에요. `Runtime.evaluate` 같은 메서드나 직접 만든 도메인을 호출해요.                    |
| `events`                      | 모든 플러그인이 공유하는 이벤트 버스예요(`emit`, `on`).                                                                        |
| `commands`                    | 다른 플러그인이 호출할 수 있는 이름 붙은 동작이에요.                                                                           |
| `services`                    | 플러그인끼리 공유하는 오래 사는 객체예요.                                                                                      |
| `extensions`                  | 기여 목록이에요. 예를 들어 `settings.section`으로 Settings에 블록을 추가해요.                                                  |
| `storage`                     | 플러그인 전용 네임스페이스의 `localStorage`예요(`get`, `set`, `remove`). 시크릿 모드에서도 안전해요.                           |
| `plugins`                     | 실행 중에 플러그인을 나열하고, 불러오고, 제거하며, 자동 로드와 초기 훅을 관리해요. [API 레퍼런스](./api#plugins)를 참고하세요. |
| `ui`                          | 개발자 도구 창이에요. `root`(섀도 루트), `nonce`, `theme()`과 `onThemeChange`, `show`, `hide`, `setBadge` 등이 있어요.         |
| `hook(id)`                    | 프레임워크보다 먼저 hinano가 설치해 둔 초기 훅(예: `react`)이에요.                                                             |
| `id`, `version`, `apiVersion` | 플러그인의 id, hinano 버전, 호스트의 계약(contract) 버전이에요.                                                                |

## 스타일

UI는 섀도 루트 안에 있어서 페이지 스타일이 패널에 닿지 않고, 패널 스타일도 밖으로 새지 않아요. CSS는 `injectStyle`로 `context.ui.root`에 넣고, 엄격한 CSP에서도 동작하도록 nonce를 함께 넘기세요.

```ts
import { definePlugin, h, injectStyle } from '@hinano/plugin-kit'

export const clockPlugin = definePlugin({
  id: 'clock',
  name: 'Clock',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, '.clock { padding: 8px }', context.ui.nonce)
    const label = h('div', { className: 'clock' })
    container.append(label)
    const timer = setInterval(() => (label.textContent = new Date().toLocaleTimeString()), 1000)
    return () => {
      clearInterval(timer)
      removeStyle()
    }
  },
})
```

현재 테마에 맞추려면 `--hinano-*` CSS 변수(예: `--hinano-muted`, `--hinano-font-mono`)를 쓰세요.

## 페이지와 통신하기

- `evaluateValue(session, expression)`는 페이지에서 표현식을 평가하고 결과를 JSON으로 돌려줘요.
- `callInPage(session, fn, ...args)`는 외부 변수에 의존하지 않는 함수를 JSON 인자와 함께 페이지에서 실행해요.
- `context.session.send(method, params)`로 어떤 프로토콜 메서드든 직접 호출할 수 있어요.

`evaluateValue`와 `callInPage`는 소스 텍스트를 보내고, 페이지 에이전트가 이를 `eval`로 실행해요. 그래서 CSP에 `'unsafe-eval'`이 없는 페이지에서는 막혀요. `agent` 도메인에는 이런 제약이 없어요. 페이지에서 실행되는 평범한 코드이기 때문이에요. 엄격한 CSP에서도 동작해야 하거나, 호출을 기록하려고 API를 감싸는 것처럼 처음부터 실행돼야 하는 코드라면 `agent` 도메인을 정의하세요. `packages/agent`와 기본 플러그인들에 예시가 있어요.

패널이 요소 같은 페이지 객체를 들고 있고 그 객체의 프로토콜 `objectId`가 필요하다면, `@hinano/agent`의 `createObjectAccess()`를 쓰고 그 `domain`을 플러그인의 `agent`에 넣으세요. 코드를 평가하지 않고 에이전트의 객체 저장소에 바로 접근해요.

## 설정

플러그인 스토리지에 저장되는 간단한 필드로 Settings 패널에 섹션을 추가할 수 있어요.

```ts
setup(context) {
  return context.extensions.contribute('settings.section', {
    id: context.id,
    title: 'My plugin',
    fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
  })
}
```

값은 `context.storage.get('verbose', false)`로 읽어요. 직접 만든 UI가 필요하면 `fields` 대신, 또는 함께 `render(container)`를 넘기세요.

## 무거운 패널은 지연 로딩하기

플러그인 객체는 작게 두고, 패널 코드는 `lazy`와 `mountLazy`로 탭이 처음 열릴 때 불러오세요. `mountLazy`는 "Loading…"을 보여 주고, 실패하면 다시 시도 버튼을 띄워요.

```ts
import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'

const loadPanel = lazy(() => import('./panel'))

export const myTool = definePlugin({
  id: 'my-tool',
  name: 'My tool',
  render: (container, context) =>
    mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
})
```

## 스크립트로 배포하기

플러그인을 꼭 앱과 함께 번들할 필요는 없어요. 일반 스크립트에서 `registerPlugin`으로 등록할 수 있어요. hinano가 이미 실행 중이면 바로 추가되고, 아니면 hinano가 시작될 때까지 기다려요.

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
<script>
  Hinano.registerPlugin(
    Hinano.definePlugin({
      id: 'build-info',
      name: 'Build',
      render(container) {
        container.textContent = 'Commit abc123'
      },
    }),
  )
</script>
```

코드나 **Settings › Load script**에서 URL로 플러그인을 불러올 수도 있어요. 일반 스크립트는 `registerPlugin`을 호출해야 하고, ES 모듈은 플러그인을 `default`나 `plugin`으로 export해야 해요.

```ts
hinano.load('https://example.com/my-plugin.js')
hinano.load('https://example.com/my-plugin.mjs', { type: 'module' })
```

## 엄격한 CSP와 Trusted Types {#strict-csp-and-trusted-types}

hinano는 콘텐츠 보안 정책(CSP)이 엄격한 페이지에도 자주 들어가요. 몇 가지 규칙만 지키면 플러그인도 그런 페이지에서 동작해요.

- **nonce를 넘기세요.** `injectStyle`, `createFrame`, 그리고 직접 만드는 `<script>`에 `context.ui.nonce`를 주세요.
- **`style` 속성을 쓰지 마세요.** `h('div', { style })`은 문자열이든 객체든 CSSOM으로 스타일을 적용해서 CSP에 막히지 않아요. `setAttribute('style', …)`이나 HTML 문자열 안의 인라인 스타일은 피하세요.
- **섀도 루트 안에서 복사하세요.** `copyText(text, context.ui.root)`는 대체 수단으로 쓰는 textarea를 페이지 밖에 두지 않아요. 복사에 성공하면 `true`로 resolve돼요.
- **Trusted Types가 지키는 곳에는 감싸서 넣으세요.** `require-trusted-types-for 'script'`를 보내는 페이지에서는 `script.src`, 스크립트의 텍스트, `innerHTML`, `iframe.srcdoc`에 일반 문자열을 대입하면 예외가 나요. `trustedScriptUrl`, `trustedScript`, `trustedHtml`은 값을 hinano의 `hinano` 정책에 통과시키고, Trusted Types가 없는 브라우저에서는 값을 그대로 돌려줘요. 아무것도 걸러 내지 않으니 믿을 수 있는 값만 넘기세요.

```ts
import { trustedHtml, trustedScriptUrl } from '@hinano/plugin-kit'

const script = document.createElement('script')
script.src = trustedScriptUrl('https://cdn.example.com/widget.js')
if (context.ui.nonce) script.nonce = context.ui.nonce

const preview = document.createElement('iframe')
preview.srcdoc = trustedHtml('<!doctype html><p>Preview</p>')
```

`createFrame`은 같은 출처의 `about:blank` iframe을 만들어요. 서드파티 UI의 스타일, 포털, 이벤트 위임이 페이지와 hinano 양쪽에 섞이지 않게 해 주지만, 샌드박스는 아니에요. 프레임 안의 스크립트는 페이지에 접근할 수 있고, 페이지의 CSP도 그대로 적용돼요. `{ text }`로 넘기는 인라인 스크립트에는 nonce가 필요해요.

hinano 자체가 CSP에서 필요로 하는 것은 [보안과 격리](../guide/security#content-security-policy)를 참고하세요.

## 도우미 함수

`@hinano/plugin-kit`은 기본 패널들이 쓰는 작은 유틸리티도 export해요. 모두 트리 셰이킹돼요.

- DOM: `h`, `injectStyle`, `observeSize`
- 타이밍: `debounce`, `throttle`, `frameThrottle`, `sleep`
- 전역: `waitForGlobal`, `onGlobalAssigned`, `patchMethod`
- 데이터: `formatBytes`, `formatDuration`, `safeStringify`, `toPlain`, `createRingBuffer`
- 브라우저: `copyText`, `downloadText`, `createStorage`, `isMobile`, `isSafeUrl`
- 상태: `createEmitter`, `createState`, `createDisposables`
- 프레임: `createFrame`, `frameGlobals`. 공식 devtools 번들 같은 서드파티 UI를 별도의 iframe에서 실행할 때 써요.
- Trusted Types: `trustedScriptUrl`, `trustedHtml`, `trustedScript`

모든 export에 자세한 JSDoc이 있어서, 에디터에서 사용법과 예제를 바로 볼 수 있어요.
