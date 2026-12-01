/* [1233] 소유자 "집계 리포트 진행" — 구가 나뉜 시(부천) · 가중 평균 · 백필 달 목록 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { marketRegionNameCandidates } from "../../lib/market/region-name-candidates";

test("[1233] 부천시 — 실거래는 세 구(원미 · 소사 · 오정)로 함께 찾는다", () => {
  assert.deepEqual(marketRegionNameCandidates("bucheon", "부천시"), ["부천시", "부천 원미구", "부천 소사구", "부천 오정구"]);
  assert.deepEqual(marketRegionNameCandidates("suwon", "수원시"), ["수원시"], "다른 시는 그대로");
});

test("[1233] 월간 리포트 평균 매매가 — 여러 행이면 거래 수 가중", () => {
  const src = readFileSync("lib/region/monthly-report.ts", "utf8");
  assert.match(src, /avgSum \+= avg \* cnt;/);
  assert.match(src, /avgDealKrw = Math\.round\(avgSum \/ avgN\);/);
});

test("[1233] 데이터 백필 워크플로 — 계약월 목록(months_list) · 형식 검사", () => {
  const wf = readFileSync(".github/workflows/backfill.yml", "utf8");
  assert.match(wf, /months_list:/);
  assert.match(wf, /LIST="\$\{\{ github\.event\.inputs\.months_list \}\}"/);
  assert.match(wf, /case "\$YM" in \[0-9\]\[0-9\]\[0-9\]\[0-9\]\[0-9\]\[0-9\]\) ;;/);
});
