/* [1216 · 노트 중심 홈] 소유자 2026-11-29 — ① 하단 탭 넷째 "동네" → "임장노트"(/notes)
   ② "지도 · 매매지수 · 지역 동향 · 6개월 거래 단지 등 다 없애고 임장노트 작성 위주의 홈".
   홈 = 노트 쓰기 판(NoteStartSearch · 다녀온 단지 찾기 → /notes/new?apt=) + 공개 임장노트. 시세 조각 파일은 다른 화면이 쓸 수 있어 남긴다. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1216] 하단 탭 — 넷째 탭은 임장노트(/notes · 노트 쓰기 화면에서는 안 켜짐) · 동네 탭 없음 · 쉬는 시간 프리페치 /notes", () => {
  const tab = strip(read("app/components/TabBar.tsx"));
  assert.match(tab, /\{ label: "임장노트", icon: "notebook-pen", href: "\/notes", except: \["\/notes\/new"\] \}/);
  assert.doesNotMatch(tab, /label: "동네"/);
  assert.doesNotMatch(tab, /href: "\/town"/);
  assert.doesNotMatch(tab, /TOWN_TAB_/);
  assert.match(tab, /const TAB_IDLE_PREFETCH = \["\/", "\/map", "\/notes\/new", "\/notes"\] as const;/);
  /* 탭 다섯 그대로(홈 · 지도 · 기록 · 임장노트 · 마이) */
  assert.equal((tab.match(/\{ label: "/g) ?? []).length, 5);
});

test("[1216] 홈 — 노트 쓰기 판(NoteStartSearch) + 공개 임장노트 · 시세 조각 없음", () => {
  const home = strip(read("app/page.tsx"));
  assert.match(home, /import \{ NoteStartSearch \} from "\.\/components\/home\/NoteStartSearch";/);
  assert.match(home, /<NoteStartSearch(?: tone="dark")? \/>/);
  assert.match(home, />공개 임장노트<\/h2>/);
  assert.ok(home.indexOf("<NoteStartSearch />") < home.indexOf(">공개 임장노트</h2>"), "노트 쓰기가 첫 판");
  assert.match(home, /<h1 className="sr-only">\{HOME_PAGE_H1\}<\/h1>/, "h1 하나");
  for (const k of [
    "HomeRegionMap",
    "HomeMarketBoard",
    "HomeAltBoard",
    "HomeTodayLine",
    "HomeRegionTable",
    "HomeRecentDeals",
    "HomeHubLinks",
    "HomeTalkSection",
    "HomeTownBlock",
    "HomeHeroSearch",
    "TopBanner",
    "RotatingExpertPromo",
  ]) {
    assert.ok(!home.includes(`<${k}`), `홈에 없음: <${k}`);
    assert.ok(!new RegExp(`import \\{[^}]*\\b${k}\\b`).test(home), `import 없음: ${k}`);
  }
  /* 걷은 조각 파일은 남는다(다른 화면 · 시험이 쓴다) */
  for (const f of ["HomeRegionMap", "HomeMarketBoard", "HomeRegionTable", "HomeRecentDeals", "HomeHubLinks", "HomeTalkSection", "HomeTownBlock"]) {
    assert.ok(existsSync(new URL(`../../app/components/home/${f}.tsx`, import.meta.url)), f);
  }
});

test("[1216] NoteStartSearch — 단지 고르면 /notes/new?apt=&region=&complexId= · 이름만이면 ?apt= · 빈 칸이면 /notes/new", () => {
  const src = read("app/components/home/NoteStartSearch.tsx");
  assert.match(src, /^"use client";/);
  assert.match(src, /export function noteNewHref\(/);
  assert.match(src, /sp\.set\("apt", c\.name\);/);
  assert.match(src, /if \(c\.region\) sp\.set\("region", c\.region\);/);
  assert.match(src, /if \(c\.id\) sp\.set\("complexId", c\.id\);/);
  assert.match(src, /return `\/notes\/new\?\$\{sp\.toString\(\)\}`;/);
  assert.match(src, /router\.push\(name \? noteNewHref\(\{ name \}\) : "\/notes\/new"\)/);
  assert.match(src, /href=\{noteNewHref\(c\)\}/);
  assert.match(src, /fetch\(`\/api\/search\/unified\?q=\$\{encodeURIComponent\(query\)\}`/);
  assert.match(src, />\s*임장노트 쓰기\s*</);
  /* [1218 · 2] 소유자 승인 — 아래 링크 셋 → 하나(처음 온 사람 = 임장 가이드 · 다시 온 사람 = 내 노트). 템플릿 링크는 홈에서 빠졌다 */
  /* [1227] 그 링크 하나는 "임장노트" 제목 줄 오른쪽(HomeNoteHeadLink)으로 옮겼다 */
  const headLink = read("app/components/home/HomeNoteHeadLink.tsx");
  for (const href of ["/notes?tab=mine", "/imjang"]) assert.ok(headLink.includes(`href="${href}"`), href);
  assert.ok(!src.includes(`href="/notes/templates"`), "[1218 · 2] 템플릿 링크 없음");
  /* 목적지 화면이 실재한다 */
  for (const f of ["app/notes/new/page.tsx", "app/notes/templates/page.tsx", "app/imjang/(index)/page.tsx", "app/api/search/unified/route.ts"]) {
    assert.ok(existsSync(new URL(`../../${f}`, import.meta.url)), f);
  }
});

test("[1216] 노트 중심 홈 2차 — 깔때기 앞 단계 · 노트만 받는 로더 · 다시 온 사람 칸", () => {
  const nss = readFileSync("app/components/home/NoteStartSearch.tsx", "utf8");
  assert.match(nss, /type HomeStep = "home_note_search" \| "home_note_pick" \| "home_note_cta";/);
  assert.match(nss, /onClick=\{\(\) => homeFunnel\("home_note_pick", \{ complex: true \}\)\}/);
  assert.match(readFileSync("app/admin/traffic/page.tsx", "utf8"), /home_note_search: "노트 쓰기 0 · 홈 단지 검색 입력",/);
  const page = readFileSync("app/page.tsx", "utf8");
  /* [1224] 소유자 "새 화면 + 홈 입구" — 오늘의 실거래 미리보기(캐시 표 한 번 읽기)를 노트와 나란히 받는다. 시세 판 로더(loadNewHomeData)는 여전히 없다 */
  assert.match(page, /const \[data, deals\] = await Promise\.all\(\[loadHomeNotes\(\), loadDealCards\(\)\]\);/);
  assert.doesNotMatch(page, /loadNewHomeData/);
  assert.match(page, /<HomeMine \/>/);
  assert.match(readFileSync("lib/newui/home-data.ts", "utf8"), /export async function loadHomeNotes\(\)/);
  const mine = readFileSync("app/components/home/HomeMine.tsx", "utf8");
  assert.match(mine, /if \(recent\.length === 0 && \(!mine \|\| mine\.length === 0\)\) return null;/);
  assert.match(mine, /fetch\("\/api\/inspection\/notes\/mine"/);
});

test("[1216 · 디자인] 홈 머리 = 남색 판(지역 머리와 같은 꼴) · 세 걸음 아이콘 · 검색 dark 톤", () => {
  const page = readFileSync("app/page.tsx", "utf8");
  /* [1217 · 테마 통일] 소유자 선택 "흰 바탕으로 통일" — 남색 판을 걷고 제목(t-title) + 흰 카드 */
  assert.doesNotMatch(page, /bg-brand-navy/);
  /* [1255 · F] 소유자 "임장노트는 지우고 홈에 추가 버튼" — 보이는 제목은 걷고 낭독기용으로만 남긴다. 그 자리에 홈 화면에 추가 단추 */
  assert.match(page, /<h2 id="home-note-h" className="sr-only">임장노트<\/h2>\s*<HomeInstall \/>/);
  assert.match(page, /<NoteStartSearch \/>/);
  /* [1218 · 1] 소유자 승인 — 장식용 "쓰는 순서" 세 걸음(누를 수 없음)은 걷었다. 카드는 검색 · 단추 한 덩이 */
  assert.doesNotMatch(page, /HOME_NOTE_STEPS/);
  assert.doesNotMatch(page, /aria-label="쓰는 순서"/);
  assert.match(readFileSync("app/components/home/NoteStartSearch.tsx", "utf8"), /const dark = tone === "dark";/);
});

test("[1216] 메인 임장노트 = 정사각 썸네일(자르지 않음) · 폰 3열 · PC 6칸", () => {
  const page = readFileSync("app/page.tsx", "utf8");
  /* [1231] 소유자 "자동 슬라이드" — 격자 → 자동 슬라이드 한 줄(폰 3장 남짓 · PC 150px 칸) */
  /* [1249] owner-approved — 디자인 4: PC 는 격자 5열 한 줄(홈 노트는 최대 6편 — 여섯째는 PC 에서 숨김, 폰 넘김엔 전부) */
  assert.match(page, /<AutoSlide label="공개 임장노트" desktopGrid className="\[&>li\]:w-\[31%\] md:grid-cols-5 md:\[&>li:nth-child\(n\+6\)\]:hidden">/);
  /* [1235] 썸네일 모서리 rounded-2xl(카드와 같은 꼴) — 공용 규칙 HOME_THUMB */
  assert.match(page, /<span className=\{HOME_THUMB\} aria-hidden="true">/);
  /* [1252 · 1] 틀은 4:5(Lab 지도 카드 꼴) */
  assert.match(read("app/components/home/home-rhythm.ts"), /HOME_THUMB = "relative block aspect-\[4\/5\] w-full overflow-hidden rounded-2xl bg-divider"/);
  assert.match(page, /alt=\{`\$\{n\.title\} 노트 커버`\}/);
  assert.doesNotMatch(page, /aspect-\[4\/3\]/);
});

test("[1216] 홈 화면에 추가 — 크롬 설치 창 · 아이폰 사파리 안내 · 인앱은 '사파리 · 크롬에서 열기' · 앱 실행 중이면 없음", async () => {
  const { isInAppBrowserUa, isIosSafariUa } = await import("../../lib/client/pwa-install-prompt");
  assert.equal(isInAppBrowserUa("Mozilla/5.0 (iPhone) AppleWebKit Safari KAKAOTALK 10.0"), true);
  assert.equal(isInAppBrowserUa("Mozilla/5.0 (iPhone) AppleWebKit Safari NAVER(inapp; search)"), true);
  assert.equal(isInAppBrowserUa("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit Version/18.0 Mobile Safari/604.1"), false);
  assert.equal(isIosSafariUa("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit Version/18.0 Mobile Safari/604.1"), true);
  const c = readFileSync("app/components/home/HomeInstall.tsx", "utf8");
  assert.match(c, /const mode: Mode = !env \|\| env\.standalone \? "none" : promptReady \? "prompt" : env\.ios \? "ios" : env\.inapp \? "inapp" : "none";/);
  assert.match(c, /requestIosInstallHint\(\);/);
  assert.match(c, /이 앱에서는 안 됨 · 사파리 · 크롬에서 열기/);
  assert.match(readFileSync("app/page.tsx", "utf8"), /<HomeInstall \/>/);
});
