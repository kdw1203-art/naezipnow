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
  kind: "new_high", area: "seoul", rank: 1, regionName: "서울 중랑구", complexName: "동성아파트", areaM2: 59.9, floor: 9,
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
  /* [1229 · B5] 서울 구 묶음 칩(gus) 추가 */
  assert.match(page, /<TodayTabs tabs=\{DEAL_CARD_TABS\} areas=\{DEAL_CARD_AREAS\} gus=\{DEAL_CARD_GUS\} panels=\{panels\} \/>/);
  assert.match(page, /export const revalidate = 3600;/);
  const home = code("app/page.tsx");
  /* [1231] 홈 = 실거래 · 신고가 두 줄(자동 슬라이드) — 각 줄 "전체 ›" 는 /today 그 탭 */
  assert.match(home, /href: "\/today\?tab=latest"/);
  assert.match(home, /href: "\/today\?tab=new_high"/);
  assert.match(home, /seoulFirst\("new_high"\)/);
  const mig = readFileSync("supabase/migrations/20261130090000_home_deal_cards.sql", "utf8");
  assert.match(mig, /cron\.schedule\('home-deal-cards-refresh', '17 \*\/6 \* \* \*'/);
  assert.match(mig, /grant execute on function public\.home_deal_cards\(\) to anon, authenticated;/);
  assert.match(mig, /<> '직거래'/);
});

test("[1225] 지역 칩 — 서울 · 경기·인천 · 지방 · CSS 거르개 · 홈은 서울 먼저 · 메뉴 입구", async () => {
  const { DEAL_CARD_AREAS } = await import("../../lib/market/deal-cards-view");
  assert.deepEqual(DEAL_CARD_AREAS.map((a) => a.label), ["서울", "경기·인천", "지방"]);
  const css = readFileSync("app/globals.css", "utf8");
  for (const a of ["seoul", "metro", "other"]) assert.ok(css.includes(`.deal-area-scope[data-area-filter="${a}"] [data-area]:not([data-area="${a}"])`), a);
  /* [1229 · B5] 서울 카드에 구 묶음 · 순위 20 안 표시 */
  assert.match(code("app/components/deals/DealCard.tsx"), /<li className="min-w-0" data-area=\{v\.area\} data-gu=\{v\.gu \?\? undefined\} data-top=\{v\.top \? "" : undefined\}>/);
  assert.match(code("app/today/TodayTabs.tsx"), /className="deal-area-scope" data-area-filter=\{area\}/);
  /* [1231] 서울 먼저(순위 20 안) · 경기·인천으로 채움 — 실거래 · 신고가 같은 규칙 */
  assert.match(code("app/page.tsx"), /r\.kind === kind && r\.area === "seoul" && r\.rank <= 20/);
  assert.match(readFileSync("app/components/nav-data.ts", "utf8"), /\{ label: "오늘의 실거래", href: "\/today" \}/);
  const mig = readFileSync("supabase/migrations/20261130100000_home_deal_cards_area.sql", "utf8");
  assert.match(mig, /primary key \(kind, area, rank\)/);
  assert.match(mig, /delete from ops\.home_deal_cards where rank > 20;/);
});

test("[1226] 홈 정리정돈(PC) — 노트 쓰기 한 줄 · 내 최근 노트 6칸 · 같은 제목 꼴", () => {
  const nss = code("app/components/home/NoteStartSearch.tsx");
  assert.match(nss, /<div className="flex flex-col gap-2\.5 md:flex-row md:flex-wrap md:items-center md:gap-3">/);
  assert.match(nss, /md:min-w-0 md:flex-1/);
  assert.doesNotMatch(code("app/page.tsx"), /md:max-w-\[560px\]/);
  const mine = code("app/components/home/HomeMine.tsx");
  /* [1235] 소유자 "규칙성 · 크기 통일" — 각 줄이 홈 공용 섹션 간격(HOME_SECTION)을 쓴다 */
  assert.match(mine, /<section aria-label="이어서 쓰기" className="flex flex-col">/);
  assert.equal((mine.match(/className=\{HOME_SECTION\}/g) ?? []).length, 2);
  assert.match(mine, /<h2 className=\{HOME_TITLE\}>내 최근 노트<\/h2>/);
  assert.match(mine, /md:grid-cols-6/);
});

test("[1228] 단추 색 — 채움 · 테두리 단추를 브랜드 면으로(다크는 뒤집음 · 도구 색은 그대로)", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const blk = css.slice(css.lastIndexOf("[1228]"));
  assert.match(blk, /:root \{\s*--primary-fill: var\(--brand-navy\);\s*--on-primary-fill: var\(--surface\);/);
  assert.match(blk, /html\.dark \{\s*--primary-fill: var\(--ink\);\s*--on-primary-fill: var\(--surface\);/);
  assert.match(blk, /\.tool-scope \{\s*--on-primary-fill: var\(--on-dark\);\s*--btn-line: var\(--primary\);/);
  assert.match(blk, /\.btn-outline \{\s*border-color: var\(--btn-line\);\s*color: var\(--btn-line\);/);
  assert.match(blk, /:is\(a, button\)\.bg-primary\.text-white/);
});

test("[1229] 머리 '노트 쓰기' — 홈 · 공개 노트 · 작성 화면에서는 감춘다(본문 단추와 중복)", () => {
  const src = readFileSync(new URL("../../app/components/Header.tsx", import.meta.url), "utf8");
  assert.match(src, /const HIDE_HEADER_WRITE = new Set\(\["\/", "\/notes", "\/notes\/new"\]\);/);
  assert.match(src, /\{!HIDE_HEADER_WRITE\.has\(pathname \?\? ""\) && \(\s*<Link\s+href="\/notes\/new"/);
});

test("[1229 · B5 · B6] 서울 구 묶음 칩 · 카드 → 단지 실거래 탭", async () => {
  const { DEAL_CARD_GUS, dealCardHref } = await import("../../lib/market/deal-cards-view");
  assert.deepEqual(DEAL_CARD_GUS.map((g) => g.label), ["강남3구", "마용성", "노도강", "그 외"]);
  const base = { kind: "latest" as const, area: "seoul" as const, rank: 25, regionName: "서울 송파구", complexName: "헬리오시티", areaM2: 84.9, floor: 12, priceMan: 230000, contractYm: "202611", contractDay: 20, prevPriceMan: null, prevMaxMan: null, monthMedianMan: null, trades30d: 3, guGroup: "gn3" as const };
  const v = toDealCardView(base);
  assert.equal(v.gu, "gn3");
  assert.equal(v.top, false, "서울 순위 20 밖 = 서울 전체 칩에는 안 보임");
  assert.match(v.href, /\?tab=price$/);
  assert.equal(toDealCardView({ ...base, area: "metro", rank: 3 }).gu, null);
  assert.equal(dealCardHref("", ""), "/complex");
  const css = readFileSync("app/globals.css", "utf8");
  assert.ok(css.includes('.deal-area-scope[data-gu-filter="all"] [data-gu]:not([data-gu="all"]):not([data-top])'));
  for (const g of ["gn3", "mys", "ndg", "etc"]) assert.ok(css.includes(`.deal-area-scope[data-gu-filter="${g}"] [data-gu]:not([data-gu="${g}"])`), g);
  const tabs = code("app/today/TodayTabs.tsx");
  assert.match(tabs, /data-gu-filter=\{area === "seoul" \? gu : "all"\}/);
  assert.match(tabs, /\{area === "seoul" && gus\.length > 0 && \(/);
  const mig = readFileSync("supabase/migrations/20261130120000_home_deal_cards_gu_group.sql", "utf8");
  assert.match(mig, /delete from ops\.home_deal_cards where rank > 20 and \(group_rank is null or group_rank > 20\);/);
  assert.match(code("lib/market/deal-cards.ts"), /"home-deal-cards-v3"/);
});

test("[1229 · A2] 단지 머리 배지 — 이 단지가 신고가 · 거래 많은 표에 들 때만", async () => {
  const { complexDealSignals } = await import("../../lib/market/deal-cards-view");
  const row = { kind: "new_high" as const, area: "seoul" as const, rank: 2, regionName: "서울 송파구", complexName: "헬리오시티", areaM2: 84.9, floor: 12, priceMan: 235000, contractYm: "202611", contractDay: 7, prevPriceMan: null, prevMaxMan: 230000, monthMedianMan: null, trades30d: 9 };
  const rows = [row, { ...row, kind: "busy" as const, rank: 3 }, { ...row, complexName: "다른단지" }];
  const s = complexDealSignals(rows, "서울 송파구", "헬리오시티");
  assert.deepEqual(s.map((x) => x.label), ["역대 최고가 23억 5,000 · 26.11.07 · 85㎡", "30일 거래 9건 · 서울 3위"]);
  assert.equal(s[0].href, "/today?tab=new_high&area=seoul");
  assert.deepEqual(complexDealSignals(rows, "서울 강남구", "헬리오시티"), [], "다른 지역 같은 이름은 아님");
  /* 단지 화면(7일 ISR)에서 1시간 캐시를 읽지 않는다 — 화면 밖 API 로 */
  const page = readFileSync("app/complex/[id]/page.tsx", "utf8");
  assert.match(page, /<ComplexDealBadges complexId=\{complexId\} \/>/);
  assert.doesNotMatch(page, /loadDealCards/);
  assert.match(readFileSync("app/api/deal-signals/route.ts", "utf8"), /complexDealSignals\(rows, key\.region, key\.name\)/);
});

test("[1229 · A3·A4] 지역 카드 — 신고가 먼저 · 단지 한 장 · 지금 단지 빼기 · 화면 밖 API", async () => {
  const { pickRegionCards } = await import("../../lib/market/deal-cards-view");
  const b = { area: "other" as const, regionName: "서울 송파구", areaM2: 84, floor: 3, priceMan: 100000, contractYm: "202611", contractDay: 1, prevPriceMan: null, prevMaxMan: null, monthMedianMan: null, trades30d: 2 };
  const rows = [
    { ...b, kind: "new_high" as const, rank: 1, complexName: "A" },
    { ...b, kind: "new_high" as const, rank: 2, complexName: "B" },
    { ...b, kind: "new_high" as const, rank: 3, complexName: "C" },
    { ...b, kind: "latest" as const, rank: 1, complexName: "A" },
    { ...b, kind: "latest" as const, rank: 2, complexName: "D" },
    { ...b, kind: "latest" as const, rank: 3, complexName: "E" },
  ];
  assert.deepEqual(pickRegionCards(rows).map((r) => `${r.kind}:${r.complexName}`), ["new_high:A", "new_high:B", "latest:D", "latest:E"]);
  assert.deepEqual(pickRegionCards(rows, 4, "A").map((r) => r.complexName), ["B", "D", "E", "C"]);
  assert.deepEqual(pickRegionCards([]), []);
  /* 7일 ISR 화면은 1시간 재료를 렌더에서 읽지 않는다 */
  for (const f of ["app/tx/[region]/page.tsx", "app/complex/[id]/page.tsx"]) {
    const src = readFileSync(f, "utf8");
    /* [1256] 단지 화면은 자리 틀(fallback)을 함께 넘겨 여러 줄로 쓴다 — 줄바꿈도 받는다 */
    assert.match(src, /<RegionDealCards(Lazy)?\s+region=/, f);
    assert.doesNotMatch(src, /loadRegionDealCards|loadDealCards/, f);
  }
  assert.match(readFileSync("app/api/region-deals/route.ts", "utf8"), /s-maxage=3600/);
  assert.match(readFileSync("supabase/migrations/20261130130000_region_deal_cards.sql", "utf8"), /cron\.schedule\('region-deal-cards-refresh', '27 \*\/6 \* \* \*'/);
});
