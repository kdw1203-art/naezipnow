/* [1254] 운영 느린 조회 세 갈래 — 순수 도우미 · 잠금
 *   1  /complex/kapt.* "단지 정보 조회 시간 초과 (2500ms)" — kapt 해석을 7일 캐시로 · lawd_cd 로 실거래 지역 · 정규화 완전일치만
 *   2  /region/[id] 곁다리(전월세 · 면적대) — 지역별 요약표(pg_cron)를 먼저 읽고 실패하면 예전 실시간 조회
 *   3  주간 신고가 "새 매매" — (contract_ym, created_at) 부분 색인(마이그레이션) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kaptRegionLabel, pickMarketNameForMaster } from "../../lib/complex/master-match";
import { aptEnrichFromMetadata, getComplexBaseFromSharedTrades } from "../../lib/complex/complex-store";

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
