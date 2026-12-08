/**
 * [1254 · 검색] 지역 낱말 + 이름 · 동 + 지번 — 순수 함수(서버 경로 lib/search/complex-search · 통합 검색 · 테스트 공용).
 *
 * ── 지역 먼저 (운영 재현 2026-12-08) ──────────────────────────────────────
 * "광명롯데캐슬시그니처" 는 지역 해석(intent-server · 1206 붙여 쓴 지역)이 광명시를 읽어 범위 줄에 "광명시" 를 띄우면서도,
 * 단지 줄 1위는 노원롯데캐슬시그니처(서울 노원구)였다. 이름 색인(search_complexes_preview)은 "광명" 을 지역 토큰으로 쓸 이름 후보를
 * 하나도 못 모았고(광명시의 그 단지 이름은 "철산역롯데캐슬&SKVIEW클래스티지"), 트라이그램이 모은 다른 지역의 비슷한 이름만 남았다.
 * 이제 이름 검색 범위(scope)가 시·군·구·동으로 정해졌는데 그 안의 확실한 결과가 없으면,
 *   · 그 지역 안에서만 이름 조각(낱말 · 두 글자 조각)으로 한 번 더 묻고(단지 집계표 · 지역 열은 기본 키 앞자리라 지역 행만 훑는다),
 *   · 지역 안 비슷한 이름을 다른 지역의 비슷한 이름보다 **위에** 둔다(확실한 결과는 그 순서 그대로 맨 앞).
 * 지역 안 후보끼리는 이미 지역이 맞았으니 이름 문턱을 낮춘다 — 질의 두 글자 조각 중 이름에 든 비율(롯데캐슬 = 3/7)도 점수로 친다.
 *
 * ── 동 + 지번 ───────────────────────────────────────────────────────────
 * "서초동 1685" 는 0건이었다(숫자 토큰은 이름에서만 찾는다). 단지 집계표(complex_tx_stats_base)의 address 가 대표 지번 주소
 * ("서초구 서초동 1685" · "서초구 서초동 1685-3")다 — 서초구 626 단지 중 실거래 주소가 둘 이상인 곳은 3곳뿐이라(2026-12-08 실측)
 * 대표 지번으로 충분하다. 지역 열(기본 키 앞자리)로 좁힌 뒤 주소 한 줄을 거르므로 새 색인 · 함수가 필요 없다.
 * 지번이 그대로 같은 단지("1685") → 본번만 같은 단지("1685-3") 순. 부번까지 치면("1685-3") 그 지번만.
 */
import { tokenizeComplexQuery } from "./complex-match";
import { FUZZY_SCORE_FLOOR, bigramCoverage, fuzzyNameScore } from "./fuzzy-suggest";

/** 이름 검색을 좁힐 지역 — 시군구(들) + 읍면동(있으면) */
export interface RegionScope {
  regions: string[];
  dong: string | null;
}

/** 검색 계획(lib/search/intent-server SearchPlan)에서 이 모듈이 보는 부분만 — 테스트가 계획 전체를 만들지 않게 */
export interface ScopePlanLike {
  mode: "filter" | "area" | "name";
  scope: { kind: string; regions: string[]; dong: string | null } | null;
  nameTokens: string[];
  parsed?: { rest: string[] };
  rows?: ReadonlyArray<{ kind: string; regions: string[]; dong: string | null; matchRank: number }>;
}

/** 지역 수 상한 — 시(구가 여럿인 시) · 같은 이름 동 몇 곳까지. 시·도 전체(서울 25구)는 "지역 낱말" 이 아니다 */
export const SCOPE_REGION_MAX = 12;

/** 이름 검색에 지역 낱말이 함께 있는가 — 있으면 그 범위(시·도 전체는 아님), 없으면 null */
export function nameScope(plan: ScopePlanLike): RegionScope | null {
  if (plan.mode !== "name" || !plan.scope || plan.nameTokens.length === 0) return null;
  if (plan.scope.kind === "sido") return null;
  const regions = [...new Set(plan.scope.regions.map((r) => (r ?? "").trim()).filter(Boolean))];
  if (regions.length === 0 || regions.length > SCOPE_REGION_MAX) return null;
  return { regions, dong: plan.scope.dong?.trim() || null };
}

/** 결과 한 줄이 범위 안인가 — 시군구가 같고, 동 범위면 읍면동도 같다(대표 지번 주소의 동 낱말) */
export function inRegionScope(
  c: { region: string; area?: string | null; address?: string | null },
  s: RegionScope,
): boolean {
  if (!s.regions.includes((c.region ?? "").trim())) return false;
  if (!s.dong) return true;
  return c.area === s.dong || ` ${c.address ?? ""} `.includes(` ${s.dong} `);
}

/**
 * 단지 줄 세우기 — ① 확실한 결과(fuzzy 아님)는 들어온 순서 그대로 ② 범위 안 비슷한 이름(새로 찾은 것 → 이름 색인이 준 것)
 * ③ 범위 밖 비슷한 이름. 같은 id 는 한 번 · cap 곳.
 */
export function scopeFirst<T extends { id: string; region: string; area?: string | null; address?: string | null; fuzzy?: boolean }>(
  base: readonly T[],
  scoped: readonly T[],
  s: RegionScope,
  cap: number,
): T[] {
  const sure = base.filter((c) => c.fuzzy !== true);
  const fuzzy = base.filter((c) => c.fuzzy === true);
  const ordered = [
    ...sure,
    ...scoped,
    ...fuzzy.filter((c) => inRegionScope(c, s)),
    ...fuzzy.filter((c) => !inRegionScope(c, s)),
  ];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const c of ordered) {
    if (!c?.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * 범위 안에서 물을 이름 조각 — 낱말(2자 이상 · 숫자만은 빼고) + 3자 이상 한글 낱말의 두 글자 조각. 최대 max 개.
 * "롯데캐슬시그니처" → [롯데캐슬시그니처, 롯데, 데캐, 캐슬, 슬시, 시그, 그니, 니처]. 지역 행만 훑으므로 조각이 흔해도 싸다.
 */
export function scopeNeedles(nameText: string, max = 10): string[] {
  const out: string[] = [];
  const push = (t: string) => {
    if (out.length < max && !out.includes(t)) out.push(t);
  };
  const toks = tokenizeComplexQuery(nameText ?? "").filter((t) => t.length >= 2 && !/^[0-9]+$/.test(t));
  for (const t of toks) push(t);
  for (const t of toks) {
    if (!/^[가-힣]{3,}$/.test(t)) continue;
    for (let i = 0; i + 2 <= t.length; i++) push(t.slice(i, i + 2));
  }
  return out;
}

/** 범위 안 후보의 이름 점수 — 제안 점수(fuzzyNameScore)와 두 글자 조각 비율 중 큰 쪽(지역이 이미 맞았으니 덜 깐깐하게) */
export function scopedNameScore(nameText: string, name: string): number {
  return Math.max(fuzzyNameScore(nameText, name), bigramCoverage(nameText, name));
}

/** 단지 집계표 한 행(이 모듈이 쓰는 열) */
export interface StatsRow {
  region_name: string;
  complex_name: string;
  address: string | null;
  trade_count: number | null;
  recent_trade_count: number | null;
  avg_price_manwon?: number | null;
  build_year?: number | null;
}

/** 범위 안 후보 → 이름 점수 순(같으면 최근 6개월 거래 많은 순) 상위 max 곳 · 문턱 미만 버림 · 매매 없는 단지(404) 버림 */
export function rankScopedRows<T extends StatsRow>(nameText: string, rows: readonly T[], max: number, floor = FUZZY_SCORE_FLOOR): T[] {
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (!r?.complex_name || !r.region_name || !(Number(r.trade_count ?? 0) > 0)) return false;
      const k = `${r.region_name}\u0001${r.complex_name}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => ({ r, s: scopedNameScore(nameText, r.complex_name) }))
    .filter((x) => x.s >= floor)
    .sort((a, b) => b.s - a.s || Number(b.r.recent_trade_count ?? 0) - Number(a.r.recent_trade_count ?? 0))
    .slice(0, max)
    .map((x) => x.r);
}

/* ── 동 + 지번 ───────────────────────────────────────────────────────── */

export interface Jibun {
  main: string;
  sub: string | null;
}

export interface JibunQuery extends Jibun {
  regions: string[];
  dong: string;
}

/** "1685" · "1685-3" · "1685번지" → 본번/부번. 산 지번 · 0 으로 시작 · 그 밖은 null */
export function parseJibun(tok: string): Jibun | null {
  const m = /^([1-9][0-9]{0,4})(?:-([1-9][0-9]{0,3}))?(?:번지)?$/.exec((tok ?? "").trim());
  return m ? { main: m[1], sub: m[2] ?? null } : null;
}

/**
 * 동 + 지번 검색인가 — 이름 검색 · 범위가 읍면동 · 남은 낱말이 지번 하나일 때만.
 * 동 이름만 쳤으면("서초동 1685") 같은 이름의 동이 있는 다른 시군구도 함께 본다("중앙동 123"). 시군구까지 쳤으면 그 안만.
 */
export function jibunQuery(plan: ScopePlanLike): JibunQuery | null {
  if (plan.mode !== "name" || plan.scope?.kind !== "dong" || !plan.scope.dong) return null;
  if (plan.nameTokens.length !== 1) return null;
  const j = parseJibun(plan.nameTokens[0]);
  if (!j) return null;
  const dong = plan.scope.dong.trim();
  const regions = new Set(plan.scope.regions.map((r) => r.trim()).filter(Boolean));
  if (plan.parsed?.rest.length === 2) {
    for (const r of plan.rows ?? []) {
      if (r.kind === "dong" && r.dong === dong && r.matchRank >= 2) for (const g of r.regions) if (g.trim()) regions.add(g.trim());
    }
  }
  const list = [...regions].slice(0, SCOPE_REGION_MAX);
  return list.length > 0 ? { regions: list, dong, main: j.main, sub: j.sub } : null;
}

/** 주소에서 거를 LIKE 패턴 — 동 바로 뒤 본번("%서초동 1685%"). 부번 · 숫자 경계는 jibunMatch 가 본다 */
export function jibunLikePattern(q: Pick<JibunQuery, "dong" | "main">): string {
  return `%${q.dong} ${q.main}%`;
}

/** 대표 지번 주소가 지번과 맞나 — 2 그대로 같음 · 1 본번만 같음(질의에 부번이 없을 때) · 0 아님 */
export function jibunMatch(address: string | null | undefined, q: Pick<JibunQuery, "dong" | "main" | "sub">): 0 | 1 | 2 {
  const toks = (address ?? "").trim().split(/\s+/);
  const at = toks.indexOf(q.dong);
  if (at < 0) return 0;
  const j = parseJibun(toks[at + 1] ?? "");
  if (!j || j.main !== q.main) return 0;
  if (q.sub) return j.sub === q.sub ? 2 : 0;
  return j.sub ? 1 : 2;
}

/** 지번 후보 → 그대로 같은 것 먼저 · 최근 6개월 거래 순 · 매매 없는 단지(404) 버림 · 상위 max 곳 */
export function rankJibunRows<T extends StatsRow>(rows: readonly T[], q: Pick<JibunQuery, "dong" | "main" | "sub">, max: number): T[] {
  return rows
    .filter((r) => r?.complex_name && r.region_name && Number(r.trade_count ?? 0) > 0)
    .map((r) => ({ r, m: jibunMatch(r.address, q) }))
    .filter((x) => x.m > 0)
    .sort((a, b) => b.m - a.m || Number(b.r.recent_trade_count ?? 0) - Number(a.r.recent_trade_count ?? 0))
    .slice(0, max)
    .map((x) => x.r);
}

/**
 * 지번 결과와 이름 결과 합치기 — 이름 결과는 확실한 것만(지번이 맞았으면 '비슷한 이름' 은 소음이다).
 * 지번이 3자리 이상이거나 부번까지 쳤으면 지번 단지 먼저. 한두 자리("목동 7")는 단지 번호일 수 있어 이름 결과(목동신시가지7) 먼저.
 * 같은 id 한 번 · cap 곳.
 */
export function mergeJibunHits<T extends { id: string; fuzzy?: boolean }>(
  byJibun: readonly T[],
  named: readonly T[],
  j: Jibun,
  cap: number,
): T[] {
  const sure = named.filter((c) => c.fuzzy !== true);
  const ordered = j.sub != null || j.main.length >= 3 ? [...byJibun, ...sure] : [...sure, ...byJibun];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const c of ordered) {
    if (!c?.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
    if (out.length >= cap) break;
  }
  return out;
}
