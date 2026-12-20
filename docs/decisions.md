# 주요 결정

- 개인별 DB를 분리해 기존 날짜별 하루 기록 기본키를 보존한다. 운영 백업 단위는 파일 하나에서 폴더 전체로 늘어난다.
- Tailscale과 앱 로그인은 독립적이다. [OWASP 세션 지침](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)을 참고해 HttpOnly, SameSite Strict, HTTPS에서 Secure를 적용한다. 7일 만료이며 로그인과 등록 시 세션을 교체한다. 시도 제한은 설치 전체 분당 12회다.
- [네이버 공식 IMAP 안내](https://help.naver.com/service/30029/contents/21344)에 따라 IMAP 사용 설정, 2단계 인증과 애플리케이션 비밀번호, imap.naver.com SSL 993이 필요하다. 현재 MailSource는 가상 후보만 반환하며 실제 비밀번호를 받지 않는다.
- 확정한 주 단위 구분선과 선택일 상세 패널을 적용하고 Pretendard Variable을 사용한다. 시안은 메모리에서만 동작한다.
