import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const testSetupCode = "a".repeat(40);

export async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

/** 빈 임시 DB로 빌드된 앱(`next start`)을 띄운다. PLANNER_TEST_DEV가 있으면 `next dev`를 쓴다. */
export async function startApp({ port, env = {} } = {}) {
  port ??= await freePort();
  const directory = await mkdtemp(join(tmpdir(), "planner-test-"));
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      process.env.PLANNER_TEST_DEV ? "dev" : "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      env: {
        ...process.env,
        HARU_SETUP_CODE: testSetupCode,
        PLANNER_DB_PATH: join(directory, "planner.sqlite"),
        NEXT_TELEMETRY_DISABLED: "1",
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (log += chunk));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
    await rm(directory, { recursive: true, force: true });
  };
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) break;
    if (log.includes("Ready in")) return { origin: `http://127.0.0.1:${port}`, port, stop, log: () => log };
    await delay(250);
  }
  await stop();
  throw new Error("앱 서버를 시작하지 못했습니다.\n" + log);
}
