# 실행 구조와 복구

App Router의 동적 페이지와 records Route Handler는 currentMember로 같은 세션을 확인한다. 저장소는 멤버 번호와 검증된 범위로 SQLite 연결을 고른다. URL의 userId, spaceId는 사용하지 않는다. 변경 요청은 Origin과 Host, 전달된 프로토콜, JSON을 확인한다. Tailscale Funnel이 HTTPS와 원래 Host를 유지하는지, 접속자 주소를 `X-Forwarded-For`로 넘기는지 실기에서 확인한다(`docs/macbook-server.md` 6단계).

## 저장 구조

PLANNER_DB_PATH 뒤에 .v2를 붙인 폴더 전체가 하나의 설치다.

| 파일 | 내용 |
|---|---|
| accounts.sqlite | members(고정 슬롯 1·2, 이름, salt, scrypt 결과, 공유 활성 여부), sessions(토큰 해시·만료), invite, login_failures(이름·주소별 실패 시각, 15분 보관). attempts는 이전 버전 호환용으로 남은 빈 테이블 |
| owner/backup.sqlite | 이전 원본이 있을 때만 생성하는 초기 스냅샷 |
| owner/1.sqlite, 2.sqlite | 각자의 events, notes, tasks, journals. 소유자는 owner/1.sqlite, 배우자는 폴더 바로 아래 2.sqlite |
| shared.sqlite | 동일 스키마에서 일정·메모만 읽고 쓸 수 있음 |

첫 등록에서 원본을 읽기 전용으로 열어 임시 폴더에 VACUUM INTO로 백업과 작업본을 만든다. 네 테이블별 건수와 integrity_check를 검증한 뒤 폴더를 확정한다. 작업본 첫 접근에서 기존 누락 열과 location, version, author, editor를 추가한다. SQLite 트랜잭션 안에서 버전을 확인한다. 같은 항목을 동시에 편집하면 나중 저장은 409로 거부된다. 새로고침 전에 작성 내용을 따로 보존한다.

## 이전 및 복구 순서

1. Mac 서버와 다른 모든 쓰기 프로그램을 종료한다. 원본과 존재하는 -wal, -shm 파일, 기존 .v2 폴더 전체를 접근이 제한된 새 백업 위치에 함께 복사한다. 동일한 경로를 동시에 두 서버가 열지 않는다.
2. 별도 테스트 경로로 복원해 PLANNER_DB_PATH를 지정한다. 등록 전 원본 4종 건수와 등록 후 소유자 개인 DB 건수를 대조한다. 기존 서버와 새 서버를 번갈아 쓰면 자동 동기화되지 않는다.
3. 구버전으로 돌아갈 때는 서버를 끄고 별도 위치에서 이전 원본 또는 owner/backup.sqlite를 구버전 DB 경로로 복원한다. 이전 이후 변경분은 초기 스냅샷에 없다. 새 데이터는 별도로 보존한다.
4. 2.0 전체 복구 시에는 새 위치에 같은 시점의 .v2 전체를 복원한다. 계정 파일만 초기화하지 않는다. 복원된 accounts.sqlite에서 서버 시작 전 sessions와 invite를 비워 과거 세션과 초대 재사용을 막는다. integrity_check와 사용자별 건수를 확인하고 다시 로그인한다.
5. 폴더 확정 직후 계정 등록이 중단된 경우 새 소유자에게 재할당하지 않도록 등록이 차단된다. 남은 폴더를 별도 보관하고 검증한 백업으로 새 경로에서 재시도한다.

## 개인 설정과 할 일 확장

기존 개인 DB에 체크리스트 열이 없으면 첫 접근 시 같은 폴더에 .before-upgrade- 식별자가 붙은 SQLite 스냅샷을 만들고 무결성을 검사한다. 원래 tasks 행은 유지하면서 project와 memo에 빈 문자열, checklist에 빈 JSON 배열을 기본값으로 추가한다. 체크 항목은 한 할 일당 최대 100개이며 본문과 같은 버전 검사를 거친다.

개인 DB에 tasks.sortOrder가 없으면 같은 백업과 무결성 검사 후 정수 열을 추가한다. 기본값 NULL은 기존 정렬을 뜻한다. 순서 변경 시 세션 소유자의 DB에서 이동 구간의 ID와 버전을 한 트랜잭션으로 검증하고, 표시된 항목이 차지한 자리만 교환한다. 날짜와 완료 여부는 바꾸지 않는다. 검색에서 보이지 않는 항목은 제자리에 남는다.

공간 색상 설정(calendar_colors 테이블, /api/colors)은 2026-12-21에 없앴다. 공간 색은 내 공간 블루, 우리 공간 민트로 고정이다(`lib/colors.ts`의 spaceColor). 이전 버전이 만든 calendar_colors 테이블과 값은 지우지 않고 더 이상 읽지 않는다.


개인·공동 DB의 events.color는 0~9 사이의 색상 번호(`lib/colors.ts`의 palette 순서)를 저장한다. 일정에 지정한 색을 달력과 상세 목록에 표시하고 값이 NULL이면 공간 기본색을 사용한다. 기존 events 테이블을 확장하기 전에도 DB별 스냅샷과 무결성 검사를 수행한다. 신규 일정은 입력창의 shared 값으로 한 저장소만 선택하며 세션과 구성원 권한을 검증한다. 개인 일정을 공동으로 복사할 때는 원본 색상을 이관하지 않는다.

기존 개인·공동 DB의 notes에 comments 열이 없으면 첫 접근 시 해당 DB의 .before-upgrade- 스냅샷을 만들고 integrity_check를 통과한 뒤 빈 JSON 배열을 기본값으로 추가한다. 메모 저장 시 comment 한 건(최대 2,000자)을 받아 세션 이름과 서버 시각을 붙인다. 저장된 이력은 서버에서만 읽고 추가하며 본문과 같은 버전으로 충돌을 검사한다.
