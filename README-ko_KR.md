# hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/eFFx/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/eFFx/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

[English](./README.md) | 한국어

hinano는 [eruda](https://github.com/liriliri/eruda)에서 영감을 받은 모바일용 개발자 도구예요. WebView나 iOS Safari처럼 DevTools를 열기 어려운 환경에서도 페이지 안에서 바로 Chrome DevTools 같은 도구를 쓸 수 있어요.

- **작은 번들 크기**: 앱보다 먼저 실행되는 코드는 gzip 16 kB 이하이고, UI와 패널은 필요할 때만 불러와요.
- **첫 줄부터 기록**: 프레임워크보다 먼저 훅을 설치해 페이지 초기화 중의 로그, 에러, 요청도 남겨요.
- **CDP 기반 구조**: 에이전트와 UI가 Chrome DevTools Protocol 형식으로 통신하고, 플러그인으로 패널을 추가할 수 있어요.
- **페이지 격리와 보안**: 섀도 루트 UI, 원래대로 복원되는 패치, 모든 파일의 SRI 검증, 엄격한 CSP와 Trusted Types 지원.
- **프레임워크·번들러 지원**: React, Vue, Svelte, Angular, Redux, TanStack 등 플러그인과 Vite, webpack, Next.js 등 8개 번들러 통합.

## 빠르게 시작하기

**스크립트 태그.** `<head>` 맨 앞에 넣으세요.

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
```

**북마클릿.** 아래 코드를 북마크로 저장해 두면, 내 사이트가 아니어도 어떤 페이지에서든 눌러서 열 수 있어요.

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

**npm.** 엔트리 파일에서, 개발 환경에서만 시작하세요.

```sh
npm install -D @hinano/devtools
```

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

**번들러 플러그인.** Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt, Astro를 지원하고, 개발 서버나 watch 모드가 돌 때만 추가돼요.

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

**프레임워크 컴포넌트.** React, Vue, Svelte, Solid, Preact용 `<HinanoDevtools />`예요. 프로덕션 빌드에서는 빠져요.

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

iOS 북마크 설정부터 나만의 패널 만들기까지, 나머지 내용은 모두 **[effx.github.io/hinano/ko](https://effx.github.io/hinano/ko/)**에 있어요.

## 기여하기

버그 제보, 패널 아이디어, 풀 리퀘스트 모두 환영해요. 시작하는 방법은 [CONTRIBUTING-ko_KR.md](./CONTRIBUTING-ko_KR.md)를 참고하세요.

## 라이선스

[MIT](./LICENSE) © hinano contributors
