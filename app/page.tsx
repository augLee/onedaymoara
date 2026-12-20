import { currentMember, partnerState } from "../lib/accounts";
import { Account } from "./account";
import { demoMail } from "../lib/mail";
import { isDate, todayInSeoul } from "../lib/calendar";
import { readColors, readRecords } from "../lib/storage";
import { Planner } from "./planner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; date?: string | string[]; view?: string | string[] }>;
}) {
  const query = await searchParams;
  const member = await currentMember();
  if (!member) return <Account />;
  const scope = !member.active
    ? "private"
    : query.scope === "private" || query.scope === "shared"
      ? query.scope
      : "all";
  const today = todayInSeoul();
  const date = isDate(query.date) ? query.date : today;
  const view =
    scope !== "shared" && (query.view === "tasks" || query.view === "inbox")
      ? "tasks"
      : query.view === "notes"
        ? "notes"
        : "calendar";
  return (
    <Planner
      key={member.name + scope + view + date}
      colors={readColors(member)}
      initialList={query.view === "inbox" ? "inbox" : "all"}
      name={member.name}
      active={!!member.active}
      partner={member.slot === 1 ? partnerState() : undefined}
      scope={scope}
      mail={scope === "private" ? demoMail.candidates(member.name)[0] : undefined}
      date={date}
      today={today}
      view={view}
      records={readRecords(member, view, date, scope)}
    />
  );
}
