<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 하루모아 프로젝트 규칙

하루모아는 일정, 할 일, 자유 메모, 하루 기록을 관리하는 개인 웹 앱이다. Next.js App Router, TypeScript의 `strict` 모드, Tailwind CSS, Node.js 24, SQLite를 사용한다.

### 운영과 데이터

- 운영 서버는 MacBook Pro다. 앱은 기본적으로 `127.0.0.1`에 바인딩하고, 다른 기기에서는 Tailscale Serve의 개인 HTTPS 주소로 접속한다.
- 실제 SQLite DB와 `.env.local`은 Git에 넣지 않는다. DB 구조를 바꾸기 전에 백업이 있는지 확인하고, 변경된 구조가 기존 데이터와 호환되는지 검증한다.

### 코드 변경 검증

코드를 변경한 뒤 `npm run typecheck`, `npm run build`, `npm test`를 실행한다. 실제로 실행해 확인한 결과만 보고한다.

### 현재 우선순위

Windows 브라우저에서 조회, 등록, 수정이 되는지 먼저 확인한다. 화면 개선과 Google Calendar·Hermes 연동은 이후 단계로 둔다.

## Agent skills

### Issue tracker

Use GitHub Issues in `augLee/onedaymoara`. Read `docs/agents/issue-tracker.md` before reading or publishing issues and specs.

### Triage labels

Read `docs/agents/triage-labels.md` when triaging an issue or setting its status.

### Domain docs

Read `docs/agents/domain.md` before exploring domain terminology or decisions.
