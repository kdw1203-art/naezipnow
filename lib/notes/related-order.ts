/* [1023 · 임장노트] 상세 "같은 지역 다른 임장노트" 의 정렬 — 같은 단지(aptName) 를 앞줄로.
 *
 * 규칙(docs/review-1022.md 1장 ①): RelatedNotes 는 region 만으로 뽑아 같은 단지의 다른 사람
 * 노트가 같은 지역 노트 사이에 묻혔다. 목록 행에 aptName 이 이미 있으니, aptName 일치를 앞줄
 * ("같은 단지" 캡션), 나머지를 뒤("같은 지역")로 둔다. 각 줄 안의 순서(rankRelatedNotes 결과)는
 * 그대로 — 안정 분할이다. 순수 모듈. */

import { parseRegionParts, regionAffinity } from "@/lib/notes/region-match";

export type AptOrderable = { aptName?: string | null };

export type RelatedTier = "apt" | "region";

/** 단지명 비교 정규형 — 공백 제거·소문자. 빈 값은 어떤 것과도 같지 않다 */
export function aptKey(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

export function orderRelatedByApt<T extends AptOrderable>(
  pool: ReadonlyArray<T>,
  currentApt: string | null | undefined,
): Array<{ note: T; tier: RelatedTier }> {
  const key = aptKey(currentApt);
  if (!key) return pool.map((note) => ({ note, tier: "region" as const }));
  const same: Array<{ note: T; tier: RelatedTier }> = [];
  const rest: Array<{ note: T; tier: RelatedTier }> = [];
  for (const note of pool) {
    if (aptKey(note.aptName) === key) same.push({ note, tier: "apt" });
    else rest.push({ note, tier: "region" });
  }
  return [...same, ...rest];
}

/* ── [1222 · 7] 상세 끝 "다음으로" — 같은 동네 · 시군구의 다른 공개 노트 3편(모자라면 최신 공개 노트로 채움) ──
 *
 * 같은 동(3) · 같은 구(2)는 언제나 "가깝다". 같은 시(1)는 그 시가 시군구 단위일 때만(안양시 · 남양주시) —
 * "서울" · "부산" 같은 광역 일치는 동네가 아니다. 구조를 못 읽는 지역(판교)은 예전 부분 포함 규칙(1)을 받는다.
 * 같은 단지는 앞줄(orderRelatedByApt). 3편이 안 되면 풀 순서(최신순)로 채운다 — 줄마다 지역이 적혀 있어
 * 가까운 노트인지는 읽는 사람이 본다. 풀은 상세가 이미 쓰는 캐시(공개 카드 50장)라 조회가 늘지 않는다. */

export type NextNoteTier = "near" | "latest";

function nearEnough(currentRegion: string, score: number): boolean {
  if (score >= 2) return true;
  if (score < 1) return false;
  const p = parseRegionParts(currentRegion);
  if (!p.si && !p.gu && !p.dong) return true;
  return /시$/.test(p.si);
}

export function pickNextNotes<T extends { id: string; region: string; aptName?: string | null }>(
  pool: ReadonlyArray<T>,
  current: { id: string; region: string; aptName?: string | null },
  cap = 3,
): Array<{ note: T; tier: NextNoteTier }> {
  const others = pool.filter((n) => n.id !== current.id);
  const region = current.region.trim();
  const near = region
    ? others
        .map((n, order) => ({ n, order, score: regionAffinity(region, n.region) }))
        .filter((x) => nearEnough(region, x.score))
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map((x) => x.n)
    : [];
  const picked: Array<{ note: T; tier: NextNoteTier }> = orderRelatedByApt(near, current.aptName)
    .slice(0, Math.max(0, cap))
    .map(({ note }) => ({ note, tier: "near" }));
  if (picked.length >= cap) return picked;
  const seen = new Set(picked.map((p) => p.note.id));
  for (const n of others) {
    if (picked.length >= cap) break;
    if (seen.has(n.id)) continue;
    picked.push({ note: n, tier: "latest" });
  }
  return picked;
}
