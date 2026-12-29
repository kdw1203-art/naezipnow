import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";
import { getServiceSupabase } from "@/lib/supabase/service";
import { logger } from "@/lib/log";
import {
  mergeStationRows,
  nextPageStep,
  normalizePoiRow,
  parsePoiPayload,
  poiKindConfigured,
  poiPageUrl,
  poiSourceBase,
  poiSourceErrorHint,
  poiUnconfiguredMessage,
  resolvePoiApiPath,
  rowSignature,
  type PoiFlavor,
  type PoiKind,
  type PoiPage,
  type PoiSkipReason,
} from "@/lib/poi/parse";

/* ============================================================
   [#96] 생활 인프라 — 도보권 학교·도시철도역.
   데이터: 공공데이터포털 표준데이터 2종(공공누리 1유형 — 출처 표시 후 자유 이용)
     · 전국초중등학교위치표준데이터  → poi_schools
     · 전국도시철도역사정보표준데이터 → poi_stations
   인제스트는 원천 경로를 환경변수로 받는다(UDDI 가 업로드마다 바뀌는
   구조라 코드에 박지 않는다). 두 모양 다 받는다(응답 해석 · 열 이름 별칭은 lib/poi/parse.ts):
     POI_SCHOOLS_API_PATH  예: /api/15021148/v1/uddi:xxxxxxxx          (odcloud)
                           또는 /openapi/tn_pubr_public_…_api           (api.data.go.kr 오픈API)
     POI_STATIONS_API_PATH 예: /api/15041335/v1/uddi:xxxxxxxx  또는 /openapi/tn_pubr_…_api
     (전체 주소 https://api.odcloud.kr/… · https://api.data.go.kr/openapi/… 도 된다)
   serviceKey 는 청약 인제스트와 같은 DATA_GO_KR_SERVICE_KEY(디코딩 키)를 재사용한다 —
   인코딩 키를 넣어도 한 번 풀어서 쓴다.
   [1104] 학교는 오픈API 요청주소가 고정(tn_pubr_public_elesch_mskul_lc_api)이라 env 가 없으면 그 기본값으로 돈다.
   ============================================================ */

export type NearbySchool = {
  name: string;
  category: string | null;
  distanceM: number;
};
export type NearbyStation = {
  name: string;
  line: string | null;
  distanceM: number;
};
export type NearbyPoi = {
  schools: NearbySchool[];
  stations: NearbyStation[];
};

const SCHOOL_RADIUS_M = 1200;
const STATION_RADIUS_M = 1500;

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

type PoiTable = "poi_schools" | "poi_stations";

/** [1253 · 8] 이 종류를 채울 설정(인증키 · 요청주소)이 있나 — 인제스트(ingestPoi)와 같은 env 를 읽는다 */
function kindConfigured(kind: PoiKind): boolean {
  return poiKindConfigured(
    kind,
    process.env.DATA_GO_KR_SERVICE_KEY,
    kind === "schools" ? process.env.POI_SCHOOLS_API_PATH : process.env.POI_STATIONS_API_PATH,
  );
}

/** 표에 줄이 하나라도 있나(지금 DB) — 실패는 throw(없음과 구분) */
async function tableHasRowsNow(table: PoiTable): Promise<boolean> {
  const sb = getServiceSupabase();
  if (!sb) return false;
  const { data, error } = await sb.from(table).select("id").limit(1);
  if (error) throw new Error(`${table} 확인 실패: ${error.message}`);
  return (data ?? []).length > 0;
}

/* [1253 · 8] 렌더마다 묻지 않는다 — 운영 실측: 역 표 0행인데 DB 재시작 뒤 5.4시간에 단지 화면이 poi_stations 를 5,533번 물었다.
   "표가 통째로 비었나"는 서버 간 캐시 한 칸(표마다) · 좌표별 결과도 서버 간 캐시. 실패는 던지므로 캐시에 남지 않는다.
   수명은 단지 화면 수명(7일) 이상이어야 한다 — 더 짧으면 단지 화면 수명이 그만큼 끌려 내려간다(scripts/check-isr-ttl 이 빌드를 멈춘다).
   대신 빈 표가 처음 채워지면 ingestPoi 가 태그("poi")로 바로 비운다 — 채운 뒤 7일을 기다리지 않는다. */
const poiTableHasRows = unstable_cache(tableHasRowsNow, ["poi-table-has-rows-v1"], {
  revalidate: 2_592_000,
  tags: ["poi"],
});

type PoiRow = { name: unknown; category?: unknown; line?: unknown; lat: unknown; lng: unknown };

/** 한 표의 bbox 안 줄 — 실패는 throw(없음과 구분) */
async function rowsInBox(
  table: PoiTable,
  columns: string,
  limit: number,
  box: { minLat: number; maxLat: number; minLng: number; maxLng: number },
): Promise<PoiRow[]> {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from(table)
    .select(columns)
    .gte("lat", box.minLat)
    .lte("lat", box.maxLat)
    .gte("lng", box.minLng)
    .lte("lng", box.maxLng)
    .limit(limit);
  if (error) throw new Error(`${table} 조회 실패: ${error.message}`);
  return (data ?? []) as unknown as PoiRow[];
}

async function queryNearbyPoi(lat: number, lng: number, withSchools: boolean, withStations: boolean): Promise<NearbyPoi> {
  // bbox 필터 — 1도 위도 ≈ 111km, 경도는 위도 보정
  const latPad = SCHOOL_RADIUS_M / 111_000 + 0.003;
  const lngPad = latPad / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const box = { minLat: lat - latPad, maxLat: lat + latPad, minLng: lng - lngPad, maxLng: lng + lngPad };

  /* [1253 · 8] 비었거나 설정이 없는 표는 묻지 않는다 */
  const [schoolRows, stationRows] = await Promise.all([
    withSchools ? rowsInBox("poi_schools", "name, category, lat, lng", 300, box) : Promise.resolve<PoiRow[]>([]),
    withStations ? rowsInBox("poi_stations", "name, line, lat, lng", 120, box) : Promise.resolve<PoiRow[]>([]),
  ]);

  const schools = schoolRows
    .map((r) => ({
      name: String(r.name),
      category: r.category ? String(r.category) : null,
      distanceM: haversineM(lat, lng, Number(r.lat), Number(r.lng)),
    }))
    .filter((s) => s.distanceM <= SCHOOL_RADIUS_M)
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, 6);

  /* [1053] 표준데이터는 노선마다 한 줄 — 같은 역은 하나로 묶고 노선을 모은다("강남역 · 2호선·신분당선") */
  const stations = mergeStationRows(stationRows, { lat, lng }, STATION_RADIUS_M, 4).map((s) => ({
    name: s.name,
    line: s.line,
    distanceM: s.distanceM,
  }));

  return { schools, stations };
}

/** [1253 · 8] 좌표별 결과 — 같은 단지 화면이 다시 그려질 때(단지 태그 비움 · 7일 수명) DB 를 다시 묻지 않는다 */
const nearbyPoiCached = unstable_cache(queryNearbyPoi, ["nearby-poi-v1"], {
  revalidate: 2_592_000,
  tags: ["poi"],
});

/**
 * 단지 좌표 기준 도보권 POI. 데이터 미적재(테이블 비어 있음)면 둘 다 빈 배열 —
 * 호출부는 섹션을 그리지 않는다. 조회 실패는 throw (없음과 구분).
 * [1253 · 8] 설정이 없는 종류는 DB 를 묻지 않고(채울 길이 없다) · 비었는지와 좌표별 결과는 서버 간 캐시(위).
 */
export async function getNearbyPoi(lat: number, lng: number): Promise<NearbyPoi> {
  const empty: NearbyPoi = { schools: [], stations: [] };
  const wantSchools = kindConfigured("schools");
  const wantStations = kindConfigured("stations");
  if ((!wantSchools && !wantStations) || !getServiceSupabase()) return empty;
  const [hasSchools, hasStations] = await Promise.all([
    wantSchools ? poiTableHasRows("poi_schools") : false,
    wantStations ? poiTableHasRows("poi_stations") : false,
  ]);
  if (!hasSchools && !hasStations) return empty;
  return nearbyPoiCached(lat, lng, hasSchools, hasStations);
}

/**
 * [1253 · 8] 단지 위치 지도(lib/map/area-load)의 공공 역 조회 앞 관문 — 설정이 있고 표에 줄이 있을 때만 true.
 * false 면 그 쪽은 DB 를 묻지 않고 바로 OpenStreetMap 원천으로 넘긴다(표가 통째로 빈 것과 같은 길).
 */
export async function poiStationsAvailable(): Promise<boolean> {
  if (!kindConfigured("stations") || !getServiceSupabase()) return false;
  return poiTableHasRows("poi_stations");
}

/* ── 인제스트 ────────────────────────────────────────────────────────── */

export type PoiIngestResult = {
  configured: boolean;
  reason?: string;
  /** 원천 모양 — odcloud(api.odcloud.kr) · openapi(api.data.go.kr/openapi/tn_pubr_*) */
  source?: PoiFlavor;
  /** [1104] 요청주소 출처 — env(POI_*_API_PATH) · default(고정 요청주소 기본값) */
  pathFrom?: "env" | "default";
  /** [1104] 종류 — 미구성 문구(어느 env 를 넣어야 하는지)에 쓴다 */
  kind?: PoiKind;
  /** 원천에서 받은 줄 수 */
  fetched: number;
  /** 저장하지 않은 줄 수(아래 이유별 합) */
  skipped: number;
  skippedBy: Record<PoiSkipReason | "duplicate", number>;
  /** 위도·경도 열이 뒤바뀌어 바로잡은 줄 수(저장됨) */
  swapped: number;
  upserted: number;
  pages: number;
  /** 원천이 알려 준 전체 건수(모르면 null) */
  totalCount: number | null;
  /** 끝까지 못 읽었으면 그 이유 — page-cap(쪽 상한) · repeated(같은 쪽 반복) · time-budget(시간 상한) */
  stoppedBy: "page-cap" | "repeated" | "time-budget" | null;
  /** 첫 줄의 열 이름(최대 20) — 저장 0건일 때 열 이름이 맞는지 보는 단서 */
  columns: string[];
};

const PAGE_SIZE = 1000;
const MAX_PAGES = 40; // 학교 ~1.2만 줄 = 13쪽 · 역 ~1천 줄 = 1~2쪽
const PAGE_TIMEOUT_MS = 20_000;
/* 크론 함수 상한 300초 안에서 두 종류가 차례로 돈다 — 한 종류에 120초 */
const KIND_BUDGET_MS = 120_000;
const UPSERT_CHUNK = 500;

function blankCounts(): Omit<PoiIngestResult, "configured" | "reason" | "source"> {
  return {
    fetched: 0,
    skipped: 0,
    skippedBy: { "no-coord": 0, "out-of-range": 0, "no-name": 0, duplicate: 0 },
    swapped: 0,
    upserted: 0,
    pages: 0,
    totalCount: null,
    stoppedBy: null,
    columns: [],
  };
}

function emptyResult(reason: string, kind: PoiKind): PoiIngestResult {
  return { configured: false, reason, kind, ...blankCounts() };
}

/** 한 쪽 받기 — 시간 상한 · 일시 장애(네트워크 · 5xx · 429)는 한 번 더 */
async function fetchPoiPage(url: string): Promise<PoiPage> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
        cache: "no-store",
      });
      const text = await res.text();
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} ${text.replace(/\s+/g, " ").slice(0, 120)}`);
        if (res.status >= 500 || res.status === 429) {
          lastErr = err;
          continue;
        }
        throw err;
      }
      return parsePoiPayload(text);
    } catch (e) {
      lastErr = e;
      const transient = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError" || e instanceof TypeError);
      if (!transient) throw e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function ingestPoi(kind: PoiKind): Promise<PoiIngestResult> {
  const table: PoiTable = kind === "schools" ? "poi_schools" : "poi_stations";
  /* [1253 · 8] 빈 표가 처음 채워지면 "표 비었음" · 좌표별 캐시(태그 "poi")를 바로 비운다 — 아니면 화면에 최대 7일 늦게 보인다.
     이미 찬 표의 월 갱신은 비우지 않는다(이 태그는 그 캐시를 읽은 단지 화면 전부를 비운다 — 7일 수명에 맡긴다).
     도중에 실패해도(쪽 받기 실패 · upsert 실패) 앞서 저장한 줄이 있으면 비운다. */
  const wasEmpty = kindConfigured(kind) ? !(await tableHasRowsNow(table).catch(() => true)) : false;
  const progress = { upserted: 0 };
  try {
    return await ingestPoiPages(kind, progress);
  } finally {
    if (wasEmpty && progress.upserted > 0) revalidateTag("poi");
  }
}

async function ingestPoiPages(kind: PoiKind, progress: { upserted: number }): Promise<PoiIngestResult> {
  const sb = getServiceSupabase();
  const serviceKey = process.env.DATA_GO_KR_SERVICE_KEY?.trim();
  /* [1104] env 가 없으면 고정 요청주소 기본값(학교만 — lib/poi/parse.ts POI_DEFAULT_API_PATH).
     운영은 10-10 학교 활용신청을 마쳤는데 env 를 넣지 않아 9~11월 매회 "no-path" 였다. */
  const resolved = resolvePoiApiPath(
    kind,
    kind === "schools" ? process.env.POI_SCHOOLS_API_PATH : process.env.POI_STATIONS_API_PATH,
  );
  if (!sb) return emptyResult("no-db", kind);
  if (!serviceKey) return emptyResult("no-key", kind);
  if (!resolved) {
    // 역: 표준데이터(15013205)에 오픈API 요청주소가 없다 — 승인받은 역 위치 오픈API 주소를 env 로 등록해야 켜진다
    return emptyResult("no-path", kind);
  }
  const base = poiSourceBase(resolved.path);
  if (!base) return emptyResult("bad-path", kind);

  const table = kind === "schools" ? "poi_schools" : "poi_stations";
  const out: PoiIngestResult = { configured: true, source: base.flavor, pathFrom: resolved.from, kind, ...blankCounts() };
  const seen = new Set<string>();
  const startedAt = Date.now();
  let prevSig: string | null = null;

  for (let page = 1; ; page += 1) {
    if (Date.now() - startedAt > KIND_BUDGET_MS) {
      out.stoppedBy = "time-budget";
      break;
    }
    const url = poiPageUrl(base, serviceKey, page, PAGE_SIZE);
    let got: PoiPage;
    try {
      got = await fetchPoiPage(url);
    } catch (e) {
      /* 주소에 serviceKey 가 들어 있다 — 메시지에 주소를 싣지 않는다 */
      throw new Error(`${table} ${base.flavor} ${page}쪽 받기 실패: ${poiSourceErrorHint(kind, e instanceof Error ? e.message : String(e))}`);
    }
    // [1104] 활용신청 안 된 키(30 SERVICE_KEY_IS_NOT_REGISTERED)면 무엇을 신청해야 하는지 붙인다
    if (got.error) throw new Error(`${table} ${base.flavor} ${page}쪽: ${poiSourceErrorHint(kind, got.error)}`);
    out.pages = page;
    if (got.totalCount !== null) out.totalCount = got.totalCount;
    if (page === 1 && got.rows[0]) out.columns = Object.keys(got.rows[0]).slice(0, 20);
    out.fetched += got.rows.length;

    const batch: Array<Record<string, unknown>> = [];
    const now = new Date().toISOString();
    for (const r of got.rows) {
      const n = normalizePoiRow(kind, r);
      if (!n.ok) {
        out.skippedBy[n.reason] += 1;
        continue;
      }
      /* 같은 열쇠가 한 upsert 에 두 번 들어가면 Postgres 가 통째로 거절한다 — 먼저 온 줄만 */
      if (seen.has(n.record.source_key)) {
        out.skippedBy.duplicate += 1;
        continue;
      }
      seen.add(n.record.source_key);
      if (n.swapped) out.swapped += 1;
      batch.push({ ...n.record, updated_at: now });
    }
    for (let i = 0; i < batch.length; i += UPSERT_CHUNK) {
      const chunk = batch.slice(i, i + UPSERT_CHUNK);
      const { error } = await sb.from(table).upsert(chunk, { onConflict: "source_key" });
      if (error) {
        logger.error(`[poi] ${table} upsert 실패 (${page}쪽 ${i}~)`, error);
        throw new Error(`${table} upsert 실패(${page}쪽 · 앞서 ${out.upserted}건 저장): ${error.message}`);
      }
      out.upserted += chunk.length;
      progress.upserted = out.upserted;
    }

    const sig = rowSignature(got.rows[0]);
    const step = nextPageStep({
      page,
      perPage: PAGE_SIZE,
      got: got.rows.length,
      fetchedSoFar: out.fetched,
      totalCount: out.totalCount,
      maxPages: MAX_PAGES,
      firstRowSig: sig,
      prevFirstRowSig: prevSig,
    });
    prevSig = sig;
    if (step === "next") continue;
    if (step !== "done") out.stoppedBy = step;
    break;
  }

  out.skipped = Object.values(out.skippedBy).reduce((a, b) => a + b, 0);
  return out;
}

/** 크론 기록 한 줄 — 받은 수 · 뺀 수(이유별) · 저장 수 · 쪽 · 끊긴 이유 */
export function poiIngestSummary(r: PoiIngestResult): string {
  /* [1104] "no-path" 한 단어로는 무엇을 넣어야 하는지 알 수 없었다 — env 이름 · 데이터셋 번호까지 */
  if (!r.configured) return r.kind ? poiUnconfiguredMessage(r.kind, r.reason) : r.reason ?? "미구성";
  const by = r.skippedBy;
  const skippedDetail = r.skipped
    ? ` (좌표없음 ${by["no-coord"]} · 범위밖 ${by["out-of-range"]} · 이름없음 ${by["no-name"]} · 중복 ${by.duplicate})`
    : "";
  return [
    `원천=${r.source ?? "?"}${r.pathFrom === "default" ? "(기본 요청주소)" : ""}`,
    `조회=${r.fetched}${r.totalCount !== null ? `/${r.totalCount}` : ""}`,
    `제외=${r.skipped}${skippedDetail}`,
    `업서트=${r.upserted}`,
    `페이지=${r.pages}`,
    ...(r.swapped ? [`위경도뒤바뀜=${r.swapped}`] : []),
    ...(r.stoppedBy ? [`중단=${r.stoppedBy}`] : []),
    ...(r.fetched > 0 && r.upserted === 0 ? [`열=${r.columns.join(",")}`] : []),
  ].join(" ");
}
