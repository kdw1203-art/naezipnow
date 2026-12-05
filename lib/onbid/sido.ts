/**
 * [1248] 공매 시도 기본값 · 묶음 (순수 상수 — 서버 store · 서버 page · 클라이언트 목록이 같이 쓴다).
 * "use client" 파일에서 내보낸 값은 서버에서 원래 값이 아니라 참조로 보이므로 여기 따로 둔다.
 */

/** 공매 첫 화면 기본 지역 — 수도권(서울 · 경기 · 인천) */
export const AUCTION_DEFAULT_SIDO = "수도권";

/** 시도 묶음 — "수도권" 은 시도 셋을 한 번에 */
export const AUCTION_SIDO_GROUPS: Readonly<Record<string, readonly string[]>> = {
  수도권: ["서울특별시", "경기도", "인천광역시"],
};
