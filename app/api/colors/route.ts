import { currentMember, invalidRequest } from "../../../lib/accounts";
import { validColors } from "../../../lib/colors";
import { readColors, saveColors } from "../../../lib/storage";

export async function GET() {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  return Response.json(readColors(member), { headers: { "Cache-Control": "private, no-store" } });
}
export async function PUT(request: Request) {
  const invalid = invalidRequest(request);
  if (invalid) return invalid;
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const input: unknown = await request.json().catch(() => null);
  if (!validColors(input)) return new Response(null, { status: 400 });
  saveColors(member, input);
  return Response.json(readColors(member));
}
