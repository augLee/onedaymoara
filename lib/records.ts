import { addDays, dayBounds, localTime } from "./calendar";

export const repeatLabels = {
  none: "반복 없음",
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
  yearly: "매년",
};
export type Repeat = keyof typeof repeatLabels;
export type Scope = "all" | "private" | "shared";
type Metadata = { shared?: boolean; version?: string; author?: string; editor?: string };
export type Event = Metadata & {
  color: number | null;
  location?: string;
  kind: "event";
  id: string;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  memo: string;
  repeat: Repeat;
  repeatUntil: string | null;
  series?: { start: string; end: string };
};
export type Task = Metadata & {
  kind: "task";
  project: string;
  memo: string;
  checklist: { title: string; done: boolean }[];
  id: string;
  title: string;
  when: string | null;
  due: string | null;
  completed: boolean;
};
export type NoteComment = { author: string; createdAt: string; body: string };
export type Note = Metadata & {
  comments: NoteComment[];
  kind: "note";
  id: string;
  title: string;
  body: string;
};
export type Journal = Metadata & { kind: "journal"; id: string; date: string; body: string };
export type RecordItem = Event | Task | Note | Journal;
export type Kind = RecordItem["kind"];
export type View = "calendar" | "tasks" | "inbox" | "notes";
export type Records = { events: Event[]; tasks: Task[]; notes: Note[]; journals: Journal[] };

export function eventsOn(events: Event[], date: string) {
  const [start, end] = dayBounds(date);
  return events
    .filter((event) =>
      event.allDay ? event.start <= date && event.end > date : event.start < end && event.end > start,
    )
    .sort(
      (left, right) => Number(right.allDay) - Number(left.allDay) || left.start.localeCompare(right.start),
    );
}

export function eventPeriod(event: Event) {
  if (!event.allDay) {
    const start = localTime(event.start);
    const end = localTime(event.end);
    return start.slice(0, 10) === end.slice(0, 10)
      ? `${start.slice(11)}–${end.slice(11)}`
      : `${start.replace("T", " ")} ~ ${end.replace("T", " ")}`;
  }
  const lastDay = addDays(event.end, -1);
  return event.start === lastDay ? "종일" : `${event.start} ~ ${lastDay} (종일)`;
}
