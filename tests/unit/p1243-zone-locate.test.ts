/* [1243] 소유자 "서울 및 경기도에 집중해서 추가수집" — 경기 재건축 구역명 표기 차이를 흡수한 단지 짝짓기 · 로마 숫자 동 이름 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { complexKeyVariants, dongCandidates, pickComplexPointLoose, romanToDigits } from "../../lib/redevelopment/zone-locate";

const pt = (name: string, lat = 37.4, lng = 127) => ({ name, lat, lng });

test("[1243] 시 이름 접두 · 단지/구역 꼬리 · 두 단지 묶음 · 괄호 속 단지", () => {
  assert.ok(complexKeyVariants("과천주공5단지", "과천시").includes("주공5"));
  assert.ok(complexKeyVariants("주공10단지구역", "과천시").includes("주공10"));
  assert.ok(complexKeyVariants("철산주공8,9단지", "광명시").includes("철산주공8"));
  assert.ok(complexKeyVariants("하안주공1·2단지", "광명시").includes("하안주공1"));
  assert.ok(complexKeyVariants("영통2구역(매탄주공4,5단지)", "수원영통구").includes("매탄주공4"));
  /* 숫자만 · 2자 이하는 버린다 */
  assert.deepEqual(complexKeyVariants("113-6", "수원권선구"), []);
});

test("[1243] 느슨한 짝 — 같은 구 안에서 꼭 하나일 때만", () => {
  const gc = [pt("주공10"), pt("주공5"), pt("주공8"), pt("주공9")];
  assert.equal(pickComplexPointLoose("과천주공5단지", "과천시", gc)?.name, "주공5");
  assert.equal(pickComplexPointLoose("주공8,9단지구역", "과천시", gc)?.name, "주공8");
  assert.equal(pickComplexPointLoose("주공4단지구역", "과천시", gc), null, "없는 단지는 찍지 않는다");
  assert.equal(pickComplexPointLoose("현대아파트", "안양동안구", [pt("현대"), pt("현대")]), null, "이름이 둘이면 고르지 않는다");
});

test("[1243] 로마 숫자 → 숫자 · 동 이름 후보", () => {
  assert.equal(romanToDigits("행신Ⅰ-1구역"), "행신1-1구역");
  assert.deepEqual(dongCandidates("행신Ⅰ-1구역", "고양덕양구"), ["행신동", "행신리"]);
  assert.deepEqual(dongCandidates("관산Ⅱ-1구역(새서울아파트)", "고양덕양구"), ["관산동", "관산리"]);
});

test("[1243] 이미 실린 구역은 쪽으로 나눠 다 읽는다(1,000행 상한에 잘리지 않게)", async () => {
  const { readFileSync } = await import("node:fs");
  const r = readFileSync("lib/redevelopment/zone-locate-run.ts", "utf8");
  assert.doesNotMatch(r, /select\("id,name,sido,sigungu,lat,lng,address"\)\.limit\(5000\)/);
  assert.match(r, /select\("id,name,sido,sigungu,lat,lng,address"\)\.order\("id"\)\.range\(from, from \+ 999\)/);
});
