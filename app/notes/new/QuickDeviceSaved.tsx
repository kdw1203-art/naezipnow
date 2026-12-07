"use client";
/* [1217 · 30초 노트] 비회원 저장 뒤 "이 기기에 저장됨" 패널 — 가입 창을 먼저 들이밀지 않는다.
   [1218 · 13] 이 기기 목록의 편수("· n편") — 두 번째 노트가 첫 노트를 덮지 않는다(lib/notes/device-notes).
   비회원이 저장을 누른 뒤에만 그린다 — NoteForm 이 지연 로드한다(/notes/new 첫 로드 예산 470KB). */
import { ActionButton } from "@/app/components/ui/ActionButton";
import { Icon } from "@/app/components/Icon";
import { trackPlatformEvent } from "@/lib/platform-events-client";

/* [1222 · 27] 노트는 이미 이 기기에 있다 — 가입 창은 "저장하려면 로그인"이 아니라 "올리기"(문구는 이 지연 조각에 둔다) */
const SIGNUP_COPY = { title: "가입하고 내 노트로 올리기", benefit: "이 기기에 저장한 노트 그대로 · AI 정리 · 지도 비교" };

type QuickDeviceSavedProps = {
  aptName: string;
  stars: number;
  summary: string;
  count: number;
  onSignup: (copy?: { title: string; benefit: string }) => void;
  onContinue: () => void;
};

/* [1250 · 7] 기기 저장 뒤 두 갈래(가입하고 올리기 · 계속 쓰기)를 노트 깔때기에 — 가입 창 계측(soft_signup_prompt_*)은 source 가 달라
   노트 깔때기("저장 시도 2 → 기기 저장 2 → 완료 0")에 안 잡혔다. 이 조각은 기기 저장 뒤에만 내려오므로 첫 로드 예산과 무관 */
function noteDeviceStep(step: "note_device_signup" | "note_device_continue", count: number) {
  trackPlatformEvent({ eventName: step, source: "note_form", campaign: "funnel", metadata: { funnel: "note", count } });
}

export function QuickDeviceSaved(props: QuickDeviceSavedProps) {
  const p: QuickDeviceSavedProps = {
    ...props,
    onSignup: (copy) => {
      noteDeviceStep("note_device_signup", props.count);
      props.onSignup(copy);
    },
    onContinue: () => {
      noteDeviceStep("note_device_continue", props.count);
      props.onContinue();
    },
  };
  return (
    <section aria-label="이 기기에 저장됨" className="card flex flex-col gap-3 rounded-2xl p-5">
      <div className="flex items-center gap-2">
        <Icon name="check" size={20} className="shrink-0 text-primary" />
        <h2 className="m-0 t-section text-ink">
          이 기기에 저장됨{p.count > 0 ? ` · ${p.count}편` : ""}
        </h2>
      </div>
      <p className="m-0 t-body text-text-2">
        {p.aptName}
        {p.stars > 0 ? ` · ${"★".repeat(p.stars)}` : ""}
        {p.summary ? ` · ${p.summary}` : ""}
      </p>
      {/* 채움은 ActionButton(btn-primary)이 준다 — 맨 btn-cta 는 색이 없다(1217 실측) */}
      <ActionButton state="idle" onClick={() => p.onSignup(SIGNUP_COPY)} className="btn-cta rounded-2xl p-[15px] text-center t-section">
        가입하고 내 노트로 올리기
      </ActionButton>
      <div className="flex items-center justify-between">
        <span className="t-caption text-text-3">가입하면 공개 · AI 정리 · 지도 비교</span>
        <button type="button" onClick={p.onContinue} className="inline-block shrink-0 py-[5px] t-sub font-bold text-primary">
          계속 쓰기 ›
        </button>
      </div>
    </section>
  );
}
