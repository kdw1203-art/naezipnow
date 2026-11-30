/* [1219 · 43–50] 전역 동작 — 탭 다시 누르면 맨 위로 · 기록 길게 누르면 마지막 단지로 쓰기 · 당겨서 새로고침(설치 앱) ·
   오류 화면 한 번 자동 재시도 · 토스트 2초 · 포커스 링 한 벌 · 손끝 진동 · 한 손 모드. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  QUICK_NOTE_BASE,
  QUICK_NOTE_CARRY_KEY,
  QUICK_NOTE_HOLD_MS,
  QUICK_NOTE_MAX_AGE_MS,
  QUICK_NOTE_RECENT_KEY,
  isPlainClick,
  isSameTabPath,
  quickNoteHref,
} from "../../lib/client/tab-gestures";
import { CARRY_OVER_KEY, CARRY_OVER_MAX_AGE_MS } from "../../lib/notes/form-steps";
import { RECENT_KEY } from "../../lib/recent-complexes/storage";
import { tapHaptic } from "../../lib/client/haptics";
import { REACH_ATTR, REACH_KEY, REACH_SCRIPT, isReachMode, setReachMode } from "../../lib/client/reach-mode";
import {
  AUTO_RETRY_DELAY_MS,
  AUTO_RETRY_KEY_PREFIX,
  AUTO_RETRY_WINDOW_MS,
  claimAutoRetry,
} from "../../lib/client/auto-retry";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");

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

test("43 지금 탭을 다시 누르면 이동 대신 맨 위로 — 같은 주소만 · 하위 화면은 탭 첫 화면으로 · 새 탭 열기는 그대로", () => {
  assert.equal(isSameTabPath("/notes", "/notes"), true);
  assert.equal(isSameTabPath("/notes", "/notes/"), true);
  assert.equal(isSameTabPath("/", "/"), true);
  assert.equal(isSameTabPath("/notes", "/notes/abc"), false);
  assert.equal(isSameTabPath("/my", null), false);
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  assert.equal(isPlainClick(plain), true);
  assert.equal(isPlainClick({ ...plain, metaKey: true }), false);
  assert.equal(isPlainClick({ ...plain, button: 1 }), false);

  const t = strip(read("app/components/TabBar.tsx"));
  assert.match(t, /if \(isSameTabPath\(tab\.href, pathname\) && isPlainClick\(e\)\) \{\s*e\.preventDefault\(\);\s*scrollToTop\(\);/);
  assert.match(t, /onClick=\{onTabClick\(tab\)\}/);
  /* [1219 · 번들] 탭바가 첫 로드에 들고 가는 작은 판정은 tab-tap(길게 누르기 몸통 tab-gestures 는 누른 순간에만) */
  const g = strip(read("lib/client/tab-tap.ts"));
  assert.match(g, /behavior: reduced \? "auto" : "smooth"/, "움직임 줄이기면 바로");
  assert.match(t, /from "@\/lib\/client\/tab-tap"/);
  assert.doesNotMatch(t, /from "@\/lib\/client\/tab-gestures"/, "길게 누르기 몸통을 정적으로 가져오지 않는다");
});

test("44 기록 길게(500ms) — 마지막 단지(노트 이어받기 · 최근 본 단지 중 최신)로 쓰기 · 이 링크만 길게 누르기 메뉴 막음", () => {
  assert.equal(QUICK_NOTE_HOLD_MS, 500);
  assert.equal(QUICK_NOTE_CARRY_KEY, CARRY_OVER_KEY, "NoteForm 이어받기 키와 같다");
  assert.equal(QUICK_NOTE_RECENT_KEY, RECENT_KEY, "최근 본 단지 키와 같다");
  assert.equal(QUICK_NOTE_MAX_AGE_MS, CARRY_OVER_MAX_AGE_MS);
  const now = 1_800_000_000_000;
  const carry = JSON.stringify({ aptName: "래미안 A", region: "서울 강남구", complexId: "c1", lat: 1, lng: 2, savedAt: now - 1000 });
  const recent = JSON.stringify([{ id: "c2", name: "자이 B", region: "서울 서초구", at: now - 500 }]);
  assert.equal(quickNoteHref(null, null, now), QUICK_NOTE_BASE);
  assert.equal(quickNoteHref("깨짐", "[]", now), QUICK_NOTE_BASE);
  assert.equal(
    quickNoteHref(carry, null, now),
    "/notes/new?" + new URLSearchParams({ apt: "래미안 A", region: "서울 강남구", complexId: "c1" }).toString(),
  );
  /* 더 최근 것 */
  assert.equal(
    quickNoteHref(carry, recent, now),
    "/notes/new?" + new URLSearchParams({ apt: "자이 B", region: "서울 서초구", complexId: "c2" }).toString(),
  );
  /* 오래된 · 미래 시각은 믿지 않는다 */
  const old = JSON.stringify({ aptName: "X", region: "Y", savedAt: now - QUICK_NOTE_MAX_AGE_MS - 1 });
  assert.equal(quickNoteHref(old, null, now), QUICK_NOTE_BASE);
  const future = JSON.stringify([{ id: "c3", name: "Z", at: now + 10 }]);
  assert.equal(quickNoteHref(null, future, now), QUICK_NOTE_BASE);
  /* 지역 없는 최근 단지 — region 생략 */
  const noRegion = JSON.stringify([{ id: "c4", name: "W", at: now }]);
  assert.equal(quickNoteHref(null, noRegion, now), "/notes/new?apt=W&complexId=c4");

  const t = strip(read("app/components/TabBar.tsx"));
  assert.match(t, /\{\.\.\.\(tab\.center \? quickNote : null\)\}/, "기록 칸에만");
  assert.match(t, /onContextMenu: \(e: ReactMouseEvent\) => e\.preventDefault\(\)/);
  assert.match(t, /WebkitTouchCallout: "none"/);
  assert.match(t, /router\.push\(g\.readQuickNoteHref\(\)\)/);
  /* 길게 눌러 이동했으면 뒤따르는 click 은 삼킨다 */
  assert.match(t, /if \(tab\.center && hold\.current\.fired\) \{\s*hold\.current\.fired = false;\s*e\.preventDefault\(\);/);
  /* 탭바 번들에 노트 폼 모듈을 싣지 않는다 */
  assert.doesNotMatch(read("lib/client/tab-gestures.ts"), /from "@\/lib\/notes|from "\.\.\/notes/);
});

test("45 당겨서 새로고침 — 설치 앱(standalone)에서만 · 지도 제외 · passive 리스너 · router.refresh", () => {
  const p = read("app/components/motion/PullToRefresh.tsx");
  assert.match(p, /display-mode: standalone/);
  assert.match(p, /const PTR_DISABLED_PATHS = \["\/map"\];/);
  assert.match(p, /router\.refresh\(\);/);
  assert.match(p, /addEventListener\("touchstart", onStart, \{ passive: true \}\)/);
  assert.match(read("lib/client/shell-gates.ts"), /pullToRefresh: env\.standalone,/);
});

test("46 오류 화면 — 단추 하나 '다시 시도' · 1.5초 뒤 한 번만 자동 재시도(같은 주소 2분에 한 번)", () => {
  assert.equal(AUTO_RETRY_DELAY_MS, 1500);
  assert.equal(AUTO_RETRY_WINDOW_MS, 120_000);
  const mem = new Map<string, number>();
  const { store, m } = fakeStore();
  assert.equal(claimAutoRetry("/a", 10_000_000, store, mem), true);
  assert.equal(m.get(AUTO_RETRY_KEY_PREFIX + "/a"), "10000000");
  assert.equal(claimAutoRetry("/a", 10_000_500, store, mem), false, "두 번째는 안 한다(고리 막기)");
  assert.equal(claimAutoRetry("/b", 10_000_500, store, mem), true, "다른 주소는 따로");
  assert.equal(claimAutoRetry("/a", 10_000_000 + AUTO_RETRY_WINDOW_MS, store, mem), true, "2분 뒤엔 다시");
  /* 저장소가 막혀도 모듈 기억으로 한 번 */
  const mem2 = new Map<string, number>();
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(claimAutoRetry("/c", 5_000_000, broken, mem2), true);
  assert.equal(claimAutoRetry("/c", 5_000_001, broken, mem2), false);
  assert.equal(claimAutoRetry("/d", 5_000_000, null, mem2), true);
  assert.equal(claimAutoRetry("/d", 5_000_001, null, mem2), false);

  const hook = strip(read("lib/client/auto-retry.ts"));
  assert.match(hook, /if \(!isChunkLoadFailure\(error\?\.message, error\?\.name\)\)/, "청크 실패는 새로고침 쪽이 맡는다");
  assert.match(hook, /fns\.current\.refresh\?\.\(\);\s*fns\.current\.reset\(\);/);

  const root = strip(read("app/error.tsx"));
  assert.match(root, /const retrying = useAutoRetryOnce\(error, reset, \(\) => router\.refresh\(\)\);/);
  assert.match(root, /retryLabel="다시 시도"/);
  const area = strip(read("app/components/AreaError.tsx"));
  assert.match(area, /const retrying = useAutoRetryOnce\(error, reset, \(\) => router\.refresh\(\)\);/);
  assert.match(area, /retryLabel="다시 시도"/);
  const glob = strip(read("app/global-error.tsx"));
  assert.match(glob, /const retrying = useAutoRetryOnce\(error, reset\);/);
  assert.equal((glob.match(/onClick=\{reset\}/g) ?? []).length, 1, "단추 하나");
  /* 구역 오류 화면은 모두 AreaError 몸체를 쓴다 */
  for (const dir of ["map", "my", "notes", "analysis", "payment", "subscription", "quiz", "rent/[region]", "u/[handle]"]) {
    assert.match(read(`app/${dir}/error.tsx`), /AreaError/, dir);
  }
});

test("47 토스트 — 탭바 바로 위 한 자리 · 글자만은 2초 · 단추 있는 토스트는 5초 그대로", () => {
  const s = strip(read("app/components/toast/ToastProvider.tsx"));
  assert.match(s, /const HOLD_MS = 2000;/);
  assert.match(s, /const HOLD_WITH_ACTION_MS = 5000;/);
  assert.match(s, /bottom: "var\(--nz-toast-bottom, calc\(var\(--nz-tabbar-offset, 68px\) \+ 20px\)\)"/);
  assert.match(read("app/globals.css"), /--nz-toast-bottom: calc\(var\(--nz-tabbar-offset\) \+ 20px\);/);
});

test("48 포커스 링 한 벌 — base 레이어 · :where() 특이성 0 · 2px 주 색 · 2px 띄움", () => {
  const css = read("app/behaviors-1219.css");
  assert.match(css, /@layer base \{\s*:where\([^)]*\):where\(:focus-visible\) \{\s*outline: 2px solid var\(--primary\);\s*outline-offset: 2px;/);
  const layout = read("app/layout.tsx");
  assert.ok(layout.indexOf('import "./globals.css";') < layout.indexOf('import "./behaviors-1219.css";'), "globals 다음에");
});

test("49 손끝 진동 — 진동 지원 · 움직임 줄이기 아님일 때만 · ActionButton haptic(기본 끔)", () => {
  const calls: number[] = [];
  const nav = { vibrate: (ms: number) => (calls.push(ms), true) };
  const no = () => ({ matches: false });
  const yes = () => ({ matches: true });
  assert.equal(tapHaptic(10, { navigator: nav, matchMedia: no }), true);
  assert.deepEqual(calls, [10]);
  assert.equal(tapHaptic(10, { navigator: nav, matchMedia: yes }), false, "움직임 줄이기");
  assert.equal(tapHaptic(10, { navigator: {}, matchMedia: no }), false, "진동 없음(iOS)");
  assert.equal(tapHaptic(10, { navigator: undefined, matchMedia: no }), false);
  assert.equal(
    tapHaptic(10, {
      navigator: {
        vibrate: () => {
          throw new Error("x");
        },
      },
      matchMedia: no,
    }),
    false,
  );
  assert.deepEqual(calls, [10]);
  const b = strip(read("app/components/ui/ActionButton.tsx"));
  assert.match(b, /haptic = false,/);
  assert.match(b, /haptic\s*\?\s*\(e\) => \{[\s\S]{0,200}import\("@\/lib\/client\/haptics"\)\.then\(\(m\) => m\.tapHaptic\(\)\)[\s\S]{0,60}onClick\?\.\(e\);/);
});

test("50 한 손 모드 — 전체 메뉴 스위치 · html[data-reach] · 그리기 전 스크립트 · 폰에서만 머리줄 내림 · 두 번 탭 손짓 없음", () => {
  assert.equal(REACH_KEY, "nz_reach");
  assert.equal(REACH_ATTR, "data-reach");
  const { attrs, doc } = fakeDoc();
  const { m, store } = fakeStore();
  setReachMode(true, doc, store);
  assert.equal(attrs.get("data-reach"), "1");
  assert.equal(m.get("nz_reach"), "1");
  assert.equal(isReachMode(doc), true);
  setReachMode(false, doc, store);
  assert.equal(attrs.has("data-reach"), false);
  assert.equal(m.has("nz_reach"), false);
  setReachMode(true, doc, null);
  assert.equal(isReachMode(doc), true, "저장 불가여도 이번 화면은 바뀐다");

  /* 그리기 전 스크립트 실행 */
  const run = (stored: string | null) => {
    const { attrs: a, doc: d } = fakeDoc();
    const g = globalThis as Record<string, unknown>;
    const prev = { localStorage: g.localStorage, document: g.document };
    g.localStorage = { getItem: () => stored };
    g.document = d;
    try {
      new Function(REACH_SCRIPT)();
    } finally {
      g.localStorage = prev.localStorage;
      g.document = prev.document;
    }
    return a.get("data-reach") ?? null;
  };
  assert.equal(run("1"), "1");
  assert.equal(run(null), null);

  const layout = read("app/layout.tsx");
  assert.match(layout, /import \{ REACH_SCRIPT \} from "@\/lib\/client\/reach-mode";/);
  assert.match(layout, /<script dangerouslySetInnerHTML=\{\{ __html: REACH_SCRIPT \}\} \/>/);
  const menu = strip(read("app/components/MobileMenu.tsx"));
  assert.match(menu, /<FontSizeToggle \/>\s*<ReachToggle \/>/, "글자 크게 옆");
  /* [1219 · 번들] 스위치 몸통은 따로 받는 조각(app/components/ReachToggle) — 메뉴에는 지연 선언만 */
  assert.match(menu, /const ReachToggle = nextDynamic\(\(\) => import\("\.\/ReachToggle"\)/);
  const rt = strip(read("app/components/ReachToggle.tsx"));
  assert.match(rt, /한 손 모드/);
  assert.match(rt, /role="switch"/);
  const css = read("app/behaviors-1219.css");
  assert.match(css, /@media \(max-width: 767px\) \{\s*html\[data-reach="1"\] \.site-header \{\s*transform: translateY\(28vh\);/);
  /* 전역 두 번 탭 손짓은 두지 않는다(화면 확대와 겹침) */
  for (const f of ["app/components/TabBar.tsx", "app/components/MobileMenu.tsx", "lib/client/reach-mode.ts", "app/layout.tsx"]) {
    assert.doesNotMatch(strip(read(f)), /dblclick|onDoubleClick/, f);
  }
});
