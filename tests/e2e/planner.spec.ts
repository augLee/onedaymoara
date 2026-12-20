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

test("일정 시각을 바꾸고 종일로 전환해도 새로고침 후 유지된다", async ({ page }) => {
  const title = label("시각 변경");
  const item = page.getByRole("button", { name: new RegExp(title) }).first();
  const edit = page.getByRole("dialog", { name: "일정 수정" });
  await page.goto("/");
  await page.getByRole("button", { name: "선택한 날짜에 일정 추가" }).click();
  const editor = page.getByRole("dialog", { name: "일정 추가" });
  await editor.getByLabel("제목").fill(title);
  const date = (await editor.getByLabel("시작 (서울)").inputValue()).slice(0, 10);
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();

  await item.click();
  await edit.getByLabel("시작 (서울)").fill(`${date}T13:15`);
  await edit.getByLabel("종료 (서울)").fill(`${date}T15:30`);
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await item.click();
  await expect(edit.getByLabel("시작 (서울)")).toHaveValue(`${date}T13:15`);
  await expect(edit.getByLabel("종료 (서울)")).toHaveValue(`${date}T15:30`);

  await edit.getByLabel("종일 일정").check();
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await item.click();
  await expect(edit.getByLabel("종일 일정")).toBeChecked();
  await expect(edit.getByLabel("시작일")).toHaveValue(date);
  await expect(edit.getByLabel("종료일 (포함)")).toHaveValue(date);

  await edit.getByLabel("종일 일정").uncheck();
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await item.click();
  await expect(edit.getByLabel("시작 (서울)")).toHaveValue(`${date}T09:00`);
  await expect(edit.getByLabel("종료 (서울)")).toHaveValue(`${date}T10:00`);
});

test("할 일을 수정하면 새로고침 후에도 유지된다", async ({ page }) => {
  const title = label("수정 전 할 일");
  const renamed = label("수정 후 할 일");
  const edit = page.getByRole("dialog", { name: "할 일 수정" });
  await page.goto("/?view=tasks");
  await page.getByRole("button", { name: /^전체/ }).click();
  await page.getByLabel("할 일 빠른 입력").fill(title);
  await page.getByLabel("할 일 빠른 입력").press("Enter");
  await page.getByRole("button", { name: title, exact: true }).click();
  await edit.getByLabel("제목").fill(renamed);
  await edit.getByLabel("마감일 (선택)").fill("2027-03-15");
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: /^전체/ }).click();
  await page.getByRole("button", { name: new RegExp(`^${renamed} 마감`) }).click();
  await expect(edit.getByLabel("제목")).toHaveValue(renamed);
  await expect(edit.getByLabel("마감일 (선택)")).toHaveValue("2027-03-15");
});

test("메모를 수정하면 새로고침 후에도 유지된다", async ({ page }) => {
  const title = label("수정할 메모");
  const body = "첫 줄\n둘째 줄";
  const item = page.getByRole("button", { name: new RegExp(title) });
  const edit = page.getByRole("dialog", { name: "메모 수정" });
  await page.goto("/?view=notes");
  await page.getByRole("button", { name: "＋ 메모 작성" }).click();
  const editor = page.getByRole("dialog", { name: "메모 작성" });
  await editor.getByLabel("제목").fill(title);
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();

  await item.click();
  await edit.getByLabel("본문").fill(body);
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await item.click();
  await expect(edit.getByLabel("본문")).toHaveValue(body);
});

for (const [view, name] of [
  ["calendar", "일정 추가"],
  ["tasks", "할 일 추가"],
  ["notes", "메모 작성"],
]) {
  test(`N 키로 ${name} 창을 열고 Esc로 닫는다`, async ({ page }) => {
    await page.goto(`/?view=${view}`);
    const editor = page.getByRole("dialog", { name });
    // 화면이 키 입력을 받을 준비가 될 때까지 다시 누른다.
    await expect(async () => {
      await page.keyboard.press("n");
      await expect(editor).toBeVisible({ timeout: 500 });
    }).toPass();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
  });
}

test("배우자 초대 코드를 복사하고, 자동 복사가 막히면 선택해 둔다", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto("/");
  await page.getByRole("button", { name: "배우자 초대" }).click();
  const panel = page.getByRole("group", { name: "배우자 초대 코드" });
  const input = panel.getByLabel(/^초대 코드/);
  await expect(input).toHaveValue(/^[0-9a-f]{64}$/);
  await expectNoHorizontalOverflow(page);
  const code = await input.inputValue();
  await panel.getByRole("button", { name: "복사" }).click();
  await expect(panel.getByRole("status")).toHaveText("복사했습니다.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("차단됨"));
  });
  await panel.getByRole("button", { name: "복사" }).click();
  await expect(panel.getByRole("status")).toContainText("직접 복사해 주세요");
  expect(
    await input.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)),
  ).toBe(code);
  await page.screenshot({ path: test.info().outputPath("invite.png") });
  await panel.getByRole("button", { name: "닫기" }).click();
  await expect(panel).toBeHidden();
});
