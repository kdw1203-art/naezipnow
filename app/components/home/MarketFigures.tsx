/* [1213 · 시안 F 공용] 큰 숫자 하나 + 가는 줄로 나눈 작은 칸 셋 — 홈 시세판(HomeMarketBoard compact)과 지역 화면 머리(RegionHero)가 같은 조각.
   소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로" — 지역 화면의 2×2 칸을 홈 F 카드와 같은 꼴로 맞췄다.
   숫자는 region-overview.ts 계산 그대로(marketFigureParts) · 값이 없는 칸은 그리지 않는다(가짜 "—" 없음).
   서버 조각 — 상태 없음. 칸 설명(ⓘ) · 발 줄은 RegionHero 의 regionHeroNotes 가 푸터로 보낸다. */
import type { ReactNode } from "react";
import type { MarketFigure } from "./market-figures";

export { marketFigureParts, type MarketFigure } from "./market-figures";

function tone(v: number | null | undefined): string {
  return v == null || v === 0 ? "text-on-dark-muted" : v > 0 ? "text-[color:var(--brand-red-on-dark)]" : "text-[color:var(--on-navy-blue)]";
}

function srDir(v: number | null | undefined): string {
  return v == null || v === 0 ? "전월과 같음 " : v > 0 ? "전월보다 상승 " : "전월보다 하락 ";
}

export function MarketFigures({
  labelledBy,
  head,
  big,
  cells,
  bigSuffix,
  bigLabel,
  children,
  className = "",
}: {
  /** 머리 h2 의 id */
  labelledBy: string;
  /** 머리 줄(제목 · 오른쪽 링크/꼬리표) */
  head: ReactNode;
  big: MarketFigure;
  cells: MarketFigure[];
  /** 큰 숫자 등락 뒤 꼬리("전월") */
  bigSuffix?: string;
  /** 큰 숫자 옆 이름(머리가 이름을 말하지 않을 때) */
  bigLabel?: string;
  /** 칸 아래(지역 화면 바로가기 칩 등) */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={labelledBy} className={`flex flex-col gap-3.5 rounded-3xl bg-brand-navy p-5 text-on-dark ${className}`}>
      <div className="flex items-baseline justify-between gap-2">{head}</div>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="t-num text-[44px] font-bold leading-none tracking-[-0.03em] md:text-[52px]">{big.value}</span>
        {big.delta && (
          <span className={`t-num t-section font-bold ${tone(big.deltaV)}`}>
            <span className="sr-only">{srDir(big.deltaV)}</span>
            {big.delta}
            {bigSuffix ? ` ${bigSuffix}` : ""}
          </span>
        )}
        {bigLabel && <span className="t-caption font-bold text-on-dark-muted">{bigLabel}</span>}
      </div>
      {cells.length > 0 && (
        <div className={`grid border-t border-[rgba(246,241,231,0.18)] pt-3.5 ${cells.length === 3 ? "grid-cols-3" : cells.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {cells.map((c, i) => (
            <div key={c.key} className={`min-w-0 ${i > 0 ? "border-l border-[rgba(246,241,231,0.18)] pl-2.5" : ""} ${i < cells.length - 1 ? "pr-2.5" : ""}`}>
              <p className="m-0 truncate t-caption font-bold text-on-dark-muted">{c.label}</p>
              <p className="m-0 mt-1 t-num t-title font-bold leading-tight">{c.value}</p>
              {c.delta && (
                <p className={`m-0 t-caption font-bold ${tone(c.deltaV)}`}>
                  <span className="sr-only">{srDir(c.deltaV)}</span>
                  {c.delta}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}

export default MarketFigures;
