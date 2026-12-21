"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isDate } from "../lib/calendar";
import { eventsOn, type Event } from "../lib/records";

export function MonthPicker({
  date,
  label,
  href,
}: {
  date: string;
  label: string;
  href: (date: string) => string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [year, setYear] = useState(date.slice(0, 4));
  const router = useRouter();
  return (
    <>
      <h2 id="calendar-month">
        <button
          onClick={() => {
            setYear(date.slice(0, 4));
            dialog.current?.showModal();
          }}
          aria-haspopup="dialog"
        >
          {label} <span aria-hidden="true">⌄</span>
        </button>
      </h2>
      <dialog className="editor month-picker" aria-label="연월 이동" ref={dialog}>
        <div className="month-controls">
          <button
            className="icon-button"
            aria-label="이전 해"
            disabled={+year <= 1000}
            onClick={() => setYear(String(+year - 1))}
          >
            ‹
          </button>
          <input
            aria-label="연도"
            type="number"
            min="1000"
            max="9999"
            value={year}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setYear(e.target.value)}
          />
          년
          <button
            className="icon-button"
            aria-label="다음 해"
            disabled={+year >= 9999}
            onClick={() => setYear(String(+year + 1))}
          >
            ›
          </button>
          <button className="icon-button" aria-label="닫기" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>
        <div className="months">
          {Array.from({ length: 12 }, (_, i) => {
            const target = year + "-" + String(i + 1).padStart(2, "0") + "-01";
            return (
              <button
                key={i}
                disabled={!isDate(target)}
                className={target.slice(0, 7) === date.slice(0, 7) ? "primary-button" : "secondary-button"}
                onClick={() => {
                  dialog.current?.close();
                  router.push(href(target));
                }}
              >
                {i + 1}월
              </button>
            );
          })}
        </div>
      </dialog>
    </>
  );
}

export function SwipeCalendar({
  children,
  previous,
  next,
}: {
  children: ReactNode;
  previous: string;
  next: string;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const router = useRouter();
  return (
    <div
      className="calendar-grid"
      onTouchStart={(e) => {
        const t = e.touches[0];
        start.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchCancel={() => {
        start.current = null;
      }}
      onTouchEnd={(e) => {
        const origin = start.current;
        start.current = null;
        if (!origin || e.touches.length) return;
        const t = e.changedTouches[0],
          dx = t.clientX - origin.x;
        if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(t.clientY - origin.y) * 1.6) return;
        const url = dx < 0 ? next : previous;
        if (url) router.push(url);
      }}
    >
      {children}
    </div>
  );
}

// 주 단위로 겹치지 않는 두 줄을 배정한다. 긴 일정부터 배치해 중간에 끊기지 않게 한다.
export function weekLayout(days: string[], month: string, events: Event[]) {
  const byDay = days.map((day) => (day.startsWith(month) ? eventsOn(events, day) : []));
  const spans = new Map<Event, { event: Event; first: number; last: number }>();
  byDay.forEach((items, i) =>
    items.forEach((event) => {
      const span = spans.get(event);
      if (span) span.last = i;
      else spans.set(event, { event, first: i, last: i });
    }),
  );
  const occupied = [-1, -1];
  const extra = byDay.map(() => 0);
  const bars = [];
  for (const span of [...spans.values()].sort((a, b) => a.first - b.first || b.last - a.last)) {
    const row = occupied.findIndex((end) => end < span.first);
    if (row === -1) {
      for (let i = span.first; i <= span.last; i++) extra[i]++;
    } else {
      occupied[row] = span.last;
      bars.push({ ...span, row });
    }
  }
  return { byDay, extra, bars };
}
