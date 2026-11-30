/* [1222 · 25 · 26 · 27 · 28 · 29 · 10] 홈 · 푸터 · 가입/로그인 · 노트 쓰기 · 임베드 — 운영 수치 + 폰 검토.
   25 홈 화면에 추가 띠 = 두 번째 방문부터(localStorage 셈 · try/catch) · 닫기 그대로
   26 푸터 = 짧은 링크 묶음 그대로 · 사업자 정보 · 고지문은 닫힌 <details> "사업자 정보 · 고지"(글은 HTML 에) · 기준 · 출처 칸 그대로
   27 비회원 저장 = 어느 화면이든 이 기기 먼저 → 가입 권유(로그인 벽 없음)
   28 /signup · /login = 서비스 한 줄 + "예시 노트 보기 ›"(서버 컴포넌트)
   29 저장 바 = 한 줄 "비공개 · 이 기기에 자동 임시저장"
   10 /embed = "내집나우에서 전체 보기 ›"(naezipnow.com · 새 탭 · utm_source=embed) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HOME_INSTALL_MIN_VISITS,
  HOME_VISITS_KEY,
  HOME_VISIT_SESSION_KEY,
  countHomeVisit,
} from "../../app/components/home/home-install-visit";
import { EMBED_FULL_LABEL, embedFullHref } from "../../app/embed/embed-href";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

function mem(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
  };
}
const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

test("[1222 · 25] 방문 셈 — 첫 방문 1(띠 없음) · 같은 세션 다시 열어도 1 · 새 세션이면 2(띠)", () => {
  assert.equal(HOME_INSTALL_MIN_VISITS, 2);
  const local = mem();
  const s1 = mem();
  assert.equal(countHomeVisit(local, s1), 1, "첫 방문");
  assert.equal(countHomeVisit(local, s1), 1, "같은 세션 — 다시 세지 않는다");
  assert.equal(local.getItem(HOME_VISITS_KEY), "1");
  assert.equal(s1.getItem(HOME_VISIT_SESSION_KEY), "1");
  const s2 = mem();
  assert.equal(countHomeVisit(local, s2), 2, "두 번째 방문(새 세션)");
  assert.ok(countHomeVisit(local, mem()) >= HOME_INSTALL_MIN_VISITS);
});

test("[1222 · 25] 방문 셈 — 저장소가 막히면 0(띠 없음) · 세션만 막히면 마운트마다 셈 · 깨진 값은 0 부터", () => {
  assert.equal(countHomeVisit(null, mem()), 0);
  assert.equal(countHomeVisit(throwing, mem()), 0);
  const local = mem();
  assert.equal(countHomeVisit(local, throwing), 1);
  assert.equal(countHomeVisit(local, throwing), 2);
  const bad = mem();
  bad.setItem(HOME_VISITS_KEY, "abc");
  assert.equal(countHomeVisit(bad, mem()), 1);
});

test("[1222 · 25] 홈 화면에 추가 — 첫 방문이면 none(standalone 에 접음) · 닫기 30일 · mode 한 줄 그대로", () => {
  const c = strip(read("app/components/home/HomeInstall.tsx"));
  assert.match(c, /import \{ homeInstallVisitReady \} from "\.\/home-install-visit";/);
  assert.match(c, /const firstVisit = !homeInstallVisitReady\(\);\s*setEnv\(\{ standalone: isInstalled\(\) \|\| dismissedRecently\(\) \|\| firstVisit,/);
  assert.match(c, /const DISMISS_KEY = "nz_home_install_dismissed_at";/);
  assert.match(c, /const mode: Mode = !env \|\| env\.standalone \? "none" : promptReady \? "prompt" : env\.ios \? "ios" : env\.inapp \? "inapp" : "none";/);
  const v = read("app/components/home/home-install-visit.ts");
  assert.match(v, /try \{\s*local = window\.localStorage;\s*\} catch \{\s*return false;\s*\}/, "저장소 접근 자체의 throw 도 감싼다");
});

test("[1222 · 26] 푸터 — 사업자 고지는 접지 않는다(전자상거래법 · 토스 심사 요건 · [1073]) · 대표자만 안쪽 접기([1191])", () => {
  const f = read("app/components/Footer.tsx");
  assert.doesNotMatch(f, /사업자 정보 · 고지<\/summary>/, "사업자 고지 전체를 접지 않는다");
  assert.match(f, /사업자 정보 ▾<\/summary>\s*<span>대표: \{biz\.representative/);
});

test("[1222 · 27] 비회원 저장 — 새 노트는 어느 화면이든 이 기기 먼저(가입 창 먼저 없음) · 수정만 가입 창 · 패널은 지연 조각 그대로", () => {
  const f = strip(read("app/notes/new/NoteForm.tsx"));
  const i = f.indexOf("if (res.status === 401) {");
  const seg = f.slice(i, f.indexOf("return;", i));
  assert.match(seg, /noteFunnel\("note_save_login_required"\);/);
  assert.ok(seg.indexOf("writeDraft();") < seg.indexOf("setDeviceSaved(true);"), "초안 먼저");
  assert.match(seg, /if \(!isEdit\) \{\s*setDeviceSaved\(true\);\s*noteFunnel\("note_save_device"\);\s*saveToDevice\(aptName, region\);/);
  assert.doesNotMatch(seg, /if \(quickMode\) \{/, "30초 노트 한정이 아니다");
  assert.match(seg, /\} else openSaveSignup\(\);/);
  assert.match(f, /\{!isEdit && deviceSaved && \(\s*<QuickDeviceSaved[\s\S]*?onSignup=\{openSaveSignup\}/);
  assert.match(f, /const QuickDeviceSaved = nextDynamic\(\(\) => import\("\.\/QuickDeviceSaved"\)/, "패널은 첫 로드 밖(470KB 예산)");
  /* 가입 창 문구 "올리기"는 지연 조각(QuickDeviceSaved)에 — NoteForm 첫 로드(469.9/470KB)에 글을 더하지 않는다 */
  assert.match(f, /const openSaveSignup = \(copy\?: \{ title: string; benefit: string \}\) =>/);
  assert.match(f, /title: copy\?\.title \?\? "임장노트를 저장하려면 로그인",/);
  const qd = strip(read("app/notes/new/QuickDeviceSaved.tsx"));
  assert.match(qd, /const SIGNUP_COPY = \{ title: "가입하고 내 노트로 올리기", benefit: "이 기기에 저장한 노트 그대로 · AI 정리 · 지도 비교" \};/);
  assert.match(qd, /onClick=\{\(\) => p\.onSignup\(SIGNUP_COPY\)\}/);
  /* 새 정적 import 없음 — 기기 목록은 여전히 동적 import */
  assert.match(f, /const loadDeviceNotes = \(\) => import\("@\/lib\/notes\/device-notes"\);/);
  assert.doesNotMatch(f, /^import \{[^}]*\} from "@\/lib\/notes\/device-notes";/m);
});

test("[1222 · 28] 가입 · 로그인 — 서비스 한 줄 + 예시 노트(/notes) · 서버 컴포넌트를 page 가 넘김", () => {
  const line = read("app/login/AuthServiceLine.tsx");
  assert.doesNotMatch(line, /^"use client"/m, "서버 컴포넌트");
  assert.match(line, /<Link href="\/notes" prefetch=\{false\}[^>]*>\s*예시 노트 보기 ›\s*<\/Link>/);
  assert.match(line, /내집나우 · 아파트 임장노트 · 실거래가/);
  assert.match(read("app/signup/page.tsx"), /intro=\{<AuthServiceLine \/>\}/);
  assert.match(read("app/login/page.tsx"), /intro=\{<AuthServiceLine \/>\}/);
  const su = strip(read("app/signup/SignupClient.tsx"));
  assert.ok(su.indexOf("{intro ?") > su.indexOf("회원가입"), "가입 제목 아래");
  assert.ok(su.indexOf("{intro ?") < su.indexOf("<SignupSteps current={0}"), "단계 띠 · 폼 위");
  const lo = strip(read("app/login/LoginClient.tsx"));
  assert.ok(lo.indexOf("{intro ?") > lo.indexOf("{ctx.line1}") && lo.indexOf("{intro ?") < lo.indexOf('aria-label="로그인하면 쓰는 것"'), "로그인 제목 아래");
  assert.doesNotMatch(su + lo, /AuthServiceLine/, "클라이언트 화면은 부품을 import 하지 않는다(props 로만)");
});

test("[1222 · 29] 저장 바 — 두 줄 → 한 줄 '비공개 · 이 기기에 자동 임시저장'", () => {
  const bar = strip(read("app/notes/new/NoteSaveBar.tsx"));
  assert.match(bar, /\{p\.isPublic \? "공개" : "비공개"\}<\/b>\s*\{` · \$\{p\.uploading \? "사진 올리는 중" : p\.status\}`\}/);
  assert.doesNotMatch(bar, /"공개 노트" : "비공개 노트"/, "두 번째 줄 없음");
  const form = read("app/notes/new/NoteForm.tsx");
  assert.match(form, /: "이 기기에 자동 임시저장";/);
  assert.doesNotMatch(form, /"입력 시 이 기기에 자동 임시저장"/);
});

test("[1222 · 10] 임베드 — 전체 보기 주소 = naezipnow.com 같은 화면 · utm_source=embed", () => {
  assert.equal(EMBED_FULL_LABEL, "내집나우에서 전체 보기 ›");
  const c = new URL(embedFullHref("/complex/abc_123", "complex"));
  assert.equal(c.pathname, "/complex/abc_123");
  assert.equal(c.searchParams.get("utm_source"), "embed");
  assert.equal(c.searchParams.get("utm_medium"), "widget");
  assert.equal(c.searchParams.get("utm_campaign"), "complex");
  assert.match(c.origin, /^https?:\/\//);
  const r = new URL(embedFullHref("region/11680", "region"));
  assert.equal(r.pathname, "/region/11680");
  assert.equal(r.searchParams.get("utm_campaign"), "region");
  const link = read("app/embed/embed-link.tsx");
  assert.match(link, /<a href=\{embedFullHref\(path, kind\)\} target="_blank" rel="noopener noreferrer"/);
});

test("[1222 · 10] 임베드 — 두 위젯 모두 같은 부품 · 옛 문구 없음", () => {
  const cx = strip(read("app/embed/complex/[id]/page.tsx"));
  assert.match(cx, /<EmbedFullLink\s+path=\{detailHref\}\s+kind="complex"/);
  assert.match(cx, /const detailHref = `\/complex\/\$\{view\.complexId\}`;/);
  assert.doesNotMatch(cx, /실거래 전체 보기 →|단지 찾기 →/);
  const rg = strip(read("app/embed/region/[id]/page.tsx"));
  assert.match(rg, /<EmbedFullLink path=\{`\/region\/\$\{id\}`\} kind="region"/);
  assert.doesNotMatch(rg, /시세 전체 보기 ↗|지역 시세 열기 ↗|href="https:\/\/naezipnow\.com"/);
  for (const src of [cx, rg]) assert.match(src, /import \{ EmbedFullLink \} from "\.\.\/\.\.\/embed-link";/);
});

test("[1223] 머리 위 띠 · 탭바 네모 — 바깥 상자에 반투명 판을 깔지 않는다(안쪽 알약만 유리)", () => {
  const css = read("app/globals.css");
  const rule = css.slice(css.indexOf("@supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {\n  body > header"), css.indexOf("/* 키보드 열림(입력 포커스) 시 하단 탭바 자동 숨김"));
  assert.match(rule, /body > header:not\(\.site-header\),\s*header\.sticky:not\(\.site-header\),/);
  assert.doesNotMatch(rule, /nav\.tabbar-autohide/, "탭바 바깥 nav(네모)에 판 없음 — 둥근 .tabbar-row 만 유리");
  assert.match(css, /\.site-header \{\s*pointer-events: none;[\s\S]{0,200}background: var\(--bg\);/);
  /* [1229 · 상태바] 설치 앱 iOS 26 시스템 흐림 밖으로 — 세이프에어리어 + 14px(브라우저 탭 10px 그대로) */
  assert.match(read("app/components/Header.tsx"), /paddingTop: "max\(10px, calc\(env\(safe-area-inset-top, 0px\) \+ 14px\)\)"/);
});
