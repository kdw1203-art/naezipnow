/* [1224] 오늘의 실거래 카드 한 장 — 소유자 2026-11-30 참고 화면(배지 → 지역 → 단지 → 큰 가격 → 면적 · 층 → 비교 두 줄 → 날짜 · N).
   서버 컴포넌트(JS 0). 표기 규칙은 lib/market/deal-cards toDealCardView. 비교 값이 없는 줄은 그리지 않는다. */
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import type { DealCardView } from "@/lib/market/deal-cards";

const TONE = { up: "text-up", down: "text-down", flat: "text-text-3" } as const;
/* [1229 · E13] 배지(신고가 · N)는 장식 — 하락 파랑 면(bg-down-soft) + 파랑 글자 대신 테마(바탕 면 + 잉크). 등락 색(TONE)은 의미라 그대로 */
const BADGE = "bg-bg font-bold text-ink";

/* [1235] compact — 홈 슬라이드 줄(공개 임장노트 썸네일 옆에 서는 크기). 소유자 "크기 통일": 홈에서 카드가 썸네일보다 두 배 높고 글자가
   한 단계씩 컸다. 글자 한 단계 아래(이름 t-sub · 가격 t-body · 나머지 t-caption) · 여백 줄임 · 비교는 한 줄만. /today 는 그대로(큰 카드) */
export function DealCard({ v, compact = false }: { v: DealCardView; compact?: boolean }) {
  const c = compact;
  return (
    /* [1229 · B5] 서울 카드는 구 묶음(data-gu) · 서울 순위 20 안(data-top) — 오늘의 실거래 구 칩이 CSS 로 거른다 */
    <li className="min-w-0" data-area={v.area} data-gu={v.gu ?? undefined} data-top={v.top ? "" : undefined}>
      <Link
        href={v.href}
        prefetch={false}
        className={`press flex h-full flex-col items-center rounded-2xl bg-surface text-center no-underline shadow-[0_1px_2px_rgba(15,23,42,.06)] ring-1 ring-line ${
          c ? "gap-0.5 px-2.5 py-3" : "gap-1 px-3 py-4 md:px-4 md:py-5"
        }`}
      >
        <span className={`rounded-lg t-caption ${c ? "px-2 py-0.5" : "px-2.5 py-1"} ${BADGE}`}>{v.badge}</span>
        <span className={`inline-flex items-center gap-1 text-text-2 ${c ? "mt-1 t-caption" : "mt-1.5 t-sub"}`}>
          <Icon name="house" size={c ? 12 : 14} />
          {v.district}
        </span>
        <span className={`w-full truncate font-bold text-ink ${c ? "t-sub" : "t-body"}`}>{v.name}</span>
        <span className={`font-bold tabular-nums text-ink ${c ? "mt-0.5 t-body" : "mt-1.5 t-section"}`}>{v.price}</span>
        {v.spec ? <span className={`tabular-nums text-text-2 ${c ? "t-caption" : "t-sub"}`}>{v.spec}</span> : null}
        {v.lines.length > 0 && (
          <span className={`flex flex-col gap-0.5 ${c ? "mt-1" : "mt-1.5"}`}>
            {(c ? v.lines.slice(0, 1) : v.lines).map((l) => (
              <span key={l.label} className={`tabular-nums text-text-2 ${c ? "t-caption" : "t-sub"}`}>
                {l.label} <b className={`font-bold ${TONE[l.tone]}`}>{l.diff}</b>
              </span>
            ))}
          </span>
        )}
        <span className={`mt-auto inline-flex items-center gap-1.5 t-caption tabular-nums text-text-3 ${c ? "pt-1.5" : "pt-2"}`}>
          {v.date}
          {v.isNew ? (
            <span className={`rounded px-1 t-caption ${BADGE}`} aria-label="새 거래">
              N
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

export function DealCardGrid({ cards }: { cards: readonly DealCardView[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 md:grid-cols-4 md:gap-3">
      {cards.map((v) => (
        <DealCard key={v.key} v={v} />
      ))}
    </ul>
  );
}
