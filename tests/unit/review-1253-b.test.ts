/* [1253 · B] 개선 묶음 B(8~16) — 단지 위치 카드 · 운영 경보 · 오늘의 신고가 · 보고서 비교 · 리디렉션 · AI 요약 자르기 ·
 * CI · 죽은 적재 6종 · Postgres 오류 2종.
 *
 * 잠그는 사실(항목 번호 = 1253 목록):
 *  8  학교 · 역 조회 — 설정(키 · 요청주소)이 없는 종류는 DB 를 묻지 않는다 · "표 비었나"와 좌표별 결과는 서버 간 캐시(태그 poi) ·
 *     단지 위치 카드는 못 읽었거나 0 인 겹을 숨기고 실패 문구를 적지 않는다.
 *  12 /news → /town/news(뉴스 목록) — /town 첫 화면이 아니라. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poiKindConfigured } from "@/lib/poi/parse";
import { areaLayerShown, composeAreaView, hasRetryablePart, type AreaResponse } from "@/lib/map/area-parts";
import { EXACT_REDIRECTS } from "@/lib/seo/redirect-map";

const read = (p: string) => readFileSync(p, "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/* ── 8 학교 · 역 ─────────────────────────────────────────────────────── */

test("8 설정 확인 — 키 + 쓸 수 있는 요청주소(학교는 기본값 · 역은 env 필수 · 형식 오류는 미설정)", () => {
  assert.equal(poiKindConfigured("schools", undefined, undefined), false, "키 없음");
  assert.equal(poiKindConfigured("schools", "  ", "tn_pubr_x_api"), false, "빈 키");
  assert.equal(poiKindConfigured("schools", "K", undefined), true, "학교는 고정 요청주소 기본값");
  assert.equal(poiKindConfigured("stations", "K", undefined), false, "역은 기본값이 없다");
  assert.equal(poiKindConfigured("stations", "K", "tn_pubr_public_station_api"), true);
  assert.equal(poiKindConfigured("stations", "K", "/api/15041335/v1/uddi:abc"), true);
  assert.equal(poiKindConfigured("stations", "K", "https://evil.example.com/x"), false, "허용 호스트 밖은 인제스트도 건너뛴다");
});

test("8 조회 — 설정 없는 종류는 DB 를 묻지 않는다 · 표 비었나 · 좌표별 결과는 7일 캐시(태그 poi) · 첫 적재 때만 비운다", () => {
  const store = code("lib/poi/store.ts");
  const fn = store.slice(store.indexOf("export async function getNearbyPoi"), store.indexOf("export async function poiStationsAvailable"));
  assert.ok(fn.length > 0);
  const iGate = fn.indexOf('const wantStations = kindConfigured("stations");');
  assert.ok(iGate > 0 && iGate < fn.indexOf("poiTableHasRows("), "설정 확인이 DB 확인보다 먼저");
  assert.match(fn, /if \(\(!wantSchools && !wantStations\) \|\| !getServiceSupabase\(\)\) return empty;/);
  assert.match(fn, /wantStations \? poiTableHasRows\("poi_stations"\) : false/);
  assert.match(fn, /if \(!hasSchools && !hasStations\) return empty;/);
  assert.match(fn, /return nearbyPoiCached\(lat, lng, hasSchools, hasStations\);/);
  assert.doesNotMatch(fn, /\.from\("poi_/, "공개 함수는 표를 직접 묻지 않는다(캐시 경유)");
  /* 캐시 수명은 단지 화면(7일) 이상 — scripts/check-isr-ttl. 태그 poi */
  for (const key of ["poi-table-has-rows-v1", "nearby-poi-v1"]) {
    assert.match(store, new RegExp(`unstable_cache\\(\\w+, \\["${key}"\\], \\{\\s*revalidate: 604_800,\\s*tags: \\["poi"\\],\\s*\\}\\)`), key);
  }
  assert.match(read("app/complex/[id]/page.tsx"), /export const revalidate = 604_800;/, "캐시 수명 = 단지 화면 수명");
  /* 비었거나 설정 없는 표는 좌표 조회에서도 빠진다 */
  assert.match(store, /withSchools \? rowsInBox\("poi_schools", "name, category, lat, lng", 300, box\) : Promise\.resolve<PoiRow\[\]>\(\[\]\)/);
  assert.match(store, /withStations \? rowsInBox\("poi_stations", "name, line, lat, lng", 120, box\) : Promise\.resolve<PoiRow\[\]>\(\[\]\)/);
  /* 첫 적재 때만 태그를 비운다(이미 찬 표의 월 갱신은 단지 화면 전부를 비우지 않는다) */
  const ingest = store.slice(store.indexOf("export async function ingestPoi"), store.indexOf("async function ingestPoiPages"));
  assert.match(ingest, /const wasEmpty = kindConfigured\(kind\) \? !\(await tableHasRowsNow\(table\)\.catch\(\(\) => true\)\) : false;/);
  assert.match(ingest, /finally \{\s*if \(wasEmpty && progress\.upserted > 0\) revalidateTag\("poi"\);/);
  assert.equal((store.match(/revalidateTag\(/g) ?? []).length, 1);
  assert.match(store, /out\.upserted \+= chunk\.length;\s*progress\.upserted = out\.upserted;/);
  /* 단지 화면이 쓰는 이름 · 모양 그대로 */
  assert.match(store, /export async function getNearbyPoi\(lat: number, lng: number\): Promise<NearbyPoi>/);
  assert.match(code("app/complex/[id]/ComplexNearbyPoi.tsx"), /poi = await getNearbyPoi\(lat, lng\);/);
});

test("8 위치 지도의 공공 역 — 설정 없음 · 빈 표면 요청마다 DB 를 묻지 않고 OpenStreetMap 길로", () => {
  const load = code("lib/map/area-load.ts");
  const fn = load.slice(load.indexOf("export async function loadAreaStations"), load.indexOf("export const loadAreaOsmCached"));
  const iGate = fn.indexOf('if (!(await poiStationsAvailable())) return { source: "osm" };');
  assert.ok(iGate > 0 && iGate < fn.indexOf('.from("poi_stations")'), "관문이 표 조회보다 먼저");
  const store = code("lib/poi/store.ts");
  assert.match(store, /export async function poiStationsAvailable\(\): Promise<boolean> \{\s*if \(!kindConfigured\("stations"\) \|\| !getServiceSupabase\(\)\) return false;\s*return poiTableHasRows\("poi_stations"\);/);
});

const C = { lat: 37.3943, lng: 126.9568 };
const resp = (over: Partial<AreaResponse>): AreaResponse => ({
  part: "main",
  center: C,
  radiusM: 1000,
  similar: [],
  stations: [],
  offices: [],
  stationSource: "public",
  pending: ["offices"],
  missing: [],
  ...over,
});

test("8 위치 카드 — 못 읽었거나 0 인 겹은 숨김 · 읽는 중은 보임 · 다시 불러오기는 우리 DB 실패만", () => {
  const loading = composeAreaView({ main: null, mainFailed: false, osm: null, osmFailed: false });
  assert.equal(areaLayerShown(loading, "stations", 1000), true, "읽는 중은 단추를 둔다(숫자 없음)");

  /* 운영 모양: 공공 역 표가 비어(stationSource osm) 역 · 관공서 모두 OpenStreetMap 에서 실패 */
  const emptyTable = resp({ stationSource: "osm", pending: ["stations", "offices"] });
  const osmDown = composeAreaView({ main: emptyTable, mainFailed: false, osm: null, osmFailed: true });
  assert.deepEqual(osmDown.status, { similar: "ok", stations: "failed", offices: "failed" });
  assert.equal(areaLayerShown(osmDown, "stations", 1000), false);
  assert.equal(areaLayerShown(osmDown, "offices", 1000), false);
  assert.equal(areaLayerShown(osmDown, "similar", 1000), false, "유사 단지 0 곳도 숨긴다");
  assert.equal(hasRetryablePart(osmDown), false, "OpenStreetMap 실패에는 다시 불러오기 없음");

  const withStation = resp({ stations: [{ name: "평촌역", line: "4호선", lat: C.lat, lng: C.lng, distanceM: 450 }] });
  const ok = composeAreaView({ main: withStation, mainFailed: false, osm: null, osmFailed: false });
  assert.equal(areaLayerShown(ok, "stations", 1000), true);
  assert.equal(areaLayerShown(ok, "stations", 300), false, "반경 밖이면 0 — 숨김");

  const dbDown = composeAreaView({ main: null, mainFailed: true, osm: null, osmFailed: false });
  assert.equal(hasRetryablePart(dbDown), true, "우리 DB 를 못 읽었으면 다시 불러오기");
  assert.equal(areaLayerShown(dbDown, "similar", 1000), false);

  const map = code("app/complex/[id]/ComplexAreaMap.tsx");
  assert.doesNotMatch(map, /불러오기 실패/);
  assert.doesNotMatch(map, /안 역 없음/);
  assert.match(map, /const shownLayers = \(Object\.keys\(LAYER_META\) as Layer\[\]\)\.filter\(\(k\) => areaLayerShown\(view, k, radius\)\);/);
  assert.match(map, /\{shownLayers\.length > 0 && \(\s*<div className="flex flex-wrap gap-1\.5 px-1">\s*\{shownLayers\.map\(/);
  assert.match(map, /const showRetry = hasRetryablePart\(view\);/);
});

/* ── 12 리디렉션 ─────────────────────────────────────────────────────── */

test("12 /news → /town/news(뉴스 목록) · 한 홉", () => {
  assert.equal(EXACT_REDIRECTS["/news"], "/town/news");
  assert.equal(EXACT_REDIRECTS["/town/news"], undefined, "도착지가 다시 넘기지 않는다");
});
