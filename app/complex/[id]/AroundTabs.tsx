"use client";

/* [1213 간결 · 36] "주변" 한 칸의 칩 줄 — 학교 · 역 / 정비사업 / 입주 예정을 칩 하나로 바꿔 본다(한 단 · 접힘 안 접힘 없음).
   판은 전부 서버 HTML 에 있다(칩이 고른 것만 보이고 나머지는 hidden) — 칩 코드만 클라이언트. 빈 판은 서버(ComplexAround)가 뺀다. */
import { useState, type ReactNode } from "react";

export function AroundTabs({
  tabs,
  panels,
}: {
  tabs: readonly { key: string; label: string; sub?: string | null }[];
  /** tabs 와 같은 순서의 판(서버가 그린 조각) */
  panels: readonly ReactNode[];
}) {
  const [active, setActive] = useState(0);
  const cur = tabs[active] ?? tabs[0];
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 px-1" role="tablist" aria-label="주변">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`around-tab-${t.key}`}
            aria-selected={i === active}
            aria-controls={`around-panel-${t.key}`}
            onClick={() => setActive(i)}
            className={`chip press min-h-8 px-3 t-sub ${i === active ? "chip-active" : "border border-line bg-surface text-text-2"}`}
          >
            {t.label}
          </button>
        ))}
        {cur?.sub ? <span className="t-caption text-text-3">{cur.sub}</span> : null}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.key}
          id={`around-panel-${t.key}`}
          role="tabpanel"
          aria-labelledby={`around-tab-${t.key}`}
          hidden={i !== active}
          className="mt-2"
        >
          {panels[i]}
        </div>
      ))}
    </>
  );
}

export default AroundTabs;
