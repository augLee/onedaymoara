// Playwright webServer: 임시 DB로 빌드된 앱을 띄우고, 종료 신호를 받으면 서버와 임시 폴더를 정리한다.
import { startApp } from "../helpers/server.mjs";

const app = await startApp({ port: Number(process.env.E2E_PORT) });
console.log("e2e server ready at " + app.origin);
let stopping = false;
const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  await app.stop();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
