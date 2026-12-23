<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 하루모아 프로젝트 규칙

하루모아는 일정, 할 일, 자유 메모, 하루 기록을 관리하는 개인 웹 앱이다. Next.js App Router, TypeScript의 `strict` 모드, Tailwind CSS, Node.js 24, SQLite를 사용한다.

### 운영과 데이터

- 운영 서버는 집에 상시 두는 MacBook Pro다. 앱은 `127.0.0.1`에만 바인딩하고, Tailscale Funnel의 공개 HTTPS 주소로 휴대폰과 아무 PC에서 접속한다. 운영 절차는 `docs/macbook-server.md`를 따른다.
- 공개 인터넷에 노출된다는 전제로 변경한다. 보안 헤더(`next.config.ts`), 로그인 시도 제한(`lib/accounts.ts`, 이름별·주소별, 실패만 셈)을 약화하지 않는다.
- 실제 SQLite DB와 `.env.local`은 Git에 넣지 않는다. DB 구조를 바꾸기 전에 백업이 있는지 확인하고, 변경된 구조가 기존 데이터와 호환되는지 검증한다.

### 코드 변경 검증

- 작업을 마치면 이번 작업에 해당하는 변경만 커밋해 GitHub에 푸시하고 원격 반영을 확인한다. 코드 변경 시 아래 검증을 먼저 실행한다.

코드를 변경한 뒤 `npm run typecheck`, `npm run build`, `npm test`를 실행한다. 실제로 실행해 확인한 결과만 보고한다.

### 현재 우선순위

Windows 브라우저에서 조회, 등록, 수정이 되는지 먼저 확인한다. 화면 개선과 Google Calendar·Hermes 연동은 이후 단계로 둔다.

### 명령어

Node.js 24.4 이상 25 미만(`engines`)이 필요하다. 테스트는 `node:sqlite`와 `.ts` 직접 import를 사용한다.

- 개발 서버: `npm run dev` (127.0.0.1:3000)
- 운영 빌드·실행: `npm run build -- --webpack && npm start`
- 타입 검사: `npm run typecheck` (`next typegen` 후 `tsc --noEmit`)
- 테스트: `npm test` (`tests/*.test.mjs`를 순서대로 실행. 통합·보안·백업)
- 테스트 하나만: `node --test --test-name-pattern="<테스트 이름 일부>" tests/<파일>.test.mjs`
- 통합 테스트는 `tests/helpers/server.mjs`로 임시 DB에 `next start`를 띄우므로 먼저 `npm run build`가 필요하다. `PLANNER_TEST_DEV=1`을 주면 `next dev`로 띄운다.
- 브라우저 테스트: `npm run test:e2e` (Playwright, `tests/e2e/`, desktop·mobile 두 프로젝트. Windows에서는 설치된 Edge·Chrome을 쓰는 edge·chrome 두 프로젝트, `docs/windows-check.md`). 빌드가 필요하고, 처음 한 번 `npx playwright install --with-deps chromium`. `E2E_BASE_URL=<주소>`를 주면 그 서버에 `@smoke` 테스트만 실행한다.
- 백업: `PLANNER_DB_PATH=<경로> node scripts/backup.mjs <백업폴더> [보관개수]`

환경 변수(`.env.example`): `PLANNER_DB_PATH`(SQLite 경로), `HARU_SETUP_CODE`(최초 소유자 등록 시에만 사용). 실험할 때는 실제 DB와 다른 `PLANNER_DB_PATH`를 쓴다.

### 구조

용어 정의는 `CONTEXT.md`를 따른다.

- `app/page.tsx`: 서버 페이지. `currentMember()`로 세션을 확인하고, `readRecords()`·`readColors()`로 SQLite를 직접 읽어 `<Planner/>`에 넘긴다. 로그인 전이면 `<Account/>`를 보여 준다.
- 클라이언트 화면: `planner.tsx`(달력), `tasks.tsx`, `editor.tsx`, `account.tsx`, `colors.tsx`. 저장은 `/api/*`에 fetch한 뒤 `router.refresh()`로 다시 렌더링한다.
- API: `app/api/{records,session,colors}/route.ts`. 변경 요청은 `invalidRequest()`(Origin·Host·전달 프로토콜·JSON)를 통과해야 한다.
- `lib/storage.ts`: SQLite 접근의 중심. `readRecords`, `mutateRecord`, `readColors`/`saveColors`가 세션의 멤버와 범위(scope: all/private/shared)로 DB를 고른다.
- `lib/accounts.ts`: 멤버(슬롯 1·2), scrypt 비밀번호, 세션, 배우자 초대, 레거시 DB 이전.
- `lib/records.ts`(레코드 타입), `recurrence.ts`, `task-lists.ts`, `calendar.ts`, `holidays.ts`(2026~2027 공휴일)는 순수 함수 모듈이다.

### 저장 구조와 보안 규칙

자세한 백업·복구 절차는 `docs/architecture.md`에 있다.

- `PLANNER_DB_PATH` + `.v2` 폴더 하나가 한 설치다: `accounts.sqlite`(멤버·세션·초대), `owner/1.sqlite`(소유자 개인), `2.sqlite`(배우자 개인, 루트 바로 아래), `shared.sqlite`(공동 일정·메모만 허용), `owner/backup.sqlite`(이전 원본 스냅샷). 경로는 `lib/storage.ts`의 `database()` 기준이다.
- 저장소는 URL의 userId/spaceId를 쓰지 않고 `currentMember` 세션으로만 DB를 고른다.
- 항목마다 version이 있고 트랜잭션 안에서 확인한다. 동시 편집 시 나중 저장은 409로 거부한다.
- 기존 DB에 열을 추가할 때는 첫 접근 시 `.before-upgrade-` 스냅샷과 `integrity_check`를 먼저 수행하고, 기존 행에 기본값을 채운다. 스키마를 바꿀 때 이 패턴을 따른다.

### 참고 문서

`docs/architecture.md`, `docs/domain-model.md`, `docs/decisions.md`, `docs/design-system.md`, `docs/development-status.md`, `docs/roadmap.md`. `public/prototype.html`은 정적 달력 미리보기다.

## Agent skills

### Issue tracker

Use GitHub Issues in `augLee/onedaymoara`. Read `docs/agents/issue-tracker.md` before reading or publishing issues and specs.

### Triage labels

Read `docs/agents/triage-labels.md` when triaging an issue or setting its status.

### Domain docs

Read `docs/agents/domain.md` before exploring domain terminology or decisions.
