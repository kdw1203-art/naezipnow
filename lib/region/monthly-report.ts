import "server-only";
import { currentYm, ymMonthsBefore } from "@/lib/format/ym";

import { getServiceSupabase } from "@/lib/supabase/service";
import { transactionNameCandidates } from "@/lib/market/store";
import { logger } from "@/lib/log";
import { readPaged } from "@/lib/supabase/read-paged";

/* [#79] 월간 지역 리포트 — /region/[id]/report/[ym] 의 데이터 계층.
 *
 * "그때 얼마였지" 검색의 수신처: 특정 월에 고정된 스냅샷 페이지를 실데이터로만
 * 조립한다. 규칙은 지역 허브와 동일 — 산술 사실만, 없으면 문장을 만들지 않는다.
 *
 * 검증 가능한 월 범위: 2024-01 ~ 지난달(완결 월). 이번 달은 신고가 진행 중이라
 * "월간" 스냅샷이 아직 사실이 아니다 — 페이지 자체를 만들지 않는다(404).
 */

export type MonthlyReportTopDeal = {
  complexName: string;
  areaM2: number | null;
  priceKrw: number;
  contractDay: number | null;
};

export type RegionMonthlyReport = {
  /** yyyymm */
  ym: string;
  /** 해당 월 매매 신고 건수 (market_region_monthly) — 없으면 null */
  tradeCount: number | null;
  /** 전월 매매 신고 건수 */
  prevTradeCount: number | null;
  /** 해당 월 평균 매매가 (KRW, market_region_monthly.avg_deal_amount_krw) */
  avgDealKrw: number | null;
  /** 해당 월 전월세 신고 건수 */
  rentCount: number | null;
  /** 매매가격지수 (해당 월·전월) — market_region_series */
  index: { value: number; prev: number | null } | null;
  /** 해당 월 상위 실거래 (금액순 5건) */
  topDeals: MonthlyReportTopDeal[];
  /** 해당 월 중앙값 (표본 상한 내) */
  medianDealKrw: number | null;
  /** 표본 수·상한 도달 여부 */
  sampleCount: number;
  sampleTruncated: boolean;
};

const SAMPLE_CAP = 3000;

/** "2026-07" → "202607" | null */
export function parseReportMonth(slug: string): string | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(slug.trim());
  if (!m) return null;
  const ym = `${m[1]}${m[2]}`;
  if (ym < "202401") return null; // 아카이브 시작점 — 그 전 월은 만들지 않는다
  return ym <= lastCompletedYm() ? ym : null;
}

/** 지난달(완결 월) yyyymm */
export function lastCompletedYm(nowMs: number = Date.now()): string {
  /* [1054] 한국 날짜로 달을 읽고 "1일" 기준으로 한 달을 뺀다 — 예전엔 UTC `setMonth(getMonth()-1)` 이라
     31일(3·5·7·10·12월)엔 날짜 넘침으로 이번 달이 "완결 월"이 됐고(10/31 → 9/31 → 10/1), 매월 1일 00~09시(KST)엔 두 달 전이 됐다 */
  const k = new Date(nowMs + 9 * 3_600_000);
  const y = k.getUTCFullYear();
  const m0 = k.getUTCMonth(); // 0~11 (이번 달)
  const prev = new Date(Date.UTC(y, m0 - 1, 1));
  return `${prev.getUTCFullYear()}${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** 최근 n개 완결 월 (최신 먼저), "yyyy-mm" 슬러그 배열 */
export function recentReportSlugs(n = 12): string[] {
  /* [1055] 한국 달 기준(lastCompletedYm 과 같은 셈) — 서버 UTC 달이면 1일 새벽 재생성 때 새 완결 월이 목록에서 빠져 7일을 갔다 */
  const out: string[] = [];
  const nowYm = currentYm();
  for (let i = 1; i <= n; i++) {
    const ym = ymMonthsBefore(nowYm, i);
    if (ym < "202401") break;
    out.push(`${ym.slice(0, 4)}-${ym.slice(4, 6)}`);
  }
  return out;
}

/**
 * [1230 · A10] 리포트 달(slug "YYYY-MM")에 실거래가 적재됐을 수 있나 — 지역 실거래의 마지막 계약 달(latestTxYm "YYYYMM")보다
 * 뒤 달이면 아직 적재 전이라 월 페이지가 404 다(운영 12-01: 사이트맵의 "2026-11" 리포트 107개 중 다수 404).
 * latestTxYm 을 모르면(목록 조회 실패) 예전처럼 싣는다(true).
 */
export function reportSlugMayHaveData(slug: string, latestTxYm: string | null | undefined): boolean {
  if (!latestTxYm || !/^\d{6}$/.test(latestTxYm)) return true;
  return slug.replace("-", "") <= latestTxYm;
}

/* [1232 · G1] 리포트 아카이브가 데이터 없는 달로 링크하던 것 — 운영 12-01 실측: 모든 지역의 2026-01~04 월 페이지가 404
   (그 넉 달 지역 집계 미적재) · 관악·장안 2026-11 도 404. 아카이브 목록 12칸 중 5칸이 404 로 가는 링크였다.
   달마다 월 페이지가 404 를 내는 조건(getRegionMonthlyReport 의 empty)은 집계 · 지수 · 표본이 모두 비었을 때다 —
   집계(거래·전월세 건수)와 지수 두 표만 한 번씩 읽어 "있는 달"을 고른다(표본은 집계가 있으면 있다).
   조회 실패는 null — 호출부가 예전처럼 달력 12칸을 그대로 싣는다(링크를 숨겨 길을 잃게 하지 않는다). */
export async function listRegionReportSlugsWithData(
  regionId: string,
  regionName: string,
  slugs: readonly string[],
): Promise<Set<string> | null> {
  if (slugs.length === 0) return new Set();
  const sb = getServiceSupabase();
  if (!sb) return null;
  const names = transactionNameCandidates(regionId, regionName);
  const yms = slugs.map((s) => s.replace("-", ""));
  const [monthlyR, seriesR] = await Promise.all([
    sb
      .from("market_region_monthly")
      .select("month, transaction_count")
      .in("region_name", names)
      .eq("property_type", "apartment")
      .in("month", yms)
      .gt("transaction_count", 0),
    sb
      .from("market_region_series")
      .select("period")
      .eq("region_id", regionId)
      .eq("property_type", "apt")
      .eq("metric", "sale_index")
      .eq("period_type", "monthly")
      .in("period", yms.map(ymToPeriodDate)),
  ]);
  if (monthlyR.error || seriesR.error) {
    logger.warn(`[monthly-report] 아카이브 달 목록 조회 실패(${regionId}) — 달력 그대로`, monthlyR.error ?? seriesR.error);
    return null;
  }
  const have = new Set<string>();
  for (const r of monthlyR.data ?? []) have.add(String(r.month));
  for (const r of seriesR.data ?? []) have.add(periodDateToYm(r.period));
  return new Set(slugs.filter((s) => have.has(s.replace("-", ""))));
}

function prevYm(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(4, 6));
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/* [1253 · 16] market_region_series.period 는 date 열("2026-10-01")이다 — "202610" 을 그대로 넘기면 Postgres 가
   "date/time field value out of range" 로 질의를 통째로 거절했다(운영 로그 하루 수십 번). 그래서 월 리포트의 가격지수는
   늘 "못 읽음"으로 접혔고, 아카이브 달 목록(1232 · G1)은 늘 null → 달력 12칸을 그대로 실어 404 달로 가는 링크가 남았다.
   넘길 때는 그 달 1일로, 돌아온 값은 다시 "YYYYMM" 으로 맞춘다. */
export function ymToPeriodDate(ym: string): string {
  return `${ym.slice(0, 4)}-${ym.slice(4, 6)}-01`;
}
export function periodDateToYm(period: unknown): string {
  return String(period ?? "").slice(0, 7).replace("-", "");
}

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * 월 고정 리포트 데이터. 모든 소스가 비어 있으면 null(리포트 없음).
 * 부분 실패는 해당 항목 null 로 접되, **전부** 못 읽었을 때는 throw —
 * "그 달 거래가 없었다"와 "지금 못 읽었다"를 같은 화면으로 만들지 않는다.
 */
export async function getRegionMonthlyReport(
  regionId: string,
  regionName: string,
  ym: string,
): Promise<RegionMonthlyReport | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  const names = transactionNameCandidates(regionId, regionName);
  const pym = prevYm(ym);

  const monthlyQ = sb
    .from("market_region_monthly")
    .select("month, deal_type, transaction_count, avg_deal_amount_krw")
    .in("region_name", names)
    .eq("property_type", "apartment")
    .in("month", [ym, pym]);

  const seriesQ = sb
    .from("market_region_series")
    .select("period,value")
    .eq("region_id", regionId)
    .eq("property_type", "apt")
    .eq("metric", "sale_index")
    .eq("period_type", "monthly")
    .in("period", [ymToPeriodDate(ym), ymToPeriodDate(pym)]);

  /* [1055] 끝까지 나눠 읽는다 — 예전 `.order(금액 desc).limit(3000)` 은 PostgREST 상한(1,000행)에서 잘려 거래 1,000건이 넘는
     달(분당 2025-06 1,157건 · 남양주 2026-07 1,022건 · 동탄 2025-10·11)은 **비싼 쪽 1,000건**의 중앙값을 "중앙값"으로 적었고,
     "N건 기준"은 1,000 에서 멈췄으며 (상한) 표시는 영원히 안 떴다. 정렬은 (금액 desc, id)로 유일하게. */
  const txP = readPaged<{ complex_name: unknown; area_m2: unknown; deal_amount_krw: unknown; contract_day: unknown }>(
    (from, to) =>
      sb
        .from("market_transactions")
        .select("complex_name, area_m2, deal_amount_krw, contract_day")
        .in("region_name", names)
        .eq("transaction_type", "trade")
        .eq("is_cancelled", false)
        .eq("property_type", "apartment")
        .eq("contract_ym", ym)
        .not("deal_amount_krw", "is", null)
        .order("deal_amount_krw", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    SAMPLE_CAP,
  );

  const [monthlyR, seriesR, txR] = await Promise.allSettled([monthlyQ, seriesQ, txP]);

  const failures: string[] = [];
  let tradeCount: number | null = null;
  let prevTradeCount: number | null = null;
  let rentCount: number | null = null;
  let avgDealKrw: number | null = null;
  /* [1233] 여러 행(구가 나뉜 시 — 부천 세 구)이면 평균은 거래 수 가중 — 예전엔 마지막 행의 평균으로 덮어썼다 */
  let avgSum = 0;
  let avgN = 0;
  if (monthlyR.status === "fulfilled" && !monthlyR.value.error) {
    for (const r of monthlyR.value.data ?? []) {
      const cnt = Number(r.transaction_count) || 0;
      if (r.deal_type === "trade" && String(r.month) === ym) {
        tradeCount = (tradeCount ?? 0) + cnt;
        const avg = Number(r.avg_deal_amount_krw);
        if (Number.isFinite(avg) && avg > 0 && cnt > 0) {
          avgSum += avg * cnt;
          avgN += cnt;
          avgDealKrw = Math.round(avgSum / avgN);
        }
      } else if (r.deal_type === "trade" && String(r.month) === pym) {
        prevTradeCount = (prevTradeCount ?? 0) + cnt;
      } else if (r.deal_type === "rent" && String(r.month) === ym) {
        rentCount = (rentCount ?? 0) + cnt;
      }
    }
  } else {
    failures.push("월별 집계");
    logger.error(
      `[monthly-report] 집계 조회 실패(${regionId} ${ym})`,
      monthlyR.status === "fulfilled" ? monthlyR.value.error : monthlyR.reason,
    );
  }

  let index: RegionMonthlyReport["index"] = null;
  if (seriesR.status === "fulfilled" && !seriesR.value.error) {
    const rows = seriesR.value.data ?? [];
    const cur = rows.find((r) => periodDateToYm(r.period) === ym);
    const prev = rows.find((r) => periodDateToYm(r.period) === pym);
    if (cur && Number.isFinite(Number(cur.value))) {
      index = {
        value: Number(cur.value),
        prev: prev && Number.isFinite(Number(prev.value)) ? Number(prev.value) : null,
      };
    }
  } else {
    failures.push("가격지수");
  }

  let topDeals: MonthlyReportTopDeal[] = [];
  let medianDealKrw: number | null = null;
  let sampleCount = 0;
  let sampleTruncated = false;
  if (txR.status === "fulfilled") {
    const rows = txR.value.rows;
    sampleCount = rows.length;
    sampleTruncated = txR.value.truncated;
    topDeals = rows.slice(0, 5).map((r) => ({
      complexName: String(r.complex_name ?? "단지명 미상"),
      areaM2: r.area_m2 === null ? null : Number(r.area_m2),
      priceKrw: Number(r.deal_amount_krw) || 0,
      contractDay: r.contract_day === null ? null : Number(r.contract_day),
    }));
    const prices = rows
      .map((r) => Number(r.deal_amount_krw))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    medianDealKrw = median(prices);
  } else {
    failures.push("실거래 표본");
  }

  if (failures.length >= 3) {
    throw new Error(`월간 리포트 전 소스 조회 실패 (${failures.join(", ")})`);
  }

  const empty =
    (tradeCount === null || tradeCount === 0) &&
    (rentCount === null || rentCount === 0) &&
    index === null &&
    sampleCount === 0;
  if (empty) return null;

  return {
    ym,
    tradeCount,
    prevTradeCount,
    avgDealKrw,
    rentCount,
    index,
    topDeals,
    medianDealKrw,
    sampleCount,
    sampleTruncated,
  };
}
