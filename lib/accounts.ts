import { cookies } from "next/headers";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

// DB는 실행 시점의 경로이므로 빌드 출력 추적에서 제외한다(Next.js 빌드 경고 안내에 따름).
const legacy = resolve(/*turbopackIgnore: true*/ process.env.PLANNER_DB_PATH || "data/planner.sqlite");
export const root = legacy + ".v2";
export type Member = { slot: 1 | 2; name: string; active: number };
const cookieName = "haru_session";
const regularLifetime = 7 * 86400;
const rememberedLifetime = 90 * 86400;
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
 CREATE TABLE IF NOT EXISTS attempts(time INTEGER) STRICT;
 CREATE TABLE IF NOT EXISTS login_failures(key TEXT NOT NULL, time INTEGER NOT NULL) STRICT;
 CREATE INDEX IF NOT EXISTS login_failures_by_key ON login_failures(key, time);`);
  connection = db;
  return db;
}
export async function currentMember() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const member = accounts()
    .prepare("SELECT slot,name,active FROM sessions JOIN members USING(slot) WHERE hash=? AND expires>?")
    .get(digest(token), Date.now()) as Member | undefined;
  return member && { ...member, remembered: token.startsWith("r_") };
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
  if (!existsSync(/*turbopackIgnore: true*/ legacy)) {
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

// 실패한 시도만 센다. 이름별 제한은 한 계정을 겨냥한 추측을, 주소별 제한은 여러 이름을 돌려 쓰는 추측을 막는다.
// 전체 제한은 scrypt 계산 부담을 막는 마지막 안전장치다.
const failureWindow = 15 * 60_000;
const failureLimits = { name: 5, client: 20, all: 200 };
// 앱은 127.0.0.1에만 바인딩하고 프록시(Tailscale Serve·Funnel) 뒤에서 실행한다.
// 프록시가 덧붙인 마지막 값만 믿고, 클라이언트가 앞에 넣은 값은 무시한다.
// 프록시가 헤더를 보내지 않으면 Next.js가 소켓 주소(127.0.0.1)를 채우므로 모든 요청이 한 주소로 묶인다.
function clientAddress(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;
}
function failureKeys(request: Request, name: string) {
  const client = clientAddress(request);
  return { name: "name:" + name.toLowerCase(), client: client && "client:" + client };
}
function tooManyFailures(db: DatabaseSync, keys: ReturnType<typeof failureKeys>, now: number) {
  db.prepare("DELETE FROM login_failures WHERE time<?").run(now - failureWindow);
  const count = (key: string | null) =>
    Number(
      key === null
        ? db.prepare("SELECT COUNT(*) AS n FROM login_failures").get()?.n
        : db.prepare("SELECT COUNT(*) AS n FROM login_failures WHERE key=?").get(key)?.n,
    );
  return (
    count(keys.name) >= failureLimits.name ||
    (keys.client !== null && count(keys.client) >= failureLimits.client) ||
    count(null) >= failureLimits.all
  );
}
function recordFailure(db: DatabaseSync, keys: ReturnType<typeof failureKeys>, now: number) {
  const insert = db.prepare("INSERT INTO login_failures VALUES(?,?)");
  insert.run(keys.name, now);
  if (keys.client) insert.run(keys.client, now);
}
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
  const cookieOptions = { httpOnly: true, sameSite: "strict" as const, secure, path: "/" };
  if (data.action === "renew") {
    // 토큰 전체의 해시가 일치해야 한다. 일반 세션에는 로그인 유지를 사후 적용하지 않는다.
    if (!/^r_[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 401 });
    const updated = db.prepare("UPDATE sessions SET expires=? WHERE hash=? AND expires>?")
      .run(now + rememberedLifetime * 1000, digest(token), now);
    if (!updated.changes) {
      jar.delete(cookieName);
      return new Response(null, { status: 401 });
    }
    jar.set(cookieName, token, { ...cookieOptions, maxAge: rememberedLifetime });
    return new Response(null, { status: 204 });
  }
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
    password.length < 4 ||
    password.length > 128
  )
    return denied();
  const keys = failureKeys(request, name);
  if (tooManyFailures(db, keys, now))
    return Response.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });
  let failedAttempt = false;
  const failure = () => {
    failedAttempt = true;
    return denied();
  };
  const remember = action === "login" && data.remember === true;
  const lifetime = remember ? rememberedLifetime : regularLifetime;
  const session = (remember ? "r_" : "") + secret();
  db.exec("BEGIN IMMEDIATE");
  try {
    let slot: number;
    if (action === "login") {
      const row = db.prepare("SELECT * FROM members WHERE name=?").get(name);
      const key = scryptSync(password, String(row?.salt ?? secret()), 64);
      if (!row || !timingSafeEqual(key, row.password as Uint8Array)) return failure();
      slot = Number(row.slot);
    } else {
      if (typeof code !== "string" || db.prepare("SELECT 1 FROM members WHERE name=?").get(name)) return failure();
      if (action === "owner") {
        const setup = process.env.HARU_SETUP_CODE;
        if (
          !setup ||
          setup.length < 32 ||
          code !== setup ||
          data.claim !== true ||
          db.prepare("SELECT 1 FROM members").get()
        )
          return failure();
        migrate();
        slot = 1;
      } else if (
        action === "join" &&
        db.prepare("DELETE FROM invite WHERE hash=? AND expires>?").run(digest(code), now).changes
      ) {
        slot = 2;
      } else return failure();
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
    db.prepare("DELETE FROM login_failures WHERE key=?").run(keys.name);
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    // 실패 기록은 되돌린 트랜잭션 밖에서 남긴다.
    if (failedAttempt) recordFailure(db, keys, now);
  }
  jar.set(cookieName, session, { ...cookieOptions, maxAge: lifetime });
  return new Response(null, { status: 204 });
}
