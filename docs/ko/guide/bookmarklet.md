# 북마클릿

북마클릿은 주소 자리에 JavaScript 코드를 넣은 북마크입니다. 어떤 페이지에서든 누르면 Hinano가 나타나며 사이트를 수정할 필요가 없습니다. 직접 관리하지 않는 페이지를 디버깅하거나, 다른 사람이 자기 휴대폰에서 디버깅하도록 도울 때 가장 쉬운 방법입니다.

## 코드

아래 한 줄을 전부 복사하세요. jsDelivr에서 Hinano를 불러와서 열고, 페이지에 이미 있으면 열기만 합니다.

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

데스크톱 브라우저에서는 이 링크를 북마크바로 끌어다 놓아도 됩니다: <a href="javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()">hinano</a>

## iOS Safari에 추가하기

Safari에서는 주소를 직접 지정해서 북마크를 만들 수 없으므로, 아무 페이지나 북마크한 다음 주소를 수정하세요.

1. 아무 페이지에서 **공유** 버튼을 누르고 **북마크 추가**를 선택하세요. 이름을 `hinano`로 입력하고 저장하세요.
2. 북마크(책 아이콘)를 열고 **편집**을 누른 다음 `hinano` 북마크를 선택하세요.
3. 주소를 위 코드로 바꾸고 **완료**를 누르세요.

사용할 때는 디버깅할 페이지에서 북마크를 열고 **hinano**를 누르세요.

## Android Chrome에 추가하기

1. 아무 페이지에서 **⋮** 메뉴를 연 다음 **☆** 별 아이콘을 눌러 북마크하세요.
2. 화면에 뜨는 알림에서 **수정**을 누르세요. 나중에 **⋮ › 북마크**에서 길게 눌러 수정해도 됩니다.
3. 이름을 `hinano`로, URL을 위 코드로 바꾸고 저장하세요.

Android Chrome에는 북마크바가 없어서 주소창에서 실행하는 방법이 가장 빠릅니다.

1. 디버깅할 페이지에서 주소창을 누르고 북마크 이름 `hinano`를 입력하세요.
2. 추천 목록에서 별 아이콘이 붙은 북마크 항목을 누르세요. Chrome이 현재 페이지에서 코드를 실행합니다.

## 주소창에 직접 입력하기

북마크를 만들지 않고 주소창에 코드를 입력해도 되지만, 주의할 점이 몇 가지 있습니다.

- **Android Chrome**: 코드를 _붙여 넣으면_ 맨 앞의 `javascript:`가 지워집니다. 붙여 넣은 다음 맨 앞에 `javascript:`를 직접 입력하고 Enter를 누르세요. 대개는 위의 북마크 방식이 더 빠릅니다.
- **iOS Safari**: 주소창에 입력한 `javascript:` 주소를 실행하지 않고, ‘스크립트를 실행할 수 없음’ 오류를 띄우거나 검색어로 처리합니다. 북마크를 쓰세요.
- **데스크톱 브라우저**: Android Chrome과 같습니다. 붙여 넣은 다음 `javascript:`를 다시 입력하세요.

## 한계

- **늦은 시작**: 북마클릿은 페이지 로드가 끝난 뒤에 실행됩니다. 따라서 페이지 시작 시점의 콘솔 출력과 요청은 기록되지 않고, Hinano의 훅이 생기기 전에 만들어진 루트는 프레임워크 패널에 보이지 않을 수 있습니다. 페이지 로드 중에 생기는 버그는 [스크립트 태그](./script-tag)나 [번들러 플러그인](./bundlers)으로 확인하세요.
- **CSP(Content Security Policy)**: CSP가 `cdn.jsdelivr.net` 스크립트를 허용하지 않거나 Trusted Types를 강제하는 사이트에서는 차단됩니다. 이때 화면에는 아무것도 나타나지 않고, 대개 브라우저 자체 로그에 CSP 에러가 남습니다.
- **직접 호스팅한 사본**: 직접 호스팅한 사본을 쓰려면 `s.src`의 URL을 바꾸세요. 같은 릴리스의 `hinano-ui.js`와 `plugins/`는 `hinano.js` 옆에 함께 두어야 합니다.
