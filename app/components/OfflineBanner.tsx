"use client";

import { useEffect, useRef, useState } from "react";

/** 복귀 안내를 보여 주는 시간 */
const BACK_ONLINE_MS = 2500;

type Phase = "hidden" | "offline" | "back";

/**
 * [966] 전역 오프라인 띠 — 탭바 위 가운데 작은 알약.
 *
 * navigator.onLine 은 "확실히 끊김"만 믿을 수 있는 신호라(true 여도 실제 통신은
 * 실패할 수 있다) 끊김 안내에만 쓴다. 끊기면 띄우고, 돌아오면 "다시 연결됐어요"를
 * 2.5초 보여 준 뒤 접는다. 처음부터 온라인이면 아무것도 그리지 않는다.
 *
 * 임장노트 작성 화면(app/notes/new/NoteForm.tsx)의 오프라인 안내는 "지금 임시저장이
 * 돌고 있다"는 그 화면만의 사실을 말하므로 그대로 둔다 — 이 띠는 모든 화면 공통.
 *
 * 우하단(맨 위로·글쓰기 FAB)과 겹치지 않게 폭을 화면 양쪽 76px 씩 비운다.
 */
export function OfflineBanner() {
  const [phase, setPhase] = useState<Phase>("hidden");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clear = () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
    const goOffline = () => {
      clear();
      setPhase("offline");
    };
    const goOnline = () => {
      clear();
      /* 끊긴 적이 없으면(마운트 뒤 첫 online 이벤트) 복귀 안내도 필요 없다 */
      setPhase((p) => (p === "offline" ? "back" : p));
      timer.current = setTimeout(() => setPhase("hidden"), BACK_ONLINE_MS);
    };
    if (!navigator.onLine) setPhase("offline");
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      clear();
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-noprint
      className="offline-banner fixed z-[60] flex max-w-full items-center gap-2 whitespace-nowrap rounded-full bg-brand-hanji px-3 py-2 t-sub font-bold text-brand-hanji-ink shadow-[var(--shadow-md)]"
      style={{ bottom: "calc(var(--nz-tabbar-offset) + 8px)" }}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${phase === "offline" ? "bg-brand-red" : "bg-success"}`}
      />
      {/* [970 · A-30] 좌우 76px 을 비운 알약(375px 폭에서 ~223px)에서 예전 문구(~290px)가
          두 줄로 접혔다. 짧게(~212px), 해요체로 — 감사안 "연결되면 이어집니다"는 합니다체라
          규칙에 맞춰 바꿨다. nowrap 은 안 건다: 360px 폭에서는 넘치느니 접히는 게 낫다.
          [1028 · 제안 12] 줄표 → 가운뎃점(상태 · 사실). 글자 수는 그대로라 폭도 그대로다. */}
      {/* [1218 · 48] 끊김 한 줄 = "지금 쓰는 노트는 어떻게 되나"에 바로 답한다(노트 쓰기 화면은 이 기기에 임시저장 — NoteForm 자동 저장).
          한 줄 고정(nowrap) · 좁은 폭(360px)에서는 말줄임. 새 띠를 따로 만들지 않고 이 전역 띠 하나를 고쳤다. */}
      <span className="min-w-0 truncate">
        {phase === "offline" ? "오프라인 · 쓰는 노트는 이 기기에 저장" : "다시 연결됐어요"}
      </span>
    </div>
  );
}
