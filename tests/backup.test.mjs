import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

function runBackup(dbPath, target, keep) {
  return spawnSync(process.execPath, ["scripts/backup.mjs", target, ...(keep ? [String(keep)] : [])], {
    env: { ...process.env, PLANNER_DB_PATH: dbPath },
    encoding: "utf8",
  });
}

test("백업은 설치 폴더의 모든 DB를 복사하고 임시·스냅샷 파일은 제외하며 보관 개수를 지킨다", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planner-backup-"));
  try {
    const dbPath = join(directory, "planner.sqlite");
    const root = dbPath + ".v2";
    mkdirSync(join(root, "owner"), { recursive: true });
    mkdirSync(join(root, "migration-abc"));
    const files = ["accounts.sqlite", "owner/1.sqlite", "2.sqlite", "shared.sqlite", "migration-abc/1.sqlite"];
    for (const file of files) {
      const db = new DatabaseSync(join(root, file));
      db.exec("PRAGMA journal_mode = WAL; CREATE TABLE notes(title TEXT); INSERT INTO notes VALUES('보존할 메모');");
      db.close();
    }
    new DatabaseSync(join(root, "owner/1.sqlite.before-upgrade-x")).close();
    const target = join(directory, "backups");

    for (let run = 0; run < 3; run++) assert.equal(runBackup(dbPath, target, 2).status, 0);
    const kept = readdirSync(target).sort();
    assert.equal(kept.length, 2, "최근 2개만 남는다");

    const latest = join(target, kept.at(-1));
    for (const file of ["accounts.sqlite", "owner/1.sqlite", "2.sqlite", "shared.sqlite"]) {
      const copy = new DatabaseSync(join(latest, file), { readOnly: true });
      assert.equal(copy.prepare("SELECT title FROM notes").get()?.title, "보존할 메모", file);
      copy.close();
    }
    assert.equal(existsSync(join(latest, "migration-abc")), false);
    assert.equal(existsSync(join(latest, "owner/1.sqlite.before-upgrade-x")), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("설치 폴더가 없으면 실패한다", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planner-backup-"));
  try {
    const result = runBackup(join(directory, "missing.sqlite"), join(directory, "backups"));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /백업할 폴더가 없습니다/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
