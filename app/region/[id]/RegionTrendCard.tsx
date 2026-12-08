"use client";

import { memo, useDeferredValue, useState } from "react";
import { Segmented } from "@/app/components/ui/Segmented";
import { ScrubLineLazy } from "@/app/components/viz/ScrubLineLazy";
import { Explain } from "@/app/components/explain/Explain";
import type { ExplainTerm } from "@/lib/explain/term-index";
import type { ScrubFormat, ScrubPending, ScrubRange, ScrubTone } from "@/app/components/viz/ScrubLine";
import type { TrendKey } from "./region-overview";
import { PendingLegend, type PendingPoint } from "./PendingLegend";

/* [1009 · H] 지역 시세 흐름 — 지표 탭(시세 지수 · 전세가율 · 거래량) + 손가락으로 훑는 추세선.
 *
 * 왜(2026-09-22 실측): 예전엔 매매가격지수 12칸·거래량 12칸을 CSS 막대로 그리고 칸마다 `title=` 로 값을 달았다 —
 * 마우스를 올려야만 보여서 휴대폰(유입의 대부분)에선 **그 달 값이 존재하지 않았다**. 두 막대는 따로 떨어져 있었고
 * 전세가율 추이는 아예 없었다(부동산원 월간 13개월이 DB 에 있는데도). 한 카드에서 지표를 바꿔 보며(미끄러지는
 * Segmented), 누르고 끌면 그 달 값과 "기간 시작 대비" 등락이 머리에 뜬다(ScrubLine).
 * ScrubLine 은 따로 받는 청크(ScrubLineLazy) — 이 라우트 번들에 얹지 않는다. 거래량은 신고가 끝난 달만 선으로 그리고
 * 신고 중인 달은 아래 옅은 범례 한 줄로([1213] PendingLegend · region-overview.ts countsToTrend). */

export type RegionTrendDataset = {
  key: TrendKey;
  tab: string;
  values: number[];
  labels: string[];
  fullLabels: string[];
  format: Extract<ScrubFormat, "num1" | "pct1" | "int">;
  suffix?: string;
  tone: ScrubTone;
  title: string;
  caption?: string;
  ariaLabel: string;
  footnote: string;
  ranges?: ScrubRange[];
  explain: { term: ExplainTerm; how: string[]; source: string };
  /** [1213] 신고 기한 안이라 선에서 뺀 달 — 옅은 범례 한 줄로 */
  pending?: PendingPoint[];
  /** [1215] 같은 달의 값(숫자) — 선 끝에 옅은 점으로 이어 그린다(ScrubLine pending) */
  pendingLine?: ScrubPending[];
};

export function RegionTrendCard({
  heading,
  datasets,
  after,
  className = "mb-6",
}: {
  heading: string;
  /** [1114] 바깥 여백 — 지역 화면은 mb-6, 홈은 gap 이 맡는다("") */
  className?: string;
  datasets: RegionTrendDataset[];
  /** 카드 끝(차트 아래) 서버 조각 — 시장 온도 링크 등 */
  after?: React.ReactNode;
}) {
  const [key, setKey] = useState<TrendKey>(datasets[0]?.key ?? "index");
  /* [1254 · INP] 탭(Segmented)은 누른 프레임에 바로 옮기고, 차트 교체(ScrubLine 을 새로 그리기 · 폭 재기)는 뒤로 미룬 렌더에서 —
     실측(390px · CPU 4배 느림) 탭 전환 64~80ms 가운데 대부분이 새 차트 그리기였다. 미룬 렌더는 다음 입력이 오면 양보한다.
     보이는 결과(그 지표의 차트 · ⓘ · 범례)는 같다. */
  const shownKey = useDeferredValue(key);
  const cur = datasets.find((d) => d.key === shownKey) ?? datasets[0];
  if (!cur) return null;
  const tab = datasets.find((d) => d.key === key) ?? cur;
  return (
    <section aria-labelledby="region-trend-h" className={`card p-[var(--pad-card)] ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-0.5">
          <h2 id="region-trend-h" className="t-section text-ink">
            {heading}
          </h2>
          <Explain term={cur.explain.term} how={cur.explain.how} source={cur.explain.source} />
        </div>
        {datasets.length > 1 && (
          <Segmented
            options={datasets.map((d) => ({ value: d.key, label: d.tab }))}
            value={tab.key}
            onChange={(k) => setKey(k)}
            ariaLabel="지표"
          />
        )}
      </div>
      <TrendChart cur={cur} />
      {after}
    </section>
  );
}

/* [1254 · INP] 차트 + 신고 중 범례 — 탭만 바뀐 렌더(같은 cur)에서는 다시 그리지 않는다(memo) */
const TrendChart = memo(function TrendChart({ cur }: { cur: RegionTrendDataset }) {
  return (
    <>
      <ScrubLineLazy
        key={cur.key}
        className="mt-3"
        values={cur.values}
        labels={cur.labels}
        fullLabels={cur.fullLabels}
        format={cur.format}
        suffix={cur.suffix}
        tone={cur.tone}
        title={cur.title}
        caption={cur.caption}
        ariaLabel={cur.ariaLabel}
        footnote={cur.footnote}
        ranges={cur.ranges}
        defaultRange={cur.ranges ? "all" : undefined}
        pending={cur.pendingLine}
        /* [1215 · 여백 줄이기] 176 → 152 — 2% 최소 여백(지수 ~100)과 겹쳐 선 위가 비어 보였다 */
        height={152}
      />
      {cur.pending && cur.pending.length > 0 && <PendingLegend points={cur.pending} className="mt-1.5" />}
    </>
  );
});

export default RegionTrendCard;
