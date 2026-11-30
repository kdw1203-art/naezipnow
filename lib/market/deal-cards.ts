/**
 * [1224] 오늘의 실거래 카드 불러오기(서버 전용) — 표기 규칙 · 타입은 lib/market/deal-cards-view(순수 · 테스트가 부른다).
 */
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import type { DealCardRow } from "./deal-cards-view";

export * from "./deal-cards-view";

const toMan = (krw: unknown): number | null => {
  const n = typeof krw === "number" ? krw : typeof krw === "string" ? Number(krw) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n / 10_000) : null;
};

function parseRow(o: Record<string, unknown>): DealCardRow | null {
  const kind = o.kind;
  const price = toMan(o.price_krw);
  if ((kind !== "busy" && kind !== "latest" && kind !== "new_high") || price == null) return null;
  const regionName = typeof o.region_name === "string" ? o.region_name : "";
  const complexName = typeof o.complex_name === "string" ? o.complex_name : "";
  const ym = typeof o.contract_ym === "string" ? o.contract_ym : "";
  if (!regionName || !complexName || !/^\d{6}$/.test(ym)) return null;
  const num = (v: unknown) => (v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const area = o.area === "seoul" || o.area === "metro" || o.area === "other" ? o.area : "other";
  return {
    kind,
    area,
    rank: num(o.rank) ?? 0,
    regionName,
    complexName,
    areaM2: num(o.area_m2),
    floor: num(o.floor),
    priceMan: price,
    contractYm: ym,
    contractDay: num(o.contract_day),
    prevPriceMan: toMan(o.prev_price_krw),
    prevMaxMan: toMan(o.prev_max_krw),
    monthMedianMan: toMan(o.month_median_krw),
    trades30d: num(o.trades_30d),
    guGroup: o.gu_group === "gn3" || o.gu_group === "mys" || o.gu_group === "ndg" || o.gu_group === "etc" ? o.gu_group : null,
  };
}

export type DealCardsResult = { rows: DealCardRow[]; computedAt: string | null; failed: boolean };

/* 서버 전용 — 캐시 표 한 번 읽기. 원천이 6시간마다 바뀌므로 앱 캐시는 1시간(전역 태그 없음).
   실패는 던져서 캐시에 남기지 않는다(unstable_cache 는 던진 결과를 저장하지 않는다) — 바깥에서 받아 failed 로. */
const loadDealCardsCached = unstable_cache(
  async (): Promise<DealCardsResult> => {
    const sb = getReadOnlySupabase();
    if (!sb) throw new Error("읽기 클라이언트 없음");
    const { data, error } = await sb.rpc("home_deal_cards");
    if (error) throw new Error(`home_deal_cards 실패: ${error.message}`);
    const list = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
    const rows = list.map(parseRow).filter((r): r is DealCardRow => r != null);
    const computedAt = typeof list[0]?.computed_at === "string" ? (list[0].computed_at as string) : null;
    return { rows, computedAt, failed: false };
  },
  ["home-deal-cards-v3"],
  { revalidate: 3600 },
);

export const loadDealCards = cache(async (): Promise<DealCardsResult> => {
  try {
    return await loadDealCardsCached();
  } catch {
    return { rows: [], computedAt: null, failed: true };
  }
});

/* [1229 · A3·A4] 지역(시군구) 카드 — ops.region_deal_cards(6시간마다 · 지역마다 신고가 4 · 최근 실거래 4).
   지역 실거래(/tx) · 단지 화면은 7일 ISR 이라 화면 렌더가 아니라 /api/region-deals(CDN 1시간)가 부른다. */
const loadRegionDealCardsCached = unstable_cache(
  async (region: string): Promise<DealCardRow[]> => {
    const sb = getReadOnlySupabase();
    if (!sb) throw new Error("읽기 클라이언트 없음");
    const { data, error } = await sb.rpc("region_deal_cards", { p_region: region });
    if (error) throw new Error(`region_deal_cards 실패: ${error.message}`);
    const list = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
    return list.map((o) => parseRow({ ...o, area: o.area ?? "other" })).filter((r): r is DealCardRow => r != null);
  },
  ["region-deal-cards-v1"],
  { revalidate: 3600 },
);

export async function loadRegionDealCards(region: string): Promise<{ rows: DealCardRow[]; failed: boolean }> {
  try {
    return { rows: await loadRegionDealCardsCached(region), failed: false };
  } catch {
    return { rows: [], failed: true };
  }
}
