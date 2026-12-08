---
layout: home

hero:
  name: hinano
  text: 페이지 안에서 동작하는 개발자 도구
  tagline: 휴대폰에서 어떤 페이지든 Console, Elements, Network를 바로 열어 보세요. 쓰는 느낌은 Chrome DevTools, 조작은 엄지 하나로.
  actions:
    - theme: brand
      text: 시작하기
      link: /ko/guide/installation
    - theme: alt
      text: 왜 hinano인가요?
      link: /ko/guide/intro
    - theme: alt
      text: GitHub
      link: https://github.com/eFFx/hinano

features:
  - title: 휴대폰 속 Chrome DevTools
    details: 객체 트리와 자동 완성이 있는 Console, 스타일과 박스 모델까지 보여 주는 DOM 트리, 타이밍과 재전송을 지원하는 Network에 스토리지, 소스, Web Vitals, 페이지 이슈, 기기 정보까지 담았어요.
  - title: 작고, 필요할 때만 불러와요
    details: 앱보다 먼저 실행되는 코드는 gzip 기준 16 kB가 안 돼요. UI는 hinano가 시작할 때, 각 패널은 처음 열 때 내려받아요.
  - title: 첫 줄부터 기록해요
    details: 스크립트가 실행된 순간부터 콘솔 출력, 에러, 요청을 기록하기 때문에 페이지 초기화 중에 생긴 일도 놓치지 않아요.
  - title: 프레임워크를 알아봐요
    details: React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack Query·Router, GraphQL, three.js 전용 패널과 Sensors, Rendering, Animations 도구를 Settings에서 켤 수 있어요.
  - title: 페이지를 건드리지 않아요
    details: UI는 섀도 루트 안에 있고, 패널을 누르거나 스크롤해도 페이지의 리스너로 버블링되지 않으며, 페이지의 스타일과 전역 변수도 그대로예요. nonce만 있으면 엄격한 CSP에서도 동작해요.
  - title: 원하는 방식으로 불러오세요
    details: 스크립트 태그, 아무 사이트에서나 쓰는 북마클릿, npm import, Vite·webpack·Next.js용 번들러 플러그인, 컴포넌트 한 줄 중 편한 걸 고르면 돼요.
---
