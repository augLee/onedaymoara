import type { Task } from "./records";

export const taskLists = {
  all: "전체",
  inbox: "수집함",
  today: "오늘",
  upcoming: "예정",
  anytime: "언제든지",
  someday: "언젠가",
  completed: "완료",
};
export type TaskList = keyof typeof taskLists;

function upcomingDate(task: Task, today: string) {
  return [task.when === "someday" ? null : task.when, task.due]
    .filter((day): day is string => day !== null && day > today)
    .sort()[0];
}

export function tasksForList(tasks: Task[], list: TaskList, today: string) {
  if (list === "completed") return tasks.filter((task) => task.completed);
  const active = tasks.filter((task) => !task.completed);
  if (list === "inbox") return active.filter((t) => !t.when && !t.due && !t.project);
  if (list === "all") return active;
  if (list === "today")
    return active.filter(
      ({ when, due }) =>
        (when !== null && when !== "someday" && when <= today) || (due !== null && due <= today),
    );
  if (list === "upcoming")
    return active
      .flatMap((task) => {
        const date = upcomingDate(task, today);
        return date ? [{ task, date }] : [];
      })
      .sort((left, right) => left.date.localeCompare(right.date))
      .map(({ task }) => task);
  if (list === "someday") return active.filter(({ when }) => when === "someday");
  return active.filter(({ when }) => when === null || (when !== "someday" && when <= today));
}

export function groupTasks(tasks: Task[], list: TaskList, today: string) {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const key =
      (list === "upcoming" ? upcomingDate(task, today) : null) ??
      (task.when === "someday" ? (task.due ?? "언젠가") : (task.when ?? task.due ?? "날짜 없음"));
    const group = groups.get(key);
    if (group) group.push(task);
    else groups.set(key, [task]);
  }
  return [...groups].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}
