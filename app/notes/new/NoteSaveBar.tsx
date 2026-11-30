"use client";
/* [967 · 4] 하단 고정 저장 바 — 긴 폼의 중간에서도 저장·상태가 손에 닿게. 원래 CTA 가 보이면 숨김(NoteForm 의 showSaveBar).
   같은 handleSave 라 동작이 두 갈래가 아니다.
   [1219 · 번들] NoteForm 에서 이 조각으로 옮겼다(지연 · ssr:false) — /notes/new 첫 로드 예산 470KB 에 30초 노트 1219 항목을 얹을 자리.
   [1219 · 16] 30초 노트에서 입력칸에 포커스가 있으면 자판 위에 바를 띄운다 — iOS 는 자판이 레이아웃 뷰포트를 줄이지 않아
   fixed 바닥이 자판 뒤로 숨는다. 바닥 = innerHeight − visualViewport.height − visualViewport.offsetTop(자판 높이).
   이 바는 .note-savebar(입력 중 숨김 규칙 · globals.css [968 · 30])를 쓰지 않는다. 원래 저장 버튼이 자판 위에 보이면 띄우지 않는다
   (채움 파랑 하나). 바를 눌러도 입력칸 포커스는 그대로(pointerdown · mousedown 기본 동작 막음) — 누르는 순간 바가 사라지지 않게. */
import { useEffect, useState, type RefObject } from "react";
import { ActionButton } from "@/app/components/ui/ActionButton";

const TYPING = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=date]),textarea";

/** 자판 위 바닥(px) — 입력 중이 아니거나 원래 CTA 가 자판 위에 보이면 null */
function useKeyboardBottom(enabled: boolean, ctaRef: RefObject<HTMLElement | null>): number | null {
  const [bottom, setBottom] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setBottom(null);
      return;
    }
    let raf = 0;
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const a = document.activeElement;
        const vv = window.visualViewport;
        if (!a || !a.matches?.(TYPING)) return setBottom(null);
        const top = vv?.offsetTop ?? 0;
        const h = vv?.height ?? window.innerHeight;
        const r = ctaRef.current?.getBoundingClientRect();
        if (r && r.bottom > top && r.top + 96 < top + h) return setBottom(null);
        setBottom(Math.max(0, Math.round(window.innerHeight - h - top)));
      });
    };
    const late = () => setTimeout(sync, 0);
    const vv = window.visualViewport;
    document.addEventListener("focusin", sync, true);
    document.addEventListener("focusout", late, true);
    window.addEventListener("scroll", sync, { passive: true });
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    sync();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("focusin", sync, true);
      document.removeEventListener("focusout", late, true);
      window.removeEventListener("scroll", sync);
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
    };
  }, [enabled, ctaRef]);
  return bottom;
}

export function NoteSaveBar(p: {
  /** 원래 CTA 가 화면 밖(NoteForm showSaveBar) */
  show: boolean;
  /** [1219 · 16] 30초 노트 — 입력 중이면 자판 위에 */
  quick: boolean;
  ctaRef: RefObject<HTMLElement | null>;
  saveError: string | null;
  needLogin: boolean;
  status: string;
  isPublic: boolean;
  uploading: boolean;
  saving: boolean;
  onSave: () => void;
  label: string;
}) {
  const kb = useKeyboardBottom(p.quick, p.ctaRef);
  if (kb === null && !p.show) return null;
  return (
    <div
      data-noprint
      role="region"
      aria-label="저장"
      className={`${kb === null ? "note-savebar " : ""}fixed inset-x-0 z-30 flex justify-center px-3`}
      style={kb === null ? undefined : { bottom: kb + 8 }}
      onPointerDown={kb === null ? undefined : (e) => e.preventDefault()}
      onMouseDown={kb === null ? undefined : (e) => e.preventDefault()}
    >
      <div className="glass flex w-full max-w-[600px] items-center gap-3 rounded-2xl px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          {/* [970 · B-11] 첫 줄에 검증·저장 오류를 우선 — 바에서 눌렀는데 아무 반응이 없었다 */}
          {p.saveError ? (
            <div role="alert" className="truncate t-caption font-bold text-danger">
              {p.saveError}
            </div>
          ) : p.needLogin ? (
            <div role="status" className="truncate t-caption font-bold text-primary">
              저장 · 로그인 필요 · 작성 내용 유지
            </div>
          ) : (
            /* [1222 · 29] 두 줄("입력 시 이 기기에 자동 임시저장" / "비공개 노트") → 한 줄 "비공개 · 이 기기에 자동 임시저장" */
            <div role="status" className="truncate t-sub text-text-3">
              <b className="font-bold text-text-1">{p.isPublic ? "공개" : "비공개"}</b>
              {` · ${p.uploading ? "사진 올리는 중" : p.status}`}
            </div>
          )}
        </div>
        <ActionButton
          state={p.saving ? "busy" : p.saveError ? "error" : "idle"}
          onClick={p.onSave}
          busyLabel="저장 중"
          errorLabel="다시 시도"
          /* 원래 CTA 가 이미 상태를 읽어 준다 — 같은 변화를 두 번 알리지 않는다 */
          aria-live="off"
          className="btn-cta min-h-[44px] shrink-0 rounded-xl px-4 t-body"
        >
          {p.label}
        </ActionButton>
      </div>
    </div>
  );
}
