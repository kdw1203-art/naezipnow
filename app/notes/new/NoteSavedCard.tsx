/* [1026 · 노트 쓰기] "저장 완료" 카드 — 저장 흐름의 끝(노트 상세 `?saved=1`, 작성자에게만)에서 한 장.
   저장 흐름: 새 노트 = 작성 → 썸네일 고르기(/cover, saved=1 을 넘긴다) → 상세 · 수정 = 작성 → 상세. 그래서 이 카드는
   상세 첫머리에 선다(상세 파일은 이 카드를 놓는 자리 한 곳만 바뀐다).
     · 결론 한 줄(t-title) — "공작아파트 임장노트 · 점수 72 · 판단 살까" + 판정 칩 하나 + 근거 한 줄(방문 · 체크 · 사진)
       — 값은 상세가 이미 계산한 것(lib/notes/note-preview savedCardView)이고 여기서 새로 세지 않는다.
   [1218 · 9] 다음 행동은 둘만 — "같은 단지 다시 쓰기"(단지를 알 때 · 채움 파랑 하나) · "다른 단지 쓰기"(/notes/new).
     예전 공유하기 · 공개로 바꾸기 · 결정 카드에 담기 · 같은 단지 다른 노트는 상세 본문(머리 단추 · 다음 행동)에 그대로 있다.
     props 모양은 상세(page.tsx)가 넘기는 그대로 둔다(isPublic · sameComplex 는 이제 안 쓴다). */
import Link from "@/app/components/IntentLink";

type Tone = "good" | "normal" | "caution";
const TONE_CHIP: Record<Tone, string> = {
  good: "bg-success-soft text-success",
  normal: "bg-primary-soft text-primary",
  caution: "bg-warning-soft text-warning",
};
export const NEW_NOTE_HREF = "/notes/new";

/** [1218 · 9] 같은 단지로 새 노트 — 작성 화면 프리필(?apt=&region=&complexId=)과 같은 키 */
export function sameComplexNewHref(c: { id: string; name: string; region?: string }): string {
  const sp = new URLSearchParams();
  sp.set("apt", c.name);
  if (c.region) sp.set("region", c.region);
  sp.set("complexId", c.id);
  return `${NEW_NOTE_HREF}?${sp.toString()}`;
}

export function NoteSavedCard(p: {
  noteId: string;
  headline: string;
  chip: { label: string; tone: Tone } | null;
  facts: string;
  isPublic: boolean;
  /** 같은 단지 다시 쓰기의 단지 — 단지 id 를 모르면 null(그 단추를 그리지 않는다) */
  complex: { id: string; name: string; region?: string } | null;
  sameComplex: { href: string; label: string } | null;
}) {
  const filled = "btn-primary inline-flex min-h-10 items-center rounded-lg px-4 t-body no-underline";
  const link = "inline-flex min-h-10 items-center t-sub font-bold text-primary no-underline";
  return (
    <section aria-labelledby="note-saved-title" className="lq-dot-blue card rise-in flex flex-col gap-2 rounded-2xl p-4 max-md:p-3.5">
      <h2 id="note-saved-title" className="t-section text-ink">
        저장 완료
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 t-title font-bold text-ink">{p.headline}</p>
        {p.chip && (
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 t-caption font-bold ${TONE_CHIP[p.chip.tone]}`}>{p.chip.label}</span>
        )}
      </div>
      {p.facts && <p className="t-sub text-text-2 t-num">{p.facts}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        {p.complex && (
          <Link href={sameComplexNewHref(p.complex)} className={filled}>
            같은 단지 다시 쓰기
          </Link>
        )}
        <Link href={NEW_NOTE_HREF} className={p.complex ? link : filled}>
          다른 단지 쓰기{p.complex ? " ›" : ""}
        </Link>
      </div>
    </section>
  );
}
