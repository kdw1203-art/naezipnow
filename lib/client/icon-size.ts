/* [1215 · 18] 아이콘 크기 두 단계 — 16(글자 옆 · 칩) · 20(기본 · 탭 · 단추).
   10~17 은 16, 18~23 은 20 으로 맞춘다. 24 이상은 그림 자리(빈 화면 · 히어로)라 그대로.
   호출부 숫자가 제각각(11 · 12 · 13 · 14 · 15 · 17 · 18 · 19 · 22)이던 것을 한 곳(Icon)에서 정리한다. */
export const ICON_STEPS = [16, 20] as const;

export function iconPx(size: number): number {
  if (!Number.isFinite(size) || size >= 24) return size;
  return size >= 18 ? 20 : 16;
}
