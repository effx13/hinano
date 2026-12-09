# 기여하기

버그 제보, 패널 아이디어, PR 모두 환영해요. 이 페이지는 요약본이에요. 전체 가이드는 [CONTRIBUTING-ko_KR.md](https://github.com/effx13/hinano/blob/main/CONTRIBUTING-ko_KR.md)에, 아키텍처와 코드 규칙은 [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md)에 있어요.

## 준비

Node.js 24와 pnpm 12가 필요해요.

```sh
git clone https://github.com/effx13/hinano.git
cd hinano
pnpm install
pnpm dev        # 빌드, 변경 감시, examples/의 모든 예제 서빙
pnpm dev basic  # 지정한 예제만 서빙
```

`pnpm dev`는 예제마다 LAN 주소를 출력해요. 같은 네트워크의 휴대폰에서 열 수 있어요.

## 명령어

| 명령어                           | 하는 일                                         |
| -------------------------------- | ----------------------------------------------- |
| `pnpm build`                     | `packages/*`와 `plugins/*` 빌드, 크기 예산 검사 |
| `pnpm test`                      | 단위 테스트(vitest)                             |
| `pnpm lint`                      | oxlint                                          |
| `pnpm format`                    | oxfmt                                           |
| `pnpm typecheck`                 | 모든 패키지에서 tsc                             |
| `pnpm check`                     | format:check, lint, build, typecheck, test      |
| `pnpm --filter @hinano/docs dev` | 이 문서 사이트                                  |
| `pnpm --filter @hinano/<name> …` | 패키지 하나의 스크립트                          |

PR을 보내기 전에 `pnpm check`를 실행하세요.

### E2E 테스트

`examples/*/e2e`의 테스트는 CDP로 headless Chrome을 휴대폰 뷰포트로 제어해요. `pnpm test`에는 포함되지 않아요. 예제의 개발 서버를 먼저 실행하고, 다른 셸에서 저장소 루트를 기준으로 테스트를 실행하세요.

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

필요한 서버와 플래그는 각 파일의 헤더 주석에 있어요. 변경 범위에 해당하는 테스트를 실행하세요. UI 변경은 `examples/basic/e2e/a11y.mjs`, 페이지에 영향을 주는 변경은 `examples/isolation/e2e/run.mjs`가 최소 기준이에요.

## 폴더 구조

```text
hinano/
├─ packages/   @hinano/<name>으로 배포하는 라이브러리
├─ plugins/    패널마다 패키지 하나, @hinano/plugin-<id>
├─ examples/   수동 테스트와 E2E 테스트용 데모 앱
├─ docs/       이 사이트 (영어는 루트, 한국어는 docs/ko/, 일본어는 docs/ja/)
└─ scripts/    개발 서버와 릴리스 보조 스크립트
```

### `packages/`

| 패키지                                      | 역할                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `devtools`                                  | 배포 번들 `@hinano/devtools`: `hinano.js`, `hinano-ui.js`, 크기 예산 |
| `core`                                      | 플러그인 호스트와 개발자 도구 셸(shadow root, 런처, 패널)            |
| `agent`                                     | 페이지 안의 CDP 방식 에이전트: 콘솔 수집, 평가, 원격 객체            |
| `protocol`                                  | 에이전트와 UI가 함께 쓰는 프로토콜 타입과 전송 계층                  |
| `hooks`                                     | 프레임워크보다 먼저 설치하는 작은 훅                                 |
| `plugin-kit`                                | 공개 플러그인 API와 도우미 함수                                      |
| `ui`                                        | 공용 Solid 컴포넌트와 테마                                           |
| `inspector`                                 | 프레임워크 플러그인이 함께 쓰는 컴포넌트 트리                        |
| `bundler-plugin`                            | Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt, Astro 연동    |
| `react`, `vue`, `svelte`, `solid`, `preact` | 바로 넣어 쓰는 `<HinanoDevtools />` 컴포넌트                         |
| `vite-config`                               | 빌드에서 함께 쓰는 비공개 Vite 설정                                  |

### `plugins/`

| 플러그인                                                                                                                                                                                | 종류                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `console`, `elements`, `network`, `resources`, `sources`, `info`, `settings`                                                                                                            | 기본 패널. `@hinano/devtools`의 의존성 |
| `react`, `vue`, `preact`, `solid`, `svelte`, `angular`, `redux`, `tanstack-query`, `tanstack-router`, `graphql`, `three`, `performance`, `sensors`, `rendering`, `animations`, `issues` | 추가 플러그인. 지연 번들로 배포        |
| `hello`                                                                                                                                                                                 | 비공개 예제 플러그인                   |

### `examples/`

예제는 모두 `pnpm dev`로 서빙하는 Vite 앱이고, E2E 테스트는 각 예제의 `e2e/`에 있어요. `examples/bundlers/`에는 번들러 연동마다 픽스처가 하나씩 있고, `node examples/bundlers/e2e.mjs`로 실행해요.

## 플러그인 추가하기 {#in-tree-plugins}

프레임워크, 상태 관리 라이브러리, 프로토콜처럼 다른 사람에게도 쓸모 있는 플러그인을 만들었다면 `plugins/` 아래에 추가하는 PR을 보내 주세요. 그러면 나머지 패키지와 함께 릴리스되고, CI에서 테스트되고, 플러그인 API가 바뀌면 함께 수정돼요. 사내 전용처럼 공개할 수 없는 플러그인은 저장소 밖에서 만들어 쓰면 돼요. 두 경우 모두 API는 [플러그인 만들기](../reference/writing-plugins)에 있어요.

`plugins/`에 들어가는 플러그인의 요건이에요.

- `plugins/<id>` 디렉터리의 `@hinano/plugin-<id>` 패키지. `plugins/redux`를 참고하세요.
- `package.json`의 `hinano.plugin` 매니페스트. `bundle`은 `registerPlugin`을 호출하는 단독 스크립트(`src/register.ts`의 빌드 결과)의 경로예요. `hook`은 선택 항목으로, 해당 초기 훅이 프레임워크를 감지하면 Settings에서 이 플러그인을 먼저 표시해요.

  ```json
  {
    "hinano": {
      "plugin": {
        "id": "redux",
        "name": "Redux",
        "description": "Redux actions, state, diffs and time travel",
        "bundle": "dist/redux.js",
        "hook": "redux"
      }
    }
  }
  ```

- `@hinano/devtools`의 `devDependencies`에 추가. 빌드가 번들을 `dist/plugins/<id>.js`로 복사하고, SRI 해시를 계산하고, **Settings › Integrations**에 표시해요.
- 작은 번들. `hinano.js`에 이미 들어 있는 모듈(`@hinano/agent`, `@hinano/protocol`, `@hinano/hooks`)은 번들에 복사하지 말고 공유 런타임에서 가져오세요. 번들 빌드 설정의 `shared: true`가 이 역할을 해요.
- 단위 테스트(`vitest`)와 `README.md`
- `docs/guide/plugins.md`, `docs/ko/guide/plugins.md`, `docs/ja/guide/plugins.md` 표의 항목
- changeset

## AI를 활용한 기여

AI 도구로 작성한 변경도 환영해요. 다만 작성자는 PR을 보내는 사람이고, 변경에 대한 책임도 작성자에게 있어요.

- AI 도구가 [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md)를 읽게 하세요. 변경은 이 문서를 따라야 해요.
- `pnpm check`가 통과해야 해요. 포맷, 린트, 빌드(크기 예산 포함), 타입 검사, 테스트를 실행해요.
- 변경 범위에 해당하는 E2E 테스트가 통과해야 해요.
- 배포되는 패키지를 수정했다면 changeset을 포함하세요.
- diff의 모든 줄을 직접 읽고 이해해야 해요. 각 줄이 왜 필요한지 설명할 수 있어야 해요.

검토하지 않은 생성 코드, AI가 생성한 장황한 설명, 포맷 변경이나 관계없는 리팩터링 같은 무관한 수정이 섞인 PR은 보내지 마세요.

## Changesets

배포되는 패키지를 수정하는 PR에는 changeset이 필요해요.

```sh
pnpm changeset
```

패키지와 버전 종류를 고르고, 변경 로그에 들어갈 사용자 관점의 한 줄 요약을 작성하세요. 비공개 패키지(`@hinano/vite-config`, `@hinano/plugin-hello`, 예제, 문서)에는 필요 없어요.

## PR

- `main`에서 브랜치를 만들고, PR 하나에는 주제 하나만 담으세요.
- 커밋 제목에는 타입 접두사를 쓰세요. 예: `feat:`, `fix:`, `docs:`, `ci:`
- PR 제목에도 같은 타입 접두사를 붙이세요(`feat: …`). CI가 검사해요. 배포되는 패키지를 바꿨는데 changeset이 없으면 CI가 실패하고(릴리스가 필요 없는 변경이면 `pnpm changeset --empty`를 실행하세요), 번들 크기 변화는 댓글로 알려 줘요.
- 무엇을 왜 바꿨는지 설명하고, 관련 이슈가 있으면 링크하세요.
- `docs/`, `docs/ko/`, `docs/ja/` 중 하나를 수정하면 나머지도 맞추세요.
- 리뷰를 요청하기 전에 `pnpm check`와 관련 E2E 테스트를 실행하세요.
