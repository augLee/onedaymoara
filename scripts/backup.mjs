#!/usr/bin/env node
// 하루모아 SQLite 백업: PLANNER_DB_PATH + ".v2" 폴더의 모든 *.sqlite를 VACUUM INTO로 복사하고 무결성을 검사한다.
// 앱이 실행 중이어도 안전하게 복사된다(WAL 모드의 읽기 트랜잭션).
//
// 사용법: PLANNER_DB_PATH=/절대/경로/planner.sqlite node scripts/backup.mjs <백업폴더> [보관개수=14]
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [target, keepArg = "14"] = process.argv.slice(2);
const keep = Number(keepArg);
if (!process.env.PLANNER_DB_PATH || !target || !Number.isInteger(keep) || keep < 1) {
  console.error("사용법: PLANNER_DB_PATH=<DB 경로> node scripts/backup.mjs <백업폴더> [보관개수=14]");
  process.exit(2);
}
const root = resolve(process.env.PLANNER_DB_PATH) + ".v2";
const backups = resolve(target);
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error("백업할 폴더가 없습니다: " + root);
  process.exit(1);
}

// 이전 중 임시 폴더(migration-*)와 업그레이드 스냅샷(.before-upgrade-*)은 제외한다.
function databases(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith("migration-") ? [] : databases(path);
    return entry.isFile() && entry.name.endsWith(".sqlite") ? [path] : [];
  });
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = join(backups, "haru-" + stamp);
const files = databases(root);
if (!files.length) {
  console.error("백업할 SQLite 파일이 없습니다: " + root);
  process.exit(1);
}
try {
  for (const file of files) {
    const copy = join(destination, relative(root, file));
    mkdirSync(dirname(copy), { recursive: true, mode: 0o700 });
    const source = new DatabaseSync(file, { readOnly: true, timeout: 5000 });
    try {
      source.prepare("VACUUM INTO ?").run(copy);
    } finally {
      source.close();
    }
    const check = new DatabaseSync(copy, { readOnly: true });
    try {
      const result = check.prepare("PRAGMA integrity_check").get()?.integrity_check;
      if (result !== "ok") throw new Error(`무결성 검사 실패: ${relative(root, file)} (${result})`);
    } finally {
      check.close();
    }
    console.log("백업 완료: " + relative(root, file));
  }
} catch (error) {
  rmSync(destination, { recursive: true, force: true });
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// 오래된 백업부터 지워 최근 keep개만 남긴다.
const previous = readdirSync(backups)
  .filter((name) => name.startsWith("haru-"))
  .sort();
for (const name of previous.slice(0, Math.max(0, previous.length - keep))) {
  rmSync(join(backups, name), { recursive: true, force: true });
  console.log("오래된 백업 삭제: " + name);
}
console.log(`${files.length}개 파일을 ${destination}에 백업했습니다.`);
