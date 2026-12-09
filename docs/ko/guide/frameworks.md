# 프레임워크 컴포넌트

컴포넌트 트리에서 hinano를 추가하려면 프레임워크별 `<HinanoDevtools />` 컴포넌트를 쓰세요. 컴포넌트는 트리에 아무것도 렌더링하지 않고, 개발자 도구는 자체 요소를 따로 추가해요.

모든 컴포넌트에 공통인 동작이 두 가지 있어요.

- **프로덕션에서는 제거돼요.** 개발 환경이 아니면(`process.env.NODE_ENV !== 'development'`, Svelte는 `esm-env`의 `DEV` 플래그) 빈 컴포넌트가 되고, 번들러가 hinano 모듈을 모두 제거해요. 스테이징 빌드처럼 의도적으로 포함하려면 `<패키지>/production`에서 import하세요.
- **지연 로딩해요.** 개발자 도구 코드는 동적 `import()`로 불러오므로 첫 렌더링을 막지 않아요.

## Props {#props}

모든 컴포넌트가 같은 props를 받아요. `agent`를 제외한 [`init` 옵션](../reference/api#options) 전체예요. 첫 인스턴스가 마운트될 때 한 번만 읽고, 이후 변경은 반영하지 않아요.

| Prop                         | 설명                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| `defaultOpen`                | 런처 버튼만 표시하지 않고 창을 연 상태로 시작해요.                                     |
| `theme`                      | 기본 테마. `'light'`, `'dark'`, `'system'` 중 하나. Settings에서 고른 테마가 우선해요. |
| `plugins`                    | 추가할 플러그인. `@hinano/plugin-*` 연동이나 직접 만든 플러그인.                       |
| `nonce`                      | hinano가 추가하는 스크립트와 스타일에 쓸 CSP nonce.                                    |
| `container`                  | 개발자 도구의 호스트 요소를 추가할 요소. 기본값은 `<html>`.                            |
| `hooks`                      | `false`이면 프레임워크용 초기 훅을 설치하지 않아요.                                    |
| `defaults`                   | `false`이면 기본 패널 없이 `plugins`만으로 시작해요.                                   |
| `manifests`, `pluginBaseUrl` | 나중에 id로 불러올 번들 플러그인과 그 파일의 제공 위치. 쓸 일이 거의 없어요.           |

`@hinano/react`에는 아래에서 설명하는 `react` prop이 하나 더 있어요. Vue 템플릿에서는 props를 kebab-case로 쓰고, 문자열이 아닌 값은 `:default-open="true"`처럼 바인딩하세요.

## React

```sh
npm install -D @hinano/react
```

```tsx
// main.tsx
import '@hinano/react/hook'
import { createRoot } from 'react-dom/client'
import { HinanoDevtools } from '@hinano/react'

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <HinanoDevtools />
  </>,
)
```

React 탭(컴포넌트 트리, props, 훅, 프로파일러)이 기본으로 포함돼요. 빼려면 `react={false}`를 넘기세요. React 탭은 `react-dom`이 로드되기 전에 React DevTools 훅이 있어야 동작하고, 첫 줄의 `@hinano/react/hook` import가 이 훅을 설치해요. [번들러 플러그인](./bundlers)을 쓴다면 생략해도 돼요. 패키지에 `'use client'`가 선언돼 있어서 Next.js 레이아웃에서도 쓸 수 있어요.

## Vue

```sh
npm install -D @hinano/vue
```

```vue
<!-- App.vue -->
<script setup lang="ts">
import { HinanoDevtools } from '@hinano/vue'
</script>

<template>
  <RouterView />
  <HinanoDevtools theme="dark" />
</template>
```

앱 플러그인으로 설치해도 돼요.

```ts
import { createApp } from 'vue'
import { HinanoPlugin } from '@hinano/vue'

createApp(App).use(HinanoPlugin, { defaultOpen: true }).mount('#app')
```

## Svelte

Svelte 4와 5, SvelteKit에서 동작해요.

```sh
npm install -D @hinano/svelte
```

```svelte
<!-- src/routes/+layout.svelte -->
<script>
  import { HinanoDevtools } from '@hinano/svelte'
</script>

<slot />
<HinanoDevtools theme="dark" />
```

## Solid

```sh
npm install -D @hinano/solid
```

```tsx
import { render } from 'solid-js/web'
import { HinanoDevtools } from '@hinano/solid'

render(
  () => (
    <>
      <App />
      <HinanoDevtools defaultOpen />
    </>
  ),
  document.getElementById('root')!,
)
```

스크립트 태그나 번들러 플러그인으로 hinano를 불러온다면, `render` 전에 `@hinano/solid`의 `attachSolid()`를 호출해서 Solid 개발 빌드를 Solid 패널에 연결하세요.

## Preact

```sh
npm install -D @hinano/preact
```

```tsx
import { render } from 'preact'
import { HinanoDevtools } from '@hinano/preact'

render(
  <>
    <App />
    <HinanoDevtools defaultOpen />
  </>,
  document.getElementById('root')!,
)
```

## 프레임워크 패널

React를 제외하면 컴포넌트가 프레임워크 패널을 자동으로 추가하지 않아요. `plugins`로 넘기세요. 예를 들어 `@hinano/plugin-vue`의 `vuePlugin`은 `plugins={[vuePlugin]}`으로 넘겨요. 프레임워크 패널은 프레임워크가 로드되기 전에 hinano의 훅이 설치돼 있어야 가장 많은 정보를 보여 줘요. 트리가 비어 있다면 앱보다 먼저 실행되는 [번들러 플러그인](./bundlers)이나 [스크립트 태그](./script-tag)를 함께 쓰세요. 자세한 내용은 [추가 플러그인](./plugins)을 참고하세요.

## Strict Mode와 핫 리로드

컴포넌트는 참조 횟수를 세요. 첫 컴포넌트가 마운트될 때 hinano가 시작되고, 마지막 컴포넌트가 언마운트된 뒤 한 태스크가 지나면 종료돼요. React Strict Mode의 이중 마운트나 HMR 중에도 같은 인스턴스와 로그가 유지돼요.
