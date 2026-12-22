"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { TaskTitle } from "./task-title";
import { Swatches } from "./colors";
import { palette, spaceColor } from "../lib/colors";
import { Comments } from "./notes";
import { addDays, localTime } from "../lib/calendar";
import { repeatLabels, type Kind, type RecordItem, type Repeat } from "../lib/records";

export const itemNames: Record<Kind, string> = {
  event: "일정",
  task: "할 일",
  note: "메모",
  journal: "하루 기록",
};

export type EditTarget = {
  kind: Kind;
  date?: string;
  focusComment?: boolean;
  item?: RecordItem;
};

export async function changeRecord(method: "POST" | "PUT" | "DELETE", payload: object) {
  const response = await fetch("/api/records", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "저장 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  }
  return response;
}

export function Editor({
  active,
  shared: initialShared,
  target,
  date,
  projects,

  defaultDue,
  defaultWhen,
  close,
  changed,
}: {
  shared: boolean;
  active: boolean;
  target: EditTarget;
  date: string;
  projects: string[];

  defaultDue: string;
  defaultWhen: string | null;
  close: () => void;
  changed: (created?: { shared: boolean; date: string }) => void;
}) {
  const { kind, item } = target;
  const task = item?.kind === "task" ? item : undefined;
  const [checklist, setChecklist] = useState(task?.checklist ?? []);
  const event = item?.kind === "event" ? item : undefined;
  const [sharing, setSharing] = useState(false);
  const [color, setColor] = useState<number | null>(event?.color ?? null);
  const [shared, setShared] = useState(initialShared);
  const canChoose = kind === "event" && !item && active;
  const anchor = event?.series ?? event;
  const taskWhen = item?.kind === "task" ? item.when : defaultWhen;
  const [whenType, setWhenType] = useState(
    taskWhen === "someday" ? "someday" : taskWhen ? "date" : "anytime",
  );
  const [whenDate, setWhenDate] = useState(taskWhen && taskWhen !== "someday" ? taskWhen : "");
  const dialog = useRef<HTMLDialogElement>(null);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  // 종일 전환 후 다시 계산하면 저장된 시각을 날짜로 잘못 읽으므로 처음 한 번만 계산한다.
  const [start, setStart] = useState(() =>
    anchor ? (allDay ? anchor.start : localTime(anchor.start)) : date + "T09:00",
  );
  const [end, setEnd] = useState(() =>
    anchor ? (allDay ? addDays(anchor.end, -1) : localTime(anchor.end)) : date + "T10:00",
  );
  const [repeat, setRepeat] = useState<Repeat>(event?.repeat ?? "none");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    if (target.focusComment) element?.querySelector<HTMLTextAreaElement>('textarea[name="comment"]')?.focus();
    return () => element?.close();
  }, [target.focusComment]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = fields.get("title");
    const body = fields.get("body");
    const values = {
      event: {
        color,
        location: fields.get("location"),
        title,
        allDay,
        start,
        end,
        repeat,
        repeatUntil: fields.get("repeatUntil") || null,
        memo: fields.get("memo"),
      },
      task: {
        title,
        when: whenType === "date" ? whenDate : whenType === "someday" ? "someday" : null,
        due: fields.get("due") || null,
        project: fields.get("project"),
        memo: fields.get("taskMemo"),
        checklist: checklist.filter((c) => c.title.trim()),
        completed: fields.has("completed"),
      },
      note: { title, body, comment: fields.get("comment") || undefined },
      journal: { date, body },
    };
    if (sharing) {
      if (fields.has("verified"))
        await send("POST", {
          action: "share",
          source: item?.id,
          confirm: true,
          kind,
          title,
          allDay,
          start,
          end,
          location: fields.get("location"),
        });
      return;
    }
    await send(item ? "PUT" : "POST", {
      shared,
      version: item?.version,
      kind,
      id: item?.id,
      ...values[kind],
    });
  }

  async function send(method: "POST" | "PUT" | "DELETE", payload: object) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await changeRecord(method, payload);
      changed(
        method === "POST" && kind === "event"
          ? { shared: sharing || shared, date: start.slice(0, 10) }
          : undefined,
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "변경을 저장하지 못했습니다.");
      setPending(false);
    }
  }

  function toggleAllDay(checked: boolean) {
    setAllDay(checked);
    setStart(checked ? start.slice(0, 10) : (start || date) + "T09:00");
    setEnd(checked ? end.slice(0, 10) : (end || date) + "T10:00");
  }

  const action = kind === "journal" || kind === "note" ? "작성" : "추가";
  return (
    <dialog
      ref={dialog}
      className="editor"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}
    >
      <form method="post" onSubmit={submit}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="editor-title">
            {itemNames[kind]} {item ? "수정" : action}
          </h2>
          <button className="icon-button" type="button" aria-label="닫기" onClick={close} disabled={pending}>
            ×
          </button>
        </div>
        <div className="editor-scroll">
          <fieldset className="form-fields" disabled={pending || confirmDelete}>
            {kind === "note" ? (
              item ? (
                shared && <p className="muted">배우자와 함께 편집하는 메모입니다.</p>
              ) : (
                active && (
                  <label className="checkbox-label">
                    <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{" "}
                    배우자와 함께 보기 및 편집
                  </label>
                )
              )
            ) : canChoose ? (
              <div>
                <div className="destination" role="group" aria-label="저장 공간">
                  {([false, true] as const).map((common) => (
                    <button
                      type="button"
                      key={String(common)}
                      aria-pressed={shared === common}
                      onClick={() => setShared(common)}
                    >
                      <i style={{ background: palette[spaceColor[common ? "shared" : "personal"]].ink }} />
                      {common ? "우리 공간" : "내 공간"}
                    </button>
                  ))}
                </div>
                <p className="muted access-hint" role="status">
                  {shared ? "배우자도 일정을 보고 수정할 수 있어요." : "나만 볼 수 있는 일정입니다."}
                </p>
              </div>
            ) : (
              <p className={shared || sharing ? "together" : "personal"}>
                {sharing
                  ? "우리 공간에 추가 · 독립된 일정 1건"
                  : shared
                    ? "우리 공간 · 함께 보기"
                    : "내 공간 · 나만 보기"}
              </p>
            )}
            {shared && item && (
              <p>
                작성 {item.author} · 마지막 수정 {item.editor}
              </p>
            )}
            {kind !== "journal" && (
              <label>
                제목
                {kind === "task" ? (
                  <TaskTitle autoFocus placeholder="제목을 입력하세요" defaultValue={task?.title} />
                ) : (
                  <input
                    name="title"
                    maxLength={120}
                    required
                    autoFocus
                    placeholder="제목을 입력하세요"
                    defaultValue={item && "title" in item ? item.title : ""}
                  />
                )}
              </label>
            )}
            {kind === "event" && (
              <>
                {!sharing && (
                  <section className="event-colors">
                    <div>
                      <strong>일정 색상</strong>
                      <span>{color === null ? "기본색" : palette[color].name}</span>
                      <button type="button" onClick={() => setColor(null)} disabled={color === null}>
                        기본색으로
                      </button>
                    </div>
                    <Swatches name="일정 색상" selected={color} choose={setColor} />
                  </section>
                )}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(event) => toggleAllDay(event.target.checked)}
                  />{" "}
                  종일 일정
                </label>
                <div className="date-fields">
                  <label>
                    {allDay ? "시작일" : "시작 (서울)"}
                    <input
                      name="start"
                      type={allDay ? "date" : "datetime-local"}
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                      required
                    />
                  </label>
                  <label>
                    {allDay ? "종료일 (포함)" : "종료 (서울)"}
                    <input
                      name="end"
                      type={allDay ? "date" : "datetime-local"}
                      value={end}
                      onChange={(event) => setEnd(event.target.value)}
                      required
                    />
                  </label>
                </div>
                <label>
                  장소
                  <input name="location" maxLength={200} defaultValue={event?.location ?? ""} />
                </label>
                {sharing ? (
                  <label className="checkbox-label">
                    <input type="checkbox" name="verified" required /> 제목, 일시, 장소에 민감한 정보가 없는지
                    확인했습니다.
                  </label>
                ) : (
                  <>
                    <label>
                      반복
                      <select value={repeat} onChange={(event) => setRepeat(event.target.value as Repeat)}>
                        {Object.entries(repeatLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {repeat !== "none" && (
                      <label>
                        반복 종료일 (선택)
                        <input
                          name="repeatUntil"
                          type="date"
                          min={start.slice(0, 10)}
                          defaultValue={event?.repeatUntil ?? ""}
                        />
                      </label>
                    )}
                    {event && event.repeat !== "none" && (
                      <p className="muted">수정이나 삭제는 반복 일정 전체에 적용됩니다.</p>
                    )}
                    <label>
                      일정 메모 (선택)
                      <textarea name="memo" maxLength={20000} rows={3} defaultValue={event?.memo ?? ""} />
                    </label>
                  </>
                )}
                {event && active && !shared && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setSharing(!sharing);
                      setConfirmDelete(false);
                    }}
                  >
                    {sharing ? "수정으로 돌아가기" : "우리 공간에 추가"}
                  </button>
                )}
              </>
            )}
            {kind === "task" && (
              <>
                <label>
                  프로젝트
                  <input
                    name="project"
                    maxLength={60}
                    list="projects"
                    placeholder="선택하거나 새 이름 입력"
                    defaultValue={task?.project ?? ""}
                  />
                </label>
                <datalist id="projects">
                  {projects.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
                <label>
                  언제 할까요?
                  <select value={whenType} onChange={(event) => setWhenType(event.target.value)}>
                    <option value="anytime">언제든지</option>
                    <option value="date">날짜 선택</option>
                    <option value="someday">언젠가</option>
                  </select>
                </label>
                {whenType === "date" && (
                  <label>
                    시작일
                    <input
                      type="date"
                      required
                      value={whenDate}
                      onChange={(event) => setWhenDate(event.target.value)}
                    />
                  </label>
                )}
                <label>
                  마감일 (선택)
                  <input
                    name="due"
                    type="date"
                    defaultValue={item?.kind === "task" ? (item.due ?? "") : defaultDue}
                  />
                </label>
                <label>
                  메모
                  <textarea rows={2} name="taskMemo" defaultValue={task?.memo} maxLength={20000} />
                </label>
                <div className="checklist">
                  {checklist.map((entry, index) => (
                    <div className="check-row" key={index}>
                      <input
                        type="checkbox"
                        aria-label={`체크 항목 ${index + 1} 완료`}
                        checked={entry.done}
                        onChange={() =>
                          setChecklist(checklist.map((v, i) => (i === index ? { ...v, done: !v.done } : v)))
                        }
                      />
                      <input
                        aria-label={`체크 항목 ${index + 1}`}
                        maxLength={120}
                        value={entry.title}
                        onChange={(e) =>
                          setChecklist(
                            checklist.map((v, i) => (i === index ? { ...v, title: e.target.value } : v)),
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label={`체크 항목 ${index + 1} 제거`}
                        onClick={() => setChecklist(checklist.filter((_, i) => i !== index))}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={checklist.length >= 100}
                    onClick={() => setChecklist([...checklist, { title: "", done: false }])}
                  >
                    ＋ 체크 항목
                  </button>
                </div>
                <label className="checkbox-label">
                  <input
                    name="completed"
                    type="checkbox"
                    defaultChecked={item?.kind === "task" && item.completed}
                  />{" "}
                  완료
                </label>
              </>
            )}
            {(kind === "note" || kind === "journal") && (
              <>
                {kind === "journal" && <p className="muted">{date}</p>}
                <label>
                  본문
                  <textarea
                    name="body"
                    required={kind === "journal"}
                    autoFocus={kind === "journal"}
                    maxLength={20000}
                    rows={6}
                    placeholder={
                      kind === "journal" ? "오늘의 일을 기록해 보세요" : "기억하고 싶은 내용을 적어 보세요"
                    }
                    defaultValue={item && "body" in item ? item.body : ""}
                  />
                </label>
              </>
            )}
            {item?.kind === "note" && (
              <section className="comments">
                <Comments comments={item.comments} />
                <label>
                  댓글 작성
                  <textarea
                    name="comment"
                    rows={2}
                    maxLength={2000}
                    placeholder="저장하면 댓글이 추가됩니다"
                  />
                </label>
              </section>
            )}
          </fieldset>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {confirmDelete && (
          <p className="delete-message">
            {item?.kind === "note" && item.comments.length
              ? shared
                ? "두 사람의 메모와 댓글을 모두 삭제할까요?"
                : "메모와 댓글을 모두 삭제할까요?"
              : event && event.repeat !== "none"
                ? shared
                  ? "두 사람의 반복 일정 전체가 삭제됩니다. 삭제할까요?"
                  : "반복 일정 전체를 삭제할까요?"
                : shared
                  ? "두 사람 모두에게서 삭제됩니다. 삭제할까요?"
                  : `이 ${itemNames[kind]} 항목을 삭제할까요?`}
          </p>
        )}
        <div className="editor-actions">
          {item && !sharing && (
            <button
              className="danger-button"
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirmDelete)
                  void send("DELETE", { shared, version: item.version, confirm: true, kind, id: item.id });
                else {
                  setError("");
                  setConfirmDelete(true);
                }
              }}
            >
              {confirmDelete ? "삭제 확인" : "삭제"}
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="secondary-button"
              type="button"
              disabled={pending}
              onClick={
                confirmDelete
                  ? () => {
                      setConfirmDelete(false);
                      setError("");
                    }
                  : close
              }
            >
              취소
            </button>
            {!confirmDelete && (
              <button className="primary-button" type="submit" disabled={pending}>
                {pending ? "저장 중" : sharing ? "우리 공간에 추가" : "저장"}
              </button>
            )}
          </div>
        </div>
      </form>
    </dialog>
  );
}
