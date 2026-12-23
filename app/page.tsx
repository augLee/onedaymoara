import { currentMember, partnerState } from "../lib/accounts";
import { Account, SessionRenewal } from "./account";
import { isDate, todayInSeoul } from "../lib/calendar";
import { readRecords } from "../lib/storage";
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
    : query.view !== "notes" && (query.scope === "private" || query.scope === "shared")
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
    <>
      {member.remembered && <SessionRenewal />}
      <Planner
        // 같은 달 안의 날짜 이동과 백그라운드 새로고침은 화면 상태(열린 편집 창 등)를 유지한다.
        key={member.name + scope + view + date.slice(0, 7)}
        initialList={query.view === "inbox" ? "inbox" : "all"}
        name={member.name}
        active={!!member.active}
        partner={member.slot === 1 ? partnerState() : undefined}
        scope={scope}
        date={date}
        today={today}
        view={view}
        records={readRecords(member, view, date, scope)}
      />
    </>
  );
}
