import { ADSENSE_SCRIPT_ID } from "./adsense-boot";

/* [1105] 애드센스 유닛은 보이는(폭 > 0) 칸에서만 <ins> 를 그리고 push 한다.
   1105 에서 비회원 광고 잠금이 처음 풀리자 폰에서 CSS 로 숨긴 PC 전용 칸(hidden lg:block)의 <ins> 때문에 애드센스가
   "availableWidth=0" TagError 를 페이지 오류로 던졌다(로컬 실측 홈 폰 2건). push({}) 는 "내 칸"이 아니라 문서 순서상
   처리 안 된 첫 <ins> 를 채우므로, 숨긴 칸은 <ins> 자체를 그리지 않아야 한다 — 칸 상자의 폭을 재다가 보이게 되면(창 크기
   변경 · 회전) 그때 한 번 알린다. 반환값은 정리 함수(관찰 해제). */
export function whenBoxVisible(el: HTMLElement | null, onVisible: () => void): () => void {
  const noop = () => {};
  if (!el) return noop;
  if (el.offsetWidth > 0) {
    onVisible();
    return noop;
  }
  if (typeof ResizeObserver === "undefined") return noop;
  const ro = new ResizeObserver(() => {
    if (el.offsetWidth > 0) {
      ro.disconnect();
      onVisible();
    }
  });
  ro.observe(el);
  return () => ro.disconnect();
}

/** [1253 · 후속] 스크립트가 붙기를 기다리는 상한 — 경로 제외 · 본문 없는 화면(data-nz-noads)은 끝내 안 붙는다 */
export const AD_ATTACH_WAIT_MAX_MS = 30_000;
/** 스크립트가 붙은 뒤 이만큼 지나도 돌지 않으면(loaded 없음) 막힌 것 — 광고 차단기 · 회사망 */
export const AD_BLOCKED_AFTER_MS = 3_000;
/** 판정 주기 */
export const AD_WATCH_TICK_MS = 500;

/** 애드센스 스크립트 태그가 문서에 붙었나(lib/ads/adsense-boot — 데스크톱은 head 파싱 때 · 폰은 load 뒤 첫 입력 또는 8초 뒤 idle) */
function adScriptAttached(): boolean {
  return typeof document === "undefined" || document.getElementById(ADSENSE_SCRIPT_ID) !== null;
}

/* [1201] 안 채워진 칸은 접는다. 애드센스는 <ins> 에 data-ad-status="filled|unfilled" 를 적는데, 스크립트가 막히면
   (광고 차단기 · 회사망) 아무것도 적지 않아 336×280 빈 상자가 그대로 남았다 — 홈 왼쪽 칸에 큰 빈 공간(운영 2026-11-21).
   unfilled 이면 바로, 정해진 시간 안에 상태가 안 적히면 그때 onDead 를 부른다. filled 면 관찰을 멈춘다.
   [1253 · 후속] 시간은 **스크립트가 붙은 뒤부터** 잰다. 폰은 load 뒤 첫 입력(스크롤 · 터치 · 키) 또는 8초 뒤 idle(최대 4초)에
   스크립트를 붙이는데, 예전엔 칸이 생긴 때부터 3초를 재서 손대지 않고 3초 넘게 읽은 폰 방문은 스크립트가 붙기도 전에
   "막힘"이 됐다 — 그 방문엔 광고가 안 나오고 칸은 빈 채로 붙잡혔다(운영 12-08 폰 홈 맨 아래 286px 빈칸).
   데스크톱은 스크립트가 처음부터 붙어 있어 예전과 같다(3초 막힘 · 8초 상한). attached · now 는 테스트에서 주입한다. */
export function watchAdFill(
  box: HTMLElement | null,
  onDead: () => void,
  ms = 8000,
  attached: () => boolean = adScriptAttached,
  now: () => number = Date.now,
): () => void {
  if (!box || typeof MutationObserver === "undefined") return () => {};
  let done = false;
  const statusOf = () => box.querySelector("ins.adsbygoogle")?.getAttribute("data-ad-status") ?? null;
  const finish = (dead: boolean) => {
    if (done) return;
    done = true;
    mo.disconnect();
    clearInterval(tick);
    if (dead) onDead();
  };
  const check = () => {
    const s = statusOf();
    if (s === "filled") finish(false);
    else if (s === "unfilled") finish(true);
  };
  const mo = new MutationObserver(check);
  mo.observe(box, { subtree: true, attributes: true, attributeFilter: ["data-ad-status"], childList: true });
  const startedAt = now();
  let attachedAt: number | null = attached() ? startedAt : null;
  const step = () => {
    if (done) return;
    const t = now();
    if (attachedAt === null) {
      if (!attached()) {
        if (t - startedAt >= AD_ATTACH_WAIT_MAX_MS) finish(statusOf() !== "filled");
        return;
      }
      attachedAt = t;
    }
    const since = t - attachedAt;
    /* [1203] 스크립트 자체가 막혔으면(window.adsbygoogle 가 그냥 배열로 남고 loaded 가 없다) 상한을 기다리지 않고 3초에 접는다 ·
       [1248] 문서가 아직 load 전이면 "막혔다"로 단정하지 않는다 */
    const g = (globalThis as { adsbygoogle?: { loaded?: boolean } }).adsbygoogle;
    const loadedPage = typeof document === "undefined" || document.readyState === "complete";
    if (since >= Math.min(AD_BLOCKED_AFTER_MS, ms) && loadedPage && statusOf() === null && g?.loaded !== true) finish(true);
    else if (since >= ms) finish(statusOf() !== "filled");
  };
  const tick = setInterval(step, AD_WATCH_TICK_MS);
  check();
  return () => finish(false);
}

/* [1253 · G1] 죽은 칸 접기가 보이는 글을 밀지 않게 — 칸 높이를 붙잡아 두고, 치우는 것은 화면 밖에서만.
   예전엔 죽은 칸을 그 자리에서 칸째 치워 홈 · /supply 푸터 위 336×280(좁은 폰 300×250) 칸이 화면 안에서 접히며
   아래 글(대체 카드 · 푸터)이 밀렸다(폰 CLS). [1253 · 후속] 폰의 이른 "막힘" 판정은 watchAdFill 이 스크립트가 붙은 뒤부터 재는 것으로 고쳤다. */

/** <ins> 가 자리를 잡은 직후의 칸 높이를 min-height 로 세운다 — 안 채워짐(CSS 가 <ins> 를 숨김)이나 <ins> 를 빼도 칸 높이는 그대로 */
export function holdBoxHeight(box: HTMLElement | null): void {
  if (!box) return;
  const h = box.getBoundingClientRect().height;
  if (h > 0) box.style.minHeight = `${h}px`;
}

/** 칸 위치 — getBoundingClientRect · IntersectionObserver 항목의 boundingClientRect 와 같은 꼴 */
export type BoxEdge = { top: number; height: number };

/** 화면 아래로 이만큼(화면 높이 비율) 더 떨어져 있어야 "아래 바깥" — 빠르게 넘기는 중 결정과 그리기(1~2 프레임) 사이에 칸이 화면으로 들어오지 않게 */
export const COLLAPSE_BELOW_MARGIN = 0.25;

/**
 * 지금 칸을 치워도 보이는 글이 안 움직이나. belowEdge = 이 y 보다 아래에서 시작하는 칸은 "화면 아래 바깥".
 *  · 높이 0(그려지지 않음 · 이미 0) — 치워도 움직이는 것이 없다
 *  · 화면 아래 바깥 — 뒤따르는 글도 전부 화면 밖이다
 * 화면 위 바깥은 기다린다 — 보던 글이 칸 높이만큼 올라간다. 스크롤 고정(overflow-anchor)에 맡기지 않는 것은 Safari 에 없고,
 * 루트 레이아웃이 좌우 광고 띠(absolute)를 본문보다 먼저 그려 띠 안 카드가 고정 기준으로 뽑히면 본문을 지켜 주지 못해서다.
 */
export function collapseIsSafe(r: BoxEdge, belowEdge: number): boolean {
  if (!(r.height > 0)) return true;
  return r.top >= belowEdge;
}

/** [1253 · 후속] 스크롤 · 창 크기 변화가 이만큼 멎으면 "멈춤" — 멈춘 동안에는 결정과 그리기 사이에 칸이 움직이지 않는다 */
export const SCROLL_SETTLE_MS = 160;
/** 멈춤 판정의 작은 여유(px) — 결정 직후 손가락이 다시 움직여도 한두 프레임 안에 칸이 화면으로 들어오지 않게 */
export const SETTLED_BELOW_MARGIN_PX = 24;

/** 치워도 안전할 때 onCollapse 를 한 번 부른다 — 지금 안전하면 바로, 아니면 IntersectionObserver 로 칸이 화면 아래 바깥으로 나갈 때를 기다린다.
 *  [1253 · 후속] 스크롤이 멎은 뒤(SCROLL_SETTLE_MS)에는 화면 바로 아래 바깥(여유 SETTLED_BELOW_MARGIN_PX)이기만 해도 치운다 —
 *  25% 여유는 넘기는 중을 위한 것이라, 짧은 화면(폰 홈: 칸 905px · 화면 844px)에서는 칸이 끝내 그 띠를 못 벗어나 빈칸이 남았다.
 *  화면 안 · 화면 위 바깥은 그대로 기다린다(밀림보다 빈칸). 반환값은 정리 함수(관찰 · 듣기 해제). */
export function collapseWhenSafe(box: HTMLElement | null, onCollapse: () => void): () => void {
  const noop = () => {};
  if (!box || typeof window === "undefined") {
    onCollapse();
    return noop;
  }
  const w = window;
  if (collapseIsSafe(box.getBoundingClientRect(), w.innerHeight * (1 + COLLAPSE_BELOW_MARGIN))) {
    onCollapse();
    return noop;
  }
  let done = false;
  let io: IntersectionObserver | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const listens = typeof w.addEventListener === "function";
  const onMove = () => {
    clearTimeout(settle);
    settle = setTimeout(settled, SCROLL_SETTLE_MS);
  };
  const stop = () => {
    done = true;
    io?.disconnect();
    clearTimeout(settle);
    if (listens) {
      w.removeEventListener("scroll", onMove);
      w.removeEventListener("resize", onMove);
    }
  };
  const collapse = () => {
    if (done) return;
    stop();
    onCollapse();
  };
  const settled = () => {
    if (!done && collapseIsSafe(box.getBoundingClientRect(), w.innerHeight + SETTLED_BELOW_MARGIN_PX)) collapse();
  };
  if (listens) {
    w.addEventListener("scroll", onMove, { passive: true });
    w.addEventListener("resize", onMove, { passive: true });
  }
  /* 지금 멎어 있으면 SCROLL_SETTLE_MS 뒤 한 번 본다(죽은 칸 판정이 스크롤 없이 온 경우) */
  onMove();
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        if (done || !e || e.isIntersecting) return;
        /* rootBounds = 아래로 넓힌 화면(rootMargin) — 없으면(교차 출처 iframe) 지금 창 높이로 */
        const belowEdge = e.rootBounds ? e.rootBounds.bottom : w.innerHeight * (1 + COLLAPSE_BELOW_MARGIN);
        if (!collapseIsSafe(e.boundingClientRect, belowEdge)) return;
        collapse();
      },
      { rootMargin: `0px 0px ${COLLAPSE_BELOW_MARGIN * 100}% 0px` },
    );
    io.observe(box);
  }
  return stop;
}

/* [1229 · D10] push 는 <ins> 하나에 한 번만. push({}) 는 "내 칸"이 아니라 문서 순서상 처리 안 된 첫 <ins> 를 채우므로,
   같은 칸을 두 번 밀면(엄격 모드 재마운트 · 같은 <ins> 를 두 부품이 공유 · 이미 처리된 칸) 남는 한 번이
   "All 'ins' elements in the DOM with class=adsbygoogle already have ads in them" 페이지 오류가 된다(단지 화면 실측).
   칸이 없거나 문서에서 떨어졌거나, 애드센스가 이미 처리했거나(data-adsbygoogle-status), 우리가 이미 민 칸(data-nz-pushed)이면
   밀지 않는다. 밀었으면 true. 큐는 테스트에서 주입한다(기본 window.adsbygoogle). */
export const AD_PUSHED_ATTR = "data-nz-pushed";
type PushTarget = { isConnected?: boolean; hasAttribute(name: string): boolean; setAttribute(name: string, value: string): void };
export function pushAdOnce(ins: PushTarget | null | undefined, queue?: { push(x: unknown): unknown }): boolean {
  if (!ins || ins.isConnected === false) return false;
  if (ins.hasAttribute("data-adsbygoogle-status") || ins.hasAttribute(AD_PUSHED_ATTR)) return false;
  ins.setAttribute(AD_PUSHED_ATTR, "1");
  const doPush = () => {
    try {
      const g = globalThis as { adsbygoogle?: unknown[] };
      const q = queue ?? (g.adsbygoogle = g.adsbygoogle || []);
      q.push({});
    } catch {
      /* 스크립트 차단(광고 차단기 등) — 빈 칸은 watchAdFill 이 접는다 */
    }
  };
  /* 큐를 주입했으면(테스트) 바로 민다 */
  if (queue || adsReady()) {
    doPush();
    return true;
  }
  /* [1248] 스크립트가 아직 안 붙었거나(폰은 load 뒤에 붙인다) 요청 잠금 중이면 **그때까지 기다렸다가** 민다.
     예전엔 바로 큐에 쌓았는데, 스크립트가 붙기 전에 칸이 사라지면(watchAdFill 이 접음 · 화면 이동) 스크립트가 큐를 다시 돌릴 때
     채울 칸이 없어 "All 'ins' elements … already have ads in them" 페이지 오류가 났다(운영 client_error · 홈 12-03 · 단지 11-28).
     준비되면 칸이 아직 문서에 있고 처리 전일 때만 민다 — 준비된 뒤의 push 는 그 자리에서 처리되어 경합이 없다.
     광고 없는 플랜(잠금이 안 풀림)은 끝내 밀지 않는다 — 60초 뒤 포기. */
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (ins.isConnected === false || ins.hasAttribute("data-adsbygoogle-status")) clearInterval(timer);
    else if (adsReady()) {
      clearInterval(timer);
      doPush();
    } else if (tries >= 150) clearInterval(timer);
  }, 400);
  return true;
}

/** 애드센스 스크립트가 붙었고(loaded) 요청 잠금이 풀렸다(AdSenseLoader) */
function adsReady(): boolean {
  const g = (globalThis as { adsbygoogle?: { loaded?: boolean; pauseAdRequests?: number } }).adsbygoogle;
  return g?.loaded === true && g.pauseAdRequests !== 1;
}
