# 소개

hinano는 모바일 브라우저용 인페이지 개발자 도구예요. 페이지에 스크립트 하나를 추가하면 플로팅 버튼이 생기고, 버튼을 누르면 Chrome DevTools와 비슷한 패널이 열려요. Console, Elements, Network, Resources, Sources, Performance, Issues, Info, Settings가 기본으로 들어 있고, 앱에서 쓰는 프레임워크와 라이브러리용 패널을 추가할 수 있어요.

고객의 iPhone에서만 재현되는 버그, 인앱 브라우저 안의 페이지, Android 태블릿으로 받은 QA 빌드, 내가 관리하지 않는 사이트를 잠깐 들여다볼 때처럼 devtool을 연결하기 어려울 때 쓰기 좋아요.

## 왜 hinano인가요? {#why-hinano}

휴대폰에서 페이지를 디버깅하는 방법은 이미 두 가지가 널리 쓰여요. hinano는 어느 쪽도 대체하지 않고, 둘 사이의 빈틈을 채워요.

### eruda와 비교하면

[eruda](https://github.com/liriliri/eruda)는 인페이지 개발자 도구를 널리 알린 프로젝트예요. hinano는 그 후속작을 만들려는 시도에서 시작했어요. 목표는 같고, 선택한 트레이드오프가 달라요.

- **익숙한 UI.** 패널 구성이 Chrome DevTools와 거의 같아서 새로 익힐 것이 적어요.
- **작은 초기 로드.** 앱보다 먼저 실행되는 코드는 gzip 기준 16 kB 미만의 수집 스크립트뿐이에요. UI는 hinano가 시작할 때, 각 패널은 처음 열 때 불러와요.
- **페이지 시작부터 기록.** 스크립트가 실행된 시점부터 콘솔 출력, 에러, 네트워크 요청을 기록해요. UI가 뜨기 전에 일어난 일도 남아요.
- **프레임워크 패널.** React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack, GraphQL, three.js 연동과 Sensors, Rendering, Animations 도구가 같은 패키지에 들어 있고, 필요할 때 불러와요.
- **격리.** UI는 shadow root 안에 있어요. 패널에서 생긴 탭과 스크롤은 페이지로 버블링되지 않고, 페이지에 스타일을 추가하지 않으며, 공개 전역 변수는 하나예요. 이 동작은 일부러 적대적으로 만든 페이지를 대상으로 한 전용 E2E 테스트로 검증해요.
- **터치 입력.** 터치 영역은 24px 이상이고, 텍스트 입력창에 포커스해도 iOS가 화면을 확대하지 않아요.

### 원격 디버깅과 비교하면

Chrome 원격 디버깅(`chrome://inspect`)과 Safari 웹 속성 보기는 휴대폰 페이지에 데스크톱 DevTools 전체를 연결해요. 쓸 수 있는 상황이라면 이쪽이 가장 좋아요. 다만 케이블이나 페어링, 옆에 둔 데스크톱, 디버깅을 허용하는 브라우저가 필요해요. 다음 경우에는 쓸 수 없어요.

- 디버깅을 켜 두지 않은 인앱 브라우저와 WebView
- 데스크톱 환경이 없는 테스터, 디자이너, 고객
- 다른 사람이 들고 있는 기기. 링크를 열거나 북마크를 눌러 달라고 부탁하는 것만 가능할 때

hinano는 페이지 안에서만 동작하므로 페이지만 있으면 돼요.

## 동작 방식

일찍 실행해야 하는 부분을 작게 유지하려고 파일을 나눴어요.

1. `hinano.js`가 가장 먼저 실행돼요. 콘솔 출력, 에러, 네트워크 활동을 기록하는 페이지 에이전트, Issues 패널에 표시할 CSP 위반과 로드 실패를 담는 작은 버퍼, 프레임워크 패널이 나중에 React나 Vue 등을 찾는 데 쓰는 작은 훅을 설치해요.
2. 개발자 도구가 시작되면 `hinano-ui.js`를 SRI(Subresource Integrity)로 검증해서 불러와요. 셸과 Console, Settings가 들어 있어요.
3. 나머지 패널(Elements, Network, Resources, Sources, Performance, Issues, Info)은 각각 별도 파일이고, 탭을 처음 열 때 불러와요. Issues는 페이지에 표시할 문제가 생기면 탭을 열지 않아도 불러와요.
4. React나 TanStack Query 같은 추가 연동은 Settings에 목록으로 표시되고, 켰을 때만 불러와요.

다음: [설치 방법 고르기](./installation)
