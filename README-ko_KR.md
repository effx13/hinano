# hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/eFFx/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/eFFx/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

[English](./README.md) | 한국어

hinano는 Chrome DevTools처럼 생기고 Chrome DevTools처럼 동작하는, 모바일 브라우저용 인페이지 개발자 도구예요. 스크립트 하나를 넣고 떠 있는 버튼을 누르면, 휴대폰에서 바로 어떤 페이지든 디버깅할 수 있어요.

- **휴대폰 속 Chrome DevTools.** Console, Elements, Network, Resources, Sources(Snippets 포함), Performance, Issues, Info, Settings를 이미 익숙한 배치 그대로 담았어요.
- **작고, 필요할 때만 불러와요.** 앱보다 먼저 실행되는 코드는 gzip 기준 16 kB가 안 돼요. UI는 hinano가 시작할 때, 각 패널은 처음 열 때 내려받아요.
- **첫 줄부터 기록해요.** 스크립트가 실행된 순간부터 콘솔 출력, 에러, 요청을 남겨요.
- **프레임워크를 알아봐요.** React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack Query·Router, GraphQL, three.js 패널과 Sensors, Rendering, Animations 도구를 켤 수 있어요.
- **페이지에 끼어들지 않아요.** 섀도 루트 안의 UI, 밖으로 새지 않는 스타일과 전역 변수, 불러오는 모든 파일에 대한 서브리소스 무결성(SRI), 그리고 엄격한 CSP와 Trusted Types 지원까지 갖췄어요.
- **터치를 먼저 생각했어요.** 24px 이상의 터치 영역, iOS 입력창 확대 없음, 휴대폰 화면에서 axe 위반 0건.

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
