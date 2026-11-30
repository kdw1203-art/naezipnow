"use client";

import { useEffect, useState } from "react";
import { AreaTextLazy as AreaText } from "./AreaTextLazy";

/* [1219 · 27] 단지 머리를 지나 내려가면 사이트 머리 바로 아래에 얇은 한 줄(단지명 · 최근 실거래가).
   긴 화면 중간에서도 "어느 단지의 얼마짜리 이야기인지"가 손에 남게. 누를 곳은 없다(정보 한 줄 — 같은 이름 · 값은 머리 · 그래프가
   이미 말하므로 스크린리더에는 숨긴다 · aria-hidden).
   · 보이는 조건: 머리 끝 표식(sentinelId)이 화면 위로 지나갔을 때(IntersectionObserver · 스크롤 핸들러 없음).
   · 폰(md 미만)은 실거래 그래프 카드가 화면에 있는 동안 숨는다 — 그 카드의 타입 탭이 같은 자리에 sticky 로 붙는다(겹침 금지).
   · lg 이상은 그리지 않는다 — 오른쪽 레일 위 요약 카드(ComplexRail · [1219 · 30])가 같은 값을 붙여 둔다(같은 사실 한 번).
   · 모션 최소화면 미끄러짐 없이 바로 나타난다(motion-reduce:transition-none).
   본체는 MobileActionBarLazy 가 처음 스크롤(또는 한가할 때)에 따로 받는다 — 첫 로드 JS 밖. */
export function ComplexMiniBar({
  name,
  price,
  typeM2,
  sentinelId,
  hideWhileId,
}: {
  name: string;
  /** 최근 실거래가 글("3억 9,900만") — 실거래가 없으면 null(이름만) */
  price: string | null;
  typeM2: number | null;
  /** 머리 끝 표식 id */
  sentinelId: string;
  /** 폰에서 이 요소가 화면에 있는 동안 숨는다(그래프 카드의 sticky 타입 탭) */
  hideWhileId?: string;
}) {
  const [past, setPast] = useState(false);
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const mark = document.getElementById(sentinelId);
    const trend = hideWhileId ? document.getElementById(hideWhileId) : null;
    if (!mark) return;
    const phone = window.matchMedia("(max-width: 767px)");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        /* 표식이 화면 **위로** 지나갔을 때만(아래에 있어 안 보이는 경우는 아님) */
        if (e.target === mark) setPast(!e.isIntersecting && e.boundingClientRect.top < 0);
        else setCovered(e.isIntersecting && phone.matches);
      }
    });
    io.observe(mark);
    if (trend) io.observe(trend);
    return () => io.disconnect();
  }, [sentinelId, hideWhileId]);

  const shown = past && !covered;
  return (
    <div
      aria-hidden="true"
      data-noprint
      className={`pointer-events-none fixed inset-x-0 z-40 px-3.5 transition duration-200 motion-reduce:transition-none md:px-5 lg:hidden ${
        shown ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
      }`}
      /* 사이트 머리(위 여백 max(14px, 세이프에어리어 + 8px) + 48px · md 56px) 바로 아래 */
      style={{ top: "calc(max(14px, env(safe-area-inset-top, 0px) + 8px) + 52px)" }}
    >
      <div className="mx-auto flex max-w-[1240px] items-baseline gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 shadow-[var(--shadow-md)] md:mt-2">
        <span className="min-w-0 truncate t-sub font-bold text-ink">{name}</span>
        {price && (
          <span className="ml-auto shrink-0 t-sub tabular-nums text-text-2">
            {typeM2 != null && (
              <span className="text-text-3">
                <AreaText unitM2={typeM2} />{" "}
              </span>
            )}
            <span className="t-num font-bold text-ink">{price}</span>
          </span>
        )}
      </div>
    </div>
  );
}

export default ComplexMiniBar;
