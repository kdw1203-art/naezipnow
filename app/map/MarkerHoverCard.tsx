"use client";
/* [1256 · C] 지도 반응(INP) — 마커 호버 요약 카드를 지도 화면(map-client · 6천 줄 한 컴포넌트)에서 떼어 냈다.
   예전엔 호버 상태(hoverMarker · hoverPos)가 지도 화면 상태라, 폰에서 마커를 누를 때 따라오는 호환 마우스 이벤트
   (mouseover · mouseout · mousemove)마다 지도 화면 전체(목록 · 패널 · 칩 수백 개)를 다시 그렸고, mousemove 마다
   getBoundingClientRect 로 레이아웃을 강제했다(폰 4배 감속 실측 단지 누름 한 번에 강제 레이아웃 약 23ms + 전체 다시 그리기).
   이제 호버 상태는 이 카드 안에만 있다 — 지도 화면은 저장소(lib/map/marker-hover-store)에 마커만 넘기고 다시 그려지지 않는다.
   위치 읽기는 한 프레임에 한 번(requestAnimationFrame — 그 프레임이 어차피 하는 레이아웃에 얹힌다).
   상태 규칙은 예전과 같다: 올라가면 마커만 바꾸고(위치는 다음 mousemove 에서), 내려오면 마커 · 위치를 둘 다 지운다.
   보이는 모양 · 위치(커서 오른쪽 아래 16px · 화면 끝이면 접기)도 같다. */
import { useEffect, useState, type RefObject } from "react";
import type { MapMarkerData } from "@/components/map/NaverMap";
import { DELTA_CLASS, deltaDir, deltaText } from "@/lib/format/delta";
import type { MarkerHoverStore } from "@/lib/map/marker-hover-store";

type HoverPos = { x: number; y: number; w: number; h: number };

export function MarkerHoverCard({ store, wrapRef }: { store: MarkerHoverStore<MapMarkerData>; wrapRef: RefObject<HTMLDivElement | null> }) {
  const [hoverMarker, setHoverMarker] = useState<MapMarkerData | null>(store.get);
  const [hoverPos, setHoverPos] = useState<HoverPos | null>(null);

  useEffect(
    () =>
      store.subscribe((next) => {
        setHoverMarker(next);
        if (!next) setHoverPos(null);
      }),
    [store],
  );

  useEffect(() => {
    if (!hoverMarker) return;
    const el = wrapRef.current;
    if (!el) return;
    let raf = 0;
    let last: { x: number; y: number } | null = null;
    const flush = () => {
      raf = 0;
      /* 내려온 뒤(저장소가 비었으면) 늦게 온 프레임은 버린다 — 예전처럼 다음 호버는 위치 없이 시작한다 */
      if (!last || !store.get()) return;
      const r = el.getBoundingClientRect();
      setHoverPos({ x: last.x - r.left, y: last.y - r.top, w: el.clientWidth, h: el.clientHeight });
    };
    const onMove = (e: MouseEvent) => {
      last = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(flush);
    };
    el.addEventListener("mousemove", onMove);
    return () => {
      el.removeEventListener("mousemove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [hoverMarker, wrapRef, store]);

  if (!hoverMarker || !hoverPos) return null;
  return (
    <div
      className="pointer-events-none absolute z-[46] w-[212px] rounded-lg bg-[var(--glass-bg-strong)] px-3.5 py-3 shadow-[0_12px_30px_rgba(16,28,54,.22)] ring-1 ring-[rgba(16,28,54,.08)]"
      style={{
        // 커서 오른쪽 아래가 기본. 화면 끝에 닿으면 반대편으로 접는다.
        left: Math.min(hoverPos.x + 16, Math.max(8, hoverPos.w - 220)),
        top: Math.min(hoverPos.y + 16, Math.max(8, hoverPos.h - 180)),
      }}
    >
      <div className="truncate t-body font-bold text-ink">{hoverMarker.label}</div>
      {/* [1009 · C] 등락 표기 표준 — 상승 ▲ 빨강 · 하락 ▼ 파랑 · ±0.05% 미만 "보합"(lib/format/delta, 토큰 --up/--down).
          예전엔 하락을 text-primary 로 칠해 테마를 탔고(/map 은 파랑이라 티가 안 났을 뿐), 소수 둘째 자리("▲0.52%")와
          기준 없는 %였다. 비교 기준을 붙인다 — 지역 마커는 한국부동산원 월간 변동률("전월 대비"), 단지 마커는 거래가 있던
          바로 앞 달 평균과의 비교(app/map/page.tsx pctDelta — 달이 비면 더 앞 달)라 "직전 거래월 대비".
          "시세 준비 중" → 실거래만 있는 곳이라 "최근 실거래 없음". */}
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="t-section text-primary tabular-nums">
          {hoverMarker.priceLabel ?? "최근 실거래 없음"}
        </span>
        {hoverMarker.momPct !== undefined && Number.isFinite(hoverMarker.momPct) && (
          <span className={`t-sub font-bold tabular-nums ${DELTA_CLASS[deltaDir(hoverMarker.momPct) ?? "flat"]}`}>
            {deltaText(hoverMarker.momPct)}
            <span className="ml-1 t-caption font-medium text-text-3">
              {hoverMarker.id.startsWith("region:") ? "전월 대비" : "직전 거래월 대비"}
            </span>
          </span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-[rgba(16,28,54,.07)] pt-2">
        <div>
          <div className="t-caption text-text-3">세대수</div>
          <div className="t-sub font-bold text-ink">
            {hoverMarker.households ? hoverMarker.households.toLocaleString("ko-KR") : "—"}
          </div>
        </div>
        <div>
          <div className="t-caption text-text-3">준공</div>
          <div className="t-sub font-bold text-ink">
            {hoverMarker.buildYear ?? "—"}
          </div>
        </div>
        <div>
          <div className="t-caption text-text-3">평균 전용</div>
          <div className="t-sub font-bold text-ink">
            {hoverMarker.avgAreaM2 ? `${Math.round(hoverMarker.avgAreaM2)}㎡` : "—"}
          </div>
        </div>
      </div>
      {/* [1053] 대장 · 실거래 한 줄 — 난방 · 세대당 주차 · 동 수 · 6개월 매매 · 시공사(값 있는 것만) */}
      {hoverMarker.hoverFacts && hoverMarker.hoverFacts.length > 0 && (
        <p className="mt-1.5 t-caption leading-snug text-text-2">{hoverMarker.hoverFacts.join(" · ")}</p>
      )}
    </div>
  );
}
