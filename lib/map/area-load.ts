import "server-only";

import { unstable_cache } from "next/cache";
import { getReadOnlySupabase, readOnlyClientHasServiceRole } from "@/lib/newui/supabase-read";
import { bboxForRadius } from "@/lib/map/geo-haversine";
import { logger } from "@/lib/log";
import { mergeStationRows } from "@/lib/poi/parse";
import { poiStationsAvailable } from "@/lib/poi/store";
import { stationSourceFor, type StationSource } from "@/lib/map/area-parts";
import { kvAvailable, kvDel, kvGet, kvIncrWindow, kvSet } from "@/lib/kv/rest";
import {
  OSM_BREAKER_FAIL_KEY,
  OSM_BREAKER_MESSAGE,
  OSM_BREAKER_OPEN_KEY,
  OSM_BREAKER_OPEN_SEC,
  OSM_BREAKER_WINDOW_SEC,
  memoryBreakerFail,
  memoryBreakerOk,
  memoryBreakerOpen,
  newMemoryBreaker,
  shouldOpenBreaker,
} from "@/lib/map/osm-breaker";
import {
  AREA_RADIUS_M,
  overpassFailure,
  overpassQuery,
  parseOverpass,
  pickSimilarComplexes,
  type AreaComplex,
  type AreaOffice,
  type AreaStation,
  type ComplexCandidate,
  type OsmElement,
} from "@/lib/map/area-pick";

/**
 * [1047 · 단지 위치 지도] 반경 안의 유사 단지(우리 표) · 역 · 관공서. 규칙은 lib/map/area-pick · area-parts(순수).
 * 각 원천은 따로 실패한다 — 하나가 실패해도 나머지는 그린다(호출부가 missing 으로 받는다).
 * [1053] 역은 공공데이터 표(poi_stations · 전국도시철도역사정보표준데이터)를 먼저 읽는다 — 표가 통째로 비었을 때만
 *        OpenStreetMap(loadAreaOsm)의 역을 쓴다. 관공서는 OpenStreetMap 뿐이고 따로 부른다(/api/complex/area?part=osm).
 */

/* 공개 Overpass 서버는 가끔 바쁘다(시간 초과 · 429) — 세 곳을 차례로 묻고, 성공한 결과는 서버 캐시에 30일 둔다(아래) */
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
/* [1052] 한 곳에 4.5초 · 세 곳 합쳐 9초. 예전엔 곳당 7초 × 3 = 최대 21초를 기다려, 그동안 지도 카드가
   "불러오는 중"에 묶였다(유사 단지는 이미 읽었어도 같은 응답이라 함께 기다렸다). 질의의 서버 쪽 한도는 4초(area-pick). */
const OVERPASS_TIMEOUT_MS = 4_500;
const OVERPASS_BUDGET_MS = 9_000;
/* 남은 시간이 이보다 적으면 다음 곳을 묻지 않는다 — 시작하자마자 끊길 요청은 보내지 않는다 */
const OVERPASS_MIN_ATTEMPT_MS = 1_500;

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function loadAreaComplexes(
  center: { lat: number; lng: number },
  self: { name: string; buildYear?: number | null },
): Promise<AreaComplex[]> {
  const sb = getReadOnlySupabase();
  if (!sb) throw new Error("읽기 전용 DB 클라이언트가 없습니다");
  const box = bboxForRadius(center.lat, center.lng, AREA_RADIUS_M);
  const { data, error } = await sb
    .from("map_price_point_source")
    .select("region_name,complex_name,lat,lng,avg_per_pyeong_krw,tx_count")
    .gte("lat", box.minLat)
    .lte("lat", box.maxLat)
    .gte("lng", box.minLng)
    .lte("lng", box.maxLng)
    .order("tx_count", { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) throw new Error(`주변 단지 조회 실패: ${error.message}`);

  const attrs = new Map<string, { buildYear: number | null; households: number | null }>();
  try {
    const { data: a, error: aErr } = await sb.rpc("map_complex_attrs", {
      p_min_lat: box.minLat,
      p_max_lat: box.maxLat,
      p_min_lng: box.minLng,
      p_max_lng: box.maxLng,
      p_limit: 300,
    });
    if (!aErr) {
      for (const r of (a ?? []) as Record<string, unknown>[]) {
        const key = `${String(r.region_name ?? "")}\u0001${String(r.complex_name ?? "")}`;
        if (!attrs.has(key)) attrs.set(key, { buildYear: num(r.build_year), households: num(r.households) });
      }
    } else {
      logger.warn("[area-map] map_complex_attrs 실패", { message: aErr.message });
    }
  } catch (e) {
    logger.warn("[area-map] map_complex_attrs 예외", { message: e instanceof Error ? e.message : String(e) });
  }

  const rows: ComplexCandidate[] = ((data ?? []) as Record<string, unknown>[])
    .map((r) => {
      const regionName = String(r.region_name ?? "");
      const complexName = String(r.complex_name ?? "");
      const at = attrs.get(`${regionName}\u0001${complexName}`);
      return {
        regionName,
        complexName,
        lat: Number(r.lat),
        lng: Number(r.lng),
        avgPerPyeongKrw: num(r.avg_per_pyeong_krw),
        buildYear: at?.buildYear ?? null,
        households: at?.households ?? null,
      };
    })
    .filter((r) => r.regionName && r.complexName && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  return pickSimilarComplexes(rows, { name: self.name, lat: center.lat, lng: center.lng, buildYear: self.buildYear ?? null });
}

export type AreaStationsResult = { source: "public"; stations: AreaStation[] } | { source: "osm" };

/**
 * [1053] 역 — 공공데이터 poi_stations 를 반경 bbox 로 읽고, 직선 거리 · 같은 역은 노선을 묶어 하나("강남역 · 2호선·신분당선").
 * 반경 안 줄이 없으면 표 전체가 비었는지 한 줄만 확인한다(stationSourceFor) — 비었을 때만 { source: "osm" }.
 * 조회 실패는 던진다(호출부가 missing "stations" — "없음"과 구분). 표는 RLS deny-all 이라 Service Role 로만 읽힌다 —
 * 그 키가 없으면(로컬 등) 공공 표를 못 읽으므로 OpenStreetMap 으로 넘긴다.
 */
export async function loadAreaStations(center: { lat: number; lng: number }): Promise<AreaStationsResult> {
  if (!readOnlyClientHasServiceRole()) return { source: "osm" };
  /* [1253 · 8] 역 표를 채울 설정이 없거나 표가 통째로 비었으면(서버 간 캐시 확인 · lib/poi/store) 요청마다 DB 를 묻지 않는다 —
     표가 빈 것과 같은 길(OpenStreetMap)로 바로 넘긴다 */
  if (!(await poiStationsAvailable())) return { source: "osm" };
  const sb = getReadOnlySupabase();
  if (!sb) return { source: "osm" };
  const box = bboxForRadius(center.lat, center.lng, AREA_RADIUS_M);
  const { data, error } = await sb
    .from("poi_stations")
    .select("name,line,lat,lng")
    .gte("lat", box.minLat)
    .lte("lat", box.maxLat)
    .gte("lng", box.minLng)
    .lte("lng", box.maxLng)
    .limit(200);
  if (error) throw new Error(`역(poi_stations) 조회 실패: ${error.message}`);
  const rows = (data ?? []) as Array<{ name: unknown; line: unknown; lat: unknown; lng: unknown }>;
  let tableHasRows: boolean | null = null;
  if (rows.length === 0) {
    const probe = await sb.from("poi_stations").select("id").limit(1);
    if (probe.error) throw new Error(`역(poi_stations) 확인 실패: ${probe.error.message}`);
    tableHasRows = (probe.data ?? []).length > 0;
  }
  const source: StationSource = stationSourceFor(rows.length, tableHasRows);
  if (source === "osm") return { source };
  return { source, stations: mergeStationRows(rows, center, AREA_RADIUS_M, 6) };
}

/** 성공만 캐시한다(실패는 던지므로 캐시에 남지 않는다) — 역·관공서는 한 달에 몇 번 바뀌지 않는다.
 *  [1052] v2 — v1 에는 서버 시간 초과(200 + remark)를 "0곳"으로 받은 빈 결과가 30일짜리로 들어 있을 수 있다 */
export const loadAreaOsmCached = unstable_cache(
  (lat: number, lng: number) => loadAreaOsm({ lat, lng }),
  ["area-osm-v2"],
  { revalidate: 2_592_000 },
);

/* [1085] 차단기 — 규칙은 lib/map/osm-breaker(순수). 메모리 하한 + 공유 KV(있으면) */
const osmMemBreaker = newMemoryBreaker();

async function osmBreakerOpen(): Promise<boolean> {
  const now = Date.now();
  if (memoryBreakerOpen(osmMemBreaker, now)) return true;
  if (!kvAvailable()) return false;
  const v = await kvGet(OSM_BREAKER_OPEN_KEY);
  if (v) {
    /* 다른 인스턴스가 연 차단 — 이 인스턴스도 1분 동안은 KV 를 다시 묻지 않는다 */
    osmMemBreaker.openUntil = now + 60_000;
    return true;
  }
  return false;
}

async function osmBreakerFail(): Promise<void> {
  const openedHere = memoryBreakerFail(osmMemBreaker, Date.now());
  if (!kvAvailable()) {
    if (openedHere) logger.warn("[area-map] OpenStreetMap 차단기 열림(인스턴스) — 15분 동안 묻지 않음");
    return;
  }
  const n = await kvIncrWindow(OSM_BREAKER_FAIL_KEY, OSM_BREAKER_WINDOW_SEC);
  if (shouldOpenBreaker(n)) {
    await kvSet(OSM_BREAKER_OPEN_KEY, "1", OSM_BREAKER_OPEN_SEC);
    logger.warnSampled("osm-breaker-open", `[area-map] OpenStreetMap 차단기 열림 — 10분 창 실패 ${n}회 · 15분 동안 묻지 않음`);
  }
}

async function osmBreakerOk(): Promise<void> {
  memoryBreakerOk(osmMemBreaker);
  if (kvAvailable()) await kvDel([OSM_BREAKER_FAIL_KEY]);
}

export async function loadAreaOsm(center: { lat: number; lng: number }): Promise<{ stations: AreaStation[]; offices: AreaOffice[] }> {
  /* [1085] 연속 실패 중이면 9초를 기다리지 않고 바로 실패(호출부가 missing "offices" — "없음"과 구분) */
  if (await osmBreakerOpen()) throw new Error(OSM_BREAKER_MESSAGE);
  const body = new URLSearchParams({ data: overpassQuery(center.lat, center.lng) }).toString();
  const startedAt = Date.now();
  const budget = AbortSignal.timeout(OVERPASS_BUDGET_MS);
  let lastErr: unknown = null;
  for (const url of OVERPASS_ENDPOINTS) {
    if (budget.aborted || OVERPASS_BUDGET_MS - (Date.now() - startedAt) < OVERPASS_MIN_ATTEMPT_MS) break;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "naezipnow.com complex-area-map (+https://naezipnow.com)",
        },
        body,
        /* 한 곳 한도와 전체 한도 중 먼저 오는 쪽에서 끊는다 */
        signal: AbortSignal.any([AbortSignal.timeout(OVERPASS_TIMEOUT_MS), budget]),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: unknown = await res.json();
      /* [1052] 200 이어도 서버가 도중에 멈췄으면(remark) 실패 — 던지므로 위 30일 캐시에 남지 않는다 */
      const failure = overpassFailure(json);
      if (failure) throw new Error(failure);
      const parsed = parseOverpass((json as { elements: OsmElement[] }).elements, center);
      await osmBreakerOk();
      return parsed;
    } catch (e) {
      lastErr = e;
    }
  }
  await osmBreakerFail();
  throw new Error(
    `OpenStreetMap 조회 실패(${Date.now() - startedAt}ms): ${lastErr instanceof Error ? lastErr.message : String(lastErr ?? "시간 한도")}`,
  );
}
