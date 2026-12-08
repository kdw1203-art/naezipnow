/**
 * [1008 · S] 단지 이름 검색 — search_complexes_preview RPC 한 곳에서 부르고 같은 모양으로 돌려준다.
 *
 * 쓰는 곳: /api/search/suggest(자동완성 — 단지 선택기·지도·노트 위치)·/api/search/unified(통합 검색·헤더·홈).
 * 예전엔 자동완성만 이 RPC 를 썼고 통합 검색의 단지 그룹은 market_transactions ILIKE '%원문%' 였다 —
 * 띄어쓰기·괄호 한 글자 차이에 0건(2026-09-21 /search 무결과 82%의 원인). 두 입구가 같은 순위를 쓰게 한다.
 * RPC 규칙은 supabase/migrations/20260921001000_1008_search_complexes_preview_v2.sql,
 * 그 원본은 lib/search/complex-match.ts(순수 함수·골든셋 테스트).
 *
 * 실패는 null — "없음(빈 배열)" 과 다르다. 부르는 쪽이 옛 경로(searchComplexes)로 물러선다.
 */
import "server-only";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import { logger } from "@/lib/log";
import { parseComplexQuery } from "@/lib/search/complex-match";
import { previewRowToHit, rankPreviewRows, type ComplexSearchHit, type PreviewRow } from "@/lib/search/complex-preview-rows";
import { encodeComplexId } from "@/lib/complex/complex-store";
import {
  jibunLikePattern,
  rankJibunRows,
  rankScopedRows,
  scopeNeedles,
  type JibunQuery,
  type RegionScope,
  type StatsRow,
} from "@/lib/search/scope-boost";

export type { ComplexSearchHit } from "@/lib/search/complex-preview-rows";

/**
 * 단지 검색 미리보기. p_limit 은 RPC 가 1~20 으로 자른다.
 * null = 못 물어봄(RPC 없음·권한·시간 초과) · [] = 물어봤는데 없음.
 */
export async function searchComplexPreviews(
  query: string,
  limit = 8,
): Promise<ComplexSearchHit[] | null> {
  const q = (query ?? "").trim();
  if (!q) return [];
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  /* [1026d] 도로명 주소까지 싣는 감싼 판(같은 순서)을 먼저 — 아직 없으면(배포 순서) 원래 판으로 */
  let { data, error } = await sb.rpc("search_complexes_preview_addr", { p_q: q, p_limit: limit });
  if (error) ({ data, error } = await sb.rpc("search_complexes_preview", { p_q: q, p_limit: limit }));
  if (error) {
    logger.warn("[search] search_complexes_preview 실패 — 옛 경로로 물러섭니다", {
      message: error.message,
    });
    return null;
  }
  /* [1094 · 기능] 전월세만 있는 단지(trade_count 0 · MV 40,317곳 중 6,003곳)는 단지 화면이 없다(404) — 결과에서 뺀다 */
  const rows = ((data as PreviewRow[] | null) ?? []).filter((r) => r.trade_count == null || Number(r.trade_count) > 0);
  return rankPreviewRows(parseComplexQuery(q), rows);
}

/* ── [1254] 지역 안 이름 후보 · 동 + 지번 — 단지 집계표(complex_tx_stats_base) 한 번씩 ─────────────────────
   둘 다 지역 열(region_name — 기본 키 앞자리)로 먼저 좁히므로 시군구 한 곳의 행(중앙값 131 · 최대 786)만 훑는다. 새 색인 · 함수 없음.
   규칙(조각 · 순위 · 지번 맞춤)은 lib/search/scope-boost(순수 함수 · tests/unit/review-1254-search). 실패는 null(없음과 다르다). */

const STATS_COLS = "region_name, complex_name, address, trade_count, recent_trade_count, avg_price_manwon, build_year";

/** 집계표 행 → 검색 결과 한 줄(세대수는 출처를 모르는 값이라 싣지 않는다 · 좌표는 통합 검색이 붙인다) */
function statsRowToHit(r: StatsRow, fuzzy: boolean): ComplexSearchHit {
  return previewRowToHit(
    {
      complex_id: encodeComplexId(r.region_name, r.complex_name),
      region_name: r.region_name,
      complex_name: r.complex_name,
      address: r.address,
      trade_count: r.trade_count,
      recent_trade_count: r.recent_trade_count,
      avg_price_manwon: r.avg_price_manwon ?? null,
      avg_area_m2: null,
      build_year: r.build_year ?? null,
      households: null,
      lat: null,
      lng: null,
      sim: null,
      exact: !fuzzy,
    },
    fuzzy,
  );
}

type ReadClient = NonNullable<ReturnType<typeof getReadOnlySupabase>>;

/**
 * [1254] 지역 낱말 + 이름("광명롯데캐슬시그니처") — 그 지역 안에서 이름 조각으로 다시 찾은 '비슷한 이름' 후보(점수 순).
 * 부르는 쪽(통합 검색)은 범위 안 확실한 결과가 없을 때만 부른다. null = 못 물어봄 · [] = 범위 안에 닮은 이름 없음.
 */
export async function searchComplexesInScope(
  scope: RegionScope,
  nameText: string,
  limit = 5,
  sb: ReadClient | null = getReadOnlySupabase(),
): Promise<ComplexSearchHit[] | null> {
  const needles = scopeNeedles(nameText);
  if (needles.length === 0 || scope.regions.length === 0) return [];
  if (!sb) return null;
  let q = sb
    .from("complex_tx_stats_base")
    .select(STATS_COLS)
    .in("region_name", scope.regions)
    .gt("trade_count", 0)
    .or(needles.map((t) => `complex_name.${/[a-z]/i.test(t) ? "ilike" : "like"}.%${t}%`).join(","));
  if (scope.dong) q = q.like("address", `%${scope.dong} %`);
  const { data, error } = await q.order("recent_trade_count", { ascending: false }).limit(80);
  if (error) {
    logger.warn("[search] 지역 안 이름 후보 조회 실패", { message: error.message });
    return null;
  }
  return rankScopedRows(nameText, (data as StatsRow[] | null) ?? [], limit).map((r) => statsRowToHit(r, true));
}

/**
 * [1254] 동 + 지번("서초동 1685") — 대표 지번 주소가 맞는 단지(그대로 같은 지번 먼저). 확실한 결과다(fuzzy 아님).
 * null = 못 물어봄 · [] = 그 지번에 매매 단지 없음.
 */
export async function searchComplexesByJibun(
  jq: JibunQuery,
  limit = 5,
  sb: ReadClient | null = getReadOnlySupabase(),
): Promise<ComplexSearchHit[] | null> {
  if (jq.regions.length === 0) return [];
  if (!sb) return null;
  const { data, error } = await sb
    .from("complex_tx_stats_base")
    .select(STATS_COLS)
    .in("region_name", jq.regions)
    .gt("trade_count", 0)
    .like("address", jibunLikePattern(jq))
    .order("recent_trade_count", { ascending: false })
    .limit(40);
  if (error) {
    logger.warn("[search] 지번 단지 조회 실패", { message: error.message });
    return null;
  }
  return rankJibunRows((data as StatsRow[] | null) ?? [], jq, limit).map((r) => statsRowToHit(r, false));
}
