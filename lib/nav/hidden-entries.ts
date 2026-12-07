/**
 * [1253 · E44] 실사용이 없는 기능의 입구를 숨긴다 — 지우지 않는다. 주소 · 화면 · 데이터 · 색인은 그대로라 주소로 오면 열리고,
 * 그 화면 안의 제 탭 줄에서는 자기 탭이 그대로 보인다(current). 되돌리기: 아래 목록에서 빼면 메뉴 · 탭이 그대로 돌아온다.
 *
 * 근거(운영 30일 · 2026-12-07 · 제안 1253 #44 "비교 · 관심 · 알림 0"):
 *  · 비교 담기(CompareTrayButton — 단지 화면 하단 단추 · 레일 · 폰 하단 바 · 노트 화면) — 비교 관련 활동 이벤트 0 ·
 *    /analysis/compare 방문 15회(대부분 로봇 꼴). 그 자리는 "관심 단지 + 가격 알림"(WatchAlertCta)이 맡는다.
 *  · 포인트 · 미션(/my/points) 메뉴 셋(폰 전체 메뉴 · 머리 계정 메뉴 · 데스크톱 옆 메뉴) — 방문 3회.
 *  · 단지 Q&A(/qna) 탭(질문 묶음 탭 줄) — 방문 2회.
 * 남긴 입구: 홈 참여 카드의 포인트 줄(로그인 · 미션이 있을 때만) · 각 화면 주소 · 사이트맵.
 */

/** 비교 담기 단추를 그리는가 — false 면 모든 자리에서 아무것도 그리지 않는다(담긴 비교함 · /analysis/compare 는 그대로) */
export const COMPARE_TRAY_ENTRY_VISIBLE = false;

/** 메뉴(폰 전체 메뉴 · 머리 계정 메뉴 · 데스크톱 옆 메뉴)에서 숨기는 주소 */
export const HIDDEN_MENU_HREFS: ReadonlySet<string> = new Set(["/my/points"]);

/** 묶음 탭 줄(SectionTabs)에서 숨기는 주소 — 그 화면에 있을 때(current)는 보인다 */
export const HIDDEN_TAB_HREFS: ReadonlySet<string> = new Set(["/qna"]);

function bare(href: string): string {
  return href.split(/[?#]/)[0];
}

/** 메뉴 항목 거르기 */
export function visibleMenuItems<T extends { href: string }>(items: readonly T[]): T[] {
  return items.filter((i) => !HIDDEN_MENU_HREFS.has(bare(i.href)));
}

/** 탭 거르기 — 지금 화면의 탭은 숨기지 않는다 */
export function visibleTabs<T extends { href: string }>(tabs: readonly T[], current: string): T[] {
  return tabs.filter((t) => t.href === current || !HIDDEN_TAB_HREFS.has(bare(t.href)));
}
