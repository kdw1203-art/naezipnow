/* [1255 · C] 자동완성(/api/search/suggest)을 통합 검색(1254 · #502)과 같은 수준으로
 *   1 지역 낱말 + 이름("광명롯데캐슬시그니처") — 범위 안 확실한 결과가 없을 때만 지역 안을 한 번 더 묻고 지역 먼저 → 철산역롯데캐슬&SKVIEW클래스티지 1위
 *   2 동 + 지번("서초동 1685") — 지번 꼴일 때만 대표 지번 주소로 한 줄(이름 색인과 나란히) → 삼풍아파트 · 아크로비스타(확실한 결과)
 *   3 자판 낱자 오타("이마크빙") — 0건 제안(similar)이 통합 검색과 같은 suggestComplexes 를 이미 부른다 ·
 *     같은 타수면 이름 첫머리에서 맞은 쪽 먼저(lib/search/fuzzy-suggest jamoTypoAnchored) → 리마크빌구의 1위
 * 새 표 · 색인 · 함수 없음. 규칙과 조회는 lib/search/scope-boost · lib/search/complex-search 한 곳(통합 검색과 공용).
 * 아래 운영 행은 2026-12-09 실측(search_areas · search_complexes_preview_addr · complex_tx_stats_base). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasFilter, parseSearchIntent, resolveScope, type AreaRow } from "@/lib/search/query-intent";
import { expandComplexAlias } from "@/lib/search/normalize-query";
import { parseComplexQuery } from "@/lib/search/complex-match";
import { rankPreviewRows, type ComplexSearchHit, type PreviewRow } from "@/lib/search/complex-preview-rows";
import { jamoTypoAnchored, jamoTypoScore, rankFuzzySuggestions, rankTokenSuggestions } from "@/lib/search/fuzzy-suggest";
import {
  inRegionScope,
  jibunQuery,
  mergeJibunHits,
  nameScope,
  scopeFirst,
  type ScopePlanLike,
  type StatsRow,
} from "@/lib/search/scope-boost";
import { searchComplexesByJibun, searchComplexesInScope } from "@/lib/search/complex-search";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const SUGGEST = "app/api/search/suggest/route.ts";
const UNIFIED = "app/api/search/unified/route.ts";
/** 자동완성 단지 줄 수(라우트 LIMIT) */
const LIMIT = 8;
const Y = 2026;

/** search_areas 한 행(필요한 칸만) */
function area(p: Partial<AreaRow> & Pick<AreaRow, "kind" | "label" | "regions" | "matchToken" | "matchRank">): AreaRow {
  return { areaKey: p.label, shortLabel: p.label, dong: null, complexCount: 100, recentTradeCount: 100, lat: null, lng: null, ...p };
}

/** lib/search/intent-server buildPlan 의 모드 규칙과 같은 꼴 — 검색어 + 지역 행 → 계획(nameQuery 까지) */
function planOf(q: string, rows: AreaRow[]): ScopePlanLike & { nameQuery: string } {
  const parsed = parseSearchIntent(q, Y);
  const { scope, nameTokens } = resolveScope(parsed.rest, rows);
  let mode: ScopePlanLike["mode"] = "name";
  if (hasFilter(parsed) || (parsed.sort && scope)) mode = "filter";
  else if (scope && nameTokens.length === 0 && scope.rank >= 3) mode = "area";
  return { mode, scope, nameTokens, parsed, rows, nameQuery: expandComplexAlias(parsed.rest.join(" ").trim() || q) };
}

/** 자동완성 단지 줄(SuggestItem)에서 이 규칙들이 보는 칸 — 라우트 hitToItem 과 같은 값 */
type Item = { id: string; name: string; region: string; area: string | null; address: string; fuzzy: boolean };
const toItem = (h: ComplexSearchHit): Item => ({
  id: h.id,
  name: h.name,
  region: h.region,
  area: h.area ?? null,
  address: h.address || `${h.region} ${h.name}`.trim(),
  fuzzy: h.fuzzy === true,
});

/** search_complexes_preview_addr 한 행 */
const pv = (complex_name: string, region_name: string, address: string, exact: boolean, trade = 10, recent = 5): PreviewRow => ({
  complex_id: `${region_name}|${complex_name}`,
  region_name,
  complex_name,
  address,
  trade_count: trade,
  recent_trade_count: recent,
  avg_price_manwon: null,
  avg_area_m2: null,
  build_year: null,
  households: null,
  lat: null,
  lng: null,
  sim: null,
  exact,
  road_address: null,
});

/** 라우트의 searchComplexPreviews 와 같은 뒤처리(매매 없는 단지 빼고 TS 규칙으로 다시 줄 세우기) */
const previewHits = (nameQuery: string, rows: PreviewRow[]) =>
  rankPreviewRows(parseComplexQuery(nameQuery), rows.filter((r) => r.trade_count == null || Number(r.trade_count) > 0));

const stats = (complex_name: string, region_name: string, recent: number, address: string, trade = 10): StatsRow => ({
  region_name,
  complex_name,
  address,
  trade_count: trade,
  recent_trade_count: recent,
  avg_price_manwon: null,
  build_year: null,
});

/** PostgREST 질의 흉내 — 부른 메서드를 적고, await 하면 정해 둔 행을 준다 */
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

/**
 * 라우트의 단지 줄 세우기(지번 → 이름 → 지역 먼저)를 같은 lib 함수로 다시 밟는다 — 집계표 물러서기(searchComplexes)는
 * 아래 운영 재현 질의에서 0건이라(이름 규칙에 맞는 행 없음 · 2026-12-09) 비운다. 배선 자체는 아래 "배선" 테스트가 잠근다.
 */
async function replay(
  plan: ScopePlanLike & { nameQuery: string },
  rpcRows: PreviewRow[],
  db: { scoped?: ReturnType<typeof fakeDb>; jibun?: ReturnType<typeof fakeDb> },
): Promise<{ items: Item[]; partial: boolean }> {
  let partial = false;
  const jq = jibunQuery(plan);
  const jibunP = jq ? searchComplexesByJibun(jq, LIMIT, db.jibun?.client ?? null).catch(() => null) : null;
  const hits = previewHits(plan.nameQuery, rpcRows);
  const byJibun = jibunP ? await jibunP : null;
  if (jibunP && byJibun === null) partial = true;
  const jibunHit = jq !== null && byJibun !== null && byJibun.length > 0;
  let items: Item[];
  if (jibunHit) items = mergeJibunHits(byJibun.map(toItem), hits.map(toItem), jq, LIMIT);
  else items = hits.map(toItem);
  const rs = jibunHit ? null : nameScope(plan);
  if (rs && !items.some((c) => c.fuzzy !== true && inRegionScope(c, rs))) {
    const scoped = await searchComplexesInScope(rs, plan.nameTokens.join(" "), LIMIT, db.scoped?.client ?? null).catch(() => null);
    if (scoped === null) partial = true;
    items = scopeFirst(items, (scoped ?? []).map(toItem), rs, LIMIT);
  }
  return { items, partial };
}

/** 지도 ?q= 자동 선택(app/map/map-client · MapClientLazy)과 같은 규칙 — 확실한 첫 후보만 */
const autoPick = (items: Item[]) => items.find((x) => !x.fuzzy)?.name ?? null;

/* ── 운영 행 ────────────────────────────────────────────────────────── */

const GWANGMYEONG = area({ kind: "sigungu", label: "광명시", regions: ["광명시"], matchToken: "광명", matchRank: 2 });
const GWANGMYEONG_DONG = area({ kind: "dong", label: "광명시 광명동", regions: ["광명시"], dong: "광명동", matchToken: "광명", matchRank: 2 });
const SEOCHO_DONG = area({ kind: "dong", label: "서울 서초구 서초동", regions: ["서울 서초구"], dong: "서초동", matchToken: "서초동", matchRank: 3 });

/** search_complexes_preview_addr('광명 롯데캐슬시그니처', 8) — 전부 '비슷한 이름'(원주는 매매 0건) */
const RPC_GLUED = [
  pv("노원롯데캐슬시그니처", "서울 노원구", "노원구 상계동 1410", false, 99, 29),
  pv("강릉롯데캐슬시그니처", "강릉시", "강릉시 교동 2000", false, 18, 16),
  pv("원주롯데캐슬시그니처", "원주시", "원주시 반곡동 1507-1", false, 0, 0),
  pv("구리역롯데캐슬시그니처(C1)", "구리시", "구리시 인창동 289-29", false, 1, 1),
  pv("구리역롯데캐슬시그니처(C2)", "구리시", "구리시 인창동 290-3", false, 1, 1),
  pv("롯데캐슬", "서울 중구", "중구 황학동 2545", false, 365, 30),
  pv("롯데캐슬", "화성 동탄구", "화성시 동탄구 석우동 55", false, 136, 27),
  pv("롯데캐슬", "서울 양천구", "양천구 신월동 1063", false, 214, 21),
];
/** complex_tx_stats_base 광명시 · 매매 단지 · 이름 조각 OR(3행) */
const GWANGMYEONG_ROWS = [
  stats("철산역롯데캐슬&SKVIEW클래스티지", "광명시", 17, "광명시 철산동 639-1", 84),
  stats("롯데낙천대", "광명시", 9, "광명시 철산동 627", 72),
  stats("바움캐슬주상복합아파트", "광명시", 0, "광명시 소하동 1240-4", 4),
];

/* ── 1. 지역 낱말 + 이름 ─────────────────────────────────────────────── */

test("[1255 · C] 1 · '광명롯데캐슬시그니처' — 자동완성 1위가 노원 → 철산역롯데캐슬&SKVIEW클래스티지(광명시) · 지도 자동 선택은 여전히 안 한다", async () => {
  /* planSearch 가 붙여 쓴 말을 "광명 롯데캐슬시그니처" 로 나눈 꼴(1206) */
  const plan = planOf("광명 롯데캐슬시그니처", [GWANGMYEONG]);
  assert.equal(plan.nameQuery, "광명 롯데캐슬시그니처");
  /* 이전: 이름 색인 결과 그대로(집계표 물러서기도 0건) */
  const before = previewHits(plan.nameQuery, RPC_GLUED).map(toItem);
  assert.equal(before[0].name, "노원롯데캐슬시그니처");
  assert.ok(!before.some((x) => x.region === "광명시"), "광명시 단지는 한 줄도 없었다");
  /* 이후 */
  const db = fakeDb({ data: GWANGMYEONG_ROWS, error: null });
  const { items, partial } = await replay(plan, RPC_GLUED, { scoped: db });
  assert.equal(partial, false);
  assert.deepEqual(
    items.map((x) => `${x.name}|${x.region}`),
    [
      "철산역롯데캐슬&SKVIEW클래스티지|광명시",
      "노원롯데캐슬시그니처|서울 노원구",
      "강릉롯데캐슬시그니처|강릉시",
      "구리역롯데캐슬시그니처(C1)|구리시",
      "구리역롯데캐슬시그니처(C2)|구리시",
      "롯데캐슬|서울 중구",
      "롯데캐슬|화성 동탄구",
      "롯데캐슬|서울 양천구",
    ],
  );
  assert.equal(items[0].area, "철산동");
  assert.equal(items[0].fuzzy, true, "지역 안 후보도 '비슷한 이름' 배지");
  assert.equal(autoPick(items), null, "지도 ?q= 는 비슷한 이름을 자동으로 고르지 않는다(예전과 같다)");
  /* 묻는 것은 광명시 한 곳 · 매매 단지 · 이름 조각 OR 한 줄 */
  assert.deepEqual(db.calls.find((c) => c[0] === "from"), ["from", "complex_tx_stats_base"]);
  assert.deepEqual(db.calls.find((c) => c[0] === "in"), ["in", "region_name", ["광명시"]]);
  assert.equal(db.calls.filter((c) => c[0] === "from").length, 1);
});

test("[1255 · C] 1 · '광명 롯데캐슬' — 범위 안 확실한 결과(철산역…)가 이미 1위면 더 묻지 않고 그대로", async () => {
  const plan = planOf("광명 롯데캐슬", [GWANGMYEONG, GWANGMYEONG_DONG]);
  assert.deepEqual(nameScope(plan), { regions: ["광명시"], dong: null }, "시 · 동이 같은 낱말이면 시");
  const rpc = [
    pv("철산역롯데캐슬&SKVIEW클래스티지", "광명시", "광명시 철산동 639-1", true, 84, 17),
    pv("롯데캐슬", "서울 중구", "중구 황학동 2545", false, 365, 30),
    pv("롯데캐슬", "화성 동탄구", "화성시 동탄구 석우동 55", false, 136, 27),
  ];
  const db = fakeDb({ data: GWANGMYEONG_ROWS, error: null });
  const { items } = await replay(plan, rpc, { scoped: db });
  assert.deepEqual(items.map((x) => x.name), ["철산역롯데캐슬&SKVIEW클래스티지", "롯데캐슬", "롯데캐슬"]);
  assert.equal(db.calls.length, 0, "추가 조회 0");
  assert.equal(autoPick(items), "철산역롯데캐슬&SKVIEW클래스티지");
});

test("[1255 · C] 1 · 지역 안 조회를 못 물어봤으면 — 지역 안 비슷한 이름만 앞으로 · 캐시하지 않는다(partial)", async () => {
  const plan = planOf("광명 롯데캐슬시그니처", [GWANGMYEONG]);
  const rpc = [...RPC_GLUED, pv("광명롯데어딘가", "광명시", "광명시 하안동 1", false, 3, 1)];
  const { items, partial } = await replay(plan, rpc, { scoped: fakeDb({ data: null, error: { message: "timeout" } }) });
  assert.equal(partial, true);
  assert.equal(items[0].region, "광명시", "이름 색인이 준 지역 안 후보가 다른 지역보다 위");
  assert.equal(items.length, LIMIT);
});

test("[1255 · C] 1 · 타자마다 도는 자리라 싸게 — 지역 낱말이 없거나 · 물을 조각이 없으면 DB 를 안 부른다", async () => {
  /* 지역 낱말 없음 · 시·도 전체 · 지역만 친 검색 · 조건 검색은 범위가 아니다 */
  assert.equal(nameScope(planOf("롯데캐슬시그니처", [])), null);
  assert.equal(nameScope(planOf("이마크빙", [])), null);
  const gu = area({ kind: "sigungu", label: "서울 서초구", regions: ["서울 서초구"], matchToken: "서초구", matchRank: 3 });
  assert.equal(nameScope(planOf("서초구", [gu])), null);
  assert.equal(nameScope(planOf("서초구 45평", [gu])), null);
  /* "광명 롯"(한 글자) — 범위는 있지만 이름 조각이 없어 묻지 않는다 */
  const db = fakeDb({ data: GWANGMYEONG_ROWS, error: null });
  const { items } = await replay(planOf("광명 롯", [GWANGMYEONG]), [], { scoped: db });
  assert.deepEqual(items, []);
  assert.equal(db.calls.length, 0);
});

/* ── 2. 동 + 지번 ───────────────────────────────────────────────────── */

test("[1255 · C] 2 · '서초동 1685' — 0건 → 삼풍아파트 · 아크로비스타(확실한 결과 · 지도 자동 선택 대상)", async () => {
  const plan = planOf("서초동 1685", [SEOCHO_DONG]);
  assert.deepEqual(jibunQuery(plan), { regions: ["서울 서초구"], dong: "서초동", main: "1685", sub: null });
  /* 이전: 이름 색인 0건 · 집계표 물러서기 0건 → suggestions [] */
  assert.deepEqual(previewHits(plan.nameQuery, []), []);
  const jib = fakeDb({
    data: [stats("아크로비스타", "서울 서초구", 7, "서초구 서초동 1685-3", 77), stats("삼풍아파트", "서울 서초구", 2, "서초구 서초동 1685", 128)],
    error: null,
  });
  const scoped = fakeDb({ data: [], error: null });
  const { items, partial } = await replay(plan, [], { jibun: jib, scoped });
  assert.equal(partial, false);
  assert.deepEqual(items.map((x) => [x.name, x.area, x.fuzzy]), [["삼풍아파트", "서초동", false], ["아크로비스타", "서초동", false]]);
  assert.equal(autoPick(items), "삼풍아파트");
  assert.deepEqual(jib.calls.find((c) => c[0] === "like"), ["like", "address", "%서초동 1685%"]);
  assert.equal(scoped.calls.length, 0, "지번이 맞으면 지역 먼저는 돌지 않는다");
});

test("[1255 · C] 2 · 지번 + 이름 · 지번 조회 실패 — 확실한 이름 결과는 뒤에(비슷한 이름은 버림) · 실패면 이름 결과 그대로 + 캐시 안 함", async () => {
  const plan = planOf("서초동 1685", [SEOCHO_DONG]);
  const rpc = [pv("서초동아", "서울 서초구", "서초구 서초동 1527-14", false, 2, 1)];
  const jib = () => fakeDb({ data: [stats("삼풍아파트", "서울 서초구", 2, "서초구 서초동 1685", 128)], error: null });
  const ok = await replay(plan, rpc, { jibun: jib() });
  assert.deepEqual(ok.items.map((x) => x.name), ["삼풍아파트"], "지번이 맞았으면 '비슷한 이름' 은 소음");
  const failed = await replay(plan, rpc, { jibun: fakeDb({ data: null, error: { message: "x" } }) });
  assert.equal(failed.partial, true);
  assert.deepEqual(failed.items.map((x) => x.name), ["서초동아"]);
  /* 지번 꼴이 아니면 묻지 않는다 */
  assert.equal(jibunQuery(planOf("서초동 래미안", [SEOCHO_DONG])), null);
  assert.equal(jibunQuery(planOf("1685", [])), null);
});

/* ── 3. 자판 낱자 오타 — 이미 같은 제안 함수 ───────────────────────────── */

test("[1255 · C] 3 · '이마크빙' — 자동완성의 0건 제안(similar)은 통합 검색과 같은 suggestComplexes(1254 낱자 조각 · 낱자 점수)", () => {
  const r = strip(read(SUGGEST));
  assert.match(r, /if \(suggestions\.length === 0\) \{\s*similar = \(await suggestComplexes\(plan\.nameQuery, 5\)\)\.map\(rowToItem\);/);
  const at = r.indexOf("scopeFirst(");
  assert.ok(at >= 0 && at < r.indexOf("similar = (await suggestComplexes("), "지역 먼저가 끝난 뒤에도 0건일 때만 제안");
  /* 운영 행(2026-12-09 · 매매 단지 · '마크' 조각) — 리마크빌구의 는 낱자 오타 점수로 맨 앞 묶음. 같은 점수(두 타)인
     월영마크리움주상복합(최근 거래 4)과는 거래 순으로 갈린다 — 1254 순위 그대로(이 일에서 바꾸지 않음) */
  const row = (complex_name: string, recent: number) => ({ region_name: "어딘가", complex_name, address: null, recent_trade_count: recent });
  const rows = [
    row("e편한세상사천스카이마리나", 12),
    row("랜드마크시티센트럴더샵", 47),
    row("월영마크리움주상복합", 4),
    row("대우월드마크", 5),
    row("마크리엘", 0),
    row("리마크빌구의", 0),
  ];
  const top = rankTokenSuggestions("이마크빙", ["이마크빙", "이마"], rows, 5).map((x) => x.complex_name);
  assert.ok(top.indexOf("리마크빌구의") <= 1, `리마크빌구의 가 앞 두 칸 안: ${top.join(",")}`);
  assert.ok(jamoTypoScore("이마크빙", "리마크빌구의") > 0);
  assert.equal(jamoTypoScore("이마크빙", "랜드마크시티센트럴더샵"), 0);
});

test("[1255 · C] 이마크빙 동률 — 같은 타수면 이름 첫머리에서 맞은 리마크빌구의가 최근 거래 많은 월영마크리움보다 위(제안 · 통합 둘 다)", () => {
  /* 운영 12-09: 두 후보 모두 두 타 차이(0.78) → 예전에는 최근 거래(4 대 0)로 월영마크리움이 1위 */
  assert.equal(jamoTypoScore("이마크빙", "리마크빌구의"), jamoTypoScore("이마크빙", "월영마크리움주상복합"));
  assert.equal(jamoTypoAnchored("이마크빙", "리마크빌구의"), 1);
  assert.equal(jamoTypoAnchored("이마크빙", "월영마크리움주상복합"), 0);
  assert.equal(jamoTypoAnchored("시그닟니", "시그마"), 0, "허용 타수 밖이면 0");
  const row = (complex_name: string, recent: number) => ({ region_name: "어딘가", complex_name, address: null, recent_trade_count: recent });
  const token = rankTokenSuggestions("이마크빙", ["마크", "크빙"], [row("월영마크리움주상복합", 4), row("리마크빌구의", 0)], 5);
  assert.deepEqual(token.map((x) => x.complex_name), ["리마크빌구의", "월영마크리움주상복합"]);
  const fuzzy = rankFuzzySuggestions("이마크빙", [{ id: "a", name: "월영마크리움주상복합" }, { id: "b", name: "리마크빌구의" }], 5, 0);
  assert.deepEqual(fuzzy.map((x) => x.name), ["리마크빌구의", "월영마크리움주상복합"]);
  /* 점수가 다르면 예전 순서 그대로 — 첫머리 가르기는 동률일 때만 */
  const diff = rankFuzzySuggestions("래미안", [{ id: "a", name: "래미안퍼스티지" }, { id: "b", name: "반포래미안" }], 5, 0);
  assert.equal(diff[0].name, "래미안퍼스티지");
});

/* ── 배선 ───────────────────────────────────────────────────────────── */

test("[1255 · C] 배선 — 자동완성: 지번은 이름 색인과 나란히 · 맞으면 합치고 · 지역 먼저는 확실한 지역 안 결과가 없을 때만 · 실패는 캐시 안 함", () => {
  const r = strip(read(SUGGEST));
  assert.match(r, /import \{ inRegionScope, jibunQuery, mergeJibunHits, nameScope, scopeFirst \} from "@\/lib\/search\/scope-boost";/);
  assert.match(r, /searchComplexesByJibun,\s*searchComplexesInScope,/);
  /* 지번 */
  assert.match(r, /const jq = jibunQuery\(plan\);\s*const jibunP = jq \? searchComplexesByJibun\(jq, LIMIT\)\.catch\(\(\) => null\) : null;/);
  assert.ok(r.indexOf("const jibunP =") < r.indexOf("const hits ="), "이름 색인을 기다리기 전에 띄운다");
  assert.match(r, /if \(jibunP && byJibun === null\) partial = true;/);
  assert.match(r, /if \(jibunHit\) \{\s*suggestions = mergeJibunHits\(byJibun\.map\(hitToItem\), \(hits \?\? \[\]\)\.map\(hitToItem\), jq, LIMIT\);/);
  assert.ok(r.indexOf("if (jibunHit)") < r.indexOf("{ skipRpc: true }"), "지번이 맞으면 집계표 물러서기를 건너뛴다");
  /* 지역 먼저 */
  assert.match(r, /const rs = jibunHit \? null : nameScope\(plan\);/);
  assert.match(r, /if \(rs && !suggestions\.some\(\(c\) => c\.fuzzy !== true && inRegionScope\(c, rs\)\)\) \{/);
  assert.match(r, /const scoped = await searchComplexesInScope\(rs, plan\.nameTokens\.join\(" "\), LIMIT\)\.catch\(\(\) => null\);/);
  assert.match(r, /if \(scoped === null\) partial = true;/);
  assert.match(r, /suggestions = scopeFirst\(suggestions, \(scoped \?\? \[\]\)\.map\(hitToItem\), rs, LIMIT\);/);
  assert.ok(r.indexOf("{ skipRpc: true }") < r.indexOf("const rs ="), "물러서기 결과까지 본 뒤에 지역 먼저");
  /* 조건 · 지역 검색(plan.filter)은 손대지 않는다 — 새 조회는 그 갈래가 돌아간 뒤에만 */
  assert.ok(r.indexOf("runFilteredSearch(plan.filter") < r.indexOf("jibunQuery(plan)"));
  /* 캐시: 못 물어본 응답(partial)은 예전처럼 no-store */
  assert.match(r, /"Cache-Control": lookupFailed \|\| partial\s*\?\s*"no-store"\s*:\s*"public, s-maxage=3600, stale-while-revalidate=86400"/);
});

test("[1255 · C] 배선 — 통합 검색과 같은 규칙 · 같은 조회(라우트에 집계표 질의를 따로 두지 않는다)", () => {
  const s = strip(read(SUGGEST));
  const u = strip(read(UNIFIED));
  for (const src of [s, u]) {
    assert.match(src, /const jq = jibunQuery\(plan\);/);
    assert.match(src, /c\.fuzzy !== true && inRegionScope\(c, rs\)/);
    assert.match(src, /searchComplexesInScope\(rs, plan\.nameTokens\.join\(" "\), [A-Za-z]+\)\.catch\(\(\) => null\)/);
    assert.match(src, /scopeFirst\([a-z]+, \(scoped \?\? \[\]\)\.map\(hit[A-Za-z]+\), rs, [A-Za-z]+\)/);
    assert.match(src, /mergeJibunHits\(byJibun\.map\(hit[A-Za-z]+\), /);
    assert.doesNotMatch(src, /complex_tx_stats_base/, "집계표 조회는 lib/search/complex-search 한 곳");
  }
});
