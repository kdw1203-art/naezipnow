/* [1253 · B] 개선 묶음 B(8~16) — 단지 위치 카드 · 운영 경보 · 오늘의 신고가 · 보고서 비교 · 리디렉션 · AI 요약 자르기 ·
 * CI · 죽은 적재 6종 · Postgres 오류 2종.
 *
 * 잠그는 사실(항목 번호 = 1253 목록):
 *  8  학교 · 역 조회 — 설정(키 · 요청주소)이 없는 종류는 DB 를 묻지 않는다 · "표 비었나"와 좌표별 결과는 서버 간 캐시(태그 poi) ·
 *     단지 위치 카드는 못 읽었거나 0 인 겹을 숨기고 실패 문구를 적지 않는다.
 *  9  운영 경보 피드 — 인증된 피드(/api/cron/ops-alert-feed)가 커서 뒤 새 경보 · 울리는 경보 · 메일이 끊긴 뒤 쌓인 심각 경보를 주고,
 *     scripts/ops-alert-issue.mjs 가 `ops-alert` 이슈 하나에 새 경보마다 댓글을 단다. 공개 저장소라 글을 가린다.
 *  10 오늘의 신고가 — 지난 14일 글에 실은 거래(고정 열쇠 · 예전 글은 본문 줄)는 다시 고르지 않는다.
 *  11 월간 리포트 — 집계 지역이 적은 달은 "일부 지역"(색 · 해 최대 · 전월 비교에서 뺀다) · 채우지 않는다.
 *  12 /news → /town/news(뉴스 목록) — /town 첫 화면이 아니라.
 *  13 3줄 요약 자르기 — 문장 · 구절 경계 · 괄호 안 · 숫자 한가운데에서 끊지 않음 · 끝 구분자 · 줄 머리 글머리표 걷기.
 *  14 CI — 링크 점검이 본문 읽기 시간 초과로 죽지 않음 · 자동 이슈 정리 절차(실행 안 함) · 워크플로 변경은 docs/patches 패치 파일.
 *  15 죽은 적재 6종 — 활용신청 전(관리비 · 비아파트)은 일정에서 뺌 · 키 없는 철도 · 네이버 관심도는 로그 없이 조용히 ·
 *     다이제스트 메일 차단기(계정 실패면 이번 실행 메일만 끔) · 브리프 관리비 칸은 자료 있을 때만 · 지도 지표 은퇴 표시.
 *  16 Postgres 오류 2종 — date 열(period)에 yyyymm 을 넣던 지역 월간 리포트 · cache_key 충돌 기준 없는 public_data_cache upsert. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poiKindConfigured } from "@/lib/poi/parse";
import { areaLayerShown, composeAreaView, hasRetryablePart, type AreaResponse } from "@/lib/map/area-parts";
import { EXACT_REDIRECTS } from "@/lib/seo/redirect-map";
import { clipSummaryLine } from "@/lib/format/summary-clip";
import { comparableCoverage, partialCoverageYms } from "@/lib/reports/coverage";
import { buildYearHeat } from "@/lib/reports/year-heat";
import { monthDateToYm, ymToMonthDate } from "@/lib/format/ym";
import { foldHealthAlerts } from "@/lib/admin/health-alerts-fold";
import {
  activeAlerts,
  clampInt,
  countByCheck,
  maxAlertId,
  newAlertsSince,
  parseMinSeverity,
  redactAlertText,
  undeliveredCriticals,
} from "@/lib/ops/alert-feed";
import {
  COMMENT_CAP,
  alertComment,
  cursorOf,
  feedDays,
  issueBody,
  markerLine,
  mdSafe,
  parseMarker,
  planRun,
} from "../../scripts/ops-alert-issue.mjs";
import { auditMarkdown, fixKind, summarizeAudit } from "../../scripts/audit-summary.mjs";
import { existsSync } from "node:fs";
import { createMailBreaker, isMailAccountFailure } from "@/lib/digest/mail-breaker";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  collectShownPriceHighs,
  priceHighCopy,
  priceHighDealKey,
  priceHighRecentExternalKeys,
  priceHighShownBefore,
  PRICE_HIGH_SHOWN_LOOKBACK_DAYS,
  type PriceHighRow,
} from "@/lib/market/price-record-copy";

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
    assert.match(store, new RegExp(`unstable_cache\\(\\w+, \\["${key}"\\], \\{\\s*revalidate: 2_592_000,\\s*tags: \\["poi"\\],\\s*\\}\\)`), key);
  }
  assert.match(read("app/complex/[id]/page.tsx"), /export const revalidate = 2_592_000;/, "캐시 수명 = 단지 화면 수명");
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

/* ── 10 오늘의 신고가 되풀이 ─────────────────────────────────────────── */

const H1: PriceHighRow = { complex_name: "가락삼익맨숀", region_name: "서울 송파구", area: 85, deal_amount_krw: 2_730_000_000, prior_max: 2_610_000_000, prior_n: 31, contract_ym: "202611", contract_day: 28 };
const H2: PriceHighRow = { complex_name: "강남데시앙포레", region_name: "서울 강남구", area: 85, deal_amount_krw: 2_550_000_000, prior_max: 2_450_000_000, prior_n: 14, contract_ym: "202611", contract_day: 27 };

test("10 거래 열쇠 — 같은 거래는 같은 열쇠 · 금액 · 날 · 면적이 다르면 다른 열쇠", () => {
  assert.equal(priceHighDealKey(H1), priceHighDealKey({ ...H1, prior_max: 1, prior_n: 99 }), "비교 값은 열쇠에 없다");
  assert.notEqual(priceHighDealKey(H1), priceHighDealKey({ ...H1, deal_amount_krw: 2_740_000_000 }));
  assert.notEqual(priceHighDealKey(H1), priceHighDealKey({ ...H1, contract_day: 29 }));
  assert.notEqual(priceHighDealKey(H1), priceHighDealKey({ ...H1, area: 84 }));
  assert.equal(priceHighDealKey({ ...H1, contract_day: null }), "서울 송파구|가락삼익맨숀|85|202611||2730000000");
});

test("10 지난 글 열쇠 — 어제부터 14일(KST 날짜)", () => {
  const kst = new Date(Date.UTC(2026, 11, 7, 10)); // KST 로 옮긴 시각(12-07)
  const keys = priceHighRecentExternalKeys(kst);
  assert.equal(keys.length, PRICE_HIGH_SHOWN_LOOKBACK_DAYS);
  assert.equal(keys[0], "price-high:20261206");
  assert.equal(keys[13], "price-high:20261123");
  assert.ok(!keys.includes("price-high:20261207"), "오늘 글은 멱등 확인이 따로 본다");
});

test("10 지난 글에 실은 거래 — 새 글(deal_keys) · 예전 글(본문 줄 머리 + 금액) 둘 다 알아본다", () => {
  const legacy = priceHighCopy({ dateLabel: "12월 6일", items: [H1], windows: ["직전 3년"] }).content;
  const fromLegacy = collectShownPriceHighs([{ content: legacy, automation_meta: { source: "price-record-watch", summary_v: "2" } }]);
  assert.equal(fromLegacy.keys.size, 0);
  assert.equal(priceHighShownBefore(H1, fromLegacy), true, "예전 글 본문 줄로");
  assert.equal(priceHighShownBefore({ ...H1, deal_amount_krw: 2_800_000_000 }, fromLegacy), false, "같은 단지라도 더 높은 새 거래는 싣는다");
  assert.equal(priceHighShownBefore(H2, fromLegacy), false);

  const fresh = collectShownPriceHighs([{ content: null, automation_meta: { deal_keys: [priceHighDealKey(H2), 7, ""] } }, { content: "", automation_meta: null }]);
  assert.equal(fresh.keys.size, 1);
  assert.equal(priceHighShownBefore(H2, fresh), true);
  assert.equal(priceHighShownBefore(H1, fresh), false);
  /* 줄 머리는 글을 만드는 함수와 같은 꼴이다 */
  assert.ok(legacy.split("\n").some((l) => l.startsWith("· 서울 송파구 가락삼익맨숀 85㎡(전용 26평) — 27.3억 신고 ")));
});

test("10 발행부 — 멱등 확인을 탐지 전에 · 지난 14일 글을 읽어 skip · 실은 거래 열쇠를 남긴다", () => {
  const w = code("lib/market/price-record-watch.ts");
  const iExisting = w.indexOf('.eq("external_key", externalKey)');
  const iRecent = w.indexOf('.in("external_key", recentKeys)');
  const iDetect = w.indexOf("detectNewPriceHighs({");
  assert.ok(iExisting > 0 && iExisting < iRecent && iRecent < iDetect, "오늘 글 확인 → 지난 글 → 탐지");
  assert.match(w, /\.select\("content, automation_meta"\)\s*\.in\("external_key", recentKeys\)\s*\.limit\(recentKeys\.length\)/);
  assert.match(w, /const wasShown = \(g: FreshGroup\) => priceHighShownBefore\(g, shown\);/);
  assert.match(w, /deal_keys: items\.map\(priceHighDealKey\),/);
  const ph = code("lib/market/price-highs.ts");
  assert.match(ph, /return \(skip \? groups\.filter\(\(g\) => !skip\(g\)\) : groups\)\.slice\(0, FRESH_CANDIDATE_CAP\);/, "상한을 세기 전에 뺀다");
  assert.match(ph, /const candidates = await readFreshGroups\(sb, opts\.hours, now, opts\.skip\);/);
});

/* ── 11 월간 리포트 "일부 지역" ──────────────────────────────────────── */

/** 운영 모양 — 2024-10 ~ 2025-07 16곳 · 2025-08 부터 250곳 안팎 · 2026-11 신고 중 */
function prodLikeMonths() {
  const out: Array<{ ym: string; regionCount: number; txCount: number; updatedAt: null }> = [];
  for (let y = 2024, m = 10; y < 2026 || (y === 2026 && m <= 11); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    const ym = `${y}${String(m).padStart(2, "0")}`;
    const few = ym <= "202507";
    out.push({ ym, regionCount: ym === "202611" ? 32 : few ? 16 : 250, txCount: ym === "202611" ? 400 : few ? 2_500 : 30_000 + m * 100, updatedAt: null });
  }
  return out.reverse();
}

test("11 일부 지역 — 지난 달 가운데 최대 집계 지역의 절반 미만 · 신고 중인 달은 넣지 않는다", () => {
  const months = prodLikeMonths();
  const open = (ym: string) => ym >= "202611";
  const partial = partialCoverageYms(months, open);
  assert.equal(partial.size, 10, "2024-10 ~ 2025-07");
  assert.ok(partial.has("202410") && partial.has("202507"));
  assert.ok(!partial.has("202508"));
  assert.ok(!partial.has("202611"), "신고 중(32곳)은 '신고 중'으로 따로");
  assert.equal(partialCoverageYms([], open).size, 0);
  assert.equal(partialCoverageYms([{ ym: "202601", regionCount: 218 }, { ym: "202603", regionCount: 252 }], () => false).size, 0, "218 대 252 는 같은 범위");
});

test("11 전월 비교 — 공통 지역이 큰 쪽 집계 지역의 절반 이상일 때만", () => {
  assert.equal(comparableCoverage(16, 250, 16), false, "2025-08 대 07 — 공통 16곳으로 '전월 대비'를 내세우지 않는다");
  assert.equal(comparableCoverage(217, 252, 218), true);
  assert.equal(comparableCoverage(0, 0, 0), false);
});

test("11 달력 — 일부 지역 달은 색 없음(-1 · partial) · 그 해 최대에서 빠짐 · 3번째 인자 없으면 예전 그대로", () => {
  const months = prodLikeMonths();
  const open = (ym: string) => ym >= "202611";
  const partial = partialCoverageYms(months, open);
  const ys = buildYearHeat(months, open, partial);
  const y25 = ys.find((y) => y.year === "2025")!;
  assert.equal(y25.partialMonths, 7);
  assert.deepEqual(y25.cells.slice(0, 7).map((c) => [c!.level, c!.partial]), Array.from({ length: 7 }, () => [-1, true]));
  assert.equal(y25.cells[7]!.partial, undefined);
  assert.ok(y25.cells[7]!.level >= 3, "8월은 8~12월 안에서 견준다 — 1~7월 대비 '급증'이 아니다");
  assert.equal(ys.find((y) => y.year === "2024")!.partialMonths, 3);
  const y26 = ys.find((y) => y.year === "2026")!;
  assert.equal(y26.partialMonths, 0);
  assert.equal(y26.cells[10]!.level, -1);
  assert.equal(y26.cells[10]!.partial, undefined, "신고 중은 일부 지역이 아니다");
  /* 예전 호출(2개 인자)은 그대로 — 8월이 그 해 최대에 견줘진다 */
  const legacy = buildYearHeat(months, open).find((y) => y.year === "2025")!;
  assert.equal(legacy.cells[0]!.level, 0);
  assert.equal(legacy.partialMonths, 0);
});

test("11 화면 — 목록 달력은 일부 지역 집합을 넘기고 · 상세는 비교를 거르고 꼬리표를 단다 · 달 목록 캐시는 7일", () => {
  const index = code("app/reports/(index)/page.tsx");
  assert.match(index, /const heat = buildYearHeat\(months, isOpenYm, partialCoverageYms\(months, isOpenYm\)\);/);
  assert.match(index, /<ReportsYearHeatmap years=\{heat\} \/>/);
  const heat = code("app/reports/(index)/ReportsYearHeatmap.tsx");
  assert.match(heat, /const tag = c\.partial \? "일부 지역" : open \? "신고 중" : null;/);
  assert.match(heat, /일부 지역 \$\{y\.partialMonths\}개월 포함/);
  const detail = code("app/reports/[ym]/page.tsx");
  assert.match(detail, /if \(compare && prev && !comparableCoverage\(compare\.regionCount, report\.regionCount, prev\.regionCount\)\) compare = null;/);
  assert.match(detail, /partial = partialCoverageYms\(months, \(m\) => !reportingClosed\(m, now\)\)\.has\(report\.ym\);/);
  assert.match(detail, /export const revalidate = 604_800;/);
  assert.match(code("lib/reports/monthly.ts"), /export const listReportMonthsCached = unstable_cache\(listReportMonths, \["report-months-v1"\], \{ revalidate: 604_800 \}\);/);
});

/* ── 16 Postgres 오류 ────────────────────────────────────────────────── */

test("16 달 ↔ date 열 — '202611' → '2026-11-01' · 되돌림 · 이상한 값은 보내지 않는다", () => {
  assert.equal(ymToMonthDate("202611"), "2026-11-01");
  assert.equal(ymToMonthDate("202613"), null);
  assert.equal(ymToMonthDate("2026-11"), null);
  assert.equal(monthDateToYm("2026-11-01"), "202611");
  assert.equal(monthDateToYm("2026-11-01T00:00:00+00:00"), "202611");
  assert.equal(monthDateToYm(null), "");
});

test("16 지역 월간 리포트 — market_region_series.period(date)에 yyyymm 을 넣지 않는다", () => {
  const src = code("lib/region/monthly-report.ts");
  assert.doesNotMatch(src, /\.in\("period", yms\)/);
  assert.doesNotMatch(src, /\.in\("period", \[ym, pym\]\)/);
  assert.match(src, /const periods = yms\.map\(ymToMonthDate\)\.filter\(\(p\): p is string => p !== null\);/);
  assert.match(src, /\.in\("period", periods\)/);
  assert.match(src, /\.in\("period", \[ym, pym\]\.map\(ymToMonthDate\)\.filter\(\(p\): p is string => p !== null\)\)/);
  assert.match(src, /rows\.find\(\(r\) => monthDateToYm\(r\.period\) === ym\)/);
  assert.match(src, /have\.add\(monthDateToYm\(r\.period\)\)/);
});

function tsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) tsFiles(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

test("16 public_data_cache upsert — 전부 cache_key 를 충돌 기준으로(없으면 기본 키 id 로 늘 INSERT → cache_key 유일 위반)", () => {
  const bad: string[] = [];
  let seen = 0;
  for (const f of [...tsFiles("lib"), ...tsFiles("app")]) {
    const src = read(f);
    let i = src.indexOf('from("public_data_cache")');
    while (i >= 0) {
      const tail = src.slice(i, i + 700);
      if (/^from\("public_data_cache"\)\s*\.upsert\(/.test(tail)) {
        seen += 1;
        if (!/onConflict: "cache_key"/.test(tail)) bad.push(f);
      }
      if (/^from\("public_data_cache"\)\s*\.insert\(/.test(tail)) bad.push(`${f} (insert)`);
      i = src.indexOf('from("public_data_cache")', i + 1);
    }
  }
  assert.ok(seen >= 6, `upsert 자리를 못 찾음(${seen})`);
  assert.deepEqual(bad, []);
});

/* ── 9 운영 경보 피드 ─────────────────────────────────────────────────── */

test("9 가리기 — 열쇠 · 토큰 · JWT · 비밀 쿼리 · 메일 · IP · 프로젝트 주소 · 서명 꼬리 · 무작위 덩어리. 경로 · 한글은 둔다", () => {
  /* 진짜 열쇠 꼴을 소스에 적지 않는다(scripts/check-secret-markers) — 실행 중에 만든다 */
  const randomTok = "Ab3xY9".repeat(7);
  const hex = "0123456789abcdef".repeat(3);
  const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJyb2xlIjoic2VydmljZSJ9", "c2lnbmF0dXJlLXZhbHVl"].join(".");
  const raw =
    `#sig:ingest:molit:error_unrecovered 국토부 수집 실패 — https://apis.data.go.kr/x?serviceKey=${randomTok}&pageNo=1 ` +
    `Authorization: Bearer ${randomTok} jwt=${jwt} owner@example.com 10.0.12.34 ` +
    `abcdefghijklmnopqrst.supabase.co api_key=sk-${randomTok} hash ${hex} 경로 /api/cron/molit-transactions-ingest-previous-month`;
  const out = redactAlertText(raw, 1000);
  for (const leak of [randomTok, jwt, "owner@example.com", "10.0.12.34", "abcdefghijklmnopqrst", hex, "#sig:"]) {
    assert.ok(!out.includes(leak), `새어 나감: ${leak} → ${out}`);
  }
  assert.match(out, /serviceKey=\*\*\*/);
  assert.match(out, /Bearer \*\*\*/);
  assert.match(out, /\*\*\*\.supabase\.co/);
  assert.match(out, /^국토부 수집 실패/, "서명 꼬리를 걷고 본문은 남긴다");
  assert.match(out, /\/api\/cron\/molit-transactions-ingest-previous-month/, "긴 경로는 무작위가 아니다");
  assert.equal(redactAlertText("가".repeat(500)).length, 300);
  assert.match(redactAlertText("가".repeat(500)), /…$/);
  assert.equal(redactAlertText(null), "");
});

const alertRows = [
  { id: 107, checked_at: "2026-12-07T01:00:00Z", check_name: "ops.ingest", severity: "ok", detail: "#sig:ingest:molit:recovered 회복" },
  { id: 106, checked_at: "2026-12-07T00:30:00Z", check_name: "ops.ingest", severity: "critical", detail: "#sig:ingest:kosis:error_unrecovered kosis 실패 owner@example.com" },
  { id: 105, checked_at: "2026-12-06T23:00:00Z", check_name: "rail", severity: "warn", detail: "KRIC_SERVICE_KEY 미설정" },
  { id: 104, checked_at: "2026-12-06T22:00:00Z", check_name: "ops.ingest", severity: "critical", detail: "#sig:ingest:molit:error_unrecovered molit 실패" },
  { id: 90, checked_at: "2026-11-17T20:00:00Z", check_name: "site:home", severity: "critical", detail: "home 503" },
];

test("9 새 경보 — 커서 뒤 · 심각도 하한 · 회복(ok) 줄 제외 · 오래된 것부터 · 가린 글", () => {
  assert.equal(maxAlertId(alertRows), 107, "커서는 ok 줄까지 — 다음 회차에 다시 보지 않게");
  assert.equal(maxAlertId([]), null);
  const crit = newAlertsSince(alertRows, 100, "critical");
  assert.deepEqual(crit.map((a) => a.id), [104, 106]);
  assert.ok(!crit[1].detail.includes("owner@example.com"));
  assert.ok(!crit[1].detail.includes("#sig"));
  assert.deepEqual(newAlertsSince(alertRows, 100, "warn").map((a) => a.id), [104, 105, 106]);
  assert.deepEqual(newAlertsSince(alertRows, 107, "warn"), []);
  assert.deepEqual(countByCheck([{ check: "a" }, { check: "b" }, { check: "b" }]), [{ check: "b", count: 2 }, { check: "a", count: 1 }]);
});

test("9 울리는 경보 · 닿지 않은 심각 경보 — 접기 결과에서 회복된 것은 빼고 · 마지막 메일 뒤만 센다", () => {
  const folded = foldHealthAlerts(alertRows, new Date("2026-12-07T01:30:00Z"), 50);
  const active = activeAlerts(folded, "critical");
  assert.ok(active.every((a) => a.severity === "critical"));
  assert.ok(active.some((a) => a.detail.startsWith("kosis 실패")), "kosis 는 아직 울린다");
  assert.ok(!active.some((a) => a.detail.startsWith("molit 실패")), "molit 은 뒤따른 회복 기록으로 닫혔다");
  assert.ok(activeAlerts(folded, "warn").some((a) => a.severity === "warn"));
  const u = undeliveredCriticals(alertRows, "2026-11-17T23:05:00Z");
  assert.equal(u.count, 2);
  assert.deepEqual(u.checks, [{ check: "ops.ingest", count: 2 }]);
  assert.equal(undeliveredCriticals(alertRows, null).count, 3, "메일 기록이 없으면 창 안 심각 경보 전부");
  assert.equal(parseMinSeverity("warn"), "warn");
  assert.equal(parseMinSeverity("ok"), "critical");
  assert.equal(parseMinSeverity(null), "critical");
  assert.equal(clampInt("abc", 2, 1, 30), 2);
  assert.equal(clampInt("99", 2, 1, 30), 30);
  assert.equal(clampInt(null, 0, 0, 10), 0);
  assert.equal(clampInt("7.9", 2, 1, 30), 7);
});

test("9 피드 라우트 — 크론 인증(Bearer CRON_SECRET) · service_role RPC 두 개 · ops 스키마 REST 안 씀 · 커서는 뒤로 가지 않음", () => {
  const src = code("app/api/cron/ops-alert-feed/route.ts");
  assert.match(src, /if \(!\(await authorizeCron\(req\)\)\) \{\s*return NextResponse\.json\(\{ error: "권한이 필요합니다\." \}, \{ status: 403 \}\);/);
  assert.match(src, /sb\.rpc\("admin_recent_health_alerts", \{ p_days: days, p_limit: 2000 \}\)/);
  assert.match(src, /sb\.rpc\("admin_last_alert_email"\)/);
  assert.doesNotMatch(src, /\.schema\("ops"\)/);
  assert.match(src, /lastId: Math\.max\(after, maxAlertId\(rows\) \?\? 0\)/);
  assert.match(src, /export const dynamic = "force-dynamic";/);
  assert.match(src, /export async function GET\(req: Request\)/);
});

test("9 이슈 스크립트 — 표식 · 창 · 마크다운 무해화(멘션 · 이슈 참조 · 표 칸)", () => {
  const at = "2026-12-07T01:00:00.000Z";
  assert.deepEqual(parseMarker(`본문\n${markerLine(321, at)}`), { lastId: 321, at });
  assert.deepEqual(parseMarker("<!-- ops-alert:last-id=5 -->"), { lastId: 5, at: null });
  assert.equal(parseMarker("표식 없음"), null);
  assert.equal(feedDays(null, new Date(at)), 2);
  assert.equal(feedDays("2026-12-06T23:00:00Z", new Date(at)), 2);
  assert.equal(feedDays("2026-11-01T00:00:00Z", new Date(at)), 14);
  const safe = mdSafe("@owner 님 #12 확인 | `rm` <b>");
  assert.doesNotMatch(safe, /@owner/);
  assert.doesNotMatch(safe, /#12/);
  assert.match(safe, /\\\|/);
  assert.doesNotMatch(safe, /[`<]/);
  const c = alertComment({ id: 4567, at, check: "ops.ingest", severity: "critical", detail: "molit 실패 #3 @x" });
  assert.doesNotMatch(c, /#\d/, "경보 번호 · 본문 숫자가 이슈 참조가 되지 않는다");
  assert.match(c, /^\*\*심각\*\* · `ops\.ingest` · 12-07 10:00 KST/);
});

const feedOf = (over: Record<string, unknown> = {}) => ({
  ok: true,
  now: "2026-12-07T02:00:00.000Z",
  days: 2,
  lastId: 200,
  lastEmailAt: "2026-11-17T14:05:00Z",
  emailConfigured: true,
  newAlertsTotal: 0,
  newAlerts: [] as Array<Record<string, unknown>>,
  newByCheck: [] as Array<{ check: string; count: number }>,
  activeTotal: 0,
  active: [] as Array<Record<string, unknown>>,
  ...over,
});
const alertN = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: 150 + i, at: "2026-12-07T01:00:00Z", check: "ops.ingest", severity: "critical", detail: `실패 ${i}` }));

test("9 이슈 계획 — 열린 이슈: 새 경보마다 댓글(상한 + 외 N건) · 본문 표식 갱신 · 여럿이면 새 것만 남김", () => {
  const open = { number: 9, state: "open", body: `x\n${markerLine(149, "2026-12-07T01:00:00Z")}` };
  const older = { number: 7, state: "open", body: markerLine(100, "2026-12-01T00:00:00Z") };
  const pr = { number: 8, state: "open", body: "", pull_request: {} };
  const plan = planRun([pr, open, older], feedOf({ newAlertsTotal: 13, newAlerts: alertN(13), newByCheck: [{ check: "ops.ingest", count: 13 }] }));
  assert.equal(plan.action, "update");
  assert.equal(plan.open.number, 9);
  assert.deepEqual(plan.extraOpen.map((i: { number: number }) => i.number), [7]);
  assert.equal(plan.comments.length, COMMENT_CAP + 1);
  assert.match(plan.comments[COMMENT_CAP], /^외 3건 더/);
  assert.deepEqual(parseMarker(plan.body), { lastId: 200, at: "2026-12-07T02:00:00.000Z" });
  assert.deepEqual(cursorOf([pr, open, older]), { lastId: 149, at: "2026-12-07T01:00:00Z" });
  /* 표식을 지운 열린 이슈 — 댓글 없이 커서만 다시 잡는다 */
  const bare = planRun([{ number: 9, state: "open", body: "손으로 고침" }], feedOf({ newAlertsTotal: 5, newAlerts: alertN(5) }));
  assert.equal(bare.comments.length, 0);
  assert.ok(parseMarker(bare.body));
});

test("9 이슈 계획 — 첫 이슈는 닿지 않은 심각 경보 요약(댓글 없음) · 닫은 뒤에는 새 경보가 있을 때만 연다", () => {
  const first = planRun([], feedOf({ undelivered: { count: 89, checks: [{ check: "ops.ingest", count: 60 }, { check: "site:home", count: 29 }] } }));
  assert.equal(first.action, "create");
  assert.equal(first.comments.length, 0);
  assert.match(first.body, /아무에게도 닿지 않은 심각 경보 — 11-17 23:05 KST 마지막 경보 메일 뒤 89건/);
  assert.equal(planRun([], feedOf()).action, "none", "알릴 것이 없으면 열지 않는다");
  const closed = { number: 9, state: "closed", body: markerLine(150, "2026-12-06T00:00:00Z") };
  assert.equal(planRun([closed], feedOf()).action, "none", "닫은 뒤 새 경보가 없으면 다시 열지 않는다");
  const again = planRun([closed], feedOf({ newAlertsTotal: 12, newAlerts: alertN(12), newByCheck: [{ check: "ops.ingest", count: 12 }] }));
  assert.equal(again.action, "create");
  assert.match(again.body, /지난 이슈를 닫은 뒤 온 경보 \(12건\)/);
  assert.match(again.body, /외 2건/);
  assert.ok(issueBody(feedOf({ emailConfigured: false })).includes("메일 발송 미설정"));
});

/* 워크플로는 따로 적용될 수 있다(docs/patches/1253-ops-alert-workflow.patch) — 파일이 있을 때만 본다 */
test("9 워크플로(있을 때) — 매시간 · issues: write · 스크립트 호출 · 고정 러너", { skip: !existsSync(".github/workflows/ops-alert.yml") }, () => {
  const wf = read(".github/workflows/ops-alert.yml");
  assert.match(wf, /cron: "\d+ \* \* \* \*"/);
  assert.match(wf, /issues: write/);
  assert.match(wf, /node scripts\/ops-alert-issue\.mjs/);
  assert.match(wf, /CRON_SECRET: \$\{\{ secrets\.CRON_SECRET \}\}/);
  assert.match(wf, /runs-on: ubuntu-24\.04/);
});

/* ── 14 CI ───────────────────────────────────────────────────────────── */

test("14 링크 점검 — 본문 읽기 시간 초과를 잡는다(uncaught TimeoutError 로 배포 실패 금지) · 상태만 보는 요청은 본문을 닫는다", () => {
  const src = read("scripts/check-links.mjs");
  assert.doesNotMatch(src, /html: await res\.text\(\)/, "시드 본문을 맨손으로 읽지 않는다");
  assert.match(src, /async function readBody\(path, res\) \{\s*try \{\s*return await res\.text\(\);\s*\} catch \(err\) \{/);
  assert.match(src, /const html = await readBody\(s, res\);\s*if \(html === null\) \{ recordNoResponse\(s, '\(seed\)'\);/);
  assert.match(src, /const code = res \? res\.status : 0;\s*discardBody\(res\);/);
});

test("14 자동 이슈 정리 — 실행하지 않은 절차 문서(정확한 검색 · 묶음 이슈 · ops-alert 제외)", () => {
  const doc = read("docs/ops/1253-stale-issues.md");
  assert.match(doc, /is:issue is:open author:app\/github-actions created:<2026-12-08 -label:ops-alert/);
  assert.match(doc, /gh api -X GET search\/issues/);
  assert.match(doc, /state_reason=not_planned/);
  assert.doesNotMatch(doc, /gh issue (close|list)/, "GraphQL 쓰는 gh 명령 대신 REST(gh api)");
});

/* ── 14 CI — 워크플로(패치 파일 · 적용됐을 때) · 의존성 점검 요약 ─────────────────── */

test("14 워크플로 패치 파일 — 소유자 적용 안내 · 6개 파일 · 러너 고정 · 404 노트 주소 교체 · 운영 의존성 점검 · 배포 실패 이슈 하나", () => {
  const patch = read("docs/patches/1253-ops-alert-workflow.patch");
  assert.match(patch, /^# \[1253\] 워크플로 변경 — 소유자 적용 필요/);
  assert.match(patch, /git apply docs\/patches\/1253-ops-alert-workflow\.patch/);
  for (const f of ["ops-alert", "e2e", "weekly-review", "lighthouse", "security-audit", "deploy"]) {
    assert.match(patch, new RegExp(`^diff --git a/\\.github/workflows/${f}\\.yml b/\\.github/workflows/${f}\\.yml$`, "m"), f);
  }
  assert.match(patch, /^new file mode 100644$/m, "ops-alert.yml 은 새 파일");
  assert.equal((patch.match(/^\+ {4}runs-on: ubuntu-24\.04$/gm) ?? []).length, 4, "ops-alert · e2e · weekly-review · security-audit");
  assert.match(patch, /^-\s+https:\/\/naezipnow\.com\/notes\/28344724-47e0-4210-a5c7-2802aab80e9b$/m, "404 노트 고정 줄을 뺀다");
  assert.doesNotMatch(patch, /^\+.*28344724-47e0-4210-a5c7-2802aab80e9b/m);
  assert.match(patch, /^\+\s+\$\{\{ steps\.pick\.outputs\.note \}\}$/m);
  assert.match(patch, /^\+\s+run: npm audit --omit=dev --json > audit\.json \|\| true$/m);
  assert.match(patch, /^\+\s+run: node scripts\/audit-summary\.mjs audit\.json$/m);
  assert.match(patch, /^\+ {2}actions: read$/m, "실패 단계 이름을 읽는 권한");
  assert.match(patch, /^\+.*tee linkcheck\.log \|\| STATUS=\$\?$/m);
  assert.match(patch, /^\+.*2>&1 \| tee vercel-build\.log$/m);
  assert.match(patch, /^\+.*--label deploy-failure --state open --limit 1/m);
  assert.match(patch, /^\+\s+- name: Close deploy failure report on success$/m);
  assert.doesNotMatch(patch, /^\+.*title="Deploy failure \$\(date/m, "실패마다 새 이슈 금지");
});

/* 워크플로 커밋이 빠진 채(패치 미적용) 돌 수 있다 — 적용됐을 때만 본다 */
const wfApplied = existsSync(".github/workflows/deploy.yml") && read(".github/workflows/deploy.yml").includes("[1253 · 14]");
test("14 워크플로(적용됐을 때) — 러너 · Lighthouse 고르기 · 보안 점검 · 배포 리포트", { skip: !wfApplied }, () => {
  for (const f of ["e2e", "weekly-review", "security-audit"]) assert.match(read(`.github/workflows/${f}.yml`), /runs-on: ubuntu-24\.04/, f);
  const lh = read(".github/workflows/lighthouse.yml");
  assert.doesNotMatch(lh, /28344724-47e0-4210-a5c7-2802aab80e9b/);
  assert.match(lh, /id: pick/);
  const sa = read(".github/workflows/security-audit.yml");
  assert.match(sa, /npm audit --omit=dev --json/);
  assert.doesNotMatch(sa, /--audit-level=high/);
  const dep = read(".github/workflows/deploy.yml");
  assert.match(dep, /actions\/runs\/\$\{\{ github\.run_id \}\}\/attempts\/\$\{\{ github\.run_attempt \}\}\/jobs/);
  assert.match(dep, /"Link integrity check"\) LOG=linkcheck\.log ;;/);
  assert.match(dep, /TAIL="\$\{TAIL\/\/"\$S"\/\*\*\*\}"/, "로그 속 비밀 값 가리기");
});

test("14 의존성 점검 요약 — 운영 high · critical 을 고칠 판으로 나눔 · 같은 범위 고칠 판만 실패 몫 · 멘션 · 표 칸 무해", () => {
  assert.equal(fixKind(true), "auto");
  assert.equal(fixKind({ name: "x", version: "2.0.0", isSemVerMajor: true }), "major");
  assert.equal(fixKind({ name: "y", version: "1.2.0", isSemVerMajor: false }), "auto");
  assert.equal(fixKind(false), "none");
  const report = {
    auditReportVersion: 2,
    vulnerabilities: {
      "@scope/lib": { name: "@scope/lib", severity: "high", isDirect: false, via: ["next"], range: "<1.2 || 2.0.0 - 2.1", fixAvailable: true },
      next: {
        name: "next",
        severity: "critical",
        isDirect: true,
        via: [{ title: "RCE via @user #12 | pipe", url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc", severity: "critical" }],
        range: "<=15.5.6",
        fixAvailable: true,
      },
      mailer: { name: "mailer", severity: "high", isDirect: true, via: [], range: "<=9", fixAvailable: { name: "mailer", version: "10.0.0", isSemVerMajor: true } },
      old: { name: "old", severity: "high", isDirect: true, via: [], range: "*", fixAvailable: false },
      tiny: { name: "tiny", severity: "moderate", isDirect: true, via: [], range: "<1", fixAvailable: true },
    },
  };
  const s = summarizeAudit(report);
  assert.deepEqual(s.counts, { critical: 1, high: 3, moderate: 1, low: 0 });
  assert.deepEqual(s.serious.map((r) => r.name), ["next", "@scope/lib", "mailer", "old"], "심각도 → 이름 순");
  assert.equal(s.fixable, 2);
  assert.equal(s.major, 1);
  assert.equal(s.unfixed, 1);
  const md = auditMarkdown(s, { date: "2026-12-07", runUrl: "https://github.com/o/r/actions/runs/1" });
  assert.ok(md.startsWith("<!-- security-audit -->\n"));
  assert.match(md, /\| `@scope\/lib` \| high \| 간접\(`next`\) \| &lt;1\.2 \\\|\\\| 2\.0\.0 - 2\.1 \| npm audit fix \|/, "이름은 코드 칸 · 표 칸 | 는 이스케이프");
  assert.match(md, /메이저 버전 변경 필요 → `mailer@10\.0\.0`/);
  assert.match(md, /\| `old` \| high \| 직접 \| \* \| 고칠 판 없음 \|/);
  assert.match(md, /RCE via @​user #​12 \\\| pipe https:\/\/github\.com\/advisories\/GHSA-aaaa-bbbb-cccc/, "멘션 · 이슈 참조 무해");
  assert.doesNotMatch(md, /tiny/, "moderate 는 표에 없다(개수만)");
  assert.match(md, /실행: https:\/\/github\.com\/o\/r\/actions\/runs\/1/);
  assert.match(auditMarkdown(summarizeAudit({ vulnerabilities: {} })), /운영 의존성에 high · critical 없음/);
  assert.throws(() => summarizeAudit({ error: { code: "ENOAUDIT", summary: "endpoint error" } }), /npm audit 실패 — endpoint error/);
  assert.throws(() => summarizeAudit({}), /vulnerabilities/);
});

/* ── 15 죽은 적재 6종 ─────────────────────────────────────────────────── */

test("15 일정 — 활용신청 전인 관리비 · 비아파트는 vercel.json 에서 뺐다(라우트 · 코드는 그대로) · 키로 가르는 네이버 관심도는 일정 유지", () => {
  const crons = (JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] }).crons;
  const paths = new Set(crons.map((c) => c.path));
  assert.ok(!paths.has("/api/cron/kapt-mgmt-fee-ingest"));
  assert.ok(!paths.has("/api/cron/molit-nonapt-ingest"));
  assert.ok(paths.has("/api/cron/region-buzz-ingest"), "키가 생기면 저절로 돈다");
  for (const r of ["kapt-mgmt-fee-ingest", "molit-nonapt-ingest"]) {
    const p = `app/api/cron/${r}/route.ts`;
    assert.ok(existsSync(p), p);
    const src = read(p);
    assert.match(src, /\[1253 · 15\] 일정 꺼 둠/);
    assert.ok(src.includes(`{ "path": "/api/cron/${r}", "schedule": `), "되돌릴 한 줄을 머리 주석에");
  }
});

test("15 키 없는 날은 조용히 — 철도 · 네이버 관심도는 적재 로그 없이 끝낸다(\"7일 성공 0\" 경보의 원인) · 키가 생기면 다음 실행부터", () => {
  const rail = code("app/api/cron/rail-sync/route.ts");
  assert.match(rail, /if \(!r\.configured\) return NextResponse\.json\(\{ ok: true, skipped: "no-key" \}\);/);
  assert.doesNotMatch(rail, /status: "skipped"/);
  assert.doesNotMatch(rail, /KRIC_SERVICE_KEY 미설정/);
  const buzz = code("app/api/cron/region-buzz-ingest/route.ts");
  assert.match(buzz, /if \(!isBuzzConfigured\(\)\) return NextResponse\.json\(\{ ok: true, skipped: "no-key" \}\);/);
  assert.doesNotMatch(buzz, /NAVER_SEARCH_CLIENT_ID 미설정/);
  assert.match(buzz, /status: r\.ok \? "ok" : r\.skipped \? "skipped" : "error"/, "키가 있으면 예전처럼 기록");
  /* 철도 일정(etl.yml)은 그대로 한 번 */
  assert.equal((read(".github/workflows/etl.yml").match(/cron\/rail-sync/g) ?? []).length, 1);
});

test("15 다이제스트 메일 차단기 — 계정 실패(SMTP 인증 · Resend 키)면 이번 실행의 메일만 끈다 · 주소 거절 · 일시 오류로는 끊지 않는다", () => {
  assert.equal(isMailAccountFailure("SMTP 인증 실패(535) · 계정·비밀번호 확인 · 포트 465·587 모두 실패"), true);
  assert.equal(isMailAccountFailure("HTTP 401"), true);
  assert.equal(isMailAccountFailure("HTTP 403"), true);
  assert.equal(isMailAccountFailure("HTTP 429"), false);
  assert.equal(isMailAccountFailure("SMTP 주소 거절(550) · 발신 주소(EMAIL_FROM) 확인"), false);
  assert.equal(isMailAccountFailure("SMTP 서버 연결 실패(ETIMEDOUT) · 호스트·포트 확인"), false);
  assert.equal(isMailAccountFailure(null), false);

  assert.equal(createMailBreaker(false).on, false, "발송 설정이 없으면 처음부터 꺼짐");
  const b = createMailBreaker(true);
  assert.equal(b.on, true);
  assert.equal(b.note({ sent: true }), false);
  assert.equal(b.note({ sent: false, reason: "SMTP 일시 거절(421) · 잠시 후 다시" }), false);
  assert.equal(b.on, true, "일시 거절로는 끊지 않는다");
  assert.equal(b.note({ sent: false, reason: "SMTP 인증 실패(535) · 계정·비밀번호 확인" }), true);
  assert.equal(b.on, false);
  assert.equal(b.note({ sent: false, reason: "HTTP 401" }), false, "처음 끊을 때만 true");
  assert.equal(b.stopped, "SMTP 인증 실패(535) · 계정·비밀번호 확인", "사유는 첫 것");

  const daily = code("app/api/cron/daily-digest/route.ts");
  assert.match(daily, /const mailer = createMailBreaker\(mailOn\);/);
  assert.equal((daily.match(/await sendEmail\(/g) ?? []).length, 1, "sendEmail 은 deliver 안에서만");
  assert.equal((daily.match(/await deliver\(email, /g) ?? []).length, 2, "메일 두 곳 모두 차단기를 거친다");
  assert.equal((daily.match(/mailer\.on && consent\.has\(email\)/g) ?? []).length, 2);
  assert.match(daily, /else if \(mailer\.note\(r\)\)/);
  assert.match(daily, /mailStopped: mailer\.stopped/);
  const weekly = code("app/api/cron/weekly-digest/route.ts");
  assert.match(weekly, /const mailer = createMailBreaker\(emailReady\);/);
  assert.match(weekly, /if \(emailContent && emailAllowed && mailer\.on\) \{/);
  assert.match(weekly, /else if \(mailer\.note\(res\)\)/);
});

test("15 화면 — 브리프 관리비 칸은 자료 있을 때만(\"준비 중\" 칸 금지) · 제목 · 줄 모양은 칸 수로", () => {
  const page = code("app/complex/[id]/brief/page.tsx");
  assert.doesNotMatch(page, /관리비 자료 준비 중/);
  assert.match(page, /\{mgmt && <Cell label="관리비 · 월 ㎡당" value=\{won\(mgmt\.avgPerM2Krw\)\}/);
  assert.match(page, /const ratioCells = 2 \+ \(mgmt \? 1 : 0\) \+ \(school \? 1 : 0\);/);
  assert.match(page, /const ratioTitle = \["전세가율", "갭", mgmt \? "관리비" : null, school \? "학교" : null\]\.filter\(Boolean\)\.join\(" · "\);/);
  assert.match(page, /<SectionHead id="brief-ratio-title" title=\{ratioTitle\}/);
});

test("15 지도 지표 — 은퇴 소스 표시 마이그레이션(데이터 한 줄 · 구조 · 권한 변경 없음)", () => {
  const f = readdirSync("supabase/migrations").find((n) => n.endsWith("_1253_retire_map_metrics_source.sql"));
  assert.ok(f, "마이그레이션 파일");
  const sql = read(`supabase/migrations/${f}`).replace(/^\s*--.*$/gm, "");
  assert.match(sql, /insert into reporting\.retired_sources \(source, note\) values\s+\('map-metrics', '/);
  assert.match(sql, /on conflict \(source\) do update set note = excluded\.note;/);
  assert.doesNotMatch(sql, /\b(create|alter|drop|grant|revoke|delete|truncate)\b/i);
});
