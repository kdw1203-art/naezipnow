"use client";

/* [1224] 오늘의 실거래 탭 — 세 판(거래 많은 · 최근 실거래 · 신고가)은 서버 HTML 에 모두 있고(크롤 · JS 없이도 읽힌다)
   여기서는 보이는 판만 고른다. 화면이 ISR 이라 ?tab= 은 마운트 뒤 읽는다(하이드레이션 일치 · 첫 판 = 첫 탭).
   [1225] 지역 칩(서울 · 경기·인천 · 지방, ?area=) — 카드는 data-area 를 달고 있고, 감싼 칸의 data-area-filter 로 CSS 가 거른다
   (globals.css .deal-area-scope · 카드 목록을 지역마다 다시 그리지 않는다).
   [1229 · B5] 서울을 고르면 구 묶음 칩 한 줄(전체 · 강남3구 · 마용성 · 노도강 · 그 외, ?gu=) — 같은 방식(data-gu-filter)으로 거른다.
   [1253 · 21] 서버 판(panels)은 첫 화면(서울 · 서울 전체)만 담는다. 다른 지역 · 구 묶음을 고르면(칩에 손이 닿을 때 미리) 전체 재료를
   /api/today-deals(CDN 1시간 · 한 번)에서 받아 예전 서버 판과 같은 모양(줄 목록 + 지역 · 구 묶음 빈 줄)으로 여기서 그린다 —
   받은 뒤에는 탭 · 칩 전환이 다시 CSS 거르기뿐이다. 못 받으면 그 칸에 "불러오기 실패"(첫 화면은 서버 판 그대로). */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DealRowList } from "@/app/components/deals/DealRows";
import { toDealCardView, type DealCardRow } from "@/lib/market/deal-cards-view";

type Full = { rows: DealCardRow[]; failed: boolean };

/** 예전 서버 판과 같은 모양 — 줄 목록 + 카드가 없는 지역(순위 20 안 기준) · 서울 구 묶음마다 빈 줄(CSS 가 고른 칸만 보인다) */
function buildPanels(
  rows: readonly DealCardRow[],
  tabs: readonly { kind: string }[],
  areas: readonly { area: string }[],
  gus: readonly { gu: string }[],
): Record<string, ReactNode> {
  const now = new Date();
  const out: Record<string, ReactNode> = {};
  for (const t of tabs) {
    const cards = rows.filter((r) => r.kind === t.kind).map((r) => toDealCardView(r, now));
    const emptyAreas = areas.filter((a) => !cards.some((c) => c.area === a.area && c.top));
    const emptyGus = gus.filter((g) => !cards.some((c) => c.gu === g.gu));
    out[t.kind] = (
      <>
        {cards.length > 0 && <DealRowList cards={cards} />}
        {emptyAreas.map((a) => (
          <p key={a.area} data-area={a.area} data-gu={a.area === "seoul" ? "all" : undefined} className="m-0 px-1 py-6 text-center t-sub text-text-3">
            해당 거래 없음
          </p>
        ))}
        {emptyGus.map((g) => (
          <p key={g.gu} data-area="seoul" data-gu={g.gu} className="m-0 px-1 py-6 text-center t-sub text-text-3">
            해당 거래 없음
          </p>
        ))}
      </>
    );
  }
  return out;
}

export function TodayTabs({
  tabs,
  areas,
  gus,
  panels,
}: {
  tabs: readonly { kind: string; label: string }[];
  areas: readonly { area: string; label: string }[];
  gus: readonly { gu: string; label: string }[];
  panels: Record<string, ReactNode>;
}) {
  const [active, setActive] = useState(tabs[0]?.kind ?? "");
  const [area, setArea] = useState(areas[0]?.area ?? "");
  const [gu, setGu] = useState("all");
  const [full, setFull] = useState<Full | null>(null);
  const fetching = useRef(false);
  /* 전체 재료 한 번 — 칩에 손이 닿거나(미리) 첫 화면 밖 조건이 되면. 실패했으면 다음 손짓에 다시 */
  const ensureFull = () => {
    if ((full && !full.failed) || fetching.current) return;
    fetching.current = true;
    fetch("/api/today-deals")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { rows?: DealCardRow[]; failed?: boolean } | null) => {
        setFull(Array.isArray(j?.rows) && !j?.failed ? { rows: j.rows, failed: false } : { rows: [], failed: true });
      })
      .catch(() => setFull({ rows: [], failed: true }))
      .finally(() => {
        fetching.current = false;
      });
  };
  const needsFull = area !== (areas[0]?.area ?? "") || gu !== "all";
  useEffect(() => {
    if (needsFull) ensureFull();
    // ensureFull 은 full · fetching 만 본다 — 조건이 바뀔 때만 부른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFull]);
  const fullPanels = useMemo(() => (full && !full.failed ? buildPanels(full.rows, tabs, areas, gus) : null), [full, tabs, areas, gus]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("tab");
      if (q && tabs.some((t) => t.kind === q)) setActive(q);
      const a = sp.get("area");
      if (a && areas.some((x) => x.area === a)) setArea(a);
      const g = sp.get("gu");
      if (g && gus.some((x) => x.gu === g)) setGu(g);
    } catch {
      /* 주소 접근 불가 — 첫 탭 */
    }
  }, [tabs, areas, gus]);

  const setParam = (key: string, value: string) => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set(key, value);
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {
      /* 주소 갱신 실패 — 화면만 바꾼다 */
    }
  };

  const pick = (kind: string) => {
    setActive(kind);
    setParam("tab", kind);
  };
  const pickArea = (a: string) => {
    setArea(a);
    setParam("area", a);
  };
  const pickGu = (g: string) => {
    setGu(g);
    setParam("gu", g);
  };
  /* [1232 · E1] 지역 칩 29px · 구 칩 24px → 탭 면 40px(폰 실측). 구 칩 줄은 가로 스크롤 칸이 고른 칩의 테두리(ring) 왼쪽을 잘랐다 — 테두리를 안쪽(ring-inset)으로 */
  const chip = (on: boolean) =>
    `inline-flex min-h-10 items-center rounded-full px-3.5 t-sub font-bold transition-colors ${on ? "bg-ink text-surface" : "bg-surface text-text-2 ring-1 ring-inset ring-line"}`;

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="오늘의 실거래 보기" className="flex border-b border-line">
        {tabs.map((t) => {
          const on = t.kind === active;
          return (
            <button
              key={t.kind}
              type="button"
              role="tab"
              id={`today-tab-${t.kind}`}
              aria-selected={on}
              aria-controls={`today-panel-${t.kind}`}
              onClick={() => pick(t.kind)}
              className={`-mb-px flex-1 border-b-2 py-2.5 t-body font-bold transition-colors ${on ? "border-ink text-ink" : "border-transparent text-text-3"}`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div role="group" aria-label="지역" className="flex gap-1.5" onPointerEnter={ensureFull} onFocus={ensureFull}>
        {areas.map((a) => {
          const on = a.area === area;
          return (
            <button
              key={a.area}
              type="button"
              aria-pressed={on}
              onClick={() => pickArea(a.area)}
              className={chip(on)}
            >
              {a.label}
            </button>
          );
        })}
      </div>
      {area === "seoul" && gus.length > 0 && (
        <div role="group" aria-label="서울 구" className="scroll-x-hidden-bar -mt-2 flex gap-1" onPointerEnter={ensureFull} onFocus={ensureFull}>
          {[{ gu: "all", label: "서울 전체" }, ...gus].map((g) => {
            const on = g.gu === gu;
            return (
              <button
                key={g.gu}
                type="button"
                aria-pressed={on}
                onClick={() => pickGu(g.gu)}
                className={`inline-flex min-h-10 shrink-0 items-center rounded-lg px-2.5 t-caption font-bold transition-colors ${on ? "bg-surface text-ink ring-1 ring-inset ring-ink" : "text-text-3"}`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      )}
      {tabs.map((t) => (
        <div key={t.kind} className="deal-area-scope" data-area-filter={area} data-gu-filter={area === "seoul" ? gu : "all"} role="tabpanel" id={`today-panel-${t.kind}`} aria-labelledby={`today-tab-${t.kind}`} hidden={t.kind !== active}>
          {/* 받았으면 전체 판 · 첫 화면이면 서버 판 · 그 밖은 받는 중(또는 실패) 한 줄 */}
          {fullPanels ? (
            fullPanels[t.kind]
          ) : needsFull ? (
            <p className="m-0 px-1 py-6 text-center t-sub text-text-3">{full?.failed ? "불러오기 실패 · 잠시 후 다시" : "불러오는 중"}</p>
          ) : (
            panels[t.kind]
          )}
        </div>
      ))}
    </div>
  );
}
