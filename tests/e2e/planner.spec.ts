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
  await page
    .getByRole("button", { name: new RegExp(renamed) })
    .first()
    .click();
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
  const row = page.getByRole("button", { name: title, exact: true });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(edit).toBeHidden();
  await row.dblclick();
  await edit.getByLabel("메모").fill("준비할 것");
  await edit.getByRole("button", { name: "＋ 체크 항목" }).click();
  await edit.getByLabel("체크 항목 1", { exact: true }).fill("신분증");
  await edit.getByLabel("제목").fill(renamed);
  await edit.getByLabel("마감일 (선택)").fill("2027-03-15");
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: /^전체/ }).click();
  const updated = page.locator(".task-record .item-text").filter({ hasText: renamed });
  await updated.click();
  await expect(page.getByText("준비할 것")).toBeVisible();
  const check = page.getByRole("checkbox", { name: "신분증" });
  await check.check();
  await expect(updated).toContainText("체크 1/1");
  await updated.dblclick();
  await expect(edit.getByLabel("체크 항목 1 완료")).toBeChecked();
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
  await page.getByRole("button", { name: "메모 수정" }).click();
  await edit.getByLabel("본문").fill(body);
  await edit.getByRole("button", { name: "저장" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await item.click();
  await page.getByRole("button", { name: "메모 수정" }).click();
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

test("연월 이동과 여러 날 일정 제목", async ({ page }) => {
  await page.goto("/?date=2026-01-01");
  await page.locator("#calendar-month button").click();
  await page.getByLabel("연도").fill("2031");
  await page.getByRole("button", { name: "4월", exact: true }).click();
  await expect(page).toHaveURL(/2031-04-01/);
  await page.getByRole("button", { name: "선택한 날짜에 일정 추가" }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "일정 색상 레드" }).click();
  const title = label("부산 여행");
  await d.getByLabel("제목").fill(title);
  await d.getByLabel("종일 일정").check();
  await d.getByLabel("종료일 (포함)").fill("2031-04-03");
  await d.getByRole("button", { name: "저장" }).click();
  const bar = page.locator(".cell-title").filter({ hasText: title });
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS("color", "rgb(206, 44, 49)");
  await page.reload();
  await expect(bar).toHaveCSS("color", "rgb(206, 44, 49)");
  expect((await bar.boundingBox())!.width).toBeGreaterThan(
    (await page.locator(".day-cell").first().boundingBox())!.width * 2.8,
  );
  await expectNoHorizontalOverflow(page);
});

test("우리 공간에서 전체 할 일로 이동하고 날짜 입력과 완료 검색", async ({ page }) => {
  await page.goto("/?scope=shared");
  await page.getByRole("navigation").getByRole("link", { name: "할 일" }).click();
  await expect(page).toHaveURL(/view=tasks&scope=all/);
  await expect(page.getByLabel("프로젝트 필터")).toHaveCount(0);
  const title = label("날짜별 " + "긴제목".repeat(28));
  const input = page.getByLabel("할 일 빠른 입력");
  await input.fill(title);
  await page.getByLabel("빠른 입력 시작일").fill("2032-05-07");
  await page.getByLabel("빠른 입력 마감일").fill("2032-05-10");
  await expectNoHorizontalOverflow(page);
  await input.press("Enter");
  const group = page.locator(".task-day").filter({ hasText: title });
  await expect(group.getByRole("heading")).toContainText("2032-05-07");
  const box = page.getByRole("checkbox", { name: title + " 완료" });
  await box.check();
  await expect(box).toHaveCount(0);
  await page.getByLabel("할 일 검색").fill(title);
  await expect(box).toBeChecked();
  await expectNoHorizontalOverflow(page);
});

test("공동 메모 댓글은 다시 열어도 유지된다", async ({ page }) => {
  await page.goto("/?view=notes&scope=shared");
  await expect(page.locator(".spaces a")).toHaveCount(0);
  const title = label("모임");
  await page.getByRole("button", { name: "＋ 메모 작성" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("제목").fill(title);
  const share = d.getByLabel("배우자와 함께 보기 및 편집");
  await expect(share).not.toBeChecked();
  await share.check();
  const save = d.getByRole("button", { name: "저장" });
  await save.click();
  const card = page.getByRole("button", { name: new RegExp(title) });
  await card.click();
  await page.getByRole("button", { name: "댓글 작성" }).click();
  await d.getByLabel("댓글 작성").fill("준비 완료");
  await save.click();
  await expect(d).toBeHidden();
  await expect(page.locator(".reader")).toContainText("댓글 1");
  await page.goto("/?view=notes&scope=private");
  await page.getByLabel("메모 검색").fill("준비 완료");
  await expect(card).toContainText("댓글 1");
  await card.click();
  await expect(page.locator(".reader").getByText("준비 완료")).toBeVisible();
});

test("좌우로 쓸어 연도 경계를 이동해도 공간은 유지된다", async ({ page }) => {
  await page.goto("/?date=2026-12-12&scope=private");
  const grid = page.locator(".calendar-grid");
  const swipe = async (from: number, to: number) => {
    await grid.dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: from, clientY: 300 }] });
    await grid.dispatchEvent("touchend", { changedTouches: [{ identifier: 1, clientX: to, clientY: 300 }] });
  };
  await expect(async () => {
    await swipe(300, 100);
    await expect(page).toHaveURL(/date=2027-01-01&scope=private/, { timeout: 900 });
  }).toPass({ timeout: 4000 });
  await swipe(100, 300);
  await expect(page).toHaveURL(/date=2026-12-01&scope=private/);
});

test("배우자 초대 코드를 복사하고, 자동 복사가 막히면 선택해 둔다", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto("/");
  await page.getByRole("button", { name: "계정 메뉴" }).click();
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
    await input.evaluate((el: HTMLInputElement) =>
      el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0),
    ),
  ).toBe(code);
  await page.screenshot({ path: test.info().outputPath("invite.png") });
  await panel.getByRole("button", { name: "닫기" }).click();
  await expect(panel).toBeHidden();
});

test("날짜 한 번 선택과 다른 날 더블클릭으로 일정 추가", async ({ page }) => {
  await page.goto("/?date=2033-03-01&scope=private");
  await expect(page.getByText(/메일 · 예시/)).toHaveCount(0);
  await page.locator('.day-cell[href*="2033-03-08"]').click();
  // 같은 달 날짜는 두 번째 탭 대기나 서버 왕복 없이 바로 선택된다.
  await expect(page.locator("#selected-date")).toContainText("3월 8일", { timeout: 300 });
  await expect(page.locator('.day-cell[href*="2033-03-08"]')).toHaveClass(/selected/);
  await expect(page).toHaveURL(/2033-03-08/);
  await page.goBack();
  await expect(page.locator("#selected-date")).toContainText("3월 1일");
  await page.locator('.day-cell[href*="2033-03-22"]').dblclick();
  const editor = page.getByRole("dialog", { name: "일정 추가" });
  await expect(editor.getByLabel("시작 (서울)")).toHaveValue("2033-03-22T09:00");
  await editor.getByLabel("제목").fill(label("날짜 더블클릭"));
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/2033-03-22&scope=private/);
  await expect(page.getByRole("button", { name: /날짜 더블클릭/ }).first()).toBeVisible();
});

test("길게 눌러 같은 날짜 안에서 순서를 바꾸고 제목을 펼친다", async ({ page, isMobile }) => {
  const day = isMobile ? "2035-04-14" : "2035-04-15";
  await page.goto("/?view=tasks");
  const group = page
    .locator(".task-day")
    .filter({ has: page.getByRole("heading", { name: new RegExp(day) }) });
  const titles = ["먼저 할 일", "길게 입력한 제목 ".repeat(11).trim()];
  for (const title of titles) {
    await page.getByLabel("할 일 빠른 입력").fill(title);
    await page.getByLabel("빠른 입력 시작일").fill(day);
    await page.getByLabel("할 일 빠른 입력").press("Enter");
    await expect(group.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(group.locator(".item-row > :first-child")).toHaveClass(["task-check", "task-check"]);
  const rows = group.locator(".task-label");
  const long = group.getByText(titles[1], { exact: true });
  await expect(group.locator(".item-text").first()).not.toContainText(day);
  await expect(long).toHaveCSS("text-overflow", "ellipsis");
  const lines = () =>
    long.evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
  expect(await lines()).toBe(1);
  await long.click();
  expect(await lines()).toBe(2);
  await long.click();
  await expect(group.locator(".task-preview")).toHaveCount(0);
  await group.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const before = await rows.allTextContents();
  const first = await rows.first().boundingBox();
  const last = await rows.last().boundingBox();
  const x = first!.x + 24,
    y = first!.y + first!.height / 2,
    end = last!.y + last!.height / 2;
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/records") && r.request().method() === "PUT",
  );
  if (isMobile) {
    const c = await page.context().newCDPSession(page);
    await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await expect(group.locator(".dragging")).toBeVisible();
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: end }] });
    await expect(group.locator(".task-record").last()).not.toHaveCSS("transform", "none");
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(group.locator(".dragging")).toBeVisible();
    await page.mouse.move(x, end, { steps: 6 });
    await page.mouse.up();
  }
  expect((await saved).status()).toBe(200);
  await expect(rows).toHaveText([...before].reverse());
  await expect(group.locator(".task-preview")).toHaveCount(0);
  await page.reload();
  await expect(rows).toHaveText([...before].reverse());

  if (!isMobile) {
    const title = group.locator(".item-text").first();
    await title.press("Enter");
    await expect(title).toHaveAttribute("aria-expanded", "true");
    await title.press("Enter");
    await expect(title).toHaveAttribute("aria-expanded", "false");
    await group.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await title.press("Space");
    await expect(group.locator(".dragging")).toBeVisible();
    await expect(group.getByRole("status")).toHaveText("1번째 위치");
    // dnd-kit은 스페이스로 집은 뒤 다음 작업 차례에 방향키 감지를 시작한다. 브라우저는 입력을 타이머보다 먼저
    // 처리하므로, 사람보다 빠른 자동 입력은 첫 방향키를 놓칠 수 있다. 항목이 두 개라 다시 눌러도 2번째에 머문다.
    await expect(async () => {
      await page.keyboard.press("ArrowDown");
      await expect(group.getByRole("status")).toHaveText("2번째 위치", { timeout: 500 });
    }).toPass();
    const reordered = page.waitForResponse(
      (r) => r.url().endsWith("/api/records") && r.request().method() === "PUT",
    );
    await page.keyboard.press("Space");
    expect((await reordered).status()).toBe(200);
    await expect(rows).toHaveText(before);
    await expect(group.locator(".task-preview")).toHaveCount(0);
  }
  await expectNoHorizontalOverflow(page);
});

test("작은 화면에서 긴 메모를 검색하고 편집한 뒤 목록으로 돌아간다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/?view=notes");
  const title = label("여행 일정");
  const body = "가져갈 물건\n".repeat(55) + label("보조배터리");
  await page.getByRole("button", { name: "＋ 메모 작성" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("제목").fill(title);
  await dialog.getByLabel("본문").fill(body);
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel("메모 검색").fill(label("보조배터리"));
  const card = page.locator(".note-card").filter({ hasText: title });
  await card.click();
  const reader = page.locator(".reader");
  await expect(reader.getByRole("heading", { name: title })).toBeVisible();
  await reader.getByRole("button", { name: "댓글 작성" }).click();
  await expect(dialog.getByLabel("댓글 작성")).toBeFocused();
  await expect(dialog.getByRole("button", { name: "저장" })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "닫기" })).toBeInViewport();
  await dialog.getByLabel("댓글 작성").fill("충전해 두기");
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(reader.getByText("충전해 두기")).toBeVisible();
  await expect(reader.getByRole("button", { name: "목록" })).toBeInViewport();
  await reader.getByRole("button", { name: "목록" }).click();
  await expect(card).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("날짜를 정하지 않은 새 할 일은 오늘 시작이고 오늘 시작 버튼은 없다", async ({ page }) => {
  const quick = label("날짜 없이 빠른 입력");
  const fromEditor = label("날짜 없이 창에서 추가");
  await page.goto("/?view=tasks");
  await page.getByRole("button", { name: /^전체/ }).first().click();
  await page.getByLabel("할 일 빠른 입력").fill(quick);
  await page.getByLabel("할 일 빠른 입력").press("Enter");
  await expect(page.getByRole("checkbox", { name: quick + " 완료" })).toBeVisible();
  await expect(page.getByRole("button", { name: /오늘 시작$/ })).toHaveCount(0);

  await page.getByRole("button", { name: "＋ 할 일 추가" }).click();
  const d = page.getByRole("dialog", { name: "할 일 추가" });
  await expect(d.getByLabel("시작일", { exact: true })).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  const today = await d.getByLabel("시작일", { exact: true }).inputValue();
  await d.getByLabel("제목").fill(fromEditor);
  await d.getByRole("button", { name: "저장" }).click();
  await expect(d).toBeHidden();

  await page.getByRole("button", { name: /^오늘/ }).first().click();
  for (const title of [quick, fromEditor])
    await expect(page.getByRole("checkbox", { name: title + " 완료" })).toBeVisible();
  await page.getByRole("checkbox", { name: quick + " 완료" }).click();
  await expect(page.getByRole("checkbox", { name: quick + " 완료" })).toHaveCount(0);
  expect(today).toMatch(/^20\d\d-/);
});

test("하루모아 앱에서 로그인한 뒤 위젯이 요청한 화면을 유지하고 세션을 갱신한다", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Linux; Android 14) HaruMoaAndroid/2",
    storageState: { cookies: [], origins: [] },
  });
  try {
    const page = await context.newPage();
    await page.goto("/?view=tasks");
    await expect(page.getByLabel(/이 기기에서 로그인 유지/)).toBeChecked();
    await page.getByLabel(/^이름/).fill(owner.name);
    await page.getByLabel(/^비밀번호/).fill(owner.password);
    const renewed = page.waitForResponse((response) =>
      response.url().endsWith("/api/session") && response.request().postDataJSON()?.action === "renew",
    );
    await page.getByRole("button", { name: "로그인" }).click();
    expect((await renewed).status()).toBe(204);
    await expect(page.getByLabel("할 일 검색")).toBeVisible();
    const cookie = (await context.cookies()).find((item) => item.name === "haru_session");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(89 * 86400);
    await page.goto("/?view=calendar&scope=all&date=2027-01-01");
    await expect(page.locator("#calendar-month")).toContainText("2027년 1월");
    await page.getByRole("button", { name: "계정 메뉴" }).click();
    await page.getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByRole("button", { name: "로그인" })).toBeVisible();
    expect((await context.cookies()).some((item) => item.name === "haru_session")).toBe(false);
  } finally {
    await context.close();
  }
});

test("시스템 다크 모드를 따라 어두운 화면으로 표시한다", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?date=2033-03-01&scope=private");
  const background = (selector: string) =>
    page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect.poll(() => background("body")).toBe("rgb(15, 18, 24)");
  await expect.poll(() => background(".day-cell.selected")).toBe("rgb(31, 40, 64)");
  await page.screenshot({ path: test.info().outputPath("dark.png"), fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => background("body")).toBe("rgb(255, 255, 255)");
});

test("편집 중 뒤로 가기로 날짜가 바뀌어도 처음 연 날짜에 저장한다", async ({ page, isMobile }) => {
  const day = isMobile ? "2034-05-09" : "2034-05-08";
  const body = label("뒤로 가기 기록");
  await page.goto("/?date=2034-05-01&scope=private");
  await page.locator(`.day-cell[href*="${day}"]`).click();
  await expect(page).toHaveURL(new RegExp(day));
  await page.getByRole("button", { name: "하루 기록 작성" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByText(day)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/2034-05-01/);
  await expect(editor.getByText(day)).toBeVisible();
  await editor.getByPlaceholder("오늘의 일을 기록해 보세요").fill(body);
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();
  // 뒤로 간 5월 1일이 아니라 편집 창을 연 날짜에 저장된다.
  await expect(page.getByText(body)).toHaveCount(0);
  await page.goto(`/?date=${day}&scope=private`);
  await expect(page.getByText(body)).toBeVisible();
});
