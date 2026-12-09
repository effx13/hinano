# 기여하기

[English](./CONTRIBUTING.md) | 한국어

버그 제보, 패널 아이디어, PR 모두 환영해요. 문서 사이트의 [기여하기](https://effx13.github.io/hinano/ko/guide/contributing)에 이 문서의 요약본과 저장소 폴더 구조가 있어요.

## 준비

Node.js 24와 pnpm 12가 필요해요.

```sh
pnpm install
pnpm dev        # 빌드, 변경 감시, examples/의 모든 예제 서빙
pnpm dev basic  # 지정한 예제만 서빙
```

`pnpm dev`는 예제마다 LAN 주소를 출력해요. 같은 네트워크의 휴대폰에서 열 수 있어요.

## 명령어

```sh
pnpm build      # packages/*와 plugins/* 빌드, 크기 예산 검사
pnpm test       # 단위 테스트(vitest)
pnpm lint       # oxlint
pnpm format     # oxfmt
pnpm typecheck  # 모든 패키지에서 tsc
pnpm check      # format:check, lint, build, typecheck, test
```

패키지 하나만 작업할 때는 `pnpm --filter @hinano/<name> <script>`를 쓰세요. 예: `pnpm --filter @hinano/plugin-network test`. 문서 사이트는 `pnpm --filter @hinano/docs dev`로 실행해요.

E2E 테스트는 `examples/*/e2e`에 있고, `pnpm test`에 포함되지 않아요. CDP로 headless Chrome을 제어해서 개발 서버를 대상으로 실행하므로, 먼저 `pnpm dev <예제>`를 실행한 다음 저장소 루트에서 테스트를 실행하세요.

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

필요한 서버와 플래그는 각 파일의 헤더 주석에 있어요.

## 원칙

- 페이지를 오염시키지 않아요. hinano는 다른 사람의 사이트 안에서 실행되므로 전역 변수, 스타일, 프로토타입 변경이 새어 나가면 안 돼요. `examples/isolation/e2e/run.mjs`가 검사해요.
- 작게 유지해요. 스크립트를 런타임에 주입하므로 1 kB도 중요해요. 크기 예산은 `packages/devtools/scripts/size.mjs`에 있고, 넘으면 빌드가 실패해요. 모든 코드는 트리 셰이킹이 가능해야 해요.
- 모바일 우선. 터치 영역은 24px 이상, 텍스트 입력창은 iOS가 확대하지 않도록 16px 이상, 컨트롤에는 접근 가능한 이름, axe 위반은 0건(`examples/basic/e2e/a11y.mjs`).
- export하는 API에는 JSDoc을 작성해요. 주석보다 명확한 이름을 우선해요.
- `docs/`, `docs/ko/`, `docs/ja/` 중 하나를 수정하면 나머지도 맞춰요.

아키텍처와 코드 규칙은 [AGENTS.md](./AGENTS.md)에 더 자세히 있어요. 코딩 에이전트용 문서지만 사람이 읽기에도 좋은 개요예요.

## 플러그인 추가하기

프레임워크, 상태 관리 라이브러리, 프로토콜처럼 다른 사람에게도 쓸모 있는 플러그인을 만들었다면 `plugins/` 아래에 추가하는 PR을 보내 주세요. 그러면 나머지 패키지와 함께 릴리스되고, CI에서 테스트되고, 플러그인 API가 바뀌면 함께 수정돼요.

`plugins/`에 들어가는 플러그인의 요건이에요.

- `plugins/<id>` 디렉터리의 `@hinano/plugin-<id>` 패키지. `plugins/redux` 같은 기존 추가 플러그인을 참고하세요.
- `package.json`의 `"hinano": { "plugin": { id, name, description, bundle, hook? } }` 매니페스트와, `registerPlugin`을 호출하는 `src/register.ts`
- `@hinano/devtools`의 `devDependencies`에 추가. 빌드가 `dist/plugins/<id>.js` 지연 번들로 포함하고 Settings › Integrations에 표시해요.
- 공유 런타임의 모듈을 중복해서 담지 않은 작은 번들
- 단위 테스트와 `README.md`
- `docs/guide/plugins.md`, `docs/ko/guide/plugins.md`, `docs/ja/guide/plugins.md` 표의 항목
- changeset

사내 전용처럼 공개할 수 없는 플러그인은 저장소 밖에서 만들어 쓰면 돼요. 두 경우 모두 API는 [플러그인 만들기](https://effx13.github.io/hinano/ko/reference/writing-plugins)에 있고, 매니페스트 예시는 [기여하기](https://effx13.github.io/hinano/ko/guide/contributing#in-tree-plugins)에 있어요.

## AI를 활용한 기여

AI 도구로 작성한 변경도 환영해요. 다만 작성자는 PR을 보내는 사람이고, 변경에 대한 책임도 작성자에게 있어요.

- AI 도구가 [AGENTS.md](./AGENTS.md)를 읽게 하세요. 변경은 이 문서를 따라야 해요.
- `pnpm check`가 통과해야 해요. 포맷, 린트, 빌드(크기 예산 포함), 타입 검사, 테스트를 실행해요.
- 변경 범위에 해당하는 E2E 테스트가 통과해야 해요. UI 변경은 `a11y`, 페이지에 영향을 주는 변경은 `isolation`이 최소 기준이에요.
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
- 커밋 제목에는 기존 히스토리처럼 타입 접두사를 쓰세요. 예: `feat:`, `fix:`, `docs:`, `ci:`
- PR 제목에도 같은 타입 접두사를 붙이세요(`feat: …`). CI가 검사해요. 배포되는 패키지를 바꿨는데 changeset이 없으면 CI가 실패하고(릴리스가 필요 없는 변경이면 `pnpm changeset --empty`를 실행하세요), 번들 크기 변화는 댓글로 알려 줘요.
- 무엇을 왜 바꿨는지 설명하고, 관련 이슈가 있으면 링크하세요.
- 리뷰를 요청하기 전에 `pnpm check`와 관련 E2E 테스트를 실행하세요.
