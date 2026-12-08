/* [1254] 검색 — 남은 실패 셋(운영 search_zero_results · 재현 2026-12-08)
 *   1 "광명롯데캐슬시그니처" → 노원롯데캐슬시그니처가 1위. 지역 낱말(시·군·구·동)이 있으면 그 지역 안 결과가 다른 지역의 비슷한 이름보다 위.
 *   2 "이마크빙" → 리마크빌 · "시그닟니" → 시그니처 — 자판 낱자 단위 오타(1222 · 1248 제안 경로를 넓힘 · 새 표/색인 없음).
 *   3 "서초동 1685" → 0건. 동 + 지번은 단지 집계표의 대표 지번 주소로(지역 열로 좁힌 뒤 한 줄 · 새 색인 없음).
 * 그리고 예전에 고친 것들(부편구 · 레미안하이어스 · 개포3동 · 신흥무지개타운 · 서초구 45평 · 해운대구 반송동 대단지)이 새 경로를 타지 않는다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FUZZY_SCORE_FLOOR,
  bigramCoverage,
  fuzzyNameScore,
  jamoKeys,
  jamoTypoScore,
  rankFuzzySuggestions,
  rankTokenSuggestions,
  suggestKey,
  typoNeedles,
} from "@/lib/search/fuzzy-suggest";
import {
  inRegionScope,
  jibunLikePattern,
  jibunMatch,
  jibunQuery,
  mergeJibunHits,
  nameScope,
  parseJibun,
  rankJibunRows,
  rankScopedRows,
  scopeFirst,
  scopeNeedles,
  type ScopePlanLike,
  type StatsRow,
} from "@/lib/search/scope-boost";
import { hasFilter, parseSearchIntent, resolveScope, type AreaRow } from "@/lib/search/query-intent";
import { correctAreaToken } from "@/lib/search/area-typo";
import { searchComplexesByJibun, searchComplexesInScope } from "@/lib/search/complex-search";
import { encodeComplexId } from "@/lib/complex/complex-store";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const Y = 2026;

/** search_areas 한 행(필요한 칸만) */
function area(p: Partial<AreaRow> & Pick<AreaRow, "kind" | "label" | "regions" | "matchToken" | "matchRank">): AreaRow {
  return { areaKey: p.label, shortLabel: p.label, dong: null, complexCount: 100, recentTradeCount: 100, lat: null, lng: null, ...p };
}

/** lib/search/intent-server buildPlan 의 모드 규칙과 같은 꼴 — 검색어 + 지역 행 → 이 모듈이 보는 계획 */
function planOf(q: string, rows: AreaRow[]): ScopePlanLike {
  const parsed = parseSearchIntent(q, Y);
  const { scope, nameTokens } = resolveScope(parsed.rest, rows);
  let mode: ScopePlanLike["mode"] = "name";
  if (hasFilter(parsed) || (parsed.sort && scope)) mode = "filter";
  else if (scope && nameTokens.length === 0 && scope.rank >= 3) mode = "area";
  return { mode, scope, nameTokens, parsed, rows };
}

const stats = (complex_name: string, region_name: string, recent: number, address: string, trade = 10): StatsRow => ({
  region_name,
  complex_name,
  address,
  trade_count: trade,
  recent_trade_count: recent,
  avg_price_manwon: null,
  build_year: null,
});

/** PostgREST 질의 흉내 — 부른 메서드와 인자를 적고, await 하면 정해 둔 행을 준다 */
function fakeDb(result: { data: unknown[] | null; error: { message: string } | null }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "in", "gt", "or", "like", "order", "limit"]) {
    builder[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return builder;
    };
  }
  builder.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad);
  const client = {
    from: (table: string) => {
      calls.push(["from", table]);
      return builder;
    },
  };
  return { client: client as never, calls };
}

/* ── 1. 지역 낱말 + 이름 ─────────────────────────────────────────────── */

const GWANGMYEONG = area({ kind: "sigungu", label: "광명시", regions: ["광명시"], matchToken: "광명", matchRank: 2 });

test("1 · '광명 롯데캐슬시그니처'(1206 이 붙여 쓴 말을 나눈 꼴) — 이름 검색 범위는 광명시 · 이름 낱말은 롯데캐슬시그니처", () => {
  const plan = planOf("광명 롯데캐슬시그니처", [GWANGMYEONG]);
  assert.equal(plan.mode, "name");
  assert.deepEqual(plan.nameTokens, ["롯데캐슬시그니처"]);
  assert.deepEqual(nameScope(plan), { regions: ["광명시"], dong: null });
  /* 시·도 전체 · 지역만 친 검색 · 조건 검색 · 지역 없는 이름 검색은 손대지 않는다 */
  assert.equal(nameScope({ ...plan, scope: { kind: "sido", regions: ["서울 강남구"], dong: null } }), null);
  assert.equal(nameScope({ ...plan, nameTokens: [] }), null);
  assert.equal(nameScope({ ...plan, mode: "filter" }), null);
  assert.equal(nameScope({ ...plan, scope: null }), null);
});

test("1 · 지역 안 후보 — 이름 조각으로 묻고, 두 글자 조각 비율로 견준다(철산역롯데캐슬&SKVIEW클래스티지 만 문턱을 넘는다)", () => {
  assert.deepEqual(scopeNeedles("롯데캐슬시그니처"), ["롯데캐슬시그니처", "롯데", "데캐", "캐슬", "슬시", "시그", "그니", "니처"]);
  assert.deepEqual(scopeNeedles("7단지"), [], "숫자만은 이름 조각이 아니다");
  assert.ok(bigramCoverage("롯데캐슬시그니처", "철산역롯데캐슬&SKVIEW클래스티지") >= FUZZY_SCORE_FLOOR);
  assert.ok(fuzzyNameScore("롯데캐슬시그니처", "철산역롯데캐슬&SKVIEW클래스티지") < FUZZY_SCORE_FLOOR, "제안 점수만으로는 못 넘던 후보");
  /* 운영 광명시 행(2026-12-08 · complex_tx_stats_base) */
  const rows = [
    stats("롯데낙천대", "광명시", 9, "광명시 철산동 627"),
    stats("철산역롯데캐슬&SKVIEW클래스티지", "광명시", 17, "광명시 철산동 639-1"),
    stats("바움캐슬주상복합아파트", "광명시", 0, "광명시 소하동 1240-4"),
    stats("철산역롯데캐슬&SKVIEW클래스티지", "광명시", 17, "광명시 철산동 639-1"),
    stats("전월세만롯데캐슬", "광명시", 0, "광명시 하안동 1", 0),
  ];
  assert.deepEqual(
    rankScopedRows("롯데캐슬시그니처", rows, 5).map((r) => r.complex_name),
    ["철산역롯데캐슬&SKVIEW클래스티지"],
    "중복 한 번 · 매매 없는 단지(404) 빼고 · 롯데 · 캐슬 한 조각만 맞는 이름은 문턱 미만",
  );
});

test("1 · 줄 세우기 — 확실한 결과 → 지역 안 비슷한 이름(새로 찾은 것 → 색인 것) → 지역 밖 비슷한 이름 · 같은 id 한 번 · cap", () => {
  const s = { regions: ["광명시"], dong: null };
  const c = (id: string, region: string, fuzzy: boolean, area: string | null = null) => ({ id, name: id, region, area, address: null, fuzzy });
  const base = [
    c("노원롯데캐슬시그니처", "서울 노원구", true),
    c("강릉롯데캐슬시그니처", "강릉시", true),
    c("광명어딘가", "광명시", true),
    c("구리역롯데캐슬시그니처(C1)", "구리시", true),
  ];
  const scoped = [c("철산역롯데캐슬&SKVIEW클래스티지", "광명시", true), c("광명어딘가", "광명시", true)];
  assert.deepEqual(
    scopeFirst(base, scoped, s, 5).map((x) => x.id),
    ["철산역롯데캐슬&SKVIEW클래스티지", "광명어딘가", "노원롯데캐슬시그니처", "강릉롯데캐슬시그니처", "구리역롯데캐슬시그니처(C1)"],
  );
  assert.deepEqual(scopeFirst([c("확실", "서울 노원구", false), ...base], scoped, s, 2).map((x) => x.id), ["확실", "철산역롯데캐슬&SKVIEW클래스티지"]);
  /* 동 범위 — 시군구가 같아도 동이 다르면 범위 밖 */
  const d = { regions: ["광명시"], dong: "철산동" };
  assert.equal(inRegionScope({ region: "광명시", area: "철산동" }, d), true);
  assert.equal(inRegionScope({ region: "광명시", area: null, address: "광명시 철산동 639-1" }, d), true);
  assert.equal(inRegionScope({ region: "광명시", area: "하안동", address: "광명시 하안동 1" }, d), false);
  assert.equal(inRegionScope({ region: "서울 노원구", area: "철산동" }, d), false);
});

test("1 · 지역 안 후보 조회(DB 흉내) — 지역 열로 좁히고 · 매매 단지만 · 이름 조각 OR · 동 범위면 주소 · 결과는 '비슷한 이름'", async () => {
  const db = fakeDb({
    data: [
      stats("롯데낙천대", "광명시", 9, "광명시 철산동 627"),
      stats("철산역롯데캐슬&SKVIEW클래스티지", "광명시", 17, "광명시 철산동 639-1"),
    ],
    error: null,
  });
  const hits = await searchComplexesInScope({ regions: ["광명시"], dong: "철산동" }, "롯데캐슬시그니처", 5, db.client);
  assert.ok(hits);
  assert.deepEqual(hits.map((h) => [h.name, h.region, h.area, h.fuzzy]), [["철산역롯데캐슬&SKVIEW클래스티지", "광명시", "철산동", true]]);
  assert.equal(hits[0].id, encodeComplexId("광명시", "철산역롯데캐슬&SKVIEW클래스티지"), "RPC 의 complex_id 와 같은 id");
  assert.equal(hits[0].households, null, "출처 모르는 세대수는 싣지 않는다");
  const call = (m: string) => db.calls.find((x) => x[0] === m);
  assert.deepEqual(call("from"), ["from", "complex_tx_stats_base"]);
  assert.deepEqual(call("in"), ["in", "region_name", ["광명시"]]);
  assert.deepEqual(call("gt"), ["gt", "trade_count", 0]);
  assert.match(String(call("or")?.[1]), /^complex_name\.like\.%롯데캐슬시그니처%,complex_name\.like\.%롯데%,/);
  assert.deepEqual(call("like"), ["like", "address", "%철산동 %"]);
  /* 실패는 null(없음과 다르다) · 클라이언트 없음도 null */
  assert.equal(await searchComplexesInScope({ regions: ["광명시"], dong: null }, "롯데캐슬", 5, fakeDb({ data: null, error: { message: "x" } }).client), null);
  assert.equal(await searchComplexesInScope({ regions: ["광명시"], dong: null }, "롯데캐슬", 5, null), null);
  assert.deepEqual(await searchComplexesInScope({ regions: ["광명시"], dong: null }, "7", 5, null), [], "물을 조각이 없으면 묻지 않는다");
});

test("1 · 통합 검색 배선 — 범위 안 확실한 결과가 없을 때만 지역 안을 한 번 더 묻고 지역 먼저 줄 세운다", () => {
  const r = strip(read("app/api/search/unified/route.ts"));
  assert.match(r, /const rs = nameScope\(plan\);/);
  assert.match(r, /if \(!rs \|\| named\.some\(\(c\) => c\.fuzzy !== true && inRegionScope\(c, rs\)\)\) return named;/);
  assert.match(r, /searchComplexesInScope\(rs, plan\.nameTokens\.join\(" "\), complexCap\)\.catch\(\(\) => null\)/);
  assert.match(r, /if \(scoped === null\) complexPartial = true;/, "못 물어봤으면 캐시하지 않는다");
  assert.match(r, /return scopeFirst\(named, \(scoped \?\? \[\]\)\.map\(hitToUnified\), rs, complexCap\);/);
  /* 예전 배선은 그대로 */
  assert.match(r, /suggestKey\(h\.name\) === wantKey \? \{ \.\.\.h, fuzzy: false \} : h/);
  assert.match(r, /searchComplexes\(nameQ, undefined, complexCap, undefined, \{ skipRpc: true \}\)/);
});

/* ── 2. 자판 낱자 오타 ──────────────────────────────────────────────── */

test("2 · jamoKeys — 두벌식 자판 낱자(겹모음 · 겹받침은 두 타 · 첫소리/받침은 같은 글자)", () => {
  assert.equal(jamoKeys("리마크빌"), "ㄹㅣㅁㅏㅋㅡㅂㅣㄹ");
  assert.equal(jamoKeys("이마크빙"), "ㅇㅣㅁㅏㅋㅡㅂㅣㅇ");
  assert.equal(jamoKeys("닟니"), "ㄴㅣㅊㄴㅣ");
  assert.equal(jamoKeys("과읽"), "ㄱㅗㅏㅇㅣㄹㄱ");
  assert.equal(jamoKeys("sk뷰2"), "skㅂㅠ2");
});

test("2 · jamoTypoScore — '이마크빙' ↔ 리마크빌 · '시그닟니' ↔ 시그니처 는 두 타 차이 · 시그마 · 엉뚱한 이름은 0", () => {
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  assert.ok(close(jamoTypoScore("이마크빙", "리마크빌구의"), 1 - 2 / 9), "첫소리 ㄹ→ㅇ · 받침 ㄹ→ㅇ");
  assert.ok(close(jamoTypoScore("이마크빙", "리마크빌"), 1 - 2 / 9));
  assert.ok(close(jamoTypoScore("시그닟니", "호반써밋시그니처Ⅰ"), 1 - 2 / 9), "이름 가운데 든 시그니처");
  assert.equal(jamoTypoScore("시그닟니", "시그마"), 0);
  assert.equal(jamoTypoScore("시그닟니", "시그마팰리스"), 0);
  assert.equal(jamoTypoScore("이마크빙", "유경와이케이라이마"), 0);
  assert.equal(jamoTypoScore("마크", "리마크빌"), 0, "6타 미만 질의는 보지 않는다");
  assert.ok(jamoTypoScore("벽절골롯데", "벽적골롯데") > 0.9);
});

test("2 · fuzzyNameScore — 낱자 오타 후보가 글자만 조금 겹치는 후보보다 위 · 예전 기준(1222)은 그대로", () => {
  assert.ok(fuzzyNameScore("이마크빙", "리마크빌구의") >= FUZZY_SCORE_FLOOR);
  assert.ok(fuzzyNameScore("이마크빙", "리마크빌구의") > fuzzyNameScore("이마크빙", "유경와이케이라이마"));
  assert.ok(fuzzyNameScore("시그닟니", "고덕하늘채시그니처") > fuzzyNameScore("시그닟니", "시그마"));
  assert.ok(fuzzyNameScore("이마크빙", "리마크빌구의") < 0.8, "포함(0.8)보다는 낮다");
  /* 1222 기준 */
  assert.equal(fuzzyNameScore("레미안크레시티", "래미안크레시티"), 1);
  assert.ok(fuzzyNameScore("이편한 사천", "e편한세상사천스카이마리나") >= 0.9);
  assert.ok(fuzzyNameScore("사천 스카이", "한신") < FUZZY_SCORE_FLOOR);
});

test("2 · 제안 후보 조각 · 순위 — '이마크빙' 은 마크 조각으로 리마크빌을 모아 1위 · '시그닟니' 는 시그니처가 시그마보다 위", () => {
  assert.deepEqual(typoNeedles("이마크빙"), ["마크", "크빙"]);
  assert.deepEqual(typoNeedles("시그닟니"), ["그닟", "닟니"]);
  assert.deepEqual(typoNeedles("래미안"), ["미안"]);
  assert.deepEqual(typoNeedles("목동 7단지"), [], "2자 낱말 · 숫자는 조각을 내지 않는다");
  const r = (complex_name: string, recent: number) => ({ region_name: "어딘가", complex_name, address: null, recent_trade_count: recent });
  /* 운영 행(2026-12-08 · 매매 단지만) — 앞 두 글자 '이마' 로 모인 것 + 조각 '마크' 로 모인 것 */
  const ima = [r("e편한세상사천스카이마리나", 12), r("랜드마크시티센트럴더샵", 47), r("대우월드마크", 5), r("마크리엘", 0), r("리마크빌구의", 0)];
  const top = rankTokenSuggestions("이마크빙", ["이마크빙", "이마"], ima, 6);
  assert.equal(top[0].complex_name, "리마크빌구의", "낱자 오타 점수가 맨 앞(거래 0건이어도)");
  assert.equal(rankFuzzySuggestions("이마크빙", top.map((x) => ({ id: x.complex_name, name: x.complex_name })), 5, 0)[0].name, "리마크빌구의");
  const sig = [r("시그마팰리스", 0), r("잠실시그마타워", 0), r("도시그린(가동)", 0), r("고덕하늘채시그니처", 64), r("호반써밋시그니처Ⅰ", 34)];
  const top2 = rankTokenSuggestions("시그닟니", ["시그닟니", "시그"], sig, 6).map((x) => x.complex_name);
  assert.deepEqual(top2.slice(0, 2), ["고덕하늘채시그니처", "호반써밋시그니처Ⅰ"]);
  const fin = rankFuzzySuggestions("시그닟니", top2.map((n) => ({ id: n, name: n })), 5, 0).map((x) => x.name);
  assert.ok(fin.indexOf("고덕하늘채시그니처") < fin.indexOf("시그마팰리스"));
  /* 낱자 오타가 없으면 예전 순서(조각 수 → 유사도 → 거래) 그대로 */
  const plain = [r("중리2차서광", 1), r("중리백로", 9), r("엉뚱", 50)];
  assert.deepEqual(rankTokenSuggestions("중리현대", ["중리현대", "중리"], plain, 6).map((x) => x.complex_name), ["중리백로", "중리2차서광", "엉뚱"]);
});

test("2 · 제안 경로 배선 — 조각 질의는 따로 · 나란히 · 매매 단지만 · 실패하면 토큰 후보만", () => {
  const store = strip(read("lib/complex/complex-store.ts"));
  const fn = store.slice(store.indexOf("export async function suggestComplexes("), store.indexOf("export interface RegionRelative"));
  assert.match(fn, /const pieces = typoNeedles\(raw\)\.filter\(\(p\) => !needles\.has\(p\)\);/);
  assert.match(fn, /\.gt\("trade_count", 0\)/);
  assert.match(fn, /Promise\.all\(\[ask\(\[\.\.\.needles\], 300\), pieces\.length > 0 \? ask\(pieces, 200\) : null\]\)/);
  assert.match(fn, /if \(main\.error\) throw dbError\(/, "토큰 질의 실패는 예전처럼 던진다");
  assert.doesNotMatch(fn, /if \(typo\??\.error\) throw/, "조각 질의 실패는 던지지 않는다");
  assert.match(fn, /return rankTokenSuggestions\(raw, needles, rows, limit\)/);
});

/* ── 3. 동 + 지번 ───────────────────────────────────────────────────── */

const SEOCHO_DONG = area({ kind: "dong", label: "서울 서초구 서초동", regions: ["서울 서초구"], dong: "서초동", matchToken: "서초동", matchRank: 3 });

test("3 · 지번 낱말 — 본번/부번 · 번지 · 산 지번과 0 으로 시작은 아님", () => {
  assert.deepEqual(parseJibun("1685"), { main: "1685", sub: null });
  assert.deepEqual(parseJibun("1685-3"), { main: "1685", sub: "3" });
  assert.deepEqual(parseJibun("1685번지"), { main: "1685", sub: null });
  assert.equal(parseJibun("산12"), null);
  assert.equal(parseJibun("0123"), null);
  assert.equal(parseJibun("래미안"), null);
});

test("3 · '서초동 1685' — 동 범위 + 지번 하나면 지번 검색 · 같은 이름 동이 있는 다른 구도 · 시군구까지 치면 그 안만", () => {
  const plan = planOf("서초동 1685", [SEOCHO_DONG]);
  assert.equal(plan.mode, "name");
  assert.deepEqual(jibunQuery(plan), { regions: ["서울 서초구"], dong: "서초동", main: "1685", sub: null });
  const other = area({ kind: "dong", label: "어느시 서초동", regions: ["어느시"], dong: "서초동", matchToken: "서초동", matchRank: 3 });
  assert.deepEqual(jibunQuery(planOf("서초동 1685-3", [SEOCHO_DONG, other]))?.regions, ["서울 서초구", "어느시"]);
  const gu = area({ kind: "sigungu", label: "서울 서초구", regions: ["서울 서초구"], matchToken: "서초구", matchRank: 3 });
  assert.deepEqual(jibunQuery(planOf("서초구 서초동 1685", [gu, SEOCHO_DONG, other]))?.regions, ["서울 서초구"]);
  /* 지번이 아니거나 · 동 범위가 아니거나 · 낱말이 더 있으면 아니다 */
  assert.equal(jibunQuery(planOf("서초동 래미안", [SEOCHO_DONG])), null);
  assert.equal(jibunQuery(planOf("서초구 1685", [gu])), null);
  assert.equal(jibunQuery(planOf("서초동 1685 래미안", [SEOCHO_DONG])), null);
  assert.equal(jibunQuery(planOf("1685", [])), null);
});

test("3 · 지번 맞춤 — 그대로 같은 지번 먼저(삼풍아파트) · 본번만 같은 것(아크로비스타 1685-3) · 16850 은 아님", () => {
  const q = { dong: "서초동", main: "1685", sub: null };
  assert.equal(jibunLikePattern(q), "%서초동 1685%");
  assert.equal(jibunMatch("서초구 서초동 1685", q), 2);
  assert.equal(jibunMatch("서초구 서초동 1685-3", q), 1);
  assert.equal(jibunMatch("서초구 서초동 16850", q), 0);
  assert.equal(jibunMatch("서초구 반포동 1685", q), 0);
  assert.equal(jibunMatch(null, q), 0);
  assert.equal(jibunMatch("서초구 서초동 1685-3", { ...q, sub: "3" }), 2);
  assert.equal(jibunMatch("서초구 서초동 1685-31", { ...q, sub: "3" }), 0);
  const rows = [
    stats("아크로비스타", "서울 서초구", 12, "서초구 서초동 1685-3"),
    stats("삼풍아파트", "서울 서초구", 10, "서초구 서초동 1685"),
    stats("다른곳", "서울 서초구", 99, "서초구 서초동 16850"),
    stats("전월세만", "서울 서초구", 0, "서초구 서초동 1685", 0),
  ];
  assert.deepEqual(rankJibunRows(rows, q, 5).map((r) => r.complex_name), ["삼풍아파트", "아크로비스타"]);
});

test("3 · 지번 + 이름 결과 합치기 — 3자리 이상 · 부번이면 지번 먼저 · 한두 자리('목동 7')는 이름(단지 번호) 먼저 · 비슷한 이름은 버림", () => {
  const c = (id: string, fuzzy = false) => ({ id, fuzzy });
  const jib = [c("삼풍아파트"), c("아크로비스타")];
  const named = [c("서초동아", true), c("확실한이름"), c("삼풍아파트")];
  assert.deepEqual(mergeJibunHits(jib, named, { main: "1685", sub: null }, 5).map((x) => x.id), ["삼풍아파트", "아크로비스타", "확실한이름"]);
  assert.deepEqual(mergeJibunHits(jib, named, { main: "7", sub: "1" }, 5).map((x) => x.id), ["삼풍아파트", "아크로비스타", "확실한이름"]);
  assert.deepEqual(mergeJibunHits(jib, named, { main: "7", sub: null }, 5).map((x) => x.id), ["확실한이름", "삼풍아파트", "아크로비스타"]);
  assert.deepEqual(mergeJibunHits(jib, named, { main: "1685", sub: null }, 1).map((x) => x.id), ["삼풍아파트"]);
});

test("3 · 지번 조회(DB 흉내) — 지역 열 · 매매 단지 · 주소 LIKE 한 줄 · 결과는 확실한 결과(fuzzy 아님)", async () => {
  const db = fakeDb({
    data: [stats("아크로비스타", "서울 서초구", 12, "서초구 서초동 1685-3"), stats("삼풍아파트", "서울 서초구", 10, "서초구 서초동 1685")],
    error: null,
  });
  const hits = await searchComplexesByJibun({ regions: ["서울 서초구"], dong: "서초동", main: "1685", sub: null }, 5, db.client);
  assert.deepEqual(hits?.map((h) => [h.name, h.area, h.fuzzy]), [["삼풍아파트", "서초동", false], ["아크로비스타", "서초동", false]]);
  assert.deepEqual(db.calls.find((x) => x[0] === "in"), ["in", "region_name", ["서울 서초구"]]);
  assert.deepEqual(db.calls.find((x) => x[0] === "like"), ["like", "address", "%서초동 1685%"]);
  assert.deepEqual(db.calls.find((x) => x[0] === "gt"), ["gt", "trade_count", 0]);
  assert.equal(await searchComplexesByJibun({ regions: ["서울 서초구"], dong: "서초동", main: "1685", sub: null }, 5, fakeDb({ data: null, error: { message: "x" } }).client), null);
});

test("3 · 통합 검색 배선 — 지번 조회는 이름 색인과 나란히 · 맞으면 그 단지 먼저(확실한 이름 결과는 뒤에) · 못 물어봤으면 캐시 안 함", () => {
  const r = strip(read("app/api/search/unified/route.ts"));
  assert.match(r, /const jq = jibunQuery\(plan\);\s*const jibunP = jq \? searchComplexesByJibun\(jq, complexCap\)\.catch\(\(\) => null\) : null;/);
  assert.ok(r.indexOf("const jibunP =") < r.indexOf("const rawHits ="), "이름 색인을 기다리기 전에 띄운다");
  assert.match(r, /if \(byJibun === null\) complexPartial = true;/);
  assert.match(r, /else if \(jq && byJibun\.length > 0\) return mergeJibunHits\(byJibun\.map\(hitToUnified\), fromHits\(\), jq, complexCap\);/);
  /* 새 DB 함수 · 색인이 필요 없다 — 지역 열(기본 키 앞자리)로 좁힌 집계표 한 줄 */
  const cs = strip(read("lib/search/complex-search.ts"));
  assert.match(cs, /\.from\("complex_tx_stats_base"\)[\s\S]{0,80}\.in\("region_name", jq\.regions\)/);
});

/* ── 예전에 고친 것들은 새 경로를 타지 않는다 ─────────────────────────── */

test("회귀 — 부편구 · 레미안하이어스 · 개포3동 · 신흥무지개타운 · 서초구 45평 · 해운대구 반송동 대단지", () => {
  /* 부편구 → 부평구(1248) — 지역만 친 검색이라 이름 범위 · 지번 검색이 아니다 */
  assert.equal(correctAreaToken("부편구"), "부평구");
  const bupyeong = area({ kind: "sigungu", label: "인천 부평구", regions: ["인천 부평구"], matchToken: "부평구", matchRank: 3 });
  const p1 = planOf("부평구", [bupyeong]);
  assert.equal(p1.mode, "area");
  assert.equal(nameScope(p1), null);
  assert.equal(jibunQuery(p1), null);
  /* 레미안하이어스 → 래미안하이어스(1248) — 지역 없는 이름 검색 */
  assert.equal(suggestKey("레미안하이어스"), suggestKey("래미안하이어스"));
  assert.equal(nameScope(planOf("레미안하이어스", [])), null);
  /* 개포3동 → 개포동(1206) — 지역만 */
  const gaepo = area({ kind: "dong", label: "서울 강남구 개포동", regions: ["서울 강남구"], dong: "개포동", matchToken: "개포동", matchRank: 3 });
  const p3 = planOf("개포3동", [gaepo]);
  assert.deepEqual(p3.parsed?.rest, ["개포동"]);
  assert.equal(p3.mode, "area");
  assert.equal(nameScope(p3), null);
  /* 신흥무지개타운 — 지역 없는 이름 검색(군산시 신흥무지개타운이 확실한 결과) */
  assert.equal(nameScope(planOf("신흥무지개타운", [])), null);
  assert.equal(fuzzyNameScore("신흥무지개타운", "신흥무지개타운"), 1);
  /* 서초구 45평 · 해운대구 반송동 대단지 — 조건 검색 */
  const seochoGu = area({ kind: "sigungu", label: "서울 서초구", regions: ["서울 서초구"], matchToken: "서초구", matchRank: 3 });
  const p5 = planOf("서초구 45평", [seochoGu]);
  assert.equal(p5.mode, "filter");
  assert.equal(nameScope(p5), null);
  assert.equal(jibunQuery(p5), null);
  const haeundae = area({ kind: "sigungu", label: "부산 해운대구", regions: ["부산 해운대구"], matchToken: "해운대구", matchRank: 3 });
  const bansong = area({ kind: "dong", label: "부산 해운대구 반송동", regions: ["부산 해운대구"], dong: "반송동", matchToken: "반송동", matchRank: 3 });
  const p6 = planOf("해운대구 반송동 대단지", [haeundae, bansong]);
  assert.equal(p6.mode, "filter");
  assert.equal(nameScope(p6), null);
  assert.equal(jibunQuery(p6), null);
});
