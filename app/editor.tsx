"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, localTime } from "../lib/calendar";
import { repeatLabels, type Kind, type RecordItem, type Repeat } from "../lib/records";

export const itemNames: Record<Kind, string> = {
  event: "일정", task: "할 일", note: "메모", journal: "하루 기록",
};

export type EditTarget = { kind: Kind; item?: RecordItem };

export async function changeRecord(method: "POST" | "PUT" | "DELETE", payload: object) {
  const response = await fetch("/api/records", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "저장 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export function Editor({ target, date, defaultDue, defaultWhen, close, changed }: {
  target: EditTarget; date: string; defaultDue: string; defaultWhen: string | null; close: () => void; changed: () => void;
}) {
  const { kind, item } = target;
  const event = item?.kind === "event" ? item : undefined;
  const anchor = event?.series ?? event;
  const taskWhen = item?.kind === "task" ? item.when : defaultWhen;
  const [whenType, setWhenType] = useState(taskWhen === "someday" ? "someday" : taskWhen ? "date" : "anytime");
  const [whenDate, setWhenDate] = useState(taskWhen && taskWhen !== "someday" ? taskWhen : "");
  const dialog = useRef<HTMLDialogElement>(null);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [start, setStart] = useState(anchor ? allDay ? anchor.start : localTime(anchor.start) : date + "T09:00");
  const [end, setEnd] = useState(anchor ? allDay ? addDays(anchor.end, -1) : localTime(anchor.end) : date + "T10:00");
  const [repeat, setRepeat] = useState<Repeat>(event?.repeat ?? "none");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = fields.get("title");
    const body = fields.get("body");
    const values = {
      event: { title, allDay, start, end, repeat, repeatUntil: fields.get("repeatUntil") || null, memo: fields.get("memo") },
      task: {
        title, when: whenType === "date" ? whenDate : whenType === "someday" ? "someday" : null,
        due: fields.get("due") || null, completed: fields.has("completed"),
      },
      note: { title, body },
      journal: { date, body },
    };
    await send(item ? "PUT" : "POST", { kind, id: item?.id, ...values[kind] });
  }

  async function send(method: "POST" | "PUT" | "DELETE", payload: object) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await changeRecord(method, payload);
      changed();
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
    <dialog ref={dialog} className="editor" aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault();
      if (!pending) close();
    }}>
      <form onSubmit={submit}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="editor-title">{itemNames[kind]} {item ? "수정" : action}</h2>
          <button className="icon-button" type="button" aria-label="닫기" onClick={close} disabled={pending}>×</button>
        </div>
        <fieldset className="form-fields" disabled={pending || confirmDelete}>
          {kind !== "journal" && <label>제목
            <input name="title" maxLength={120} required autoFocus placeholder="제목을 입력하세요" defaultValue={item && "title" in item ? item.title : ""} />
          </label>}
          {kind === "event" && <>
            <label className="checkbox-label">
              <input type="checkbox" checked={allDay} onChange={(event) => toggleAllDay(event.target.checked)} /> 종일 일정
            </label>
            <div className="date-fields">
              <label>{allDay ? "시작일" : "시작 (서울)"}
                <input name="start" type={allDay ? "date" : "datetime-local"} value={start} onChange={(event) => setStart(event.target.value)} required />
              </label>
              <label>{allDay ? "종료일 (포함)" : "종료 (서울)"}
                <input name="end" type={allDay ? "date" : "datetime-local"} value={end} onChange={(event) => setEnd(event.target.value)} required />
              </label>
            </div>
            <label>반복
              <select value={repeat} onChange={(event) => setRepeat(event.target.value as Repeat)}>
                {Object.entries(repeatLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {repeat !== "none" && <label>반복 종료일 (선택)
              <input name="repeatUntil" type="date" min={start.slice(0, 10)} defaultValue={event?.repeatUntil ?? ""} />
            </label>}
            {event && event.repeat !== "none" && <p className="muted">수정이나 삭제는 반복 일정 전체에 적용됩니다.</p>}
            <label>일정 메모 (선택)
              <textarea name="memo" maxLength={20000} rows={3} defaultValue={event?.memo ?? ""} />
            </label>
          </>}
          {kind === "task" && <>
            <label>언제 할까요?
              <select value={whenType} onChange={(event) => setWhenType(event.target.value)}>
                <option value="anytime">언제든지</option>
                <option value="date">날짜 선택</option>
                <option value="someday">언젠가</option>
              </select>
            </label>
            {whenType === "date" && <label>시작일
              <input type="date" required value={whenDate} onChange={(event) => setWhenDate(event.target.value)} />
            </label>}
            <label>마감일 (선택)
              <input name="due" type="date" defaultValue={item?.kind === "task" ? item.due ?? "" : defaultDue} />
            </label>
            <label className="checkbox-label">
              <input name="completed" type="checkbox" defaultChecked={item?.kind === "task" && item.completed} /> 완료
            </label>
          </>}
          {(kind === "note" || kind === "journal") && <>
            {kind === "journal" && <p className="muted">{date}</p>}
            <label>본문
              <textarea name="body" required={kind === "journal"} autoFocus={kind === "journal"} maxLength={20000} rows={6}
                placeholder={kind === "journal" ? "오늘의 일을 기록해 보세요" : "기억하고 싶은 내용을 적어 보세요"}
                defaultValue={item && "body" in item ? item.body : ""} />
            </label>
          </>}
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        {confirmDelete && <p className="delete-message">{event && event.repeat !== "none"
          ? "반복 일정 전체를 삭제할까요?" : `이 ${itemNames[kind]} 항목을 삭제할까요?`}</p>}
        <div className="editor-actions">
          {item && <button className="danger-button" type="button" disabled={pending} onClick={() => {
            if (confirmDelete) void send("DELETE", { kind, id: item.id });
            else { setError(""); setConfirmDelete(true); }
          }}>{confirmDelete ? "삭제 확인" : "삭제"}</button>}
          <div className="flex flex-wrap gap-2">
            <button className="secondary-button" type="button" disabled={pending}
              onClick={confirmDelete ? () => { setConfirmDelete(false); setError(""); } : close}>취소</button>
            {!confirmDelete && <button className="primary-button" type="submit" disabled={pending}>{pending ? "저장 중" : "저장"}</button>}
          </div>
        </div>
      </form>
    </dialog>
  );
}
