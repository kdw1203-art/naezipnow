/* [1253 · B] 개선 묶음 B(8~16) — 단지 위치 카드 · 운영 경보 · 오늘의 신고가 · 보고서 비교 · 리디렉션 · AI 요약 자르기 ·
 * CI · 죽은 적재 6종 · Postgres 오류 2종.
 *
 * 잠그는 사실(항목 번호 = 1253 목록):
 *  8  학교 · 역 조회 — 설정(키 · 요청주소)이 없는 종류는 DB 를 묻지 않는다 · "표 비었나"와 좌표별 결과는 서버 간 캐시(태그 poi) ·
 *     단지 위치 카드는 못 읽었거나 0 인 겹을 숨기고 실패 문구를 적지 않는다.
 *  12 /news → /town/news(뉴스 목록) — /town 첫 화면이 아니라.
 *  13 3줄 요약 자르기 — 문장 · 구절 경계 · 괄호 안 · 숫자 한가운데에서 끊지 않음 · 끝 구분자 · 줄 머리 글머리표 걷기. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poiKindConfigured } from "@/lib/poi/parse";
import { areaLayerShown, composeAreaView, hasRetryablePart, type AreaResponse } from "@/lib/map/area-parts";
import { EXACT_REDIRECTS } from "@/lib/seo/redirect-map";
import { clipSummaryLine } from "@/lib/format/summary-clip";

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

/* ── 13 3줄 요약 자르기 ──────────────────────────────────────────────── */

const PRICE_LINE =
  "· 서울 강남구 래미안대치팰리스 84.97㎡(전용 26평) — 25.00억 신고 (직전 3년 최고 3.10억 대비 +5.0%, 비교 표본 12건) → 지역 시세: naezipnow.com/region/11680";

test("13 신고가 줄 — 괄호 · 숫자 한가운데서 끊지 않는다 · 줄 머리 '·' 를 걷는다", () => {
  const out = clipSummaryLine(PRICE_LINE, 55);
  assert.equal(out, "서울 강남구 래미안대치팰리스 84.97㎡(전용 26평) — 25.00억 신고…");
  assert.doesNotMatch(out, /직전 3년 최고 3$/);
  assert.equal(clipSummaryLine("· 서울 · ", 55), "서울", "끝 구분자 · 머리 글머리표");
  assert.equal(clipSummaryLine("짧은 줄 —", 55), "짧은 줄");
  assert.equal(
    clipSummaryLine("12월 6일 국토교통부 실거래 신고분에서 이전 최고가를 넘긴 계약 5건이 확인됐습니다.", 55),
    "12월 6일 국토교통부 실거래 신고분에서 이전 최고가를 넘긴 계약 5건이 확인됐습니다.",
    "한도 안이면 그대로",
  );
});

test("13 경계 고르기 — 문장 끝 > 구절(· — , 괄호 앞) > 낱말 · 금액('3억 5,000만')은 가르지 않는다", () => {
  assert.equal(clipSummaryLine("첫 문장은 충분히 길게 써서 기준을 넘깁니다. 둘째 문장은 한도를 넘어 계속 이어집니다 아주 길게", 40), "첫 문장은 충분히 길게 써서 기준을 넘깁니다.");
  assert.equal(clipSummaryLine("서울 · 경기 · 인천 · 부산 · 대구 · 광주 · 대전 · 울산", 20), "서울 · 경기 · 인천 · 부산…");
  assert.equal(clipSummaryLine("강남구 대치동 아파트값이 한 달 만에 3억 5,000만원 올라 역대 최고치를 다시 썼다", 30), "강남구 대치동 아파트값이 한 달 만에…");
  assert.equal(clipSummaryLine("(괄호로 시작하는 아주 긴 설명이 한도를 넘어서 계속 이어지는 문장이고 숫자 3.14159 도 있다)", 30).startsWith("("), false);
});

test("13 성질 — 어떤 한도에서도 괄호가 열린 채 끝나지 않고 · 숫자 조각으로 끝나지 않고 · 구분자로 끝나지 않는다", () => {
  const samples = [
    PRICE_LINE,
    "· 경기 성남분당구 파크뷰 84.97㎡(전용 26평) — 18.50억 신고 (2025.01 이후 최고 17.20억 대비 +7.6%, 비교 표본 31건)",
    "강남 3구 거래량 1,234건 · 전월 대비 +12.5% · 평균 18억 7,500만원(전용 84㎡) — 상승 지속, 그러나 금리 3.25% 부담",
    "기준: 같은 단지·비슷한 면적(±2㎡)의 앞선 신고가와 비교했습니다(최대 3년). 비교 표본이 10건 이상인 경우만 담았습니다.",
  ];
  for (const s of samples) {
    const plain = s.replace(/^[\s·]+/, "");
    for (let max = 12; max <= 90; max += 1) {
      const out = clipSummaryLine(s, max);
      const body = out.replace(/…$/, "");
      assert.ok(body.length > 0, `${max}: 빈 줄`);
      assert.ok(body.length <= max, `${max}: 한도 넘김 "${out}"`);
      assert.ok(plain.startsWith(body), `${max}: 원문 앞부분이 아니다 "${out}"`);
      const opens = (body.match(/[(（[]/g) ?? []).length;
      const closes = (body.match(/[)）\]]/g) ?? []).length;
      assert.equal(opens, closes, `${max}: 괄호가 열린 채 "${out}"`);
      assert.doesNotMatch(body, /[\s·•,:—–\-→(]$/, `${max}: 구분자로 끝남 "${out}"`);
      if (out.endsWith("…")) {
        const next = plain.slice(body.length);
        assert.ok(!(/\d$/.test(body) && /^[\d.,]/.test(next)), `${max}: 숫자 한가운데 "${out}"`);
        assert.ok(!(/\d[조억]$/.test(body) && /^\s?\d/.test(next)), `${max}: 금액 한가운데 "${out}"`);
      }
    }
  }
});

test("13 뉴스 상세 3줄 요약이 이 함수를 쓴다(55자 기계 자르기 없음)", () => {
  const page = code("app/town/news/[id]/page.tsx");
  assert.match(page, /\.map\(\(t\) => clipSummaryLine\(t, 55\)\)\s*\.filter\(Boolean\)\s*\.slice\(0, 3\)/);
  assert.doesNotMatch(page, /t\.slice\(0, 55\)/);
});
