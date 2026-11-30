/**
 * [1217 · 30초 노트 · 탭 노트] 소유자 2026-11-29 "추천해준대로" — A(30초 노트) + B(탭으로 쓰는 노트).
 *
 * 실측(7일): 작성 화면 열림 102 → 첫 입력 98 → 저장 누름 2. 쓰기는 시작하는데 저장까지 가지 않는다.
 *  - 별점 다섯 개 → 종합 만족도(0~10) 한 값. 별 n개 = n×2.
 *  - 항목 탭(좋음 · 보통 · 아쉬움) → 한 줄 요약. 글을 안 써도 노트 목록 · 카드에 읽을 문장이 생긴다.
 *
 * NoteForm 은 "use client" 라 node:test 가 못 부른다 — 순수 함수는 여기.
 */
import { CHECK_ITEMS, isNoteLevel, type NoteLevel } from "./note-scores";

export const STAR_MAX = 5;

/** 만족도(0~10) → 별 개수(0~5). 미입력은 0 */
export function starsFromSatisfaction(v: number | null | undefined): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return 0;
  return Math.max(1, Math.min(STAR_MAX, Math.round(v / 2)));
}

/** 별 개수 → 만족도. 같은 별을 다시 누르면 지운다(null) */
export function satisfactionFromStars(stars: number, current: number | null): number | null {
  const s = Math.max(0, Math.min(STAR_MAX, Math.round(stars)));
  if (s === 0 || starsFromSatisfaction(current) === s) return null;
  return s * 2;
}

/** 별 개수 → 한 단어 */
export const STAR_WORD: Record<number, string> = { 1: "별로", 2: "아쉬움", 3: "보통", 4: "좋음", 5: "아주 좋음" };

/**
 * 탭한 항목 → 한 줄 요약. 고른 것만 · 화면 순서대로 · 등급마다 한 번.
 *   { 채광: 좋음, 교통: 좋음, 주차: 아쉬움 } → "채광 · 교통 좋음 / 주차 아쉬움"
 * 하나도 안 골랐으면 "".
 */
export function tapSummary(checks: Readonly<Record<string, NoteLevel | string | undefined>>): string {
  const by: Record<NoteLevel, string[]> = { 좋음: [], 보통: [], 아쉬움: [] };
  for (const k of CHECK_ITEMS) {
    const lv = checks[k];
    if (isNoteLevel(lv)) by[lv].push(k);
  }
  return (["좋음", "보통", "아쉬움"] as const)
    .filter((lv) => by[lv].length > 0)
    .map((lv) => `${by[lv].join(" · ")} ${lv}`)
    .join(" / ");
}

/** 저장할 요약 — 적은 한 줄이 먼저, 없으면 탭 요약, 둘 다 없으면 null */
export function noteSummaryForSave(memo: string, checks: Readonly<Record<string, NoteLevel | string | undefined>>): string | null {
  const m = memo.trim();
  if (m) return m;
  const t = tapSummary(checks);
  return t || null;
}

/* ── [1218 · 7] 항목 탭 — 앞 5개만, 나머지 4개는 "+4 더 보기" ─────────────────── */

/** 30초 노트에서 먼저 보이는 항목(사람들이 가장 많이 탭하는 다섯) */
export const QUICK_CHECK_FIRST = ["채광", "소음", "주차", "교통", "학군"] as const;

/** 처음엔 접혀 있는 나머지 — CHECK_ITEMS 순서 그대로 */
export const QUICK_CHECK_MORE: readonly string[] = CHECK_ITEMS.filter((k) => !(QUICK_CHECK_FIRST as readonly string[]).includes(k));

/** 펼쳤거나 숨은 항목에 이미 값이 있으면 전부(앞 5 → 나머지 4), 아니면 앞 5개만 */
export function quickCheckKeys(checks: Readonly<Record<string, NoteLevel | string | undefined>>, expanded: boolean): string[] {
  const open = expanded || QUICK_CHECK_MORE.some((k) => isNoteLevel(checks[k]));
  return open ? [...QUICK_CHECK_FIRST, ...QUICK_CHECK_MORE] : [...QUICK_CHECK_FIRST];
}

/* ── [1218 · 8] 한 줄 칸 예시 — 별점에 따라 ─────────────────────────────── */

export const MEMO_PLACEHOLDER_DEFAULT = "예: 남향이라 오후 채광 좋음. 뒤 도로 소음 약간";

/** 별 0 → 기본 예시 · 1~2 → 아쉬운 점 · 3 → 무난 · 걸리는 점 · 4~5 → 좋았던 점 */
export function memoPlaceholderForStars(stars: number): string {
  const s = Number.isFinite(stars) ? Math.round(stars) : 0;
  if (s <= 0) return MEMO_PLACEHOLDER_DEFAULT;
  if (s <= 2) return "예: 아쉬운 점 한 줄 (소음 · 주차 등)";
  if (s === 3) return "예: 무난한 점 · 걸리는 점 한 줄";
  return "예: 좋았던 점 한 줄 (채광 · 동선 등)";
}
