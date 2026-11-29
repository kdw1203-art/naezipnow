/* [1213 · 시안 F 공용] 큰 숫자 + 세 칸의 값 — 순수 함수(MarketFigures.tsx 가 그린다 · 단위 테스트가 그대로 부른다).
   숫자는 region-overview.ts 계산 그대로 · 값이 없는 칸은 만들지 않는다(가짜 "—" 없음). */
import { formatKrwShort } from "@/lib/market/format";
import { ymShortLabel } from "@/lib/format/ym";
import type { RegionOverview } from "@/app/region/[id]/region-overview";

export type MarketFigure = { key: string; label: string; value: string; delta: string | null; deltaV: number | null };

export function signed(v: number | null | undefined, unit = "%"): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  return `${v > 0 ? "▲" : v < 0 ? "▼" : ""}${Math.abs(v).toFixed(1)}${unit}`;
}

/** 지수(큰 숫자) + 평균가 · 전세가율 · 거래량(작은 칸). 지수가 없으면 첫 값이 큰 숫자. 기준 달과 다른 칸은 이름 뒤에 "9월"처럼 */
export function marketFigureParts(o: RegionOverview): { big: MarketFigure | null; cells: MarketFigure[]; ym: string | null; ymLabel: string | null } {
  const ym = o.index?.ym ?? o.avgPrice?.ym ?? o.jeonse?.ym ?? o.volume?.ym ?? null;
  const tag = (label: string, at: string | null | undefined) => (at && ym && at !== ym ? `${label} ${Number(at.slice(4, 6))}월` : label);
  const all: MarketFigure[] = [];
  if (o.index) all.push({ key: "index", label: "매매가격지수", value: o.index.value.toFixed(1), delta: signed(o.index.momPct), deltaV: o.index.momPct });
  if (o.avgPrice) all.push({ key: "avg", label: tag("평균가", o.avgPrice.ym), value: formatKrwShort(o.avgPrice.krw), delta: null, deltaV: null });
  if (o.jeonse)
    all.push({ key: "jeonse", label: tag("전세가율", o.jeonse.ym), value: `${o.jeonse.value.toFixed(1)}%`, delta: signed(o.jeonse.ppChange, "%p"), deltaV: o.jeonse.ppChange });
  if (o.volume)
    all.push({ key: "volume", label: tag("거래량", o.volume.ym), value: `${o.volume.count.toLocaleString("ko-KR")}건`, delta: signed(o.volume.momPct), deltaV: o.volume.momPct });
  const [big, ...cells] = all;
  return { big: big ?? null, cells, ym, ymLabel: ym ? ymShortLabel(ym) : null };
}

