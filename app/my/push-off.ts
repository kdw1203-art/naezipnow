/* [1219 · 38] 마이 첫 줄 "앱 알림 꺼짐 · 켜기 ›" 의 판정 — 순수 함수(단위테스트가 그대로 부른다).
   보이는 조건: 서버가 푸시를 보낼 수 있고(VAPID) · 브라우저가 지원하고 · 권한을 알고 · granted 가 아닐 때. */
export function shouldShowPushOff(opts: {
  configured: boolean;
  supported: boolean;
  permission: NotificationPermission | null;
}): boolean {
  if (!opts.configured || !opts.supported) return false;
  return opts.permission !== null && opts.permission !== "granted";
}
