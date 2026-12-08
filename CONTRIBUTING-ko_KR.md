# 기여하기

[English](./CONTRIBUTING.md) | 한국어

hinano에 관심 가져 주셔서 고맙습니다. 버그 제보, 패널 아이디어, PR 모두 환영합니다.

## 준비

Node.js 24와 pnpm 12가 필요합니다.

```sh
pnpm install
pnpm dev        # 빌드, 변경 감시, examples/의 모든 예제 서빙
pnpm dev basic  # 일부 예제만 서빙
```

`pnpm dev`는 예제마다 LAN 주소를 함께 보여 줍니다. 같은 네트워크의 휴대폰에서 바로 열어 볼 수 있습니다.

## 검사

```sh
pnpm check      # 포맷, 린트, 빌드, 타입 검사, 단위 테스트
```

E2E 테스트는 `examples/*/e2e`에 있습니다. CDP로 Chrome을 띄워 개발 서버를 대상으로 돌기 때문에 먼저 `pnpm dev`를 실행한 다음, 예제 폴더에서 `node e2e/<file>.mjs`로 실행합니다.

## 원칙

- 페이지를 더럽히지 않습니다. hinano는 남의 사이트 안에서 돌아가므로 전역 변수, 스타일, 프로토타입 변경이 새어 나가면 안 됩니다. `examples/isolation`이 이걸 검사합니다.
- 작게 유지합니다. 스크립트를 런타임에 주입하기 때문에 1KB도 중요합니다. `packages/devtools/scripts/size.mjs`가 용량 예산을 검사하고, 모든 코드는 트리 셰이킹이 되어야 합니다.
- 모바일이 먼저입니다. 터치 영역은 24px 이상, iOS 확대를 막기 위해 입력창 글자는 16px 이상, axe 위반은 0개여야 합니다(`examples/basic/e2e/a11y.mjs`).
- 공개 API에는 JSDoc을 씁니다. 주석보다는 잘 지은 이름을 선호합니다.

## Changesets

배포되는 패키지를 바꾸는 PR에는 changeset이 필요합니다.

```sh
pnpm changeset
```

패키지와 버전 종류를 고르고 변경 로그에 들어갈 한 줄 요약을 적으면 됩니다.
