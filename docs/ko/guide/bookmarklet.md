# 북마클릿

북마클릿은 주소 대신 자바스크립트 코드가 들어 있는 북마크예요. 아무 페이지에서나 누르면 사이트를 고치지 않고도 hinano가 나타나요. 내가 관리하지 않는 페이지를 디버깅하거나, 다른 사람이 자기 휴대폰에서 디버깅하도록 도와줄 때 가장 쉬운 방법이에요.

## 코드

아래 한 줄을 통째로 복사하세요. jsDelivr에서 hinano를 불러와 열어 주고, 이미 페이지에 있다면 열기만 해요.

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

데스크톱 브라우저라면 이 링크를 북마크바로 끌어다 놓아도 돼요: <a href="javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()">hinano</a>

## iOS Safari에 추가하기

Safari에서는 주소를 직접 입력해서 북마크를 만들 수 없어요. 아무 페이지나 북마크한 다음 주소를 바꾸면 돼요.

1. 아무 페이지에서 **공유** 버튼을 누르고 **북마크 추가**를 고르세요. 이름을 `hinano`로 하고 저장해요.
2. 북마크(책 아이콘)를 열고 **편집**을 누른 다음 `hinano` 북마크를 선택해요.
3. 주소를 위 코드로 바꾸고 **완료**를 눌러요.

쓸 때는 디버깅할 페이지를 연 다음, 북마크를 열고 **hinano**를 누르면 돼요.

## Android Chrome에 추가하기

1. 아무 페이지에서 **⋮**를 누르고 **☆** 별 아이콘을 눌러 북마크해요.
2. 아래에 뜨는 알림에서 **수정**을 눌러요. 나중에 **⋮ › 북마크**에서 길게 눌러도 돼요.
3. 이름을 `hinano`로 바꾸고 URL을 위 코드로 바꾼 뒤 저장해요.

Android Chrome에는 북마크바가 없어서, 주소창에서 실행하는 게 가장 빨라요.

1. 디버깅할 페이지에서 주소창을 누르고 북마크 이름인 `hinano`를 입력해요.
2. 추천 목록에 뜨는 북마크(별 아이콘이 있는 항목)를 누르면, Chrome이 현재 페이지에서 실행해 줘요.

## 주소창에 직접 입력하기

북마크 없이 주소창에 코드를 바로 입력해도 돼요. 다만 몇 가지 주의할 점이 있어요.

- **Android Chrome**은 코드를 _붙여 넣으면_ 앞의 `javascript:`를 지워 버려요. 붙여 넣은 다음 맨 앞에 `javascript:`를 손으로 다시 입력하고 이동하세요. 보통은 위의 북마크 방법이 더 빨라요.
- **iOS Safari**는 주소창에 입력한 `javascript:` 주소를 아예 실행하지 않고 검색어로 처리해요. 북마크를 쓰세요.
- **데스크톱 브라우저**도 Android Chrome처럼 붙여 넣은 뒤 `javascript:`를 다시 입력해야 해요.

## 한계

- **늦게 시작해요.** 북마클릿은 페이지 로드가 끝난 뒤에 실행되기 때문에, 페이지 초기화 중의 콘솔 출력과 요청은 기록되지 않아요. 프레임워크 패널도 hinano 훅이 생기기 전에 만들어진 루트는 못 볼 수 있어요. 새로고침 직후에만 생기는 버그라면 [스크립트 태그](./script-tag)나 [번들러 플러그인](./bundlers)을 쓰세요.
- **콘텐츠 보안 정책(CSP).** CSP에서 `cdn.jsdelivr.net` 스크립트를 허용하지 않거나 Trusted Types를 강제하는 사이트에서는 막혀요. 아무것도 나타나지 않고, 보통 브라우저 자체 로그에 CSP 에러가 남아요.
- **직접 호스팅한 사본.** 내 사본을 쓰려면 `s.src` URL을 바꾸세요. 같은 릴리스의 `hinano-ui.js`와 `plugins/`가 `hinano.js` 옆에 있어야 해요.
