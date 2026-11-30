/* [1219 · 37–42] 마이 · 알림 · 로그인/가입 — 소유자 승인 50항목 중 37~42.
 *  37 프로필 아바타 — 사진 없으면 이름 첫 글자 원(InitialAvatar · 토큰 색) · 마이 허브 · 설정 › 프로필 · 전문가 머리
 *  38 로그인 마이 맨 위 "앱 알림 꺼짐 · 켜기 ›" → /my/settings?tab=notification (지원 + granted 아님 + 서버 푸시 켜짐)
 *  39 알림함 "모두 읽음" — read-all API 재사용 · NOTIFICATIONS_READ_EVENT(emitNotificationsRead)로 벨 배지
 *  40 알림 종류 칩 — 한 줄 · 클라이언트 필터 · 실제로 있는 종류만
 *  41 로그인 — "지난번 ○○로 로그인" 한 줄 + 그 단추 옅은 고리(채움 파랑 없음)
 *  42 가입 직후 첫 화면(/welcome) — 주 단추 "첫 노트 쓰기"(/notes/new) 하나 · next(callbackUrl)는 그대로 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avatarInitial } from "../../app/my/avatar-initial.ts";
import { shouldShowPushOff } from "../../app/my/push-off.ts";
import { SETTINGS_NOTIFICATION_HREF, settingsTabFromQuery } from "../../app/my/settings/settings-tab.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
/* 주석은 코드가 아니다 — 주석 속 낱말로 통과·실패하지 않게 지운다 */
const strip = (s: string) => s.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/^\s*\/\/.*$/gm, "");

test("37 · avatarInitial — 코드포인트 첫 글자 · 공백 제외 · 영문 대문자 · 빈 이름은 fallback", () => {
  assert.equal(avatarInitial("김민지"), "김");
  assert.equal(avatarInitial("  jane"), "J");
  assert.equal(avatarInitial("😀 웃음"), "😀", "이모지를 반쪽(서로게이트)으로 자르지 않는다");
  assert.equal(avatarInitial(""), "회");
  assert.equal(avatarInitial(null, "전"), "전");
});

test("37 · InitialAvatar — 사진 있으면 img · 없으면 첫 글자 원(토큰 색) · 세 자리가 같은 컴포넌트", () => {
  const c = strip(read("app/my/InitialAvatar.tsx"));
  assert.match(c, /bg-primary-soft text-primary/);
  assert.match(c, /rounded-full object-cover/);
  assert.match(c, /\{avatarInitial\(name, fallback\)\}/);
  assert.doesNotMatch(c, /text-\[\d+px\]|rounded-\[\d+px\]|btn-primary/);
  const hub = strip(read("app/my/MyHubView.tsx"));
  assert.match(hub, /<InitialAvatar name=\{name\} src=\{avatarUrl\} \/>/);
  assert.doesNotMatch(hub, /name\.slice\(0, 1\)/, "허브가 따로 첫 글자를 자르지 않는다");
  const settings = strip(read("app/my/settings/SettingsClient.tsx"));
  assert.match(settings, /<InitialAvatar name=\{profile\.name\} src=\{avatarUrl\} size="sm" \/>/);
  const expert = strip(read("app/my/expert-profile/ExpertProfileForm.tsx"));
  assert.match(expert, /<InitialAvatar name=\{expert\.name\} tone="hanji" fallback="전" \/>/);
});

test("38 · shouldShowPushOff — 서버 푸시 켜짐 · 브라우저 지원 · 권한 granted 아님일 때만", () => {
  assert.equal(shouldShowPushOff({ configured: true, supported: true, permission: "default" }), true);
  assert.equal(shouldShowPushOff({ configured: true, supported: true, permission: "denied" }), true);
  assert.equal(shouldShowPushOff({ configured: true, supported: true, permission: "granted" }), false);
  assert.equal(shouldShowPushOff({ configured: true, supported: false, permission: null }), false);
  assert.equal(shouldShowPushOff({ configured: false, supported: true, permission: "default" }), false);
  assert.equal(shouldShowPushOff({ configured: true, supported: true, permission: null }), false);
});

test("38 · 설정 ?tab= — 알림 묶음으로 바로 · 모르는 값은 계정 그대로", () => {
  assert.equal(SETTINGS_NOTIFICATION_HREF, "/my/settings?tab=notification");
  assert.equal(settingsTabFromQuery("?tab=notification"), "notification");
  assert.equal(settingsTabFromQuery("?tab=display"), "display");
  assert.equal(settingsTabFromQuery("?tab=privacy"), null);
  assert.equal(settingsTabFromQuery(""), null);
  const settings = strip(read("app/my/settings/SettingsClient.tsx"));
  assert.match(settings, /const want = settingsTabFromQuery\(window\.location\.search\);\s*if \(want\) setTab\(want\);/);
});

test("38 · 마이 맨 위 한 줄 — 로그인 화면에만 · 제목 바로 아래 · 클라이언트 · 첫 렌더 null", () => {
  const raw = read("app/my/PushOffLine.tsx");
  assert.match(raw, /^"use client";/);
  const c = strip(raw);
  assert.match(c, /useState\(false\)/);
  assert.match(c, /if \(!show\) return null;/);
  assert.match(c, /isPushSupported\(\)/);
  assert.match(c, /Notification\.permission/);
  assert.match(c, /href=\{SETTINGS_NOTIFICATION_HREF\}/);
  assert.match(c, /앱 알림 꺼짐 · <b className="ml-1 font-bold text-primary">켜기 ›<\/b>/);
  assert.doesNotMatch(c, /btn-primary|requestPermission/, "채움 파랑 없음 · 권한 요청은 설정의 단추가 한다");
  const page = strip(read("app/my/(index)/page.tsx"));
  const authed = page.slice(page.indexOf("export default async function MyPage"));
  const i = authed.lastIndexOf("<ShellTitle>마이</ShellTitle>");
  assert.ok(i > 0 && authed.indexOf("<PushOffLine configured={isWebPushConfigured()} />") > i, "제목 바로 아래");
  assert.ok(authed.indexOf("<PushOffLine") < authed.indexOf("<MyHubView"), "허브보다 위");
  const guest = page.slice(page.indexOf("function GuestView()"), page.indexOf("export default async function MyPage"));
  assert.doesNotMatch(guest, /PushOffLine/, "비회원 마이에는 없다");
});

test("39 · 모두 읽음 — read-all API 재사용 · 응답 뒤 emitNotificationsRead(0)", () => {
  const page = strip(read("app/notifications/page.tsx"));
  const mark = page.slice(page.indexOf("const markAllRead = async"), page.indexOf("const onOpen = async"));
  assert.match(mark, /fetch\(`\/api\/notifications\/read-all\?channel=\$\{channel\}`, \{ method: "POST" \}\)/);
  assert.ok(mark.indexOf("if (!res.ok) throw") < mark.indexOf("emitNotificationsRead(0)"));
  assert.match(page, /import \{ emitNotificationsRead \} from "@\/lib\/notifications\/read-event";/);
  assert.match(page, /onClick=\{markAllRead\}/);
  assert.match(page, /"모두 읽음"/);
  const ev = read("lib/notifications/read-event.ts");
  assert.match(ev, /new CustomEvent<NotificationsReadDetail>\(NOTIFICATIONS_READ_EVENT/);
});

test("40 · 종류 칩 — 한 줄(flex-nowrap · 가로 스크롤) · 실제로 있는 종류만 · 전체와 고른 칩은 남긴다", () => {
  const page = strip(read("app/notifications/page.tsx"));
  assert.match(page, /t\.key === "전체" \|\| t\.key === tab \|\| counts\[t\.key\] > 0/);
  assert.match(page, /mode === "live" \? tabs\.filter\(/, "조회 전엔 수를 모르니 전부");
  assert.match(page, /\{shownTabs\.map\(\(t\) => \{/);
  assert.match(page, /role="group" aria-label="알림 종류" className="tab-scroll [^"]*flex flex-nowrap [^"]*overflow-x-auto/);
  assert.match(page, /return unified\.filter\(\(u\) => u\.category === tab\);/, "클라이언트 필터");
});

test("41 · 로그인 — 지난번 수단 한 줄 · 화면에 있는 수단만 · 단추 옅은 고리 · 알약 없음", () => {
  const c = strip(read("app/login/LoginClient.tsx"));
  assert.match(c, /return `지난번 \$\{m === "password" \? "이메일" : SOCIAL_LABEL\[m\]\}로 로그인`;/);
  assert.match(c, /lastMethod === "password" \|\| \(lastMethod !== null && \(social as string\[\]\)\.includes\(lastMethod\)\) \? lastMethod : null/);
  assert.match(c, /\{lastMethodLine\(lastShown\)\}/);
  assert.match(c, /lastShown === provider \? " ring-2 ring-line-strong ring-offset-2 ring-offset-bg" : ""/);
  assert.doesNotMatch(c, /최근 사용/, "단추 안 알약 · 구분선 꼬리를 걷었다");
  assert.match(c, /rememberLoginMethod\(provider\);/, "누를 때 적는다(localStorage)");
  assert.match(c, /rememberLoginMethod\("password"\);/);
  assert.match(c, /setLastMethod\(recallLoginMethod\(\)\);/);
});

test("42 · 가입 직후 첫 화면 — 주 단추 '첫 노트 쓰기' 하나 · 지역 없이도 · next 는 그대로", () => {
  const w = strip(read("app/welcome/WelcomeClient.tsx"));
  assert.match(w, /const firstNote = !reentry && !resuming;/);
  assert.match(w, /: "첫 노트 쓰기"/);
  assert.match(w, /`\$\{regions\.length\}곳 저장 · 첫 노트 쓰기`/);
  assert.match(w, /disabled=\{\(regions\.length === 0 && !resuming && !firstNote\) \|\| busy\}/);
  /* 지역 0곳 · 첫 노트 → 바로 /notes/new (저장 없이) */
  const fin = w.slice(w.indexOf("const finish = useCallback"), w.indexOf("if (!ready)"));
  const empty = fin.slice(fin.indexOf("if (regions.length === 0) {"), fin.indexOf("setBusy(true);"));
  assert.ok(empty.indexOf("if (firstNote) {") > 0);
  assert.match(empty, /const qs = firstNoteQuery\(null\);\s*router\.push\(`\/notes\/new\?\$\{qs\.toString\(\)\}`\);/);
  /* callbackUrl(next) 이 있으면 그쪽이 먼저 — resuming 분기는 그대로 */
  assert.match(empty, /if \(!resuming \|\| !signupNext\) return;[\s\S]*router\.push\(signupNext\);/);
  assert.match(fin, /if \(signupNext\) \{\s*router\.push\(signupNext\);\s*return;\s*\}/);
  /* 건너뛰기 링크를 두 벌 두지 않는다 — 재진입만 */
  assert.match(w, /\$\{resuming \|\| firstNote \? "hidden" : ""\}/);
  assert.equal((w.match(/btn-primary/g) ?? []).length, 1, "채움 파랑 하나");
  /* 가입 화면의 목적지(/welcome[?next=]) 는 그대로 */
  const s = strip(read("app/signup/SignupClient.tsx"));
  assert.match(s, /return next === "\/" \? "\/welcome" : `\/welcome\?next=\$\{encodeURIComponent\(next\)\}`;/);
});
