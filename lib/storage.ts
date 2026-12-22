import { isColorIndex } from "./colors";
import { randomUUID } from "node:crypto";
import { root, type Member } from "./accounts";
import type { Scope } from "./records";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { addDays, dayBounds, isDate, moveMonth, toUtc } from "./calendar";
import { occurrencesInMonth } from "./recurrence";
import {
  repeatLabels,
  type Event,
  type Journal,
  type Kind,
  type Note,
  type RecordItem,
  type Records,
  type Repeat,
  type Task,
  type View,
} from "./records";

export class RecordError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const connections = new Map<string, DatabaseSync>();
function database(member: Member, shared: boolean) {
  if (shared && !member.active) throw new RecordError("공동 공간 접근이 중지되었습니다.", 403);
  const path = resolve(
    root,
    !shared && member.slot === 1 ? "owner" : ".",
    (shared ? "shared" : member.slot) + ".sqlite",
  );
  const existing = connections.get(path);
  if (existing) return existing;
  const db = new DatabaseSync(path, { timeout: 5000 });
  try {
    // 개인·공동 DB 모두 기존 테이블을 변경하기 전에 각각 백업한다.
    const eventColumns = db.prepare("PRAGMA table_info(events)").all();
    const taskColumns = db.prepare("PRAGMA table_info(tasks)").all();
    const noteColumns = db.prepare("PRAGMA table_info(notes)").all();
    const addComments = noteColumns.length > 0 && !noteColumns.some((c) => c.name === "comments");
    const upgrade =
      addComments ||
      (eventColumns.length > 0 && !eventColumns.some((c) => c.name === "color")) ||
      (!shared &&
        taskColumns.length > 0 &&
        ["checklist", "sortOrder"].some((name) => !taskColumns.some((c) => c.name === name)));
    if (upgrade) {
      const backup = path + ".before-upgrade-" + randomUUID();
      db.prepare("VACUUM INTO ?").run(backup);
      const snapshot = new DatabaseSync(backup, { readOnly: true });
      try {
        if (snapshot.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
          throw new Error("백업 검증 실패");
      } finally {
        snapshot.close();
      }
    }
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, allDay INTEGER NOT NULL CHECK (allDay IN (0, 1)),
        start TEXT NOT NULL, end TEXT NOT NULL CHECK (end > start),
        memo TEXT NOT NULL DEFAULT '', repeat TEXT NOT NULL DEFAULT 'none', repeatUntil TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, due TEXT, completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
        scheduled TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, comments TEXT NOT NULL DEFAULT '[]'
      ) STRICT;
      CREATE TABLE IF NOT EXISTS journals (date TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS events_by_start ON events (allDay, start);
      CREATE INDEX IF NOT EXISTS tasks_by_due ON tasks (due);
    `);
    db.exec("BEGIN IMMEDIATE");
    if (addComments) db.exec("ALTER TABLE notes ADD COLUMN comments TEXT NOT NULL DEFAULT '[]'");
    const columns = new Set(
      db
        .prepare("PRAGMA table_info(events)")
        .all()
        .map((column) => column.name),
    );
    if (!columns.has("memo")) db.exec("ALTER TABLE events ADD COLUMN memo TEXT NOT NULL DEFAULT ''");
    if (!columns.has("repeat")) db.exec("ALTER TABLE events ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
    if (!columns.has("repeatUntil")) db.exec("ALTER TABLE events ADD COLUMN repeatUntil TEXT");
    if (
      !db
        .prepare("PRAGMA table_info(tasks)")
        .all()
        .some((column) => column.name === "scheduled")
    ) {
      db.exec("ALTER TABLE tasks ADD COLUMN scheduled TEXT");
    }
    // 공간 색상 설정(calendar_colors)은 없앴다. 기존 DB의 테이블과 값은 지우지 않고 더 쓰지 않는다.
    if (!shared) {
      const fields = db.prepare("PRAGMA table_info(tasks)").all();
      if (!fields.some((c) => c.name === "sortOrder"))
        db.exec("ALTER TABLE tasks ADD COLUMN sortOrder INTEGER");
      if (!fields.some((c) => c.name === "checklist")) {
        db.exec(`ALTER TABLE tasks ADD COLUMN project TEXT NOT NULL DEFAULT '';
          ALTER TABLE tasks ADD COLUMN memo TEXT NOT NULL DEFAULT '';
          ALTER TABLE tasks ADD COLUMN checklist TEXT NOT NULL DEFAULT '[]';`);
      }
    }
    if (!columns.has("color"))
      db.exec("ALTER TABLE events ADD COLUMN color INTEGER CHECK(color BETWEEN 0 AND 9)");
    if (!columns.has("location")) db.exec("ALTER TABLE events ADD COLUMN location TEXT NOT NULL DEFAULT ''");
    for (const table of Object.values(tableFor)) {
      if (
        !db
          .prepare("PRAGMA table_info(" + table + ")")
          .all()
          .some((row) => row.name === "version")
      ) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN version TEXT NOT NULL DEFAULT 'legacy';
          ALTER TABLE ${table} ADD COLUMN author TEXT NOT NULL DEFAULT '';
          ALTER TABLE ${table} ADD COLUMN editor TEXT NOT NULL DEFAULT '';`);
      }
    }
    db.exec("COMMIT");
    connections.set(path, db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// 순서를 정하지 않은 항목은 기존 정렬을 유지한다.
const taskOrder = "sortOrder, completed, due IS NULL, due, rowid DESC";

function reorderTasks(db: DatabaseSync, order: unknown, editor: string) {
  if (!Array.isArray(order) || order.length < 2) throw new RecordError("변경할 순서를 확인해 주세요.");
  const versions = new Map<string, string>();
  for (const entry of order) {
    if (!entry || typeof entry.version !== "string" || versions.has(entry.id))
      throw new RecordError("할 일 목록을 확인해 주세요.");
    versions.set(recordId("task", entry.id), entry.version);
  }
  // 필터로 숨겨진 항목은 원래 자리에 두고 이동 구간의 자리만 바꾼다.
  const rows = db.prepare(`SELECT id,version,sortOrder FROM tasks ORDER BY ${taskOrder}`).all();
  const slots: number[] = [];
  // 새 항목은 기존 최솟값보다 앞에 번호를 붙여 다른 날짜의 번호를 다시 쓰지 않는다.
  const firstRanked = rows.findIndex((row) => row.sortOrder !== null);
  const firstSlot = firstRanked < 0 ? 0 : Number(rows[firstRanked].sortOrder) - firstRanked;
  const assign = db.prepare("UPDATE tasks SET sortOrder=? WHERE id=?");
  for (const [i, row] of rows.entries()) {
    const id = String(row.id);
    const slot = row.sortOrder === null ? firstSlot + i : Number(row.sortOrder);
    if (versions.has(id)) {
      if (versions.get(id) !== row.version)
        throw new RecordError("다른 변경이 있습니다. 새로고침 후 다시 확인해 주세요.", 409);
      slots.push(slot);
    } else if (row.sortOrder === null) assign.run(slot, id);
  }
  if (slots.length !== versions.size) throw new RecordError("할 일을 찾을 수 없습니다.", 404);
  const update = db.prepare("UPDATE tasks SET sortOrder=?,version=?,editor=? WHERE id=?");
  let index = 0;
  for (const id of versions.keys()) update.run(slots[index++], randomUUID(), editor, id);
}

function taskFromRow(row: Record<string, unknown>) {
  return { ...row, completed: Boolean(row.completed), checklist: JSON.parse(String(row.checklist)) } as Task;
}
/** 월 조회는 월과 겹치는 일정과 해당 월의 마감일 및 기록을 반환한다. */
export function readRecords(member: Member, view: View, date: string, scope: Scope): Records {
  const personal = scope === "shared" ? null : readSpace(database(member, false), view, date, false);
  if (personal && (!member.active || scope === "private" || view === "tasks" || view === "inbox"))
    return personal;
  const common = readSpace(database(member, true), view, date, true);
  if (!personal) return common;
  personal.events.push(...common.events);
  personal.notes.push(...common.notes);
  return personal;
}
function readSpace(db: DatabaseSync, view: View, selectedDate: string, shared: boolean): Records {
  const records: Records = { events: [], tasks: [], notes: [], journals: [] };
  if (view === "notes") {
    records.notes = db
      .prepare("SELECT 'note' AS kind, * FROM notes ORDER BY rowid DESC")
      .all()
      .map((row) => ({ ...row, shared, comments: JSON.parse(String(row.comments)) }) as Note);
    return records;
  }
  if (view === "tasks" || view === "inbox") {
    if (shared) return records;
    records.tasks = db
      .prepare(
        `
      SELECT 'task' AS kind, version, id, title, project, memo, checklist, due, completed, scheduled AS "when" FROM tasks
      ${view === "inbox" ? "WHERE due IS NULL" : ""}
      ORDER BY ${taskOrder}
    `,
      )
      .all()
      .map(taskFromRow);
    return records;
  }

  const first = moveMonth(selectedDate, 0);
  const next = moveMonth(selectedDate, 1);
  const [monthStart] = dayBounds(first);
  const [nextMonthStart] = dayBounds(next);
  records.events = db
    .prepare(
      `
    SELECT 'event' AS kind, * FROM events
    WHERE (allDay = 1 AND start < ? AND (end > ? OR repeat <> 'none'))
       OR (allDay = 0 AND start < ? AND (end > ? OR repeat <> 'none'))
    ORDER BY start, id
  `,
    )
    .all(next, first, nextMonthStart, monthStart)
    .flatMap((row) =>
      occurrencesInMonth({ ...row, shared, allDay: Boolean(row.allDay) } as Event, first, next),
    )
    .sort((left, right) => left.start.localeCompare(right.start) || left.id.localeCompare(right.id));
  if (shared) return records;
  records.tasks = db
    .prepare(
      `
    SELECT 'task' AS kind, version, id, title, project, memo, checklist, due, completed, scheduled AS "when" FROM tasks
    WHERE due >= ? AND due < ? ORDER BY sortOrder, completed, rowid DESC
  `,
    )
    .all(first, next)
    .map(taskFromRow);
  records.journals = db
    .prepare(
      `
    SELECT 'journal' AS kind, version, date AS id, date, body FROM journals WHERE date >= ? AND date < ? ORDER BY date
  `,
    )
    .all(first, next)
    .map((row) => ({ ...row, kind: "journal" }) as Journal);
  return records;
}

function text(value: unknown, name: string, max: number, required = true) {
  if (typeof value !== "string" || (required && !value.trim()) || value.length > max) {
    throw new RecordError(
      `${name}을(를) ${required ? "1자 이상 " : ""}${max.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`,
    );
  }
  return value.trim();
}

function kindOf(value: unknown): Kind {
  if (value === "event" || value === "task" || value === "note" || value === "journal") return value;
  throw new RecordError("항목 종류를 확인해 주세요.");
}

function recordId(kind: Kind, id: unknown) {
  if (kind === "journal" && isDate(id)) return id;
  if (
    kind !== "journal" &&
    typeof id === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
  )
    return id;
  throw new RecordError("항목 ID를 확인해 주세요.");
}

function parseRecord(input: Record<string, unknown>, kind: Kind, id: string): RecordItem {
  if (kind === "journal") {
    if (!isDate(input.date) || input.date !== id) throw new RecordError("기록 날짜를 확인해 주세요.");
    return { kind, id, date: id, body: text(input.body, "본문", 20000) };
  }
  const title = text(input.title, "제목", 120);
  if (kind === "note") return { kind, id, title, body: text(input.body, "본문", 20000, false), comments: [] };
  if (kind === "task") {
    if (input.due !== null && !isDate(input.due)) throw new RecordError("마감일을 확인해 주세요.");
    if (typeof input.completed !== "boolean") throw new RecordError("완료 상태를 확인해 주세요.");
    const when = input.when === undefined ? null : input.when;
    if (when !== null && when !== "someday" && !isDate(when))
      throw new RecordError("시작일을 확인해 주세요.");
    const raw = input.checklist ?? [];
    if (!Array.isArray(raw) || raw.length > 100) throw new RecordError("체크리스트는 100개까지 가능합니다.");
    const checklist = raw.map((entry: unknown) => {
      if (
        !entry ||
        typeof entry !== "object" ||
        !("title" in entry) ||
        !("done" in entry) ||
        typeof entry.done !== "boolean"
      )
        throw new RecordError("체크리스트를 확인해 주세요.");
      return { title: text(entry.title, "체크 항목", 120), done: entry.done };
    });
    return {
      kind,
      id,
      title,
      when,
      due: input.due,
      completed: input.completed,
      project: text(input.project ?? "", "프로젝트", 60, false),
      memo: text(input.memo ?? "", "메모", 20000, false),
      checklist,
    };
  }
  const repeat = input.repeat === undefined ? "none" : input.repeat;
  if (typeof repeat !== "string" || !Object.hasOwn(repeatLabels, repeat)) {
    throw new RecordError("반복 주기를 확인해 주세요.");
  }
  const repeatUntil = repeat === "none" ? null : (input.repeatUntil ?? null);
  if (
    repeatUntil !== null &&
    (!isDate(repeatUntil) || typeof input.start !== "string" || repeatUntil < input.start.slice(0, 10))
  ) {
    throw new RecordError("반복 종료일은 시작일과 같거나 이후여야 합니다.");
  }
  const color = input.color ?? null;
  if (color !== null && !isColorIndex(color)) throw new RecordError("일정 색상을 확인해 주세요.");
  const details = {
    color,
    location: text(input.location ?? "", "장소", 200, false),
    memo: text(input.memo === undefined ? "" : input.memo, "메모", 20000, false),
    repeat: repeat as Repeat,
    repeatUntil,
  };
  if (input.allDay === true) {
    if (
      !isDate(input.start) ||
      !isDate(input.end) ||
      input.end < input.start ||
      !isDate(addDays(input.end, 1))
    ) {
      throw new RecordError("종료일은 시작일과 같거나 이후여야 합니다.");
    }
    // 달력과 입력 화면에서는 마지막 날을 포함하고, 저장할 때는 배타적 종료일을 사용한다.
    return { kind, id, title, allDay: true, start: input.start, end: addDays(input.end, 1), ...details };
  }
  if (input.allDay !== false || typeof input.start !== "string" || typeof input.end !== "string") {
    throw new RecordError("일정 시간을 확인해 주세요.");
  }
  const start = toUtc(input.start);
  const end = toUtc(input.end);
  if (!start || !end || end <= start)
    throw new RecordError("종료 시각은 유효한 시작 시각보다 늦어야 합니다.");
  return { kind, id, title, allDay: false, start, end, ...details };
}

const tableFor: Record<Kind, string> = { event: "events", task: "tasks", note: "notes", journal: "journals" };

function write(db: DatabaseSync, item: RecordItem, create: boolean) {
  if (item.kind === "journal") {
    if (create)
      return db
        .prepare("INSERT INTO journals (body, date) VALUES (?, ?) ON CONFLICT(date) DO NOTHING")
        .run(item.body, item.date);
    return db.prepare("UPDATE journals SET body = ? WHERE date = ?").run(item.body, item.date);
  }
  if (item.kind === "event") {
    return db
      .prepare(
        create
          ? "INSERT INTO events (title, allDay, start, end, memo, repeat, repeatUntil, location, color, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          : "UPDATE events SET title = ?, allDay = ?, start = ?, end = ?, memo = ?, repeat = ?, repeatUntil = ?, location = ?, color = ? WHERE id = ?",
      )
      .run(
        item.title,
        Number(item.allDay),
        item.start,
        item.end,
        item.memo,
        item.repeat,
        item.repeatUntil,
        item.location ?? "",
        item.color,
        item.id,
      );
  }
  if (item.kind === "task") {
    return db
      .prepare(
        create
          ? "INSERT INTO tasks (title, due, completed, scheduled, project, memo, checklist, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
          : "UPDATE tasks SET title = ?, due = ?, completed = ?, scheduled = ?, project=?, memo=?, checklist=? WHERE id = ?",
      )
      .run(
        item.title,
        item.due,
        Number(item.completed),
        item.when,
        item.project,
        item.memo,
        JSON.stringify(item.checklist),
        item.id,
      );
  }
  return db
    .prepare(
      create
        ? "INSERT INTO notes (title, body, comments, id) VALUES (?, ?, ?, ?)"
        : "UPDATE notes SET title = ?, body = ?, comments = ? WHERE id = ?",
    )
    .run(item.title, item.body, JSON.stringify(item.comments), item.id);
}

export function mutateRecord(member: Member, method: "POST" | "PUT" | "DELETE", payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw new RecordError("입력 내용을 확인해 주세요.");
  let input = payload as Record<string, unknown>;
  const create = method === "POST";
  const kind = kindOf(input.kind);
  const reorder = method === "PUT" && kind === "task" && input.action === "reorder";
  if (input.action !== undefined && !reorder) {
    if (!create || kind !== "event" || (input.action !== "share" && input.action !== "mail"))
      throw new RecordError("지원하지 않는 요청입니다.");
    const { title, allDay, start, end, location } = input;
    const shared = input.action === "share";
    if (shared) {
      const source = recordId("event", input.source);
      if (
        input.confirm !== true ||
        !database(member, false).prepare("SELECT 1 FROM events WHERE id=?").get(source)
      )
        throw new RecordError("공유할 일정을 확인해 주세요.", 404);
    }
    // 메일과 원본의 메모, 반복 조건, 식별자는 저장하지 않는다.
    input = shared ? { title, allDay, start, end, location, shared } : { ...input, shared: false };
  }
  if (input.shared !== undefined && typeof input.shared !== "boolean")
    throw new RecordError("저장 공간을 확인해 주세요.");
  const shared = input.shared === true;
  if (shared && kind !== "note" && kind !== "event") throw new RecordError("개인 전용 항목입니다.", 403);

  const db = database(member, shared);
  const table = tableFor[kind],
    key = kind === "journal" ? "date" : "id";
  // 현재 버전 검사와 본문, 작성 이력 변경을 하나의 쓰기 잠금 안에서 처리한다.
  db.exec("BEGIN IMMEDIATE");
  try {
    if (reorder) {
      reorderTasks(db, input.order, member.name);
      db.exec("COMMIT");
      return { ok: true };
    }
    const id = create && kind !== "journal" ? randomUUID() : recordId(kind, create ? input.date : input.id);
    const previous = create ? undefined : db.prepare(`SELECT * FROM ${table} WHERE ${key}=?`).get(id);
    if (!create && !previous) throw new RecordError("항목을 찾을 수 없습니다.", 404);
    if (previous && previous.version !== input.version)
      throw new RecordError("다른 변경이 있습니다. 새로고침 후 다시 확인해 주세요.", 409);
    if (method === "DELETE") {
      if (shared && input.confirm !== true) throw new RecordError("공동 삭제를 확인해 주세요.");
      db.prepare(`DELETE FROM ${table} WHERE ${key}=?`).run(id);
      db.exec("COMMIT");
      return null;
    }
    if (kind === "event" && previous && input.color === undefined)
      input = { ...input, color: previous.color };
    if (kind === "task" && previous)
      input = {
        when: previous.scheduled,
        project: previous.project,
        memo: previous.memo,
        checklist: JSON.parse(String(previous.checklist)),
        ...input,
      };
    const item = parseRecord(input, kind, id);
    if (item.kind === "note") {
      // 클라이언트가 보낸 이력은 무시하고 잠금 안에서 현재 이력에만 덧붙인다.
      if (previous) item.comments = JSON.parse(String(previous.comments));
      if (input.comment !== undefined) {
        item.comments.push({
          author: member.name,
          createdAt: new Date().toISOString(),
          body: text(input.comment, "댓글", 2000),
        });
      }
    }
    if (!write(db, item, create).changes) throw new RecordError("이미 작성한 하루 기록입니다.", 409);
    const version = randomUUID(),
      author = String(previous?.author || member.name),
      editor = member.name;
    db.prepare(`UPDATE ${table} SET version=?,author=?,editor=? WHERE ${key}=?`).run(
      version,
      author,
      editor,
      id,
    );
    db.exec("COMMIT");
    return kind === "task" || kind === "journal"
      ? { ...item, version }
      : { ...item, version, author, editor, shared };
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}
