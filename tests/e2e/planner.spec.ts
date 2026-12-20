import { expect, test, type Page } from "@playwright/test";
import { authFile, owner } from "./accounts";

test.use({ storageState: authFile });

// 두 프로젝트(desktop, mobile)가 같은 DB를 쓰므로 제목에 프로젝트 이름을 붙인다.
const label = (title: string) => `${title} ${test.info().project.name}`;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "문서 가로 넘침(px)").toBeLessThanOrEqual(0);
}

test("로그인 폼으로 들어가 달력을 본다", async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByLabel(/^이름/).fill(owner.name);
  await page.getByLabel(/^비밀번호/).fill(owner.password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page.getByRole("navigation", { name: "주 메뉴" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "캘린더" })).toBeAttached();
  await context.close();
});

test("일정을 추가하고 수정한 뒤 삭제한다", async ({ page }) => {
  const title = label("치과 예약");
  const renamed = label("치과 예약 변경");
  await page.goto("/");
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "선택한 날짜에 일정 추가" }).click();
  const editor = page.getByRole("dialog", { name: "일정 추가" });
  await editor.getByLabel("제목").fill(title);
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();
  const created = page.getByRole("button", { name: new RegExp(title) }).first();
  await expect(created).toBeVisible();

  await created.click();
  const edit = page.getByRole("dialog", { name: "일정 수정" });
  await edit.getByLabel("제목").fill(renamed);
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  const updated = page.getByRole("button", { name: new RegExp(renamed) }).first();
  await expect(updated).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: new RegExp(renamed) }).first().click();
  const remove = page.getByRole("dialog", { name: "일정 수정" });
  await remove.getByRole("button", { name: "삭제" }).click();
  await remove.getByRole("button", { name: "삭제 확인" }).click();
  await expect(remove).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(renamed) })).toHaveCount(0);
});

test("할 일을 빠르게 추가하고 완료한다", async ({ page }) => {
  const title = label("장보기");
  await page.goto("/?view=tasks");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: /^오늘/ }).click();
  await page.getByLabel("할 일 빠른 입력").fill(title);
  await page.getByLabel("할 일 빠른 입력").press("Enter");
  const done = page.getByRole("checkbox", { name: `${title} 완료` });
  await expect(done).toBeVisible();

  await done.check();
  await page.getByRole("button", { name: /^완료/ }).click();
  await expect(page.getByRole("checkbox", { name: `${title} 완료` })).toBeChecked();
});

test("메모를 작성하면 메모장에 남는다", async ({ page }) => {
  const title = label("여행 준비물");
  await page.goto("/?view=notes");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "＋ 메모 작성" }).click();
  const editor = page.getByRole("dialog", { name: "메모 작성" });
  await editor.getByLabel("제목").fill(title);
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
});
