/* [1249 · 디자인 5] 실거래 목록 = 왼쪽 정렬 줄 — 오늘의 실거래 · 동네 신고가 칸.
   예전 그리드(가운데 정렬 큰 카드 · 폰 2열)는 카드 한 장이 230px 라 폰 한 화면에 4건만 보였다(운영 캡처).
   한 줄에 단지 · 구 · 가격, 아래 줄에 배지 · 면적·층 · 날짜와 비교 하나 — 폰 한 화면 10건 안팎.
   홈 슬라이드 줄은 그대로 카드(DealCard compact)다. 서버 컴포넌트(JS 0) · 표기 규칙은 lib/market/deal-cards-view 그대로.
   지역 칩 거르개(오늘의 실거래 · globals .deal-area-scope)가 읽는 data-area · data-gu · data-top 은 li 에 그대로 단다. */
import Link from "@/app/components/IntentLink";
import { shortDiffLabel, type DealCardView } from "@/lib/market/deal-cards-view";

const TONE = { up: "text-up", down: "text-down", flat: "text-text-3" } as const;


export function DealRow({ v }: { v: DealCardView }) {
  const diff = v.lines[0] ?? null;
  const meta = [v.badge, v.spec, v.date].filter(Boolean).join(" · ");
  return (
    <li className="min-w-0" data-area={v.area} data-gu={v.gu ?? undefined} data-top={v.top ? "" : undefined}>
      <Link
        href={v.href}
        prefetch={false}
        className="press flex min-h-14 items-center gap-3 border-b border-line py-2.5 no-underline"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="min-w-0 truncate t-body font-bold text-ink">{v.name}</span>
            <span className="shrink-0 t-caption text-text-3">{v.district}</span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 t-caption tabular-nums text-text-3">
            <span className="min-w-0 truncate">{meta}</span>
            {v.isNew ? (
              <span className="shrink-0 rounded bg-bg px-1 t-caption font-bold text-ink" aria-label="새 거래">
                N
              </span>
            ) : null}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="t-body font-bold tabular-nums text-ink">{v.price}</span>
          {diff ? (
            <span className="t-caption tabular-nums text-text-3">
              {shortDiffLabel(diff.label)} <b className={`font-bold ${TONE[diff.tone]}`}>{diff.diff}</b>
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

/** 폰 한 열 · PC 두 열(줄 사이 간격 넓게) — 카드 면 없이 줄 구분선만 */
export function DealRowList({ cards }: { cards: readonly DealCardView[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-x-8 p-0 md:grid-cols-2">
      {cards.map((v) => (
        <DealRow key={v.key} v={v} />
      ))}
    </ul>
  );
}
