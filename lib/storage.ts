import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { addDays, dayBounds, isDate, moveMonth, toUtc } from "./calendar";
import { occurrencesInMonth } from "./recurrence";
import { repeatLabels, type Event, type Journal, type Kind, type Note, type RecordItem, type Records, type Repeat, type Task, type View } from "./records";

export class RecordError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

let connection: DatabaseSync | undefined;

function database() {
  if (connection) return connection;
  const path = resolve(process.env.PLANNER_DB_PATH || "data/planner.sqlite");
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  try {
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
        id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS journals (date TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS events_by_start ON events (allDay, start);
      CREATE INDEX IF NOT EXISTS tasks_by_due ON tasks (due);
    `);
    db.exec("BEGIN IMMEDIATE");
    const columns = new Set(db.prepare("PRAGMA table_info(events)").all().map((column) => column.name));
    if (!columns.has("memo")) db.exec("ALTER TABLE events ADD COLUMN memo TEXT NOT NULL DEFAULT ''");
    if (!columns.has("repeat")) db.exec("ALTER TABLE events ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
    if (!columns.has("repeatUntil")) db.exec("ALTER TABLE events ADD COLUMN repeatUntil TEXT");
    if (!db.prepare("PRAGMA table_info(tasks)").all().some((column) => column.name === "scheduled")) {
      db.exec("ALTER TABLE tasks ADD COLUMN scheduled TEXT");
    }
    db.exec("COMMIT");
    connection = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** 월 조회는 월과 겹치는 일정과 해당 월의 마감일 및 기록을 반환한다. */
export function readRecords(view: View, selectedDate: string): Records {
  const db = database();
  const records: Records = { events: [], tasks: [], notes: [], journals: [] };
  if (view === "notes") {
    records.notes = db.prepare("SELECT 'note' AS kind, * FROM notes ORDER BY rowid DESC")
      .all().map((row) => ({ ...row }) as Note);
    return records;
  }
  if (view === "tasks" || view === "inbox") {
    records.tasks = db.prepare(`
      SELECT 'task' AS kind, id, title, due, completed, scheduled AS "when" FROM tasks
      ${view === "inbox" ? "WHERE due IS NULL" : ""}
      ORDER BY completed, due IS NULL, due, rowid DESC
    `)
      .all().map((row) => ({ ...row, completed: Boolean(row.completed) }) as Task);
    return records;
  }

  const first = moveMonth(selectedDate, 0);
  const next = moveMonth(selectedDate, 1);
  const [monthStart] = dayBounds(first);
  const [nextMonthStart] = dayBounds(next);
  records.events = db.prepare(`
    SELECT 'event' AS kind, * FROM events
    WHERE (allDay = 1 AND start < ? AND (end > ? OR repeat <> 'none'))
       OR (allDay = 0 AND start < ? AND (end > ? OR repeat <> 'none'))
    ORDER BY start, id
  `).all(next, first, nextMonthStart, monthStart)
    .flatMap((row) => occurrencesInMonth({ ...row, allDay: Boolean(row.allDay) } as Event, first, next))
    .sort((left, right) => left.start.localeCompare(right.start) || left.id.localeCompare(right.id));
  records.tasks = db.prepare(`
    SELECT 'task' AS kind, id, title, due, completed, scheduled AS "when" FROM tasks
    WHERE due >= ? AND due < ? ORDER BY completed, rowid DESC
  `).all(first, next).map((row) => ({ ...row, completed: Boolean(row.completed) }) as Task);
  records.journals = db.prepare(`
    SELECT 'journal' AS kind, date AS id, date, body FROM journals WHERE date >= ? AND date < ? ORDER BY date
  `).all(first, next).map((row) => ({ ...row }) as Journal);
  return records;
}

function text(value: unknown, name: string, max: number, required = true) {
  if (typeof value !== "string" || (required && !value.trim()) || value.length > max) {
    throw new RecordError(`${name}을(를) ${required ? "1자 이상 " : ""}${max.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`);
  }
  return value.trim();
}

function kindOf(value: unknown): Kind {
  if (value === "event" || value === "task" || value === "note" || value === "journal") return value;
  throw new RecordError("항목 종류를 확인해 주세요.");
}

function recordId(kind: Kind, id: unknown) {
  if (kind === "journal" && isDate(id)) return id;
  if (kind !== "journal" && typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return id;
  throw new RecordError("항목 ID를 확인해 주세요.");
}

function parseRecord(input: Record<string, unknown>, kind: Kind, id: string): RecordItem {
  if (kind === "journal") {
    if (!isDate(input.date) || input.date !== id) throw new RecordError("기록 날짜를 확인해 주세요.");
    return { kind, id, date: id, body: text(input.body, "본문", 20000) };
  }
  const title = text(input.title, "제목", 120);
  if (kind === "note") return { kind, id, title, body: text(input.body, "본문", 20000, false) };
  if (kind === "task") {
    if (input.due !== null && !isDate(input.due)) throw new RecordError("마감일을 확인해 주세요.");
    if (typeof input.completed !== "boolean") throw new RecordError("완료 상태를 확인해 주세요.");
    const when = input.when === undefined ? null : input.when;
    if (when !== null && when !== "someday" && !isDate(when)) throw new RecordError("시작일을 확인해 주세요.");
    return { kind, id, title, when, due: input.due, completed: input.completed };
  }
  const repeat = input.repeat === undefined ? "none" : input.repeat;
  if (typeof repeat !== "string" || !Object.hasOwn(repeatLabels, repeat)) {
    throw new RecordError("반복 주기를 확인해 주세요.");
  }
  const repeatUntil = repeat === "none" ? null : input.repeatUntil ?? null;
  if (repeatUntil !== null && (!isDate(repeatUntil) || typeof input.start !== "string" || repeatUntil < input.start.slice(0, 10))) {
    throw new RecordError("반복 종료일은 시작일과 같거나 이후여야 합니다.");
  }
  const details = { memo: text(input.memo === undefined ? "" : input.memo, "메모", 20000, false), repeat: repeat as Repeat, repeatUntil };
  if (input.allDay === true) {
    if (!isDate(input.start) || !isDate(input.end) || input.end < input.start || !isDate(addDays(input.end, 1))) {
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
  if (!start || !end || end <= start) throw new RecordError("종료 시각은 유효한 시작 시각보다 늦어야 합니다.");
  return { kind, id, title, allDay: false, start, end, ...details };
}

const tableFor: Record<Kind, string> = { event: "events", task: "tasks", note: "notes", journal: "journals" };

function write(item: RecordItem, create: boolean) {
  const db = database();
  if (item.kind === "journal") {
    if (create) return db.prepare("INSERT INTO journals (body, date) VALUES (?, ?) ON CONFLICT(date) DO NOTHING")
      .run(item.body, item.date);
    return db.prepare("UPDATE journals SET body = ? WHERE date = ?").run(item.body, item.date);
  }
  if (item.kind === "event") {
    return db.prepare(create
      ? "INSERT INTO events (title, allDay, start, end, memo, repeat, repeatUntil, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      : "UPDATE events SET title = ?, allDay = ?, start = ?, end = ?, memo = ?, repeat = ?, repeatUntil = ? WHERE id = ?"
    ).run(item.title, Number(item.allDay), item.start, item.end, item.memo, item.repeat, item.repeatUntil, item.id);
  }
  if (item.kind === "task") {
    return db.prepare(create
      ? "INSERT INTO tasks (title, due, completed, scheduled, id) VALUES (?, ?, ?, ?, ?)"
      : "UPDATE tasks SET title = ?, due = ?, completed = ?, scheduled = ? WHERE id = ?"
    ).run(item.title, item.due, Number(item.completed), item.when, item.id);
  }
  return db.prepare(create
    ? "INSERT INTO notes (title, body, id) VALUES (?, ?, ?)"
    : "UPDATE notes SET title = ?, body = ? WHERE id = ?"
  ).run(item.title, item.body, item.id);
}

export function mutateRecord(method: "POST" | "PUT" | "DELETE", payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new RecordError("입력 내용을 확인해 주세요.");
  }
  const input = payload as Record<string, unknown>;
  const kind = kindOf(input.kind);
  const create = method === "POST";
  const id = create && kind !== "journal" ? randomUUID() : recordId(kind, create ? input.date : input.id);
  if (method === "DELETE") {
    const key = kind === "journal" ? "date" : "id";
    const result = database().prepare(`DELETE FROM ${tableFor[kind]} WHERE ${key} = ?`).run(id);
    if (!result.changes) throw new RecordError("항목이 이미 삭제되었습니다.", 404);
    return null;
  }
  const values = !create && kind === "task" && input.when === undefined
    ? { ...input, when: database().prepare("SELECT scheduled FROM tasks WHERE id = ?").get(id)?.scheduled ?? null }
    : input;
  const item = parseRecord(values, kind, id);
  const result = write(item, create);
  if (!result.changes) {
    throw create
      ? new RecordError("이 날짜의 하루 기록이 이미 있습니다. 화면을 새로고침한 뒤 수정해 주세요.", 409)
      : new RecordError("수정할 항목을 찾을 수 없습니다.", 404);
  }
  return item;
}
