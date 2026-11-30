/* [1229 · C8·C9] 검색 — 가격 조건 해석(lib/search/price-query) · 결과 없음 기록 보정(lib/search/search-outcome) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fmtEok, parseKoreanAmount, parsePriceQuery } from "@/lib/search/price-query";
import { hasFilter, parseSearchIntent } from "@/lib/search/query-intent";
import { searchOutcome } from "@/lib/search/search-outcome";

const Y = 2026;
const range = (q: string) => {
  const p = parsePriceQuery(q);
  return p ? [p.kind, p.minManwon, p.maxManwon, p.label] : null;
};

test("C8 금액 — 억 · 억 아래 자리(천 · 만 · 붙여 쓴 숫자) · 원", () => {
  assert.equal(parseKoreanAmount("50억"), 500000);
  assert.equal(parseKoreanAmount("9.5억"), 95000);
  assert.equal(parseKoreanAmount("15억5천"), 155000);
  assert.equal(parseKoreanAmount("15억 5천만원"), 155000);
  assert.equal(parseKoreanAmount("15억5000"), 155000);
  assert.equal(parseKoreanAmount("15억 5000만"), 155000);
  assert.equal(parseKoreanAmount("15억5"), 155000, "붙여 쓴 한 자리는 천");
  assert.equal(parseKoreanAmount("5천만원"), null, "억이 없으면 가격 말로 읽지 않는다");
  assert.equal(parseKoreanAmount("래미안"), null);
  assert.equal(fmtEok(155000), "15.5억");
  assert.equal(fmtEok(9000), "9천만");
});

test("C8 가격 말 — 안팎 · 이하 · 미만 · 이상 · 초과 · 범위 · 대", () => {
  assert.deepEqual(range("50억"), ["around", 450000, 550000, "50억 안팎"]);
  assert.deepEqual(range("50억 이하"), ["max", null, 500000, "50억 이하"]);
  assert.deepEqual(range("10억 미만"), ["max", null, 99999, "10억 미만"]);
  assert.deepEqual(range("20억 이상"), ["min", 200000, null, "20억 이상"]);
  assert.deepEqual(range("20억 넘는"), ["min", 200001, null, "20억 초과"]);
  assert.deepEqual(range("30억~40억"), ["range", 300000, 400000, "30억~40억"]);
  assert.deepEqual(range("30~40억"), ["range", 300000, 400000, "30억~40억"]);
  assert.deepEqual(range("40억-30억"), ["range", 300000, 400000, "30억~40억"], "거꾸로 써도 낮은 값부터");
  assert.deepEqual(range("30억에서 40억 사이"), ["range", 300000, 400000, "30억~40억"]);
  assert.deepEqual(range("15억5천"), ["around", 139500, 170500, "15.5억 안팎"]);
  assert.deepEqual(range("9억대"), ["decade", 90000, 99999, "9억대"], "9억대 = 9억 ~ 10억 미만");
  assert.deepEqual(range("20억대"), ["decade", 200000, 299999, "20억대"], "10억 단위는 10억 폭(1026d 그대로)");
  assert.deepEqual(range("9억대 초반"), ["decade", 90000, 92999, "9억대 초반"]);
  assert.deepEqual(range("약 20억"), ["around", 180000, 220000, "20억 안팎"]);
  assert.deepEqual(range("50억 정도"), ["around", 450000, 550000, "50억 안팎"]);
  assert.deepEqual(range("최대 12억"), ["max", null, 120000, "12억 이하"]);
  assert.deepEqual(range("~10억"), ["max", null, 100000, "10억 이하"]);
  assert.deepEqual(range("10억~"), ["min", 100000, null, "10억 이상"]);
  assert.equal(range("마포 신축"), null);
  const p = parsePriceQuery("50억");
  assert.equal(p?.minKrw, 4_500_000_000);
  assert.equal(p?.maxKrw, 5_500_000_000);
});

test("C8 실제 검색어 — '서초구 서초동 45평 50억' 은 지역 · 평형 · 가격으로 갈린다", () => {
  const p = parseSearchIntent("서초구 서초동 45평 50억", Y);
  assert.deepEqual(p.rest, ["서초구", "서초동"]);
  assert.deepEqual(p.areaBands, ["85-102", "102-135"]);
  assert.equal(p.minPrice, 450000);
  assert.equal(p.maxPrice, 550000);
  assert.ok(hasFilter(p));
  assert.deepEqual(
    p.chips.map((c) => c.label),
    ["40평대 · 전용 85~135㎡ 거래", "평균 매매 50억 안팎"],
  );
  assert.equal(p.chips[1].token, "50억", "칩 ✕ 가 검색어에서 뺄 원문");
});

test("C8 꾸밈말은 이름 낱말로 남지 않는다 — 0건의 원인이었다", () => {
  assert.deepEqual(parseSearchIntent("반포 50억 짜리", Y).rest, ["반포"]);
  assert.deepEqual(parseSearchIntent("잠실 15억5000", Y).rest, ["잠실"]);
  assert.deepEqual(parseSearchIntent("약 20억 잠실", Y).rest, ["잠실"]);
  assert.deepEqual(parseSearchIntent("10억 이하로 분당", Y).rest, ["분당"]);
  assert.deepEqual(parseSearchIntent("30억에서 40억 사이 대치동", Y).rest, ["대치동"]);
  /* 뒤에 붙은 다른 낱말은 꾸밈말이 아니다("선릉" 의 "선") */
  assert.deepEqual(parseSearchIntent("50억 선릉", Y).rest, ["선릉"]);
  /* 붙여 쓴 평형은 억 아래 자리가 아니다 */
  const g = parseSearchIntent("50억45평", Y);
  assert.equal(g.maxPrice, 550000);
  assert.deepEqual(g.areaBands, ["85-102", "102-135"]);
});

test("C8 두 가격 말은 겹친다 · 전세면 매매가로 거르지 않는다", () => {
  const b = parseSearchIntent("20억 이상 30억 이하", Y);
  assert.deepEqual([b.minPrice, b.maxPrice], [200000, 300000]);
  const r = parseSearchIntent("전세 5억 잠실", Y);
  assert.equal(r.minPrice, undefined);
  assert.equal(r.maxPrice, undefined);
  assert.ok(r.unsupported.some((c) => c.label === "5억 안팎(매매가로만 걸러요)"));
});

test("C8 해석은 한 곳 — query-intent 는 price-query 규칙을 쓴다(정규식 복제 없음)", () => {
  const src = readFileSync("lib/search/query-intent.ts", "utf8");
  assert.match(src, /import \{ PRICE_RULES \} from "\.\/price-query"/);
  assert.doesNotMatch(src, /function eokToManwon/);
});

test("C9 무엇을 보였나 — 후보를 보였으면 none 이 아니다", () => {
  const base = { sureComplexes: 0, fuzzyComplexes: 0, suggestions: 0, others: 0, failed: 0 };
  assert.equal(searchOutcome(base), "none");
  assert.equal(searchOutcome({ ...base, suggestions: 3 }), "fuzzy", "혹시 이 단지? 후보를 보였다");
  assert.equal(searchOutcome({ ...base, fuzzyComplexes: 2 }), "fuzzy");
  assert.equal(searchOutcome({ ...base, sureComplexes: 1, fuzzyComplexes: 2 }), "results");
  assert.equal(searchOutcome({ ...base, others: 1 }), "results");
  assert.equal(searchOutcome({ ...base, failed: 1 }), null, "실패면 없음인지 모른다 — 적지 않는다");
});

test("C9 화면 — search_no_result 는 정말 0건일 때만 · 후보를 보였으면 search_fuzzy_result", () => {
  const src = readFileSync("app/search/search-client.tsx", "utf8");
  assert.match(src, /searchOutcome\(\{/);
  assert.match(src, /suggestions: suggestionCount/);
  assert.match(src, /if \(outcome === "none"\) \{\s*trackPlatformEvent\(\{\s*eventName: "search_no_result"/);
  assert.match(src, /eventName: "search_fuzzy_result"/);
  assert.doesNotMatch(src, /fuzzyOnly: complexesAll/);
});

test("C9 서버 — 후보(suggested)를 보인 0건은 fuzzy_only=true 로 적는다", () => {
  const src = readFileSync("app/api/search/unified/route.ts", "utf8");
  assert.match(src, /suggestions: suggested\.rows\.length/);
  assert.match(src, /const fuzzyOnly = outcome === "fuzzy"/);
  assert.match(src, /outcome === "none" \|\| fuzzyOnly/);
});
