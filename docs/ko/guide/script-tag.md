# 스크립트 태그 (CDN)

스크립트 태그용 빌드는 `hinano.js` 파일 하나라서 어떤 페이지에든 넣을 수 있어요. 앱보다 먼저 실행되도록 `<head>` 맨 앞에 두세요.

::: code-group

```html [jsDelivr]
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
```

```html [unpkg]
<script src="https://unpkg.com/@hinano/devtools@1/dist/hinano.js"></script>
```

:::

이게 전부예요. 페이지 로드가 끝나고 브라우저가 한가해지면 hinano가 시작되면서 런처 버튼이 나타나요.

::: tip 버전 범위를 써도 안전해요
`hinano.js`는 `hinano-ui.js`, 패널 파일, 플러그인을 자신이 있는 디렉터리에서 불러오고, 자신과 같은 빌드에서 만든 무결성 해시로 하나하나 검증해요. URL에 `@1` 같은 범위를 적으면 나머지 파일은 지금 실행 중인 `hinano.js`의 정확한 버전으로 요청해요. 그래서 그사이에 새 릴리스가 나와도 서로 다른 빌드가 섞이지 않아요.

`@1`은 항상 최신 1.x를 받아요. 프로덕션 사이트처럼 모든 방문자가 같은 빌드를 받아야 한다면 `@1.0.0`처럼 정확한 버전을 고정하세요. 경로 없는 패키지 URL(`https://cdn.jsdelivr.net/npm/@hinano/devtools`, `https://unpkg.com/@hinano/devtools`)도 쓸 수 있어요. 두 CDN 모두 이 주소로 `dist/hinano.js`를 내려 줘요.
:::

## 스크립트 속성

스크립트 태그에 `data-*` 속성을 달아 설정할 수 있어요.

| 속성                         | 효과                                                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-open="true"`           | 페이지가 한가해질 때까지 기다리지 않고 바로 UI를 불러와 창을 열어요.                                                                                             |
| `data-auto="false"`          | UI를 시작하지 않아요. 기록은 계속되고, 원할 때 `Hinano.init()`을 직접 호출하면 돼요. [필요할 때 시작하기](#start-on-demand)를 참고하세요.                        |
| `data-plugins="react,redux"` | UI가 시작되자마자 이 연동들을 불러와요. id는 [추가 플러그인](./plugins)에서 확인하세요.                                                                          |
| `data-theme="dark"`          | 기본 테마예요. `light`, `dark`, `system` 중 하나예요. Settings에서 테마를 고르기 전까지만 쓰이고, 고른 테마는 출처(origin)별로 저장돼서 그 뒤로는 항상 우선해요. |
| `data-hooks="false"`         | 프레임워크용 초기 훅(React DevTools 훅 등)을 전부 설치하지 않아요. 앱과 충돌할 때만 쓰세요. 훅 하나씩은 **Settings › Early hooks**에서 끌 수 있어요.             |
| `nonce="..."`                | hinano가 추가하는 모든 스크립트와 스타일에 이 값을 써요. nonce 기반 CSP에서도 동작해요.                                                                          |

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"
  data-plugins="react,tanstack-query"
  data-theme="dark"
></script>
```

## 필요할 때 시작하기 {#start-on-demand}

기록은 스크립트가 실행되자마자 시작되지만, UI는 필요할 때까지 미룰 수 있어요. 예를 들어 URL에 `?debug`가 있을 때만 띄우려면 이렇게 하세요.

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"
  data-auto="false"
></script>
<script>
  if (location.search.includes('debug')) Hinano.init({ defaultOpen: true })
</script>
```

에이전트는 처음부터 기록하고 있었으니까, `Hinano.init()` 이전의 로그와 요청도 그대로 보여요.

`data-auto="false"`를 쓰면 `data-open`, `data-theme`, `data-plugins` 속성은 적용되지 않아요. 자동 시작에만 쓰이는 속성이기 때문이에요. 대신 `Hinano.init()`에 `defaultOpen`과 `theme`을 넘기고, 연동은 인스턴스에서 불러오세요. `data-hooks`와 `nonce`는 스크립트가 실행될 때 바로 반영되니까 그대로 적용돼요.

```js
Hinano.init({ defaultOpen: true, theme: 'dark' }).then((hinano) => hinano.load('react'))
```

## `Hinano` 전역 객체 {#the-hinano-global}

스크립트가 공개하는 전역 변수는 `Hinano` 하나예요(내부 상태는 몇 개의 `__HINANO_*__` 키에 있어요).

| 멤버                            | 설명                                                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Hinano.init(options?)`         | UI를 시작하고 [인스턴스](../reference/api#hinanoinstance)를 resolve해요. 다시 호출하면 같은 인스턴스를 돌려주고 새 옵션은 무시해요. CSP 등으로 `hinano-ui.js`를 불러오지 못하면 reject되고, 다음 호출에서 다시 시도해요. |
| `Hinano.get()`                  | 실행 중인 인스턴스예요. UI가 시작되기 전에는 `undefined`예요.                                                                                                                                                            |
| `Hinano.destroy()`              | UI를 제거하고 플러그인 정리 함수를 실행해요. 기록은 계속되니까 다음 `init()`에서 그사이 일도 볼 수 있어요.                                                                                                               |
| `Hinano.definePlugin(plugin)`   | 플러그인을 선언해요. [플러그인 만들기](../reference/writing-plugins)를 참고하세요.                                                                                                                                       |
| `Hinano.registerPlugin(plugin)` | 실행 중인 개발자 도구에 플러그인을 추가하거나, 아직 시작 전이면 대기열에 넣어요.                                                                                                                                         |
| `Hinano.version`                | 불러온 번들의 버전이에요.                                                                                                                                                                                                |

`Hinano.init()`은 `defaults`를 빼고 npm 패키지의 `init`과 같은 [옵션](../reference/api#options)을 받아요. 기본 패널은 항상 들어가고, `plugins`는 그 뒤에 추가돼요.

```js
Hinano.init().then((hinano) => {
  hinano.load('react')
  hinano.show('console')
})
```

## 직접 호스팅하기

내 도메인에서 hinano를 제공하려면 `@hinano/devtools`의 `dist` 디렉터리 전체(`hinano.js`, `hinano-ui.js`, `plugins/`)를 복사하고, 스크립트 태그가 그 사본을 가리키게 하세요. 파일들은 한곳에 함께 있어야 하고 같은 릴리스에서 나온 것이어야 해요. 그렇지 않으면 무결성 검사에 실패해요. [번들러 플러그인](./bundlers)을 쓰면 이 작업을 대신해 줘요.
