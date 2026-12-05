"use client";

/* [1231] 소유자 "임장노트 · 실거래 · 신고가를 오른쪽에서 왼쪽으로 자동 슬라이드" — 홈 세 줄이 같이 쓰는 가로 줄.
   목록(<ul>)은 서버가 그린 그대로(첫 HTML · 크롤 · JS 없이도 손으로 넘긴다). 여기서는 일정 간격으로 한 칸씩 왼쪽으로 민다.
   멈춤: 손가락 · 마우스가 올라가 있거나 안쪽에 초점이 있을 때 · 화면 밖일 때 · 탭이 숨었을 때 · "동작 줄이기" 설정이면 아예 돌지 않는다.
   끝에 닿으면 처음으로 돌아간다. 손으로 넘긴 뒤에는 잠깐(IDLE_MS) 쉬었다가 다시 돈다. */
import { useEffect, useRef, type ReactNode } from "react";

export const AUTO_SLIDE_MS = 3200;
const IDLE_MS = 6000;

export function AutoSlide({
  children,
  label,
  className = "",
  intervalMs = AUTO_SLIDE_MS,
  desktopGrid = false,
}: {
  /** <li> 목록 */
  children: ReactNode;
  /** 스크린리더용 이름 */
  label: string;
  /** 칸 너비 등 — [&>li]:... 꼴 */
  className?: string;
  intervalMs?: number;
  /** [1249 · 디자인 4] md 이상은 가로 줄 대신 격자(globals .auto-slide-grid) — 마우스로는 옆으로 넘기기 어렵고 끝 칸이 잘려 보였다.
      격자에선 넘칠 폭이 없어 아래 자동 넘김도 저절로 멈춘다(max <= 4). 칸 수는 className 의 md:grid-cols-* 로 */
  desktopGrid?: boolean;
}) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    let visible = true;
    let held = false;
    let pausedUntil = 0;

    const step = () => {
      if (!visible || held || document.hidden || Date.now() < pausedUntil) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 4) return; // 다 보이면 밀 것이 없다
      const first = el.firstElementChild as HTMLElement | null;
      const gap = parseFloat(getComputedStyle(el).columnGap || "0") || 0;
      const stride = (first?.offsetWidth ?? el.clientWidth) + gap;
      if (el.scrollLeft >= max - 4) el.scrollTo({ left: 0, behavior: "smooth" });
      else el.scrollBy({ left: stride, behavior: "smooth" });
    };

    const timer = window.setInterval(step, intervalMs);
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
    });
    io.observe(el);

    const hold = () => {
      held = true;
    };
    const release = () => {
      held = false;
      pausedUntil = Date.now() + IDLE_MS;
    };
    el.addEventListener("pointerenter", hold);
    el.addEventListener("pointerleave", release);
    el.addEventListener("touchstart", hold, { passive: true });
    el.addEventListener("touchend", release, { passive: true });
    el.addEventListener("focusin", hold);
    el.addEventListener("focusout", release);

    return () => {
      window.clearInterval(timer);
      io.disconnect();
      el.removeEventListener("pointerenter", hold);
      el.removeEventListener("pointerleave", release);
      el.removeEventListener("touchstart", hold);
      el.removeEventListener("touchend", release);
      el.removeEventListener("focusin", hold);
      el.removeEventListener("focusout", release);
    };
  }, [intervalMs]);

  return (
    <ul
      ref={ref}
      aria-label={label}
      className={`scroll-x-hidden-bar m-0 flex list-none snap-x snap-mandatory gap-2 p-0 md:gap-3 [&>li]:shrink-0 [&>li]:snap-start ${desktopGrid ? "auto-slide-grid" : ""} ${className}`}
    >
      {children}
    </ul>
  );
}
