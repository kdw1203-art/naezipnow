/* [1222 · 13] 공개 임장노트 목록의 작성자 칩 — 전체 · 이웃 노트 · Lab. **순수 모듈**(서버 page · 클라이언트 목록 · 테스트 공용).
 *
 * 왜: 공개 노트 대부분이 자동 작성된 "내집나우 Lab" 자료 노트라 사람이 쓴 노트가 첫 페이지 아래로 묻혔다.
 * 주소는 `?by=user|lab` — /notes 는 ISR(정적 HTML 한 벌)이라 서버가 쿼리를 읽지 않는다. 그래서 서버는
 * **한 번의 조회(최신 50건)** 에서 이웃 노트를 걸러 첫 페이지와 함께 내려 주고(서버 필터), 목록이 마운트 뒤
 * 주소의 `by` 로 고른다(?tab=mine 과 같은 길). Lab 은 첫 페이지 대부분이 Lab 이라 손에 든 목록을 거른다.
 * 판정은 카드의 lab 표식(lib/notes/author-label isLabAuthor) 하나 — 목록 배지와 같은 잣대. */

export type FeedKind = "all" | "user" | "lab";

/** 칩 순서 · 이름 — "전체" 는 두 칩이 다 꺼진 상태(다시 누르면 꺼진다) */
export const FEED_KIND_CHIPS: ReadonlyArray<{ value: Exclude<FeedKind, "all">; label: string }> = [
  { value: "user", label: "이웃 노트" },
  { value: "lab", label: "Lab" },
];

/** 주소 쿼리 → 작성자 칩. 모르는 값 · 없음은 전체 */
export function parseFeedKind(search: string | null | undefined): FeedKind {
  try {
    const v = new URLSearchParams(search ?? "").get("by");
    return v === "user" || v === "lab" ? v : "all";
  } catch {
    return "all";
  }
}

/** 칩 → 주소(전체는 쿼리 없음 — 정적 HTML 한 벌의 기본 주소) */
export function feedKindHref(kind: FeedKind): string {
  return kind === "all" ? "/notes" : `/notes?by=${kind}`;
}

/** 같은 칩을 다시 누르면 전체로 */
export function toggleFeedKind(current: FeedKind, pressed: Exclude<FeedKind, "all">): FeedKind {
  return current === pressed ? "all" : pressed;
}

/** 카드 묶음 거르기 — lab 표식이 없으면 사람 노트로 본다(예전 응답 · 예시 카드) */
export function filterByKind<T extends { lab?: boolean }>(notes: ReadonlyArray<T>, kind: FeedKind): T[] {
  if (kind === "all") return [...notes];
  return notes.filter((n) => (kind === "lab" ? n.lab === true : n.lab !== true));
}

/**
 * 서버 한 번 조회 → 두 묶음. rows 는 최신순 공개 노트(첫 페이지보다 길게 읽은 것).
 *  · first: 전체 첫 페이지(pageSize)
 *  · user:  rows 안의 이웃 노트 전부(첫 페이지 밖에 묻힌 것까지)
 *  · userCursor: 이웃 노트 "더 보기" 가 이어 읽을 자리 — 읽은 rows 의 마지막 시각(그 앞은 이미 걸렀다)
 *  · userHasMore: rows 가 꽉 찼으면 그 뒤에 이웃 노트가 더 있을 수 있다
 */
export function splitFeedRows<T extends { createdAt?: string }>(
  rows: ReadonlyArray<T>,
  opts: { pageSize: number; scanSize: number; isLab: (row: T) => boolean },
): { first: T[]; user: T[]; hasMore: boolean; userHasMore: boolean; userCursor: string | null } {
  const first = rows.slice(0, opts.pageSize);
  const user = rows.filter((r) => !opts.isLab(r));
  return {
    first,
    user,
    hasMore: rows.length > opts.pageSize,
    userHasMore: rows.length >= opts.scanSize,
    userCursor: rows.length > 0 ? (rows[rows.length - 1]?.createdAt ?? null) : null,
  };
}
