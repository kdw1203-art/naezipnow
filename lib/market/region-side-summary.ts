/**
 * [1254 · 2] 지역 화면 곁다리 요약 불러오기(서버 전용) — 규칙 · 타입 · 변환은 lib/market/region-side-summary-view(순수 · 테스트가 부른다).
 *
 * 전월세 스냅샷(rent.ts)과 평형대별 시세(area-bands-lite.ts)가 같은 렌더에서 같은 요약을 부른다 — React cache 로 RPC 한 번.
 * 앱 Data Cache(unstable_cache)는 쓰지 않는다: 화면 자체가 ISR(7일 · 적재 뒤 무효화)이라 렌더 때만 읽고, 짧은 캐시는 화면 수명을 줄인다.
 * 실패 · 모양 이상 · 예산 끊김은 모두 null — 호출부가 예전 실시간 조회로 물러선다(요약은 빠른 길일 뿐, 없다고 섹션을 비우지 않는다).
 */
import "server-only";
import { cache } from "react";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import { logger } from "@/lib/log";
import { parseRegionSideSummary, type RegionSideSummary } from "./region-side-summary-view";

export * from "./region-side-summary-view";

const SEP = "\u0001";

/* 이름 목록은 배열이라 React cache 키가 못 된다 — 문자열 하나로. 던지지 않는다(untilAbort 가 기댄다) */
const loadByKey = cache(async (namesKey: string, rentFromYm: string): Promise<RegionSideSummary | null> => {
  try {
    const sb = getReadOnlySupabase();
    if (!sb) return null;
    const { data, error } = await sb.rpc("region_side_summary", {
      p_names: namesKey.split(SEP),
      p_rent_from_ym: rentFromYm,
    });
    if (error) {
      logger.warn("[side-summary] region_side_summary 실패 — 실시간 조회로:", error.message);
      return null;
    }
    const summary = parseRegionSideSummary(data);
    if (!summary) logger.warn("[side-summary] region_side_summary 응답 모양이 아님 — 실시간 조회로");
    return summary;
  } catch (e) {
    logger.warn("[side-summary] region_side_summary 예외 — 실시간 조회로:", e instanceof Error ? e.message : String(e));
    return null;
  }
});

/** 신호가 끝나면 기다림만 끊고 null(안의 RPC 는 끝까지 간다 — 같은 렌더의 다른 곁다리가 받는다) */
function untilAbort<T>(p: Promise<T | null>, signal?: AbortSignal): Promise<T | null> {
  if (!signal) return p;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise<T | null>((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    p.then((v) => {
      signal.removeEventListener("abort", onAbort);
      resolve(v);
    });
  });
}

/** 후보 표기(transactionNameCandidates)와 12개월 전월세 건수의 첫 달로 요약을 읽는다. 못 읽으면 null */
export function loadRegionSideSummary(
  names: readonly string[],
  rentFromYm: string,
  signal?: AbortSignal,
): Promise<RegionSideSummary | null> {
  if (names.length === 0 || !/^\d{6}$/.test(rentFromYm)) return Promise.resolve(null);
  return untilAbort(loadByKey(names.join(SEP), rentFromYm), signal);
}
