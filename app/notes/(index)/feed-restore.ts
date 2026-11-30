/* [1219 · 25] 노트 목록 → 상세 → 뒤로 — 스크롤만 되돌리면(useScrollRestore) 펴 둔 카드 수 · "더 보기"로 받은 카드가 사라져
   첫 10장 높이까지만 내려갔다. 떠날 때 펴 둔 상태(카드 수 · 받은 카드 · 정렬 칩 · 지역)를 sessionStorage 에 주소별로 남기고,
   돌아와 마운트하면 먼저 되살린 뒤 스크롤을 되돌린다. 순수 함수(테스트가 그대로 부른다) — 저장소 접근은 목록 쪽. */

export const FEED_STATE_PREFIX = "notes-feed:";
/** 받은 카드 저장 상한 — 세션 저장소 몇 MB 안쪽 */
export const FEED_STATE_MAX_EXTRA = 300;

export type FeedStateSnapshot<N> = {
  cap: number;
  extra: N[];
  reachedEnd: boolean;
  filter: string;
  regionPick: string | null;
};

export function feedStateKey(url: string): string {
  return FEED_STATE_PREFIX + url;
}

/** 첫 화면 그대로면 남길 것이 없다(null) */
export function serializeFeedState<N>(s: FeedStateSnapshot<N>, defaults: { cap: number; filter: string }): string | null {
  const untouched = s.cap <= defaults.cap && s.extra.length === 0 && s.filter === defaults.filter && !s.regionPick;
  if (untouched) return null;
  return JSON.stringify({
    cap: Math.max(defaults.cap, Math.floor(s.cap)),
    extra: s.extra.slice(0, FEED_STATE_MAX_EXTRA),
    reachedEnd: Boolean(s.reachedEnd),
    filter: s.filter,
    regionPick: s.regionPick ?? null,
  });
}

export function parseFeedState<N extends { id: string }>(
  raw: string | null,
  opts: { minCap: number; filters: ReadonlyArray<string> },
): FeedStateSnapshot<N> | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<FeedStateSnapshot<N>> | null;
    if (!j || typeof j !== "object") return null;
    const cap = Number(j.cap);
    const extra = Array.isArray(j.extra)
      ? (j.extra.filter((n) => n && typeof n === "object" && typeof (n as N).id === "string") as N[])
      : [];
    return {
      cap: Number.isFinite(cap) ? Math.max(opts.minCap, Math.floor(cap)) : opts.minCap,
      extra: extra.slice(0, FEED_STATE_MAX_EXTRA),
      reachedEnd: j.reachedEnd === true,
      filter: typeof j.filter === "string" && opts.filters.includes(j.filter) ? j.filter : opts.filters[0] ?? "",
      regionPick: typeof j.regionPick === "string" && j.regionPick.trim() ? j.regionPick : null,
    };
  } catch {
    return null;
  }
}
