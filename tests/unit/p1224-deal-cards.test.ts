/* [1224] 오늘의 실거래 카드 — 소유자 참고 화면 "탭 + 2열 카드" · 탭 = 거래 많은 · 최근 실거래 · 신고가 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardPrice, cardDiff, cardDistrict, cardSpec, isRecentDeal, toDealCardView, DEAL_CARD_TABS, type DealCardRow } from "../../lib/market/deal-cards-view";

const code = (p: string) => readFileSync(p, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("표기 — 가격 · 차이 · 지역 · 면적/층", () => {
  assert.equal(cardPrice(139000), "13억 9,000");
  assert.equal(cardPrice(120000), "12억");
  assert.equal(cardPrice(9800), "9,800만");
  assert.equal(cardDiff(9000), "+9,000만");
  assert.equal(cardDiff(-14000), "-1억 4,000");
  assert.equal(cardDiff(0), "0");
  assert.equal(cardDistrict("서울 동작구"), "동작구");
  assert.equal(cardDistrict("김해시"), "김해시");
  assert.equal(cardSpec(84.97, 12), "85㎡ · 12층");
  assert.equal(cardSpec(null, null), "");
});

test("새 거래(N) — 계약일 3일 이내만", () => {
  const now = new Date(Date.UTC(2026, 10, 30));
  assert.equal(isRecentDeal("202611", 28, now), true);
  assert.equal(isRecentDeal("202611", 20, now), false);
  assert.equal(isRecentDeal("202611", null, now), false);
});

const base: DealCardRow = {
  kind: "new_high", rank: 1, regionName: "서울 중랑구", complexName: "동성아파트", areaM2: 59.9, floor: 9,
  priceMan: 65000, contractYm: "202611", contractDay: 24, prevPriceMan: 64500, prevMaxMan: 64500, monthMedianMan: null, trades30d: 2,
};

test("탭마다 배지 · 비교 줄 — 없는 값은 줄을 만들지 않는다", () => {
  const nh = toDealCardView(base, new Date(Date.UTC(2026, 10, 30)));
  assert.equal(nh.badge, "역대 최고가");
  assert.equal(nh.price, "매매 6억 5,000");
  assert.deepEqual(nh.lines.map((l) => l.label), ["이전 최고가 대비"], "직전 거래 = 이전 최고가면 한 줄만");
  assert.equal(nh.lines[0].diff, "+500만");
  assert.equal(nh.lines[0].tone, "up");
  const busy = toDealCardView({ ...base, kind: "busy", trades30d: 34, prevPriceMan: 70000, monthMedianMan: 66000 });
  assert.equal(busy.badge, "30일 거래 34건");
  assert.deepEqual(busy.lines.map((l) => [l.label, l.diff, l.tone]), [["직전 거래 대비", "-5,000만", "down"], ["지난달 대비", "-1,000만", "down"]]);
  const latest = toDealCardView({ ...base, kind: "latest", prevPriceMan: null, prevMaxMan: null, monthMedianMan: null, trades30d: 1 });
  assert.equal(latest.badge, "새로 신고된 거래");
  assert.equal(latest.lines.length, 0, "비교 값이 없으면 줄 없음(지어내지 않는다)");
});

test("화면 — /today 탭 셋 · 홈 미리보기 · 캐시 표 마이그레이션", () => {
  assert.deepEqual(DEAL_CARD_TABS.map((t) => t.label), ["거래 많은", "최근 실거래", "신고가"]);
  const page = code("app/today/page.tsx");
  assert.match(page, /<TodayTabs tabs=\{DEAL_CARD_TABS\} panels=\{panels\} \/>/);
  assert.match(page, /export const revalidate = 3600;/);
  const home = code("app/page.tsx");
  assert.match(home, /href="\/today"/);
  assert.match(home, /r\.kind === "new_high"/);
  const mig = readFileSync("supabase/migrations/20261130090000_home_deal_cards.sql", "utf8");
  assert.match(mig, /cron\.schedule\('home-deal-cards-refresh', '17 \*\/6 \* \* \*'/);
  assert.match(mig, /grant execute on function public\.home_deal_cards\(\) to anon, authenticated;/);
  assert.match(mig, /<> '직거래'/);
});
