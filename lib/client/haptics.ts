/* [1219 · 49] 가벼운 손끝 진동 — 저장 · 삭제 같은 주 행동을 눌렀을 때 한 번(10ms).
   진동을 모르는 기기(iOS 사파리 · 데스크톱) · 움직임 줄이기를 켠 사람에게는 아무것도 안 한다. 실패해도 조용히 지나간다.
   ActionButton 의 haptic(기본 끔)이 부른다 — 다른 화면은 필요할 때 켠다. */

const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";

type HapticEnv = {
  navigator?: { vibrate?: (pattern: number) => boolean } | undefined;
  matchMedia?: ((q: string) => { matches: boolean }) | undefined;
};

/** 진동했으면 true. env 는 테스트용(기본은 지금 브라우저) */
export function tapHaptic(ms = 10, env?: HapticEnv): boolean {
  try {
    const nav = env ? env.navigator : typeof navigator === "undefined" ? undefined : navigator;
    if (!nav || typeof nav.vibrate !== "function") return false;
    const mm = env
      ? env.matchMedia
      : typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    if (mm && mm(REDUCED_MOTION_MEDIA).matches) return false;
    return nav.vibrate(ms) === true;
  } catch {
    return false;
  }
}
