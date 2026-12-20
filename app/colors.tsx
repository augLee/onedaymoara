"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { palette, type Colors } from "../lib/colors";

export function ColorPicker({ colors, preview }: { colors: Colors; preview: (colors: Colors) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(colors);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  function update(next: Colors) {
    setDraft(next);
    preview(next);
  }
  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/colors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!response.ok) throw Error();
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("색상을 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  }
  function cancel() {
    preview(colors);
    dialog.current?.close();
  }
  return (
    <>
      <button
        className="color-trigger secondary-button"
        onClick={() => {
          setDraft(colors);
          setError("");
          dialog.current?.showModal();
        }}
      >
        <i className="event-dot" />
        <i className="shared-dot" />
        일정 색상
      </button>
      <dialog
        className="editor palette"
        ref={dialog}
        aria-labelledby="colors-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!saving) cancel();
        }}
      >
        <h2 id="colors-title">일정 색상</h2>
        <p className="muted">내 계정에서 보는 달력에만 적용됩니다.</p>
        {(["personal", "shared"] as const).map((key) => {
          const name = key === "personal" ? "내 공간" : "우리 공간";
          return (
            <fieldset key={key} disabled={saving}>
              <legend>
                {name} · {palette[draft[key]][0]}
              </legend>
              <Swatches name={name} selected={draft[key]} choose={(i) => update({ ...draft, [key]: i })} />
            </fieldset>
          );
        })}
        {error && <p role="alert">{error}</p>}
        <div className="editor-actions">
          <button disabled={saving} onClick={() => update({ personal: 0, shared: 1 })}>
            기본색
          </button>
          <button disabled={saving} className="secondary-button" onClick={cancel}>
            취소
          </button>
          <button className="primary-button" disabled={saving} onClick={save}>
            저장
          </button>
        </div>
      </dialog>
    </>
  );
}

export function Swatches({
  name,
  selected,
  choose,
}: {
  name: string;
  selected: number | null;
  choose: (i: number) => void;
}) {
  return (
    <div className="swatches">
      {palette.map(([label, value], i) => (
        <button
          type="button"
          key={label}
          aria-label={name + " " + label}
          aria-pressed={selected === i}
          title={label}
          style={{ backgroundColor: value }}
          onClick={() => choose(i)}
        >
          {selected === i ? "✓" : ""}
        </button>
      ))}
    </div>
  );
}
