"use client";

import { useEffect, useMemo, useState } from "react";
import { useRecentComplexes } from "@/app/components/RecentComplexes";
import { readRecentRegions } from "@/lib/client/recent-viewed";
import { recentRegionChips } from "./recent-region-chips";

/* [1219 · 24] 노트 목록 — 최근 본 지역 칩 한 줄(최대 3칸). 누르면 목록이 그 지역으로 걸린다(다시 누르면 풀린다).
   라벨 규칙은 ./recent-region-chips(순수). 기록이 없거나 목록에 맞는 지역이 없으면 줄 자체를 그리지 않는다.
   노트 목록(/notes) 번들이 상한에 붙어 있어 notes-feed-client 가 ssr:false 청크로 받는다. */
export function RecentRegionChips({
  noteRegions,
  value,
  onPick,
}: {
  noteRegions: ReadonlyArray<string | null | undefined>;
  value: string | null;
  onPick: (label: string | null) => void;
}) {
  const { items } = useRecentComplexes();
  const [regions, setRegions] = useState<Array<{ name: string; at: number }>>([]);
  useEffect(() => {
    setRegions(readRecentRegions());
  }, []);
  const chips = useMemo(
    () =>
      recentRegionChips(
        [...items.map((c) => ({ region: c.region ?? "", at: c.at })), ...regions.map((r) => ({ region: r.name, at: r.at }))],
        noteRegions,
      ),
    [items, regions, noteRegions],
  );
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label="최근 본 지역" className="flex min-w-0 items-center gap-1.5 overflow-x-auto px-1 t-sub [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <span className="shrink-0 t-caption font-bold text-text-3">최근 본 지역</span>
      {chips.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          onClick={() => onPick(value === c ? null : c)}
          className={`chip press inline-flex h-9 shrink-0 items-center px-3 font-bold ${
            value === c ? "chip-active" : "border border-line bg-surface text-text-2"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

export default RecentRegionChips;
