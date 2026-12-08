"use client";

import { useEffect } from "react";
import { useRoutePath } from "@/lib/client/route-path";
import { FIT_SELECTOR, fitAttempts, isTwoLineOverflow } from "@/lib/client/one-line-fit";

/* [1143 · 한 줄 맞춤] 모든 화면의 설명 줄에서 "딱 두 줄로 넘친 짧은 글"을 찾아 자간 → 글자 크기 순으로 줄여 한 줄에 맞춘다.
   규칙은 lib/client/one-line-fit. 화면이 그려진 뒤(쉬는 틈) · 화면을 옮긴 뒤 · 폭이 바뀐 뒤에 한 번씩 돈다.
   안에 다른 덩이(문단 · 목록 · 단추)가 든 글, 입력 칸 이름표, 이미 줄임표로 자르는 글은 건드리지 않는다. 안 맞으면 원래대로. */

const MARK = "data-fit-done";

function fitOne(el: HTMLElement): void {
  if (el.hasAttribute(MARK)) return;
  if (el.closest("label, button, a.btn-primary, table, pre, code, [data-fit-skip], .side-ad-rail") && !el.hasAttribute("data-fit")) return;
  if (el.querySelector("p, div, ul, ol, li, br, button, input, select, textarea, table")) return;
  const text = (el.textContent ?? "").trim();
  const cs = window.getComputedStyle(el);
  if (cs.display === "inline" || cs.whiteSpace === "nowrap" || cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none") return;
  const basePx = parseFloat(cs.fontSize);
  const lh = parseFloat(cs.lineHeight) || basePx * 1.5;
  if (!isTwoLineOverflow(el.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), lh, text.length)) return;

  const prev = { ls: el.style.letterSpacing, fs: el.style.fontSize, ws: el.style.whiteSpace };
  const width = el.clientWidth;
  el.style.whiteSpace = "nowrap";
  let ok = false;
  for (const a of fitAttempts(basePx)) {
    el.style.letterSpacing = `${a.spacingEm}em`;
    el.style.fontSize = a.scale === 1 ? prev.fs : `${Math.round(basePx * a.scale * 10) / 10}px`;
    if (el.scrollWidth <= width) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    el.style.letterSpacing = prev.ls;
    el.style.fontSize = prev.fs;
    el.style.whiteSpace = prev.ws;
  }
  el.setAttribute(MARK, ok ? "1" : "0");
}

/** 폭이 바뀌었을 때 — 예전 맞춤을 걷고 표식을 지운다(쓰기만 · 싸다). 다시 재는 일은 일꾼이 한다 */
function unfitAll(): void {
  document.querySelectorAll<HTMLElement>(FIT_SELECTOR).forEach((el) => {
    if (!el.hasAttribute(MARK)) return;
    if (el.getAttribute(MARK) === "1") {
      el.style.letterSpacing = "";
      el.style.fontSize = "";
      el.style.whiteSpace = "";
    }
    el.removeAttribute(MARK);
  });
}

/* [1254 · INP] 한 번에 다 재지 않고 조각(최대 SLICE_MS)으로 나눠 쉬는 틈마다 이어 잰다.
   운영 실측(폰 390px · CPU 4배 느림 · 2026-12-08): 지역 화면은 설명 줄이 130~150개라 이 한 번이 130~190ms 긴 작업이었고
   (대부분 강제 스타일·배치), 지역 화면 RUM INP(p75 226ms)는 거의 입력 지연(누른 순간 주 스레드가 바빴다)이었다.
   요소마다 하는 일(규칙 · 순서 · 결과)은 그대로 — 조각 사이에 손가락 입력이 먼저 처리될 뿐이다. */
const SLICE_MS = 8;
type IdleDeadlineLike = { didTimeout: boolean; timeRemaining: () => number };
type IdleWindow = Window & {
  requestIdleCallback?: (cb: (d: IdleDeadlineLike) => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** 쉬는 틈마다 조각으로 재는 일꾼 — start 하면 다음 조각에서 후보를 새로 모으고(이미 잰 요소는 MARK 로 건너뛴다), stop 이면 멈춘다 */
function createFitter() {
  const w = window as IdleWindow;
  let queue: HTMLElement[] = [];
  let at = 0;
  /** 다음 조각이 후보를 새로 모을지 — 예전처럼 쉬는 틈이 온 그때의 화면을 잰다 */
  let fresh = false;
  let idleId = 0;
  let timer = 0;
  let stopped = false;

  const schedule = (timeout: number) => {
    if (stopped || idleId || timer) return;
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(slice, { timeout });
    else timer = window.setTimeout(() => slice(), 300);
  };

  function slice(deadline?: IdleDeadlineLike) {
    idleId = 0;
    timer = 0;
    if (stopped) return;
    if (fresh) {
      fresh = false;
      queue = Array.from(document.querySelectorAll<HTMLElement>(FIT_SELECTOR));
      at = 0;
    }
    const t0 = performance.now();
    while (at < queue.length) {
      const el = queue[at++];
      if (el.isConnected) fitOne(el);
      if (performance.now() - t0 >= SLICE_MS) break;
      if (deadline && !deadline.didTimeout && deadline.timeRemaining() <= 1) break;
    }
    if (at < queue.length) schedule(1000);
    else {
      queue = [];
      at = 0;
    }
  }

  return {
    /** 쉬는 틈에 (다시) 잰다 — reset 이면 예전 맞춤을 먼저 걷는다(폭이 바뀐 뒤) */
    start(reset: boolean) {
      if (stopped) return;
      if (reset) unfitAll();
      fresh = true;
      schedule(1200);
    },
    stop() {
      stopped = true;
      if (idleId) w.cancelIdleCallback?.(idleId);
      if (timer) window.clearTimeout(timer);
      idleId = 0;
      timer = 0;
      queue = [];
    },
  };
}

export function OneLineFit() {
  const pathname = useRoutePath();

  useEffect(() => {
    const fitter = createFitter();
    fitter.start(false);
    /* 늦게 그려지는 조각(스트리밍 · 지연 섬)을 한 번 더 */
    const late = window.setTimeout(() => fitter.start(false), 2500);
    let lastW = window.innerWidth;
    let t = 0;
    const onResize = () => {
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      window.clearTimeout(t);
      t = window.setTimeout(() => fitter.start(true), 250);
    };
    window.addEventListener("resize", onResize);
    /* 누른 뒤 새로 보이는 글(접힌 칸 · 다음 걸음 · 탭) — 아직 안 본 글만 다시 잰다 */
    let c = 0;
    const onClick = () => {
      window.clearTimeout(c);
      c = window.setTimeout(() => fitter.start(false), 200);
    };
    document.addEventListener("click", onClick, { passive: true });
    return () => {
      fitter.stop();
      window.clearTimeout(c);
      document.removeEventListener("click", onClick);
      window.clearTimeout(late);
      window.clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [pathname]);

  return null;
}
