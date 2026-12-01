/* [1218 · 43–49] 공용 셸 간결화 — 탭바 기록 칸 · 전체 메뉴 순서 · 404 · 쿠키 한 줄 · 로딩 골격 · 오프라인 한 줄 · 글자 크게. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { NAV, MENU_ORDER, menuOrder } from "../../app/components/nav-data";
import { FONT_LG_ATTR, FONT_LG_KEY, FONT_LG_SCRIPT, isFontLarge, setFontLarge } from "../../app/components/font-size-pref";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");

/* 작은 가짜 문서 · 저장소 */
function fakeDoc() {
  const attrs = new Map<string, string>();
  const documentElement = {
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
    getAttribute: (k: string) => (attrs.has(k) ? attrs.get(k)! : null),
  };
  return { attrs, doc: { documentElement } as unknown as Document };
}
function fakeStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    store: {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    } as unknown as Storage,
  };
}

test("43 탭바 — 기록 칸은 다른 탭과 같은 한 모양(20px 아이콘 · square-plus) · 네이비 알약 없음 · 라벨 text-primary", () => {
  const t = strip(read("app/components/TabBar.tsx"));
  assert.doesNotMatch(t, /tabbar-write/);
  assert.match(t, /\{ label: "기록", icon: "square-plus", href: "\/notes\/new", center: true \}/);
  /* [1230] owner-approved: 탭바 기록 · 현재 탭 강조색 파랑(text-primary) → 잉크(text-ink) — 머리 메뉴(1229 · E13)와 같은 테마 */
  assert.match(t, /isActive\(tab\) \|\| tab\.center \? "text-ink" : "text-text-2"/);
  assert.equal((t.match(/<Icon name=\{tab\.icon\} size=\{20\} \/>/g) ?? []).length, 1, "아이콘 칸 하나(다섯 탭 공용)");
  assert.match(read("app/components/Icon.tsx"), /"square-plus":/);
});

test("44 전체 메뉴 — 묶음 순서 임장노트 · 지도 · 동네 · 도구 · (뉴스 · 요금제) · NAV(PC 머리 메뉴)는 그대로", () => {
  /* [1230] owner-approved: 뉴스(가장 많이 읽힘)를 도구 앞으로 — PC 머리 메뉴(NAV)와 같은 순서 */
  assert.deepEqual([...MENU_ORDER], ["임장노트", "지도·분석", "동네", "뉴스", "도구"]);
  assert.deepEqual(menuOrder(NAV).map((g) => g.label), ["임장노트", "지도·분석", "동네", "뉴스", "도구", "요금제"]);
  assert.deepEqual(NAV.map((g) => g.label), ["임장노트", "지도·분석", "동네", "뉴스", "도구", "요금제"], "NAV 순서 그대로");
  /* 표에 없는 항목은 원래 순서 · 같은 객체 */
  assert.deepEqual(menuOrder([{ label: "b" }, { label: "도구" }, { label: "a" }]).map((x) => x.label), ["도구", "b", "a"]);
  const m = strip(read("app/components/MobileMenu.tsx"));
  assert.match(m, /const MENU_NAV = menuOrder\(NAV\);/);
  assert.match(m, /\{MENU_NAV\.map\(\(item\) => \(/);
  assert.doesNotMatch(m, /\{NAV\.map\(/);
  /* 마이 = 내 계정 · 지원 묶음은 그대로 */
  assert.match(m, /내 계정 · 지원/);
});

test("45 404 — 검색 폼 + 홈으로만(지도 열기 · 칩 다섯 없음)", () => {
  const b = strip(read("app/components/NotFoundBody.tsx"));
  assert.match(b, /<form\s+action="\/search"\s+method="get"/);
  assert.match(b, /href="\/"/);
  assert.equal((b.match(/<Link\b/g) ?? []).length, 1, "링크는 홈으로 하나");
  for (const gone of ["지도 열기", "POPULAR_PATHS", "단지 찾기", "지역 실거래", "뉴스룸", "동네이야기", "공개 임장노트"]) {
    assert.ok(!b.includes(gone), gone);
  }
  assert.equal((b.match(/btn-primary/g) ?? []).length, 1, "채움 파랑은 검색 하나");
});

test("46 쿠키 배너 — 폰 한 줄(nowrap · 말줄임) · 두 선택 · 방침 링크 · 램프 글자(임의 px 없음)", () => {
  const c = strip(read("components/consent/cookie-consent-banner.tsx"));
  assert.match(c, /max-md:truncate max-md:whitespace-nowrap/);
  assert.match(c, /분석 쿠키 <b>동의 시에만<\/b> ·/);
  assert.match(c, /href="\/legal\/privacy"/);
  assert.match(c, /aria-label="필수만 허용"/);
  assert.match(c, />\s*필수만\s*</);
  assert.match(c, />\s*모두 허용\s*</);
  assert.match(c, /onClick=\{\(\) => decide\(false\)\}/);
  assert.match(c, /onClick=\{\(\) => decide\(true\)\}/);
  assert.doesNotMatch(c, /text-\[\d+px\]|rounded-\[\d+px\]/);
});

test("47 로딩 골격 — 서버 컴포넌트(JS 없음) · 마이는 실제 화면처럼 세 칸 띠 · 공개 ISR(홈 · 노트 목록)은 골격 없음([1093])", () => {
  for (const f of ["app/map/loading.tsx", "app/notes/new/loading.tsx", "app/my/(index)/loading.tsx"]) {
    const s = read(f);
    assert.doesNotMatch(s, /"use client"|useState|useEffect/, f);
  }
  const my = strip(read("app/my/(index)/loading.tsx"));
  assert.match(my, /grid grid-cols-3 overflow-hidden rounded-xl bg-surface\/70/);
  assert.match(my, /Array\.from\(\{ length: 3 \}\)/);
  assert.match(my, /max-md:gap-3/);
  assert.doesNotMatch(my, /grid-cols-5/);
  /* 공개 ISR 화면에 loading 경계를 두면 본문이 숨은 조각으로 저장된다(review-1093) — 홈 · 노트 목록은 만들지 않는다 */
  assert.equal(existsSync("app/loading.tsx"), false);
  assert.equal(existsSync("app/notes/(index)/loading.tsx"), false);
  assert.equal(existsSync("app/notes/loading.tsx"), false);
});

test("48 오프라인 — 전역 띠 하나(새로 만들지 않음) · 한 줄 문구 · online/offline 이벤트", () => {
  const o = strip(read("app/components/OfflineBanner.tsx"));
  assert.match(o, /"오프라인 · 쓰는 노트는 이 기기에 저장"/);
  assert.match(o, /whitespace-nowrap/);
  assert.match(o, /min-w-0 truncate/);
  assert.match(o, /window\.addEventListener\("offline", goOffline\)/);
  assert.match(o, /window\.addEventListener\("online", goOnline\)/);
  assert.match(o, /if \(!navigator\.onLine\) setPhase\("offline"\)/);
  assert.match(read("app/layout.tsx"), /<OfflineBanner \/>/);
  /* 노트 쓰기는 정말 이 기기에 저장한다 — 문구가 거짓이 아니게 */
  assert.match(read("app/notes/new/NoteForm.tsx"), /localStorage/);
});

test("49 글자 크게 — 그리기 전 스크립트 · 토글 · CSS 토큰 ×1.12", () => {
  assert.equal(FONT_LG_KEY, "nz_font_lg");
  assert.equal(FONT_LG_ATTR, "data-font");
  /* 스크립트를 실제로 돌려 본다 */
  const run = (stored: Record<string, string> | null) => {
    const { attrs, doc } = fakeDoc();
    const ls = stored ? fakeStore(stored).store : { getItem: () => { throw new Error("blocked"); } };
    new Function("document", "localStorage", FONT_LG_SCRIPT)(doc, ls);
    return attrs.get("data-font");
  };
  assert.equal(run({ nz_font_lg: "1" }), "lg");
  assert.equal(run({}), undefined);
  assert.equal(run({ nz_font_lg: "0" }), undefined);
  assert.equal(run(null), undefined, "저장소가 막혀도 터지지 않는다");

  const { doc } = fakeDoc();
  const { m, store } = fakeStore();
  setFontLarge(true, doc, store);
  assert.equal(isFontLarge(doc), true);
  assert.equal(m.get("nz_font_lg"), "1");
  setFontLarge(false, doc, store);
  assert.equal(isFontLarge(doc), false);
  assert.equal(m.has("nz_font_lg"), false);
  setFontLarge(true, doc, null);
  assert.equal(isFontLarge(doc), true, "저장 못 해도 이번 화면은 바뀐다");

  const layout = read("app/layout.tsx");
  assert.match(layout, /import \{ FONT_LG_SCRIPT \} from "\.\/components\/font-size-pref";/);
  assert.match(layout, /<script dangerouslySetInnerHTML=\{\{ __html: FONT_LG_SCRIPT \}\} \/>/);
  const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
  assert.ok(head.includes("FONT_LG_SCRIPT"), "head 안(그리기 전)");

  const menu = strip(read("app/components/MobileMenu.tsx"));
  assert.match(menu, /<ThemeToggle \/>\s*<FontSizeToggle \/>/);
  const toggle = strip(read("app/components/FontSizeToggle.tsx"));
  assert.match(toggle, /role="switch"/);
  assert.match(toggle, /aria-checked=\{on\}/);
  assert.match(toggle, /글자 크게/);

  const css = read("app/globals.css");
  const tail = css.slice(css.indexOf("[1218 · 49]"));
  assert.ok(css.indexOf("[1218 · 49]") > css.indexOf("[1213 · 시안 F — 숫자 카드]"), "토큰 정의 뒤(이긴다)");
  assert.ok(css.lastIndexOf("--fs-body:") > css.indexOf("[1218 · 49]"), "--fs-body 의 마지막 정의는 이 블록");
  for (const [tok, px] of [["display", 22], ["title", 19], ["section", 17], ["body", 15], ["sub", 13], ["caption", 12]] as const) {
    assert.match(tail, new RegExp(`--fs-${tok}: calc\\(${px}px \\* 1\\.12\\);`), tok);
  }
  assert.doesNotMatch(tail, /^html\[data-font="lg"\] \{[^}]*font-size:/m, "html font-size 는 그대로(간격 rem 이 같이 커지지 않게)");
});
