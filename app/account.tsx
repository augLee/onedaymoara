"use client";
import { useEffect, useRef, useState } from "react";

import { Brand } from "./icons";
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
  window.location.replace(action === "login" ? "/" + window.location.search : "/");
  return "";
}
// 갱신은 화면을 실제로 열었을 때만 한다. 위젯의 백그라운드 조회는 만료를 연장하지 않는다.
let renewedAt = 0;
export function SessionRenewal() {
  useEffect(() => {
    const renew = async () => {
      if (document.hidden || Date.now() - renewedAt < 3_600_000) return;
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "renew" }),
      }).catch(() => null);
      if (response?.ok) renewedAt = Date.now();
      if (response?.status === 401) window.location.reload();
    };
    void renew();
    document.addEventListener("visibilitychange", renew);
    return () => document.removeEventListener("visibilitychange", renew);
  }, []);
  return null;
}

export function Account({ name, partner }: { name?: string; partner?: boolean | null }) {
  const [remember, setRemember] = useState(false);
  const [mode, setMode] = useState("login");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const inviteInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setRemember(navigator.userAgent.includes("HaruMoaAndroid/"));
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
      if (code) {
        setInvite(code);
        setCopyStatus("");
        setMessage("");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopyStatus("복사했습니다.");
    } catch {
      // 클립보드가 차단된 브라우저에서는 바로 복사할 수 있게 코드를 선택해 둔다.
      inviteInput.current?.focus();
      inviteInput.current?.select();
      setCopyStatus("자동 복사가 안 됩니다. 선택된 코드를 직접 복사해 주세요.");
    }
  }
  if (name)
    return (
      <div className="account">
        <button className="avatar" popoverTarget="profile" aria-label="계정 메뉴">
          {name[0]}
        </button>
        <div popover="auto" id="profile">
          <strong>{name}</strong>
          {typeof partner === "boolean" && (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "배우자의 공동 공간 접근을 변경하면 배우자 기기에서 다시 로그인해야 합니다. 계속할까요?",
                  )
                )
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
          {invite && (
            <div className="invite-code" role="group" aria-label="배우자 초대 코드">
              <label>
                초대 코드 (15분 동안 유효)
                <input ref={inviteInput} readOnly value={invite} onFocus={(e) => e.currentTarget.select()} />
              </label>
              <button className="primary-button" onClick={() => void copyInvite()}>
                복사
              </button>
              <button onClick={() => setInvite("")}>닫기</button>
              <p role="status">{copyStatus}</p>
            </div>
          )}
        </div>
      </div>
    );
  return (
    <main className="login panel">
      <h1 className="brand">
        <Brand />
      </h1>
      <p className="muted">일정과 할 일, 메모를 한곳에서 관리하세요.</p>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void act(mode, {
            ...Object.fromEntries(form),
            claim: form.has("claim"),
            remember: mode === "login" && remember,
          });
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
          비밀번호 (4자 이상)
          <input
            name="password"
            type="password"
            required
            minLength={4}
            maxLength={128}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </label>
        {mode === "login" && (
          <label className="checkbox-label">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            이 기기에서 로그인 유지 (90일 미접속 시 만료)
          </label>
        )}
        {mode !== "login" && (
          <label>
            {mode === "owner" ? "서버 설정" : "초대"} 코드
            <input required name="code" type="password" />
          </label>
        )}
        {mode === "owner" && (
          <label className="checkbox-label">
            <input required type="checkbox" name="claim" /> 기존 DB의 모든 기록을 제 개인 공간으로 가져옵니다.
          </label>
        )}
        {message && (
          <p className="form-error" role="alert">
            {message}
          </p>
        )}
        <button className="primary-button" disabled={busy}>
          {busy ? "확인 중…" : mode === "login" ? "로그인" : "등록"}
        </button>
      </form>
    </main>
  );
}
