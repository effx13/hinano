# 추가 플러그인

Hinano에는 많이 쓰는 프레임워크·라이브러리 연동과 도구 몇 가지가 포함돼 있습니다. 요청하기 전에는 불러오지 않으므로 쓰지 않는 연동에는 비용이 들지 않습니다.

## 켜는 방법

스크립트 태그, 북마클릿, 번들러 플러그인으로 불러왔다면 아래 연동이 모두 포함돼 있습니다.

- **Settings**: **Settings › Integrations**에서 **Load**를 누르세요. **Load automatically**를 체크하면 같은 origin의 모든 페이지에서 불러옵니다.
- **스크립트 태그**: `data-plugins="react,tanstack-query"`
- **번들러 플러그인**: `hinano({ plugins: ['react'] })`
- **코드**: `Hinano.init().then((hinano) => hinano.load('react'))`

각 연동은 `dist/plugins/<id>.js`라는 별도 파일이며, 불러올 때 SRI(Subresource Integrity)로 검증합니다.

[npm 패키지](./npm)에서는 플러그인을 하위 경로에서 import해 `init`에 넘기세요.

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/devtools/react'

init({ plugins: [reactPlugin] })
```

## 프레임워크·라이브러리 패널 {#framework-and-library-panels}

| id                | import 경로                        | 표시하는 정보                                                                                                                                                   |
| ----------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`           | `@hinano/devtools/react`           | 컴포넌트 트리, props, 훅, 프로파일러                                                                                                                            |
| `vue`             | `@hinano/devtools/vue`             | 컴포넌트 트리와 상태, Pinia 스토어, 라우터                                                                                                                      |
| `preact`          | `@hinano/devtools/preact`          | 컴포넌트 트리와 상태                                                                                                                                            |
| `solid`           | `@hinano/devtools/solid`           | owner 트리, 시그널, 스토어                                                                                                                                      |
| `svelte`          | `@hinano/devtools/svelte`          | 컴포넌트 트리와 상태                                                                                                                                            |
| `angular`         | `@hinano/devtools/angular`         | 컴포넌트 트리와 변경 감지                                                                                                                                       |
| `redux`           | `@hinano/devtools/redux`           | 액션, 상태, diff, 타임 트래블. Zustand 등 Redux DevTools를 쓰는 라이브러리도 지원                                                                               |
| `tanstack-query`  | `@hinano/devtools/tanstack-query`  | `QueryClient`에 연결한 공식 TanStack Query devtools                                                                                                             |
| `tanstack-router` | `@hinano/devtools/tanstack-router` | 라우트, 매치, 라우터 상태                                                                                                                                       |
| `graphql`         | `@hinano/devtools/graphql`         | 클라이언트 종류와 무관한 GraphQL 요청, Apollo 캐시                                                                                                              |
| `three`           | `@hinano/devtools/three`           | three.js 씬, 오브젝트, 머티리얼, 렌더러 정보                                                                                                                    |
| `react-hook-form` | `@hinano/devtools/react-hook-form` | 화면에 있는 React Hook Form 폼의 상태와 필드별 값, 오류, dirty·touched 여부를 보여 줍니다. 검증하거나 초기화할 수 있고, 필드를 페이지에서 찾아 볼 수 있습니다.  |
| `swr`             | `@hinano/devtools/swr`             | SWR 캐시 키의 상태, 데이터, 오류, 요청 기록을 보여 주고 키를 다시 검증하거나 삭제합니다.                                                                        |
| `tanstack-form`   | `@hinano/devtools/tanstack-form`   | 페이지의 모든 TanStack Form을 보여 줍니다. 값, 상태, 필드별 오류, 제출 기록을 확인하고 폼을 초기화하거나 강제로 제출할 수 있습니다. 개발 빌드에서만 동작합니다. |

React, Vue, Preact, Solid, Svelte, Redux, three.js 패널은 프레임워크가 로드되기 전에 Hinano가 설치하는 작은 훅에 의존합니다. 패널이 앱을 찾지 못하면 Hinano가 먼저 실행되는지 확인하세요. 스크립트 태그를 `<head>` 맨 앞에 두거나 번들러 플러그인을 쓰면 됩니다. 앱과 충돌하는 훅은 **Settings › Early hooks**에서 끌 수 있으며, 다음 새로고침부터 적용됩니다.

TanStack Query와 Router는 공식 devtools가 쓰는 전역 변수(`window.__TANSTACK_QUERY_CLIENT__`, `window.__TSR_ROUTER__`)에 등록된 클라이언트와 라우터를 찾습니다. npm 패키지에서는 `tanstackQueryPlugin({ client })`, `tanstackRouterPlugin({ router })`로 직접 넘겨도 됩니다.

React, TanStack Query, TanStack Router 패널은 공식 devtools UI를 iframe 안에서 실행하며 인라인 스크립트로 시작합니다. 따라서 CSP가 인라인 스크립트를 허용하지 않는 페이지에서는 [nonce](./security#content-security-policy)가 필요합니다.

React Hook Form은 앱이 읽는 `formState` 값만 계산하며, 패널이 이를 임의로 켜지 않습니다. 앱이 `isValid`를 읽지 않으면 "not tracked"로 표시되고, 앱이 읽지 않는 dirty 값은 기본값과 비교해 구합니다.
SWR 패널을 쓰려면 SWR 2가 필요하고, hinano가 SWR보다 먼저 실행되어야 합니다. 재검증은 마운트된 컴포넌트를 통해 이루어지므로, 어떤 컴포넌트도 가져오지 않는 키의 데이터는 바뀌지 않습니다. 요청 기록은 패널을 불러온 시점부터 남습니다.
TanStack Form v1은 개발 빌드에서만 폼 정보를 알려 주며, hinano가 첫 폼보다 먼저, 늦어도 몇 초 안에 로드되어야 합니다. TanStack Devtools가 먼저 연결될 수 있도록 첫 폼이 마운트되고 약 3초 뒤에 폼이 나타납니다. 강제로 제출해도 유효성 검사는 실행됩니다.

## 도구

Chrome DevTools의 **More tools** 메뉴에 있는 도구를 옮겨 온 것입니다.

| id                    | import 경로                            | 기능                                                                                                                                                                                                        |
| --------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sensors`             | `@hinano/devtools/sensors`             | 위치(도시 프리셋, 직접 입력한 좌표, 에러)와 기기 방향 오버라이드. 페이지에 보이는 시간대와 로캘 표시                                                                                                        |
| `rendering`           | `@hinano/devtools/rendering`           | 터치 표시, 레이아웃 시프트 영역 표시, 요소 외곽선, 인쇄 미디어·`prefers-color-scheme` 등 미디어 기능·시각 이상 에뮬레이션                                                                                   |
| `media`               | `@hinano/devtools/media`               | 모든 오디오·비디오 요소의 상태, 버퍼 구간, 드롭된 프레임, 이벤트, 오류 표시. 재생, 음소거, 탐색, 속도 조절                                                                                                  |
| `animations`          | `@hinano/devtools/animations`          | CSS 애니메이션, 트랜지션, Web Animations 목록. 일시정지, 25%·10% 속도, 스크러빙, 다시 재생, 키프레임 확인, 재생 시간·지연 편집                                                                              |
| `accessibility`       | `@hinano/devtools/accessibility`       | axe-core로 페이지의 WCAG 2.2 A/AA 및 모범 사례 문제를 검사하고, 문제가 있는 요소를 강조 표시하며, 제목 구조와 랜드마크, 접근 가능한 이름이 포함된 탭 순서를 보여 줍니다. 결과를 보고서로 복사할 수 있습니다 |
| `changes`             | `@hinano/devtools/changes`             | hinano에서 수정한 스타일, CSS 규칙, 속성, 텍스트, HTML, 스토리지를 확인하고 CSS로 복사하거나 되돌립니다                                                                                                     |
| `css-overview`        | `@hinano/devtools/css-overview`        | 페이지의 색상, 대비 문제, 글꼴, 효과 없는 선언, 미디어 쿼리를 한눈에 보여 줍니다. CSS 커버리지를 기록하고 쓰이지 않는 규칙을 복사할 수 있습니다.                                                            |
| `performance-monitor` | `@hinano/devtools/performance-monitor` | 프레임 속도, 메인 스레드 부하, JS 힙, DOM 요소 수, 요청, 레이아웃 이동을 실시간 그래프로 표시합니다. hinano를 닫아도 페이지에 남는 작은 그래프를 켤 수 있습니다.                                            |
| `prefetch`            | `@hinano/devtools/prefetch`            | 프리페치, 프리로드, 추측 규칙(speculation rules)의 크기와 사용 여부를 보여 주고, 페이지의 링크에 프리페치 상태별로 윤곽선을 그립니다.                                                                       |
| `recorder`            | `@hinano/devtools/recorder`            | 클릭, 입력, 키, 스크롤, 페이지 이동을 기록하고 재생합니다. Chrome Recorder JSON, Playwright 테스트, Puppeteer 스크립트로 내보낼 수 있습니다.                                                                |
| `request-conditions`  | `@hinano/devtools/request-conditions`  | 네트워크 속도 제한(Fast 4G부터 오프라인, 직접 설정)과 URL별 `fetch`·`XMLHttpRequest` 요청 차단, 속도 제한, 지연, 실패, 모의 응답                                                                            |
| `search`              | `@hinano/devtools/search`              | 페이지의 HTML, 스크립트, 스타일시트, 요청과 기록된 응답에서 텍스트 검색. 대소문자 구분과 정규식 지원                                                                                                        |
| `webaudio`            | `@hinano/devtools/webaudio`            | 오디오 컨텍스트의 상태, 시간, 지연을 보여 주고 재개하거나 일시 중단합니다. 소리가 나지 않는 이유, 노드 그래프와 실시간 파라미터 값, 출력 레벨도 확인할 수 있습니다.                                         |

참고 사항:

- **Sensors**: 오버라이드는 저장되어, 끄기 전까지 다음 로드에서도 다시 적용됩니다. 위치 오버라이드를 켜거나 꺼도 페이지가 가진 `watchPosition` id는 유효하며, 진행 중인 watch는 바뀐 위치 소스로 이어집니다. 시간대와 로캘은 표시만 될 뿐 오버라이드할 수 없습니다. iOS에서 실제 방향 이벤트를 받으려면 HTTPS에서 권한을 요청해야 하는데, 패널에 권한 요청 버튼이 있습니다.
- **Animations**: 애니메이션의 대상을 누르면 Elements 패널에서 해당 요소가 열립니다. 속도 조절이나 전체 일시정지가 켜져 있는 동안에는 새로 시작하는 애니메이션에도 적용되도록 `Element.prototype.animate`를 패치하고, 정상 속도로 돌아오면 복원합니다.
- **Media**: 플러그인을 불러온 시점부터 이벤트를 기록합니다. `new Audio()`처럼 페이지에 없는 플레이어는 페이지가 `play()`를 호출하면 목록에 나타납니다. 이를 위해 `HTMLMediaElement.prototype.play`를 패치하고, MediaSource 플레이어를 추적하기 위해 `URL.createObjectURL`, `addSourceBuffer`, `changeType`도 패치하며, 플러그인을 제거하면 모두 복원합니다. iframe 안의 플레이어는 표시하지 않으며, 코덱은 MediaSource 플레이어에서만 표시되고 비트레이트는 추정값이며 브라우저가 지원해야 합니다.
- **Rendering**: 설정은 저장되어 다음 로드에서 다시 적용됩니다. 미디어 에뮬레이션은 같은 origin 스타일시트의 `@media` 규칙을 수정하고 `matchMedia`를 패치하는 방식이라, 다른 origin의 스타일시트와 shadow root 안의 스타일에는 적용되지 않습니다. 시각 이상 에뮬레이션은 hinano를 포함한 화면 전체에 적용됩니다. 레이아웃 시프트 영역은 Chromium에서만 표시됩니다.
- **Request conditions**는 페이지가 호출한 `fetch`와 비동기 `XMLHttpRequest`에만 적용됩니다. 페이지 이동, HTML이나 CSS가 불러오는 이미지·스크립트·스타일시트, 워커와 서비스 워커 내부의 요청, WebSocket, EventSource, `sendBeacon`에는 적용되지 않습니다. 차단하거나 모의 응답을 보낸 요청은 Network 패널에 응답 본문 없이 표시됩니다.
- **Performance monitor**: 메인 스레드 부하는 Chromium에서 50ms가 넘는 작업을 집계한 값입니다. Safari와 Firefox는 이 정보를 제공하지 않으므로 지연된 타이머로 추정합니다. JS 힙과 레이아웃 이동은 Chromium에서만 지원합니다.
- **Accessibility** 패널은 최상위 문서와 열린 섀도 루트를 검사하며, iframe과 닫힌 섀도 루트의 내부는 검사하지 않습니다. 검사는 메인 스레드에서 실행되므로 큰 페이지는 잠시 멈출 수 있습니다. 자동 검사로는 접근성 문제의 일부만 찾을 수 있습니다.
- **Changes** 패널은 로드된 뒤에 수정한 내용만 표시하므로, 모두 기록하려면 시작할 때부터 켜 두어야 합니다. 페이지가 직접 바꾼 내용과 쿠키, IndexedDB, Cache Storage 수정은 표시하지 않으며, 새로고침하면 목록이 비워집니다.
- **CSS overview**는 CORS 없이 제공되는 교차 출처 스타일시트를 읽지 못하며, 이미지 위의 글자처럼 배경을 알 수 없는 경우에는 대비를 검사하지 않습니다. 커버리지는 페이지에 `a`가 있으면 `a:hover`도 쓰인 것으로 보고, `@container` 조건은 평가하지 않으며, 파싱된 규칙을 기준으로 크기를 재므로 파일 크기와 다릅니다. JavaScript 커버리지는 페이지 안에서 측정할 수 없습니다.
- **Prefetch** 패널은 브라우저가 공개하는 정보만 표시합니다. 다른 출처의 크기를 보려면 `Timing-Allow-Origin`이 필요하고, `Speculation-Rules` 헤더로 보낸 규칙은 볼 수 없으며, Safari는 `rel=prefetch`를 무시합니다. 전체 페이지 이동 후의 사용 여부를 확인하려면 이동한 페이지에서도 플러그인이 로드되어야 하므로 **Load automatically**를 켜 주십시오.
- **Recorder**는 비밀번호, 일회용 코드, 카드 입력란의 값을 기록하지 않으며 재생할 때 입력을 요청합니다. 페이지를 다시 불러온 뒤에도 이어서 기록하거나 재생하려면 페이지와 함께 로드되어야 하므로 **Load automatically**를 켜 주세요. 재생 이벤트는 스크립트가 만들기 때문에 파일 선택, 권한 요청 응답, 팝업 열기, `:hover`는 동작하지 않습니다. 프레임, 드래그, 길게 누르기는 기록하지 않습니다.
- **Search**: 다른 출처의 파일 중 CORS가 허용되지 않은 파일은 검색하지 못하며, 검색하지 못한 파일 목록에 표시됩니다. 응답 본문은 Network 패널이 기록한 `fetch`와 `XMLHttpRequest` 요청만 검색합니다. Shadow root와 소스 맵은 검색하지 않습니다. 검색어에 `file:이름`을 넣으면 해당 이름의 파일만 검색하고, `-file:이름`을 넣으면 제외합니다.
- **WebAudio**는 로드된 시점부터 컨텍스트와 노드를 추적하므로 자동으로 로드하거나 `data-plugins`에 지정하십시오. 그 전에 만든 컨텍스트는 다음에 노드를 만들거나 연결하거나 재개할 때 나타나며, 이전 노드와 연결은 보이지 않습니다. 로드되어 있는 동안 Web Audio 생성자와 메서드를 감싸며, iOS 14.5 이상이 필요합니다.
