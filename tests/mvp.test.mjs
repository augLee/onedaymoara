import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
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
  let server;
  let log;

  async function start() {
    log = "";
    server = spawn(process.execPath, [
      "node_modules/next/dist/bin/next", process.env.PLANNER_TEST_DEV ? "dev" : "start",
      "--hostname", "127.0.0.1", "--port", String(port),
    ], {
      env: { ...process.env, PLANNER_DB_PATH: join(directory, "planner.sqlite"), NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { log += chunk; });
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
    const response = await fetch(base + query, {
      method,
      ...(payload && {
        headers: { "Content-Type": "application/json", Origin: new URL(base).origin, ...headers },
        body: JSON.stringify(payload),
      }),
    });
    assert.equal(response.status, status, (await response.clone().text()).slice(0, 500));
    return response.status === 204 ? undefined : response.json();
  }

  try {
    await start();
    const event = await request("POST", "", {
      kind: "event", title: "월말 일정", allDay: true, start: "2026-12-31", end: "2027-01-02",
    }, 201);
    const timed = await request("POST", "", {
      kind: "event", title: "서울 자정", allDay: false, start: "2027-01-01T00:00", end: "2027-01-01T01:00",
    }, 201);
    await request("POST", "", {
      kind: "event", title: "자정에 끝나는 일정", allDay: false, start: "2026-12-31T23:00", end: "2027-01-01T00:00",
    }, 201);
    const december = await request("GET", "?date=2026-12-31");
    assert.deepEqual(december.events.map((item) => item.title).sort(), ["월말 일정", "자정에 끝나는 일정"]);
    assert.equal(event.end, "2027-01-03");
    assert.equal(timed.start, "2026-12-31T15:00:00.000Z");

    const task = await request("POST", "", {
      kind: "task", title: "할 일", due: "2027-01-01", completed: false,
    }, 201);
    const inbox = await request("POST", "", {
      kind: "task", title: "보관함 할 일", due: null, completed: false,
    }, 201);
    const note = await request("POST", "", { kind: "note", title: "자유 메모", body: "본문" }, 201, {
      Host: "planner.example.ts.net",
      Origin: "https://planner.example.ts.net",
      "X-Forwarded-Proto": "https",
    });
    const journal = await request("POST", "", {
      kind: "journal", date: "2027-01-01", body: "하루 기록",
    }, 201);
    await request("POST", "", { kind: "journal", date: journal.date, body: "중복" }, 409);
    await request("POST", "", { kind: "journal", date: "2027-02-29", body: "잘못된 날짜" }, 400);
    await request("POST", "", {
      kind: "event", title: "시간 역전", allDay: false, start: "2027-01-01T03:00", end: "2027-01-01T01:00",
    }, 400);
    const forbidden = await fetch(base, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: "https://elsewhere.example" },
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
    const planned = await request("POST", "", {
      kind: "task", title: "미리 시작", when: "2027-01-03", due: "2027-01-07", completed: false,
    }, 201);
    assert.equal(planned.when, "2027-01-03");
    assert.equal((await request("GET", "?view=tasks")).tasks.find((item) => item.id === planned.id).due, "2027-01-07");
    await request("POST", "", { kind: "task", title: "잘못된 시작일", when: "2027-02-29", due: null, completed: false }, 400);
    await request("DELETE", "", planned, 204);
    for (const view of ["tasks", "inbox"]) {
      const taskPage = await fetch(new URL(`/?view=${view}`, base));
      assert.equal(taskPage.status, 200);
      assert.match(await taskPage.text(), /<h1>할 일<\/h1>/);
    }

    const anniversary = await request("POST", "", {
      kind: "event", title: "기념일", allDay: true, start: "2026-12-25", end: "2026-12-25",
      memo: "식당 예약", repeat: "yearly", repeatUntil: "2027-12-25",
    }, 201);
    const occurrence = (await request("GET", "?date=2027-12-25")).events.find((item) => item.id === anniversary.id);
    assert.equal(occurrence.start, "2027-12-25");
    assert.equal(occurrence.end, "2027-12-26");
    assert.equal(occurrence.memo, "식당 예약");
    assert.equal((await request("GET", "?date=2028-12-25")).events.some((item) => item.id === anniversary.id), false);
    const holidayPage = await fetch(new URL("/?date=2027-02-09", base));
    assert.match(await holidayPage.text(), /대체공휴일\(설날\)/);

    const dayPage = await fetch(new URL("/?date=2027-01-01", base));
    assert.equal(dayPage.status, 200);
    assert.match(await dayPage.text(), />하루 기록<\/button>/);
    const notesPage = await fetch(new URL("/?view=notes", base));
    assert.equal(notesPage.status, 200);
    assert.match(await notesPage.text(), /<strong>자유 메모<\/strong>/);

    const changes = [
      { ...event, title: "수정 일정", end: "2027-01-01" },
      { ...task, due: null, completed: true },
      { ...note, body: "수정 메모" },
      { ...journal, body: "수정 기록" },
    ];
    for (const change of changes) await request("PUT", "", change);
    assert.equal((await request("GET", "?date=2027-01-01")).events.some((item) => item.title === "수정 일정"), true);
    assert.deepEqual((await request("GET", "?date=2027-01-01")).tasks, []);
    assert.equal((await request("GET", "?view=inbox")).tasks.find((item) => item.id === task.id).completed, true);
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
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
