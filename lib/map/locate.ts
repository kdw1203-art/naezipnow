/**
 * [1219 · 33] 지도 "내 위치로" 단추 — 누를 때만 위치를 묻는다(자동 요청 없음).
 *
 * 예전 단추(NaverMap 내장)는 거부·실패를 아무 말 없이 삼켰다 — 눌렀는데 아무 일도 없으면 "고장" 으로 읽힌다.
 * 결과마다 짧은 한 줄을 정한다. 순수 함수만(단위검증: tests/unit/p1219-map-search.test.ts).
 */

/** 국내 대략 범위 — 진입 자동 이동(map-client geolocation effect)과 같은 상자. VPN·기기 오차로 바다 한복판을 잡으면 빈 지도가 된다 */
export function inKoreaRough(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 32.5 && lat <= 39.5 && lng >= 124 && lng <= 132.5;
}

export type LocateFailure = "unsupported" | "denied" | "unavailable" | "timeout" | "outside";

/** GeolocationPositionError.code → 실패 종류 (1 PERMISSION_DENIED · 2 POSITION_UNAVAILABLE · 3 TIMEOUT) */
export function locateFailureFromCode(code: number | null | undefined): LocateFailure {
  if (code === 1) return "denied";
  if (code === 3) return "timeout";
  return "unavailable";
}

/** 실패 한 줄(토스트) — 40자 이하 */
export function locateFailureText(kind: LocateFailure): string {
  switch (kind) {
    case "unsupported":
      return "이 브라우저는 위치를 지원하지 않아요";
    case "denied":
      return "위치 권한이 꺼져 있어요 · 설정에서 켜 주세요";
    case "timeout":
      return "위치 찾기가 늦어요 · 잠시 후 다시";
    case "outside":
      return "국내 위치만 지도에 옮길 수 있어요";
    default:
      return "위치를 찾지 못했어요 · 잠시 후 다시";
  }
}
