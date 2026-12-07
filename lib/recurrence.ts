import { addDays, dayBounds, isDate, localTime, moveMonth, toUtc } from "./calendar";
import type { Event } from "./records";

function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
}

export function occurrencesInMonth(event: Event, first: string, next: string): Event[] {
  if (event.repeat === "none") return [event];
  const startLocal = event.allDay ? event.start : localTime(event.start);
  const endLocal = event.allDay ? event.end : localTime(event.end);
  const anchor = startLocal.slice(0, 10);
  const span = daysBetween(anchor, endLocal.slice(0, 10));
  const earliest = addDays(first, -Math.min(span, daysBetween("1000-01-01", first)));
  const stepDays = event.repeat === "daily" ? 1 : event.repeat === "weekly" ? 7 : 0;
  const stepMonths = event.repeat === "yearly" ? 12 : 1;
  let index = Math.max(0, stepDays
    ? Math.ceil(daysBetween(anchor, earliest) / stepDays)
    : Math.ceil((monthIndex(earliest) - monthIndex(anchor)) / stepMonths));
  const windowStart = event.allDay ? first : dayBounds(first)[0];
  const windowEnd = event.allDay ? next : dayBounds(next)[0];
  const occurrences: Event[] = [];
  for (;; index++) {
    if (stepDays
      ? index * stepDays >= daysBetween(anchor, next)
      : index * stepMonths >= monthIndex(next) - monthIndex(anchor)) break;
    const day = stepDays ? addDays(anchor, index * stepDays)
      : moveMonth(anchor, index * stepMonths).slice(0, 8) + anchor.slice(8);
    if (event.repeatUntil && day > event.repeatUntil) break;
    // Preserve the day of month. A missing date, such as February 31, has no occurrence.
    if (!isDate(day)) continue;
    const endDay = addDays(day, span);
    if (!isDate(endDay)) continue;
    const start = index === 0 ? event.start : event.allDay ? day : toUtc(day + startLocal.slice(10));
    const end = index === 0 ? event.end : event.allDay ? endDay : toUtc(endDay + endLocal.slice(10));
    if (!start || !end || start >= end || start >= windowEnd || end <= windowStart) continue;
    occurrences.push(index === 0 ? event : { ...event, start, end, series: { start: event.start, end: event.end } });
  }
  return occurrences;
}
