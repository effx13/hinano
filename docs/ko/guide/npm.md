# npm 패키지

코드에서 직접 hinano를 시작하고 싶다면 `@hinano/devtools`를 설치하세요.

::: code-group

```sh [npm]
npm install -D @hinano/devtools
```

```sh [pnpm]
pnpm add -D @hinano/devtools
```

```sh [yarn]
yarn add -D @hinano/devtools
```

```sh [bun]
bun add -d @hinano/devtools
```

:::

## 개발 환경에서 시작하기

hinano를 시작하는 작은 모듈을 만들고, 엔트리 파일에서 **가장 먼저** import하세요. ES 모듈은 import한 순서대로 실행되니까, 앱의 나머지 코드가 로드되기 전에 hinano가 기록을 시작해요.

```ts
// src/devtools.ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

```ts
// src/main.ts
import './devtools'
import { createApp } from './app'

createApp()
```

`@hinano/devtools`는 그 자체로 부수 효과가 없어서, `import.meta.env.DEV`가 `false`면 번들러가 프로덕션 빌드에서 패키지 전체를 빼 버려요. Vite를 쓰지 않는다면 `process.env.NODE_ENV !== 'production'`이나 직접 만든 플래그를 쓰세요.

## 요청할 때만 불러오기 {#load-it-only-when-asked}

실제 사용자가 쓰는 빌드에도 넣어 두고 `?debug` 같은 조건으로만 켜고 싶다면 동적 import를 쓰세요. 별도 청크로 분리되어 조건이 참일 때만 내려받아요.

```ts
if (new URLSearchParams(location.search).has('debug')) {
  import('@hinano/devtools').then(({ init }) => init({ defaultOpen: true }))
}
```

대신 타이밍을 포기해야 해요. 청크가 도착하기 전에 일어난 일은 기록되지 않고, 프레임워크 패널은 훅을 더 일찍 설치해야 할 수도 있어요(아래 참고).

## 플러그인 추가하기

프레임워크와 라이브러리 연동은 별도 패키지예요. 필요한 것만 import해서 `init`에 넘기세요.

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/plugin-react'
import { tanstackQueryPlugin } from '@hinano/plugin-tanstack-query'
import { queryClient } from './query'

init({
  plugins: [reactPlugin, tanstackQueryPlugin({ client: queryClient })],
})
```

스크립트 태그 빌드와 달리 npm 빌드는 Settings에 연동 목록을 보여 주지 않아요. import하지 않은 연동 코드는 앱에 들어 있지 않기 때문이에요. 전체 패키지 이름은 [추가 플러그인](./plugins)에서 확인하세요.

## 초기 훅

React, Vue, Preact, Solid, Svelte, Redux, three.js 같은 프레임워크 패널은 프레임워크가 로드되기 전에 작은 훅이 미리 설치돼 있어야 초기화 때 만들어진 루트까지 볼 수 있어요. `init()`이 알아서 설치해 주지만, 프레임워크보다 늦게 `init()`을 호출한다면 그 대신 `installEarlyHooks()`를 가장 먼저 호출하세요.

```ts
import { installEarlyHooks } from '@hinano/devtools'

installEarlyHooks()
```

**Settings › Early hooks**에서 끈 훅은 설치하지 않고, 이미 설치된 훅은 건드리지 않아요.

## 패널 고르기

`defaults: false`를 넘기지 않는 한 `init`은 항상 기본 패널(Console, Elements, Network, Resources, Sources, Performance, Issues, Info, Settings)을 포함해요. 걸러 내거나 순서를 바꾸고 싶다면 `defaultPlugins()`를 쓰세요.

```ts
import { defaultPlugins, init } from '@hinano/devtools'

init({
  defaults: false,
  plugins: defaultPlugins().filter((plugin) => plugin.id !== 'sources'),
})
```

## 인스턴스 다루기

`init`은 실행 중인 [인스턴스](../reference/api#hinanoinstance)를 돌려줘요. 다른 곳에서는 `get()`으로 꺼내 쓰고, `destroy()`를 호출하면 hinano를 제거하고 감쌌던 페이지 API도 원래대로 돌려놔요.

```ts
import { destroy, get } from '@hinano/devtools'

get()?.show('network')
destroy()
```

hinano가 실행 중일 때 `init`을 다시 호출하면 같은 인스턴스를 돌려주고 새 옵션은 무시해요. 다시 시작하려면 먼저 `destroy()`를 호출하세요. 전체 옵션과 메서드는 [API 레퍼런스](../reference/api)에 있어요.
