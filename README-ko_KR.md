<p align="center"><img src="./docs/public/logo.svg" width="96" height="96" alt="Hinano logo"></p>

# Hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/effx13/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/effx13/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

[English](./README.md) | 한국어 | [日本語](./README-ja_JP.md)

Hinano는 [eruda](https://github.com/liriliri/eruda)에서 영감을 받아 만든 모바일 브라우저용 개발자 도구입니다. 페이지 안에서 동작하므로 WebView나 iOS Safari처럼 DevTools를 연결하기 어려운 환경에서도 Chrome DevTools를 쓰듯이 런타임에 디버깅할 수 있습니다.

- **작은 크기**: 앱보다 먼저 실행되는 코드는 gzip 기준 16 kB 미만, UI와 패널은 필요할 때만 로드
- **첫 줄부터 기록**: 프레임워크보다 먼저 훅을 설치해서 페이지 시작 시점의 로그, 에러, 요청까지 기록
- **CDP 기반**: 에이전트와 UI가 Chrome DevTools Protocol 형식으로 통신, 플러그인으로 패널 추가
- **격리와 보안**: shadow root UI, 정리할 때 복원되는 패치, 모든 파일의 SRI 검증, 엄격한 CSP와 Trusted Types 지원
- **프레임워크·번들러 지원**: React, Vue, Svelte, Angular, Redux, TanStack 등의 플러그인과 Vite, webpack, Next.js를 포함한 번들러 8종 연동

## 빠른 시작

**스크립트 태그**: `<head>` 맨 앞에 넣으세요.

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"></script>
```

**북마클릿**: 아래 코드를 북마크의 주소로 저장해 두고, 디버깅할 페이지에서 그 북마크를 누르세요. 직접 관리하지 않는 페이지에서도 동작합니다. iOS Safari에서는 주소창에 붙여 넣으면 실행되지 않으며, GitHub처럼 CSP가 엄격한 사이트에서는 차단됩니다([설정 방법](https://effx13.github.io/hinano/ko/guide/bookmarklet)).

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

**npm**: 엔트리 파일에서 개발 환경일 때만 시작하세요.

```sh
npm install -D @hinano/devtools
```

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

**번들러 플러그인**: Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt, Astro를 지원하며, 개발 서버나 watch 모드에서만 추가됩니다.

```sh
npm install -D @hinano/bundler-plugin
```

```ts
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'

export default defineConfig({
  plugins: [hinano()],
})
```

**프레임워크 컴포넌트**: React, Vue, Svelte, Solid, Preact용 `<HinanoDevtools />`를 제공하며, 프로덕션 빌드에서는 제거됩니다.

```tsx
import { HinanoDevtools } from '@hinano/react'

export const Root = () => (
  <>
    <App />
    <HinanoDevtools />
  </>
)
```

## 문서

iOS 북마크 설정부터 패널을 직접 만드는 방법까지, 자세한 내용은 [effx13.github.io/hinano/ko](https://effx13.github.io/hinano/ko/)에서 확인할 수 있습니다.

## 기여하기

버그 제보, 패널 아이디어, PR 모두 환영합니다. [CONTRIBUTING-ko_KR.md](./CONTRIBUTING-ko_KR.md)를 참고하세요.

## 라이선스

[MIT](./LICENSE) © hinano contributors
