# 자주 묻는 질문 {#faq}

## 스크립트를 넣었는데 아무것도 안 보여요 {#nothing-appears-after-i-add-the-script}

- 스크립트의 `src`를 새 탭에서 열어 로드되는지 확인하세요. Hinano는 나머지 파일을 `hinano.js`가 있는 디렉터리에서 불러옵니다. 직접 호스팅한다면 한 릴리스의 `dist` 디렉터리 전체가 필요하며, 버전이 다른 파일이 섞이면 무결성 검사에 실패합니다.
- 페이지의 CSP(Content Security Policy)를 확인하세요. CDN이 차단돼 있으면 파일을 직접 호스팅하거나 [번들러 플러그인](./bundlers)을 `source: 'local'`로 쓰세요. 정책이 nonce를 쓴다면 [nonce](./security#content-security-policy)도 지정하세요.
- `data-open="true"`가 없으면 Hinano는 페이지 로드가 끝나고 브라우저가 idle 상태가 될 때까지 기다립니다. 작업이 많은 페이지에서는 시간이 조금 걸릴 수 있습니다.
- `data-auto="false"`를 지정했다면 `Hinano.init()`을 호출하기 전까지 아무것도 나타나지 않습니다.

## React(또는 Vue, Svelte…) 패널이 앱을 찾지 못해요 {#the-react-or-vue-svelte-panel-says-it-can-t-find-my-app}

프레임워크 패널은 프레임워크가 로드되기 전에 Hinano의 훅이 설치돼 있어야 동작합니다. 스크립트 태그를 `<head>` 맨 앞에 두거나, 이 순서를 맞춰 주는 번들러 플러그인을 쓰세요. `@hinano/react`를 쓴다면 엔트리 첫 줄에서 `@hinano/react/hook`을 import하세요. 북마클릿은 실행 시점이 늦어서 시작할 때 만들어진 루트를 볼 수 없으므로, Hinano가 페이지에 있는 상태로 새로고침하세요.

## 패널이나 Console 입력창에 페이지가 차단했다고 나와요 {#a-panel-or-the-console-prompt-says-the-page-blocked-it}

페이지의 CSP 때문입니다. React, TanStack Query, TanStack Router 패널은 Hinano 스크립트 태그에 nonce가 있어야 하고, Console 입력창과 Snippets는 `'unsafe-eval'`이 있어야 동작합니다. [기능별로 필요한 설정](./security#content-security-policy)을 참고하세요.

## 테마 옵션이 적용되지 않아요 {#my-theme-option-is-ignored}

`data-theme`, `theme` 옵션, 번들러 플러그인의 `theme`은 기본값만 정합니다. **Settings › Appearance**에서 테마를 한 번 고르면 그 값이 origin별로 저장되어 항상 우선합니다. 바꾸려면 같은 곳에서 **System**, **Light**, **Dark** 중 하나를 고르세요.

## 프로덕션에서 써도 되나요? {#can-i-use-it-in-production}

쓸 수는 있지만 누구에게 노출되는지 따져 봐야 합니다. Hinano는 콘솔 출력과 네트워크 트래픽을 기록하며, 휴대폰을 든 사람이라면 누구나 페이지에서 코드를 실행할 수 있게 됩니다. 보통은 스테이징에만 넣거나, `?debug` 같은 플래그를 조건으로 [동적 import](./npm#load-it-only-when-asked)해서 필요할 때만 불러옵니다.

## 페이지가 느려지나요? {#does-it-slow-down-my-page}

영향은 아주 작습니다. 처음에 실행되는 코드는 gzip 기준 16 kB 미만의 기록 스크립트뿐이고, UI는 Hinano가 시작할 때, 각 패널은 처음 열 때, 연동은 켰을 때만 불러옵니다. Performance는 탭을 처음 열기 전에는 아무것도 측정하지 않으며, Performance나 Animations처럼 폴링하는 패널은 화면에 보이는 동안에만 폴링합니다.

## 인앱 브라우저나 WebView에서도 동작하나요? {#does-it-work-in-in-app-browsers-and-webviews}

네, 동작합니다. Hinano는 일반 스크립트라서 인앱 브라우저, Android WebView, iOS `WKWebView`, 데스크톱 브라우저 등 페이지가 JavaScript를 실행할 수 있는 곳이면 어디서든 동작합니다.

## 런처 버튼이 페이지를 가려요 {#the-launcher-button-covers-part-of-my-page}

버튼을 끌어서 옮기세요. 위치는 origin별로 저장되며, **Settings › Appearance**의 버튼으로 초기화할 수 있습니다.

## 페이지에서 Hinano를 제거하려면요? {#how-do-i-remove-hinano-from-a-page}

npm 패키지에서는 `destroy()`를 호출하세요. UI가 제거되고 Hinano가 패치한 페이지 API도 복원됩니다. 스크립트 태그에서는 `Hinano.destroy()`를 호출해도 UI만 제거되고 기록은 계속되므로, 이후 `Hinano.init()`을 호출하면 그사이의 기록도 표시됩니다. 완전히 제거하려면 페이지를 새로고침하세요.

## Hinano가 데이터를 외부로 보내나요? {#does-hinano-send-my-data-anywhere}

아니요, 보내지 않습니다. 텔레메트리가 없으며 로그와 요청은 페이지 밖으로 나가지 않습니다. [보안과 격리](./security#your-data)를 참고하세요.

## eruda와 무엇이 다른가요? {#how-is-it-different-from-eruda}

[왜 Hinano인가요?](./intro#why-hinano)를 참고하세요.
