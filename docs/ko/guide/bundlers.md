# 번들러 플러그인

`@hinano/bundler-plugin`을 쓰면 앱 코드를 수정하지 않고 빌드 설정만으로 Hinano를 추가할 수 있습니다. `<head>` 맨 앞에 일반 `<script>`를 하나 삽입해 Hinano가 앱 코드보다 먼저 실행되게 하며, 기본 설정에서는 개발 서버나 watch 모드가 실행 중일 때만 동작합니다.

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

Vite 플러그인은 SvelteKit, React Router, Remix, Qwik, SolidStart처럼 Vite 개발 서버에서 HTML을 직접 렌더링하는 프레임워크도 지원합니다. webpack과 Rspack에서는 HTML을 생성하는 `html-webpack-plugin`이나 `HtmlRspackPlugin`이 필요합니다.

### Next.js

설정을 `withHinano`로 감싸고 `<head>` 맨 앞에 `<HinanoScript />`를 렌더링하세요. App Router와 Pages Router, Turbopack과 webpack에서 모두 동작합니다.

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

Pages Router에서는 `pages/_document.tsx`의 `<Head>` 안에 `<HinanoScript />`를 넣으세요. Hinano가 켜져 있는 동안에는 파일이 전용 `.gitignore`와 함께 `public/__hinano/`에 복사됩니다. 꺼져 있으면 `<HinanoScript />`는 아무것도 렌더링하지 않고 복사본도 삭제됩니다.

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

미들웨어가 모든 HTML 응답에 스크립트를 삽입하므로, 아일랜드가 어떤 프레임워크를 쓰든 하이드레이션 전에 Hinano가 먼저 로드됩니다.

### 그 밖의 환경

SSR 서버나 템플릿을 직접 작성했다면 태그를 문자열로 반환하는 `hinanoScriptTag()`를 쓰세요. 반환된 태그를 `<head>` 맨 앞에 넣고, 렌더링할 조건은 직접 정하면 됩니다.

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

`source: 'local'`을 쓴다면 `@hinano/devtools/dist`의 파일도 지정한 경로에서 제공해야 합니다.

## 옵션 {#options}

모든 연동이 같은 옵션을 받습니다.

| 옵션      | 기본값        | 설명                                                                                                                                                                                                                                                              |
| --------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled` | `'dev'`       | `'dev'`이면 개발 서버나 watch 모드에서만 Hinano를 추가하고 일회성 빌드에는 추가하지 않습니다. `true`와 `false`는 항상 켜거나 끕니다. 함수를 넘기면 `{ bundler, command, mode }`를 받아 빌드마다 결정합니다. [개발 모드의 기준](#what-counts-as-dev)을 참고하세요. |
| `source`  | `'local'`     | `'local'`이면 설치된 `@hinano/devtools` 파일을 앱과 같은 origin에서 제공하므로 오프라인과 `script-src 'self'`에서도 동작합니다. `'cdn'`이면 같은 버전을 jsDelivr에서 불러옵니다. 그 밖의 문자열은 스크립트 URL로 사용합니다.                                      |
| `path`    | `'__hinano/'` | 로컬 파일을 제공할 경로이며 앱의 base URL을 기준으로 합니다. 라우트와 겹칠 때만 바꾸세요.                                                                                                                                                                         |
| `plugins` | `[]`          | Hinano가 시작되면 불러올 연동의 id 목록입니다. 예: `['react', 'tanstack-query']`                                                                                                                                                                                  |
| `open`    | `false`       | 페이지가 로드되면 런처 버튼만 표시하는 대신 패널을 바로 엽니다.                                                                                                                                                                                                   |
| `theme`   | `'system'`    | 기본 테마를 `'light'`, `'dark'`, `'system'` 중 하나로 지정합니다. Settings에서 테마를 고르기 전까지만 적용되며, 고른 테마는 origin별로 저장되어 항상 우선합니다.                                                                                                  |
| `hooks`   | `true`        | 앱이 시작되기 전에 프레임워크용 초기 훅을 설치합니다. 앱의 자체 devtools 훅과 충돌할 때만 끄세요. 훅을 하나씩 끄려면 **Settings › Early hooks**를 쓰세요.                                                                                                         |
| `nonce`   | —             | 삽입하는 스크립트 태그에 붙일 CSP nonce입니다. Hinano가 이후에 추가하는 모든 요소에도 같은 값을 씁니다.                                                                                                                                                           |

Next.js 래퍼는 로컬 파일을 복사할 디렉터리인 `publicDir`(기본값 `public`)도 받습니다.

### 개발 모드의 기준 {#what-counts-as-dev}

`enabled: 'dev'`로 두면 도구가 `command: 'serve'`를 보고할 때 Hinano가 켜집니다. `enabled`에 넘긴 함수도 같은 값을 받습니다.

| 도구                     | `serve`                                                                             | `build`       |
| ------------------------ | ----------------------------------------------------------------------------------- | ------------- |
| Vite                     | `vite`(개발 서버)                                                                   | `vite build`  |
| webpack, Rspack, Rsbuild | watch 모드: `webpack serve`, `rspack serve`, `rsbuild dev`, dev 미들웨어, `--watch` | 일회성 빌드   |
| Rollup                   | watch 모드(`rollup -w`)                                                             | `rollup -c`   |
| Next.js                  | `next dev`                                                                          | `next build`  |
| Nuxt                     | `nuxt dev`                                                                          | `nuxt build`  |
| Astro                    | `astro dev`                                                                         | `astro build` |

webpack과 Rspack의 일회성 빌드에는 `mode: 'development'`여도 Hinano가 추가되지 않습니다. 이런 빌드에 Hinano를 넣으려면 `enabled: true`, `({ mode }) => mode !== 'production'` 같은 함수, 또는 `HINANO=true`를 쓰세요.

## `HINANO` 환경 변수

`HINANO=true`(또는 `1`)와 `HINANO=false`(또는 `0`)는 모든 연동에서 `enabled`보다 우선합니다. 공유 설정을 수정하지 않고도 개발자 한 명만, 또는 스테이징 빌드 한 번만 Hinano를 켜거나 끌 수 있습니다.

```sh
HINANO=true pnpm build
```

이 변수는 빌드 프로세스의 `process.env`에서 읽으므로, `.env` 파일에 적어도 되는지는 도구마다 다릅니다.

- **Next.js, Nuxt**: 설정 파일을 실행하기 전에 `.env` 파일을 `process.env`로 로드합니다. `.env.local`(Next.js)이나 `.env`(Nuxt)에 `HINANO=true` 한 줄을 추가하면 됩니다.
- **Vite, Astro, webpack, Rspack, Rsbuild, Rollup**: `.env` 파일을 `process.env`로 로드하지 않습니다. Vite와 Astro는 `.env` 파일을 앱 코드의 `import.meta.env`로만 노출하고, 나머지는 `.env` 파일을 아예 읽지 않습니다. 셸이나 npm 스크립트에서 변수를 지정하거나 `node --env-file=.env.local`처럼 파일을 직접 로드하세요.
