import { isDate, todayInSeoul } from "../lib/calendar";
import { readRecords } from "../lib/storage";
import { Planner } from "./planner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[]; view?: string | string[] }>;
}) {
  const query = await searchParams;
  const today = todayInSeoul();
  const date = isDate(query.date) ? query.date : today;
  const view = query.view === "tasks" || query.view === "inbox" ? "tasks" : query.view === "notes" ? "notes" : "calendar";
  return <Planner key={view + date} date={date} today={today} view={view} records={readRecords(view, date)} />;
}
