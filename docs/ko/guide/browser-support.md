# 브라우저 지원

hinano는 실제로 디버깅하는 브라우저를 기준으로 만들어요. 최신 휴대폰은 물론이고 QA에서 가끔 나오는 오래된 기기도 포함해요. 불러오는 모든 파일은 Chrome 80, Safari 13, Firefox 78에 맞춰 ES2019로 컴파일해요. 폴리필은 넣지 않아요. 폴리필을 넣으면 디버깅하려는 페이지가 바뀌기 때문이에요.

## 최소 버전 {#minimum-versions}

| 브라우저                                                   | 최소        | 레이아웃이 온전한 버전 |
| ---------------------------------------------------------- | ----------- | ---------------------- |
| Chrome, Edge, Android WebView, Chromium 기반 인앱 브라우저 | 80          | 84                     |
| Safari, iOS Safari, `WKWebView`, iOS의 모든 브라우저       | 13 (iOS 13) | 14.1 (iOS 14.5)        |
| Firefox, Android용 Firefox                                 | 78          | 78                     |
| Samsung Internet                                           | 13.0        | 14.0                   |

iOS에서는 모든 브라우저와 인앱 브라우저가 시스템 WebKit을 써요. 그래서 앱 버전이 아니라 iOS 버전을 확인하세요. Samsung Internet을 비롯한 Chromium 계열 브라우저는 기반이 된 Chromium 버전과 같게 동작해요. Internet Explorer와 EdgeHTML 기반의 구형 Edge는 지원하지 않아요.

이 숫자가 정해진 이유는 다음과 같아요.

- **문법.** 파일은 ES2019 문법과 `import()`를 써요. 이것만으로 Chrome 66, Safari 11.1, Firefox 67이 필요해요.
- **Safari 13**은 Pointer Events와 `String.prototype.matchAll`을 지원하는 첫 Safari예요. 런처와 모든 드래그 핸들이 Pointer Events를 써요.
- **Chrome 80과 Firefox 78**은 빌드 타깃이에요. 그보다 낮은 버전은 테스트하지 않아요.
- **레이아웃.** 최소 버전과 두 번째 열 사이의 브라우저에는 flexbox `gap`이 없어요. 툴바와 목록의 간격이 좁아 보이지만 기능은 모두 동작해요.

최신 브라우저에서 더 나아지는 부분도 있어요. 할 수 있는 일은 같아요.

| 항목                                                     | Chrome | Safari | Firefox |
| -------------------------------------------------------- | ------ | ------ | ------- |
| `<style>` 요소 없이 스타일 추가(아래 설명)               | 80     | 16.4   | 101     |
| Elements와 Network의 선택 영역 색(`color-mix()`)         | 111    | 16.2   | 113     |
| 너비에 맞춰 바뀌는 Info 패널(container query)            | 105    | 16     | 110     |
| 패널을 스크롤해도 페이지는 그대로(`overscroll-behavior`) | 80     | 16     | 78      |

constructable stylesheet가 없는 브라우저에서는 shadow root 안에 `<style>` 요소를 대신 넣어요. CSP(Content Security Policy)가 `style-src`를 제한하는 페이지라면 이 요소에 [nonce](./security#content-security-policy)가 필요해요.

일부 선택 패널은 조금 더 높은 버전이 필요해요.

| 패널                                   | Chrome | Safari | Firefox |
| -------------------------------------- | ------ | ------ | ------- |
| React, TanStack Query, TanStack Router | 86     | 14     | 78      |
| Animations                             | 84     | 14     | 78      |

React와 TanStack 패널은 각 프로젝트의 공식 devtools UI를 실행하므로 그쪽의 브라우저 지원 범위를 따라요. Animations는 브라우저에 `document.getAnimations()`가 없으면 패널에서 알려 줘요.

## 최소 버전보다 낮으면 {#below-the-minimum}

실행할 수 없는 브라우저에서도 hinano는 페이지를 망가뜨리지 않아요. 브라우저가 얼마나 오래됐는지에 따라 결과가 달라요.

- **ES2019를 해석하지 못하는 경우**(Chrome 66, Safari 11.1, Firefox 58 미만): `hinano.js`가 콘솔에 문법 에러 하나를 남기고 전혀 실행되지 않아요.
- **`globalThis`가 없는 경우**(Chrome 71, Safari 12.1, Firefox 65 미만): `hinano.js`가 첫 문장에서 `ReferenceError`로 멈춰요. `console`이나 `fetch` 등을 감싸기 전이에요.
- **그보다는 새롭지만 최소 버전 미만인 경우:** `hinano.js`는 실행되고 기록도 하지만 UI는 지원하지 않아요. 브라우저에 따라 UI를 불러오지 못해 `[hinano]` 에러가 찍히거나, 런처가 보여도 눌리지 않아요(iOS 12).

어느 경우든 페이지는 그대로 동작해요. 앞의 두 경우에는 전역 변수, 스타일, 감싼 API 중 어느 것도 남지 않아요.

레거시 빌드는 제공하지 않아요. 문법을 낮추는 비용은 작아요. 하지만 그렇게 해서 닿는 브라우저에는 UI에 필요한 Pointer Events 같은 API도 없고, 이를 채워 넣으려면 페이지의 전역을 바꿔야 해요. hinano가 하지 않기로 한 일이에요. 최소 버전 미만의 기기는 원격 디버깅을 쓰세요.

## 플랫폼별 기능 {#features-by-platform}

여기에 없는 기능은 지원하는 모든 브라우저에서 똑같이 동작해요. Console, Elements, Sources, Settings, 그리고 `fetch`, `XMLHttpRequest`, `sendBeacon`, WebSocket, EventSource와 브라우저가 직접 불러오는 리소스의 Network 기록이 해당해요.

숫자는 그 기능이 처음 들어간 버전이에요. "Chromium"은 Chrome, Edge, Android WebView, Samsung Internet을, "Safari"는 iOS Safari와 `WKWebView`를 포함해요.

| 기능                                      | Chromium | Safari  | Firefox |
| ----------------------------------------- | -------- | ------- | ------- |
| **Resources**                             |          |         |         |
| 로컬·세션 스토리지, 쿠키                  | 지원     | 지원    | 지원    |
| IndexedDB 데이터베이스 목록               | 지원     | 14      | 126     |
| Cache Storage, 서비스 워커                | HTTPS    | HTTPS   | HTTPS   |
| 저장 공간 사용량과 한도                   | 지원     | 17      | 지원    |
| **Performance**                           |          |         |         |
| TTFB                                      | 지원     | 15      | 지원    |
| FCP                                       | 지원     | 14.1    | 84      |
| LCP                                       | 지원     | 26.2    | 122     |
| INP                                       | 96       | 26.2    | 144     |
| CLS                                       | 지원     | 미지원  | 미지원  |
| Long task                                 | 지원     | 미지원  | 미지원  |
| JS 힙 크기                                | 지원     | 미지원  | 미지원  |
| **Issues**                                |          |         |         |
| CSP 위반, 로드 실패, 혼합 콘텐츠          | 지원     | 지원    | 지원    |
| 지원 중단 API와 브라우저 개입             | 지원     | 미지원  | 미지원  |
| **Info**                                  |          |         |         |
| 메모리, 기기 메모리, 연결 종류            | 지원     | 미지원  | 미지원  |
| **Sensors**                               |          |         |         |
| 위치와 방향 재정의                        | 지원     | 지원    | 지원    |
| 실제 방향 센서 값                         | 지원     | 탭한 뒤 | 지원    |
| **Rendering**                             |          |         |         |
| 터치 표시, 외곽선, 미디어 기능 에뮬레이션 | 지원     | 지원    | 지원    |
| 레이아웃 시프트 영역                      | 지원     | 미지원  | 미지원  |

참고:

- 쿠키는 `document.cookie`로 읽어요. 그래서 `HttpOnly` 쿠키는 어느 브라우저에서도 보이지 않아요.
- Cache Storage와 서비스 워커는 HTTPS 페이지와 `localhost`에만 있어요. 서비스 워커를 꺼 둔 WebView도 있어요.
- iOS는 페이지가 권한을 요청한 뒤에만 실제 방향·모션 이벤트를 보내요. 권한 요청에는 탭과 HTTPS가 필요해요. Sensors 패널에 이 버튼이 있어요. 재정의는 권한 없이도 동작해요.
- 브라우저가 알려 주지 않는 지표는 0으로 표시하지 않고, 숨기거나 지원하지 않는다고 표시해요.

## 모듈 형식 {#module-formats}

| 패키지                                                                        | 제공 형식                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| `@hinano/devtools`                                                            | 번들러용 ES 모듈, 스크립트 태그용 파일(`dist/hinano.js`) |
| `@hinano/plugin-*`                                                            | ES 모듈. 선택 패널은 스크립트 태그용 파일도 포함         |
| `@hinano/react`, `vue`, `svelte`, `solid`, `preact`                           | ES 모듈                                                  |
| `@hinano/plugin-kit`, `core`, `agent`, `protocol`, `hooks`, `ui`, `inspector` | ES 모듈                                                  |
| `@hinano/bundler-plugin`                                                      | ES 모듈과 CommonJS. Node 18 이상                         |

브라우저용 패키지는 ES 모듈만 제공해요. 번들러에서 `import`로 불러오세요. CommonJS 도구에서는 ES 모듈을 동기로 불러오는 Node 20.19+, 22.12+에서 `require()`로도 쓸 수 있어요. 브라우저에서 실행되는 패키지이므로, 서버 렌더링을 하는 앱에서는 클라이언트에서만 실행되는 코드에서 `@hinano/devtools`를 import하거나 [프레임워크 컴포넌트](./frameworks), [번들러 플러그인](./bundlers)을 쓰세요.

`@hinano/bundler-plugin`은 Node에서 실행되고 두 종류의 설정 파일을 모두 지원해요. `vite.config.ts`나 `next.config.mjs`에서는 `import`로, `webpack.config.js`나 `next.config.js`에서는 `require()`로 불러오세요.

스크립트 태그용 파일은 모듈이 아닌 일반 스크립트예요. `type="module"`이 필요 없고, 전역 변수는 `Hinano` 하나만 만들어요.
