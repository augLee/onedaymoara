import { currentMember, invalidRequest } from "../../../lib/accounts";
import { isDate, todayInSeoul } from "../../../lib/calendar";
import { mutateRecord, readRecords, RecordError } from "../../../lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  const date = params.get("date") ?? todayInSeoul();
  const view = params.get("view") ?? "calendar";
  if (!isDate(date) || (view !== "calendar" && view !== "tasks" && view !== "inbox" && view !== "notes")) {
    return Response.json({ error: "조회할 날짜와 화면을 확인해 주세요." }, { status: 400 });
  }
  const scope = params.get("scope") ?? "all";
  if (!member.active && scope === "shared") return new Response(null, { status: 403 });
  if (scope !== "shared" && scope !== "private" && scope !== "all") return new Response(null, { status: 400 });
  return Response.json(readRecords(member, view, date, scope), { headers: { "Cache-Control": "no-store" } });
}

async function change(request: Request, method: "POST" | "PUT" | "DELETE") {
  const invalid = invalidRequest(request);
  if (invalid) return invalid;
  try {
    const payload: unknown = await request.json().catch(() => {
      throw new RecordError("입력 내용을 읽을 수 없습니다.");
    });
    const member = await currentMember();
    if (!member) return new Response(null, { status: 401 });
    const item = mutateRecord(member, method, payload);
    return method === "DELETE"
      ? new Response(null, { status: 204 })
      : Response.json(item, {
          status: method === "POST" ? 201 : 200,
        });
  } catch (error) {
    if (error instanceof RecordError) return Response.json({ error: error.message }, { status: error.status });

    return Response.json(
      { error: "SQLite 저장소에 접근할 수 없습니다. 서버 상태를 확인해 주세요." },
      { status: 500 },
    );
  }
}

export const POST = (request: Request) => change(request, "POST");
export const PUT = (request: Request) => change(request, "PUT");
export const DELETE = (request: Request) => change(request, "DELETE");
