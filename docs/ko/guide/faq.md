# 자주 묻는 질문 {#faq}

## 스크립트를 넣었는데 아무것도 안 보여요 {#nothing-appears-after-i-add-the-script}

- 스크립트의 `src`를 새 탭에서 열어 제대로 받아지는지 확인하세요. hinano는 나머지 파일을 `hinano.js`가 있는 디렉터리에서 불러와요. 그래서 직접 호스팅한다면 한 릴리스의 `dist` 디렉터리 전체가 있어야 하고, 버전이 다른 파일이 섞이면 무결성 검사에 실패해요.
- 페이지의 콘텐츠 보안 정책(CSP)을 확인하세요. CDN이 막혀 있다면 파일을 직접 호스팅하거나 [번들러 플러그인](./bundlers)을 `source: 'local'`로 쓰세요. 정책이 nonce를 쓴다면 [nonce](./security#content-security-policy)도 넣어 주세요.
- `data-open="true"`가 없으면 hinano는 페이지 로드가 끝나고 브라우저가 한가해질 때까지 기다려요. 바쁜 페이지라면 조금 걸릴 수 있어요.
- `data-auto="false"`라면 `Hinano.init()`을 호출하기 전까지 아무것도 나타나지 않아요.

## React(또는 Vue, Svelte…) 패널이 앱을 찾지 못해요 {#the-react-or-vue-svelte-panel-says-it-can-t-find-my-app}

프레임워크 패널은 프레임워크가 로드되기 전에 hinano 훅이 설치돼 있어야 해요. 스크립트 태그를 `<head>` 맨 앞에 두거나, 이걸 알아서 해 주는 번들러 플러그인을 쓰세요. `@hinano/react`를 쓴다면 엔트리 첫 줄에서 `@hinano/react/hook`을 import하세요. 북마클릿은 너무 늦게 실행돼서 초기화 때 만들어진 루트를 볼 수 없어요. hinano가 이미 있는 상태에서 새로고침하세요.

## 패널이나 Console 입력창이 페이지에 막혔다고 나와요 {#a-panel-or-the-console-prompt-says-the-page-blocked-it}

페이지의 콘텐츠 보안 정책(CSP) 때문이에요. React, TanStack Query, TanStack Router 패널은 hinano 스크립트 태그에 nonce가 있어야 하고, Console 입력창과 Snippets는 `'unsafe-eval'`이 있어야 해요. [기능별로 필요한 것](./security#content-security-policy)을 참고하세요.

## 테마 옵션이 적용되지 않아요 {#my-theme-option-is-ignored}

`data-theme`, `theme` 옵션, 번들러 플러그인의 `theme`은 기본값만 정해요. 누군가 **Settings › Appearance**에서 테마를 고르면 그 선택이 출처(origin)별로 저장되고 항상 우선해요. 바꾸려면 거기서 **System**, **Light**, **Dark** 중 하나를 고르세요.

## 프로덕션에서 써도 되나요? {#can-i-use-it-in-production}

쓸 수는 있지만, 누가 쓰게 될지 생각해 보세요. hinano는 콘솔 출력과 네트워크 트래픽을 기록하고, 휴대폰을 든 사람 누구나 페이지에서 코드를 실행할 수 있게 해요. 보통은 스테이징에만 넣거나, `?debug` 같은 플래그 뒤에서 [동적 import](./npm#load-it-only-when-asked)로 필요할 때만 불러와요.

## 페이지가 느려지나요? {#does-it-slow-down-my-page}

거의 영향이 없어요. 처음에 실행되는 건 gzip 기준 16 kB가 안 되는 수집 스크립트뿐이에요. UI는 hinano가 시작될 때, 각 패널은 처음 열 때, 연동은 켤 때만 불러와요. Performance는 탭을 처음 열기 전에는 아무것도 측정하지 않고, Performance나 Animations처럼 주기적으로 확인하는 패널도 화면에 보일 때만 동작해요.

## 인앱 브라우저나 WebView에서도 되나요? {#does-it-work-in-in-app-browsers-and-webviews}

네. hinano는 평범한 스크립트라서 페이지가 자바스크립트를 실행할 수 있는 곳이면 어디서든 동작해요. 인앱 브라우저, Android WebView, iOS `WKWebView`, 그리고 데스크톱 브라우저에서도요.

## 런처 버튼이 페이지를 가려요 {#the-launcher-button-covers-part-of-my-page}

끌어서 방해되지 않는 곳으로 옮기세요. 위치는 출처(origin)별로 기억되고, **Settings › Appearance**에서 초기화할 수 있어요.

## 페이지에서 hinano를 없애려면요? {#how-do-i-remove-hinano-from-a-page}

npm이라면 `destroy()`를 호출하세요. UI를 제거하고 hinano가 감쌌던 페이지 API를 원래대로 돌려놔요. 스크립트 태그라면 `Hinano.destroy()`가 UI는 제거하지만 기록은 계속해요. 그래서 나중에 `Hinano.init()`을 호출하면 그사이 일도 볼 수 있어요. 완전히 없애려면 페이지를 새로고침하세요.

## hinano가 데이터를 어딘가로 보내나요? {#does-hinano-send-my-data-anywhere}

아니요. 텔레메트리가 없고, 로그와 요청은 페이지 안에만 있어요. [보안과 격리](./security#your-data)를 참고하세요.

## eruda와 뭐가 다른가요? {#how-is-it-different-from-eruda}

[왜 hinano인가요?](./intro#why-hinano)를 참고하세요.
