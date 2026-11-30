/* [1218 · 39–42] 마이 · 설정 간결화 — 소유자 승인 50항목 중 39~42.
 *  39 비회원 마이 — 이 기기 노트 n편(로그인 카드 위 · 0편이면 없음 · 마운트 전 null · 줄 → /notes/new?device=id · 가입하고 올리기)
 *  40 로그인 마이 첫 화면 — 숫자 칸 셋(내 노트 · 관심 단지 · 포인트), 알림 · 저장 조건은 「더 보기」 목록으로
 *  41 결정 카드(/decide)는 마이 메뉴에서 뺀다(화면은 그대로)
 *  42 설정 — 계정 · 알림 · 화면 세 묶음 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { deviceNoteHref, deviceNoteLine } from "../../app/my/device-notes-line.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
/* 주석은 코드가 아니다 — 주석 속 낱말로 통과·실패하지 않게 지운다 */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("39 · 이 기기 노트 한 줄 — 단지 · ★별 · 요약, 빈 칸은 건너뛴다 · 주소는 ?device=", () => {
  assert.equal(deviceNoteLine({ aptName: "잠실엘스", stars: 4, summary: "역 가깝고 조용" }), "잠실엘스 · ★4 · 역 가깝고 조용");
  assert.equal(deviceNoteLine({ aptName: "잠실엘스", stars: 0, summary: "" }), "잠실엘스", "별 0 = 미입력이라 ★0 을 쓰지 않는다");
  assert.equal(deviceNoteLine({ aptName: " ", stars: 3, summary: "" }), "이름 없는 노트 · ★3");
  assert.equal(deviceNoteHref("dn_abc_12"), "/notes/new?device=dn_abc_12");
  assert.equal(deviceNoteHref("a b"), "/notes/new?device=a%20b");
});

test("39 · DeviceNotesCard — 클라이언트 · 마운트 전/0편 null · 두 이벤트로 다시 읽기 · 채움 파랑 없음", () => {
  const raw = read("app/my/DeviceNotesCard.tsx");
  assert.match(raw, /^"use client";/);
  const c = strip(raw);
  assert.match(c, /useState<DeviceNote\[\] \| null>\(null\)/, "첫 렌더(서버 · 하이드레이션)는 null");
  assert.match(c, /if \(!notes \|\| notes\.length === 0\) return null;/);
  assert.match(c, /addEventListener\("nz-device-notes", read\)/);
  assert.match(c, /addEventListener\("storage", onStorage\)/);
  assert.match(c, /removeEventListener\("nz-device-notes", read\)/);
  assert.match(c, /removeEventListener\("storage", onStorage\)/);
  assert.match(c, /이 기기 노트 \{notes\.length\}편/);
  assert.match(c, /href=\{deviceNoteHref\(n\.id\)\}/);
  assert.match(c, /className="[^"]*truncate[^"]*">\{deviceNoteLine\(n\)\}/);
  assert.match(c, /가입하고 올리기 ›/);
  assert.doesNotMatch(c, /btn-primary/, "채움 파랑은 아래 로그인 단추 하나");
  assert.doesNotMatch(c, /text-\[\d+px\]|rounded-\[\d+px\]/);
});

test("39 · 비회원 마이 — 로그인 카드(GuestGate) 위에 이 기기 노트 · 가입 주소는 signupHref(/my)", () => {
  const page = strip(read("app/my/(index)/page.tsx"));
  const guest = page.slice(page.indexOf("function GuestView()"), page.indexOf("export default async function MyPage"));
  assert.match(guest, /<DeviceNotesCard signupHref=\{signupHref\("\/my"\)\} \/>/);
  assert.ok(guest.indexOf("<DeviceNotesCard") < guest.indexOf("<GuestGate"), "로그인 카드보다 위");
  assert.match(page, /import \{ signupHref \} from "@\/lib\/nav\/start-steps";/);
});

test("40 · 첫 화면 숫자 칸 셋 — 내 노트(/notes?tab=mine) · 관심 단지 · 포인트, 알림 · 저장 조건은 더 보기로", () => {
  const c = strip(read("app/my/MyHubView.tsx"));
  assert.match(c, /\{ key: "notes", label: "내 노트", href: "\/notes\?tab=mine" \}/);
  assert.match(c, /\{ key: "watchlist", label: "관심 단지", href: "\/my\/watchlist" \}/);
  assert.match(c, /\{ key: "points", label: "포인트", href: "\/my\/points" \}/);
  assert.match(c, /<nav aria-label="내 활동 요약" className="grid grid-cols-3 /);
  assert.match(c, /\{cards\.map\(\(s, i\) =>/);
  assert.doesNotMatch(c, /\{summary\.map\(/, "다섯 칸을 그대로 그리지 않는다");
  assert.doesNotMatch(c, /<nav aria-label="알림 · 저장 조건"/);
  const more = c.slice(c.indexOf('<SectionHead title="더 보기" />'));
  assert.ok(more.includes('label: "알림"') && more.includes('href: "/notifications"'));
  assert.ok(more.includes('label: "저장 조건"') && more.includes('href: "/my/watchlist?tab=searches"'));
  assert.doesNotMatch(c.slice(c.indexOf('aria-label="내 프로필"'), c.indexOf('aria-label="다음 할 일"')), /text-\[\d+px\]/, "숫자는 램프 클래스");
});

test("41 · 결정 카드 — 마이 메뉴(게스트 · 내 분석)에서 빠지고 /decide 화면은 남는다", () => {
  const page = strip(read("app/my/(index)/page.tsx"));
  assert.doesNotMatch(page, /결정 카드/);
  assert.doesNotMatch(page, /"\/decide"/);
  assert.match(page, /href: "\/my\/assistant"/);
  assert.doesNotMatch(strip(read("app/my/MyHubView.tsx")), /\/decide/);
  assert.ok(existsSync(new URL("../../app/decide/page.tsx", import.meta.url)), "라우트는 그대로");
});

test("42 · 설정 — 계정 · 알림 · 화면 세 묶음(항목은 그대로 · 묶음만)", () => {
  const c = strip(read("app/my/settings/SettingsClient.tsx"));
  assert.match(c, /type TabKey = "account" \| "notification" \| "display";/);
  assert.match(
    c,
    /\{ key: "account", label: "계정" \},\s*\{ key: "notification", label: "알림" \},\s*\{ key: "display", label: "화면" \},/,
  );
  const account = c.slice(c.indexOf("function AccountTab("), c.indexOf("function DeleteAccountSection("));
  assert.match(account, /<PasswordChangeRow \/>/);
  assert.match(account, /<AccountFactsCards onGoPrivacy=\{onGoPrivacy\} \/>/);
  assert.match(account, /<div id="privacy" className="scroll-mt-\[72px\]">\s*<PrivacyTab prefsApi=\{prefsApi\} \/>/);
  assert.match(account, /<DeleteAccountSection \/>/);
  assert.doesNotMatch(account, /<ThemeRow \/>/, "테마는 화면 묶음");
  const display = c.slice(c.indexOf('{tab === "display" && ('));
  assert.ok(display.indexOf("<ThemeRow />") > 0 && display.indexOf("<ThemeRow />") < display.indexOf("<RecordPrefsTab"));
  assert.match(c, /\{tab === "notification" && <NotificationTab channels=\{channels\} prefsApi=\{prefsApi\} \/>\}/);
  assert.doesNotMatch(c, /setTab\("privacy"\)|tab === "record"|tab === "privacy"/);
  assert.doesNotMatch(strip(read("app/my/settings/AccountFacts.tsx")), /개인정보 탭에서/);
});
