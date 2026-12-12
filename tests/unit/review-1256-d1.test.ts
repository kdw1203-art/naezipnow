/* [1256 · D1] 지역 화면 단지별 현황 — 곁다리 요약과 같은 표기 후보 규칙(부천 세 구 · 광역시 구 · 군).
 * 순수 함수는 실제 코드를 부르고, 화면 배선은 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  findComplexTxRegionById,
  regionDistrictKey,
  rowsOfOneDistrict,
  summarizeComplexRows,
  transactionRegionCandidates,
  type ComplexTransactionRecord,
} from "../../lib/market/complex-transactions";
import { marketRegionNameCandidates } from "../../lib/market/region-name-candidates";
import { REGION_CATALOG } from "../../lib/region/catalog";
import { catalogCityForRegionId } from "../../lib/market/sido-group";

const ROOT = new URL("../../", import.meta.url);
const code = (p: string) =>
  readFileSync(new URL(p, ROOT), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** 운영 market_transactions 매매 행의 region_name 전부(12-12 · 254개 · 색인 건너뛰기로 읽음) */
const PROD_TRADE_REGION_NAMES = new Set(
  (
    "가평군|강릉시|강진군|거제시|거창군|경산시|경주시|계룡시|고령군|고성군|고양 덕양구|고양 일산동구|고양 일산서구|고창군|고흥군|곡성군|공주시|과천시|광명시|광양시|" +
    "광주 광산구|광주 남구|광주 동구|광주 북구|광주 서구|광주시|괴산군|구례군|구리시|구미시|군산시|군포시|금산군|김제시|김천시|김포시|김해시|나주시|남양주시|남원시|" +
    "남해군|논산시|단양군|담양군|당진시|대구 군위군|대구 남구|대구 달서구|대구 달성군|대구 동구|대구 북구|대구 서구|대구 수성구|대구 중구|대전 대덕구|대전 동구|대전 서구|" +
    "대전 유성구|대전 중구|동두천시|동해시|목포시|무안군|무주군|문경시|밀양시|보령시|보성군|보은군|봉화군|부산 강서구|부산 금정구|부산 기장군|부산 남구|부산 동구|" +
    "부산 동래구|부산 부산진구|부산 북구|부산 사상구|부산 사하구|부산 서구|부산 수영구|부산 연제구|부산 영도구|부산 중구|부산 해운대구|부안군|부여군|부천 소사구|" +
    "부천 오정구|부천 원미구|사천시|산청군|삼척시|상주시|서귀포시|서산시|서울 강남구|서울 강동구|서울 강북구|서울 강서구|서울 관악구|서울 광진구|서울 구로구|서울 금천구|" +
    "서울 노원구|서울 도봉구|서울 동대문구|서울 동작구|서울 마포구|서울 서대문구|서울 서초구|서울 성동구|서울 성북구|서울 송파구|서울 양천구|서울 영등포구|서울 용산구|" +
    "서울 은평구|서울 종로구|서울 중구|서울 중랑구|서천군|성남 분당구|성남 수정구|성남 중원구|성주군|세종시|속초시|수원 권선구|수원 영통구|수원 장안구|수원 팔달구|순창군|" +
    "순천시|시흥시|신안군|아산시|안동시|안산 단원구|안산 상록구|안성시|안양 동안구|안양 만안구|양구군|양산시|양양군|양주시|양평군|여수시|여주시|연천군|영광군|영덕군|영동군|" +
    "영암군|영양군|영월군|영주시|영천시|예산군|예천군|오산시|옥천군|완도군|완주군|용인 기흥구|용인 수지구|용인 처인구|울릉군|울산 남구|울산 동구|울산 북구|울산 울주군|" +
    "울산 중구|울진군|원주시|음성군|의령군|의성군|의왕시|의정부시|이천시|익산시|인제군|인천 강화군|인천 검단구|인천 계양구|인천 남동구|인천 미추홀구|인천 부평구|인천 서해구|" +
    "인천 연수구|인천 영종구|인천 제물포구|임실군|장성군|장수군|장흥군|전주 덕진구|전주 완산구|정선군|정읍시|제주시|제천시|증평군|진도군|진안군|진주시|진천군|창녕군|" +
    "창원 마산합포구|창원 마산회원구|창원 성산구|창원 의창구|창원 진해구|천안 동남구|천안 서북구|철원군|청도군|청송군|청양군|청주 상당구|청주 서원구|청주 청원구|청주 흥덕구|" +
    "춘천시|충주시|칠곡군|태백시|태안군|통영시|파주시|평창군|평택시|포천시|포항 남구|포항 북구|하남시|하동군|함안군|함양군|함평군|합천군|해남군|홍성군|홍천군|화성 동탄구|" +
    "화성 만세구|화성 병점구|화성 효행구|화순군|화천군|횡성군"
  ).split("|"),
);

/** /region/[id] 가 단지 목록에 넘기는 지역(page.tsx 와 같은 폴백) */
function pageTxRegion(id: string, name: string) {
  return findComplexTxRegionById(id) ?? { id, name, city: catalogCityForRegionId(id) ?? "서울" };
}

test("[1256 · D1] 후보 규칙은 하나 — 카탈로그 109곳 모두 단지 목록 후보 = 곁다리 요약 후보", () => {
  assert.equal(PROD_TRADE_REGION_NAMES.size, 254);
  for (const info of REGION_CATALOG) {
    assert.deepEqual(
      transactionRegionCandidates(pageTxRegion(info.id, info.name)),
      marketRegionNameCandidates(info.id, info.name),
      info.id,
    );
  }
});

test("[1256 · D1] 운영 표기 대조 — 폐지 구(인천 서구 · 중구)만 빼고 모든 지역의 단지 목록이 실제 표기를 하나 이상 찾는다", () => {
  const miss: string[] = [];
  for (const info of REGION_CATALOG) {
    const hits = transactionRegionCandidates(pageTxRegion(info.id, info.name)).filter((n) => PROD_TRADE_REGION_NAMES.has(n));
    if (hits.length === 0) miss.push(info.id);
  }
  assert.deepEqual(miss.sort(), ["incheon-jung", "incheon-seo"]);
  /* 고치기 전 0건이던 18곳 중 대표 — 부천은 세 구 전부, 광역시 구 · 군은 시도 접두(예전엔 "서울 해운대구") */
  const hit = (id: string, name: string) =>
    transactionRegionCandidates(pageTxRegion(id, name)).filter((n) => PROD_TRADE_REGION_NAMES.has(n));
  assert.deepEqual(hit("bucheon", "부천시"), ["부천 원미구", "부천 소사구", "부천 오정구"]);
  assert.deepEqual(hit("busan-haeundae", "해운대구"), ["부산 해운대구"]);
  assert.deepEqual(hit("daegu-suseong", "수성구"), ["대구 수성구"]);
  assert.deepEqual(hit("busan-gijang", "기장군"), ["부산 기장군"]);
  assert.deepEqual(hit("ulsan-ulju", "울주군"), ["울산 울주군"]);
  assert.ok(!transactionRegionCandidates(pageTxRegion("busan-haeundae", "해운대구")).includes("서울 해운대구"));
  /* 구 단위로 실린 다른 시(수원 · 화성 …)와 서울 · 인천은 예전과 같다 */
  assert.deepEqual(hit("suwon-yeongtong", "수원시 영통구"), ["수원 영통구"]);
  assert.deepEqual(hit("hwaseong-dongtan", "화성시 동탄구"), ["화성 동탄구"]);
  assert.deepEqual(transactionRegionCandidates(pageTxRegion("gangnam", "강남구")), ["강남구", "서울 강남구"]);
  assert.deepEqual(transactionRegionCandidates(pageTxRegion("incheon-geomdan", "검단구")), ["검단구", "인천 검단구"]);
});

const rec = (complexName: string, regionName: string, contractYm: string, contractDay: number, amount: number): ComplexTransactionRecord => ({
  complexName,
  regionName,
  address: null,
  contractYm,
  contractDay,
  dealAmountKrw: amount,
  areaM2: 84.9,
  floor: 5,
  buildYear: 1999,
  pricePerPyeongKrw: null,
});

test("[1256 · D1] 단지 요약은 구 + 이름으로 묶는다 — 부천 소사구 · 원미구 \"두산\"은 두 줄, 같은 구의 두 표기는 한 줄", () => {
  assert.equal(regionDistrictKey("부천 소사구"), "소사구");
  assert.equal(regionDistrictKey(" 서울 강남구 "), "강남구");
  assert.equal(regionDistrictKey("강남구"), "강남구");
  assert.equal(regionDistrictKey("세종시"), "세종시");
  /* 운영 12-12: 부천 최근 1,000건(202610~202611) 안 이름 겹침 — 두산 · 현대 · 동신(소사구 · 원미구) */
  const rows = [
    rec("두산", "부천 원미구", "202611", 20, 610_000_000),
    rec("현대", "부천 소사구", "202611", 18, 420_000_000),
    rec("두산", "부천 소사구", "202611", 9, 390_000_000),
    rec("두산", "부천 원미구", "202610", 30, 600_000_000),
  ];
  const out = summarizeComplexRows(rows, "202512");
  assert.deepEqual(
    out.map((s) => [s.regionName, s.complexName, s.txCount12m, s.latestAmountKrw]),
    [
      ["부천 원미구", "두산", 2, 610_000_000],
      ["부천 소사구", "현대", 1, 420_000_000],
      ["부천 소사구", "두산", 1, 390_000_000],
    ],
  );
  const seoul = summarizeComplexRows(
    [rec("은마", "서울 강남구", "202611", 3, 2_500_000_000), rec("은마", "강남구", "202609", 1, 2_400_000_000)],
    "202512",
  );
  assert.equal(seoul.length, 1);
  assert.equal(seoul[0].txCount12m, 2);
  assert.equal(seoul[0].regionName, "서울 강남구");
});

test("[1256 · D1] 단지 하나 조회는 한 구 안에서만 — 두 구에서 같은 이름이 나오면 섞지 않고 0건", () => {
  const mixed = [rec("두산", "부천 원미구", "202611", 20, 1), rec("두산", "부천 소사구", "202611", 9, 1)];
  assert.deepEqual(rowsOfOneDistrict(mixed), []);
  const one = [rec("두산", "부천 원미구", "202611", 20, 1), rec("두산", "부천 원미구", "202610", 2, 1)];
  assert.equal(rowsOfOneDistrict(one), one);
  const twoSpellings = [rec("은마", "서울 강남구", "202611", 3, 1), rec("은마", "강남구", "202609", 1, 1)];
  assert.equal(rowsOfOneDistrict(twoSpellings), twoSpellings);
  assert.deepEqual(rowsOfOneDistrict([]), []);
  const src = code("lib/market/complex-transactions.ts");
  assert.match(src, /const rows = rowsOfOneDistrict\(\s*\(\(data \?\? \[\]\) as RawTxRow\[\]\)/);
});

test("[1256 · D1] 배선 — 사본 규칙 없음 · 요약은 순수 함수 · 화면은 여러 구일 때만 구 이름 · 줄 열쇠는 표기 + 이름", () => {
  const src = code("lib/market/complex-transactions.ts");
  assert.match(src, /export function transactionRegionCandidates\(region: ComplexTxRegion\): string\[\] \{\s*return marketRegionNameCandidates\(region\.id, region\.name\);\s*\}/);
  assert.doesNotMatch(src, /"인천" : "서울"/);
  assert.match(src, /const summaries = summarizeComplexRows\(rows, twelveMonthsAgoYm\(\)\);/);
  assert.match(src, /const key = `\$\{regionDistrictKey\(rec\.regionName\)\}\\u0001\$\{rec\.complexName\}`;/);
  const page = code("app/region/[id]/page.tsx");
  assert.match(page, /const complexShowDistrict = new Set\(complexSummaries\.map\(\(s\) => regionDistrictKey\(s\.regionName\)\)\)\.size > 1;/);
  assert.equal(page.match(/showDistrict=\{complexShowDistrict\}/g)?.length, 2, "접힌 5줄 · 펼친 30줄 같은 판정");
  const list = code("app/region/[id]/RegionComplexList.tsx");
  assert.match(list, /showDistrict && s\.regionName \? regionDistrictKey\(s\.regionName\) : null,/);
  assert.match(list, /<li key=\{`\$\{s\.regionName\}\|\$\{s\.complexName\}`\}>/);
  assert.match(list, /이 지역에서 수집된 단지별 매매 실거래 없음/);
});
