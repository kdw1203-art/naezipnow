/* [1213 간결] 지역 화면 · 홈 — 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결하게 · 내용은 직관적으로"
   + "기능 레이어가 너무 깊게 들어가지 않도록". 소스 잠금(정규식) + 순수 함수. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("10 · 더보기 줄 → 머리 카드 안 칩(한 번에) · 같은 가용성 규칙", async () => {
  const tabs = strip(read("app/components/region/RegionTabs.tsx"));
  assert.doesNotMatch(tabs, />더보기</, "탭 아래 더보기 줄 없음");
  const { overviewMoreTabs } = await import("../../lib/region/region-tabs");
  assert.deepEqual(overviewMoreTabs({ id: "gangnam", txSlug: "서울 강남구", hasTemperature: true }).map((t) => t.label), ["시장 온도", "월간 리포트", "임장 가이드"]);
  assert.deepEqual(overviewMoreTabs({ id: "x", txSlug: null, hasTemperature: false }).map((t) => t.key), ["report"]);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.match(page, /overviewMoreTabs\(\{ id: catalogEntry\.id, txSlug: txBandRegion\?\.slug \?\? null, hasTemperature: Boolean\(tempRegion\) \}\)/);
  const hero = strip(read("app/region/[id]/RegionHero.tsx"));
  assert.match(hero, /<nav aria-label=\{`\$\{name\} 더보기`\}/);
});

test("25 · 26 · 머리 = '강남구 · 26.10' + 전월 대비 꼬리표 · 큰 숫자 하나 + 세 칸(홈 F 와 같은 조각) · 칸 설명은 푸터", () => {
  const hero = strip(read("app/region/[id]/RegionHero.tsx"));
  assert.match(hero, /\{ymLabel \? ` · \$\{ymLabel\}` : ""\}/);
  assert.match(hero, />전월 대비<\/span>/);
  assert.match(hero, /<MarketFigures\s/);
  assert.match(hero, /\{regionHeroNotes\(overview\)\}/, "ⓘ · 발 줄은 그대로 푸터로");
  assert.doesNotMatch(hero, /grid grid-cols-2 gap-2 md:grid-cols-4">\{tiles\}/, "2×2 칸 없음");
  const board = strip(read("app/components/home/HomeMarketBoard.tsx"));
  assert.match(board, /marketFigureParts\(overview\)/);
  assert.match(board, /<MarketFigures\s/);
  const mf = read("app/components/home/MarketFigures.tsx");
  assert.match(mf, /grid border-t border-\[rgba\(246,241,231,0\.18\)\] pt-3\.5/);
});

test("26 · marketFigureParts — 지수가 큰 숫자 · 기준 달이 다른 칸은 'N월' · 값 없는 칸 없음", async () => {
  const { marketFigureParts } = await import("../../app/components/home/market-figures");
  const base = { volumeOpen: [], headline: null, headlineCaption: null, subline: null, hasReb: true, narrative: [], citeLine: null };
  const r = marketFigureParts({
    ...base,
    index: { value: 96.7, ym: "202610", momPct: -1.8, yoyPct: null },
    jeonse: { value: 44.5, ym: "202610", ppChange: 0.9 },
    volume: { ym: "202609", count: 123, momPct: 33.7 },
    avgPrice: { krw: 2.72e9, ym: "202610", basis: "reb", trades: null },
  });
  assert.equal(r.big?.value, "96.7");
  assert.equal(r.big?.delta, "▼1.8%");
  assert.equal(r.ymLabel, "26.10");
  assert.deepEqual(r.cells.map((c) => c.label), ["평균가", "전세가율", "거래량 9월"]);
  assert.equal(r.cells[1].delta, "▲0.9%p");
  const noIdx = marketFigureParts({ ...base, index: null, jeonse: null, avgPrice: null, volume: { ym: "202609", count: 5, momPct: null } });
  assert.equal(noIdx.big?.key, "volume");
  assert.equal(noIdx.cells.length, 0);
});

test("27 · 다른 지역 = 탭 줄 오른쪽 '바꾸기' 하나 · 펼치면 검색 + 지도 한 겹(지도 안 검색칸은 겹치지 않게 숨김)", () => {
  const tabs = strip(read("app/components/region/RegionTabs.tsx"));
  assert.match(tabs, /<RegionSwitcher markers=\{switchMarkers\} currentName=\{info\.name\} defaultSido=\{info\.city \?\? "서울"\}>\s*<nav/);
  const sw = strip(read("app/components/region/RegionSwitcher.tsx"));
  assert.match(sw, /\{open \? "닫기" : "바꾸기"\}/);
  assert.match(sw, /aria-expanded=\{open\}/);
  assert.match(sw, /hideSearch/);
  assert.match(strip(read("app/components/region/RegionMapPicker.tsx")), /\{!hideSearch && \(/);
});

test("28 · 29 · 30 · 지도 링크 + 단추 → 단추 하나 · 시세 흐름 카드의 중복 링크 없음 · 단지 5줄 + 전체", () => {
  const hero = strip(read("app/region/[id]/RegionHero.tsx"));
  assert.doesNotMatch(hero, /단지 보기 ›/);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.match(page, /label: `단지 목록 \$\{/);
  assert.equal((page.match(/className="btn-primary/g) ?? []).length, 1, "채움 단추 하나");
  assert.doesNotMatch(page, /월간 리포트 아카이브 ›/);
  assert.doesNotMatch(page, /시장 온도 주간 기록 보기 →/);
  assert.match(page, /summaries=\{complexSummaries\.slice\(0, 5\)\}/);
  assert.match(page, /canExpand=\{complexSummaries\.length > 5\}/);
  assert.match(strip(read("app/region/[id]/ExpandableComplexRows.tsx")), /`전체 \$\{total\.toLocaleString\("ko-KR"\)\}곳`/);
});

test("14 · 신고 중인 달 = 문장 대신 옅은 범례 한 줄(거래량 · 전월세)", async () => {
  const trends = read("app/region/[id]/region-trends.ts");
  assert.doesNotMatch(trends, /선에서 뺐어요/);
  assert.match(trends, /pending,/);
  assert.match(strip(read("app/region/[id]/RegionTrendCard.tsx")), /<PendingLegend points=\{cur\.pending\}/);
  const leg = read("app/region/[id]/PendingLegend.tsx");
  assert.match(leg, /opacity-40/);
  assert.match(leg, /신고 중/);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.doesNotMatch(page, /= 신고 기한 내\(계약 후 30일\) · 그래프 제외/);
  assert.match(page, /<PendingLegend/);
  const { buildRegionTrendDatasets } = await import("../../app/region/[id]/region-trends");
  const months = ["202601", "202602", "202603", "202604", "202605", "202606", "202607", "202608", "202609", "202610", "202611"];
  const ds = buildRegionTrendDatasets({ name: "강남구", indexSeries: [], jeonseSeries: [], volume: months.map((m) => ({ month: m, count: 100 })), now: new Date("2026-11-29T00:00:00Z") });
  const vol = ds.find((d) => d.key === "volume");
  assert.ok(vol && vol.pending && vol.pending.length > 0);
  assert.equal(vol.footnote, "국토교통부 실거래 신고 · 계약월 기준");
});

test("21 · 22 · 23 · 24 · 홈 — 칩 한 줄 · 지도 목록 위 6곳 + 더보기 · 제목만 · 아래 카드 넷 → 둘(지역 탭 카드 · 노트)", () => {
  const hs = read("app/components/home/HomeHeroSearch.tsx");
  assert.match(hs, /scroll-x-hidden-bar mt-3 flex flex-nowrap items-center gap-x-2 overflow-x-auto/);
  assert.doesNotMatch(hs, /md:flex-wrap md:justify-center/);
  const map = strip(read("app/components/home/HomeRegionMap.tsx"));
  assert.match(map, /const LIST_FOLD = 6;/);
  assert.match(map, /`더보기 \$\{inSido\.length - LIST_FOLD\}곳`/);
  assert.match(map, /<FooterNote label=\{`\$\{view\.sido\} 지역 시세 지도`\}>/, "부제는 푸터로");
  const home = strip(read("app/page.tsx"));
  assert.match(home, /<HomeTabCard\s+title="지역"/);
  assert.match(home, /<HomeRecentDeals[\s\S]*?bare\s*\/>/);
  assert.match(home, /<HomeHubLinks regions=\{regions\} complexes=\{activeComplexes\} bare \/>/);
  assert.equal((home.match(/<section className="card/g) ?? []).length, 2, "검색 판 + 공개 임장노트(노트) — 지역 카드 셋은 탭 카드 하나로");
  const card = read("app/components/home/HomeTabCard.tsx");
  assert.match(card, /hidden=\{t\.key !== cur\.key\}/, "안 보이는 탭도 HTML 에(크롤 경로)");
});
