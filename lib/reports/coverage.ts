/**
 * [1253 · 11] 집계 범위가 좁은 달("일부 지역") · 비교가 성립하는 두 달 — 순수 함수(tests/unit/review-1253-b).
 *
 * 왜(운영 market_region_monthly): 2024-10 ~ 2025-07 은 16곳만 집계됐고 2025-08 부터 250곳 안팎이다. 달끼리 합계를 견주면
 * 거래가 열 배 "급증"한 것처럼 읽힌다(월간 리포트 달력의 색 · 해 합계). 지난 달을 채우지 않는다 — 대신 그 달을
 * "일부 지역"으로 적고, 색 · 증감은 같은 지역 범위끼리만 매긴다.
 *  · 기준 = 신고 기한이 지난 달들 가운데 가장 많은 집계 지역 수.
 *  · 그 절반(PARTIAL_COVERAGE_RATIO)에 못 미치는 지난 달 = 일부 지역. 신고 중인 달은 "신고 중"으로 따로 적으므로 넣지 않는다.
 *  · 두 달 비교(전월 대비)는 공통 지역이 두 달 가운데 큰 쪽 집계 지역의 절반 이상일 때만 — 2025-08(250곳) 대 07(16곳)의
 *    공통 16곳 비교를 "8월 전월 대비 ○% 증가"로 내세우지 않는다.
 */
import type { ReportMonthSummary } from "./monthly";

export const PARTIAL_COVERAGE_RATIO = 0.5;

export function partialCoverageYms(
  months: ReadonlyArray<Pick<ReportMonthSummary, "ym" | "regionCount">>,
  isOpen: (ym: string) => boolean,
): Set<string> {
  const closed = months.filter((m) => !isOpen(m.ym));
  const reference = closed.reduce((max, m) => Math.max(max, m.regionCount), 0);
  if (reference <= 0) return new Set();
  return new Set(closed.filter((m) => m.regionCount < reference * PARTIAL_COVERAGE_RATIO).map((m) => m.ym));
}

/** 두 달 공통 지역 비교가 그 달들을 대표하나 — 공통 지역 ≥ 큰 쪽 집계 지역 × 비율 */
export function comparableCoverage(commonRegions: number, curRegions: number, prevRegions: number): boolean {
  if (!(commonRegions > 0)) return false;
  return commonRegions >= Math.max(curRegions, prevRegions) * PARTIAL_COVERAGE_RATIO;
}
