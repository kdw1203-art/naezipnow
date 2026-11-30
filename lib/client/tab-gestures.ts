/* [1219 · 43·44] 하단 탭 손짓 — 판정은 순수 함수로 두고 TabBar 는 부르기만 한다(탭바는 모든 화면에 실려 몸집을 작게).
   43 지금 화면의 탭을 다시 누르면 이동 대신 맨 위로(움직임 줄이기면 바로).
   44 "기록" 탭 길게(500ms) — 마지막 단지로 바로 노트 쓰기(/notes/new?apt=&region=&complexId=). 짧게 누르면 예전 그대로. */

export const QUICK_NOTE_HOLD_MS = 500;
/** 누른 채 이만큼 움직이면 길게 누르기가 아니라 스크롤 */
export const QUICK_NOTE_MOVE_PX = 10;
/** = lib/notes/form-steps CARRY_OVER_KEY(노트 저장 때 남기는 단지) — 그 모듈 전체를 탭바 번들에 싣지 않으려 문자열로 둔다(테스트가 맞춰 본다) */
export const QUICK_NOTE_CARRY_KEY = "nz_note_last_complex";
/** = lib/recent-complexes/storage RECENT_KEY(최근 본 단지) */
export const QUICK_NOTE_RECENT_KEY = "nz_recent_complexes";
/** = CARRY_OVER_MAX_AGE_MS(14일) — 그보다 오래된 단지는 "지난번 그 단지"가 아니다 */
export const QUICK_NOTE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const QUICK_NOTE_BASE = "/notes/new";

/** 43 — 지금 주소가 탭 주소와 같은가(끝 / 무시). 하위 화면(/notes/123)에서 누르면 탭 첫 화면으로 간다(예전 그대로) */
export function isSameTabPath(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  const norm = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);
  return norm(pathname) === norm(href);
}

type Pick = { apt: string; region: string; complexId: string | null; at: number };

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const fresh = (at: unknown, now: number): at is number =>
  typeof at === "number" && Number.isFinite(at) && at <= now && now - at <= QUICK_NOTE_MAX_AGE_MS;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** 44 — 노트 이어받기 값 · 최근 본 단지 첫 칸 중 더 최근 것으로 쓰기 주소. 둘 다 없거나 오래됐으면 그냥 /notes/new */
export function quickNoteHref(carryRaw: string | null, recentRaw: string | null, now: number): string {
  const picks: Pick[] = [];
  const c = parse(carryRaw) as Record<string, unknown> | null;
  if (c && typeof c === "object" && str(c.aptName) && fresh(c.savedAt, now)) {
    picks.push({ apt: str(c.aptName), region: str(c.region), complexId: str(c.complexId) || null, at: c.savedAt as number });
  }
  const list = parse(recentRaw);
  const r = Array.isArray(list) ? (list[0] as Record<string, unknown> | undefined) : undefined;
  if (r && typeof r === "object" && str(r.id) && str(r.name) && fresh(r.at, now)) {
    picks.push({ apt: str(r.name), region: str(r.region), complexId: str(r.id), at: r.at as number });
  }
  if (picks.length === 0) return QUICK_NOTE_BASE;
  const best = picks.sort((a, b) => b.at - a.at)[0]!;
  const sp = new URLSearchParams();
  sp.set("apt", best.apt.slice(0, 60));
  if (best.region) sp.set("region", best.region.slice(0, 60));
  if (best.complexId) sp.set("complexId", best.complexId);
  return `${QUICK_NOTE_BASE}?${sp.toString()}`;
}

/** 이 기기 저장소에서 읽어 쓰기 주소(막혀 있으면 그냥 /notes/new) */
export function readQuickNoteHref(now = Date.now()): string {
  try {
    const s = window.localStorage;
    return quickNoteHref(s.getItem(QUICK_NOTE_CARRY_KEY), s.getItem(QUICK_NOTE_RECENT_KEY), now);
  } catch {
    return QUICK_NOTE_BASE;
  }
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
