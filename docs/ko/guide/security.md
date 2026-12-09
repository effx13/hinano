# 보안과 격리

Hinano는 다른 사람이 만든 페이지 안에서 동작하므로, 페이지에 주는 영향을 최소화하고 정해진 파일만 불러오도록 만들었습니다. 이 문서에서는 Hinano가 건드리지 않는 것과 변경하는 것, 그리고 CSP(Content Security Policy)에서 필요한 설정을 설명합니다.

## 페이지를 건드리지 않습니다

- **Shadow root**: UI 전체가 `<hinano-devtools>` 요소 하나의 shadow root 안에 있습니다. 모든 요소를 선택하는 규칙을 포함해 페이지의 CSS는 UI에 적용되지 않고, UI의 스타일도 페이지로 새지 않습니다.
- **`<body>` 바깥**: 호스트 요소는 기본적으로 `<html>`에 추가됩니다. 따라서 Turbo, htmx, pjax처럼 페이지 이동 때 body를 통째로 교체하는 앱이나 body에 `transform`을 적용한 페이지에서도 개발자 도구가 움직이거나 사라지지 않습니다.
- **이벤트 차단**: 개발자 도구에서 발생한 포인터, 마우스, 터치, 휠, 키보드, 클립보드, 포커스 이벤트는 호스트 요소에서 멈추므로, 페이지가 일반적인 방식으로 등록한 리스너에는 패널에서 발생한 탭이 전달되지 않습니다. 단, 버블 단계에서만 막습니다. `window`나 `document`에 캡처 단계로 등록한 리스너는 Hinano보다 먼저 실행되므로 호스트 요소를 타깃으로 하는 이벤트를 그대로 받습니다.
- **공개 전역 변수 하나**: 스크립트 태그 빌드는 `Hinano`만 공개하고, 내부 상태는 `__HINANO_*__` 키 몇 개에 저장합니다. 프레임워크용 초기 훅은 `__REACT_DEVTOOLS_GLOBAL_HOOK__`처럼 프레임워크가 찾는 전역 변수도 정의하는데, 브라우저 확장 프로그램이 이미 정의해 두었다면 그대로 둡니다.

전용 E2E 테스트(`examples/isolation`)에서는 공격적인 전역 CSS, RTL 문서, 프로토타입 오염, body 교체가 있는 페이지에 Hinano를 넣고 페이지와 Hinano가 모두 정상 동작하는지 검증합니다.

## 변경하는 것

페이지의 동작을 기록하려면 페이지가 호출하는 API를 패치해야 합니다. 패치한 함수는 모두 원본을 호출하고 `name`, `length`, `toString()`이 원본과 같으며, 필요 없어지면 복원됩니다.

| 대상                                                                          | 시점                                                          |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `console` 메서드, `fetch`, `navigator.sendBeacon`, `history.pushState`        | Hinano가 실행된 시점부터                                      |
| `XMLHttpRequest.prototype.open`, `send`, `setRequestHeader`                   | Hinano가 실행된 시점부터                                      |
| `WebSocket`·`EventSource` 생성자와 `WebSocket.prototype.send`                 | Hinano가 실행된 시점부터                                      |
| `Storage.prototype.setItem`, `removeItem`, `clear`                            | Resources 패널이 스토리지를 관찰하는 동안                     |
| `Element.prototype.animate`                                                   | Animations 패널이 전체 애니메이션을 느리게 하거나 멈춘 동안   |
| `navigator.geolocation`의 `getCurrentPosition`, `watchPosition`, `clearWatch` | Sensors에서 위치를 처음 오버라이드한 뒤부터 플러그인 제거까지 |
| `matchMedia`와 같은 origin 스타일시트의 `@media` 규칙                         | Rendering 패널이 미디어 기능을 에뮬레이션하는 동안            |

즉 Hinano가 패치하는 것은 내장 프로토타입 몇 개이며, `Object.prototype`, `Array.prototype`, `Function.prototype`은 건드리지 않습니다.

npm 패키지에서는 `destroy()`를 호출하면 페이지 API가 복원됩니다. 스크립트 태그에서는 `Hinano.destroy()`를 호출하면 UI는 제거되지만, 콘솔과 네트워크 기록은 페이지를 새로고침할 때까지 계속됩니다.

모든 사용자가 쓰는 프로덕션이 아니라 개발·스테이징 빌드에 Hinano를 넣어야 하는 이유이기도 합니다.

## SRI(Subresource Integrity)

`hinano.js`는 의도적으로 작게 유지하고 나머지는 나중에 불러옵니다. 이렇게 불러오는 모든 파일(`hinano-ui.js`, 각 `*.panel.js`, `plugins/`의 번들 플러그인)은 불러오는 쪽 파일에 포함된 SHA-384 해시로 검증하므로, CDN이나 프록시가 다른 내용을 응답하면 브라우저가 실행을 거부합니다.

모든 파일이 같은 릴리스여야 하는 이유도 이 해시에 있습니다. `hinano.js`는 URL에 `@1` 같은 범위를 쓰더라도 나머지 파일을 자신의 정확한 버전으로 요청합니다. [스크립트 태그](./script-tag)를 참고하세요.

**Settings › Load script**나 `hinano.load(url)`로 직접 불러오는 스크립트에는 대조할 해시가 없습니다. 신뢰할 수 있는 코드만 불러오세요.

## CSP(Content Security Policy) {#content-security-policy}

Hinano는 엄격한 CSP에서도 동작하며, 필요한 설정은 사용하는 기능에 따라 다릅니다.

| 디렉티브                                | 필요한 경우                                                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hinano의 origin을 허용하는 `script-src` | 항상 필요합니다. 번들러 플러그인의 기본값인 `source: 'local'`에서는 파일을 앱과 같은 origin에서 제공하므로 `'self'`로 충분합니다. 그 밖에는 CDN을 허용하거나 nonce를 쓰세요. |
| `script-src`의 nonce                    | React, TanStack Query, TanStack Router 패널에 필요합니다. 공식 devtools UI를 iframe 안에서 실행하고 인라인 스크립트로 시작하므로 `'self'`만으로는 부족합니다.                |
| `script-src`의 `'unsafe-eval'`          | 사용자가 입력한 코드를 실행하는 기능(Console 입력창과 자동 완성, Snippets)에 필요합니다. 없으면 이 기능만 차단되고 나머지는 동작합니다.                                      |
| `trusted-types hinano`                  | Trusted Types를 강제하면서 정책 이름을 제한하는 페이지에 필요합니다. 아래 설명을 참고하세요.                                                                                 |

- **nonce**: Hinano 스크립트 태그에 `nonce`를 지정하면 Hinano가 추가하는 모든 스크립트와 스타일에 같은 값이 쓰입니다. npm 패키지에서는 `init`에 `nonce`를 넘기세요. 번들러 플러그인에도 `nonce` 옵션이 있습니다.
- **스타일**: Hinano의 스타일은 constructable stylesheet로 넣고, 호스트 요소의 스타일은 CSSOM으로 지정합니다. 둘 다 `style-src`의 제한을 받지 않습니다. constructable stylesheet가 없는 브라우저(iOS Safari 16.4 미만)에서는 nonce를 붙인 `<style>` 요소를 대신 씁니다.
- **기록된 내용은 실행되지 않음**: 콘솔 메시지의 `%c` 스타일은 텍스트 모양을 바꾸는 선언만 남기므로 로그를 이용해 URL을 불러오게 할 수 없습니다. Network 패널의 HTML 응답 미리보기는 자체 정책을 가진 샌드박스 iframe에서 렌더링하므로 스크립트가 실행되지 않고 리소스도 불러오지 않습니다.

[북마클릿](./bookmarklet)은 예외여서, CSP가 CDN 스크립트를 허용하는 페이지에서만 동작합니다.

### Trusted Types {#trusted-types}

스크립트 태그 빌드는 `require-trusted-types-for 'script'`를 보내는 페이지에서도 동작합니다. `hinano`라는 정책을 하나 만들고, 직접 쓰는 모든 스크립트 URL, 인라인 스크립트, 마크업을 이 정책에 통과시킵니다. CSP에 허용할 정책 이름을 나열했다면 `hinano`를 추가하세요.

```http
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types hinano
```

다음 경우는 지원하지 않습니다.

- **npm 패키지**: 번들러가 `solid-js`를 별도로 포함하는데, 이 사본은 템플릿을 만들 때 일반 문자열을 `innerHTML`에 대입하므로 Trusted Types에 차단됩니다. 이런 페이지에서는 스크립트 태그나 [번들러 플러그인](./bundlers)을 쓰세요.
- **Console 입력창, Snippets, "Edit as HTML"**: 사용자가 입력한 문자열을 `eval`이나 `outerHTML`에 넘기므로 Trusted Types에 차단됩니다.
- **내장 devtools**: React, TanStack Query, TanStack Router 패널은 Hinano가 관리하지 않는 서드파티 UI 코드를 실행하며, 이 코드는 Trusted Types를 고려하지 않았을 수 있습니다.

이 정책은 값을 검사하거나 걸러 내지 않습니다. 무결성 검사를 거친 Hinano 자체 코드를 실행하기 위한 것일 뿐, 페이지의 다른 코드를 더 안전하게 만들지는 않습니다.

## 데이터 {#your-data}

Hinano에는 텔레메트리가 없으며 데이터를 외부로 전송하지 않습니다. 로그, 요청, 설정은 페이지 안에만 있습니다. 설정, 콘솔 입력 기록, 스니펫, 패널별 설정은 해당 origin의 `localStorage`에 `hinano:` 키로 저장되므로 페이지의 스크립트도 이 값을 읽을 수 있습니다. Hinano가 보내는 네트워크 요청은 자체 파일 로드와, 요청 다시 보내기처럼 사용자가 직접 실행한 것뿐입니다.
