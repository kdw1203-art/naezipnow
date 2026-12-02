"use client";

/* [1240] 노트 쓰기 깔때기 끝 칸 — "어디서 손을 놓았나". 손을 댄 뒤(열림) 저장하지 않고 화면을 떠나면(탭 닫기 · 뒤로 · 다른 화면) 한 번,
   그때까지 닿은 단계와 채운 칸(단지 · 사진 수 · 글자 수 구간 · 점수 칸 수 · 머문 초)을 남긴다. 저장(완료 · 기기 저장)한 사람은 세지 않는다.
   NoteForm 이 손댄 뒤에만 따로 불러온다(next/dynamic) — 작성 화면 첫 로드 예산(470KB)에 들지 않게. pagehide 는 sendBeacon 으로 나간다. */
import { useEffect, useRef, type MutableRefObject } from "react";

type NoteLeaveState = { guest: boolean | null; apt: string; memoLen: number; checks: number; photos: number };

export function NoteLeaveBeacon({
  fired,
  openedAt,
  track,
  ...now
}: NoteLeaveState & {
  fired: MutableRefObject<Set<string>>;
  openedAt: MutableRefObject<number | null>;
  track: (step: "note_form_leave", meta: Record<string, unknown>) => void;
}) {
  /* 값은 ref 로 — 리스너는 한 번만 건다 */
  const state = useRef<NoteLeaveState>(now);
  state.current = now;
  useEffect(() => {
    let sent = false;
    const leave = () => {
      const f = fired.current;
      if (sent || !f.has("note_form_open") || f.has("note_save_done") || f.has("note_save_device")) return;
      sent = true;
      const st = state.current;
      const reached = f.has("note_save_login_required")
        ? "login_required"
        : f.has("note_save_attempt")
          ? "save_attempt"
          : f.has("note_first_input")
            ? "first_input"
            : "open";
      const memo = st.memoLen === 0 ? "0" : st.memoLen < 20 ? "1-19" : st.memoLen < 100 ? "20-99" : "100+";
      track("note_form_leave", {
        guest: st.guest === true,
        reached,
        apt: st.apt.trim() !== "",
        photos: st.photos,
        memo,
        checks: st.checks,
        sec: openedAt.current ? Math.round((Date.now() - openedAt.current) / 1000) : null,
      });
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave(); // 앱 안 이동(다른 화면으로) — 언마운트도 떠남
    };
  }, [fired, openedAt, track]);
  return null;
}
