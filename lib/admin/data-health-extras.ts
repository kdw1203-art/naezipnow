import { firstErrorOf } from "@/lib/market/ingest-outcome";
import "server-only";

import { getServiceSupabase } from "@/lib/supabase/service";
import { logger } from "@/lib/log";

/* [#97] 데이터 헬스 통합 — 신선도 표(기존) 옆에 붙는 보조 지표 2종.
 *  · 지오코딩 커버리지: 단지 마스터 대비 좌표 확보율(지도 표시 가능 비율)
 *  · 최근 24시간 수집 로그 요약: 소스별 ok/skipped/error 건수
 * 조회 실패는 null — "0%"·"0건"으로 위장하지 않는다. */

export type GeocodeCoverage = { complexes: number; geocoded: number; pct: number };

/* [1043] 예전 조회는 complex_geocode 에 없는 열(complex_id)을 세어 늘 실패 → null → 카드가 한 번도 그려지지 않았다.
   모집단도 달랐다(K-apt 대장 행 수 ÷ 좌표 행 전체). 관리 › 데이터의 진행률과 같은 함수(public.geocode_coverage)에서 읽는다 —
   분모 = 거래가 있는 아파트 단지, 분자 = 그 가운데 좌표가 있는 단지. */
export async function loadGeocodeCoverage(): Promise<GeocodeCoverage | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.rpc("geocode_coverage");
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const complexes = Number(row?.complexes);
    const geocoded = Number(row?.with_coord);
    if (error || !Number.isFinite(complexes) || !Number.isFinite(geocoded)) {
      logger.error("[data-health] 지오코딩 커버리지 조회 실패", error);
      return null;
    }
    return {
      complexes,
      geocoded,
      pct: complexes > 0 ? Math.floor((Math.min(geocoded, complexes) / complexes) * 1000) / 10 : 0,
    };
  } catch (e) {
    logger.error("[data-health] 지오코딩 커버리지", e);
    return null;
  }
}

export type IngestLogSummaryRow = {
  source: string;
  ok: number;
  skipped: number;
  error: number;
  lastMessage: string | null;
  /** [1177] 가장 최근 오류 행의 "첫오류=" 사유(없으면 그 행 메시지 앞부분) — 숫자("오류 2")만 보고는 원인을 알 수 없었다 */
  lastError?: string | null;
  /** [1255 · A] 24시간 안 가장 최근 행의 상태(ok · skipped · error) — 오류 뒤에 성공했으면 회복된 것이다 */
  lastStatus?: string | null;
};

/** [1255 · A] 24시간 오류가 있는 소스를 "아직 실패"(마지막 행이 오류)와 "회복"(오류 뒤 ok · skipped)으로 가른다. 순수 함수. */
export function splitIngestErrors(rows: readonly IngestLogSummaryRow[]): {
  failing: IngestLogSummaryRow[];
  recovered: IngestLogSummaryRow[];
} {
  const withErrors = rows.filter((r) => r.error > 0);
  return {
    failing: withErrors.filter((r) => r.lastStatus == null || r.lastStatus === "error"),
    recovered: withErrors.filter((r) => r.lastStatus != null && r.lastStatus !== "error"),
  };
}

export async function loadIngestLogSummary24h(): Promise<IngestLogSummaryRow[] | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from("market_ingest_log")
      .select("source, status, message, created_at")
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(400);
    if (error || !Array.isArray(data)) {
      logger.error("[data-health] 수집 로그 조회 실패", error ?? "invalid");
      return null;
    }
    const map = new Map<string, IngestLogSummaryRow>();
    for (const r of data as Array<Record<string, unknown>>) {
      const source = String(r.source ?? "기타");
      const row =
        map.get(source) ?? { source, ok: 0, skipped: 0, error: 0, lastMessage: null };
      const status = String(r.status ?? "");
      /* 최신순으로 읽으므로 소스마다 처음 본 행이 가장 최근 상태다 */
      if (row.lastStatus == null) row.lastStatus = status || null;
      if (status === "ok") row.ok += 1;
      else if (status === "skipped") row.skipped += 1;
      else if (status === "error") {
        row.error += 1;
        if (row.lastError == null) {
          row.lastError = (firstErrorOf(r.message ? String(r.message) : null) ?? String(r.message ?? "")).slice(0, 200) || null;
        }
      }
      if (row.lastMessage === null && r.message) row.lastMessage = String(r.message).slice(0, 120);
      map.set(source, row);
    }
    return [...map.values()].sort((a, b) => b.error - a.error || b.ok - a.ok);
  } catch (e) {
    logger.error("[data-health] 수집 로그 요약", e);
    return null;
  }
}
