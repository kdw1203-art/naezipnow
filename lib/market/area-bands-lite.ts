import "server-only";

import { getServiceSupabase } from "@/lib/supabase/service";
import { transactionNameCandidates } from "@/lib/market/store";
import { logger } from "@/lib/log";
import { currentYm, ymMonthsBefore } from "@/lib/format/ym";
import { readPaged } from "@/lib/supabase/read-paged";
import {
  REGION_AREA_BANDS,
  areaBandsFromSummary,
  loadRegionSideSummary,
  pickSideSummaryRow,
} from "@/lib/market/region-side-summary";

/* [#52, 2026-08-23] 지역 페이지 평형대별 시세 섹션용 경량 로더.
 * "강남구 30평대 시세" 류 검색 수요를 지역 페이지 안에서 받는다(새 URL 없음).
 * 최근 3개월 매매 원본에서 면적대 4밴드의 건수·중앙값·평당 중앙값만 계산 —
 * 표본 상한 4000행, 밴드 표본 5건 미만이면 그 밴드는 숨긴다(희소 표본의
 * 중앙값은 사실이 아니라 소음이다). */

export type AreaBandRow = {
  key: string;
  label: string;
  count: number;
  medianKrw: number;
  medianPerPyeongKrw: number;
};

export type RegionAreaBands = {
  bands: AreaBandRow[];
  sampleCount: number;
  truncated: boolean;
  periodLabel: string;
};

const CAP = 4000;
const PYEONG = 3.305785;

/* [1254 · 2] 경계 · 이름표는 한 곳(region-side-summary-view) — 요약표(SQL case)가 같은 경계로 미리 계산한다 */
const BANDS = REGION_AREA_BANDS;

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/* [1055] 한국 달 · 넘침 없음(예전 setMonth 는 31일에 두 달 창, 1일 새벽엔 전달 기준) */
function ymMonthsAgo(n: number): string {
  return ymMonthsBefore(currentYm(), n);
}

export async function getRegionTradeAreaBands(
  regionId: string,
  regionName: string,
  signal?: AbortSignal,
): Promise<RegionAreaBands | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  const from3 = ymMonthsAgo(2);
  const names = transactionNameCandidates(regionId, regionName);
  /* [1254 · 2] 요약 먼저 — 전월세 스냅샷(rent.ts)과 같은 RPC 한 번(같은 렌더 · 같은 인자라 React cache 가 하나로 묶는다 — 둘째 인자는
     rent.ts 의 from12 와 같아야 한다). 못 쓰면(창 · 30시간 · 후보 표기 둘 이상) 아래 예전 실시간 조회.
     운영 "[area-bands] 조회 실패(ulsan-ulju)" — 아래 길은 1,000행 쪽 1~4개를 차례로 읽었다. 근거는 region-side-summary-view.ts */
  const toYm = ymMonthsAgo(0);
  const summary = await loadRegionSideSummary(names, ymMonthsAgo(11), signal);
  const picked = pickSideSummaryRow(summary, from3, toYm, Date.now());
  if (summary && picked) return areaBandsFromSummary(picked, from3, toYm);
  /* [1055] 끝까지 나눠 읽는다 — `.limit(4000)` 은 PostgREST 상한(1,000행)에서 잘려 큰 구의 3개월 매매 표본이 임의의 1,000행이었다 */
  let paged: { rows: Array<Record<string, unknown>>; truncated: boolean };
  try {
    paged = await readPaged<Record<string, unknown>>((f, t) => {
      let q = sb
        .from("market_transactions")
        .select("deal_amount_krw, area_m2")
        .in("region_name", names)
        .eq("transaction_type", "trade")
        .eq("is_cancelled", false)
        .eq("property_type", "apartment")
        .gte("contract_ym", from3)
        .not("deal_amount_krw", "is", null)
        .not("area_m2", "is", null)
        .order("contract_ym", { ascending: false })
        .order("id", { ascending: true })
        .range(f, t);
      if (signal) q = q.abortSignal(signal);
      return q;
    }, CAP);
  } catch (e) {
    logger.error(`[area-bands] 조회 실패(${regionId})`, e);
    throw new Error(`market_transactions(면적대) 조회 실패: ${e instanceof Error ? e.message : String(e)}`);
  }
  const rows = paged.rows;
  if (rows.length === 0) return null;

  const buckets = new Map<string, { prices: number[]; perPyeong: number[] }>();
  for (const b of BANDS) buckets.set(b.key, { prices: [], perPyeong: [] });
  for (const r of rows) {
    const price = Number(r.deal_amount_krw);
    const area = Number(r.area_m2);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(area) || area <= 0) continue;
    const band = BANDS.find((b) => area >= b.min && (b.max === null || area < b.max));
    if (!band) continue;
    const bucket = buckets.get(band.key);
    if (!bucket) continue;
    bucket.prices.push(price);
    bucket.perPyeong.push(Math.round(price / (area / PYEONG)));
  }

  const bands: AreaBandRow[] = [];
  for (const b of BANDS) {
    const bucket = buckets.get(b.key);
    if (!bucket || bucket.prices.length < 5) continue;
    bucket.prices.sort((x, y) => x - y);
    bucket.perPyeong.sort((x, y) => x - y);
    bands.push({
      key: b.key,
      label: b.label,
      count: bucket.prices.length,
      medianKrw: median(bucket.prices),
      medianPerPyeongKrw: median(bucket.perPyeong),
    });
  }
  if (bands.length === 0) return null;

  const fmtYm = (ym: string) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
  return {
    bands,
    sampleCount: rows.length,
    truncated: paged.truncated,
    periodLabel: `${fmtYm(from3)}~${fmtYm(ymMonthsAgo(0))}`,
  };
}
