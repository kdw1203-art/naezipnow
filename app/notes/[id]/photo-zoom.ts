/* [1219 · 19] 사진 전체화면 보기의 손가락 확대 계산 — 순수 함수(테스트가 그대로 부른다).
   NotePhotoLightbox 가 touch-action:none 무대 위에서 transform(translate · scale)만 바꾼다. 새 의존성 없음. */

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
/** 두 번 탭 확대 배율 */
export const ZOOM_DOUBLE_TAP = 2.5;
/** 이 배율 아래로 놓으면 1배로 되돌린다(살짝 남은 확대로 스와이프가 막히지 않게) */
export const ZOOM_SNAP_BACK = 1.05;
/** 두 번 탭 판정 — 간격(ms) · 움직임(px) */
export const DOUBLE_TAP_MS = 300;
export const TAP_SLOP_PX = 12;

export type Pt = { x: number; y: number };

export function clampScale(s: number): number {
  if (!Number.isFinite(s)) return ZOOM_MIN;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s));
}

export function touchDistance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function touchMidpoint(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** 두 손가락 시작 거리 → 지금 거리의 비율만큼(시작 배율 기준) */
export function pinchScale(startScale: number, startDist: number, dist: number): number {
  if (!(startDist > 0) || !(dist > 0)) return clampScale(startScale);
  return clampScale(startScale * (dist / startDist));
}

/** 확대된 그림이 무대 밖으로 빈 곳을 드러내지 않게 — 가운데 기준 ±(배율−1)·폭/2 */
export function clampPan(tx: number, ty: number, scale: number, width: number, height: number): Pt {
  const mx = Math.max(0, ((scale - 1) * width) / 2);
  const my = Math.max(0, ((scale - 1) * height) / 2);
  return { x: Math.min(mx, Math.max(-mx, tx)), y: Math.min(my, Math.max(-my, ty)) };
}

/** 두 번 탭 — 1배면 확대, 확대 중이면 1배 */
export function toggleZoom(scale: number): number {
  return scale > ZOOM_MIN + 0.01 ? ZOOM_MIN : ZOOM_DOUBLE_TAP;
}

export function isDoubleTap(prev: { t: number; x: number; y: number } | null, now: { t: number; x: number; y: number }): boolean {
  if (!prev) return false;
  return now.t - prev.t <= DOUBLE_TAP_MS && Math.hypot(now.x - prev.x, now.y - prev.y) <= TAP_SLOP_PX * 2;
}
