# 번들러 플러그인

`@hinano/bundler-plugin`을 쓰면 앱 코드를 건드리지 않고 빌드 설정만으로 hinano를 넣을 수 있어요. `<head>` 맨 앞에 일반 `<script>` 하나를 넣어서 hinano가 앱 코드보다 먼저 실행되게 하고, 기본값으로는 개발 서버가 돌 때만 동작해요.

::: code-group

```sh [npm]
npm install -D @hinano/bundler-plugin
```

```sh [pnpm]
pnpm add -D @hinano/bundler-plugin
```

```sh [yarn]
yarn add -D @hinano/bundler-plugin
```

```sh [bun]
bun add -d @hinano/bundler-plugin
```

:::

## 설정

::: code-group

```ts [Vite]
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hinano({ plugins: ['react'] })],
})
```

```js [webpack]
// webpack.config.js
import { HinanoWebpackPlugin } from '@hinano/bundler-plugin/webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'

export default {
  plugins: [new HtmlWebpackPlugin(), new HinanoWebpackPlugin()],
}
```

```js [Rspack]
// rspack.config.js
import { HinanoRspackPlugin } from '@hinano/bundler-plugin/rspack'
import { rspack } from '@rspack/core'

export default {
  plugins: [new rspack.HtmlRspackPlugin(), new HinanoRspackPlugin()],
}
```

```ts [Rsbuild]
// rsbuild.config.ts
import { pluginHinano } from '@hinano/bundler-plugin/rsbuild'
import { defineConfig } from '@rsbuild/core'

export default defineConfig({
  plugins: [pluginHinano()],
})
```

```js [Rollup]
// rollup.config.mjs
import html from '@rollup/plugin-html'
import hinano from '@hinano/bundler-plugin/rollup'

export default {
  input: 'src/main.js',
  output: { dir: 'dist' },
  plugins: [html(), hinano({ enabled: process.env.NODE_ENV !== 'production' })],
}
```

:::

Vite 플러그인은 SvelteKit, React Router, Remix, Qwik, SolidStart처럼 Vite 개발 서버에서 HTML을 직접 렌더링하는 프레임워크도 지원해요. webpack과 Rspack은 HTML을 만들어 줄 `html-webpack-plugin`이나 `HtmlRspackPlugin`이 있어야 해요.

### Next.js

설정을 `withHinano`로 감싸고 `<head>` 맨 앞에 `<HinanoScript />`를 렌더링하세요. App Router와 Pages Router, Turbopack과 webpack 모두에서 동작해요.

```js
// next.config.js
import { withHinano } from '@hinano/bundler-plugin/next'

export default withHinano({ reactStrictMode: true }, { plugins: ['react'] })
```

```tsx
// app/layout.tsx
import { HinanoScript } from '@hinano/bundler-plugin/next/script'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <HinanoScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
```

Pages Router라면 `pages/_document.tsx`의 `<Head>` 안에 `<HinanoScript />`를 넣으세요. hinano가 켜져 있는 동안에는 파일이 `public/__hinano/`에 복사되고(전용 `.gitignore` 포함), 꺼지면 `<HinanoScript />`는 아무것도 렌더링하지 않고 복사본도 지워져요.

### Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@hinano/bundler-plugin/nuxt'],
  hinano: { plugins: ['vue'] },
})
```

### Astro

```js
// astro.config.mjs
import hinano from '@hinano/bundler-plugin/astro'
import { defineConfig } from 'astro/config'

export default defineConfig({
  integrations: [hinano()],
})
```

미들웨어가 모든 HTML 응답에 스크립트를 넣기 때문에, 아일랜드가 어떤 프레임워크를 쓰든 하이드레이션 전에 hinano가 먼저 로드돼요.

### 그 밖의 환경

직접 만든 SSR 서버나 손으로 쓴 템플릿이라면 `hinanoScriptTag()`로 태그를 문자열로 받을 수 있어요. `<head>` 맨 앞에 넣고, 언제 렌더링할지는 직접 정하세요.

```ts
// src/hooks.server.ts (SvelteKit)
import { dev } from '$app/environment'
import { hinanoScriptTag } from '@hinano/bundler-plugin'

const tag = hinanoScriptTag({ source: 'cdn' })

export const handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) => (dev ? html.replace('<head>', `<head>${tag}`) : html),
  })
```

`source: 'local'`을 쓴다면 `@hinano/devtools/dist`의 파일도 정한 경로에서 제공해야 해요.

## 옵션 {#options}

모든 연동이 같은 옵션을 받아요.

| 옵션      | 기본값        | 설명                                                                                                                                                                                            |
| --------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled` | `'dev'`       | `'dev'`는 개발 서버가 돌 때만 hinano를 넣어요. `true`나 `false`는 항상 켜거나 꺼요. 함수를 넘기면 `{ bundler, command, mode }`를 받아 빌드마다 정해요.                                          |
| `source`  | `'local'`     | `'local'`은 설치된 `@hinano/devtools` 파일을 내 도메인에서 제공해요(오프라인과 `script-src 'self'`에서도 동작). `'cdn'`은 같은 버전을 jsDelivr에서 불러와요. 다른 문자열은 스크립트 URL로 써요. |
| `path`    | `'__hinano/'` | 로컬 파일을 제공할 경로예요. 앱의 base URL 기준이고, 라우트와 겹칠 때만 바꾸세요.                                                                                                               |
| `plugins` | `[]`          | hinano가 시작되자마자 불러올 연동의 id 목록이에요. 예: `['react', 'tanstack-query']`                                                                                                            |
| `open`    | `false`       | 런처 버튼만 보여 주지 않고 페이지가 로드되면 바로 패널을 열어요.                                                                                                                                |
| `theme`   | `'system'`    | 처음 테마예요. `'light'`, `'dark'`, `'system'` 중 하나이고, Settings에서 고른 테마가 우선해요.                                                                                                  |
| `hooks`   | `true`        | 앱이 시작되기 전에 프레임워크용 초기 훅을 설치해요. 앱에 자체 devtools 훅이 있어 충돌할 때만 끄세요.                                                                                            |
| `nonce`   | —             | 삽입하는 스크립트 태그에 붙일 CSP nonce예요. hinano는 이후에 추가하는 모든 것에 이 값을 다시 써요.                                                                                              |

Next.js 래퍼는 로컬 파일을 복사할 디렉터리인 `publicDir`(기본값 `public`)도 받아요.

## `HINANO` 환경 변수

`HINANO=true`나 `HINANO=false`는 어떤 연동이든 `enabled`보다 우선해요. 공유 설정을 고치지 않고도 개발자 한 명만 켜거나 끌 수 있고(예: `.env.local`), 스테이징 빌드 한 번만 켤 수도 있어요.

```sh
HINANO=true pnpm build
```
