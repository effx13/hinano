---
layout: home
title: Hinano
titleTemplate: ':title — 모바일 웹을 위한 인페이지 개발자 도구'

hero:
  name: Hinano
  text: 모바일 웹을 위한 인페이지 개발자 도구
  tagline: eruda에서 영감을 받았어요. WebView와 iOS Safari에서도 Chrome DevTools를 쓰듯이 런타임에 디버깅할 수 있어요.
  image:
    src: /logo.svg
    alt: Hinano
  actions:
    - theme: brand
      text: 시작하기
      link: /ko/guide/installation
    - theme: alt
      text: 왜 Hinano인가요?
      link: /ko/guide/intro
    - theme: alt
      text: 플레이그라운드
      link: /ko/playground
    - theme: alt
      text: GitHub
      link: https://github.com/effx13/hinano

features:
  - title: 작은 크기
    details: 앱보다 먼저 실행되는 코드는 gzip 기준 16 kB 미만입니다. UI와 패널은 별도 파일로 나뉘어 있어 필요할 때만 불러옵니다.
  - title: 첫 줄부터 기록
    details: 프레임워크보다 먼저 훅을 설치해 페이지 시작 시점의 콘솔 출력, 에러, 요청, 컴포넌트 트리를 모두 기록합니다.
  - title: CDP 기반
    details: 페이지 안의 에이전트와 UI가 Chrome DevTools Protocol 형식으로 통신합니다. 플러그인도 같은 프로토콜 위에서, 버전이 관리되는 API로 패널을 추가합니다.
  - title: 격리
    details: UI는 shadow root 안에서 동작합니다. 패치한 네이티브 API는 name, length, toString을 그대로 유지하며 정리할 때 복원됩니다. 공개 전역 변수는 Hinano 하나뿐입니다.
  - title: 보안
    details: 지연 로딩하는 모든 파일을 SRI(Subresource Integrity)로 검증합니다. nonce 기반의 엄격한 CSP와 Trusted Types 환경에서도 동작합니다.
  - title: 프레임워크·번들러 지원
    details: React, Vue, Svelte, Solid, Preact, Angular, Redux, TanStack, GraphQL, three.js 플러그인과 Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt, Astro 연동을 제공합니다.
---
