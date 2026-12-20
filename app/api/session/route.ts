import { sessionAction } from "../../../lib/accounts";
export async function POST(request: Request) {
  try {
    return await sessionAction(request);
  } catch {
    return Response.json({ error: "계정 저장소 또는 이전 백업 상태를 확인해 주세요." }, { status: 500 });
  }
}
