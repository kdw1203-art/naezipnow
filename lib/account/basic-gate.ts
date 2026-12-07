/* [1253 · 22] 기본 정보 게이트(BasicInfoGate · 루트 레이아웃 = 모든 화면)가 쓰는 두 가지만 담은 작은 모듈.
   예전엔 게이트가 상수 하나(BASIC_OK_KEY)를 useBasicInfoForm 에서 가져와, 입력 칸(BasicInfoFields) · 저장 훅 · 직업 목록까지
   모든 화면의 첫 로드 묶음(app/layout 조각)에 실렸다(약 5.8KB · 로그인하지 않은 방문에는 한 줄도 쓰이지 않는다).
   규칙은 그대로 — lib/account/basic-info · useBasicInfoForm 이 여기 것을 다시 내보낸다(부르는 곳 · 시험은 예전 경로 그대로). */

/** 이 탭에서 기본 정보가 다 찼다고 확인했다는 표시(sessionStorage) — 다 찼으면 게이트가 다시 묻지 않는다 */
export const BASIC_OK_KEY = "nz_basic_ok";

/** [1138] 완성 화면으로 보내지 않는 경로 — 완성 화면 자신 · 로그인/가입/로그아웃 · 인증 콜백 · 약관/방침(동의 전에 읽는 곳) · 오프라인 */
export const BASIC_GATE_EXEMPT = ["/my/basic-info", "/login", "/signup", "/logout", "/auth/", "/legal/", "/offline", "/api/"] as const;

export function isBasicGateExempt(pathname: string): boolean {
  return BASIC_GATE_EXEMPT.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)));
}
