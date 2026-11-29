"use client";
/* [1122 → 1123 → 1213 · 다른 지역 찾기] 지역 화면 탭 줄 오른쪽 "바꾸기" 단추 하나.
   1123 은 탭 줄 아래에 늘 보이는 검색칸 + "지도로 찾기" 단추 한 줄을 두었다(소유자 2026-11-10 "한 지역만").
   소유자 2026-11-29 "1줄 이상은 1줄로 · 기능 레이어가 너무 깊지 않게" — 그 한 줄을 탭 줄 오른쪽 단추로 접고,
   누르면 검색칸(시 · 구 · 동 · 치는 즉시)과 지도(RegionMapPicker: 시/도 필터 · 실지도 말풍선)가 **한 번에** 펼친다(한 겹 · 두 번 누를 일 없음).
   지도 SDK 는 펼칠 때만 받는다. 고르면 지금 보던 탭 그대로 그 지역으로(lib/region/region-switch). 동을 고르면 동 실거래 화면으로. */
import { useId, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/app/components/Icon";
import { RegionMapPicker } from "@/app/components/region/RegionMapPicker";
import { RegionSearchBox } from "@/app/analysis/region-search-box";
import type { RegionMapMarker } from "@/lib/region/region-map";

export function RegionSwitcher({
  markers,
  currentName,
  defaultSido,
  children,
  trailing,
}: {
  markers: RegionMapMarker[];
  currentName: string;
  defaultSido: string | null;
  /** 단추 왼쪽에 놓일 탭 줄(서버 조각) */
  children?: ReactNode;
  /** [1215] 탭 줄과 "바꾸기" 사이 작은 단추(지역 화면의 새 소식 알림 벨) — 같은 줄 · 같은 밑줄 */
  trailing?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const regions = useMemo(
    () => markers.map((m) => ({ id: m.id, name: m.name, sido: m.sido, label: `${m.sido} ${m.name}`, href: m.href, keys: m.keys ?? [] })),
    [markers],
  );
  return (
    <>
      <div className="flex items-stretch">
        {children}
        {trailing}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? "지역 바꾸기 닫기" : `${currentName} 말고 다른 지역으로 바꾸기`}
          className="press flex min-h-10 shrink-0 items-center gap-1 border-b border-border px-2 t-sub font-bold text-primary"
        >
          <Icon name={open ? "x" : "search"} size={14} />
          {open ? "닫기" : "바꾸기"}
        </button>
      </div>
      {open && (
        <div id={panelId} className="mt-2 flex flex-col gap-2">
          <div className="md:max-w-[360px]">
            <RegionSearchBox regions={regions} pickIds={[]} />
          </div>
          <RegionMapPicker
            markers={markers}
            label={`${currentName} 말고 다른 지역 고르기 지도`}
            valueLabel="고르면 같은 화면 그대로 그 지역으로"
            defaultSido={defaultSido}
            heightClass="h-[440px] max-md:h-[360px]"
            hideSearch
          />
        </div>
      )}
    </>
  );
}
