import { isDate, todayInSeoul } from "../../../lib/calendar";
import { mutateRecord, readRecords, RecordError } from "../../../lib/storage";

export const runtime = "nodejs";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const date = params.get("date") ?? todayInSeoul();
  const view = params.get("view") ?? "calendar";
  if (!isDate(date) || (view !== "calendar" && view !== "tasks" && view !== "inbox" && view !== "notes")) {
    return Response.json({ error: "조회할 날짜와 화면을 확인해 주세요." }, { status: 400 });
  }
  return Response.json(readRecords(view, date), { headers: { "Cache-Control": "no-store" } });
}

async function change(request: Request, method: "POST" | "PUT" | "DELETE") {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  // Next.js can use its internal listener address for request.url.
  const host = request.headers.get("host") ?? url.host;
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  if (origin && origin !== `${protocol}://${host.toLowerCase()}`) {
    return Response.json({ error: "이 앱에서 보낸 요청만 허용합니다." }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ error: "JSON 요청이 필요합니다." }, { status: 415 });
  }
  try {
    const payload: unknown = await request.json().catch(() => {
      throw new RecordError("입력 내용을 읽을 수 없습니다.");
    });
    const item = mutateRecord(method, payload);
    return method === "DELETE" ? new Response(null, { status: 204 }) : Response.json(item, {
      status: method === "POST" ? 201 : 200,
    });
  } catch (error) {
    if (error instanceof RecordError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "SQLite 저장소에 접근할 수 없습니다. 서버 상태를 확인해 주세요." }, { status: 500 });
  }
}

export const POST = (request: Request) => change(request, "POST");
export const PUT = (request: Request) => change(request, "PUT");
export const DELETE = (request: Request) => change(request, "DELETE");
