# 주요 결정

- 개인별 DB를 분리해 기존 날짜별 하루 기록 기본키를 보존한다. 운영 백업 단위는 파일 하나에서 폴더 전체로 늘어난다.
- Tailscale과 앱 로그인은 독립적이다. [OWASP 세션 지침](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)을 참고해 HttpOnly, SameSite Strict, HTTPS에서 Secure를 적용한다. 7일 만료이며 로그인과 등록 시 세션을 교체한다.
- 2026-12-20: 집에 상시 두는 MacBook Pro를 서버로 쓰고, Tailscale 앱 없이 휴대폰과 아무 PC에서 접속하도록 Tailscale Funnel로 공개한다. VPS 이전은 하지 않는다. 나중에 Mac mini로 옮길 때는 `.v2` 폴더와 launchd 설정만 옮긴다. 운영 절차는 `docs/macbook-server.md`.
- 공개에 맞춰 로그인 시도 제한을 설치 전체 분당 12회(성공 포함)에서 실패만 세는 방식으로 바꿨다. 15분 동안 이름별 5회, 접속 주소별 20회, 전체 200회다. 접속 주소는 `X-Forwarded-For`의 마지막 값이다. 로그인에 성공하면 그 이름의 실패 기록을 지운다. 모든 응답에 CSP(nonce 없는 방식), HSTS, X-Frame-Options 등 보안 헤더를 붙인다.
- [네이버 공식 IMAP 안내](https://help.naver.com/service/30029/contents/21344)에 따라 IMAP 사용 설정, 2단계 인증과 애플리케이션 비밀번호, imap.naver.com SSL 993이 필요하다. 현재 MailSource는 가상 후보만 반환하며 실제 비밀번호를 받지 않는다.
- 확정한 주 단위 구분선과 선택일 상세 패널을 적용하고 Pretendard Variable을 사용한다. 시안은 메모리에서만 동작한다.
