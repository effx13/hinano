# 기여하기

[English](./CONTRIBUTING.md) | 한국어

버그 제보, 패널 아이디어, PR 모두 환영합니다. 이 문서의 요약본과 저장소 폴더 구조는 문서 사이트의 [기여하기](https://effx13.github.io/hinano/ko/guide/contributing)에 있습니다.

## 준비

Node.js 24와 pnpm 12가 필요합니다.

```sh
pnpm install
pnpm dev        # 빌드, 변경 감시, examples/의 모든 예제 서빙
pnpm dev basic  # 지정한 예제만 서빙
```

`pnpm dev`를 실행하면 예제마다 LAN 주소가 출력되므로, 같은 네트워크에 있는 휴대폰에서 바로 열 수 있습니다.

## 명령어

```sh
pnpm build      # packages/*와 plugins/* 빌드, 크기 예산 검사
pnpm test       # 단위 테스트(vitest)
pnpm lint       # oxlint
pnpm format     # oxfmt
pnpm typecheck  # 모든 패키지에서 tsc
pnpm check      # format:check, lint, build, typecheck, test
```

패키지 하나만 작업할 때는 `pnpm --filter @hinano/plugin-network test`처럼 `pnpm --filter @hinano/<name> <script>`를 쓰세요. 문서 사이트는 `pnpm --filter @hinano/docs dev`로 실행합니다.

E2E 테스트는 `examples/*/e2e`에 있으며 `pnpm test`에는 포함되지 않습니다. CDP로 headless Chrome을 제어해 개발 서버를 대상으로 실행하므로, 먼저 `pnpm dev <예제>`로 서버를 띄운 다음 저장소 루트에서 테스트를 실행하세요.

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

필요한 서버와 플래그는 각 파일의 헤더 주석에 적혀 있습니다.

## 원칙

- 페이지를 오염시키지 않습니다. Hinano는 다른 사람의 사이트 안에서 실행되므로 전역 변수, 스타일, 프로토타입 변경이 밖으로 새어 나가면 안 됩니다. `examples/isolation/e2e/run.mjs`가 이를 검사합니다.
- 작게 유지합니다. 런타임에 주입되는 스크립트라서 1 kB도 중요합니다. 크기 예산은 `packages/devtools/scripts/size.mjs`에 있고, 예산을 넘으면 빌드가 실패합니다. 모든 코드는 트리 셰이킹이 가능해야 합니다.
- 모바일을 우선합니다. 터치 영역은 24px 이상, 텍스트 입력창은 iOS가 화면을 확대하지 않도록 16px 이상이어야 하고, 컨트롤에는 접근 가능한 이름이 있어야 합니다. axe 위반은 0건을 유지합니다(`examples/basic/e2e/a11y.mjs`).
- export하는 API에는 JSDoc을 작성합니다. 주석보다 명확한 이름을 우선합니다.
- `docs/`, `docs/ko/`, `docs/ja/` 중 하나를 수정하면 나머지도 함께 맞춥니다.

아키텍처와 코드 규칙은 [AGENTS.md](./AGENTS.md)에 더 자세히 나와 있습니다. 코딩 에이전트용 문서지만 사람이 개요를 파악하기에도 좋습니다.

## 플러그인 추가하기

프레임워크, 상태 관리 라이브러리, 프로토콜처럼 다른 사람에게도 쓸모 있는 플러그인을 만들었다면 `plugins/` 아래에 추가하는 PR을 보내 주세요. 저장소에 들어온 플러그인은 `@hinano/devtools`에 포함되어 릴리스되고 CI에서 테스트되며, 플러그인 API가 바뀌면 함께 수정됩니다.

`plugins/`에 넣을 플러그인은 다음 요건을 갖춰야 합니다.

- `plugins/<id>` 디렉터리의 `@hinano/plugin-<id>` 패키지. `@hinano/devtools`에 포함되어 배포되므로 `"private": true`로 설정합니다(`plugins/redux` 같은 기존 추가 플러그인 참고)
- `package.json`의 `"hinano": { "plugin": { id, name, description, bundle, hook? } }` 매니페스트와, `registerPlugin`을 호출하는 `src/register.ts`
- `@hinano/devtools`의 `devDependencies` 등록(빌드 시 `dist/plugins/<id>.js` 지연 번들로 포함되고 Settings › Integrations에 표시됨)
- `@hinano/devtools`의 `exports`에 `"./<id>"` 항목 추가(npm에서 `@hinano/devtools/<id>`로 import)
- 공유 런타임의 모듈을 중복해서 담지 않은 작은 번들
- 단위 테스트와 `README.md`
- `docs/guide/plugins.md`, `docs/ko/guide/plugins.md`, `docs/ja/guide/plugins.md` 표의 항목
- changeset

사내 전용처럼 공개할 수 없는 플러그인은 저장소 밖에서 만들어 쓰면 됩니다. 어느 쪽이든 API는 [플러그인 만들기](https://effx13.github.io/hinano/ko/reference/writing-plugins)에, 매니페스트 예시는 [기여하기](https://effx13.github.io/hinano/ko/guide/contributing#in-tree-plugins)에 있습니다.

## AI를 활용한 기여

AI 도구로 작성한 변경도 환영합니다. 다만 작성자는 PR을 보내는 사람이며, 변경에 따르는 책임도 작성자에게 있습니다.

- AI 도구가 [AGENTS.md](./AGENTS.md)를 읽게 하세요. 변경은 이 문서를 따라야 합니다.
- 포맷, 린트, 빌드(크기 예산 포함), 타입 검사, 테스트를 실행하는 `pnpm check`가 통과해야 합니다.
- 변경 범위에 해당하는 E2E 테스트가 통과해야 합니다. UI를 바꿨다면 `a11y`, 페이지에 영향을 주는 변경이라면 `isolation`이 최소 기준입니다.
- 배포되는 패키지를 수정했다면 changeset을 포함하세요.
- diff의 모든 줄을 직접 읽고 이해해야 하며, 각 줄이 왜 필요한지 설명할 수 있어야 합니다.

검토하지 않은 생성 코드, AI가 생성한 장황한 설명, 포맷 변경이나 리팩터링처럼 주제와 무관한 수정이 섞인 PR은 보내지 마세요.

## Changesets

배포되는 패키지를 수정하는 PR에는 changeset이 필요합니다.

```sh
pnpm changeset
```

패키지와 버전 종류를 고르고, 변경 로그에 들어갈 요약을 사용자 관점에서 한 줄로 작성하세요. npm에는 `devtools`, `plugin-kit`, `bundler-plugin`, `react`, `vue`, `svelte`, `solid`, `preact` 8개만 배포하고, 나머지 비공개 패키지는 그 안에 포함됩니다. 배포하는 패키지만 고르세요. 패널이나 내부 패키지를 바꿨다면 `@hinano/devtools`를, `agent`나 `protocol`을 바꿨다면 `@hinano/plugin-kit`을 고릅니다. `@hinano/vite-config`, `@hinano/plugin-hello`, 예제, 문서에는 필요하지 않습니다.

## PR

- `main`에서 브랜치를 만들고, PR 하나에는 주제 하나만 담으세요.
- 커밋 제목에는 기존 히스토리처럼 `feat:`, `fix:`, `docs:`, `ci:` 같은 타입 접두사를 쓰세요.
- PR 제목에도 같은 타입 접두사를 붙이세요(`feat: …`). CI가 이를 검사합니다. 배포되는 패키지를 바꿨는데 changeset이 없으면 CI가 실패하므로, 릴리스가 필요 없는 변경이라면 `pnpm changeset --empty`를 실행하세요. 번들 크기 변화는 PR 댓글로 안내됩니다.
- 무엇을 왜 바꿨는지 설명하고, 관련 이슈가 있으면 링크하세요.
- 리뷰를 요청하기 전에 `pnpm check`와 관련 E2E 테스트를 실행하세요.
