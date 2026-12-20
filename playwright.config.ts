import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL을 주면 이미 실행 중인 서버(예: 공개 주소)에 @smoke 테스트만 실행한다.
// 주지 않으면 임시 DB로 빌드된 앱을 띄워 전체 테스트를 실행한다. 먼저 `npm run build`가 필요하다.
const external = process.env.E2E_BASE_URL;
const port = Number(process.env.E2E_PORT ?? 3210);
const baseURL = external ?? `http://127.0.0.1:${port}`;
const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: "tests/e2e",
  // 두 프로젝트가 같은 임시 DB를 쓰므로 순서대로 실행한다.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  grep: external ? /@smoke/ : undefined,
  globalSetup: external ? undefined : "./tests/e2e/global-setup.ts",
  use: { baseURL, trace: "retain-on-failure", locale: "ko-KR", timezoneId: "Asia/Seoul" },
  // Windows에서는 PC에 설치된 Edge와 Chrome으로 확인한다(docs/windows-check.md).
  projects:
    process.platform === "win32"
      ? [
          { name: "edge", use: { ...desktop, channel: "msedge" } },
          { name: "chrome", use: { ...desktop, channel: "chrome" } },
        ]
      : [
          { name: "desktop", use: desktop },
          { name: "mobile", use: { ...devices["Pixel 7"] } },
        ],
  webServer: external
    ? undefined
    : {
        command: "node tests/e2e/serve.mjs",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 60_000,
        env: { E2E_PORT: String(port) },
      },
});
