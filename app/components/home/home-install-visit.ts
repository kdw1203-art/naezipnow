/* [1222 · 25] 홈 화면에 추가 띠 — 두 번째 방문부터.
   처음 온 사람의 첫 화면에서 "공개 임장노트" 바로 위에 설치 권유가 섰다(신뢰가 쌓이기 전의 요구).
   방문 = 탭(세션) 하나 — 같은 세션 안에서 홈을 다시 열어도 한 번으로 센다(sessionStorage 표식).
   저장소가 막혀 셀 수 없으면 띄우지 않는다 — 닫기(×)도 기억되지 않는 환경이라 매번 서는 띠가 된다. */

export const HOME_VISITS_KEY = "nz_home_visits";
export const HOME_VISIT_SESSION_KEY = "nz_home_visit_counted";
/** 이 방문 수부터 띠를 보인다 */
export const HOME_INSTALL_MIN_VISITS = 2;

type KV = Pick<Storage, "getItem" | "setItem">;

/** 이번 방문을 세고(세션당 한 번) 지금까지의 방문 수를 돌려준다. 셀 수 없으면 0 */
export function countHomeVisit(local: KV | null | undefined, session: KV | null | undefined): number {
  try {
    if (!local) return 0;
    const prev = Number(local.getItem(HOME_VISITS_KEY));
    const seen = Number.isFinite(prev) && prev > 0 ? Math.floor(prev) : 0;
    let counted = false;
    try {
      counted = session?.getItem(HOME_VISIT_SESSION_KEY) === "1";
    } catch {
      /* 세션 저장소만 막힘 — 마운트마다 센다(두 번째 화면부터 보이는 정도로 무르게) */
    }
    if (counted) return Math.max(1, seen);
    const next = Math.min(seen + 1, 999);
    local.setItem(HOME_VISITS_KEY, String(next));
    try {
      session?.setItem(HOME_VISIT_SESSION_KEY, "1");
    } catch {
      /* 표식 실패 — 방문 수는 이미 적었다 */
    }
    return next;
  } catch {
    return 0;
  }
}

/** 브라우저에서 — 저장소 접근 자체가 throw 하는 환경(사파리 차단 · 샌드박스 iframe)까지 감싼다 */
export function homeInstallVisitReady(): boolean {
  let local: Storage | null = null;
  let session: Storage | null = null;
  try {
    local = window.localStorage;
  } catch {
    return false;
  }
  try {
    session = window.sessionStorage;
  } catch {
    session = null;
  }
  return countHomeVisit(local, session) >= HOME_INSTALL_MIN_VISITS;
}
