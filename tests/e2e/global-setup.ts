import { request, type FullConfig } from "@playwright/test";
import { authFile, owner, setupCode } from "./accounts";

/** 빈 임시 DB에 최초 소유자를 등록하고, 로그인된 쿠키를 모든 테스트가 쓰도록 저장한다. */
export default async function globalSetup(config: FullConfig) {
  const baseURL = String(config.projects[0].use.baseURL);
  const context = await request.newContext({ baseURL });
  const response = await context.post("/api/session", {
    headers: { Origin: new URL(baseURL).origin },
    data: { action: "owner", ...owner, code: setupCode, claim: true },
  });
  if (response.status() !== 204) throw new Error("소유자 등록 실패: " + response.status() + " " + (await response.text()));
  await context.storageState({ path: authFile });
  await context.dispose();
}
