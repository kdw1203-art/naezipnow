/* [1219 · 번들] 탭바가 첫 로드에 들고 가는 작은 판정만 — 길게 누르기(주소 고르기 · 저장소 파싱)는 lib/client/tab-gestures 에 두고
   누른 순간에만 받는다. 이 모듈을 탭바가 정적으로 가져오므로, tab-gestures 를 정적으로 가져오면 그 몸통이 모든 화면에 다시 실린다. */

export const QUICK_NOTE_HOLD_MS = 500;
/** 누른 채 이만큼 움직이면 길게 누르기가 아니라 스크롤 */
export const QUICK_NOTE_MOVE_PX = 10;

/** 43 — 지금 주소가 탭 주소와 같은가(끝 / 무시). 하위 화면(/notes/123)에서 누르면 탭 첫 화면으로 간다(예전 그대로) */
export function isSameTabPath(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  const norm = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);
  return norm(pathname) === norm(href);
}

/** 43 — 맨 위로. 움직임 줄이기면 부드럽게 말고 바로 */
export function scrollToTop(): void {
  let reduced = false;
  try {
    reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    reduced = false;
  }
  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}

/** 새 탭 · 새 창으로 여는 누름(⌘/Ctrl/Shift/Alt · 가운데 단추)은 건드리지 않는다 */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
