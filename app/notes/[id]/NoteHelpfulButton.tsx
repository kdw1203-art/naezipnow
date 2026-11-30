"use client";
/* [1219 · 22] "도움됐어요" — 공개 노트 · 남의 노트에서 한 번 탭(다시 누르면 취소). 수는 /api/inspection/notes/[id]/helpful.
   비회원이 누르면 로그인(돌아오는 주소 그대로). 작성자 본인은 수만 본다(단추 없음). 따로 받는 청크(NoteLazyParts) */
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/app/components/Icon";
import { loginReturnHref } from "@/lib/client/shell-gates";

export function NoteHelpfulButton({ noteId, loggedIn, isOwner }: { noteId: string; loggedIn: boolean; isOwner: boolean }) {
  const pathname = usePathname() ?? "/";
  const [state, setState] = useState<{ count: number; mine: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/inspection/notes/${encodeURIComponent(noteId)}/helpful`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { count?: number; mine?: boolean } | null) => {
        if (alive && j && typeof j.count === "number") setState({ count: j.count, mine: Boolean(j.mine) });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [noteId]);

  if (!state) return null;
  if (isOwner) {
    return state.count > 0 ? <p className="m-0 t-sub text-text-2">도움됐어요 {state.count}</p> : null;
  }

  const toggle = async () => {
    if (!loggedIn) {
      window.location.href = loginReturnHref(pathname, window.location.search);
      return;
    }
    if (busy) return;
    setBusy(true);
    const next = !state.mine;
    setState({ count: Math.max(0, state.count + (next ? 1 : -1)), mine: next });
    try {
      const r = await fetch(`/api/inspection/notes/${encodeURIComponent(noteId)}/helpful`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: next }),
      });
      const j = (await r.json().catch(() => null)) as { count?: number; mine?: boolean } | null;
      if (r.ok && j && typeof j.count === "number") setState({ count: j.count, mine: Boolean(j.mine) });
      else setState(state);
    } catch {
      setState(state);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={state.mine}
      disabled={busy}
      className={`press inline-flex min-h-10 items-center gap-1.5 self-start rounded-full border px-3.5 t-sub font-bold disabled:opacity-60 ${
        state.mine ? "border-brand-hanji-ink bg-brand-hanji text-brand-hanji-ink" : "border-line bg-surface text-text-1"
      }`}
    >
      <Icon name="thumbs-up" size={16} />
      도움됐어요{state.count > 0 ? ` ${state.count}` : ""}
    </button>
  );
}

export default NoteHelpfulButton;
