/* [1253 · G] 마무리 묶음 — 죽은 광고 칸 접기가 보이는 글을 밀지 않게(G1) · 리포트 달력 낭독 이름(G2) · 푸터 누름 면(G3) ·
   40px 썸네일 변환본(G4) · 데이터 출처 수치 갱신 문구(G5) · 정비사업 크론 뒤 전국 목록 다시 그리기(G6). */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import {
  AD_ATTACH_WAIT_MAX_MS,
  AD_BLOCKED_AFTER_MS,
  AD_WATCH_TICK_MS,
  COLLAPSE_BELOW_MARGIN,
  SCROLL_SETTLE_MS,
  SETTLED_BELOW_MARGIN_PX,
  collapseIsSafe,
  collapseWhenSafe,
  holdBoxHeight,
  watchAdFill,
} from "../../lib/ads/push-when-visible.ts";
import { srcSetWidthsFor } from "../../lib/images/srcset.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

/* ── G1 · 브라우저 흉내(창 · 교차 관찰자) ── */
type Rect = { top: number; bottom: number; height: number };
type Entry = { isIntersecting: boolean; boundingClientRect: Rect; rootBounds: { bottom: number } | null };
class FakeIO {
  static made: FakeIO[] = [];
  observed: unknown[] = [];
  disconnected = false;
  cb: (entries: Entry[]) => void;
  opts?: { rootMargin?: string };
  constructor(cb: (entries: Entry[]) => void, opts?: { rootMargin?: string }) {
    this.cb = cb;
    this.opts = opts;
    FakeIO.made.push(this);
  }
  observe(el: unknown) {
    this.observed.push(el);
  }
  disconnect() {
    this.disconnected = true;
  }
  fire(e: Entry) {
    this.cb([e]);
  }
}
const g = globalThis as Record<string, unknown>;
function withBrowser(opts: { io?: boolean }, fn: () => void) {
  const saved = { window: g.window, IntersectionObserver: g.IntersectionObserver };
  FakeIO.made = [];
  g.window = { innerHeight: 800 };
  g.IntersectionObserver = opts.io === false ? undefined : FakeIO;
  try {
    fn();
  } finally {
    g.window = saved.window;
    g.IntersectionObserver = saved.IntersectionObserver;
  }
}
const boxAt = (top: number, height = 286) =>
  ({ style: {} as Record<string, string>, getBoundingClientRect: () => ({ top, bottom: top + height, height }) }) as unknown as HTMLElement;

test("G1 · collapseIsSafe — 높이 0 · 화면 아래 바깥(여유 1/4 화면)만 안전 · 화면 안 · 걸침 · 화면 위 바깥은 기다린다", () => {
  const edge = 800 * (1 + COLLAPSE_BELOW_MARGIN); // 1000
  assert.equal(COLLAPSE_BELOW_MARGIN, 0.25);
  assert.equal(collapseIsSafe({ top: 0, height: 0 }, edge), true, "그려지지 않은 칸");
  assert.equal(collapseIsSafe({ top: 1000, height: 286 }, edge), true, "아래 바깥");
  assert.equal(collapseIsSafe({ top: 900, height: 286 }, edge), false, "화면 바로 아래 — 넘기는 중이면 들어온다");
  assert.equal(collapseIsSafe({ top: 500, height: 286 }, edge), false, "화면 안");
  assert.equal(collapseIsSafe({ top: -400, height: 520 }, edge), false, "걸쳐 있음");
  assert.equal(collapseIsSafe({ top: -400, height: 286 }, edge), false, "위 바깥 — 치우면 보던 글이 올라간다");
});

test("G1 · holdBoxHeight — 자리 잡은 높이를 min-height 로 세운다(0 이면 그대로)", () => {
  const b = boxAt(0, 285.5);
  holdBoxHeight(b);
  assert.equal(b.style.minHeight, "285.5px");
  const z = boxAt(0, 0);
  holdBoxHeight(z);
  assert.equal(z.style.minHeight, undefined);
  holdBoxHeight(null);
});

test("G1 · collapseWhenSafe — 화면 아래 바깥이면 바로 · 화면 안이면 아래 바깥으로 나갈 때 한 번", () => {
  withBrowser({}, () => {
    let n = 0;
    collapseWhenSafe(boxAt(2400), () => n++);
    assert.equal(n, 1, "첫 화면 아래 멀리(홈 맨 아래) — 예전처럼 바로 접는다");
    assert.equal(FakeIO.made.length, 0);

    let m = 0;
    collapseWhenSafe(boxAt(500), () => m++);
    assert.equal(m, 0, "화면 안 — 붙잡는다");
    const io = FakeIO.made[0];
    assert.ok(io);
    assert.equal(io.opts?.rootMargin, "0px 0px 25% 0px");
    io.fire({ isIntersecting: true, boundingClientRect: { top: 300, bottom: 586, height: 286 }, rootBounds: { bottom: 1000 } });
    io.fire({ isIntersecting: false, boundingClientRect: { top: -500, bottom: -214, height: 286 }, rootBounds: { bottom: 1000 } });
    assert.equal(m, 0, "위로 지나감 — 아직");
    io.fire({ isIntersecting: false, boundingClientRect: { top: 1010, bottom: 1296, height: 286 }, rootBounds: { bottom: 1000 } });
    assert.equal(m, 1, "아래 바깥으로 나감 — 접는다");
    assert.equal(io.disconnected, true);
    io.fire({ isIntersecting: false, boundingClientRect: { top: 1200, bottom: 1486, height: 286 }, rootBounds: { bottom: 1000 } });
    assert.equal(m, 1, "한 번만");
  });
});

test("G1 · collapseWhenSafe — 화면 위 바깥은 기다림 · 그려지지 않은 칸은 바로 · 관찰자가 없으면 붙잡은 채 · 정리하면 안 접는다", () => {
  withBrowser({}, () => {
    let n = 0;
    collapseWhenSafe(boxAt(-600), () => n++);
    assert.equal(n, 0, "지나친 칸 — 치우면 보던 글이 올라간다");
    collapseWhenSafe(boxAt(0, 0), () => n++);
    assert.equal(n, 1, "높이 0(숨긴 칸)");
  });
  withBrowser({ io: false }, () => {
    let n = 0;
    const stop = collapseWhenSafe(boxAt(400), () => n++);
    stop();
    assert.equal(n, 0, "밀림보다 빈칸");
  });
  withBrowser({}, () => {
    let n = 0;
    const stop = collapseWhenSafe(boxAt(400), () => n++);
    stop();
    const io = FakeIO.made[0];
    assert.equal(io.disconnected, true);
    io.fire({ isIntersecting: false, boundingClientRect: { top: 1200, bottom: 1486, height: 286 }, rootBounds: { bottom: 1000 } });
    assert.equal(n, 0, "떠난 부품은 안 건드린다");
  });
});

test("G1 · 광고 부품 둘 — 높이 붙잡기 · 죽으면 <ins> 를 바로 빼고(push 멈춤) 칸은 안전할 때 치운다 · 판정 시간은 그대로", () => {
  for (const f of ["app/components/ads/AdZoneUnit.tsx", "app/components/ads/AdSenseUnit.tsx"]) {
    const s = strip(read(f));
    assert.match(s, /import \{ collapseWhenSafe, holdBoxHeight, pushAdOnce, watchAdFill, whenBoxVisible \} from "@\/lib\/ads\/push-when-visible";/, f);
    assert.match(
      s,
      /const box = boxRef\.current;\s*holdBoxHeight\(box\);\s*let stopCollapse = \(\) => \{\};\s*const stopWatch = watchAdFill\(box, \(\) => \{\s*setDead\(true\);\s*(?:if \(shape === "vertical"\) setGone\(true\);\s*else )?stopCollapse = collapseWhenSafe\(box, \(\) => setGone\(true\)\);\s*\}\);\s*return \(\) => \{\s*stopWatch\(\);\s*stopCollapse\(\);\s*\};/,
      f,
    );
    assert.match(s, /if \(!show \|\| gone\) return null;/, f);
    assert.doesNotMatch(s, /if \(!show \|\| dead\) return null;/, `${f} — 죽은 칸을 그 자리에서 치우지 않는다`);
    assert.match(s, /\{boxVisible && !dead && \(\s*<ins/, f);
  }
  /* 좌우 세로 띠는 본문 흐름 밖(absolute) — 예전처럼 바로 치운다(본문 칸만 화면 밖까지 기다린다) */
  assert.match(strip(read("app/components/ads/AdZoneUnit.tsx")), /if \(shape === "vertical"\) setGone\(true\);\s*else stopCollapse = collapseWhenSafe/);
  assert.match(strip(read("app/components/ads/AdZoneUnit.tsx")), /\}, \[show, boxVisible, shape\]\);/);
  /* [1253 · 후속] 죽은 칸 판정 시계는 스크립트가 붙은 뒤부터(아래 동작 테스트) — 기본값은 문서의 스크립트 태그 · push 시점은 손대지 않았다 */
  const h = strip(read("lib/ads/push-when-visible.ts"));
  assert.match(
    h,
    /export function watchAdFill\(\s*box: HTMLElement \| null,\s*onDead: \(\) => void,\s*ms = 8000,\s*attached: \(\) => boolean = adScriptAttached,\s*now: \(\) => number = Date\.now,\s*\): \(\) => void \{/,
  );
  assert.match(h, /import \{ ADSENSE_SCRIPT_ID \} from "\.\/adsense-boot";/);
  assert.match(h, /return typeof document === "undefined" \|\| document\.getElementById\(ADSENSE_SCRIPT_ID\) !== null;/);
  assert.match(h, /if \(queue \|\| adsReady\(\)\) \{\s*doPush\(\);/);
});

/* ── [1253 · 후속] 운영 12-08 폰 홈 맨 아래 286px 빈칸 — ① 폰의 이른 "막힘" 판정 ② 짧은 화면에서 끝내 안 접힘 ── */
test("[1253 · 후속] watchAdFill — 시계는 스크립트가 붙은 뒤부터: 폰은 붙기 전 3초가 막힘이 아니다 · 데스크톱은 예전처럼 3초 막힘 · 8초 상한", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const saved = { MO: g.MutationObserver, ads: g.adsbygoogle };
  g.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  try {
    let clock = 0;
    const now = () => clock;
    const advance = (ms: number) => {
      for (let i = 0; i < ms / AD_WATCH_TICK_MS; i++) {
        clock += AD_WATCH_TICK_MS;
        t.mock.timers.tick(AD_WATCH_TICK_MS);
      }
    };
    let status: string | null = null;
    const box = { querySelector: () => ({ getAttribute: () => status }) } as unknown as HTMLElement;
    assert.equal(AD_BLOCKED_AFTER_MS, 3000);

    /* 폰 · 광고 차단기 — 손대지 않은 10초는 판정하지 않고, 스크립트가 붙은 뒤 3초에 막힘 */
    g.adsbygoogle = undefined;
    let attached = false;
    let dead = 0;
    watchAdFill(box, () => dead++, 8000, () => attached, now);
    advance(10_000);
    assert.equal(dead, 0, "붙기 전 10초 — 예전엔 3초에 막힘(광고 없음 · 빈칸)");
    attached = true;
    advance(AD_WATCH_TICK_MS); // 붙은 것을 본 칸
    advance(AD_BLOCKED_AFTER_MS - AD_WATCH_TICK_MS);
    assert.equal(dead, 0, "붙은 뒤 2.5초");
    advance(AD_WATCH_TICK_MS);
    assert.equal(dead, 1, "붙은 뒤 3초 — 돌지 않음 = 막힘");
    advance(10_000);
    assert.equal(dead, 1, "한 번만");

    /* 폰 · 정상 — 첫 스크롤에 붙어 돌고 채워짐 → 죽지 않음 */
    g.adsbygoogle = { loaded: true };
    status = null;
    attached = false;
    let dead2 = 0;
    watchAdFill(box, () => dead2++, 8000, () => attached, now);
    advance(6_000);
    attached = true;
    advance(4_000);
    status = "filled";
    advance(8_000);
    assert.equal(dead2, 0);

    /* 데스크톱 — 처음부터 붙어 있음 · 막힘은 예전처럼 3초 */
    g.adsbygoogle = undefined;
    status = null;
    let dead3 = 0;
    watchAdFill(box, () => dead3++, 8000, () => true, now);
    advance(AD_BLOCKED_AFTER_MS - AD_WATCH_TICK_MS);
    assert.equal(dead3, 0);
    advance(AD_WATCH_TICK_MS);
    assert.equal(dead3, 1);

    /* 돌지만 끝내 상태가 안 적힘 — 붙은 뒤 8초 상한 */
    g.adsbygoogle = { loaded: true };
    let dead4 = 0;
    watchAdFill(box, () => dead4++, 8000, () => true, now);
    advance(7_500);
    assert.equal(dead4, 0);
    advance(500);
    assert.equal(dead4, 1);

    /* 끝내 안 붙는 화면 — 30초 상한 · 정리하면 판정 안 함 */
    let dead5 = 0;
    watchAdFill(box, () => dead5++, 8000, () => false, now);
    advance(AD_ATTACH_WAIT_MAX_MS - AD_WATCH_TICK_MS);
    assert.equal(dead5, 0);
    advance(AD_WATCH_TICK_MS);
    assert.equal(dead5, 1);
    let dead6 = 0;
    const stop = watchAdFill(box, () => dead6++, 8000, () => true, now);
    g.adsbygoogle = undefined;
    stop();
    advance(10_000);
    assert.equal(dead6, 0);
  } finally {
    g.MutationObserver = saved.MO;
    g.adsbygoogle = saved.ads;
  }
});

test("[1253 · 후속] collapseWhenSafe — 스크롤이 멎으면 화면 바로 아래(25% 띠 안)도 치운다 · 넘기는 중 · 화면 안 · 위 바깥은 기다린다", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    innerHeight: 800,
    addEventListener: (type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
  };
  const scroll = () => [...(listeners.get("scroll") ?? [])].forEach((fn) => fn());
  const saved = { window: g.window, IntersectionObserver: g.IntersectionObserver };
  g.window = win;
  g.IntersectionObserver = FakeIO;
  FakeIO.made = [];
  try {
    const movable = (top0: number) => {
      const b = { top: top0, style: {}, getBoundingClientRect: () => ({ top: b.top, bottom: b.top + 286, height: 286 }) };
      return b;
    };
    assert.equal(SETTLED_BELOW_MARGIN_PX, 24);

    /* 폰 홈 — 칸 900(화면 800 바로 아래 · 25% 띠 1000 안) · 손대지 않음 → 멎은 지 160ms 뒤 치운다 */
    let n = 0;
    collapseWhenSafe(movable(900) as unknown as HTMLElement, () => n++);
    assert.equal(n, 0, "25% 띠 안 — 바로는 안 접는다");
    t.mock.timers.tick(SCROLL_SETTLE_MS - 1);
    assert.equal(n, 0);
    t.mock.timers.tick(1);
    assert.equal(n, 1, "멎음 + 화면 바로 아래 바깥 → 접는다(예전엔 끝내 빈칸)");
    assert.equal(listeners.get("scroll")?.size ?? 0, 0, "듣기 해제");
    assert.equal(FakeIO.made[0]?.disconnected, true, "관찰 해제");

    /* 넘기는 중 — 스크롤이 이어지는 동안은 판정하지 않고, 멎은 뒤 위치로 */
    let m = 0;
    const b2 = movable(500);
    collapseWhenSafe(b2 as unknown as HTMLElement, () => m++);
    for (let i = 0; i < 5; i++) {
      t.mock.timers.tick(100);
      scroll();
    }
    assert.equal(m, 0, "화면 안 · 넘기는 중");
    b2.top = 800 + SETTLED_BELOW_MARGIN_PX - 1;
    scroll();
    t.mock.timers.tick(SCROLL_SETTLE_MS);
    assert.equal(m, 0, "화면 바로 아래 여유 안 — 기다린다");
    b2.top = 800 + SETTLED_BELOW_MARGIN_PX;
    scroll();
    t.mock.timers.tick(SCROLL_SETTLE_MS - 1);
    assert.equal(m, 0, "아직 안 멎음");
    t.mock.timers.tick(1);
    assert.equal(m, 1, "멎음 + 아래 바깥");
    scroll();
    t.mock.timers.tick(SCROLL_SETTLE_MS);
    assert.equal(m, 1, "한 번만");

    /* 화면 안 · 위 바깥(보던 글이 올라간다) — 멎어도 그대로 · 정리하면 안 접는다 */
    let k = 0;
    collapseWhenSafe(movable(300) as unknown as HTMLElement, () => k++);
    collapseWhenSafe(movable(-600) as unknown as HTMLElement, () => k++);
    t.mock.timers.tick(SCROLL_SETTLE_MS * 3);
    assert.equal(k, 0);
    let z = 0;
    const b3 = movable(500);
    const stop = collapseWhenSafe(b3 as unknown as HTMLElement, () => z++);
    stop();
    b3.top = 2000;
    scroll();
    t.mock.timers.tick(SCROLL_SETTLE_MS * 2);
    assert.equal(z, 0, "떠난 부품은 안 건드린다");
  } finally {
    g.window = saved.window;
    g.IntersectionObserver = saved.IntersectionObserver;
  }
});

test("G2 · 월간 리포트 달력 칸 — aria-label 대신 보이는 글 + sr-only(해 · 리포트 · 정확한 건수) · 기준 상자 relative", () => {
  const s = strip(read("app/reports/(index)/ReportsYearHeatmap.tsx"));
  const cell = s.slice(s.indexOf("function Cell("), s.indexOf("export function ReportsYearHeatmap("));
  assert.ok(cell.length > 200, "Cell");
  assert.doesNotMatch(cell, /aria-label=/, "보이는 글을 덮는 이름 없음");
  assert.match(cell, /className=\{`press relative flex min-h-\[68px\] flex-col justify-between/);
  assert.match(
    cell,
    /\{c\.regionCount\}곳<\/span>\s*<span className="sr-only">\s*\{" "\}· \{c\.ym\.slice\(0, 4\)\}년 실거래 리포트 · \{c\.txCount\.toLocaleString\("ko-KR"\)\}건\s*<\/span>\s*<\/Link>/,
  );
  /* 빈 달은 그대로 낭독 밖 */
  assert.match(cell, /aria-hidden="true">\s*\{month\}월/);
});

test("[1253 후속] 가로 스크롤 줄 안 sr-only — 칩이 기준 상자(relative)라 스크롤 줄이 자른다(/search 폰 화면 651px 로 벌어짐 회귀)", () => {
  /* sr-only 는 position:absolute — 기준 상자가 가로 스크롤 줄 바깥이면 줄이 자르지 못해, 화면 밖 칩의 sr-only(정적 위치 x≈640)가
     문서 폭을 넓힌다. 폰 크롬은 그 폭에 맞춰 화면을 축소해 그리고 고정 아래 탭 막대가 화면 밖으로 밀렸다(운영 실측 12-08). */
  const scope = strip(read("app/search/SearchScope.tsx"));
  const chips = scope.slice(scope.indexOf("export function RelatedChips("), scope.indexOf("export function areaDetail("));
  assert.ok(chips.length > 300, "RelatedChips");
  const hit = chips.match(/const hit =\s*"([^"]+)"/);
  assert.ok(hit, "칩 클래스");
  assert.ok(hit[1].split(/\s+/).includes("relative"), "칩(링크·버튼)이 sr-only 의 기준 상자");
  assert.match(chips, /<span className="sr-only">곳 · \{r\.q\} 검색<\/span>/);
  assert.match(chips, /className=\{hit\}>\s*\{body\(r\)\}/);
  /* 같은 꼴(가로 레일 안 sr-only)의 다른 칩 — 동네 분류 레일은 이미 relative */
  const town = strip(read("app/town/TownCategoryNav.tsx"));
  assert.match(town, /className=\{`press relative flex h-10 shrink-0 flex-row/);
  assert.match(town, /<span className="sr-only">/);
});

test("G3 · 푸터 누름 면 — '사업자 정보' 40px · 전화 · 문의 링크 24px(폰) · 패딩을 같은 음수 마진으로 되돌려 줄 간격 그대로", () => {
  const f = strip(read("app/components/Footer.tsx"));
  assert.match(
    f,
    /<summary className="inline-block cursor-pointer list-none py-\[5px\] text-text-3 underline-offset-2 hover:underline max-md:min-h-\[40px\] max-md:py-\[11px\] max-md:-my-\[11px\]">사업자 정보 ▾<\/summary>\s*<span>대표: \{biz\.representative/,
  );
  assert.doesNotMatch(f, /max-md:!min-h-0/, "폰에서 summary 누름 높이를 0 으로 풀지 않는다");
  const link = /className="inline-block py-\[5px\] text-text-3 underline-offset-2 hover:underline max-md:min-h-\[24px\] max-md:py-\[3px\] max-md:-my-\[3px\]"/g;
  assert.equal((f.match(link) ?? []).length, 2, "전화 · 문의 둘 다");
  assert.match(f, /href=\{`mailto:\$\{biz\.supportEmail\}`\}\s*className="inline-block py-\[5px\][^"]*max-md:min-h-\[24px\]/);
  assert.doesNotMatch(f, /hover:underline max-md:py-0"/, "폰 18px 꼴이 남지 않는다");
  /* 사업자 고지 문장은 그대로 */
  assert.match(f, /내집나우 · 상호: \{biz\.legalName\}\(\{biz\.domain\}\) · 사업자등록번호:\{" "\}/);
  assert.match(f, /\{" "\}주소: \{biz\.address \|\| "—"\}/);
  assert.match(f, /문의 \{biz\.supportEmail\}/);
});

test("G4 · 40~44px 노트 썸네일 다섯 곳 — 원본 <img> 대신 CoverImage(/_next/image 변환 후보만) · 배치 C(검색 18)와 같은 꼴", () => {
  /* 칸 폭별 변환 후보 — 1x · 2x · 3x 를 덮는 가장 작은 허용 폭 */
  assert.deepEqual([...srcSetWidthsFor("40px")], [48, 96, 128]);
  assert.deepEqual([...srcSetWidthsFor("44px")], [48, 96, 256]);
  const sites: { f: string; src: string; sizes: string; cls: string; fallback: string | null }[] = [
    /* 단지 상세 "이 단지 기록" 줄은 아래 따로 — 단지 화면 JS 예산(435KB) 때문에 서버 <img> + 같은 srcSet */
    /* 지도 단지 패널 최신 노트 — 칸이 늘 한지 바탕이라 폴백 없이 */
    { f: "app/map/ComplexInfoPanel.tsx", src: "notes.latest.cover", sizes: "40px", cls: "block h-10 w-10 object-cover", fallback: null },
    { f: "app/region/[id]/page.tsx", src: "cover", sizes: "40px", cls: "block h-10 w-10 object-cover", fallback: "n.region || n.id" },
    /* 44px 두 곳 — 칸이 늘 단색 바탕(seedGradient)이라 폴백 없이 */
    { f: "app/town/[region]/page.tsx", src: "cover", sizes: "44px", cls: "block h-full w-full object-cover", fallback: null },
    { f: "app/my/MyHubView.tsx", src: "n.cover", sizes: "44px", cls: "block h-full w-full object-cover", fallback: null },
  ];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const { f, src, sizes, cls, fallback } of sites) {
    const s = strip(read(f));
    assert.match(s, /import \{ CoverImage \} from "@\/app\/components\/CoverImage";/, f);
    const tail = fallback
      ? `\\s+fallback=\\{<span className="block h-full w-full" style=\\{\\{ background: seedGradient\\(${esc(fallback)}\\) \\}\\} \\/>\\}\\s*\\/>`
      : `\\s*\\/>`;
    assert.match(s, new RegExp(`<CoverImage\\s+src=\\{${esc(src)}\\}\\s+sizes="${sizes}"\\s+imgClassName="${esc(cls)}"${tail}`), f);
    assert.doesNotMatch(s, new RegExp(`<img[^>]+src=\\{${esc(src)}\\}`), `${f} — 원본 <img> 가 남지 않는다`);
  }
  /* [예산] 단지 상세 "이 단지 기록" — CoverImage(클라이언트 조각) 대신 서버 <img> 에 같은 변환 후보(48·96·128w) · 칸 뒤 단색이 깨짐 폴백 */
  const rec = strip(read("app/complex/[id]/ComplexRecordsSection.tsx"));
  assert.doesNotMatch(rec, /CoverImage/);
  assert.match(rec, /\{\.\.\.\(canOptimizeImage\(n\.cover\) \? \{ srcSet: buildImageSrcSet\(n\.cover, srcSetWidthsFor\("40px"\)\), sizes: "40px" \} : \{\}\)\}/);
  assert.match(rec, /style=\{\{ background: seedGradient\(n\.region \|\| n\.id\) \}\}/);
  /* 칸 크기는 그대로(40px · 44px 정사각) */
  assert.match(strip(read("app/complex/[id]/ComplexRecordsSection.tsx")), /className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-divider"/);
  assert.match(strip(read("app/map/ComplexInfoPanel.tsx")), /className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-brand-hanji"/);
  assert.match(strip(read("app/town/[region]/page.tsx")), /className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg"\s+style=\{\{ background: seedGradient\(n\.region \|\| n\.id\) \}\}/);
  assert.match(strip(read("app/my/MyHubView.tsx")), /className="h-11 w-11 shrink-0 overflow-hidden rounded-lg"\s+style=\{\{ background: seedGradient\(n\.region \|\| n\.id\) \}\}/);
});

test("G5 · /data-sources 세는 방법 — '이 페이지를 열 때' 대신 6시간마다 다시 센다(화면 ISR 6시간과 같은 눈금)", () => {
  const s = strip(read("app/data-sources/page.tsx"));
  assert.match(
    s,
    /<Fineprint inline className="mt-1" label="세는 방법">\s*아래 수치는 데이터베이스에서 직접 센 값이며, 6시간마다 다시 셉니다\.\s*소개용으로 적어 둔 숫자가 아닙니다\.\s*<\/Fineprint>/,
  );
  assert.doesNotMatch(s, /이 페이지를 열 때/, "ISR 화면이라 여는 순간 세지 않는다");
  /* 문구의 6시간 = 화면 revalidate(21_600초) */
  assert.match(s, /export const revalidate = 21_600;/);
});

test("G6 · 정비사업 크론 — 전국 목록 표(redev_national_zones) · 지도 구역(redevelopment_projects)을 바꾸는 두 곳만 /redev-list 를 다시 그린다(try/catch)", () => {
  const guarded = (tag: string) =>
    new RegExp(
      `try \\{\\s*revalidatePath\\("\\/redev-list"\\);\\s*\\} catch \\(e\\) \\{\\s*logger\\.warn\\("\\[${tag}\\] \\/redev-list 다시 그리기 실패", e\\);\\s*\\}`,
    );
  const nat = strip(read("app/api/cron/redev-national-ingest/route.ts"));
  assert.match(nat, /import \{ logger \} from "@\/lib\/log";/);
  /* 적재가 성공했을 때만(r.ok) — 기존 서울 지도 다시 그리기는 그대로 */
  assert.match(nat, new RegExp(`if \\(r\\.ok\\) \\{\\s*revalidatePath\\("\\/redevelopment\\/seoul"\\);\\s*${guarded("redev-national-ingest").source}\\s*\\}`));
  const loc = strip(read("app/api/cron/redev-zone-locate/route.ts"));
  assert.match(loc, /import \{ logger \} from "@\/lib\/log";/);
  assert.match(
    loc,
    new RegExp(`if \\(r\\.ok\\) \\{\\s*revalidatePath\\("\\/redevelopment"\\);\\s*revalidatePath\\("\\/redevelopment\\/seoul"\\);\\s*${guarded("redev-zone-locate").source}\\s*\\}`),
  );
  /* 목록이 읽는 표 — 두 크론이 쓰는 표와 같다 */
  const list = read("lib/redevelopment/national-list.ts");
  assert.match(list, /\.from\("redev_national_zones"\)/);
  assert.match(list, /sb\.from\("redevelopment_projects"\)\.select\("id"\)/);
  assert.match(read("lib/redevelopment/national-ingest.ts"), /sb\.from\("redev_national_zones"\)\.upsert\(/);
  assert.match(read("lib/redevelopment/zone-locate-run.ts"), /sb\.from\("redevelopment_projects"\)\.upsert\(/);
  /* UPIS 결정 조서(seoul_upis_*) · VWorld 경계 캐시만 바꾸는 두 크론은 목록을 건드리지 않는다 */
  for (const f of ["app/api/cron/redevelopment-ingest/route.ts", "app/api/cron/redev-zone-shapes-refresh/route.ts"]) {
    assert.doesNotMatch(read(f), /\/redev-list/, f);
  }
  /* 크론 전체에서 /redev-list 를 다시 그리는 곳은 이 두 곳뿐 */
  const cronDir = new URL("../../app/api/cron/", import.meta.url);
  const hits = readdirSync(cronDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `app/api/cron/${d.name}/route.ts`)
    .filter((f) => existsSync(new URL(`../../${f}`, import.meta.url)) && read(f).includes('revalidatePath("/redev-list")'))
    .sort();
  assert.deepEqual(hits, ["app/api/cron/redev-national-ingest/route.ts", "app/api/cron/redev-zone-locate/route.ts"]);
});
