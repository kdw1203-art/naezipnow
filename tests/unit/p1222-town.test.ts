/* [1222 · 20 · 21 · 22 · 23] 폰 운영 리뷰 — 동네 허브 빈 상태 순서 · 최근 본 동네 한 줄 · 검색 0건 "혹시 이 단지?" · 지도 폰 목록(화면 따라가기 · 정렬) 잠금 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickRecentTown, regionWordsOf } from "../../app/town/recent-town.ts";
import {
  FUZZY_SCORE_FLOOR,
  FUZZY_SUGGEST_MAX,
  bigramDice,
  foldBrandTypos,
  fuzzyNameScore,
  rankFuzzySuggestions,
  suggestKey,
  suggestQueryVariants,
} from "../../lib/search/fuzzy-suggest.ts";
import {
  appendViewportPoints,
  inBounds,
  listPriceLabel,
  mobileListTitle,
  pointToListItem,
  sortMobileList,
} from "../../lib/map/mobile-list.ts";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/* ── 20 동네 허브 0건 ─────────────────────────────────────────────── */

test("20 · 0건이면 고르기가 먼저 · 빈 상태는 그 아래 한 줄 / 글이 있으면 예전 순서", () => {
  const hub = strip(read("app/town/page.tsx"));
  assert.match(hub, /const feedEmpty = cards\.length === 0 && !loadFailed;/, "실패는 0건이 아니다(다시 시도 카드 그대로)");
  assert.equal((hub.match(/<TownFeed\b/g) ?? []).length, 1, "피드 요소는 하나(const feed)");
  assert.match(hub, /compactEmpty=\{feedEmpty\}/);
  const nav = hub.indexOf("<TownCategoryNav />");
  const withPosts = hub.indexOf("{!feedEmpty && feed}");
  const index = hub.indexOf("<TownIndex markers={markers} openList={feedEmpty} />");
  const empty = hub.indexOf('{feedEmpty && <div className="mt-3">{feed}</div>}');
  assert.ok(nav > 0 && nav < withPosts && withPosts < index && index < empty, "카테고리 → (글 있음) 피드 → 고르기 → (0건) 빈 상태");

  const feed = strip(read("app/town/feed-client.tsx"));
  assert.match(feed, /compactEmpty = false,/);
  const line = feed.slice(feed.indexOf("{compactEmpty && !failed && !more && allCards.length === 0 ? ("), feed.indexOf(") : visible.length === 0 ? ("));
  assert.match(line, /<p className="m-0 px-1 t-sub text-text-3">/, "카드 아닌 한 줄");
  assert.match(line, /아직 이웃 글이 없어요 ·/);
  assert.match(line, /href="\/town\/write"[\s\S]*첫 이야기 쓰기 ›/);
  assert.doesNotMatch(line, /card|btn-/, "카드 · 단추 없음");
  /* 다른 빈 상태(관심지역 · 실패 · 더 받을 장)는 예전 카드 그대로 */
  assert.ok(feed.includes('"이웃 글 없음"'));
});

/* ── 21 최근 본 동네 ─────────────────────────────────────────────── */

const CAT = [
  { id: "gangnam", name: "강남구" },
  { id: "jung", name: "중구" },
  { id: "busan-jung", name: "부산 중구" },
  { id: "old", name: "폐지구", retired: "2026-07 분구" },
];
const byId = (id: string) => CAT.find((c) => c.id === id);
const byName = (n: string) => CAT.find((c) => c.name === n);

test("21 · pickRecentTown — 최근 본 지역 · 단지 중 가장 최근 하나 · 폐지 · 모름은 건너뜀", () => {
  assert.equal(pickRecentTown([], [], byId, byName), null, "기록 없음 → 줄 없음");
  assert.deepEqual(pickRecentTown([{ id: "gangnam", at: 5 }], [], byId, byName), {
    id: "gangnam",
    name: "강남구",
    href: "/town/gangnam",
  });
  /* 단지 기록이 더 최근이면 그 단지의 구 */
  assert.equal(pickRecentTown([{ id: "gangnam", at: 5 }], [{ region: "부산 중구", at: 9 }], byId, byName)?.id, "busan-jung");
  assert.equal(pickRecentTown([{ id: "old", at: 9 }, { id: "nope", at: 8 }], [], byId, byName), null, "폐지 · 카탈로그 밖");
  assert.equal(pickRecentTown([], [{ region: "역삼동", at: 3 }], byId, byName), null, "동 이름만으로는 고르지 않는다");
});

test("21 · regionWordsOf — 전체 먼저 · 여러 광역시에 있는 구는 서울일 때만 낱말 하나로", () => {
  assert.deepEqual(regionWordsOf("서울 강남구"), ["서울 강남구", "강남구"]);
  assert.deepEqual(regionWordsOf("서울 중구"), ["서울 중구", "중구"]);
  assert.deepEqual(regionWordsOf("인천 중구"), ["인천 중구"], "인천 중구가 서울 중구로 가지 않는다");
  assert.deepEqual(regionWordsOf(""), []);
  assert.deepEqual(regionWordsOf(null), []);
});

test("21 · RecentTownLink — 마운트 뒤 기기 기록만 읽고(서버 조회 없음) 없으면 null · 허브 머리 바로 아래", () => {
  const c = strip(read("app/town/RecentTownLink.tsx"));
  assert.match(c, /^"use client";/);
  assert.match(c, /useState<RecentTown \| null>\(null\)/, "첫 그림 = 서버 HTML = 없음(하이드레이션 일치)");
  assert.match(c, /useEffect\(\(\) => \{[\s\S]*readRecentRegions\(\), readRecents\(\)/);
  assert.match(c, /if \(!town\) return null;/);
  assert.match(c, /최근 본 동네: <b className="text-ink">\{town\.name\} ›<\/b>/);
  assert.doesNotMatch(c, /fetch\(/, "서버에 묻지 않는다");
  const hub = strip(read("app/town/page.tsx"));
  const head = hub.indexOf("<PageHead");
  const link = hub.indexOf("<RecentTownLink />");
  const banner = hub.indexOf("<TopBanner");
  assert.ok(head > 0 && head < link && link < banner, "머리 → 최근 본 동네 → 배너");
});

/* ── 22 검색 0건 제안 ─────────────────────────────────────────────── */

test("22 · foldBrandTypos / suggestKey — 브랜드 오타·줄임 → 정식 표기 · 공백 · 꼬리 정리", () => {
  assert.equal(foldBrandTypos("레미안크레시티"), "래미안크레시티");
  assert.equal(foldBrandTypos("힐스광교"), "힐스테이트광교");
  assert.equal(foldBrandTypos("힐스테이트광교"), "힐스테이트광교", "정식 표기는 그대로");
  assert.equal(foldBrandTypos("이편한사천"), "e편한세상사천");
  assert.equal(foldBrandTypos("프루지오"), "푸르지오");
  assert.equal(foldBrandTypos("롯데케슬"), "롯데캐슬");
  assert.equal(suggestKey("이편한세상 사천 아파트"), "e편한세상사천", "이편한세상 ↔ e편한세상 · 아파트 꼬리");
  assert.equal(suggestKey("E편한세상 사천"), "e편한세상사천");
  assert.equal(suggestKey("목동신시가지 7단지"), "목동신시가지7");
});

test("22 · suggestQueryVariants — 원문과 다른 다시 묻기만(오타 접기 · 끝 낱말 빼기 · 첫 낱말) 최대 3개", () => {
  assert.deepEqual(suggestQueryVariants("레미안 크레시티 2차"), ["래미안 크레시티 2차", "래미안 크레시티", "래미안"]);
  assert.deepEqual(suggestQueryVariants("힐스 광교"), ["힐스테이트 광교", "힐스테이트"]);
  assert.deepEqual(suggestQueryVariants("래미안"), [], "한 낱말 · 정식 표기면 다시 물을 것 없음");
  assert.deepEqual(suggestQueryVariants(""), []);
  assert.ok(suggestQueryVariants("가 나 다 라").every((v) => v.replace(/\s/g, "").length >= 2), "한 글자 질의는 만들지 않는다");
  assert.ok(suggestQueryVariants("레미안 크레시티 2차", 1).length === 1);
});

test("22 · fuzzyNameScore · rankFuzzySuggestions — 닮은 순 · 5곳 · 문턱 · 같은 id 한 번", () => {
  assert.equal(fuzzyNameScore("레미안크레시티", "래미안크레시티"), 1);
  assert.ok(fuzzyNameScore("이편한 사천", "e편한세상사천스카이마리나") >= 0.9, "앞부분");
  assert.ok(fuzzyNameScore("벽절골롯데", "벽적골롯데") >= FUZZY_SCORE_FLOOR, "한 글자 오타");
  assert.ok(fuzzyNameScore("사천 스카이", "한신") < FUZZY_SCORE_FLOOR, "엉뚱한 이름");
  assert.equal(bigramDice("ab", "ab"), 1);
  assert.equal(bigramDice("", "ab"), 0);
  const rows = [
    { id: "a", name: "한신" },
    { id: "b", name: "래미안크레시티" },
    { id: "b", name: "래미안크레시티" },
    { id: "c", name: "래미안크레시티2단지" },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, name: `래미안${i}` })),
  ];
  const out = rankFuzzySuggestions("레미안 크레시티", rows);
  assert.equal(out.length, FUZZY_SUGGEST_MAX);
  assert.deepEqual(out.slice(0, 2).map((r) => r.id), ["b", "c"]);
  assert.ok(!out.some((r) => r.id === "a"), "문턱 미만은 버린다");
  assert.equal(new Set(out.map((r) => r.id)).size, out.length);
  assert.equal(rankFuzzySuggestions("레미안 크레시티", rows, 5, 0).length, 5, "문턱 0 = 순서만");
});

test("22 · 통합 검색 API — 0건 제안이 토큰 완화로 5곳을 못 채우면 다시 묻기 · 화면은 \"혹시 이 단지?\" 5곳", () => {
  const r = strip(read("app/api/search/unified/route.ts"));
  assert.match(r, /from "@\/lib\/search\/fuzzy-suggest"/);
  assert.match(r, /const variants = suggestQueryVariants\(nameQ\);/);
  assert.match(r, /searchComplexPreviews\(v, 8\)\.catch\(\(\) => null\)/, "기존 이름 색인(RPC) 재사용");
  assert.match(r, /fuzzyNameScore\(nameQ, h\.name\) >= FUZZY_SCORE_FLOOR/);
  assert.match(r, /rankFuzzySuggestions\(nameQ, \[\.\.\.rows, \.\.\.extra\], FUZZY_SUGGEST_MAX, 0\)/);
  assert.match(r, /const suggested = allEmpty && !plan\.filter/, "0건 · 조건 검색 아님에서만 돈다(예전 그대로)");
  const c = strip(read("app/search/search-client.tsx"));
  assert.match(c, /혹시 이 단지\?\{" "\}/);
  assert.match(c, /suggestions\.slice\(0, SUGGEST_SHOWN\)\.map/);
  assert.match(c, /const SUGGEST_SHOWN = 5;/);
  assert.doesNotMatch(c, /fuzzy-suggest/, "제안 규칙 모듈은 화면 번들에 싣지 않는다");
  /* 제안이 없으면 예전 빈 화면 문구 그대로 */
  assert.match(c, /\{noMatchTitle\(q\.trim\(\)\)\}/);
  assert.match(c, /\{suggestions\.length > 0 && \(/);
});

/* ── 23 지도 폰 목록 ─────────────────────────────────────────────── */

const B = { swLat: 37, swLng: 127, neLat: 38, neLng: 128 };

test("23 · appendViewportPoints — 화면 안 · 목록에 없는 점만 · 조건(keep) · 앞 순서 그대로", () => {
  const base = [pointToListItem({ id: "a", name: "가", lat: 37.5, lng: 127.5, recentTrades: 3 })];
  const pts = [
    { id: "a", name: "가", lat: 37.5, lng: 127.5 },
    { id: "b", name: "나", lat: 37.2, lng: 127.2, recentTrades: 9, avgPriceManwon: 95_000 },
    { id: "c", name: "다", lat: 36.0, lng: 127.2 },
    { id: "d", name: "라", lat: 37.3, lng: 127.3, households: 100 },
    { id: "", name: "빈", lat: 37.3, lng: 127.3 },
  ];
  const out = appendViewportPoints(base, pts, B, pointToListItem, (p) => p.households !== 100);
  assert.deepEqual(out.map((d) => d.id), ["a", "b"]);
  assert.equal(out[1].price, "9.5억");
  assert.equal(out[1].latestDealCount, 9);
  assert.equal(inBounds({ lat: 38, lng: 128 }, B), true, "경계 포함");
  assert.equal(listPriceLabel(8200), "8,200만");
  assert.equal(listPriceLabel(null), "—");
});

test("23 · sortMobileList — 거래 많은 순 / 가격순(높은 순) · 모르는 값 맨 뒤 · 같으면 원래 순서", () => {
  const L = [
    { id: "x", latestDealCount: 2, avgPriceWon: 5e8 },
    { id: "y", latestDealCount: null, avgPriceWon: 9e8 },
    { id: "z", latestDealCount: 7, avgPriceWon: null },
    { id: "w", latestDealCount: 2, avgPriceWon: 5e8 },
  ];
  assert.deepEqual(sortMobileList(L, "trades").map((d) => d.id), ["z", "x", "w", "y"]);
  assert.deepEqual(sortMobileList(L, "price").map((d) => d.id), ["y", "x", "w", "z"]);
  assert.equal(L[0].id, "x", "원본은 그대로");
  assert.equal(mobileListTitle("viewport"), "이 지역 단지");
  assert.equal(mobileListTitle("nationwide"), "전국 인기 단지");
});

test("23 · map-client — 폰 목록이 화면 점 + 정렬을 쓴다 · 머리는 \"서울 단지 30\" 대신 목록의 실제 이름 · 새 조회 없음", () => {
  const map = strip(read("app/map/map-client.tsx"));
  assert.match(map, /const mobileListDanji = useMemo\(\(\): DanjiItem\[\] => \{\s*if \(mobileView !== "list"\) return filteredDanji;/, "목록을 열었을 때만");
  assert.match(map, /popularScope === "viewport" && viewBounds && extraPoints\.length > 0/);
  assert.match(map, /appendViewportPoints\(pool, extraPoints, viewBounds, pointToListItem,/);
  assert.match(map, /return sortMobileList\(pool, listSort\);/);
  assert.match(map, /listPage\.source === mobileListDanji/);
  assert.match(map, /source: mobileListDanji,/);
  assert.match(map, /\{mobileListTitle\(popularScope\)\} \{danjiLoadFailed \? "—" : mobileListDanji\.length\}/);
  assert.doesNotMatch(map, /\{regionLabel\} 단지 \{/, "최빈 시/도 이름 머리 없음");
  assert.match(map, /<div className="seg shrink-0" role="group" aria-label="목록 정렬">/);
  assert.match(map, /onClick=\{\(\) => setListSort\(o\.id\)\}/);
  /* 새 조회 없음 — 목록 블록 안에 fetch 가 없다 */
  const block = map.slice(map.indexOf("const mobileListDanji = useMemo"), map.indexOf("const listRemaining = mobileListDanji.length"));
  assert.doesNotMatch(block, /fetch\(/);
});
