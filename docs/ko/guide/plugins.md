# 추가 플러그인

hinano에는 많이 쓰는 프레임워크·라이브러리 연동과 몇 가지 도구가 함께 들어 있어요. 요청하기 전에는 불러오지 않으니 쓰지 않으면 비용도 없어요.

## 켜는 방법

스크립트 태그, 북마클릿, 번들러 플러그인으로 불러왔다면 아래 연동이 모두 이미 들어 있어요.

- **Settings에서:** **Settings › Integrations**를 열고 **Load**를 누르세요. **Load automatically**를 체크해 두면 같은 출처(origin)의 모든 페이지에서 불러와요.
- **스크립트 태그에서:** `data-plugins="react,tanstack-query"`
- **번들러 플러그인에서:** `hinano({ plugins: ['react'] })`
- **코드에서:** `Hinano.init().then((hinano) => hinano.load('react'))`

각 연동은 `dist/plugins/<id>.js`라는 별도 파일이고, 불러올 때 서브리소스 무결성(SRI)으로 검증해요.

[npm 패키지](./npm)를 쓴다면 플러그인 패키지를 설치해서 `init`에 넘기세요.

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/plugin-react'

init({ plugins: [reactPlugin] })
```

## 프레임워크·라이브러리 패널 {#framework-and-library-panels}

| id                | 패키지                           | 보여 주는 것                                                                      |
| ----------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| `react`           | `@hinano/plugin-react`           | 컴포넌트 트리, props, 훅, 프로파일러                                              |
| `vue`             | `@hinano/plugin-vue`             | 컴포넌트 트리와 상태, Pinia 스토어, 라우터                                        |
| `preact`          | `@hinano/plugin-preact`          | 컴포넌트 트리와 상태                                                              |
| `solid`           | `@hinano/plugin-solid`           | 오너 트리, 시그널, 스토어                                                         |
| `svelte`          | `@hinano/plugin-svelte`          | 컴포넌트 트리와 상태                                                              |
| `angular`         | `@hinano/plugin-angular`         | 컴포넌트 트리와 변경 감지                                                         |
| `redux`           | `@hinano/plugin-redux`           | 액션, 상태, diff, 타임 트래블. Zustand 등 Redux DevTools를 쓰는 라이브러리도 지원 |
| `tanstack-query`  | `@hinano/plugin-tanstack-query`  | `QueryClient`를 위한 공식 TanStack Query devtools                                 |
| `tanstack-router` | `@hinano/plugin-tanstack-router` | 라우트, 매치, 라우터 상태                                                         |
| `graphql`         | `@hinano/plugin-graphql`         | 어떤 클라이언트에서 보낸 GraphQL 요청이든, 그리고 Apollo 캐시                     |
| `three`           | `@hinano/plugin-three`           | three.js 씬, 오브젝트, 머티리얼, 렌더러 정보                                      |

React, Vue, Preact, Solid, Svelte, Redux, three.js는 프레임워크가 로드되기 전에 hinano가 설치하는 작은 훅에 의존해요. 패널이 앱을 찾지 못한다고 하면 hinano가 먼저 실행되는지 확인하세요. 스크립트 태그를 `<head>` 맨 위에 두거나 번들러 플러그인을 쓰면 돼요. 앱에 방해가 되는 훅은 **Settings › Early hooks**에서 끌 수 있고, 다음 새로고침부터 적용돼요.

TanStack Query와 Router는 공식 devtools가 쓰는 전역 변수(`window.__TANSTACK_QUERY_CLIENT__`, `window.__TSR_ROUTER__`)에 등록된 클라이언트와 라우터를 찾아요. npm으로 쓴다면 `tanstackQueryPlugin({ client })`, `tanstackRouterPlugin({ router })`처럼 직접 넘겨도 돼요.

React, TanStack Query, TanStack Router 패널은 공식 devtools UI를 iframe 안에서 돌리고, 인라인 스크립트로 시작해요. CSP가 인라인 스크립트를 허용하지 않는 페이지에서는 [nonce](./security#content-security-policy)가 필요해요.

## 도구

Chrome DevTools의 **More tools** 메뉴에 있는 도구들을 옮겨 왔어요.

| id           | 패키지                      | 하는 일                                                                                                           |
| ------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `sensors`    | `@hinano/plugin-sensors`    | 위치(도시 프리셋, 직접 입력한 좌표, 에러)와 기기 방향을 덮어써요. 페이지가 보는 시간대와 로캘도 보여 줘요.        |
| `rendering`  | `@hinano/plugin-rendering`  | 터치 표시, 레이아웃 이동 영역 강조, 요소 외곽선, `prefers-color-scheme`·`prefers-reduced-motion` 에뮬레이션.      |
| `animations` | `@hinano/plugin-animations` | CSS 애니메이션, 트랜지션, Web Animations를 목록으로 보여 주고 일시정지, 25%·10% 감속, 스크러빙, 다시 재생을 해요. |

참고할 점:

- **Sensors**에서 덮어쓴 값은 저장되어, 끄기 전까지 다음 로드 때도 다시 적용돼요. 위치 덮어쓰기를 켜거나 꺼도 페이지가 가진 `watchPosition` id는 그대로 유효해서, 진행 중인 watch는 바뀐 위치 소스로 계속 이어져요. 시간대와 로캘은 참고용으로 보여 주기만 하고 덮어쓸 수는 없어요. iOS에서 실제 방향 이벤트를 받으려면 HTTPS에서 권한 요청을 거쳐야 하는데, 패널에 그 버튼이 있어요.
- **Animations**에서 애니메이션 대상을 누르면 Elements 패널에서 해당 요소를 보여 줘요. 감속이나 전체 일시정지가 켜져 있는 동안에는 새로 시작하는 애니메이션에도 적용되도록 `Element.prototype.animate`를 감싸고, 정상 속도로 돌아오면 원래대로 돌려놔요.
- **Rendering** 설정은 저장돼서 다음에 열 때도 다시 적용돼요. 미디어 에뮬레이션은 같은 출처 스타일시트의 `@media` 규칙을 바꾸고 `matchMedia`를 패치하는 방식이라, 다른 출처 스타일시트나 shadow root 안의 스타일에는 적용되지 않아요. 레이아웃 시프트 영역은 Chromium에서만 보여요.
