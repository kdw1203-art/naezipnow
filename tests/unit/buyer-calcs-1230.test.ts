import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountPoints,
  computeAcquisitionTax,
  contribution,
  dependentPoints,
  homelessPoints,
  subscriptionScore,
  type AcqTaxInput,
} from "../../lib/finance/buyer-calcs.ts";
import { ADSENSE_MOBILE_DELAY_MS } from "../../lib/ads/adsense-boot.ts";
import { readFileSync } from "node:fs";

const base: AcqTaxInput = { priceManwon: 85_000, houses: 1, adjusted: true, temporary2: false, over85: false, firstHome: false };
const r = (x: number) => Math.round(x);

/* [1230] 취득세 — 세목별로 손계산과 같다 */
test("취득세 1주택 6~9억 구간: 8.5억 → 취득세 2,267만 · 교육세 227만 · 합계 2,493만", () => {
  const t = computeAcquisitionTax(base);
  assert.equal(r(t.acquisitionTax), 2267);
  assert.equal(r(t.educationTax), 227);
  assert.equal(t.ruralTax, 0);
  assert.equal(r(t.total), 2493);
  assert.equal(t.heavy, false);
});

test("취득세 경계: 6억 1% · 9억 3% · 9억 초과 85㎡ 초과는 농특세 0.2%", () => {
  assert.equal(computeAcquisitionTax({ ...base, priceManwon: 60_000 }).rate, 0.01);
  assert.ok(Math.abs(computeAcquisitionTax({ ...base, priceManwon: 90_000 }).rate - 0.03) < 1e-12);
  const t = computeAcquisitionTax({ ...base, priceManwon: 100_000, over85: true });
  assert.equal(r(t.total), 3000 + 300 + 200);
});

test("생애최초: 6억 → 취득세 600−200=400 · 교육세 60×(1−1/3)=40 · 12억 초과는 감면 없음", () => {
  const t = computeAcquisitionTax({ ...base, priceManwon: 60_000, firstHome: true });
  assert.equal(r(t.acquisitionTax), 400);
  assert.equal(r(t.educationTax), 40);
  assert.equal(r(t.total), 440);
  const over = computeAcquisitionTax({ ...base, priceManwon: 130_000, firstHome: true });
  assert.equal(over.firstHomeRelief, 0);
  assert.equal(over.firstHomeOverCap, true);
  const big = computeAcquisitionTax({ ...base, priceManwon: 60_000, firstHome: true, over85: true });
  assert.equal(r(big.ruralTax), 120 + 40, "85㎡ 초과면 감면세액 20% 농특세");
});

test("중과: 조정 2주택 8% · 일시적 2주택은 일반 · 조정 3주택 12% · 비조정 2주택 일반 · 비조정 3주택 8% · 4주택 12%", () => {
  const c2 = computeAcquisitionTax({ ...base, priceManwon: 100_000, houses: 2, over85: true });
  assert.equal(r(c2.total), 8000 + 400 + 600);
  assert.equal(computeAcquisitionTax({ ...base, houses: 2, temporary2: true }).heavy, false);
  const c3 = computeAcquisitionTax({ ...base, priceManwon: 100_000, houses: 3, over85: true });
  assert.equal(r(c3.total), 12000 + 400 + 1000);
  assert.equal(computeAcquisitionTax({ ...base, houses: 2, adjusted: false }).heavy, false);
  assert.equal(computeAcquisitionTax({ ...base, houses: 3, adjusted: false }).rate, 0.08);
  assert.equal(computeAcquisitionTax({ ...base, houses: 4, adjusted: false }).rate, 0.12);
  assert.equal(computeAcquisitionTax({ ...base, houses: 2, firstHome: true }).firstHomeRelief, 0, "다주택엔 생애최초 없음");
});

test("청약 가점: 항목별 경계와 84점 만점", () => {
  assert.equal(homelessPoints(0, true), 2);
  assert.equal(homelessPoints(1, true), 4);
  assert.equal(homelessPoints(14, true), 30);
  assert.equal(homelessPoints(15, true), 32);
  assert.equal(homelessPoints(30, true), 32);
  assert.equal(homelessPoints(10, false), 0);
  assert.equal(dependentPoints(0), 5);
  assert.equal(dependentPoints(3), 20);
  assert.equal(dependentPoints(9), 35);
  assert.equal(accountPoints(5), 1);
  assert.equal(accountPoints(6), 2);
  assert.equal(accountPoints(12), 3);
  assert.equal(accountPoints(14 * 12), 16);
  assert.equal(accountPoints(15 * 12), 17);
  assert.equal(subscriptionScore({ homeless: true, homelessYears: 20, dependents: 6, accountMonths: 200 }).total, 84);
});

test("분담금: 권리가액 = 평가액 × 비례율 · 음수면 환급", () => {
  const a = contribution({ appraisalManwon: 50_000, ratioPct: 100, memberPriceManwon: 80_000 });
  assert.equal(a.rights, 50_000);
  assert.equal(a.due, 30_000);
  const b = contribution({ appraisalManwon: 90_000, ratioPct: 110, memberPriceManwon: 80_000 });
  assert.equal(Math.round(b.rights), 99_000);
  assert.equal(Math.round(b.due), -19_000);
});

test("애드센스·GA4 집계 — 폰 지연 8초 · 동의 모드(미결정은 denied 로 싣고, 거절은 안 싣는다 · 광고 저장소는 안 건드린다)", () => {
  assert.equal(ADSENSE_MOBILE_DELAY_MS, 8_000);
  const s = readFileSync(new URL("../../components/ga4-gtag-loader.tsx", import.meta.url), "utf8");
  assert.match(s, /window\.gtag\("consent", "default", \{\s*analytics_storage: granted \? "granted" : "denied"/);
  assert.match(s, /state\.status === "undecided" \|\| granted\) && !refused/);
  assert.doesNotMatch(s, /ad_storage:\s*"denied"/);
  assert.ok(s.indexOf('"consent", "default"') < s.indexOf('"config", GA4_ID'), "동의 기본값이 config 보다 먼저");
});

test("리뷰 반영 — 거절하면 GA 진입점을 걷고, 청약 합계는 세 칸이 다 찰 때만", () => {
  const s = readFileSync(new URL("../../components/ga4-gtag-loader.tsx", import.meta.url), "utf8");
  const i = s.indexOf("} else if (refused) {");
  assert.ok(i > 0);
  const seg = s.slice(i, s.indexOf("}, [granted, refused, enabled]);", i));
  assert.match(seg, /ga-disable-\$\{GA4_ID\}/);
  assert.match(seg, /window\.gtag = undefined;/);
  const ui = readFileSync(new URL("../../app/calculator/buyer-tools.tsx", import.meta.url), "utf8");
  assert.match(ui, /const ready = \(homeless === "no" \|\| years !== ""\) && deps !== "" && months !== "";/);
});

/* [1231] 양도세 — 손계산과 같다 */
import { basicCgt, capitalGainsTax, type CgtInput } from "../../lib/finance/buyer-calcs.ts";
const cg: CgtInput = { saleManwon: 100_000, acquisitionManwon: 60_000, expensesManwon: 0, holdYears: 5, liveYears: 5, houses: 1, adjustedAtAcquisition: true, adjustedNow: true };

test("양도세: 1주택 12억 이하 2년 보유·거주 → 비과세 0원", () => {
  const t = capitalGainsTax(cg);
  assert.equal(t.exempt, true);
  assert.equal(t.total, 0);
});

test("양도세: 1주택 15억 매도 · 차익 5억 · 10년 보유·거주 → 과세차익 1억 · 장특 80% · 과세표준 1,750만", () => {
  const t = capitalGainsTax({ ...cg, saleManwon: 150_000, acquisitionManwon: 100_000, holdYears: 10, liveYears: 10 });
  assert.equal(Math.round(t.taxableGain), 10_000);
  assert.equal(t.ltcgRate, 0.8);
  assert.equal(Math.round(t.base), 1_750);
  assert.equal(Math.round(t.tax), Math.round(1_750 * 0.15 - 126));
  assert.equal(Math.round(t.local * 10), Math.round(t.tax));
});

test("양도세: 조정지역 취득 1주택이 거주 2년 미만이면 비과세 아님 · 장특은 표1(연 2%)", () => {
  const t = capitalGainsTax({ ...cg, liveYears: 1 });
  assert.equal(t.exemptEligible, false);
  assert.ok(Math.abs(t.ltcgRate - 0.1) < 1e-12);
});

test("양도세: 조정 2주택 +20%p 중과 · 장특 없음 / 3주택 +30%p / 비조정이면 중과 없음", () => {
  const two = capitalGainsTax({ ...cg, houses: 2 });
  assert.equal(two.heavy, true);
  assert.equal(two.ltcg, 0);
  assert.equal(Math.round(two.tax), Math.round(basicCgt(40_000 - 250, 0.2)));
  assert.equal(Math.round(capitalGainsTax({ ...cg, houses: 3 }).tax), Math.round(basicCgt(40_000 - 250, 0.3)));
  assert.equal(capitalGainsTax({ ...cg, houses: 2, adjustedNow: false }).heavy, false);
});

test("양도세: 단기 — 1년 미만 70% · 2년 미만 60%(기본세율보다 크면)", () => {
  const t = capitalGainsTax({ ...cg, houses: 2, adjustedNow: false, holdYears: 0.5, liveYears: 0 });
  assert.equal(t.rateLabel, "단기 70%");
  assert.equal(Math.round(t.tax), Math.round((40_000 - 250) * 0.7));
  assert.equal(capitalGainsTax({ ...cg, houses: 2, adjustedNow: false, holdYears: 1.5, liveYears: 0 }).rateLabel, "단기 60%");
});

test("기본세율 누진 경계: 1,400만 84만 · 5,000만 624만 · 10억 3억 8,406만", () => {
  assert.equal(Math.round(basicCgt(1_400)), 84);
  assert.equal(Math.round(basicCgt(5_000)), 624);
  assert.equal(Math.round(basicCgt(100_000)), 38_406);
});
