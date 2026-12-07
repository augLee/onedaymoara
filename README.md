# 하루모아

일정, 할 일, 자유 메모, 하루 기록을 관리하는 단일 사용자용 웹 앱이다. 월간 캘린더에서 날짜를 고르면 그날의 일정, 마감 할 일, 기록이 함께 표시된다. 모든 할 일은 할 일 탭에서 관리하고, 자유 메모는 메모장에서 관리한다.

- 달력에 대한민국 공휴일과 대체공휴일을 표시한다. 현재 제공 범위는 2026~2027년이다.
- 할 일의 시작일과 마감일은 별도로 정할 수 있다. 오늘, 예정, 언제든지, 언젠가, 완료 보기에서 필요한 할 일을 고른다.
- 일정에 메모를 쓰고 매일, 매주, 매월, 매년 반복을 설정할 수 있다. 반복 종료일은 해당 날짜에 시작하는 회차까지 포함한다. 월간·연간 반복에서 없는 날짜는 건너뛴다. 수정과 삭제는 반복 일정 전체에 적용된다.

## Windows·Android·iPhone에서 같은 데이터 사용하기

MacBook Pro에서 하루모아를 실행하고, 개인 Tailscale 네트워크의 HTTPS 주소를 세 기기에서 함께 사용한다. SQLite 파일은 MacBook에 있고, 어느 기기에서 저장해도 같은 데이터를 조회한다.

1. [Tailscale](https://tailscale.com/download)을 MacBook과 사용할 기기에 설치하고 같은 개인 네트워크에 연결한다.
2. MacBook의 프로젝트 폴더에서 `npm run build -- --webpack && npm start`로 앱을 실행한다. 이전 서버가 있다면 그 터미널에서 `Control + C`로 먼저 종료한다.
3. MacBook의 다른 터미널에서 [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)를 설정한다. HTTPS 활성화 안내가 나오면 안내에 따라 활성화한다.

   ```bash
   tailscale serve --bg http://127.0.0.1:3000
   tailscale serve status
   ```

   Mac 앱을 설치했는데 `tailscale` 명령이 없으면 [CLI 설정](https://tailscale.com/docs/reference/tailscale-cli?tab=macos)을 따르거나 `/Applications/Tailscale.app/Contents/MacOS/Tailscale`을 명령 앞부분에 사용한다.

4. 각 기기에서 출력된 `https://….ts.net` 주소를 연다. 기기에 아이콘을 추가하려면 아래 메뉴를 사용한다.

   | 기기 | 앱으로 추가 |
   | --- | --- |
   | Windows | [Edge](https://support.microsoft.com/en-us/edge/install-manage-or-uninstall-apps-in-microsoft-edge)에서 `… → 추가 도구 → 앱 → 이 사이트를 앱으로 설치` |
   | Android | [Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)에서 `⋮ → 설치 또는 바로가기 만들기 → 설치` |
   | iPhone | [Safari](https://support.apple.com/guide/iphone/turn-a-website-into-an-app-iphea86e5236/ios)에서 `공유 → 홈 화면에 추가 → 웹 앱으로 열기` |

Windows에서 테스트 할 일을 등록하고 Android에서 목록을 다시 열어 확인한다. Android에서 완료 처리한 뒤 iPhone에서 완료 목록에 표시되는지 확인하면 세 기기가 같은 서버를 쓰는지 검증할 수 있다.

접속하려면 MacBook이 켜져 있고 잠자기 상태가 아니어야 하며, 앱 서버와 Tailscale이 실행 중이어야 한다. 개인 접속에는 Serve를 사용한다. Funnel은 주소를 공개 인터넷에 노출한다.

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

- 기본 DB는 프로젝트 폴더의 `data/planner.sqlite`이다. 앱에 처음 접속하면 폴더와 테이블이 자동으로 만들어진다.
- 저장 위치를 바꾸려면 `.env.example`을 `.env.local`로 복사하고 `PLANNER_DB_PATH`를 설정한다. 상대 경로는 명령을 실행한 폴더를 기준으로 해석한다. Windows 절대 경로에는 `C:/경로/planner.sqlite`처럼 슬래시를 쓸 수 있다.
- SQLite는 WAL을 사용한다. 파일 복사로 백업할 때는 먼저 실행 중인 앱 서버를 종료한다.
- 화면의 일정 시간은 서울 기준이다. 시간 지정 일정은 UTC로 저장한다. 종일 일정의 입력 종료일은 표시되는 마지막 날이며 DB에는 다음 날을 배타적 종료일로 저장한다. 마감일과 하루 기록은 날짜 값으로 저장한다.
- 실행 주소는 `127.0.0.1`이다. 이 버전은 개인 PC의 로컬 사용을 기준으로 한다.

## 검증

```powershell
npm run typecheck
npm run build
npm test
```

통합 테스트는 임시 SQLite 파일과 별도의 포트를 사용한다. 월말과 자정을 넘는 일정, 중복 하루 기록 검증, 네 종류의 서버 재시작 후 재조회, 수정과 삭제를 확인한다.

## 코드 구조

- `app/page.tsx`, `app/planner.tsx`, `app/editor.tsx`에 달력, 목록, 입력 화면을 둔다.
- `app/api/records/route.ts`의 Route Handler가 같은 출처의 JSON 변경 요청을 처리한다.
- `lib/storage.ts`에 입력 검증과 SQLite 읽기 및 저장을 둔다. `lib/calendar.ts`과 `lib/records.ts`의 날짜와 일정 해석을 화면과 서버에서 함께 사용한다.
