"use client";
/* [1005 · B1] 한 손 모드의 화면 아래 고정 단계 바(이전 · n/3 · 다음). 한 손 모드가 아니면 이전·다음은 CTA 블록 안에 있다.
   [1219 · 번들] NoteForm 에서 이 조각으로 옮겼다(지연 · ssr:false · 한 손 모드에서만 마운트) — /notes/new 첫 로드 예산 470KB. */
import { NOTE_STEPS, type NoteStep } from "@/lib/notes/form-steps";

export function NoteStepNav({ step, aboveSaveBar, onGo }: { step: NoteStep; aboveSaveBar: boolean; onGo: (s: NoteStep) => void }) {
  return (
    <div data-above-savebar={aboveSaveBar ? "yes" : undefined} className="note-step-nav fixed inset-x-0 z-30 flex justify-center px-3">
      <div
        /* popover-surface — 유리만 쓰면 뒤 글자가 비쳐 두 겹으로 읽힌다
           (실측: 음성 메모 카드가 바 너머로 보였다). 드롭다운과 같은 면.
           [1012] 규칙 2 — 손으로 적은 16% 그림자 2곳 제거: 플로팅 바의 그림자는 .glass 가 토큰으로 준다. */
        className="glass popover-surface flex w-full max-w-[600px] items-center gap-2 rounded-2xl px-3 py-2.5"
      >
        <button
          type="button"
          onClick={() => onGo((step - 1) as NoteStep)}
          disabled={step === 1}
          className="note-step-btn btn-soft btn-md shrink-0 disabled:opacity-40"
        >
          ← 이전
        </button>
        <span className="min-w-0 flex-1 text-center t-caption text-text-3">
          {step} / {NOTE_STEPS.length}
        </span>
        {step < NOTE_STEPS.length ? (
          <button type="button" onClick={() => onGo((step + 1) as NoteStep)} className="note-step-btn btn-primary btn-md shrink-0">
            다음 →
          </button>
        ) : (
          <span className="shrink-0 t-caption text-text-3">마지막 단계</span>
        )}
      </div>
    </div>
  );
}
