export const TIME_ZONE = "Asia/Seoul";
const localClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE, calendar: "iso8601", numberingSystem: "latn",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function localTime(instant: Date | string) {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  return localClock.format(date).replace(" ", "T");
}

export function todayInSeoul() {
  return localTime(new Date()).slice(0, 10);
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, count: number) {
  const instant = new Date(date + "T00:00:00Z");
  instant.setUTCDate(instant.getUTCDate() + count);
  return instant.toISOString().split("T")[0];
}

export function moveMonth(date: string, count: number) {
  const instant = new Date(date.slice(0, 7) + "-01T00:00:00Z");
  instant.setUTCMonth(instant.getUTCMonth() + count);
  return instant.toISOString().split("T")[0];
}

/** 서울 현지 입력을 UTC로 환산한다. 역사적 시차 변경으로 존재하지 않는 시각은 거부한다. */
export function toUtc(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) || !isDate(value.slice(0, 10))) return null;
  const nominal = Date.parse(value + ":00Z");
  const guess = new Date(nominal - 9 * 3_600_000);
  const correction = nominal - Date.parse(localTime(guess) + ":00Z");
  const instant = new Date(guess.getTime() + correction);
  return localTime(instant) === value ? instant.toISOString() : null;
}

export function dayBounds(date: string): [string, string] {
  // 서울의 역사적 자정 변경일도 그날 첫 유효 시각부터 조회한다.
  function startOfDay(day: string) {
    return toUtc(day + "T00:00") ?? toUtc(day + "T01:00") ?? day + "T00:00:00.000Z";
  }
  return [startOfDay(date), startOfDay(addDays(date, 1))];
}
