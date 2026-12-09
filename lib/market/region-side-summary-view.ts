/**
 * [1254 · 2] 지역 화면(/region/[id]) 곁다리 요약 — 순수 변환(node:test 가 부른다). 불러오기는 lib/market/region-side-summary(서버 전용).
 *
 * 재료: ops.region_side_summary — 전월세 스냅샷(lib/market/rent.ts) · 평형대별 시세(lib/market/area-bands-lite.ts)를 지역(region_name)마다
 * 미리 계산한 표. 있는 크론 region-deal-cards-refresh(매시 :27 · 새 아파트 실거래 적재 뒤 · 달이 바뀌면 바로)가 다시 계산한다
 * (supabase/migrations/20261208114734_p1254_region_side_summary.sql · …115621_p1254_side_summary_month_gate.sql).
 * 화면 한 번 = public.region_side_summary(p_names, p_rent_from_ym) RPC 한 번(~1KB). 예전엔 두 곁다리가 PostgREST 요청 5~10개 · 원본 행
 * 최대 수천 줄을 끌어와 JS 로 중앙값을 냈고, 몰릴 때 8초 공유 예산을 넘겨 "곁다리 섹션 7개 중 5개 조회 실패"가 났다.
 *
 * 규칙은 실시간 계산과 같다(같은 필터 · 같은 반올림 — 운영 6개 지역에서 행 수 · 중앙값 전부 일치 확인). 요약을 쓰는 조건(아니면 null →
 * 호출부는 예전 실시간 조회):
 *   · 요약의 창(from_ym ~ to_ym)이 지금 묻는 창(이번 달 포함 3개월 · KST)과 같다
 *   · 30시간 안에 계산됐다(크론 안전망 26시간 + 여유) — 크론이 멈추면 오래된 값을 조용히 보이지 않는다
 *   · 행이 하나 이하다. 후보 표기(transactionNameCandidates) 가운데 행이 있는 표기가 둘 이상이면(운영에선 부천 하나) [1255 · D] RPC 가
 *     그 표기들을 합쳐 같은 규칙(ops.region_side_row)으로 그 자리에서 계산한 한 행을 준다 — 중앙값은 행끼리 합칠 수 없어서다
 *     (supabase/migrations/20261209124707_p1255_side_summary_multi_names.sql). 둘 이상이 오면(옛 RPC) 실시간 조회로 물러선다.
 *     행이 없으면 "그 창에 원본이 없다"는 뜻이다(요약은 원본에 있는 모든 표기를 훑는다).
 */
import { ymDotLabel } from "@/lib/format/ym";
import type { RegionRentSnapshot } from "./rent";
import type { AreaBandRow, RegionAreaBands } from "./area-bands-lite";

/** 요약이 이보다 오래되면 쓰지 않는다 — 크론 안전망(ops.deal_cards_due 26시간) + 여유 */
export const SIDE_SUMMARY_MAX_AGE_MS = 30 * 60 * 60 * 1000;

/** 평형대 4밴드 — area-bands-lite(실시간)와 요약(SQL case)이 같은 경계를 쓴다. [min, max) */
export const REGION_AREA_BANDS: ReadonlyArray<{ key: string; label: string; min: number; max: number | null }> = [
  { key: "lt60", label: "60㎡ 미만 (~24평)", min: 0, max: 60 },
  { key: "b6085", label: "60~85㎡ (25~33평)", min: 60, max: 85.001 },
  { key: "b85102", label: "85~102㎡ (34~40평)", min: 85.001, max: 102 },
  { key: "gte102", label: "102㎡ 이상 (41평~)", min: 102, max: null },
];

/** 밴드 표본이 이보다 적으면 숨긴다(희소 표본의 중앙값은 소음) — 요약은 이미 거른 채로 오지만 한 번 더 */
export const AREA_BAND_MIN_COUNT = 5;
/** 59~85㎡ 전세 중앙값은 표본이 이만큼 있어야 보인다(rent.ts 와 같다) */
export const JEONSE_5985_MIN_COUNT = 10;

export type SideSummaryBand = { key: string; count: number; medianKrw: number; medianPerPyeongKrw: number };

export type SideSummaryRow = {
  regionName: string;
  rentRows: number;
  jeonseCount: number;
  jeonseMedianKrw: number | null;
  jeonse5985Count: number;
  jeonse5985MedianKrw: number | null;
  wolseCount: number;
  wolseDepositMedianKrw: number | null;
  wolseMonthlyMedianKrw: number | null;
  tradeRows: number;
  bands: SideSummaryBand[];
};

export type RegionSideSummary = {
  computedAt: string | null;
  fromYm: string | null;
  toYm: string | null;
  /** 후보 표기마다 한 행(그 창에 원본이 있는 표기만) */
  rows: SideSummaryRow[];
  /** 12개월 전월세 신고 건수 — market_region_monthly 를 RPC 안에서 달마다 합친 것(오름차순) */
  rentMonthly: Array<{ month: string; count: number }>;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ym = (v: unknown): string | null => (typeof v === "string" && /^\d{6}$/.test(v) ? v : null);
function count(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
}
function money(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseBand(v: unknown): SideSummaryBand | null {
  if (!isObj(v)) return null;
  const key = typeof v.key === "string" ? v.key : "";
  const c = count(v.count);
  const med = money(v.median_krw);
  const ppy = money(v.median_per_pyeong_krw);
  if (!REGION_AREA_BANDS.some((b) => b.key === key) || c == null || med == null || ppy == null) return null;
  return { key, count: c, medianKrw: med, medianPerPyeongKrw: ppy };
}

function parseRow(v: unknown): SideSummaryRow | null {
  if (!isObj(v)) return null;
  const regionName = typeof v.region_name === "string" ? v.region_name : "";
  const rentRows = count(v.rent_rows);
  const jeonseCount = count(v.jeonse_count);
  const jeonse5985Count = count(v.jeonse_5985_count);
  const wolseCount = count(v.wolse_count);
  const tradeRows = count(v.trade_rows);
  if (!regionName || rentRows == null || jeonseCount == null || jeonse5985Count == null || wolseCount == null || tradeRows == null) {
    return null;
  }
  return {
    regionName,
    rentRows,
    jeonseCount,
    jeonseMedianKrw: money(v.jeonse_median_krw),
    jeonse5985Count,
    jeonse5985MedianKrw: money(v.jeonse_5985_median_krw),
    wolseCount,
    wolseDepositMedianKrw: money(v.wolse_deposit_median_krw),
    wolseMonthlyMedianKrw: money(v.wolse_monthly_median_krw),
    tradeRows,
    bands: (Array.isArray(v.bands) ? v.bands : []).map(parseBand).filter((b): b is SideSummaryBand => b != null),
  };
}

/** RPC 응답(jsonb) → 요약. 모양이 아니면 null(호출부는 실시간 조회). 깨진 행은 버리지 않고 요약 전체를 버린다 — 반쪽 요약은 거짓 0 을 만든다 */
export function parseRegionSideSummary(raw: unknown): RegionSideSummary | null {
  if (!isObj(raw)) return null;
  const rawRows = Array.isArray(raw.rows) ? raw.rows : null;
  if (!rawRows) return null;
  const rows = rawRows.map(parseRow);
  if (rows.some((r) => r == null)) return null;
  const monthly = new Map<string, number>();
  for (const m of Array.isArray(raw.rent_monthly) ? raw.rent_monthly : []) {
    if (!isObj(m)) continue;
    const month = ym(m.month);
    const c = count(m.count);
    if (month == null || c == null) continue;
    monthly.set(month, (monthly.get(month) ?? 0) + c);
  }
  return {
    computedAt: typeof raw.computed_at === "string" ? raw.computed_at : null,
    fromYm: ym(raw.from_ym),
    toYm: ym(raw.to_ym),
    rows: rows as SideSummaryRow[],
    rentMonthly: [...monthly.entries()].map(([month, c]) => ({ month, count: c })).sort((a, b) => a.month.localeCompare(b.month)),
  };
}

const EMPTY_ROW: SideSummaryRow = {
  regionName: "",
  rentRows: 0,
  jeonseCount: 0,
  jeonseMedianKrw: null,
  jeonse5985Count: 0,
  jeonse5985MedianKrw: null,
  wolseCount: 0,
  wolseDepositMedianKrw: null,
  wolseMonthlyMedianKrw: null,
  tradeRows: 0,
  bands: [],
};

/**
 * 이 화면에 쓸 요약 행 — 창이 같고 · 30시간 안이고 · 행이 있는 후보 표기가 하나 이하일 때만. 아니면 null(실시간 조회).
 * 행이 없으면 빈 행(그 창에 원본이 없다 — 실시간도 0행을 읽는다).
 */
export function pickSideSummaryRow(
  summary: RegionSideSummary | null,
  fromYm: string,
  toYm: string,
  nowMs: number,
): SideSummaryRow | null {
  if (!summary || summary.fromYm !== fromYm || summary.toYm !== toYm) return null;
  const t = summary.computedAt ? Date.parse(summary.computedAt) : NaN;
  if (!Number.isFinite(t) || nowMs - t > SIDE_SUMMARY_MAX_AGE_MS) return null;
  if (summary.rows.length > 1) return null;
  return summary.rows[0] ?? EMPTY_ROW;
}

const periodLabel = (fromYm: string, toYm: string) => `${ymDotLabel(fromYm)}~${ymDotLabel(toYm)}`;

/** 요약 → 전월세 스냅샷(rent.ts 와 같은 모양). 12개월 건수도 표본도 없으면 null — 실시간과 같다 */
export function rentSnapshotFromSummary(
  summary: RegionSideSummary,
  row: SideSummaryRow,
  fromYm: string,
  toYm: string,
): RegionRentSnapshot | null {
  const monthly = summary.rentMonthly.filter((m) => /^\d{6}$/.test(m.month));
  if (monthly.length === 0 && row.rentRows === 0) return null;
  const total = row.jeonseCount + row.wolseCount;
  return {
    monthly,
    sampleCount: row.rentRows,
    /* 요약은 표본을 자르지 않는다(실시간은 4,000행 상한) */
    sampleTruncated: false,
    jeonse: {
      count: row.jeonseCount,
      medianDepositKrw: row.jeonseCount > 0 ? row.jeonseMedianKrw : null,
      medianDepositKrw59_85: row.jeonse5985Count >= JEONSE_5985_MIN_COUNT ? row.jeonse5985MedianKrw : null,
    },
    wolse: {
      count: row.wolseCount,
      medianDepositKrw: row.wolseCount > 0 ? row.wolseDepositMedianKrw : null,
      medianMonthlyKrw: row.wolseCount > 0 ? row.wolseMonthlyMedianKrw : null,
    },
    wolseShare: total > 0 ? row.wolseCount / total : null,
    periodLabel: periodLabel(fromYm, toYm),
  };
}

/** 요약 → 평형대별 시세(area-bands-lite 와 같은 모양). 표본이 없거나 보일 밴드가 없으면 null — 실시간과 같다 */
export function areaBandsFromSummary(row: SideSummaryRow, fromYm: string, toYm: string): RegionAreaBands | null {
  if (row.tradeRows === 0) return null;
  const bands: AreaBandRow[] = [];
  for (const b of REGION_AREA_BANDS) {
    const s = row.bands.find((x) => x.key === b.key);
    if (!s || s.count < AREA_BAND_MIN_COUNT) continue;
    bands.push({ key: b.key, label: b.label, count: s.count, medianKrw: s.medianKrw, medianPerPyeongKrw: s.medianPerPyeongKrw });
  }
  if (bands.length === 0) return null;
  return { bands, sampleCount: row.tradeRows, truncated: false, periodLabel: periodLabel(fromYm, toYm) };
}
