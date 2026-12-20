import { expect, test } from "@playwright/test";

// 로그인하지 않은 상태로 확인한다. E2E_BASE_URL로 공개 주소에도 그대로 실행할 수 있다.
test.use({ storageState: { cookies: [], origins: [] } });

test("@smoke 로그인 화면과 보안 헤더", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "하루모아" })).toBeVisible();
  await expect(page.getByRole("button", { name: "로그인" })).toBeVisible();
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("@smoke 틀린 비밀번호는 거부한다", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel(/^이름/).fill("없는-계정-smoke");
  await page.getByLabel(/^비밀번호/).fill("not-the-password");
  await page.getByRole("button", { name: "로그인" }).click();
  // Next.js 경로 안내 요소도 role="alert"이므로 문구로 좁힌다.
  await expect(page.getByRole("alert").filter({ hasText: "확인해 주세요" })).toBeVisible();
});
