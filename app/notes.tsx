import { useState, useRef } from "react";
import type { Note } from "../lib/records";
import { localTime } from "../lib/calendar";
import { Icon } from "./icons";

export function Comments({ comments }: { comments: Note["comments"] }) {
  return (
    <>
      <h3>댓글 {comments.length}</h3>
      {comments.map((comment, i) => (
        <article key={i}>
          <strong>{comment.author}</strong>{" "}
          <time dateTime={comment.createdAt}>{localTime(comment.createdAt).replace("T", " ")}</time>
          <p>{comment.body}</p>
        </article>
      ))}
    </>
  );
}

function byline(note: Note) {
  return [note.shared ? "공동 메모" : "개인 메모", note.author].filter(Boolean).join(" · ");
}

export function Notes({
  notes,
  query,
  edit,
}: {
  notes: Note[];
  query: string;
  edit: (note: Note, focusComment?: boolean) => void;
}) {
  const lastCard = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const term = query.trim().toLowerCase();
  const matches = term
    ? notes.filter((note) =>
        [note.title, note.body, ...note.comments.map((c) => c.body)].some((s) =>
          s.toLowerCase().includes(term),
        ),
      )
    : notes;
  const opened = matches.find((note) => note.id === selected);
  const current = opened ?? matches[0];
  if (!current) return <p className="empty">{term ? "검색 결과가 없습니다." : "작성한 메모가 없습니다."}</p>;
  return (
    <div className="notes" data-reading={!!opened}>
      <ul>
        {matches.map((note) => (
          <li key={note.id}>
            <button
              className="note-card"
              aria-current={current === note ? true : undefined}
              onClick={(event) => {
                lastCard.current = event.currentTarget;
                setSelected(note.id);
                requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
              }}
            >
              <strong>{note.title}</strong>
              {note.body && <span>{note.body}</span>}
              <small>
                {byline(note)}{" "}
                {!!note.comments.length && (
                  <>
                    <Icon name="comment" size={15} />
                    댓글 {note.comments.length}
                  </>
                )}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <section key={current.id} className="reader" aria-label="메모 내용">
        <div className="reader-tools">
          <button
            ref={back}
            className="back"
            onClick={() => {
              setSelected(null);
              requestAnimationFrame(() => lastCard.current?.focus());
            }}
          >
            <Icon name="left" />
            목록
          </button>
          <span>{byline(current)}</span>
          <button className="secondary-button" onClick={() => edit(current)}>
            메모 수정
          </button>
        </div>
        <h2>{current.title}</h2>
        <p>{current.body}</p>
        <section className="comments">
          <Comments comments={current.comments} />
          <button className="secondary-button" onClick={() => edit(current, true)}>
            댓글 작성
          </button>
        </section>
      </section>
    </div>
  );
}
