# 하루모아

일정, 할 일, 자유 메모, 하루 기록을 관리하는 개인·부부용 웹 앱이다. 월간 캘린더에서 날짜를 고르면 그날의 일정, 마감 할 일, 기록이 함께 표시된다. 모든 할 일은 할 일 탭에서 관리하고, 자유 메모는 메모장에서 관리한다.

- 달력에 대한민국 공휴일과 대체공휴일을 표시한다. 현재 제공 범위는 2026~2027년이다.
- 할 일의 시작일과 마감일은 별도로 정할 수 있다. 오늘, 예정, 언제든지, 언젠가, 완료 보기에서 필요한 할 일을 고른다.
- 일정에 메모를 쓰고 매일, 매주, 매월, 매년 반복을 설정할 수 있다. 반복 종료일은 해당 날짜에 시작하는 회차까지 포함한다. 월간·연간 반복에서 없는 날짜는 건너뛴다. 수정과 삭제는 반복 일정 전체에 적용된다.

## 달력과 할 일

- 일정마다 10가지 색 중 하나를 선택할 수 있다. 기본색은 내 공간 블루, 우리 공간 민트다.
- 달력 날짜를 더블클릭하면 해당 날짜에 일정을 추가한다. 연월을 눌러 연도를 입력하고 월을 선택한다. 모바일에서는 좌우로 쓸어 월을 이동한다. 여러 날에 걸친 일정은 한 주 안에서 이어서 표시한다. 하루에 두 줄을 넘으면 추가 개수가 표시된다.
- 저장한 메모를 열고 댓글을 입력한 뒤 저장하면 작성자와 서울 시각이 함께 표시된다. 메모를 삭제하면 댓글도 삭제된다.
- 우리 공간에서 할 일을 누르면 전체 보기로 이동한다. 할 일은 개인용이다. 시작일별로 묶고 시작일이 없으면 마감일을 쓴다. 예정 보기에서는 다음 시작일과 마감일 중 먼저 오는 날짜를 쓴다.
- 빠른 입력에서 오늘·내일·언젠가를 선택하거나 시작일과 마감일을 직접 지정한다. 선택한 바로가기 버튼을 다시 누르면 해제된다. Enter로 등록하고 Shift+Enter로 줄을 바꾼다.
- 할 일은 전체 또는 내 공간에서 관리한다. 날짜와 프로젝트가 없는 미완료 항목이 수집함에 모인다. 빠른 입력 후 Enter로 등록한다. 오늘 목록에서 등록하면 오늘, 예정 목록에서 등록하면 내일이 시작일이다.
- 할 일을 한 번 누르면 메모와 체크리스트가 펼쳐지며 바로 체크할 수 있다. 더블클릭하거나 펼친 뒤 수정 버튼을 누르면 편집한다. 현재 목록과 관계없이 완료 항목까지 제목·프로젝트·메모·체크 항목으로 검색한다. 오늘 시작으로 시작일을 변경할 수 있다. 완료 목록에서 체크를 해제하면 복원된다.
- 달력, 할 일, 메모장 화면에서 N 키로 새 항목을 연다. 미리보기의 저장은 새로고침 전까지만 유지된다.

## 2.0 시작하기

Node.js 24.4 이상 25 미만에서 `npm ci`를 실행한다. 새 설치와 이전 모두 서버에서 한 번만 최초 소유자를 등록한다. 운영 이전 전에는 [백업과 복구](docs/architecture.md)를 확인한다.

1. 기존 서버를 종료하고 SQLite 백업을 확보한다. 테스트 시에는 실제 파일과 다른 `PLANNER_DB_PATH`를 쓴다.
2. `node -p "require('node:crypto').randomBytes(32).toString('hex')"`로 로컬에서 임의 코드를 생성하고 .env.local의 HARU_SETUP_CODE에 넣는다. 코드와 DB를 외부에 공유하지 않는다.
3. `npm run dev` 또는 `npm run build -- --webpack && npm start` 후 http://127.0.0.1:3000 을 연다. 최초 소유자 등록에서 본인의 이름, 4자 이상 비밀번호, 설정 코드를 입력하고 기존 기록 귀속을 확인한다. 등록 후 설정 코드를 환경에서 지우고 재시작한다.
4. 소유자의 배우자 초대 버튼으로 15분 유효한 일회용 코드를 생성하고 **복사**를 눌러 전달한다. 배우자는 별도 브라우저에서 배우자 초대 수락을 선택한다. 재발급하면 기존 코드가 만료된다. 공유 중지는 배우자의 모든 세션을 폐기한다. 다시 로그인하면 본인 개인 공간만 사용할 수 있다.
5. 일정 추가 창에서 내 공간 또는 우리 공간을 선택하면 한 곳에만 저장된다. 전체와 내 공간에서는 내 공간이, 우리 공간에서는 우리 공간이 기본으로 선택된다. 메모장은 한 목록으로 표시한다. 새 메모는 기본적으로 개인용이며 작성 시 배우자와 함께 보기를 선택할 수 있다. 저장한 일정을 다시 열고 우리 공간에 추가를 누르면 공유할 값을 검토할 수 있다.

[달력 미리보기](public/prototype.html)는 파일을 직접 열거나 서버의 /prototype.html에서 확인한다. [디자인](docs/design-system.md) · [개발 현황](docs/development-status.md) · [로드맵](docs/roadmap.md)

## Windows·Android·iPhone에서 같은 데이터 사용하기

집에 두는 MacBook Pro가 서버다. [Tailscale Funnel](https://tailscale.com/kb/1311/tailscale-funnel)의 공개 HTTPS 주소로 접속하므로 사용하는 기기에는 Tailscale이 필요 없다. SQLite 파일은 MacBook에 있고, 어느 기기에서 저장해도 같은 데이터를 조회한다.

1. MacBook 서버 설정(자동 실행, 잠자기 방지, 백업, Funnel 공개)은 [MacBook 서버 운영](docs/macbook-server.md)을 따른다. 최초 소유자 등록을 마친 뒤 공개한다.
2. 각 기기에서 `tailscale funnel status`에 나온 `https://….ts.net` 주소를 연다. 기기에 아이콘을 추가하려면 아래 메뉴를 사용한다.

   | 기기 | 앱으로 추가 |
   | --- | --- |
   | Windows | [Edge](https://support.microsoft.com/en-us/edge/install-manage-or-uninstall-apps-in-microsoft-edge)에서 `… → 추가 도구 → 앱 → 이 사이트를 앱으로 설치` |
   | Android | [Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)에서 `⋮ → 설치 또는 바로가기 만들기 → 설치` |
   | iPhone | [Safari](https://support.apple.com/guide/iphone/turn-a-website-into-an-app-iphea86e5236/ios)에서 `공유 → 홈 화면에 추가 → 웹 앱으로 열기` |

Windows에서 테스트 할 일을 등록하고 Android에서 목록을 다시 열어 확인한다. Android에서 완료 처리한 뒤 iPhone에서 완료 목록에 표시되는지 확인하면 세 기기가 같은 서버를 쓰는지 검증할 수 있다.

접속하려면 MacBook이 켜져 있고 잠자기 상태가 아니어야 하며, 앱 서버와 Tailscale이 실행 중이어야 한다. 공개 주소는 누구나 열 수 있으므로 두 계정 모두 길고 고유한 비밀번호를 쓴다.

## Windows에서 별도로 실행

이 방식의 SQLite 데이터는 Windows PC에 따로 저장된다. 여러 기기에서 같은 데이터를 사용하려면 위의 개인 HTTPS 주소로 접속한다.

권장 버전은 Node.js **24.22.3**이다. ZIP을 풀고 PowerShell에서 다음 명령을 실행한다.

```powershell
cd personal-planner-mvp
node --version
npm ci
npm run dev
```

브라우저에서 **http://127.0.0.1:3000**을 연다. 종료하려면 PowerShell에서 Ctrl+C를 누른다. 같은 폴더에서 다시 실행하면 기존 데이터가 열린다.

배포용 빌드를 내 PC에서 실행하려면 개발 서버를 종료한 뒤 다음 명령을 사용한다.

```powershell
npm run build
npm start
```

## 저장 위치와 날짜

- 이전 원본 기본 위치는 `data/planner.sqlite`이며 새 저장소는 `data/planner.sqlite.v2/` 전체다.
- 첫 등록 전 저장 위치를 지정하려면 `.env.example`을 `.env.local`로 복사하고 `PLANNER_DB_PATH`를 설정한다. 상대 경로는 명령을 실행한 폴더를 기준으로 해석한다. Windows 절대 경로에는 `C:/경로/planner.sqlite`처럼 슬래시를 쓸 수 있다.
- SQLite는 WAL을 사용한다. 파일 복사로 백업할 때는 먼저 실행 중인 앱 서버를 종료한다.
- 화면의 일정 시간은 서울 기준이다. 시간 지정 일정은 UTC로 저장한다. 종일 일정의 입력 종료일은 표시되는 마지막 날이며 DB에는 다음 날을 배타적 종료일로 저장한다. 마감일과 하루 기록은 날짜 값으로 저장한다.
- 실행 주소는 `127.0.0.1`이다. 이 버전은 개인 PC의 로컬 사용을 기준으로 한다.

## 검증

```powershell
npm run typecheck
npm run build -- --webpack
npm test
npm run test:e2e
```

통합 테스트는 임시 SQLite 파일과 별도의 포트를 사용한다. 월말과 자정을 넘는 일정, 중복 하루 기록 검증, 네 종류의 서버 재시작 후 재조회, 수정과 삭제, 보안 헤더와 로그인 시도 제한, 백업 스크립트를 확인한다.

브라우저 테스트(Playwright)는 데스크톱과 휴대폰 화면에서 로그인, 일정 추가·수정·삭제, 할 일과 메모 작성, 가로 넘침을 확인한다. 처음 한 번 `npx playwright install --with-deps chromium`이 필요하다. 공개 주소에는 `E2E_BASE_URL=https://….ts.net npm run test:e2e`로 로그인 화면과 보안 헤더만 확인한다.

## 코드 구조

- `app/page.tsx`, `app/planner.tsx`, `app/editor.tsx`에 달력, 목록, 입력 화면을 둔다.
- `app/api/records/route.ts`의 Route Handler가 같은 출처의 JSON 변경 요청을 처리한다.
- `lib/storage.ts`에 입력 검증과 SQLite 읽기 및 저장을 둔다. `lib/calendar.ts`과 `lib/records.ts`의 날짜와 일정 해석을 화면과 서버에서 함께 사용한다.
