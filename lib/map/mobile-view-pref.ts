/**
 * [1218 · 34] 폰 지도의 "지도 / 목록" 보기 기억 — 다음 방문에 마지막으로 고른 쪽으로 연다.
 *
 * 순수 함수 + 저장소 래퍼. 저장소는 try/catch(프라이빗 모드 · 막힌 저장소에서 던진다) —
 * 못 읽으면 지도(기본), 못 쓰면 조용히 넘어간다.
 *
 * 주소가 목적지를 말하면(단지 · 노트 · 지역 · 검색어 · 웰컴 핸드오프 · 정비사업 필터) 저장값을 쓰지 않는다 —
 * 공유 링크를 받은 사람이 목록부터 보면 "보낸 사람이 가리킨 곳"이 가려진다.
 * ?lat&lng&z 는 지도가 idle 마다 스스로 써 두는 값이라 목적지로 보지 않는다(새로고침마다 기억이 꺼지면 안 된다).
 */

export type MobileView = "map" | "list";

export const MOBILE_VIEW_STORAGE_KEY = "nz_map_view";

/** 주소가 "이 화면을 보라"고 지목하는 키 — 하나라도 있으면 저장값 복원 안 함 */
export const MOBILE_VIEW_FORCING_PARAMS = [
  "region",
  "district",
  "q",
  "complexId",
  "noteId",
  "apt",
  "from",
  "filter",
] as const;

export function isMobileView(v: unknown): v is MobileView {
  return v === "map" || v === "list";
}

/** 주소가 보기를 정하는지 — search 는 window.location.search 꼴("?a=1" 또는 "a=1") */
export function urlForcesMobileView(search: string): boolean {
  try {
    const sp = new URLSearchParams(search);
    return MOBILE_VIEW_FORCING_PARAMS.some((k) => sp.has(k));
  } catch {
    return false;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** window.localStorage — 접근 자체가 던지는 환경(막힌 저장소 · SSR)이면 null */
export function safeLocalStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** 복원할 보기 — 주소가 지목하거나 저장값이 없거나 틀리면 null(기본 그대로) */
export function readStoredMobileView(search: string, storage: StorageLike | null | undefined): MobileView | null {
  if (urlForcesMobileView(search)) return null;
  try {
    const v = storage?.getItem(MOBILE_VIEW_STORAGE_KEY) ?? null;
    return isMobileView(v) ? v : null;
  } catch {
    return null;
  }
}

export function writeStoredMobileView(view: MobileView, storage: StorageLike | null | undefined): void {
  try {
    storage?.setItem(MOBILE_VIEW_STORAGE_KEY, view);
  } catch {
    /* 프라이빗 모드 등 — 기억 없이 진행 */
  }
}
