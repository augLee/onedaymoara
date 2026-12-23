import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApp, testSetupCode } from "./helpers/server.mjs";

// 공개 주소로 열기 전 필요한 보안 동작을 확인한다. 테스트 사이에 상태를 공유하므로 순서대로 실행한다.
const owner = "소유자";
const password = "a1b2"; // 허용하는 가장 짧은 길이
let app;

before(async () => {
  app = await startApp();
});
after(async () => {
  await app?.stop();
});

async function session(body, { client } = {}) {
  const response = await fetch(app.origin + "/api/session", {
    method: "POST",
    headers: {
      Origin: app.origin,
      "Content-Type": "application/json",
      ...(client && { "X-Forwarded-For": client }),
    },
    body: JSON.stringify(body),
  });
  return response.status;
}
const login = (name, pass, options) => session({ action: "login", name, password: pass }, options);

test("모든 응답에 보안 헤더를 붙이고 프레임워크 정보를 숨긴다", async () => {
  for (const path of ["/", "/manifest.webmanifest", "/prototype.html"]) {
    const response = await fetch(app.origin + path);
    const csp = response.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/, path);
    assert.match(csp, /frame-ancestors 'none'/, path);
    assert.doesNotMatch(csp, /unsafe-eval/, path);
    assert.equal(response.headers.get("x-frame-options"), "DENY", path);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(response.headers.get("referrer-policy"), "same-origin", path);
    assert.match(response.headers.get("strict-transport-security") ?? "", /max-age=\d+/, path);
    assert.equal(response.headers.get("x-powered-by"), null, path);
  }
});

test("비밀번호는 4자부터 허용하고 최초 소유자를 등록한다", async () => {
  assert.equal(
    await session({ action: "owner", name: owner, password: "a1b", code: testSetupCode, claim: true }),
    403,
  );
  assert.equal(
    await session({ action: "owner", name: owner, password, code: testSetupCode, claim: true }),
    204,
  );
});

test("성공한 로그인은 시도 제한에 포함하지 않는다", async () => {
  // 이전 방식(설치 전체 분당 12회)에서는 13번째 정상 로그인이 429였다.
  for (let i = 0; i < 15; i++) assert.equal(await login(owner, password), 204, `로그인 ${i + 1}회`);
});

test("로그인에 성공하면 그 이름의 실패 기록이 초기화된다", async () => {
  for (let i = 0; i < 4; i++) assert.equal(await login(owner, "wrong-password-x"), 403);
  assert.equal(await login(owner, password), 204);
  for (let i = 0; i < 4; i++) assert.equal(await login(owner, "wrong-password-x"), 403);
  assert.equal(await login(owner, password), 204);
});

test("한 이름에 5번 실패하면 그 이름만 잠기고 다른 이름은 영향받지 않는다", async () => {
  const target = "없는계정";
  for (let i = 0; i < 5; i++) assert.equal(await login(target, "wrong-password-x"), 403);
  assert.equal(await login(target, "wrong-password-x"), 429);
  assert.equal(await login(owner, password), 204);
});

test("한 주소에서 20번 실패하면 그 주소만 잠긴다", async () => {
  const attacker = { client: "203.0.113.7" };
  for (let i = 0; i < 20; i++) assert.equal(await login(`추측${i}`, "wrong-password-x", attacker), 403);
  assert.equal(await login(owner, password, attacker), 429);
  assert.equal(await login(owner, password, { client: "198.51.100.4" }), 204);
});

test("클라이언트가 X-Forwarded-For 앞쪽에 넣은 주소로는 잠금을 피할 수 없다", async () => {
  // 프록시는 실제 주소를 마지막에 덧붙이므로 마지막 값만 사용한다.
  // 헤더가 없는 요청은 Next.js가 127.0.0.1로 채우며, 지금까지 그 주소의 실패는 13회라 아직 잠기지 않았다.
  assert.equal(await login(owner, password, { client: "10.9.9.9, 203.0.113.7" }), 429);
});

test("로그인 유지에 동의한 유효 세션만 갱신하고 로그아웃 후에는 거부한다", async () => {
  const post = (data, cookie = "") => fetch(app.origin + "/api/session", {
    method: "POST",
    headers: { Origin: app.origin, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(data),
  });
  const renew = (cookie) => post({ action: "renew" }, cookie);
  for (const remember of [false, true]) {
    const response = await post({ action: "login", name: owner, password, remember });
    assert.equal(response.status, 204);
    const header = response.headers.get("set-cookie");
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=strict/i);
    assert.match(header, remember ? /Max-Age=7776000/ : /Max-Age=604800/);
    const cookie = header.split(";")[0];
    const fresh = await renew(cookie);
    assert.equal(fresh.status, remember ? 204 : 401);
    if (remember) assert.match(fresh.headers.get("set-cookie"), /Max-Age=7776000/);
    else assert.equal((await renew(cookie.replace("=", "=r_"))).status, 401);
    assert.equal((await post({ action: "logout" }, cookie)).status, 204);
    assert.equal((await renew(cookie)).status, 401);
  }
});
