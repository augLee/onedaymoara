import { startApp, testSetupCode } from "../../tests/helpers/server.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const jar = process.env.JSON_JAR;
assert(jar, "Set JSON_JAR to org.json:json:20250107");
mkdirSync("android/build/test", { recursive: true });
execFileSync("javac", ["-encoding", "UTF-8", "-cp", jar, "-d", "android/build/test",
  "android/src/Api.java", "android/src/Agenda.java", "android/tests/WidgetTest.java"]);
const app = await startApp();
try {
  let cookie = "";
  async function post(path, data) {
    const response = await fetch(app.origin + "/api/" + path, {
      method: "POST", body: JSON.stringify(data),
      headers: { Origin: app.origin, Cookie: cookie, "Content-Type": "application/json" },
    });
    assert(response.ok, await response.text());
    if (!cookie) cookie = response.headers.get("set-cookie").split(";")[0];
  }
  await post("session", { action: "owner", code: testSetupCode, name: "위젯테스트", password: "temporary-login", claim: true });
  for (const [title, when, due, completed = false] of [
    ["완료","2026-08-01",null,true], ["내일","2026-08-02",null], ["나중","someday",null],
    ["마감",null,"2026-08-01"], ["지연","2026-07-31",null], ["오늘","2026-08-01",null],
  ]) await post("records", { kind:"task", title, when, due, completed });
  for (const event of [
    {title:"여행",start:"2026-07-30",end:"2026-08-03",shared:true},
    {title:"일정1",start:"2026-08-01",end:"2026-08-01"},
    {title:"일정2",start:"2026-08-01",end:"2026-08-01"},
    {title:"자정",start:"2026-08-05T20:00",end:"2026-08-06T00:00",allDay:false},
    {title:"반복",start:"2026-08-07",end:"2026-08-07",repeat:"weekly"},
  ]) await post("records",{kind:"event",allDay:true,...event});
  execFileSync("java", ["-ea","-Dsun.net.http.allowRestrictedHeaders=true","-cp","android/build/test:"+jar,
    "kr.haru.moawidgets.WidgetTest",app.origin], {stdio:"inherit"});
} finally { await app.stop(); }
