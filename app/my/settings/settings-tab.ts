/* [1219 · 38] 설정 묶음 키와 주소(?tab=) — 마이 맨 위 "앱 알림 꺼짐 · 켜기 ›" 가 알림 묶음으로 바로 연다.
   순수 함수(브라우저 API 없음) — 단위테스트가 그대로 부른다. */

export type SettingsTabKey = "account" | "notification" | "display";

/** 알림 묶음 주소 — 마이 첫 줄(PushOffLine)이 쓴다 */
export const SETTINGS_NOTIFICATION_HREF = "/my/settings?tab=notification";

/** ?tab= → 묶음 키(모르는 값은 null — 계정 묶음 그대로) */
export function settingsTabFromQuery(search: string): SettingsTabKey | null {
  const raw = new URLSearchParams(search).get("tab");
  return raw === "account" || raw === "notification" || raw === "display" ? raw : null;
}
