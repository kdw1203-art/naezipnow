/* [1219 · 24] 노트 목록 "최근 본 지역" 칩 — 순수 함수(테스트가 그대로 부른다).
   재료: 최근 본 단지(useRecentComplexes · 단지의 region 문자열)와 최근 본 지역(lib/client/recent-viewed · 지역 이름).
   칩 라벨 = 그 지역 표기의 낱말 하나(동 → 구 순으로 구체적인 것부터)로, **지금 목록 노트의 지역에 실제로 있는 낱말**만 —
   눌러서 0건이 되는 칩은 만들지 않는다. 시·도(첫 낱말)는 칩으로 삼지 않는다(너무 넓다). 시각순 · 최대 3칸.
   거르기는 목록의 지역 고르기(regionPick)와 같은 길 — regionHasToken(노트 지역에 그 낱말이 있는가). */

export const RECENT_REGION_CHIPS_MAX = 3;

export function regionTokens(region: string | null | undefined): string[] {
  return String(region ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** 노트 지역에 그 낱말이 있는가 — 목록 왼쪽 레일 라벨(마지막 낱말)과 최근 지역 칩이 같은 판정을 쓴다 */
export function regionHasToken(region: string | null | undefined, label: string): boolean {
  const l = label.trim();
  if (!l) return false;
  return regionTokens(region).includes(l);
}

export type RecentRegionSource = { region?: string | null; at: number };

export function recentRegionChips(
  recents: ReadonlyArray<RecentRegionSource>,
  noteRegions: ReadonlyArray<string | null | undefined>,
  max = RECENT_REGION_CHIPS_MAX,
): string[] {
  const available = new Set<string>();
  for (const r of noteRegions) {
    const t = regionTokens(r);
    t.forEach((tok, i) => {
      if (t.length > 1 && i === 0) return;
      available.add(tok);
    });
  }
  if (available.size === 0) return [];
  const out: string[] = [];
  const sorted = [...recents].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  for (const r of sorted) {
    const t = regionTokens(r.region);
    for (let i = t.length - 1; i >= 0; i -= 1) {
      if (t.length > 1 && i === 0) break;
      const tok = t[i];
      if (!available.has(tok)) continue;
      if (!out.includes(tok)) out.push(tok);
      break;
    }
    if (out.length >= max) break;
  }
  return out;
}
