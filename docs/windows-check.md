# Windows 브라우저 검증

Windows의 Edge와 Chrome에서 조회·등록·수정이 되는지 확인한다. 자동 등록·수정 테스트는 임시 DB에서만 실행하고, 운영 주소에는 `@smoke`와 수동 확인만 한다. 실제로 확인한 결과만 적는다.

## 자동 테스트

Node.js 24.22.3과 Edge, Chrome이 설치된 PC의 PowerShell에서 실행한다. 브라우저를 따로 받을 필요는 없다. 저장소가 비공개면 GitHub 로그인이 필요하다.

```powershell
git clone https://github.com/augLee/onedaymoara.git
cd onedaymoara
npm ci
npm run build
npm run test:e2e
```

공개 주소에는 로그인 화면, 보안 헤더, 로그인 거부만 확인한다. 일부러 로그인에 실패하며 이름별 제한이 15분에 5회이므로 짧은 시간에 반복하지 않는다.

```powershell
$env:E2E_BASE_URL="https://….ts.net"
npm run test:e2e
Remove-Item Env:E2E_BASE_URL
```

## 수동 확인

공개 주소에서 Edge와 Chrome 각각 확인한다. 항목 제목은 `[테스트]`로 시작하고, 끝나면 모두 지운다.

| 구분 | 확인할 내용 | Edge | Chrome |
|---|---|---|---|
| 접속 | 로그인, 새로고침과 브라우저 재시작 후 로그인 유지, 로그아웃 | | |
| 조회 | 달력·할 일·메모장 표시, 글꼴, 125%·150% 배율에서 잘림 없음 | | |
| 등록 | 한글 IME로 제목 입력. 할 일 빠른 입력에서 조합 중 Enter를 눌러도 글자 누락·중복 등록 없음 | | |
| 수정 | 날짜·시간 선택창(오전/오후), 종일 전환, 수정 후 새로고침 | | |
| 단축키 | 한/영 상태별 N 키, Esc로 창 닫기 | | |
| 동기화 | 저장한 항목이 휴대폰에 보이고 서버 재시작 후에도 남음 | | |
| 앱 설치 | `이 사이트를 앱으로 설치` 후 실행 | | 해당 없음 |

## 두 계정 확인

운영 계정을 건드리지 않도록 Windows에서 임시 DB로 로컬 서버를 띄운다.

```powershell
$env:PLANNER_DB_PATH="$env:TEMP/haru-check/planner.sqlite"
$env:HARU_SETUP_CODE="r" * 40
npm start
```

http://127.0.0.1:3000 에서 Edge는 소유자로 등록하고(설정 코드는 `r` 40자), Chrome은 초대 코드로 배우자 계정을 만든다.

| 확인할 내용 | 결과 |
|---|---|
| 공동 일정을 서로 조회하고 수정한다 | |
| 상대의 개인 일정은 보이지 않는다 | |

`Ctrl + C`로 종료한 뒤 정리한다.

```powershell
Remove-Item Env:PLANNER_DB_PATH, Env:HARU_SETUP_CODE
Remove-Item -Recurse "$env:TEMP/haru-check"
```

## 실행 기록

| 날짜 | 커밋 | Windows | Edge | Chrome | 자동 테스트 | 공개 주소 smoke |
|---|---|---|---|---|---|---|
| | | | | | | |
