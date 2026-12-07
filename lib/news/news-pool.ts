import "server-only";

import { unstable_cache } from "next/cache";
import { getServiceSupabase } from "@/lib/supabase/service";
import { SUMMARY_HEAD_CHARS } from "@/lib/ai/region-parts";

/* ============================================================================
   [1253 · 23] 자동 수집 뉴스 풀 — 단지 · 지역 뉴스 찾기를 DB ILIKE 대신 캐시 한 벌에서.

   운영(pg_stat_statements): board_posts 를 제목·요약 ILIKE 로 훑는 질의가 DB 부하 1위였다 — 단지 화면 렌더마다
   (lib/ai/live-context loadNews · 평균 36ms · 요약 전문을 읽는다) · 시장 신호 · 토론 화면이 지역 낱말로 같은 표를 훑었다.
   뉴스는 461건뿐이고(약 4주 보관 · 제목 + 요약 앞 160자 ≈ 214KB) 하루 세 번 적재된다 — 통째로 한 번 읽어 두고 메모리에서 고른다.

   ── 캐시 수명 ─────────────────────────────────────────────────────────────
   단지 화면(7일 ISR · 전역 태그 금지)이 렌더 중 읽는다. revalidate 를 7일보다 짧게 하거나 "news" 같은 일정 비움 태그를 달면
   화면 수명이 끌려 내려가거나 뉴스 적재마다 2.4만 쪽이 통째로 비워진다(scripts/check-isr-ttl). 그래서 수명은 7일 · 태그 없음으로
   두고, **키를 3시간 칸(KST)마다 바꾼다** — 칸이 바뀐 뒤 첫 읽기가 새로 묻는다(3시간 신선도 · 하루 최대 8번 조회).
   ============================================================================ */

export type PooledNews = {
  id: string;
  title: string;
  /** 요약 앞 SUMMARY_HEAD_CHARS 자(단지 뉴스 판정이 보는 만큼) */
  summaryHead: string | null;
  created_at: string;
  source_name: string | null;
  source_published_at: string | null;
  is_published: boolean;
};

/** 읽어 둘 상한 — 실제 461건(약 4주). 넘치면 최신 순으로 자른다 */
export const NEWS_POOL_MAX = 2_000;
/** 키를 바꾸는 칸(시간) — 뉴스 적재는 하루 세 번 */
export const NEWS_POOL_SLOT_HOURS = 3;
/** 단지 화면 수명과 같다 — 더 짧으면 화면 수명을 끌어내린다 */
const NEWS_POOL_CACHE_S = 604_800;

/** KST 기준 3시간 칸 이름 — "2026-12-07T15" 꼴 */
export function newsPoolSlot(now: number = Date.now()): string {
  const kst = new Date(now + 9 * 3_600_000);
  const slotHour = Math.floor(kst.getUTCHours() / NEWS_POOL_SLOT_HOURS) * NEWS_POOL_SLOT_HOURS;
  return `${kst.toISOString().slice(0, 10)}T${String(slotHour).padStart(2, "0")}`;
}

async function queryNewsPool(): Promise<PooledNews[]> {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("board_posts")
    .select("id,title,ai_summary,created_at,source_name,source_published_at,is_published")
    .eq("is_automated", true)
    .order("created_at", { ascending: false })
    .limit(NEWS_POOL_MAX);
  /* 실패는 던진다 — 캐시에 남지 않고(다음 읽기가 다시 묻는다) 부르는 쪽이 예전처럼 그 칸을 접는다 */
  if (error) throw new Error(`board_posts(뉴스 풀) 조회 실패: ${error.message}`);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    title: String(r.title ?? ""),
    summaryHead: typeof r.ai_summary === "string" ? r.ai_summary.slice(0, SUMMARY_HEAD_CHARS) : null,
    created_at: String(r.created_at ?? ""),
    source_name: typeof r.source_name === "string" ? r.source_name : null,
    source_published_at: typeof r.source_published_at === "string" ? r.source_published_at : null,
    is_published: r.is_published !== false,
  }));
}

/** 최신순 자동 수집 뉴스 전부(상한 NEWS_POOL_MAX). 3시간 칸마다 한 번 DB 에 간다. */
export function readNewsPool(now: number = Date.now()): Promise<PooledNews[]> {
  return unstable_cache(queryNewsPool, ["news-pool-v1", newsPoolSlot(now)], { revalidate: NEWS_POOL_CACHE_S })();
}

/* ── 순수 고르기(ILIKE '%낱말%' 과 같은 뜻 — 대소문자 무시 부분 일치) ───────────────────────── */

const hasCI = (text: string | null | undefined, token: string): boolean =>
  !!text && !!token && text.toLowerCase().includes(token.toLowerCase());

/** 제목 또는 요약 앞부분에 낱말이 있는 글(최신순 유지 · 상한) — 예전 `title.ilike OR ai_summary.ilike … limit` */
export function pickByTitleOrSummary(pool: readonly PooledNews[], token: string, limit: number): PooledNews[] {
  const out: PooledNews[] = [];
  for (const p of pool) {
    if (hasCI(p.title, token) || hasCI(p.summaryHead, token)) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/** 제목에 낱말 하나라도 있는 글(최신순 유지 · 상한 · 선택: 이 시각 이후만) — 예전 `or(title.ilike…) gte(created_at) limit` */
export function pickByTitleTokens(
  pool: readonly PooledNews[],
  tokens: readonly string[],
  limit: number,
  opts: { sinceIso?: string; publishedOnly?: boolean } = {},
): PooledNews[] {
  const out: PooledNews[] = [];
  const since = opts.sinceIso ? Date.parse(opts.sinceIso) : NaN;
  for (const p of pool) {
    if (Number.isFinite(since) && !(Date.parse(p.created_at) >= since)) continue;
    if (opts.publishedOnly && !p.is_published) continue;
    if (tokens.some((t) => hasCI(p.title, t))) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
