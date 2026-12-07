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

/* [1201] 안 채워진 칸은 접는다. 애드센스는 <ins> 에 data-ad-status="filled|unfilled" 를 적는데, 스크립트가 막히면
   (광고 차단기 · 회사망) 아무것도 적지 않아 336×280 빈 상자가 그대로 남았다 — 홈 왼쪽 칸에 큰 빈 공간(운영 2026-11-21).
   unfilled 이면 바로, 정해진 시간 안에 상태가 안 적히면 그때 onDead 를 부른다. filled 면 관찰을 멈춘다. */
export function watchAdFill(box: HTMLElement | null, onDead: () => void, ms = 8000): () => void {
  if (!box || typeof MutationObserver === "undefined") return () => {};
  let done = false;
  const statusOf = () => box.querySelector("ins.adsbygoogle")?.getAttribute("data-ad-status") ?? null;
  const finish = (dead: boolean) => {
    if (done) return;
    done = true;
    mo.disconnect();
    clearTimeout(timer);
    clearTimeout(blockedTimer);
    if (dead) onDead();
  };
  const check = () => {
    const s = statusOf();
    if (s === "filled") finish(false);
    else if (s === "unfilled") finish(true);
  };
  const mo = new MutationObserver(check);
  mo.observe(box, { subtree: true, attributes: true, attributeFilter: ["data-ad-status"], childList: true });
  const timer = setTimeout(() => finish(statusOf() !== "filled"), ms);
  /* [1203] 스크립트 자체가 막혔으면(광고 차단기 — window.adsbygoogle 가 그냥 배열로 남고 loaded 가 없다) 8초를 기다리지 않고 3초에 접는다 */
  /* [1248] 폰은 스크립트를 load 뒤에 붙인다 — 문서가 아직 load 전이면 "막혔다"로 단정하지 않고 바깥 상한(ms)에 맡긴다 */
  const blockedTimer = setTimeout(() => {
    const g = (globalThis as { adsbygoogle?: { loaded?: boolean } }).adsbygoogle;
    const loadedPage = typeof document === "undefined" || document.readyState === "complete";
    if (!done && loadedPage && statusOf() === null && g?.loaded !== true) finish(true);
  }, Math.min(3000, ms));
  check();
  return () => {
    clearTimeout(blockedTimer);
    finish(false);
  };
}

/* [1253 · G1] 죽은 칸 접기가 보이는 글을 밀지 않게 — 칸 높이를 붙잡아 두고, 치우는 것은 화면 밖에서만.
   폰은 스크립트를 load 뒤 첫 입력(또는 8초)에 붙여, 손대지 않은 방문은 watchAdFill 의 3초 판정이 "막힘"이 된다 — 예전엔 그 자리에서
   칸째 치워 홈 · /supply 푸터 위 336×280(좁은 폰 300×250) 칸이 화면 안에서 접히며 아래 글(대체 카드 · 푸터)이 밀렸다(폰 CLS).
   언제 죽은 칸으로 정하는지 · push 를 언제 하는지는 그대로다. */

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

/** 치워도 안전할 때 onCollapse 를 한 번 부른다 — 지금 안전하면 바로, 아니면 IntersectionObserver 로 칸이 화면 아래 바깥으로 나갈 때를 기다린다.
 *  관찰할 수 없으면 칸을 붙잡은 채로 둔다(밀림보다 빈칸). 반환값은 정리 함수(관찰 해제). */
export function collapseWhenSafe(box: HTMLElement | null, onCollapse: () => void): () => void {
  const noop = () => {};
  if (!box || typeof window === "undefined") {
    onCollapse();
    return noop;
  }
  if (collapseIsSafe(box.getBoundingClientRect(), window.innerHeight * (1 + COLLAPSE_BELOW_MARGIN))) {
    onCollapse();
    return noop;
  }
  if (typeof IntersectionObserver === "undefined") return noop;
  let done = false;
  const io = new IntersectionObserver(
    (entries) => {
      const e = entries[entries.length - 1];
      if (done || !e || e.isIntersecting) return;
      /* rootBounds = 아래로 넓힌 화면(rootMargin) — 없으면(교차 출처 iframe) 지금 창 높이로 */
      const belowEdge = e.rootBounds ? e.rootBounds.bottom : window.innerHeight * (1 + COLLAPSE_BELOW_MARGIN);
      if (!collapseIsSafe(e.boundingClientRect, belowEdge)) return;
      done = true;
      io.disconnect();
      onCollapse();
    },
    { rootMargin: `0px 0px ${COLLAPSE_BELOW_MARGIN * 100}% 0px` },
  );
  io.observe(box);
  return () => {
    done = true;
    io.disconnect();
  };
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
