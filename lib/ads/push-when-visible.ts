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
