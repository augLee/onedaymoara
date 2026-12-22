import { DatabaseSync } from "node:sqlite";
import { request as httpRequest } from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

test("할 일 보기는 시작일과 마감일을 별도로 사용한다", async () => {
  const { tasksForList } = await import("../lib/task-lists.ts");
  const today = "2027-01-05";
  const tasks = [
    { id: "later", when: "2027-01-09", due: null },
    { id: "deadline", when: null, due: "2027-01-06" },
    { id: "started", when: "2027-01-04", due: "2027-01-08" },
    { id: "late", when: null, due: "2027-01-03" },
    { id: "idea", when: "someday", due: null },
    { id: "done", when: null, due: today, completed: true },
  ].map((item) => ({ kind: "task", title: item.id, completed: false, ...item }));
  const ids = (list) => tasksForList(tasks, list, today).map(({ id }) => id);
  assert.deepEqual(ids("inbox"), []);
  assert.deepEqual(
    tasksForList(
      [
        { when: null, due: null, id: "new" },
        { when: null, due: null, id: "planned", project: "독서" },
      ],
      "inbox",
      today,
    ).map((t) => t.id),
    ["new"],
  );
  assert.deepEqual(ids("today"), ["started", "late"]);
  assert.deepEqual(ids("upcoming"), ["deadline", "started", "later"]);
  assert.deepEqual(ids("anytime"), ["deadline", "started", "late"]);
  assert.deepEqual(ids("someday"), ["idea"]);
  assert.deepEqual(ids("completed"), ["done"]);
});

test("월 경계 일정, 네 종류의 재시작 보존, 수정과 삭제", { timeout: 120_000 }, async () => {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const base = `http://127.0.0.1:${port}/api/records`;
  const directory = await mkdtemp(join(tmpdir(), "planner-mvp-"));
  const path = join(directory, "planner.sqlite");
  const setup = "a".repeat(40);
  const legacy = new DatabaseSync(path);
  legacy.exec(`CREATE TABLE notes(id TEXT PRIMARY KEY,title TEXT,body TEXT);
    INSERT INTO notes VALUES('1256a000-0000-0000-0000-000000000000','이전 메모','비공개');
    CREATE TABLE tasks(id TEXT PRIMARY KEY,title TEXT,due TEXT,completed INTEGER);
    INSERT INTO tasks VALUES('1256a000-0000-0000-0000-000000000001','기존 1',NULL,0),
                            ('1256a000-0000-0000-0000-000000000002','기존 2',NULL,0);
    CREATE TABLE journals(date TEXT PRIMARY KEY,body TEXT);
    CREATE TABLE events(id TEXT PRIMARY KEY,title TEXT,start TEXT,end TEXT,allDay INTEGER);`);
  legacy.close();
  let cookie = "";
  const page = (url) => fetch(url, { headers: { cookie } });
  async function session(action, name = "서윤", code, status = 204) {
    const res = await fetch(new URL("/api/session", base), {
      method: "POST",
      headers: { cookie, Origin: new URL(base).origin, "Content-Type": "application/json" },
      body: JSON.stringify({ action, name, password: "temporary-test-pass", code, claim: true }),
    });
    assert.equal(res.status, status);
    if (action === "invite" && res.ok) return (await res.json()).code;
    if (res.ok) cookie = res.headers.get("set-cookie").split(";")[0];
    return cookie;
  }
  let server;
  let log;

  async function start(dbPath = path) {
    log = "";
    server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        process.env.PLANNER_TEST_DEV ? "dev" : "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        env: {
          ...process.env,
          HARU_SETUP_CODE: setup,
          PLANNER_DB_PATH: dbPath,
          NEXT_TELEMETRY_DISABLED: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    for (const stream of [server.stdout, server.stderr])
      stream.on("data", (chunk) => {
        log += chunk;
      });
    for (let attempt = 0; attempt < 120; attempt++) {
      if (server.exitCode !== null) break;
      if (log.includes("Ready in")) return;
      await delay(250);
    }
    assert.fail(log);
  }

  async function stop() {
    if (server?.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
  }

  async function request(method, query = "", payload, status = 200, headers = {}) {
    // Node fetch는 Host를 URL의 호스트로 덮어쓰므로 프록시 요청은 HTTP로 보낸다.
    if (headers.Host)
      return new Promise((resolve, reject) => {
        const req = httpRequest(
          base,
          { method, headers: { cookie, "Content-Type": "application/json", ...headers } },
          (res) => {
            let data = "";
            res.on("data", (chunk) => (data += chunk));
            res.on("end", () =>
              res.statusCode === status ? resolve(JSON.parse(data)) : reject(Error(data)),
            );
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify(payload));
      });
    const response = await fetch(base + query, {
      headers: { cookie },
      method,
      ...(payload && {
        headers: { cookie, "Content-Type": "application/json", Origin: new URL(base).origin, ...headers },
        body: JSON.stringify(payload),
      }),
    });
    assert.equal(response.status, status, (await response.clone().text()).slice(0, 500));
    return response.status === 204 || !response.headers.get("content-type") ? undefined : response.json();
  }

  try {
    await start();
    assert.equal((await fetch(base)).status, 401);
    await session("owner", "서윤", "wrong", 403);
    const owner = await session("owner", "서윤", setup);
    // 공간 색상 설정 API는 없앴다. 일정별 색상(color 0~9)만 남는다.
    assert.equal((await fetch(new URL("/api/colors", base), { headers: { cookie } })).status, 404);
    const [old] = (await request("GET", "?view=notes")).notes;
    assert.equal(old.title, "이전 메모");
    assert.deepEqual(old.comments, []);
    const ownerDir = path + ".v2/owner";
    const snapshot = (await readdir(ownerDir)).find((file) => file.startsWith("1.sqlite.before-upgrade-"));
    assert.ok(snapshot);
    const before = new DatabaseSync(join(ownerDir, snapshot), { readOnly: true });
    assert.equal(before.prepare("SELECT body FROM notes").get().body, "비공개");
    assert.equal(before.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.equal(before.prepare("SELECT count(*) AS n FROM tasks").get().n, 2);
    before.close();
    const listTasks = async () => (await request("GET", "?view=tasks")).tasks;
    const [a, b] = await listTasks();
    assert.deepEqual([a.title, b.title], ["기존 2", "기존 1"]);
    const reorder = (order, status = 200, shared = false) =>
      request("PUT", "", { kind: "task", action: "reorder", order, shared }, status);
    await reorder([a, a], 400);
    await reorder([b, a], 403, true);
    await reorder([b, { ...a, version: "stale" }], 409);
    assert.deepEqual(await listTasks(), [a, b]);
    await reorder([b, a]);
    await stop();
    await start();
    const sorted = await listTasks();
    assert.deepEqual(
      sorted.map((t) => t.id),
      [b.id, a.id],
    );
    await reorder([a, b], 409);
    for (const task of sorted) await request("DELETE", "", task, 204);
    await request("DELETE", "", old, 204);
    for (const file of [path, path + ".v2/owner/backup.sqlite"]) {
      const db = new DatabaseSync(file, { readOnly: true });
      assert.equal(db.prepare("SELECT body FROM notes").get().body, "비공개");
      db.close();
    }
    const event = await request(
      "POST",
      "",
      {
        kind: "event",
        title: "월말 일정",
        allDay: true,
        start: "2026-12-31",
        end: "2027-01-02",
      },
      201,
    );
    const timed = await request(
      "POST",
      "",
      {
        kind: "event",
        title: "서울 자정",
        allDay: false,
        start: "2027-01-01T00:00",
        end: "2027-01-01T01:00",
      },
      201,
    );
    await request(
      "POST",
      "",
      {
        kind: "event",
        title: "자정에 끝나는 일정",
        allDay: false,
        start: "2026-12-31T23:00",
        end: "2027-01-01T00:00",
      },
      201,
    );
    const december = await request("GET", "?date=2026-12-31");
    assert.deepEqual(december.events.map((item) => item.title).sort(), ["월말 일정", "자정에 끝나는 일정"]);
    assert.equal(event.end, "2027-01-03");
    assert.equal(timed.start, "2026-12-31T15:00:00.000Z");

    const task = await request(
      "POST",
      "",
      {
        kind: "task",
        title: "할 일",
        due: "2027-01-01",
        completed: false,
      },
      201,
    );
    const inbox = await request(
      "POST",
      "",
      {
        kind: "task",
        title: "보관함 할 일",
        due: null,
        completed: false,
      },
      201,
    );
    const note = await request("POST", "", { kind: "note", title: "자유 메모", body: "본문" }, 201, {
      Host: "planner.example.ts.net",
      Origin: "https://planner.example.ts.net",
      "X-Forwarded-Proto": "https",
    });
    const journal = await request(
      "POST",
      "",
      {
        kind: "journal",
        date: "2027-01-01",
        body: "하루 기록",
      },
      201,
    );
    await request("POST", "", { kind: "journal", date: journal.date, body: "중복" }, 409);
    await request("POST", "", { kind: "journal", date: "2027-02-29", body: "잘못된 날짜" }, 400);
    await request(
      "POST",
      "",
      {
        kind: "event",
        title: "시간 역전",
        allDay: false,
        start: "2027-01-01T03:00",
        end: "2027-01-01T01:00",
      },
      400,
    );
    const forbidden = await fetch(base, {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json", Origin: "https://elsewhere.example" },
      body: JSON.stringify({ kind: "note", title: "외부 요청", body: "" }),
    });
    assert.equal(forbidden.status, 403);

    await stop();
    await start();
    const january = await request("GET", "?date=2027-01-01");
    assert.deepEqual(january.events.map((item) => item.title).sort(), ["서울 자정", "월말 일정"]);
    assert.deepEqual(january.tasks, [task]);
    assert.deepEqual(january.journals, [journal]);
    assert.deepEqual((await request("GET", "?view=notes")).notes, [note]);
    assert.deepEqual((await request("GET", "?view=inbox")).tasks, [inbox]);
    assert.deepEqual((await request("GET", "?view=tasks")).tasks, [task, inbox]);
    const detail = {
      project: "주말 여행",
      memo: "준비물 #여행",
      checklist: [{ title: "예약", done: false }],
    };
    const captured = await request(
      "POST",
      "",
      { kind: "task", title: "짐 싸기", due: null, completed: false, ...detail },
      201,
    );
    assert.deepEqual(captured.checklist, detail.checklist);
    const revised = await request("PUT", "", { ...captured, checklist: [{ title: "예약", done: true }] });
    await stop();
    await start();
    assert.deepEqual(
      (await request("GET", "?view=tasks")).tasks.find((t) => t.id === captured.id),
      revised,
    );
    await request("PUT", "", captured, 409);
    await request("POST", "", { ...captured, checklist: [{ title: "", done: true }] }, 400);
    await request("DELETE", "", revised, 204);
    const planned = await request(
      "POST",
      "",
      {
        kind: "task",
        title: "미리 시작",
        when: "2027-01-03",
        due: "2027-01-07",
        completed: false,
      },
      201,
    );
    assert.equal(planned.when, "2027-01-03");
    assert.equal(
      (await request("GET", "?view=tasks")).tasks.find((item) => item.id === planned.id).due,
      "2027-01-07",
    );
    await request(
      "POST",
      "",
      { kind: "task", title: "잘못된 시작일", when: "2027-02-29", due: null, completed: false },
      400,
    );
    await request("DELETE", "", planned, 204);
    for (const view of ["tasks", "inbox"]) {
      const taskPage = await page(new URL(`/?view=${view}`, base));
      assert.equal(taskPage.status, 200);
      assert.match(await taskPage.text(), /<h1>할 일<\/h1>/);
    }

    const anniversary = await request(
      "POST",
      "",
      {
        kind: "event",
        title: "기념일",
        allDay: true,
        start: "2026-12-25",
        end: "2026-12-25",
        memo: "식당 예약",
        repeat: "yearly",
        repeatUntil: "2027-12-25",
      },
      201,
    );
    const occurrence = (await request("GET", "?date=2027-12-25")).events.find(
      (item) => item.id === anniversary.id,
    );
    assert.equal(occurrence.start, "2027-12-25");
    assert.equal(occurrence.end, "2027-12-26");
    assert.equal(occurrence.memo, "식당 예약");
    assert.equal(
      (await request("GET", "?date=2028-12-25")).events.some((item) => item.id === anniversary.id),
      false,
    );
    const holidayPage = await page(new URL("/?date=2027-02-09", base));
    assert.match(await holidayPage.text(), /대체공휴일\(설날\)/);

    const dayPage = await page(new URL("/?date=2027-01-01", base));
    assert.equal(dayPage.status, 200);
    assert.match(await dayPage.text(), />하루 기록<\/button>/);
    const notesPage = await page(new URL("/?view=notes", base));
    assert.equal(notesPage.status, 200);
    assert.match(await notesPage.text(), /<strong>자유 메모<\/strong>/);

    const dateQuery = "?date=2028-05-02";
    const draft = {
      kind: "event",
      start: "2028-05-02",
      end: "2028-05-02",
      title: "색상 테스트",
      allDay: true,
    };
    const mine = await request("POST", "", { ...draft, shared: false, color: 0 }, 201);
    const ours = await request("POST", "", { ...draft, shared: true, color: 7 }, 201);
    assert.equal(mine.color, 0);
    assert.equal(ours.color, 7);
    for (const color of [10, -1, 1.1, "0", false]) await request("POST", "", { ...draft, color }, 400);
    await request("POST", "", { ...draft, shared: "true" }, 400);
    await stop();
    await start();
    const eventsFor = async (scope) => (await request("GET", dateQuery + "&scope=" + scope)).events;
    assert.deepEqual(await eventsFor("private"), [mine]);
    assert.deepEqual(await eventsFor("shared"), [ours]);
    assert.equal((await eventsFor("all")).length, 2);
    const reset = await request("PUT", "", { ...mine, end: draft.end, color: null });
    assert.equal(reset.color, null);
    await request("DELETE", "", reset, 204);
    const invite = await session("invite", undefined, undefined, 200);
    cookie = "";
    const partner = await session("join", "민준", invite);
    assert.deepEqual(await eventsFor("private"), []);
    assert.deepEqual(await eventsFor("shared"), [ours]);
    await request("DELETE", "", { ...ours, confirm: true }, 204);
    assert.deepEqual((await request("GET", "?view=tasks&userId=1")).tasks, []);
    assert.deepEqual(await request("GET", "?date=2027-01-01&userId=1&spaceId=1"), {
      events: [],
      journals: [],
      tasks: [],
      notes: [],
    });
    assert.doesNotMatch(await (await page(new URL("/?view=notes", base))).text(), /자유 메모<\/strong>/);
    await request("PUT", "", note, 404);
    await request("DELETE", "", event, 404);
    await request("POST", "", { ...task, shared: true }, 403);
    await request("POST", "", { ...journal, shared: true }, 403);
    for (const sample of [note, { ...event, end: "2027-01-02" }]) {
      const common = await request("POST", "", { ...sample, shared: true }, 201);
      cookie = owner;
      const updated = await request("PUT", "", { ...common, title: "공동 수정" });
      assert.equal(updated.author, "민준");
      assert.equal(updated.editor, "서윤");
      cookie = partner;
      await request("PUT", "", common, 409);
      await request("DELETE", "", updated, 400);
      await request("DELETE", "", { ...updated, confirm: true }, 204);
    }
    const thread = await request(
      "POST",
      "",
      { kind: "note", title: "댓글", body: "", shared: true, comments: [{ author: "위조" }] },
      201,
    );
    assert.deepEqual(thread.comments, []);
    await request("PUT", "", { ...thread, comment: " " }, 400);
    const reply = await request("PUT", "", { ...thread, comment: "첫 댓글", author: "위조" });
    assert.equal(reply.comments[0].author, "민준");
    cookie = owner;
    await request("PUT", "", { ...thread, comment: "충돌" }, 409);
    const nextReply = await request("PUT", "", { ...reply, comments: [], comment: "답변" });
    assert.deepEqual(
      nextReply.comments.map((c) => [c.author, c.body]),
      [
        ["민준", "첫 댓글"],
        ["서윤", "답변"],
      ],
    );
    assert.deepEqual((await request("GET", "?view=notes&scope=shared")).notes, [nextReply]);
    await request("DELETE", "", { ...nextReply, confirm: true }, 204);
    cookie = partner;
    await session("logout");
    cookie = partner;
    await request("GET", "", undefined, 401);
    cookie = owner;
    const changes = [
      { ...event, title: "수정 일정", end: "2027-01-01" },
      { ...task, due: null, completed: true },
      { ...note, body: "수정 메모" },
      { ...journal, body: "수정 기록" },
    ];
    for (const change of changes) Object.assign(change, await request("PUT", "", change));
    assert.equal(
      (await request("GET", "?date=2027-01-01")).events.some((item) => item.title === "수정 일정"),
      true,
    );
    assert.deepEqual((await request("GET", "?date=2027-01-01")).tasks, []);
    assert.equal(
      (await request("GET", "?view=inbox")).tasks.find((item) => item.id === task.id).completed,
      true,
    );
    assert.equal((await request("GET", "?view=notes")).notes[0].body, "수정 메모");
    assert.equal((await request("GET", "?date=2027-01-01")).journals[0].body, "수정 기록");

    for (const change of changes) {
      await request("DELETE", "", change, 204);
      await request("PUT", "", change, 404);
    }
    const remaining = await request("GET", "?date=2027-01-01");
    assert.deepEqual(remaining.events, [timed]);
    assert.deepEqual(remaining.journals, []);
    assert.deepEqual((await request("GET", "?view=notes")).notes, []);
    assert.deepEqual((await request("GET", "?view=inbox")).tasks, [inbox]);
    const fields = {
      kind: "event",
      title: "호텔",
      location: "서울",
      start: "2027-03-01",
      end: "2027-03-01",
      allDay: true,
    };
    const mail = await request("POST", "", { ...fields, action: "mail", shared: true }, 201);
    assert.equal(mail.shared, false);
    const sharedQuery = "?scope=shared&date=2027-03-01";
    assert.equal((await request("GET", sharedQuery)).events.length, 0);
    await request(
      "POST",
      "",
      {
        ...fields,
        action: "share",
        source: mail.id,
        confirm: true,
        memo: "secret",
        attachments: ["secret"],
        body: "secret",
        repeat: "daily",
      },
      201,
    );
    await request("PUT", "", { ...mail, title: "개인 변경", end: fields.end });
    cookie = ""; // 별도 기기에서 배우자 로그인
    const renewed = await session("login", "민준");
    const shared = await request("GET", sharedQuery);
    assert.deepEqual(
      shared.events.map((e) => e.title),
      ["호텔"],
    );
    assert.doesNotMatch(JSON.stringify(shared), /secret|attachments|개인 변경/);
    cookie = owner;
    const membership = await fetch(new URL("/api/session", base), {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json", Origin: new URL(base).origin },
      body: JSON.stringify({ action: "membership", active: false }),
    });
    assert.equal(membership.status, 204);
    cookie = renewed;
    await request("GET", "", undefined, 401);
    await session("login", "민준");
    await request("GET", sharedQuery, undefined, 403);
    await stop();
    const backup = new DatabaseSync(path + ".v2/owner/backup.sqlite", { readOnly: true });
    backup.prepare("VACUUM INTO ?").run(path + ".restored");
    backup.close();
    await start(path + ".restored");
    await session("owner", "서윤", setup);
    assert.equal((await request("GET", "?view=notes")).notes[0].title, "이전 메모");
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
