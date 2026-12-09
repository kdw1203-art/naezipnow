"use client";
/* [1111 · 지도 중심 개편] 지역 시세 분석의 고르는 자리 — 검색칸 + [표 | 지도] 보기.
   표(시/도 필터 · 서버가 그린 판)는 1110 그대로, 지도는 RegionMapPicker(실지도 위 말풍선 = 평균 매매가 · 시/도 칩 · 검색). 검색칸의
   "지도로 찾기"는 /map 으로 나가지 않고 여기서 지도 보기로 바꾼다. 처음은 표(서버 HTML · 크롤) — 지도 SDK 는 지도 보기를 고를 때만 받는다. */

import { useState, type ReactNode } from "react";
import nextDynamic from "next/dynamic";
import { RegionSearchBox } from "./region-search-box";
import { SidoFilter } from "./sido-filter";
import type { RegionSiseRegion } from "@/lib/region/region-sise";
import type { RegionMapMarker } from "@/lib/region/region-map";

/* [1255 · E] 지도 보기(RegionMapPicker · 말풍선 판정 region-map · NaverMapLazy)는 "지도" 단추를 누른 뒤에만 그려진다 —
   AI 분석 첫 화면(searchOnly)은 아예 그리지 않는데도 정적 import 라 /analysis 첫 JS 에 약 5KB 가 실렸다. 누를 때 받는다.
   자리는 같은 높이 — 시/도 칩 줄(폰은 칩 + 검색칸) + 지도(RegionMapPicker 기본 heightClass). 받는 동안 아래가 뛰지 않게. */
const RegionMapPicker = nextDynamic(
  () => import("@/app/components/region/RegionMapPicker").then((m) => m.RegionMapPicker),
  {
    ssr: false,
    loading: () => (
      <div aria-hidden className="flex flex-col gap-2.5">
        <div className="h-[34px] rounded-xl bg-bg max-md:h-[80px]" />
        <div className="h-[600px] animate-pulse rounded-2xl bg-bg max-md:h-[420px]" />
      </div>
    ),
  },
);

export function RegionSiseClient({
  regions,
  markers,
  sidos,
  counts,
  panels,
  autoFocus = false,
  searchOnly = false,
}: {
  regions: RegionSiseRegion[];
  markers: RegionMapMarker[];
  sidos: string[];
  counts: number[];
  panels: ReactNode[];
  autoFocus?: boolean;
  /** [1209] 검색칸만(표 · 지도 보기 없음) — AI 분석 첫 화면. "지도로 찾기"는 지역 시세 분석 화면의 지도 보기로 보낸다 */
  searchOnly?: boolean;
}) {
  const [view, setView] = useState<"table" | "map">("table");
  const seg = (v: "table" | "map", label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === v}
      onClick={() => setView(v)}
      className={`chip t-sub px-3 py-1.5 font-bold transition-colors ${view === v ? "chip-active" : "border border-line bg-surface text-text-2"}`}
    >
      {label}
    </button>
  );
  if (searchOnly) {
    return (
      <div className="card rounded-2xl p-3.5">
        <RegionSearchBox regions={regions} autoFocus={autoFocus} onMapClick={() => window.location.assign("/analysis/timing")} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="card rounded-2xl p-3.5">
        <RegionSearchBox regions={regions} autoFocus={autoFocus} onMapClick={() => setView("map")} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <div role="tablist" aria-label="보기" className="flex gap-1.5">
          {seg("table", "표")}
          {seg("map", "지도")}
        </div>
      </div>
      {view === "table" ? (
        <SidoFilter sidos={sidos} counts={counts} panels={panels} />
      ) : (
        <RegionMapPicker markers={markers} label="지역 시세 분석 지도" valueLabel="말풍선 = 평균 매매가(한국부동산원) · 없으면 시장 온도" defaultSido="서울" />
      )}
    </div>
  );
}
