"use client";
import { useEffect, useState } from "react";

async function session(action: string, fields: object = {}) {
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...fields }),
  });
  if (!response.ok) throw Error((await response.json()).error);
  if (action === "invite") return (await response.json()).code as string;
  document.body.hidden = true;
  try {
    localStorage.setItem("haru-session-change", String(Date.now()));
  } catch {
    /* 저장소가 차단된 브라우저에서도 현재 화면은 초기화한다. */
  }
  window.location.replace("/");
  return "";
}
export function Account({ name, partner }: { name?: string; partner?: boolean | null }) {
  const [mode, setMode] = useState("login");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const reset = () => {
      document.body.hidden = true;
      window.location.replace("/");
    };
    const storage = (e: StorageEvent) => {
      if (e.key === "haru-session-change") reset();
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) reset();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  async function act(action: string, values?: object) {
    setBusy(true);
    try {
      const code = await session(action, values);
      if (code) setMessage("15분 동안 유효한 초대 코드 · " + code);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  if (name)
    return (
      <div className="account">
        {name}
        {typeof partner === "boolean" && (
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("배우자의 공동 공간 접근을 변경하면 배우자 기기에서 다시 로그인해야 합니다. 계속할까요?"))
                void act("membership", { active: !partner });
            }}
          >
            {partner ? "배우자 공유 중지" : "배우자 공유 재개"}
          </button>
        )}
        {partner === null && (
          <button disabled={busy} onClick={() => act("invite")}>
            배우자 초대
          </button>
        )}
        <button disabled={busy} onClick={() => act("logout")}>
          로그아웃
        </button>
        {message && (
          <button role="status" onClick={() => setMessage("")}>
            {message} ×
          </button>
        )}
      </div>
    );
  return (
    <main className="login panel">
      <h1>하루모아</h1>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void act(mode, { ...Object.fromEntries(form), claim: form.has("claim") });
        }}
      >
        <label>
          계정
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setMessage("");
            }}
          >
            <option value="login">로그인</option>
            <option value="owner">최초 소유자 등록</option>
            <option value="join">배우자 초대 수락</option>
          </select>
        </label>
        <label>
          이름 (한글, 영문, 숫자, -, _)
          <input name="name" required maxLength={24} autoComplete="username" />
        </label>
        <label>
          비밀번호 (12자 이상)
          <input
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={128}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </label>
        {mode !== "login" && (
          <label>
            {mode === "owner" ? "서버 설정" : "초대"} 코드
            <input required name="code" type="password" />
          </label>
        )}
        {mode === "owner" && (
          <label>
            <input required type="checkbox" name="claim" /> 기존 DB의 모든 기록을 제 개인 공간으로 가져옵니다.
          </label>
        )}
        {message && <p role="alert">{message}</p>}
        <button className="primary-button" disabled={busy}>
          {busy ? "확인 중…" : mode === "login" ? "로그인" : "등록"}
        </button>
      </form>
    </main>
  );
}
