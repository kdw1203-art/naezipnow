import { NextResponse } from "next/server";
import { searchComplexes, suggestComplexes, type ComplexRow } from "@/lib/complex/complex-store";
import { noteCoverUrl } from "@/lib/notes/cover/resolve";
import { parseDong } from "@/lib/complex/dong";
import {
  searchComplexPreviews,
  searchComplexesByJibun,
  searchComplexesInScope,
  type ComplexSearchHit,
} from "@/lib/search/complex-search";
import { inRegionScope, jibunQuery, mergeJibunHits, nameScope, scopeFirst } from "@/lib/search/scope-boost";
import type { ComplexPreview } from "@/lib/search/complex-preview";
import { LISTING_TYPE_LABEL, type ListingType } from "@/lib/listings/store-db";
import { getServiceSupabase } from "@/lib/supabase/service";
import { formatPriceKrw, formatRentLabel } from "@/lib/listings/format";
import { dbUnavailable } from "@/lib/api/db-unavailable";
import { logger } from "@/lib/log";
import { getClientIp, keyRateLimit, tooManyRequests } from "@/lib/rate-limit";
import { recordSearchQuery } from "@/lib/search/query-stats";
import { expandComplexAlias, normalizeSearchQuery, stripLoneJamo } from "@/lib/search/normalize-query";
import { FUZZY_SCORE_FLOOR, FUZZY_SUGGEST_MAX, fuzzyNameScore, rankFuzzySuggestions, suggestKey, suggestQueryVariants } from "@/lib/search/fuzzy-suggest";
import { searchOutcome } from "@/lib/search/search-outcome";
import { isStoryPost } from "@/lib/town/post-href";
import {
  intentInfo,
  loadChildren,
  loadSuggestWords,
  planSearch,
  preParse,
  runFilteredSearch,
} from "@/lib/search/intent-server";

/* 통합 검색 API — 단지 + 매물 + 임장노트 + 이야기 + 뉴스를 한 번에.
   그룹별 상위 ~5건, 각 소스 실패 시 해당 그룹만 [] (부분 실패 허용).

   [1007 · P2] "뉴스" 그룹이 board_posts 전체(자동수집 여부 무관)를 한 종류로 돌려주고
   클라이언트가 전부 /town/news/ 로 보냈다 — 1006 이 사람 글을 /town/story/ 로 분리했는데
   검색만 옛 규칙이었다(사람 글이면 리다이렉트 한 홉). 이제 이야기(stories)와 뉴스(news)를
   가른다: 판정은 lib/town/post-href isStoryPost(is_automated ≠ true) 하나. 이야기는
   posts 표(이웃 글의 주 소스)도 함께 찾는다 — 예전엔 posts 표가 검색 대상이 아니었다.

   매물·노트·뉴스는 검색어를 DB단 ilike 로 내려보낸다. 예전엔 "최신 상위 N건을
   통째로 받아 JS includes" 방식이라, 최신 N건 밖의 글은 검색어가 정확해도
   영원히 검색되지 않았다(도달 불가).

   [1008 · S] 단지 그룹은 자동완성과 같은 search_complexes_preview(v2)를 먼저 부른다.
   예전의 searchComplexes 는 complex_name ILIKE '%원문%' 이라 띄어쓰기·괄호 한 글자 차이에 0건이었다 —
   2026-09-21 실측 /search 검색 11건 중 9건(82%)이 결과 없음("E편한세상 사천"×3 · "사천 스카이" ·
   "한가람삼성" · "그린타운우성" · "벽절골롯데"). 미리보기 값(읍면동·세대수·6개월 거래)도 함께 내려
   같은 이름 단지를 고를 수 있게 한다. RPC 가 실패했거나 '비슷한 이름' 만 줬으면 searchComplexes(같은 순위
   규칙의 집계표 경로)가 한 번 더 본다.

   [1026d · 검색] 단지 그룹은 검색어를 먼저 읽는다(lib/search/intent-server) — 조건("신축"·"30평대"·"10억 이하")이나
   지역 이름만("마포구"·"대치동") 쳤으면 search_complexes_filtered 로 그 범위·조건의 단지를 거래 많은 순으로(총 개수 포함),
   그 밖은 예전 그대로 이름으로 찾는다. 응답에 intent · areas(지역 줄) · related(연관 검색)를 싣는다.
   ?cx=N(최대 20) — /search 화면이 단지 그룹을 더 많이 받을 때. 다른 그룹 검색어는 원문 그대로다.
   [1026e] next · complete · related — 연관 검색어 엔진(lib/search/intent-server loadSuggestWords). */

export const runtime = "nodejs";

const GROUP_CAP = 5;

/** [1008 · S] 미리보기 값(area·households·recentTradeCount·avgPriceManwon·buildYear·fuzzy)은 선택 — 옛 응답엔 없다 */
export interface UnifiedComplex extends ComplexPreview {
  id: string;
  name: string;
  region: string;
  /** [1196] 단지 좌표(complex_geocode · 실거래 주소 지오코딩) — 검색 결과 지도용. 모르면 없음 */
  lat?: number | null;
  lng?: number | null;
}

/** [1196] 검색 결과 단지에 좌표를 붙인다 — 한 번의 조회(이름 in · 지역 일치). 실패하면 좌표 없이 그대로 */
async function withCoords(
  sb: ReturnType<typeof getServiceSupabase>,
  rows: UnifiedComplex[],
): Promise<UnifiedComplex[]> {
  if (!sb || rows.length === 0) return rows;
  try {
    const names = [...new Set(rows.map((r) => r.name))].slice(0, 40);
    const { data, error } = await sb
      .from("complex_geocode")
      .select("region_name,complex_name,lat,lng")
      .eq("status", "ok")
      .in("complex_name", names)
      .in("region_name", [...new Set(rows.map((r) => r.region))].slice(0, 20))
      .limit(400);
    if (error || !data) return rows;
    const key = (region: string, name: string) => `${region.replace(/\s/g, "")}|${name}`;
    const m = new Map<string, { lat: number; lng: number }>();
    for (const d of data as Array<{ region_name: string; complex_name: string; lat: number | null; lng: number | null }>) {
      if (d.lat != null && d.lng != null) m.set(key(d.region_name, d.complex_name), { lat: Number(d.lat), lng: Number(d.lng) });
    }
    return rows.map((r) => {
      const c = m.get(key(r.region, r.name));
      return c ? { ...r, lat: c.lat, lng: c.lng } : r;
    });
  } catch {
    return rows;
  }
}

/** [1254] 검색 결과 한 줄(지역 안 후보 · 지번) → 통합 검색 단지 항목 */
function hitToUnified(h: ComplexSearchHit): UnifiedComplex {
  return {
    id: h.id,
    name: h.name,
    region: h.region,
    area: h.area ?? null,
    address: h.address ?? null,
    roadAddress: h.roadAddress ?? null,
    households: h.households ?? null,
    recentTradeCount: h.recentTradeCount ?? null,
    avgPriceManwon: h.avgPriceManwon ?? null,
    buildYear: h.buildYear ?? null,
    fuzzy: h.fuzzy === true,
  };
}

/** 단지 행 → 통합 검색 단지 항목("사천시 사천시" 처럼 시군구가 한 낱말일 때 두 번 적지 않는다) */
function complexRowToUnified(c: ComplexRow): UnifiedComplex {
  return {
    id: c.id,
    name: c.name,
    region: c.city === c.district ? c.city : `${c.city} ${c.district}`.trim(),
    area: parseDong(c.address),
    address: c.address || null,
    roadAddress: c.road_address || null,
    households: c.households,
    buildYear: c.build_year,
  };
}
export interface UnifiedListing {
  id: string;
  title: string;
  price: string;
}
export interface UnifiedNote {
  id: string;
  title: string;
  /** [1015 · 썸네일] 행 왼쪽 정사각 썸네일(고른 템플릿 → 첫 사진), 없으면 null */
  cover?: string | null;
  region?: string | null;
}
export interface UnifiedNews {
  id: string;
  title: string;
  source: string;
  /** [1007] 표시 시각(ISO) — source_published_at 없으면 created_at. 클라이언트가 상대 시각으로 그린다 */
  publishedAt: string | null;
}
/** [1007 · P2] 이웃 글(이야기) — 작성자·동네·댓글 수(뉴스 행과 다른 재질로 그린다) */
export interface UnifiedStory {
  id: string;
  title: string;
  author: string;
  /** "서울 송파구" — 없으면 "" */
  region: string;
  createdAt: string | null;
  /** 댓글 수 — posts 표는 comment_count 컬럼. board_posts 는 세지 않는다(null: 중첩 count 가
   *  pg_stat 상위 229ms×21k 였다 — P1 이 정리 중인 경로를 검색이 또 밟지 않는다) */
  commentCount: number | null;
}

export interface UnifiedResults {
  complexes: UnifiedComplex[];
  listings: UnifiedListing[];
  notes: UnifiedNote[];
  stories: UnifiedStory[];
  news: UnifiedNews[];
}

function listingPrice(row: {
  listing_type: string;
  price_krw: number | null;
  deposit_krw: number | null;
  monthly_krw: number | null;
}): string {
  if (row.listing_type === "monthly") {
    return formatRentLabel(row.deposit_krw ?? 0, row.monthly_krw ?? 0);
  }
  const won = row.listing_type === "jeonse" ? row.deposit_krw : row.price_krw;
  return won != null ? formatPriceKrw(won) : "—";
}

/**
 * 그룹별 조회 — 실패해도 다른 그룹은 살린다. 다만 빈 배열로 뭉개지 않는다.
 *
 * 예전엔 `catch { return [] }` 였다. 그러면 DB 가 흔들린 순간 화면은
 * "‘{검색어}’ 검색 결과가 없어요"라고 단정했다 — 매물도 노트도 그대로 있는데.
 * 사용자는 검색어를 의심하며 같은 검색을 반복하게 된다. 그래서 실패한 그룹의
 * 이름을 응답에 실어 보내고(failed[]), 클라이언트가 "없음"과 다른 문장을 쓴다.
 */
type GroupResult<T> = { rows: T[]; failed: boolean };
async function safe<T>(label: string, fn: () => Promise<T[]>): Promise<GroupResult<T>> {
  try {
    return { rows: await fn(), failed: false };
  } catch (e) {
    logger.error(`[db-unavailable] 통합 검색 — ${label}`, e);
    return { rows: [], failed: true };
  }
}

/** PostgREST or() 필터에 안전한 ilike 패턴 — 구문 문자(콤마·괄호)와 와일드카드 제거.
 *  [개선 #31] 공백은 % 로 바꾼다: "잠실 주공" ↔ "잠실주공5단지"처럼 띄어쓰기
 *  표기 차이가 0건의 최다 원인이었다(단어 순서는 유지된 채 사이만 느슨해진다). */
function ilikePattern(term: string): string {
  return `%${term
    .replace(/[,()%_]/g, " ")
    .trim()
    .replace(/\s+/g, "%")}%`;
}

export async function GET(req: Request) {
  /* [1080] 속도 제한이 없었다 — 다섯 표를 ilike 로 훑는 질의라 스크립트 하나가 DB 를 밀 수 있다. IP 당 분 60회(KV 고정 창) */
  const rl = await keyRateLimit(`search-unified:${getClientIp(req)}`, { max: 60, windowMs: 60_000 });
  if (!rl.ok) return tooManyRequests(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000)));
  const { searchParams } = new URL(req.url);
  /* [1248] 응답의 query 는 사용자가 친 원문 그대로, 읽기는 낱자(ㄱ·ㅅ…)를 지운 말로 */
  const typedQ = searchParams.get("q")?.trim() ?? "";
  const rawQ = stripLoneJamo(typedQ);
  // [개선 #31] 통용 약칭·"아파트" 꼬리 정규화 — 응답의 query 는 사용자가 친 원문 유지
  const q = normalizeSearchQuery(rawQ);
  /* [1008 · S] 단지 그룹은 약칭만 펼치고 '아파트' 꼬리를 떼지 않는다 — 원문 일치("공작아파트")를
     먼저 보고 꼬리 뗀 형("공작")을 그 아래에 둔다(순위 규칙 lib/search/complex-match). */
  const complexQ = expandComplexAlias(rawQ);

  const empty: UnifiedResults = { complexes: [], listings: [], notes: [], stories: [], news: [] };
  if (!q) return NextResponse.json({ ...empty, query: typedQ });
  /* [1007 · 리뷰 L3] 검색어 길이 상한 — 이야기 본문 ilike 가 붙어 긴 검색어의 비용이 커졌다. 80자면
     단지명·주소·문장 검색 전부를 덮고, 그 이상은 검색이 아니라 붙여넣기다. */
  if (q.length > 80) {
    return NextResponse.json({ ...empty, query: typedQ, error: "검색어는 80자까지예요" }, { status: 400 });
  }

  const sb = getServiceSupabase();
  const pattern = ilikePattern(q);
  let complexPartial = false;
  /* [1026d] 단지 그룹 줄 수 — /search 는 더 받는다(최대 20) */
  const cxRaw = Number(searchParams.get("cx"));
  const complexCap = Number.isFinite(cxRaw) && cxRaw > GROUP_CAP ? Math.min(20, Math.floor(cxRaw)) : GROUP_CAP;
  /* [1026d] 검색어 읽기(지역·조건·이름) — 다른 그룹과 나란히 돈다 */
  const planP = planSearch(rawQ);
  /* [1026e] 연관 검색어 엔진 — 다음 낱말 · 낱말 완성 · /search 칩 */
  const wordsP = planP.then(loadSuggestWords).catch(() => ({ next: [], complete: [], related: [] }));
  /* [보강] 동네로 좁히기 — /search 만 묻는다(?kids=1) */
  const childrenP = searchParams.get("kids") === "1" ? planP.then((p) => loadChildren(p)).catch(() => []) : Promise.resolve([]);
  /* [보강] 조건이 없으면 이름 검색을 지역 해석과 나란히 먼저 시작한다(지역 검색이면 버린다) */
  const pre = preParse(rawQ);
  const earlyHits = pre.filtered ? null : searchComplexPreviews(pre.nameQuery, complexCap).catch(() => null);
  let complexTotal: number | null = null;

  const [complexes, listings, notes, storyPosts, board] = await Promise.all([
    // 단지 — [1008 · S] search_complexes_preview(v2 순위 + 미리보기 값) 먼저, 실패하면 searchComplexes.
    safe<UnifiedComplex>("단지", async () => {
      const plan = await planP;
      if (plan.areasFailed) complexPartial = true;
      if (plan.filter) {
        const res = await runFilteredSearch(plan.filter, complexCap);
        if (!res) throw new Error("search_complexes_filtered 실패");
        complexTotal = res.total;
        return res.hits.map((h) => ({
          id: h.id,
          name: h.name,
          region: h.region,
          area: h.area ?? null,
          address: h.address ?? null,
          roadAddress: h.roadAddress ?? null,
          households: h.households ?? null,
          recentTradeCount: h.recentTradeCount ?? null,
          avgPriceManwon: h.avgPriceManwon ?? null,
          bandPriceManwon: h.bandPriceManwon ?? null,
          buildYear: h.buildYear ?? null,
        }));
      }
      const nameQ = plan.nameQuery || complexQ;
      /* [1254 · 검색 0건] 동 + 지번("서초동 1685") — 이름 색인은 숫자를 이름에서만 찾아 0건이었다. 대표 지번 주소로 나란히 찾는다
         (단지 집계표 · 지역 열로 좁힌 뒤 주소 한 줄 — lib/search/scope-boost jibunQuery). 맞으면 그 단지가 확실한 결과다. */
      const jq = jibunQuery(plan);
      const jibunP = jq ? searchComplexesByJibun(jq, complexCap).catch(() => null) : null;
      const rawHits = earlyHits && nameQ === pre.nameQuery ? await earlyHits : await searchComplexPreviews(nameQ, complexCap);
      /* [1248 · 검색 0건] 브랜드 오타만 고치면 이름이 **그대로** 같은 후보는 '비슷한 이름' 이 아니라 그 단지다
         ("레미안하이어스" → 래미안하이어스 · 운영 무결과 4회). 오타 접기는 lib/search/fuzzy-suggest suggestKey 한 곳. */
      const wantKey = suggestKey(nameQ);
      const hits = rawHits?.map((h) => (h.fuzzy && wantKey.length >= 3 && suggestKey(h.name) === wantKey ? { ...h, fuzzy: false } : h)) ?? null;
      /* [1008 · 리뷰 B] RPC 를 못 물어봤으면 집계표 경로의 답은 불완전하다 — 캐시하지 않고, 0건이어도 무결과로
         기록하지 않는다(아래 search_zero_results). */
      if (hits === null) complexPartial = true;
      const fromHits = () =>
        (hits ?? []).slice(0, complexCap).map((h) => ({
          id: h.id,
          name: h.name,
          region: h.region,
          area: h.area ?? null,
          address: h.address ?? null,
          roadAddress: h.roadAddress ?? null,
          households: h.households ?? null,
          recentTradeCount: h.recentTradeCount ?? null,
          avgPriceManwon: h.avgPriceManwon ?? null,
          buildYear: h.buildYear ?? null,
          fuzzy: h.fuzzy === true,
        }));
      if (jibunP) {
        const byJibun = await jibunP;
        if (byJibun === null) complexPartial = true;
        else if (jq && byJibun.length > 0) return mergeJibunHits(byJibun.map(hitToUnified), fromHits(), jq, complexCap);
      }
      const named = await (async (): Promise<UnifiedComplex[]> => {
        if (hits && hits.some((h) => !h.fuzzy)) return fromHits();
        /* 실패(null)·0건·'비슷한 이름' 뿐이면 집계표 경로(같은 순위 규칙, 확실한 일치만)가 한 번 더 본다 —
           RPC 가 아직 v1 이면 동네+단지명·괄호·띄어쓰기 차이를 여기서 잡는다(suggest 라우트 주석의 실측).
           거기서도 없으면 RPC 의 비슷한 이름 후보를 배지와 함께 둔다. RPC 는 다시 부르지 않는다(skipRpc). */
        let rows: ComplexRow[] = [];
        try {
          rows = await searchComplexes(nameQ, undefined, complexCap, undefined, { skipRpc: true });
        } catch (e) {
          if (!hits || hits.length === 0) throw e;
          /* 비슷한 이름 후보는 있다 — 보여 주되 불완전한 답이라 캐시하지 않는다(아래 Cache-Control) */
          complexPartial = true;
          logger.warn("[search] 통합 검색 단지 집계표 경로 실패 — 비슷한 이름 후보만 보냅니다", e);
        }
        return rows.length > 0 ? rows.slice(0, complexCap).map(complexRowToUnified) : fromHits();
      })();
      /* [1254] 지역 낱말 + 이름("광명롯데캐슬시그니처" · "부평 …" · "노원 …") — 범위 줄은 광명시인데 단지 1위가 노원롯데캐슬시그니처였다.
         범위(시·군·구·동) 안 확실한 결과가 없으면 그 지역 안에서만 이름 조각으로 한 번 더 묻고, 지역 안 비슷한 이름을 다른 지역의
         비슷한 이름보다 위에 둔다(확실한 결과는 그 순서 그대로 맨 앞 — lib/search/scope-boost scopeFirst). */
      const rs = nameScope(plan);
      if (!rs || named.some((c) => c.fuzzy !== true && inRegionScope(c, rs))) return named;
      const scoped = await searchComplexesInScope(rs, plan.nameTokens.join(" "), complexCap).catch(() => null);
      if (scoped === null) complexPartial = true;
      return scopeFirst(named, (scoped ?? []).map(hitToUnified), rs, complexCap);
    }),
    // 매물 — 승인 매물에서 단지명·지역·설명을 DB단 ilike 매칭
    safe<UnifiedListing>("매물", async () => {
      if (!sb) return [];
      const { data, error } = await sb
        .from("listings")
        .select("id, complex_name, region_name, listing_type, price_krw, deposit_krw, monthly_krw")
        .eq("status", "approved")
        .eq("is_hidden", false)
        .is("deleted_at", null)
        .or(
          `complex_name.ilike.${pattern},region_name.ilike.${pattern},description.ilike.${pattern}`,
        )
        .order("created_at", { ascending: false })
        .limit(GROUP_CAP);
      /* error 와 !data 를 같이 묶으면 "못 읽음"이 "없음"이 된다 — 나눠서 던진다. */
      if (error) throw new Error(`listings 조회 실패: ${error.message}`);
      if (!data) return [];
      return (data as Array<Record<string, unknown>>).map((l) => ({
        id: String(l.id),
        title: `${String(l.complex_name ?? "")} · ${
          LISTING_TYPE_LABEL[(l.listing_type as ListingType) ?? "sale"] ?? "매물"
        }`,
        price: listingPrice({
          listing_type: String(l.listing_type ?? "sale"),
          price_krw: l.price_krw != null ? Number(l.price_krw) : null,
          deposit_krw: l.deposit_krw != null ? Number(l.deposit_krw) : null,
          monthly_krw: l.monthly_krw != null ? Number(l.monthly_krw) : null,
        }),
      }));
    }),
    // 임장노트 — 공개 노트에서 제목·지역·단지명·요약을 DB단 ilike 매칭
    safe<UnifiedNote>("임장노트", async () => {
      if (!sb) return [];
      const { data, error } = await sb
        .from("inspection_notes")
        .select("id, title, region, apt_name, summary, sections, checklist, transportation, weather, score_location, score_school, score_transport, score_facility, score_future, metadata, photos")
        .eq("is_public", true)
        .or(
          /* [#129] 메모 본문까지 전문 검색 — trgm 인덱스(20260823150000)로 뒷받침 */
          `title.ilike.${pattern},region.ilike.${pattern},apt_name.ilike.${pattern},summary.ilike.${pattern},sections->>memo.ilike.${pattern}`,
        )
        .order("created_at", { ascending: false })
        .limit(GROUP_CAP);
      if (error) throw new Error(`inspection_notes 조회 실패: ${error.message}`);
      if (!data) return [];
      return (data as Array<Record<string, unknown>>).map((n) => ({
        id: String(n.id),
        title: String(n.title ?? "임장노트"),
        region: (n.region as string | null) ?? null,
        cover: noteCoverUrl({
          id: String(n.id),
          title: (n.title as string | null) ?? null,
          aptName: (n.apt_name as string | null) ?? null,
          region: (n.region as string | null) ?? null,
          summary: (n.summary as string | null) ?? null,
          sections: n.sections,
          checklist: n.checklist,
          transportation: (n.transportation as string | null) ?? null,
          weather: (n.weather as string | null) ?? null,
          scores: {
            location: Number(n.score_location ?? 0),
            school: Number(n.score_school ?? 0),
            transport: Number(n.score_transport ?? 0),
            facility: Number(n.score_facility ?? 0),
            future: Number(n.score_future ?? 0),
          },
          metadata: n.metadata,
          photos: n.photos,
        }),
      }));
    }),
    // [1007] 이야기 — posts 표(이웃 글)에서 제목·시/구·본문을 DB단 ilike 매칭.
    // link_only 는 검색에 늘어놓지 않는다(글감 스레드와 같은 규칙). visibility 가 비어 있는
    // 옛 글은 공개다.
    safe<UnifiedStory>("이야기", async () => {
      if (!sb) return [];
      const { data, error } = await sb
        .from("posts")
        .select("id, title, author_label, city, district, created_at, comment_count, is_automated")
        .or("visibility.is.null,visibility.eq.public")
        .or(`title.ilike.${pattern},city.ilike.${pattern},district.ilike.${pattern},body.ilike.${pattern}`)
        .order("created_at", { ascending: false })
        .limit(GROUP_CAP);
      if (error) throw new Error(`posts 조회 실패: ${error.message}`);
      if (!data) return [];
      return (data as Array<Record<string, unknown>>)
        .filter((p) => isStoryPost({ isAutomated: p.is_automated === true }))
        .map((p) => ({
          id: String(p.id),
          title: String(p.title ?? ""),
          author: String(p.author_label || "이웃"),
          region: `${String(p.city ?? "")} ${String(p.district ?? "")}`.trim(),
          createdAt: p.created_at ? String(p.created_at) : null,
          commentCount: Number(p.comment_count ?? 0) || 0,
        }));
    }),
    // 뉴스 — board_posts 에서 제목·분류를 DB단 ilike 매칭. 자동수집(뉴스)과 비자동(이야기)이
    // 한 표에 있으므로 한 번 읽어 아래에서 is_automated 로 가른다(질의 1회 유지).
    safe<Record<string, unknown>>("뉴스", async () => {
      if (!sb) return [];
      const { data, error } = await sb
        .from("board_posts")
        .select("id, title, category, source_name, source_published_at, created_at, is_automated, region")
        .eq("board_type", "community")
        .eq("is_published", true)
        .or(`title.ilike.${pattern},category.ilike.${pattern}`)
        .order("created_at", { ascending: false })
        .limit(GROUP_CAP * 2);
      if (error) throw new Error(`board_posts 조회 실패: ${error.message}`);
      if (!data) return [];
      return data as Array<Record<string, unknown>>;
    }),
  ]);

  /* [1007] board_posts 행을 재질로 가른다 — 기사(is_automated=true)는 news, 나머지는 stories 뒤에 붙는다 */
  const boardNews: UnifiedNews[] = [];
  const boardStories: UnifiedStory[] = [];
  for (const p of board.rows) {
    if (isStoryPost({ isAutomated: p.is_automated === true })) {
      boardStories.push({
        id: String(p.id),
        title: String(p.title ?? ""),
        author: "이웃",
        region: p.region ? String(p.region) : "",
        createdAt: p.created_at ? String(p.created_at) : null,
        commentCount: null,
      });
    } else {
      boardNews.push({
        id: String(p.id),
        title: String(p.title ?? ""),
        source: String(p.source_name || p.category || "뉴스"),
        publishedAt: p.source_published_at
          ? String(p.source_published_at)
          : p.created_at
            ? String(p.created_at)
            : null,
      });
    }
  }
  const news = { rows: boardNews.slice(0, GROUP_CAP), failed: board.failed };
  /* posts 표 실패와 board_posts 실패는 따로 센다 — 한쪽만 실패해도 "이야기" 는 못 불러온 것이다 */
  const stories = {
    rows: [...storyPosts.rows, ...boardStories]
      .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0))
      .slice(0, GROUP_CAP),
    failed: storyPosts.failed || board.failed,
  };

  /* 네 그룹이 전부 실패했으면 그건 부분 실패가 아니라 조회 자체가 안 되는 상태다.
     200 에 빈 결과를 실어 보내면 클라이언트는 그것을 "검색 결과 없음"으로 그린다. */
  const failed = [
    complexes.failed ? "단지" : null,
    listings.failed ? "매물" : null,
    notes.failed ? "임장노트" : null,
    stories.failed ? "이야기" : null,
    news.failed ? "뉴스" : null,
  ].filter((v): v is string => v !== null);
  if (failed.length === 5) {
    return dbUnavailable("search-unified", new Error("통합 검색 다섯 그룹이 모두 실패"));
  }

  /* A8 — 전 그룹 무결과일 때만 대안 단지 제안(토큰 완화 매칭).
     "실패해서 비었다"는 무결과가 아니므로, 실패한 그룹이 하나라도 있으면 제안하지
     않는다 — 있는 결과를 못 본 채 엉뚱한 대안을 미는 꼴이 된다. */
  const allEmpty =
    failed.length === 0 &&
    complexes.rows.length === 0 &&
    listings.rows.length === 0 &&
    notes.rows.length === 0 &&
    stories.rows.length === 0 &&
    news.rows.length === 0;
  const plan = await planP;
  /* [1026d] 조건·지역 검색이 0건이면 "이름이 비슷한 단지" 는 엉뚱하다 — 화면이 조건 칩을 지우라고 안내한다 */
  const suggested = allEmpty && !plan.filter
    ? await safe<UnifiedComplex>("대안 제안", async () => {
        /* [1008 · S] 토큰 기준 "비슷한 이름"(lib/complex/complex-store suggestComplexes 주석) */
        const nameQ = plan.nameQuery || complexQ;
        const rows = (await suggestComplexes(nameQ, 6)).map(complexRowToUnified);
        /* [1222 · 22] 토큰 완화로 5곳을 못 채우면 다시 묻기(브랜드 오타 · 끝 낱말 빼기 · 첫 낱말 — lib/search/fuzzy-suggest)를
           이름 색인(search_complexes_preview)에 최대 3번 나란히 묻는다. 0건 응답에서만 돈다(무결과 7일 3회 · 비용 작음).
           다시 묻기로 온 후보는 원문과 닮은 것만(문턱) · 토큰 완화 후보는 그대로 둔 채 닮음 순으로 5곳. */
        if (rows.length >= FUZZY_SUGGEST_MAX) return rankFuzzySuggestions(nameQ, rows, FUZZY_SUGGEST_MAX, 0);
        const variants = suggestQueryVariants(nameQ);
        const extra = (
          await Promise.all(variants.map((v) => searchComplexPreviews(v, 8).catch(() => null)))
        )
          .flatMap((hits) => hits ?? [])
          .filter((h) => fuzzyNameScore(nameQ, h.name) >= FUZZY_SCORE_FLOOR)
          .map(
            (h): UnifiedComplex => ({
              id: h.id,
              name: h.name,
              region: h.region,
              area: h.area ?? null,
              address: h.address ?? null,
              roadAddress: h.roadAddress ?? null,
              households: h.households ?? null,
              recentTradeCount: h.recentTradeCount ?? null,
              avgPriceManwon: h.avgPriceManwon ?? null,
              buildYear: h.buildYear ?? null,
            }),
          );
        return rankFuzzySuggestions(nameQ, [...rows, ...extra], FUZZY_SUGGEST_MAX, 0);
      })
    : { rows: [] as UnifiedComplex[], failed: false };

  /* [#105] 제로결과 로그 — 진짜 무결과(실패 아님)만 기록. fire-and-forget:
     로깅 실패가 검색 응답을 늦추거나 막으면 안 된다. 개인정보를 줄이기 위해
     2~40자 질의만, 원문 그대로(오타 포함 — 그것이 콘텐츠 주문서의 재료다).
     [1008 · 리뷰 B] ① 단지 RPC 를 못 물어본 응답(complexPartial)은 무결과가 아니다 — 기록하지 않는다.
     ② 단지가 '비슷한 이름'(오타 추정)뿐이고 다른 그룹도 0건이면 그것도 무결과다 — fuzzy_only=true 로 따로 적는다
        (예전엔 결과 있음으로 셌다 — "결과 없음 82%" 개선 수치가 부풀지 않게). fuzzy_only 열은
        20260921003100 초안(미적용)이 더한다 — 적용 전에는 그 줄만 조용히 실패한다(PGRST204). */
  /* [1229 · C9] "혹시 이 단지?"(suggested) 를 보여 준 0건도 예전엔 fuzzy_only=false 로 적혔다 — 사용자는 후보를 봤다.
     무엇을 보였는지는 lib/search/search-outcome 한 곳에서 가른다(화면의 search_no_result 와 같은 규칙):
     none = 아무것도 못 봄 · fuzzy = 비슷한 이름(단지 줄 배지 또는 suggestions)만 봄. */
  const outcome = searchOutcome({
    sureComplexes: complexes.rows.filter((c) => c.fuzzy !== true).length,
    fuzzyComplexes: complexes.rows.filter((c) => c.fuzzy === true).length,
    suggestions: suggested.rows.length,
    others: listings.rows.length + notes.rows.length + stories.rows.length + news.rows.length,
    failed: failed.length,
  });
  const fuzzyOnly = outcome === "fuzzy";
  if ((outcome === "none" || fuzzyOnly) && !complexPartial && sb && q.length >= 2 && q.length <= 40) {
    void sb
      .from("search_zero_results")
      .insert(fuzzyOnly ? { query: q, fuzzy_only: true } : { query: q })
      .then(({ error }) => {
        if (error && !(fuzzyOnly && error.code === "PGRST204")) logger.warn("[search] 제로결과 로그 실패", error);
      });
  }

  /* [1081 · #29] 검색어 집계(KV · 월별) — 응답을 막지 않는다. CDN 적중분은 세지 못한다(추세용) */
  void recordSearchQuery(q);

  const complexesWithCoords = await withCoords(sb, complexes.rows);
  return NextResponse.json(
    {
      complexes: complexesWithCoords,
      listings: listings.rows,
      notes: notes.rows,
      stories: stories.rows,
      news: news.rows,
      suggestions: suggested.rows,
      /* 클라이언트는 이 목록을 "없음"이 아니라 "지금 못 불러왔음"으로 그린다. */
      failed,
      query: typedQ,
      /* [1026d] 검색 범위·조건 칩 · 지역 줄 · 연관 검색 */
      intent: intentInfo(plan, complexTotal),
      areas: plan.areas,
      ...(await wordsP),
      children: await childrenP,
    },
    {
      headers: {
        // 부분 실패 응답을 CDN 이 재사용하면 장애가 끝난 뒤에도 계속 나간다.
        "Cache-Control": failed.length || complexPartial
          ? "no-store"
          : "public, s-maxage=60, stale-while-revalidate=300",
      },
    },
  );
}
