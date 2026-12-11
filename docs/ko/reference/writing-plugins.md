# 플러그인 만들기

Console과 Network를 포함해 Hinano의 모든 패널은 플러그인입니다. 직접 만드는 플러그인도 같은 API를 쓰며, 이 API는 `@hinano/plugin-kit`에서 제공합니다.

```sh
npm install -D @hinano/plugin-kit
```

## 첫 플러그인

플러그인은 `id`와 `name`, 그리고 탭이 있는 경우 `render` 함수로 구성된 객체입니다. `definePlugin`으로 감싸면 계약(contract) 버전이 기록됩니다.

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

이렇게 만든 플러그인을 `init`에 넘겨 추가하세요.

```ts
import { init } from '@hinano/devtools'
import { buildInfoPlugin } from './build-info'

init({ plugins: [buildInfoPlugin] })
```

완성된 예제는 저장소의 `plugins/hello`에 있습니다. 페이지 정보를 렌더링하고 `Runtime.evaluate`로 페이지 에이전트를 호출하며, npm 모듈과 단독 스크립트를 모두 빌드합니다.

## 생명 주기

1. 플러그인이 추가되면 `agent` 도메인이 페이지 에이전트에 설치되고, 이어서 `setup(context)`가 한 번 실행됩니다. 탭을 열지 않아도 실행되므로 리스너, 커맨드, 설정은 여기서 등록하세요.
2. 탭이 처음 표시될 때 `render(container, context)`가 한 번 실행됩니다. 패널은 숨겨져도 마운트된 상태로 남으므로 탭을 전환해도 상태가 유지됩니다. `render`가 없는 플러그인에는 탭이 없습니다.
3. 플러그인이 제거되거나, 같은 id의 다른 플러그인으로 교체되거나, 개발자 도구가 종료되면 render 정리 함수, setup 정리 함수 순서로 실행되고 마지막으로 agent 도메인이 제거됩니다.

`setup`과 `render`는 각각 정리 함수를 반환할 수 있습니다. `setup`에서 에러를 던지면 로그로 남을 뿐 플러그인은 그대로 추가되고, `render`에서 에러를 던지면 패널 대신 에러 메시지가 표시됩니다.

### 플러그인 필드

| 필드         | 설명                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `id`         | 고유 id이며 스토리지 네임스페이스와 탭 선택에 쓰입니다. 이미 로드된 id로 추가하면 기존 플러그인을 교체합니다. |
| `name`       | 탭과 Settings에 표시되는 이름입니다.                                                                          |
| `order`      | 탭 위치이며 작을수록 앞에 옵니다. 기본 패널은 10(Console)~60(Info), Settings는 1000이고 기본값은 100입니다.   |
| `agent`      | 페이지 쪽 프로토콜 도메인입니다. API 패치처럼 페이지에서 실행해야 하는 코드에 씁니다.                         |
| `setup`      | 플러그인이 추가될 때 한 번 실행됩니다.                                                                        |
| `render`     | 탭이 처음 열릴 때 패널을 렌더링합니다.                                                                        |
| `apiVersion` | `definePlugin`이 설정합니다. 호스트는 더 새로운 계약으로 만든 플러그인을 거부합니다.                          |

## 플러그인 컨텍스트

`setup`과 `render`는 같은 `context`를 받습니다.

| 멤버                          | 용도                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| `session`                     | 페이지 에이전트와 연결된 프로토콜 세션. `Runtime.evaluate` 등의 메서드나 직접 정의한 도메인 호출         |
| `events`                      | 모든 플러그인이 공유하는 이벤트 버스(`emit`, `on`)                                                       |
| `commands`                    | 다른 플러그인이 호출할 수 있는, 이름이 있는 동작                                                         |
| `services`                    | 플러그인 사이에 공유하는 수명이 긴 객체                                                                  |
| `extensions`                  | 기여(contribution) 목록. 예: Settings에 블록을 추가하는 `settings.section`                               |
| `storage`                     | 플러그인별 네임스페이스가 적용된 `localStorage`(`get`, `set`, `remove`). 시크릿 모드에서도 안전          |
| `plugins`                     | 실행 중 플러그인 목록 조회, 로드, 제거와 자동 로드·초기 훅 관리. [API 레퍼런스](./api#plugins) 참고      |
| `ui`                          | 개발자 도구 창. `root`(shadow root), `nonce`, `theme()`과 `onThemeChange`, `show`, `hide`, `setBadge` 등 |
| `hook(id)`                    | `react` 같은 프레임워크용 초기 훅. 프레임워크가 로드되기 전에 Hinano가 설치한 경우에만 존재              |
| `id`, `version`, `apiVersion` | 플러그인의 id, Hinano 버전, 호스트의 계약 버전                                                           |

## 스타일

UI는 shadow root 안에 있으므로 페이지의 스타일은 패널에 적용되지 않고 패널의 스타일도 밖으로 새지 않습니다. CSS는 `injectStyle`로 `context.ui.root`에 넣고, 엄격한 CSP에서도 동작하도록 nonce를 함께 넘기세요.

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

- `evaluateValue(session, expression)`는 페이지에서 표현식을 평가하고 결과를 JSON으로 반환합니다.
- `callInPage(session, fn, ...args)`는 외부 변수를 참조하지 않는 함수를 JSON 인자와 함께 페이지에서 실행합니다.
- `context.session.send(method, params)`는 프로토콜 메서드를 직접 호출합니다.

`evaluateValue`와 `callInPage`는 소스 텍스트를 보내고 페이지 에이전트가 이를 `eval`로 실행하는 방식이라, CSP에 `'unsafe-eval'`이 없는 페이지에서는 차단됩니다. 반면 `agent` 도메인은 페이지에서 실행되는 일반 코드이므로 이 제약이 없습니다. 엄격한 CSP에서 동작해야 하는 코드나, 호출을 기록하려고 API를 패치하는 경우처럼 처음부터 실행해야 하는 코드는 `agent` 도메인으로 정의하세요. 예시는 `packages/agent`와 기본 플러그인에서 볼 수 있습니다.

패널이 요소 같은 페이지 객체를 참조하고 있고 그 객체의 프로토콜 `objectId`가 필요하다면, `@hinano/plugin-kit/agent`의 `createObjectAccess()`를 쓰고 그 `domain`을 플러그인의 `agent`에 추가하세요. 이렇게 하면 코드를 평가하지 않고 에이전트의 객체 저장소에 직접 접근합니다.

## 설정

Settings 패널에 섹션을 추가할 수 있으며, 필드 값은 플러그인의 스토리지에 저장됩니다.

```ts
setup(context) {
  return context.extensions.contribute('settings.section', {
    id: context.id,
    title: 'My plugin',
    fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
  })
}
```

값은 `context.storage.get('verbose', false)`로 읽습니다. 커스텀 UI가 필요하면 `fields` 대신, 또는 `fields`와 함께 `render(container)`를 넘기세요.

## 무거운 패널은 지연 로딩하기

플러그인 객체는 작게 유지하고, 패널 코드는 `lazy`와 `mountLazy`로 탭이 처음 열릴 때 불러오세요. `mountLazy`를 쓰면 로딩 중에는 "Loading…"이, 실패하면 재시도 버튼이 표시됩니다.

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

플러그인을 앱과 함께 번들하지 않고 일반 스크립트에서 `registerPlugin`으로 등록해도 됩니다. Hinano가 실행 중이면 즉시 추가되고, 아니면 Hinano가 시작될 때까지 대기합니다.

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"></script>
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

코드나 **Settings › Load script**에서 URL로 플러그인을 불러올 수도 있습니다. 일반 스크립트는 `registerPlugin`을 호출해야 하고, ES 모듈은 플러그인을 `default`나 `plugin`으로 export해야 합니다.

```ts
hinano.load('https://example.com/my-plugin.js')
hinano.load('https://example.com/my-plugin.mjs', { type: 'module' })
```

## 엄격한 CSP와 Trusted Types {#strict-csp-and-trusted-types}

Hinano는 CSP(Content Security Policy)가 엄격한 페이지에 로드되는 경우가 많습니다. 플러그인도 아래 규칙을 지키면 그런 페이지에서 동작합니다.

- **nonce 전달**: `injectStyle`, `createFrame`과 직접 만드는 `<script>`에 `context.ui.nonce`를 전달하세요.
- **`style` 속성 금지**: `h('div', { style })`은 문자열과 객체 스타일을 모두 CSSOM으로 적용하므로 CSP에 차단되지 않습니다. `setAttribute('style', …)`과 HTML 문자열 안의 인라인 스타일은 피하세요.
- **shadow root 안에서 복사**: `copyText(text, context.ui.root)`를 쓰면 폴백용 textarea가 페이지에 추가되지 않습니다. 복사에 성공하면 `true`로 resolve됩니다.
- **Trusted Types 대상은 감싸서 대입**: `require-trusted-types-for 'script'`를 보내는 페이지에서는 `script.src`, 스크립트의 텍스트, `innerHTML`, `iframe.srcdoc`에 일반 문자열을 대입하면 예외가 발생합니다. `trustedScriptUrl`, `trustedScript`, `trustedHtml`은 값을 Hinano의 `hinano` 정책에 통과시키고, Trusted Types가 없는 환경에서는 값을 그대로 반환합니다. 값을 검사하거나 걸러 내지 않으므로 신뢰할 수 있는 값만 넘기세요.

```ts
import { trustedHtml, trustedScriptUrl } from '@hinano/plugin-kit'

const script = document.createElement('script')
script.src = trustedScriptUrl('https://cdn.example.com/widget.js')
if (context.ui.nonce) script.nonce = context.ui.nonce

const preview = document.createElement('iframe')
preview.srcdoc = trustedHtml('<!doctype html><p>Preview</p>')
```

`createFrame`은 같은 origin의 `about:blank` iframe을 만듭니다. 서드파티 UI의 스타일, 포털, 이벤트 위임을 페이지와 Hinano 양쪽에서 분리해 주지만 샌드박스는 아닙니다. 프레임 안의 스크립트는 페이지에 접근할 수 있고 페이지의 CSP도 그대로 적용됩니다. `{ text }`로 넘기는 인라인 스크립트에는 nonce가 필요합니다.

Hinano 자체에 필요한 CSP 설정은 [보안과 격리](../guide/security#content-security-policy)를 참고하세요.

## 헬퍼 함수

`@hinano/plugin-kit`은 기본 패널이 쓰는 작은 유틸리티도 export하며, 모두 트리 셰이킹이 가능합니다.

- DOM: `h`, `injectStyle`, `observeSize`
- 타이밍: `debounce`, `throttle`, `frameThrottle`, `sleep`
- 전역: `waitForGlobal`, `onGlobalAssigned`, `patchMethod`
- 데이터: `formatBytes`, `formatDuration`, `safeStringify`, `toPlain`, `createRingBuffer`
- 브라우저: `copyText`, `downloadText`, `createStorage`, `isMobile`, `isSafeUrl`
- 상태: `createEmitter`, `createState`, `createDisposables`
- 프레임: `createFrame`, `frameGlobals`(공식 devtools 번들 같은 서드파티 UI를 별도 iframe에서 실행할 때 사용)
- Trusted Types: `trustedScriptUrl`, `trustedHtml`, `trustedScript`

모든 export에 JSDoc이 자세히 작성돼 있어 에디터에서 사용법과 예제를 확인할 수 있습니다.

## Hinano에 플러그인 추가하기

다른 사람에게도 쓸모 있는 플러그인이라면 `plugins/` 아래에 추가하는 PR을 보내 주세요. 요건은 [기여하기](../guide/contributing#in-tree-plugins)에 있습니다.
