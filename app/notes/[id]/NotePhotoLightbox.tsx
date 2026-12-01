"use client";
/* [1012] 규칙 8 — 굵기 800 이상 금지: 이 파일의 font-bold/black 2곳을 font-bold(700)로 바꿨다. */

import { useEffect, useRef, useState } from "react";
import { horizontalSwipeDelta } from "@/lib/client/swipe-gesture";
import {
  ZOOM_MIN,
  ZOOM_SNAP_BACK,
  clampPan,
  clampScale,
  isDoubleTap,
  pinchScale,
  toggleZoom,
  touchDistance,
  touchMidpoint,
  type Pt,
} from "./photo-zoom";

/* [1006] 현장 사진 라이트박스 — NotePhotoCarousel 의 "크게 보기" 팝업을 분리했다.
   · 동적 로드: 캐러셀이 next/dynamic 으로 받는다 — 누르기 전엔 내려오지 않는다.
   · 포커스 트랩: 열리면 닫기 버튼으로 포커스, Tab/Shift+Tab 은 팝업 안에서만 돈다(예전엔
     팝업 뒤 문서로 새어 나가 스크린리더·키보드 사용자가 어디 있는지 몰랐다). 닫으면 열기
     전 요소(크게 보기 버튼·무대)로 포커스를 돌려준다.
   · 키: Esc 닫기 · ←→ 이전/다음. 문서 전역 keydown 은 이 컴포넌트가 떠 있는 동안만.
   사진 주소·srcset 규칙·실패 판정은 캐러셀이 들고 있다 — 여기는 그리기와 포커스만.
   [1219 · 19] 가운데 팝업 카드 → 전체화면 보기. 무대는 touch-action:none(touch-none) — 한 손가락 좌우 = 넘김,
   두 손가락 = 확대(transform scale · translate, 1~4배), 확대 중 한 손가락 = 끌어 보기, 두 번 탭(마우스는 두 번 클릭) = 2.5배 ⇄ 1배.
   계산은 ./photo-zoom(순수). 장을 넘기면 1배로. 캐러셀이 next/dynamic 으로 받는 그대로(누르기 전엔 안 내려온다). */

export type LightboxImgProps = { src: string; srcSet?: string; sizes?: string };

export function NotePhotoLightbox({
  label,
  idx,
  total,
  failed,
  thumbFailed,
  imgProps,
  thumbProps,
  onImgError,
  onPrev,
  onNext,
  onSelect,
  onClose,
}: {
  label: string;
  idx: number;
  total: number;
  /** 현재 장 로드 실패 */
  failed: boolean;
  thumbFailed: (i: number) => boolean;
  /** 현재 장의 src/srcSet/sizes — 캐러셀의 imgSrcProps(ZOOM_SIZES) */
  imgProps: LightboxImgProps;
  thumbProps: (i: number) => LightboxImgProps;
  onImgError: (i: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (i: number) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  /* 최신 콜백을 ref 로 — 키 리스너는 마운트 때 한 번만 단다(장을 넘길 때마다 떼었다 붙이지 않게) */
  const cb = useRef({ onPrev, onNext, onClose });
  cb.current = { onPrev, onNext, onClose };

  /* [1219 · 19] 확대 상태 — 배율 · 이동. 손가락이 닿아 있는 동안은 transition 을 끈다(dragging) */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<{ s: number; x: number; y: number }>({ s: ZOOM_MIN, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const gesture = useRef<
    | { kind: "pinch"; dist: number; scale: number; mid: Pt; x: number; y: number }
    | { kind: "one"; start: Pt; x: number; y: number; moved: boolean }
    | null
  >(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  /* 장이 바뀌면 1배로 */
  useEffect(() => {
    setZoom({ s: ZOOM_MIN, x: 0, y: 0 });
    gesture.current = null;
  }, [idx]);

  const stageSize = () => {
    const r = stageRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0 };
  };
  const setClamped = (s: number, x: number, y: number) => {
    const { w, h } = stageSize();
    const sc = clampScale(s);
    const p = clampPan(x, y, sc, w, h);
    setZoom({ s: sc, x: p.x, y: p.y });
  };

  const pt = (t: { clientX: number; clientY: number }): Pt => ({ x: t.clientX, y: t.clientY });

  /* 무대 위 ‹ › 단추를 빠르게 두 번 누른 것을 두 번 탭 확대로 읽지 않는다 */
  const onButton = (t: EventTarget) => t instanceof Element && Boolean(t.closest("button"));

  const onTouchStart = (e: React.TouchEvent) => {
    if (onButton(e.target)) {
      gesture.current = null;
      return;
    }
    const z = zoomRef.current;
    setDragging(true);
    if (e.touches.length >= 2) {
      const a = pt(e.touches[0]);
      const b = pt(e.touches[1]);
      gesture.current = { kind: "pinch", dist: touchDistance(a, b), scale: z.s, mid: touchMidpoint(a, b), x: z.x, y: z.y };
    } else if (e.touches.length === 1) {
      gesture.current = { kind: "one", start: pt(e.touches[0]), x: z.x, y: z.y, moved: false };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch" && e.touches.length >= 2) {
      const a = pt(e.touches[0]);
      const b = pt(e.touches[1]);
      const mid = touchMidpoint(a, b);
      setClamped(pinchScale(g.scale, g.dist, touchDistance(a, b)), g.x + (mid.x - g.mid.x), g.y + (mid.y - g.mid.y));
      return;
    }
    if (g.kind === "one" && e.touches.length === 1) {
      const p = pt(e.touches[0]);
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
      /* 확대 중에만 끌어 보기 — 1배에서는 손 떼는 순간 넘김으로 판정한다 */
      if (zoomRef.current.s > ZOOM_MIN) setClamped(zoomRef.current.s, g.x + dx, g.y + dy);
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gesture.current;
    const z = zoomRef.current;
    if (e.touches.length > 0) {
      /* 두 손가락 중 하나만 뗐다 — 남은 손가락으로 끌기를 이어 간다 */
      if (e.touches.length === 1) gesture.current = { kind: "one", start: pt(e.touches[0]), x: z.x, y: z.y, moved: true };
      return;
    }
    setDragging(false);
    gesture.current = null;
    if (!g) return;
    if (g.kind === "pinch") {
      if (z.s < ZOOM_SNAP_BACK) setZoom({ s: ZOOM_MIN, x: 0, y: 0 });
      return;
    }
    const end = e.changedTouches[0];
    if (!end) return;
    const now = { t: Date.now(), x: end.clientX, y: end.clientY };
    if (!g.moved) {
      if (isDoubleTap(lastTap.current, now)) {
        lastTap.current = null;
        const next = toggleZoom(z.s);
        setClamped(next, 0, 0);
      } else lastTap.current = now;
      return;
    }
    lastTap.current = null;
    if (z.s > ZOOM_MIN) return;
    const delta = horizontalSwipeDelta(end.clientX - g.start.x, end.clientY - g.start.y);
    if (delta > 0) cb.current.onNext();
    else if (delta < 0) cb.current.onPrev();
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const focusables = () =>
      Array.from(
        root.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'),
      );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cb.current.onClose();
        return;
      }
      if (e.key === "ArrowLeft") {
        cb.current.onPrev();
        return;
      }
      if (e.key === "ArrowRight") {
        cb.current.onNext();
        return;
      }
      if (e.key !== "Tab") return;
      const f = focusables();
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      /* 열기 전 자리로 — 없어졌으면(재렌더) 그냥 둔다 */
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${label} 크게 보기`}
      /* [968 · 27] 팝업 위에서는 body 가 잠겨 scrollY 가 늘 0 — 당겨서 새로고침이
         72px 끌기만으로 화면을 통째로 다시 띄우지 않게 막는다.
         [1219 · 19] 전체화면 — 화면 끝까지 검은 면 하나(가운데 카드 · 그림자 없음) */
      data-ptr-ignore=""
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
      className="brand-photo-frame fixed inset-0 z-[120] flex flex-col"
    >
        <div className="flex shrink-0 items-center justify-between px-4 py-2.5 text-[var(--brand-hanji)]">
          <span className="t-body font-bold" aria-live="polite">
            <span className="njn-dot mr-2 inline-block h-[8px] w-[8px] align-middle" aria-hidden="true" />
            {label} {idx + 1} / {total}
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="brand-photo-chip min-h-[40px] rounded-full px-3 py-1.5 t-sub font-bold transition"
          >
            닫기 (Esc)
          </button>
        </div>
        <div
          ref={stageRef}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          onDoubleClick={(e) => {
            if (!onButton(e.target)) setClamped(toggleZoom(zoomRef.current.s), 0, 0);
          }}
          /* [1219 · 19] touch-none — 브라우저의 쪽 확대 · 스크롤 대신 이 무대가 손가락을 받는다 */
          className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 pb-3"
        >
          {failed ? (
            <span className="t-body text-[var(--brand-hanji)]">사진 불러오기 실패</span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${imgProps.src}-${imgProps.srcSet ? "opt" : "raw"}`}
              {...imgProps}
              alt={`${label} ${idx + 1} / ${total}`}
              decoding="async"
              onError={() => onImgError(idx)}
              draggable={false}
              /* 높이 상한을 뷰포트로 직접 잰다 — 부모 max-h 만으로는 이미지가
                 min-height:auto 를 타고 원본 크기로 커진다([951]).
                 [1219 · 19] 전체화면 — 머리 줄 · 썸네일 줄만 빼고 화면 높이 가득 */
              style={{
                transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})`,
                transition: dragging ? "none" : "transform 160ms ease-out",
              }}
              className={`max-h-[calc(100dvh-128px)] max-w-full object-contain will-change-transform ${zoom.s > ZOOM_MIN ? "cursor-zoom-out" : "cursor-zoom-in"}`}
            />
          )}
          {total > 1 && (
            <>
              {/* [1230 · C12] h-11 w-11(폰 33px) → 40px 고정 눈금 h-10 w-10 — 사진 넘김 단추 */}
              <button
                type="button"
                aria-label="이전 사진"
                onClick={onPrev}
                className="brand-photo-chip absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full t-title transition"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="다음 사진"
                onClick={onNext}
                className="brand-photo-chip absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full t-title transition"
              >
                ›
              </button>
            </>
          )}
        </div>
        {/* 팝업 안 썸네일 — 닫지 않고 다음 장으로 건너뛴다 */}
        {total > 1 && (
          <div className="flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-3">
            {Array.from({ length: total }, (_, i) => {
              const tp = thumbProps(i);
              return (
                <button
                  key={`z-${i}`}
                  type="button"
                  aria-label={`${i + 1}번째 사진 보기`}
                  aria-current={i === idx ? "true" : undefined}
                  onClick={() => onSelect(i)}
                  className={`h-[40px] w-[58px] shrink-0 overflow-hidden rounded-md border-2 bg-[rgba(246,241,231,.06)] ${
                    i === idx ? "border-[var(--brand-red-on-dark)]" : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  {thumbFailed(i) ? (
                    <span className="flex h-full w-full items-center justify-center t-caption font-bold text-[var(--brand-hanji)]">
                      실패
                    </span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={tp.srcSet ? "opt" : "raw"}
                      {...tp}
                      alt=""
                      loading="lazy"
                      onError={() => onImgError(i)}
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
    </div>
  );
}
