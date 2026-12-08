/* [1254] 운영 느린 조회 세 갈래 — 순수 도우미 · 잠금
 *   1  /complex/kapt.* "단지 정보 조회 시간 초과 (2500ms)" — kapt 해석을 7일 캐시로 · lawd_cd 로 실거래 지역 · 정규화 완전일치만
 *   2  /region/[id] 곁다리(전월세 · 면적대) — 지역별 요약표(pg_cron)를 먼저 읽고 실패하면 예전 실시간 조회
 *   3  주간 신고가 "새 매매" — (contract_ym, created_at) 부분 색인(마이그레이션) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kaptRegionLabel, pickMarketNameForMaster } from "../../lib/complex/master-match";
import { aptEnrichFromMetadata, getComplexBaseFromSharedTrades } from "../../lib/complex/complex-store";
import {
  REGION_AREA_BANDS,
  SIDE_SUMMARY_MAX_AGE_MS,
  areaBandsFromSummary,
  parseRegionSideSummary,
  pickSideSummaryRow,
  rentSnapshotFromSummary,
  type RegionSideSummary,
} from "../../lib/market/region-side-summary-view";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const between = (s: string, a: string, b: string) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a) + a.length));

/* ── 1 · kapt ─────────────────────────────────────────────────────────── */
test("1 · kaptRegionLabel — 대장 lawd_cd → 실거래 region_name(적재와 같은 규칙 · 폐지 코드는 후속 코드)", () => {
  assert.equal(kaptRegionLabel("28200"), "인천 남동구");
  assert.equal(kaptRegionLabel("41171"), "안양 만안구");
  assert.equal(kaptRegionLabel("41220"), "평택시");
  assert.equal(kaptRegionLabel("31710"), "울산 울주군");
  assert.equal(kaptRegionLabel("11680"), "서울 강남구");
  assert.equal(kaptRegionLabel("28110"), "인천 제물포구", "인천 중구(폐지) → 제물포구");
  assert.equal(kaptRegionLabel(" 26710 "), "부산 기장군");
  for (const bad of [null, undefined, "", "2820", "282000", "11000", "abcde", "99999"]) {
    assert.equal(kaptRegionLabel(bad as string | null | undefined), null, String(bad));
  }
});

test("1 · pickMarketNameForMaster — 정규화 완전일치 하나만 · 법정동을 알면 대표 주소에 그 동 · 포함 관계는 쓰지 않는다", () => {
  const guwol = [
    { complex_name: "구월힐스테이트1단지", address: "남동구 구월동 23" },
    { complex_name: "구월힐스테이트3단지", address: "남동구 구월동 20" },
    { complex_name: "구월아시아드선수촌7단지", address: "남동구 구월동 1551" },
  ];
  assert.equal(pickMarketNameForMaster("구월힐스테이트3단지아파트", "구월동", guwol), "구월힐스테이트3단지");
  assert.equal(pickMarketNameForMaster("구월 힐스테이트 3단지", null, guwol), "구월힐스테이트3단지", "공백 · 꼬리 '아파트'는 정규화");
  /* 포함 관계(브랜드 기본형) — 운영 표본의 오매칭: 대치우성1차 → "대치" · 가락우성1차 → "우성" */
  assert.equal(pickMarketNameForMaster("대치우성1차아파트", "대치동", [{ complex_name: "대치", address: "강남구 대치동 900-58" }]), null);
  assert.equal(pickMarketNameForMaster("구월힐스테이트", "구월동", guwol), null);
  /* 같은 이름 · 다른 동 — 운영 표본: "천지아파트" 온산읍(대장) ↔ 언양읍(실거래) */
  assert.equal(pickMarketNameForMaster("천지아파트", "온산읍", [{ complex_name: "천지아파트", address: "울주군 언양읍 동부리 258-3" }]), null);
  /* 동명이단지 — 법정동으로 하나면 그쪽, 못 가르면 null */
  const twins = [
    { complex_name: "현대", address: "강남구 압구정동 369-1" },
    { complex_name: "현대 아파트", address: "강남구 대치동 1-1" },
  ];
  assert.equal(pickMarketNameForMaster("현대아파트", "대치동", twins), "현대 아파트");
  assert.equal(pickMarketNameForMaster("현대아파트", null, twins), null);
  assert.equal(pickMarketNameForMaster("현대아파트", "개포동", twins), null);
  /* 동 토막 경계 — "구월동" 이 "신구월동" 에 걸리지 않는다 */
  assert.equal(pickMarketNameForMaster("가나", "구월동", [{ complex_name: "가나", address: "남동구 신구월동 1" }]), null);
  assert.equal(pickMarketNameForMaster("아", null, [{ complex_name: "아", address: null }]), null, "한 글자 이름은 판별력이 없다");
  assert.equal(pickMarketNameForMaster("가나", null, []), null);
});

test("1 · aptEnrichFromMetadata — 세대수 · 동 수 · 주차 · 승강기는 V4 상세 표식이 있을 때만 · 준공은 8자리만", () => {
  const v4 = aptEnrichFromMetadata({
    kaptCode: "A1",
    approvalDate: "20150630",
    lat: 37.4,
    lng: 126.7,
    detailFetchedAt: "2026-07-27",
    householdCount: "1710",
    buildingCount: 12,
    parkingCount: 2100,
    elevatorCount: 28,
    heating: "개별난방",
    manageType: " 위탁관리 ",
    saleType: "",
  });
  assert.equal(v4.buildYear, 2015);
  assert.equal(v4.households, 1710);
  assert.equal(v4.buildingCount, 12);
  assert.equal(v4.elevatorCount, 28);
  assert.equal(v4.lat, 37.4);
  assert.equal(v4.manageType, "위탁관리");
  assert.equal(v4.saleType, null);
  const etl = aptEnrichFromMetadata({ approvalDate: "2015", householdCount: 4640, lat: 37.4 });
  assert.equal(etl.buildYear, null);
  assert.equal(etl.households, null, "대장 ETL 세대수(과대)는 쓰지 않는다");
  assert.equal(etl.lat, null, "좌표는 둘 다 있을 때만");
});

test("1 · kapt 경로 — 7일 캐시(대장 태그) · 읽기 전용 클라이언트 · 호출부 신호 · 이름 화면과 같은 대표행 캐시 · 폴백", async () => {
  const store = strip(read("lib/complex/complex-store.ts"));
  const base = between(store, "export async function getComplexBaseById(", "const BASE_SAMPLE_ROWS");
  assert.match(base, /return getComplexByKaptCode\(parsed\.kaptCode, signal\);/);
  const q = between(store, "async function queryKaptMaster(", "const kaptMasterCached");
  assert.match(q, /const sb = getReadOnlySupabase\(\);/);
  assert.doesNotMatch(q, /getServiceSupabase/, "상한 없는 쓰기 클라이언트로 읽지 않는다");
  assert.match(q, /const label = kaptRegionLabel\(row\.lawd_cd\);/);
  assert.match(q, /\.from\("complex_tx_stats_base"\)\s*\.select\("complex_name, address"\)\s*\.eq\("region_name", label\)/);
  assert.match(store, /unstable_cache\(\(code: string\) => queryKaptMaster\(code\), \["complex-kapt-master-v1"\], \{\s*revalidate: COMPLEX_DATA_CACHE_S,\s*tags: \[COMPLEX_MASTER_CACHE_TAG\],/);
  const fn = between(store, "export async function getComplexByKaptCode(", "async function kaptBaseFallback(");
  assert.match(fn, /await raceAbort\(kaptMasterShared\(code\), signal\)/);
  assert.match(fn, /await raceAbort\(baseSampleCached\(k\.region, k\.marketName\), signal\)/);
  assert.doesNotMatch(fn, /getComplexById\(/, "엉뚱한 지역으로 한 번 더 묻던 왕복 없음");
  /* 폴백 — 판단 불가면 null(부르는 쪽이 원래 오류를 던진다). 노드에는 Data Cache 가 없어 여기서는 null */
  assert.equal(await getComplexBaseFromSharedTrades("kapt.A10027336"), null);
  const fb = between(store, "async function kaptBaseFallback(", "\n}\n");
  assert.match(fb, /await kaptMasterShared\(/, "1차가 띄운 같은 약속을 기다린다");
  assert.match(fb, /catch \{\s*return null;/);
});

/* ── 3 · 주간 신고가 "새 매매" ────────────────────────────────────────── */
test("3 · 새 매매 조회와 부분 색인 — 색인 조건이 조회의 같음 조건과 같고 · 계약월이 앞 키 · 적재 시각은 색인 안에서 거른다", () => {
  const m = read("supabase/migrations/20261208092754_p1254_mt_trade_apt_ym_created_idx.sql");
  assert.match(
    m,
    /create index if not exists mt_trade_apt_ym_created_idx\s+on public\.market_transactions \(contract_ym, created_at\)\s+where transaction_type = 'trade' and property_type = 'apartment' and is_cancelled = false;/,
  );
  assert.doesNotMatch(m, /concurrently/i, "apply_migration 은 트랜잭션 — CONCURRENTLY 불가");
  assert.match(m, /alter table public\.market_transactions set \(autovacuum_analyze_scale_factor = 0\.02\);/);
  const q = between(strip(read("lib/market/price-highs.ts")), "async function readFreshGroups(", "async function readPrior(");
  for (const re of [
    /\.eq\("transaction_type", "trade"\)/,
    /\.eq\("property_type", "apartment"\)/,
    /\.eq\("is_cancelled", false\)/,
    /\.gt\("created_at", sinceIso\)/,
    /\.gte\("contract_ym", ymFrom\)/,
  ]) {
    assert.match(q, re);
  }
});

/* ── 2 · 지역 화면 곁다리 요약 ────────────────────────────────────────── */
/* 운영 요약표의 울산 울주군 행(12-08 · 창 202610~202612) — 실시간 계산 규칙(정렬 배열 가운데 · 짝수면 가운데 둘 평균 Math.round)과
   행 수 · 중앙값 전부 일치를 SQL 로 확인했다(평택 · 강남 · 동탄 · 기장 · 송파 포함 6곳). */
const ULJU_RAW = {
  computed_at: "2026-12-08T11:50:00.000+00:00",
  from_ym: "202610",
  to_ym: "202612",
  rows: [
    {
      region_name: "울산 울주군",
      rent_rows: 303,
      jeonse_count: 122,
      jeonse_median_krw: 250000000,
      jeonse_5985_count: 99,
      jeonse_5985_median_krw: 260000000,
      wolse_count: 181,
      wolse_deposit_median_krw: 20000000,
      wolse_monthly_median_krw: 530000,
      trade_rows: 310,
      bands: [
        { key: "lt60", count: 135, median_krw: 110000000, median_per_pyeong_krw: 6454349 },
        { key: "b6085", count: 161, median_krw: 360000000, median_per_pyeong_krw: 15284988 },
        { key: "gte102", count: 11, median_krw: 515000000, median_per_pyeong_krw: 13948189 },
      ],
    },
  ],
  rent_monthly: [
    { month: "202602", count: 150 },
    { month: "202601", count: 140 },
    { month: "bad", count: 1 },
    { month: "202603", count: -1 },
  ],
};
const NOW = Date.parse("2026-12-08T12:00:00Z");

test("2 · parseRegionSideSummary — RPC jsonb → 요약 · 달은 6자리만 오름차순 · 깨진 행이 하나라도 있으면 요약 전체를 버린다", () => {
  const s = parseRegionSideSummary(ULJU_RAW) as RegionSideSummary;
  assert.ok(s);
  assert.equal(s.fromYm, "202610");
  assert.equal(s.toYm, "202612");
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0].regionName, "울산 울주군");
  assert.equal(s.rows[0].jeonse5985MedianKrw, 260000000);
  assert.deepEqual(s.rows[0].bands.map((b) => b.key), ["lt60", "b6085", "gte102"]);
  assert.deepEqual(s.rentMonthly, [{ month: "202601", count: 140 }, { month: "202602", count: 150 }]);
  /* bigint 가 문자열로 와도 */
  const asText = parseRegionSideSummary({ ...ULJU_RAW, rows: [{ ...ULJU_RAW.rows[0], rent_rows: "303", jeonse_median_krw: "250000000" }] });
  assert.equal(asText?.rows[0].rentRows, 303);
  assert.equal(asText?.rows[0].jeonseMedianKrw, 250000000);
  /* 반쪽 요약은 거짓 0 을 만든다 — 통째로 null(실시간 조회) */
  assert.equal(parseRegionSideSummary({ ...ULJU_RAW, rows: [{ ...ULJU_RAW.rows[0], trade_rows: null }] }), null);
  assert.equal(parseRegionSideSummary({ ...ULJU_RAW, rows: [{ region_name: "" }] }), null);
  for (const bad of [null, "x", [], { rows: "x" }, {}]) assert.equal(parseRegionSideSummary(bad), null, JSON.stringify(bad));
  /* 모르는 밴드 · 깨진 밴드는 그 밴드만 뺀다 */
  const odd = parseRegionSideSummary({
    ...ULJU_RAW,
    rows: [{ ...ULJU_RAW.rows[0], bands: [{ key: "huge", count: 9, median_krw: 1, median_per_pyeong_krw: 1 }, { key: "lt60", count: 7 }] }],
  });
  assert.deepEqual(odd?.rows[0].bands, []);
});

test("2 · pickSideSummaryRow — 창이 같고 · 30시간 안 · 행 있는 후보 표기 하나 이하일 때만(아니면 null → 실시간)", () => {
  const s = parseRegionSideSummary(ULJU_RAW) as RegionSideSummary;
  assert.equal(pickSideSummaryRow(s, "202610", "202612", NOW)?.regionName, "울산 울주군");
  assert.equal(pickSideSummaryRow(null, "202610", "202612", NOW), null);
  /* 달이 바뀌었는데 요약이 옛 창이면 */
  assert.equal(pickSideSummaryRow(s, "202611", "202701", NOW), null);
  /* 크론이 멈췄으면 — 30시간 */
  assert.equal(SIDE_SUMMARY_MAX_AGE_MS, 30 * 3600 * 1000);
  const t = Date.parse(ULJU_RAW.computed_at);
  assert.ok(pickSideSummaryRow(s, "202610", "202612", t + SIDE_SUMMARY_MAX_AGE_MS));
  assert.equal(pickSideSummaryRow(s, "202610", "202612", t + SIDE_SUMMARY_MAX_AGE_MS + 1), null);
  assert.equal(pickSideSummaryRow({ ...s, computedAt: null }, "202610", "202612", NOW), null);
  assert.equal(pickSideSummaryRow({ ...s, computedAt: "garbage" }, "202610", "202612", NOW), null);
  /* 후보 표기 둘 이상에 행(운영: 부천 — 원미 · 소사 · 오정) — 중앙값을 합칠 수 없다 */
  assert.equal(pickSideSummaryRow({ ...s, rows: [s.rows[0], { ...s.rows[0], regionName: "울주군" }] }, "202610", "202612", NOW), null);
  /* 행이 없으면 그 창에 원본이 없다(요약은 원본의 모든 표기를 훑는다) — 빈 행 */
  const empty = pickSideSummaryRow({ ...s, rows: [] }, "202610", "202612", NOW);
  assert.ok(empty);
  assert.equal(empty.rentRows, 0);
  assert.equal(empty.tradeRows, 0);
});

test("2 · rentSnapshotFromSummary — rent.ts 와 같은 모양 · 59~85㎡ 는 10건 이상 · 월세 비중 · 기간 라벨", () => {
  const s = parseRegionSideSummary(ULJU_RAW) as RegionSideSummary;
  const row = pickSideSummaryRow(s, "202610", "202612", NOW);
  assert.ok(row);
  const r = rentSnapshotFromSummary(s, row, "202610", "202612");
  assert.ok(r);
  assert.equal(r.sampleCount, 303);
  assert.equal(r.sampleTruncated, false, "요약은 표본을 자르지 않는다");
  assert.deepEqual(r.jeonse, { count: 122, medianDepositKrw: 250000000, medianDepositKrw59_85: 260000000 });
  assert.deepEqual(r.wolse, { count: 181, medianDepositKrw: 20000000, medianMonthlyKrw: 530000 });
  assert.equal(r.wolseShare, 181 / 303);
  assert.equal(r.periodLabel, "2026.10~2026.12");
  assert.deepEqual(r.monthly.map((m) => m.month), ["202601", "202602"]);
  const thin = rentSnapshotFromSummary(s, { ...row, jeonse5985Count: 9 }, "202610", "202612");
  assert.equal(thin?.jeonse.medianDepositKrw59_85, null);
  /* 표본이 없으면 — 12개월 건수가 있으면 건수만, 둘 다 없으면 null(실시간과 같다) */
  const empty = pickSideSummaryRow({ ...s, rows: [] }, "202610", "202612", NOW);
  assert.ok(empty);
  const onlyMonthly = rentSnapshotFromSummary(s, empty, "202610", "202612");
  assert.equal(onlyMonthly?.sampleCount, 0);
  assert.equal(onlyMonthly?.wolseShare, null);
  assert.equal(onlyMonthly?.jeonse.medianDepositKrw, null);
  assert.equal(rentSnapshotFromSummary({ ...s, rentMonthly: [] }, empty, "202610", "202612"), null);
});

test("2 · areaBandsFromSummary — 밴드 순서 · 이름표는 한 곳 · 5건 미만 숨김 · 표본 없으면 null", () => {
  const s = parseRegionSideSummary(ULJU_RAW) as RegionSideSummary;
  const row = s.rows[0];
  const b = areaBandsFromSummary(row, "202610", "202612");
  assert.ok(b);
  assert.deepEqual(
    b.bands.map((x) => [x.key, x.label, x.count, x.medianKrw, x.medianPerPyeongKrw]),
    [
      ["lt60", "60㎡ 미만 (~24평)", 135, 110000000, 6454349],
      ["b6085", "60~85㎡ (25~33평)", 161, 360000000, 15284988],
      ["gte102", "102㎡ 이상 (41평~)", 11, 515000000, 13948189],
    ],
  );
  assert.equal(b.sampleCount, 310);
  assert.equal(b.truncated, false);
  assert.equal(b.periodLabel, "2026.10~2026.12");
  const thin = areaBandsFromSummary({ ...row, bands: row.bands.map((x) => ({ ...x, count: 4 })) }, "202610", "202612");
  assert.equal(thin, null, "보일 밴드가 없으면 null");
  assert.equal(areaBandsFromSummary({ ...row, tradeRows: 0 }, "202610", "202612"), null);
  assert.deepEqual(REGION_AREA_BANDS.map((x) => [x.key, x.min, x.max]), [
    ["lt60", 0, 60],
    ["b6085", 60, 85.001],
    ["b85102", 85.001, 102],
    ["gte102", 102, null],
  ]);
});

test("2 · 짝수 표본 중앙값 — SQL floor(percentile_cont(0.5)+0.5) 와 앱 Math.round((a+b)/2) 가 같다", () => {
  const pc = (a: number, b: number) => a + (b - a) * 0.5; // percentile_cont(0.5) — 짝수 표본의 선형 보간
  for (const [a, b] of [[1, 2], [249999999, 250000000], [5000000, 5000001], [6454348, 6454349], [0, 7], [1999999999, 3000000000]]) {
    assert.equal(Math.floor(pc(a, b) + 0.5), Math.round((a + b) / 2), `${a},${b}`);
  }
});

test("2 · 연결 — 두 곁다리가 같은 인자로 요약을 먼저 묻고(렌더당 RPC 한 번) · 못 쓰면 예전 실시간 조회가 그대로 남는다", () => {
  const rent = strip(read("lib/market/rent.ts"));
  const bands = strip(read("lib/market/area-bands-lite.ts"));
  assert.match(rent, /const summary = await loadRegionSideSummary\(names, from12, signal\);/);
  assert.match(rent, /const from12 = ymMonthsAgo\(11\);/);
  assert.match(rent, /if \(summary && picked\) return rentSnapshotFromSummary\(summary, picked, from3, toYm\);/);
  assert.match(bands, /const summary = await loadRegionSideSummary\(names, ymMonthsAgo\(11\), signal\);/, "rent.ts 와 같은 키 — React cache 가 하나로");
  assert.match(bands, /if \(summary && picked\) return areaBandsFromSummary\(picked, from3, toYm\);/);
  assert.match(bands, /const BANDS = REGION_AREA_BANDS;/);
  /* 요약 뒤 실시간 길은 그대로 */
  assert.ok(rent.indexOf("loadRegionSideSummary(") < rent.indexOf("readRecentMonths<"));
  assert.ok(bands.indexOf("loadRegionSideSummary(") < bands.indexOf("readPaged<"));
  const reader = strip(read("lib/market/region-side-summary.ts"));
  assert.match(reader, /import "server-only";/);
  assert.match(reader, /const loadByKey = cache\(/);
  assert.match(reader, /const sb = getReadOnlySupabase\(\);/);
  assert.match(reader, /sb\.rpc\("region_side_summary", \{\s*p_names: namesKey\.split\(SEP\),\s*p_rent_from_ym: rentFromYm,/);
  assert.doesNotMatch(reader, /unstable_cache/, "짧은 Data Cache 는 지역 화면 ISR 수명을 줄인다");
  assert.match(reader, /export \* from "\.\/region-side-summary-view";/);
  const view = read("lib/market/region-side-summary-view.ts");
  assert.doesNotMatch(view, /^import (?!type )[^\n]*"\.\/(rent|area-bands-lite)"/m, "순수 모듈은 서버 모듈을 타입으로만");
});

test("2 · 마이그레이션 — 요약표 · 갱신(있는 크론) · RPC 권한 · 앱과 같은 규칙", () => {
  const m = read("supabase/migrations/20261208114734_p1254_region_side_summary.sql");
  assert.match(m, /create table if not exists ops\.region_side_summary \(/);
  assert.match(m, /revoke all on ops\.region_side_summary from public, anon, authenticated;/);
  /* 앱과 같은 창(KST 이번 달 포함 3개월) · 같은 반올림 · 같은 밴드 경계 */
  assert.match(m, /v_kst timestamp := now\(\) at time zone 'Asia\/Seoul';/);
  assert.match(m, /v_from text := to_char\(date_trunc\('month', v_kst\) - interval '2 months', 'YYYYMM'\);/);
  assert.match(m, /when tr\.a < 60 then 'lt60' when tr\.a < 85\.001 then 'b6085' when tr\.a < 102 then 'b85102' else 'gte102'/);
  assert.match(m, /floor\(tr\.p \/ \(tr\.a \/ 3\.305785\) \+ 0\.5\) ppy/);
  assert.match(m, /where b\.c >= 5/);
  assert.match(m, /s\.area_m2 >= 59 and s\.area_m2 <= 85/);
  /* RPC — 서비스 키로만 */
  const rpc = between(m, "create or replace function public.region_side_summary(", "grant execute");
  assert.match(rpc, /security definer\s+set search_path = public\s+as/);
  assert.match(m, /revoke all on function public\.region_side_summary\(text\[\], text\) from public, anon, authenticated;/);
  assert.match(m, /grant execute on function public\.region_side_summary\(text\[\], text\) to service_role;/);
  assert.doesNotMatch(m, /grant [^;]*region_side_summary[^;]* to (anon|authenticated)/);
  /* 갱신 함수는 정의자 권한 없이 · search_path = public */
  const inv = read("supabase/migrations/20261208115147_p1254_side_summary_invoker.sql");
  assert.match(inv, /alter function ops\.refresh_region_side_summary\(\) security invoker;/);
  assert.match(inv, /alter function ops\.refresh_region_side_summary\(\) set search_path = public;/);
  /* 있는 크론에 얹는다 — 새 잡 없음 · 카드 갱신과 같은 문 · 달이 바뀌면 바로 · 실패해도 카드 갱신은 남는다 */
  const gate = read("supabase/migrations/20261208115621_p1254_side_summary_month_gate.sql");
  assert.match(
    gate,
    /if ops\.deal_cards_due\(\(select max\(computed_at\) from ops\.region_side_summary\)\)\s+or \(select max\(to_ym\) from ops\.region_side_summary\) is distinct from to_char\(now\(\) at time zone 'Asia\/Seoul', 'YYYYMM'\) then/,
  );
  assert.match(gate, /exception when others or query_canceled then/);
  for (const f of [m, inv, gate]) assert.doesNotMatch(f, /cron\.schedule\(/);
  /* 지역 표기로 읽는 월별 집계(전월세 12개월 건수 · 월별 매매 · 신호 · 월간 리포트) — 표 전체 훑기 대신 색인 */
  const mrm = read("supabase/migrations/20261208120606_p1254_mrm_region_name_idx.sql");
  assert.match(mrm, /create index if not exists mrm_region_name_deal_month_idx\s+on public\.market_region_monthly \(region_name, deal_type, property_type, month\);/);
  assert.match(m, /mrm\.region_name = any\(p_names\) and mrm\.deal_type = 'rent'\s+and mrm\.property_type = 'apartment' and mrm\.month >= p_rent_from_ym/);
});
