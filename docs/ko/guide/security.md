# 보안과 격리

hinano는 다른 사람의 페이지 안에서 동작해요. 그래서 페이지에 되도록 영향을 주지 않고, 예상한 파일만 불러오도록 만들었어요. 이 문서에서는 hinano가 건드리지 않는 것과 바꾸는 것, 그리고 콘텐츠 보안 정책(CSP)에서 필요한 것을 설명해요.

## 페이지를 건드리지 않아요

- **섀도 루트.** UI 전체가 `<hinano-devtools>` 요소 하나의 섀도 루트 안에 있어요. 모든 요소를 겨냥하는 규칙을 포함해 페이지 CSS가 UI를 바꿀 수 없고, UI 스타일도 페이지로 새지 않아요.
- **`<body>` 바깥.** 호스트 요소는 기본적으로 `<html>`에 붙어요. 그래서 페이지를 이동할 때 body를 통째로 바꾸는 앱(Turbo, htmx, pjax)이나 body에 `transform`을 건 페이지에서도 개발자 도구가 움직이거나 사라지지 않아요.
- **이벤트가 밖으로 버블링되지 않아요.** 개발자 도구에서 생긴 포인터, 마우스, 터치, 휠, 키보드, 클립보드, 포커스 이벤트는 호스트 요소에서 멈춰요. 그래서 페이지가 보통 방식으로 등록한 리스너에는 패널을 누른 게 전달되지 않아요. 다만 버블 단계에서만 막아요. `window`나 `document`에 캡처 단계로 등록한 리스너는 이벤트가 hinano에 닿기 전에 먼저 실행되니까, 호스트 요소를 타깃으로 한 이벤트를 그대로 받아요.
- **공개 전역 변수는 하나예요.** 스크립트 태그 빌드는 `Hinano`만 공개하고, 내부 상태는 몇 개의 `__HINANO_*__` 키에 두어요. 프레임워크용 초기 훅은 `__REACT_DEVTOOLS_GLOBAL_HOOK__`처럼 프레임워크가 찾는 전역 변수도 정의해요. 브라우저 확장 프로그램이 이미 정의해 뒀다면 그대로 둬요.

전용 E2E 테스트(`examples/isolation`)가 공격적인 전역 CSS, 오른쪽에서 왼쪽으로 쓰는(RTL) 문서, 프로토타입 오염, body 교체가 있는 페이지에 hinano를 넣고, 양쪽이 모두 제대로 동작하는지 확인해요.

## 바꾸는 것

페이지가 하는 일을 기록하려면 페이지가 호출하는 API를 감싸야 해요. 감싼 함수는 모두 원본을 호출하고, `name`, `length`, `toString()`이 원본과 같게 보이며, 필요 없어지면 원래대로 돌려놔요.

| 대상                                                                          | 시점                                                       |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `console` 메서드, `fetch`, `navigator.sendBeacon`, `history.pushState`        | hinano가 실행된 순간부터                                   |
| `XMLHttpRequest.prototype.open`, `send`, `setRequestHeader`                   | hinano가 실행된 순간부터                                   |
| `WebSocket`·`EventSource` 생성자와 `WebSocket.prototype.send`                 | hinano가 실행된 순간부터                                   |
| `Storage.prototype.setItem`, `removeItem`, `clear`                            | Resources 패널이 스토리지를 지켜보는 동안                  |
| `Element.prototype.animate`                                                   | Animations 패널이 전체 애니메이션을 감속하거나 멈춘 동안   |
| `navigator.geolocation`의 `getCurrentPosition`, `watchPosition`, `clearWatch` | Sensors에서 위치를 처음 덮어쓴 때부터 플러그인을 뺄 때까지 |
| `matchMedia`와 같은 출처 스타일시트의 `@media` 규칙                           | Rendering 패널이 미디어 기능을 에뮬레이션하는 동안         |

즉, hinano는 내장 프로토타입 몇 개를 실제로 패치해요. `Object.prototype`, `Array.prototype`, `Function.prototype`은 건드리지 않아요.

npm 패키지에서는 `destroy()`가 페이지 API를 원래대로 돌려놔요. 스크립트 태그에서는 `Hinano.destroy()`가 UI를 제거하지만, 콘솔과 네트워크 기록은 페이지를 새로고침할 때까지 계속돼요.

hinano를 모든 사용자가 쓰는 프로덕션이 아니라 개발·스테이징 빌드에 넣어야 하는 이유이기도 해요.

## 서브리소스 무결성(SRI)

`hinano.js`는 일부러 작게 만들었고, 나머지는 나중에 불러와요. 이렇게 불러오는 모든 파일(`hinano-ui.js`, 각 `*.panel.js`, `plugins/`의 번들 플러그인)은 그 파일을 불러오는 쪽에 박혀 있는 SHA-384 해시로 검증해요. CDN이나 프록시가 다른 내용을 보내면 브라우저가 실행을 거부해요.

모든 파일이 같은 릴리스에서 나와야 하는 것도 이 해시 때문이에요. `hinano.js`는 URL에 `@1` 같은 범위가 적혀 있어도 나머지 파일을 자신의 정확한 버전으로 요청해요. [스크립트 태그](./script-tag)를 참고하세요.

**Settings › Load script**나 `hinano.load(url)`로 직접 불러오는 스크립트에는 대조할 해시가 없어요. 믿을 수 있는 코드만 불러오세요.

## 콘텐츠 보안 정책(CSP) {#content-security-policy}

hinano는 엄격한 CSP에서도 동작해요. 무엇이 필요한지는 쓰는 기능에 따라 달라요.

| 지시어                                | 필요한 경우                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| hinano의 출처를 허용하는 `script-src` | 항상 필요해요. 번들러 플러그인의 기본값인 `source: 'local'`을 쓰면 파일이 내 도메인에서 오니까 `'self'`로 충분해요. 그렇지 않다면 CDN을 허용하거나 nonce를 쓰세요. |
| `script-src`의 nonce                  | React, TanStack Query, TanStack Router 패널에 필요해요. 공식 devtools UI를 iframe 안에서 돌리고 인라인 스크립트로 시작하기 때문에 `'self'`만으로는 부족해요.       |
| `script-src`의 `'unsafe-eval'`        | 직접 코드를 실행하는 기능, 즉 Console 입력창과 자동 완성, Snippets에 필요해요. 없으면 이 기능들만 막히고 나머지는 그대로 동작해요.                                 |
| `trusted-types hinano`                | Trusted Types를 강제하면서 정책 이름을 제한하는 페이지에 필요해요. 아래를 참고하세요.                                                                              |

- **nonce.** hinano 스크립트 태그에 `nonce`를 주면 hinano가 추가하는 모든 스크립트와 스타일에 그 값을 다시 써요. npm에서는 `init`에 `nonce`를 넘기세요. 번들러 플러그인에도 `nonce` 옵션이 있어요.
- **스타일.** hinano의 스타일은 constructable stylesheet로 넣고 호스트 요소는 CSSOM으로 꾸미는데, 둘 다 `style-src`의 제한을 받지 않아요. iOS Safari 16.4 미만처럼 constructable stylesheet가 없는 브라우저에서는 nonce를 붙인 `<style>` 요소를 대신 써요.
- **기록된 내용은 아무 일도 하지 못해요.** 콘솔 메시지의 `%c` 스타일은 글자 모양만 바꾸는 선언만 남기기 때문에, 로그로 URL을 불러올 수 없어요. Network 패널의 HTML 응답 미리보기는 자체 정책을 가진 샌드박스 iframe에서 보여 줘서, 스크립트가 실행되지 않고 아무것도 내려받지 않아요.

[북마클릿](./bookmarklet)은 예외예요. CSP가 CDN 스크립트를 허용하는 페이지에서만 동작해요.

### Trusted Types {#trusted-types}

스크립트 태그 빌드는 `require-trusted-types-for 'script'`를 보내는 페이지에서도 동작해요. `hinano`라는 이름의 정책을 하나 만들고, 직접 쓰는 모든 스크립트 URL, 인라인 스크립트, 마크업을 그 정책에 통과시켜요. CSP에서 허용할 정책 이름을 나열하고 있다면 추가하세요.

```http
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types hinano
```

지원하지 않는 경우도 있어요.

- **npm 패키지.** 번들러가 `solid-js`를 따로 가져오는데, 이 사본은 템플릿을 만들 때 일반 문자열을 `innerHTML`에 대입해서 Trusted Types에 막혀요. 이런 페이지에서는 스크립트 태그나 [번들러 플러그인](./bundlers)을 쓰세요.
- **Console 입력창, Snippets, "Edit as HTML".** 직접 입력한 문자열을 `eval`이나 `outerHTML`에 넘기는데, 이것도 Trusted Types에 막혀요.
- **내장된 devtools.** React, TanStack Query, TanStack Router 패널은 hinano가 관리하지 않는 서드파티 UI 코드를 실행해요. 이 코드는 Trusted Types를 고려하지 않았을 수 있어요.

이 정책은 아무것도 걸러 내지 않아요. 무결성 검사를 거친 hinano 자체 코드가 실행될 수 있게 하려는 것이지, 페이지의 다른 코드를 더 안전하게 만들어 주지는 않아요.

## 데이터 {#your-data}

hinano에는 텔레메트리가 없고, 어디로도 데이터를 보내지 않아요. 로그, 요청, 설정은 페이지 안에 머물러요. 설정, 콘솔 입력 기록, 스니펫, 패널별 설정은 해당 출처의 `localStorage`에 `hinano:` 키로 저장되고, 페이지의 스크립트도 이 값을 읽을 수 있어요. hinano가 보내는 네트워크 요청은 자기 파일을 불러오는 것과, 요청 다시 보내기처럼 직접 실행한 것뿐이에요.
