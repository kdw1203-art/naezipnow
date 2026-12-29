import "server-only";
/**
 * [1102] 비아파트 전월세가 한 행이라도 있는가 — 지역 탭(RegionTabs)의 "전월세" 칸을 이것으로 건다.
 * 1101 은 수도권이면 늘 탭을 그려, 0행인 지금(운영 2026-11-03 확인) 모든 수도권 지역 화면이 "—" 뿐인 /rent/{id} 로 보냈다.
 *
 * region-counts.ts 와 따로 둔 이유: 그 모듈의 6시간 캐시들이 같이 딸려 오면 지역 화면(ISR 7일)의 수명이 6시간으로 내려간다
 * (scripts/check-isr-ttl). 여기 캐시는 화면 수명과 같은 7일이다.
 *
 * [1258 · 비용] "market" 태그를 뗐다 — 이 탐침이 지역 탭을 그리는 화면 6종(/tx · /region · /region/report · /town · /imjang ·
 * /analysis/temperature, 사이트맵 844쪽)에 전역 태그를 붙여, 실거래 · 부동산원 · KB 적재 때마다 그 화면이 통째로 비워졌다.
 * 값은 "한 행이라도 있나"라 한 번 true 가 되면 바뀌지 않는다. 데이터가 바뀐 지역은 적재 뒤 경로로 따로 비운다
 * (lib/region/invalidate-market invalidateChangedMarketRegions · lib/town/invalidate-town).
 */
import { unstable_cache } from "next/cache";
import { getServiceSupabase } from "@/lib/supabase/service";
import { NONAPT_PROPERTY_TYPES } from "@/lib/market/rent-nonapt-core";
import { logger } from "@/lib/log";

async function probe(): Promise<boolean> {
  const sb = getServiceSupabase();
  if (!sb) return false;
  const { data, error } = await sb
    .from("market_transactions")
    .select("id")
    .eq("transaction_type", "rent")
    .in("property_type", [...NONAPT_PROPERTY_TYPES])
    .limit(1);
  if (error) throw new Error(`비아파트 전월세 탐침 실패: ${error.message}`);
  if ((data?.length ?? 0) === 0) throw new NoNonAptRentYet();
  return true;
}

/* [1258] true 만 캐시에 남긴다 — 태그를 뗐으므로 false(행 없음 · 조회 실패)를 7일 붙잡으면 적재 뒤에도 탭이 안 나온다.
   unstable_cache 는 던진 결과를 저장하지 않는다 → 아직 없으면 렌더마다 1행 탐침(limit 1)을 다시 묻는다. */
class NoNonAptRentYet extends Error {
  override name = "NoNonAptRentYet";
}

const cachedProbe = unstable_cache(probe, ["rent-nonapt-any-v2"], {
  revalidate: 604_800,
});

/** 실패는 false — 없는 화면으로 링크하지 않는 쪽 */
export async function hasAnyNonAptRent(): Promise<boolean> {
  try {
    return await cachedProbe();
  } catch (e) {
    if (!(e instanceof NoNonAptRentYet)) logger.warn("[rent] 비아파트 전월세 탐침(캐시) 실패", e);
    return false;
  }
}
