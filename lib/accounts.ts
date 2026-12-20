import { cookies } from "next/headers";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const legacy = resolve(process.env.PLANNER_DB_PATH || "data/planner.sqlite");
export const root = legacy + ".v2";
export type Member = { slot: 1 | 2; name: string; active: number };
const cookieName = "haru_session";
const lifetime = 7 * 86400;
const secret = () => randomBytes(32).toString("hex");
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
let connection: DatabaseSync | undefined;
function accounts() {
  if (connection) return connection;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(root + "/accounts.sqlite", { timeout: 5000 });
  db.exec(`
 CREATE TABLE IF NOT EXISTS members(slot INTEGER PRIMARY KEY CHECK(slot IN (1,2)),name TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,password BLOB NOT NULL,active INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, slot INTEGER REFERENCES members(slot),expires INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS invite(id INTEGER PRIMARY KEY CHECK(id=1),hash TEXT,expires INTEGER) STRICT;
 CREATE TABLE IF NOT EXISTS attempts(time INTEGER) STRICT;`);
  connection = db;
  return db;
}
export async function currentMember() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  return accounts()
    .prepare("SELECT slot,name,active FROM sessions JOIN members USING(slot) WHERE hash=? AND expires>?")
    .get(digest(token), Date.now()) as Member | undefined;
}
export function invalidRequest(request: Request) {
  const origin = request.headers.get("origin");
  const protocol = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1);
  if (origin !== protocol + "://" + request.headers.get("host")?.toLowerCase())
    return Response.json({ error: "출처를 확인해 주세요." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return Response.json({ error: "JSON 요청이 필요합니다." }, { status: 415 });
}

// 운영 원본은 읽기 전용으로 열고 백업과 작업본 모두 확인한 뒤 소유자를 연결한다.
function migrate() {
  if (["owner", "shared.sqlite", "2.sqlite"].some((file) => existsSync(root + "/" + file)))
    throw Error("기존 계정 복구 필요");
  if (!existsSync(legacy)) {
    mkdirSync(root + "/owner", { mode: 0o700 });
    return;
  }
  const stage = mkdtempSync(root + "/migration-");
  try {
    const source = new DatabaseSync(legacy, { readOnly: true });
    try {
      for (const file of ["backup", "1"]) {
        const path = stage + "/" + file + ".sqlite";
        source.prepare("VACUUM INTO ?").run(path);
        const copy = new DatabaseSync(path, { readOnly: true });
        try {
          if (copy.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok") throw Error();
          for (const table of ["events", "tasks", "journals", "notes"]) {
            const sql = "SELECT COUNT(*) AS n FROM " + table;
            if (source.prepare(sql).get()?.n !== copy.prepare(sql).get()?.n) throw Error();
          }
        } finally {
          copy.close();
        }
      }
    } finally {
      source.close();
    }
    renameSync(stage, root + "/owner");
  } catch (error) {
    rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
export function partnerState() {
  const row = accounts().prepare("SELECT active FROM members WHERE slot=2").get();
  return row ? Boolean(row.active) : null;
}
const denied = () => Response.json({ error: "계정과 비밀번호 또는 등록 코드를 확인해 주세요." }, { status: 403 });
export async function sessionAction(request: Request) {
  const invalid = invalidRequest(request);
  if (invalid) return invalid;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return denied();
  const data = body as Record<string, unknown>;
  const jar = await cookies();
  const db = accounts();
  const now = Date.now();
  const token = jar.get(cookieName)?.value || "";
  const secure = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1)) === "https";
  if (data.action === "logout") {
    db.prepare("DELETE FROM sessions WHERE hash=?").run(digest(token));
    jar.delete(cookieName);
    return new Response(null, { status: 204, headers: { "Clear-Site-Data": '"cache"' } });
  }
  if (data.action === "membership") {
    if ((await currentMember())?.slot !== 1 || typeof data.active !== "boolean") return denied();
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!db.prepare("UPDATE members SET active=? WHERE slot=2").run(Number(data.active)).changes) return denied();
      db.prepare("DELETE FROM sessions WHERE slot=2").run();
      db.exec("COMMIT");
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
    return new Response(null, { status: 204 });
  }
  if (data.action === "invite") {
    if ((await currentMember())?.slot !== 1 || db.prepare("SELECT 1 FROM members WHERE slot=2").get())
      return denied();
    const code = secret();
    db.prepare("INSERT OR REPLACE INTO invite VALUES(1,?,?)").run(digest(code), now + 900000);
    return Response.json({ code }, { headers: { "Cache-Control": "no-store" } });
  }
  const { name, password, action, code } = data;
  if (
    typeof name !== "string" ||
    !/^[-_가-힣A-Za-z0-9]{1,24}$/.test(name) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    return denied();
  db.prepare("DELETE FROM attempts WHERE time<?").run(now - 60000);
  if (Number(db.prepare("SELECT COUNT(*) AS n FROM attempts").get()?.n) >= 12)
    return Response.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });
  db.prepare("INSERT INTO attempts VALUES(?)").run(now);
  const session = secret();
  db.exec("BEGIN IMMEDIATE");
  try {
    let slot: number;
    if (action === "login") {
      const row = db.prepare("SELECT * FROM members WHERE name=?").get(name);
      const key = scryptSync(password, String(row?.salt ?? secret()), 64);
      if (!row || !timingSafeEqual(key, row.password as Uint8Array)) return denied();
      slot = Number(row.slot);
    } else {
      if (typeof code !== "string" || db.prepare("SELECT 1 FROM members WHERE name=?").get(name)) return denied();
      if (action === "owner") {
        const setup = process.env.HARU_SETUP_CODE;
        if (
          !setup ||
          setup.length < 32 ||
          code !== setup ||
          data.claim !== true ||
          db.prepare("SELECT 1 FROM members").get()
        )
          return denied();
        migrate();
        slot = 1;
      } else if (
        action === "join" &&
        db.prepare("DELETE FROM invite WHERE hash=? AND expires>?").run(digest(code), now).changes
      ) {
        slot = 2;
      } else return denied();
      const salt = secret();
      db.prepare("INSERT INTO members(slot,name,salt,password) VALUES(?,?,?,?)").run(
        slot,
        name,
        salt,
        scryptSync(password, salt, 64),
      );
    }
    db.prepare("DELETE FROM sessions WHERE expires<=? OR hash=?").run(now, digest(token));
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(session), slot, now + lifetime * 1000);
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
  jar.set(cookieName, session, { httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: lifetime });
  return new Response(null, { status: 204 });
}
