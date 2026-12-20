// E2E 전용 임시 계정. 테스트 서버의 임시 DB에만 존재한다.
export const owner = { name: "테스트소유자", password: "e2e-temporary-password" };
export const setupCode = "a".repeat(40);
// Playwright가 실행 시작 때 test-results를 비우므로 별도 폴더에 둔다(.gitignore 대상).
export const authFile = "tests/e2e/.auth/owner.json";
