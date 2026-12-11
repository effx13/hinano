# 2.0으로 옮기기

Hinano 2.0은 npm 패키지를 50개에서 8개로 줄였습니다. 패널이 모두 `@hinano/devtools`에 포함되므로 패키지 하나만 설치하면 됩니다. 바뀐 것은 import 경로뿐이며, 패널과 옵션, 플러그인 API는 1.1과 같습니다.

| 사용 방식               | 할 일                                                        |
| ----------------------- | ------------------------------------------------------------ |
| 스크립트 태그, 북마클릿 | URL의 `@hinano/devtools@1`을 `@hinano/devtools@2`로 바꿉니다 |
| 번들러 플러그인         | `@hinano/bundler-plugin`을 업데이트합니다                    |
| 프레임워크 컴포넌트     | 업데이트하고, 넘기는 플러그인이 있으면 import를 바꿉니다     |
| npm의 `init()`          | `@hinano/devtools`를 업데이트하고 아래처럼 import를 바꿉니다 |
| 직접 만든 플러그인      | [플러그인 제작자](#plugin-authors)를 참고하세요              |

## import 바꾸기

`package.json`에서 `@hinano/plugin-*` 패키지(`@hinano/plugin-kit` 제외)와 아래 표의 다른 패키지를 지우고 새 경로에서 import하세요.

| 1.x                                   | 2.0                                                     |
| ------------------------------------- | ------------------------------------------------------- |
| `@hinano/plugin-<id>`                 | `@hinano/devtools/<id>`                                 |
| `@hinano/plugin-<id>/bundle`          | `@hinano/devtools/plugins/<id>.js`                      |
| `@hinano/plugin-network/agent`        | `@hinano/devtools/network`                              |
| `@hinano/core`                        | `@hinano/devtools`                                      |
| `@hinano/hooks`, `@hinano/hooks/auto` | `@hinano/devtools/hooks`, `@hinano/devtools/hooks/auto` |
| `@hinano/agent`                       | `@hinano/plugin-kit/agent`                              |
| `@hinano/protocol`                    | `@hinano/plugin-kit/protocol`                           |

예를 들면 다음과 같습니다.

```ts
import { swrPlugin } from '@hinano/plugin-swr' // [!code --]
import { swrPlugin } from '@hinano/devtools/swr' // [!code ++]
```

기존 패키지는 npm에 남아 있지만 더는 업데이트되지 않습니다. 2.0과 섞어 쓰면 Hinano 내부 코드가 앱에 두 벌 들어가므로 함께 쓰지 마세요.

## 플러그인 제작자 {#plugin-authors}

- `@hinano/plugin-kit`을 2.0으로 업데이트하세요. `@hinano/agent`와 `@hinano/protocol`은 이제 의존성이 아니라 `@hinano/plugin-kit`에 포함됩니다.
- 모듈 확장 선언을 `declare module '@hinano/protocol'`에서 `declare module '@hinano/plugin-kit/protocol'`로 바꾸세요. `@hinano/plugin-kit`을 확장하는 선언은 그대로 둡니다.
- 다른 패널의 서비스와 명령 타입이 필요하다면 `import type {} from '@hinano/plugin-network'`를 `import type {} from '@hinano/devtools/network'`로 바꾸세요.
- `@hinano/ui`와 `@hinano/inspector`, `@hinano/core`의 `loadScript`와 `scriptBase`는 내부용으로 바뀌었으며 대체 경로가 없습니다.
