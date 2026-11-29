"use client";
/* [1215 · 동네 홈 고르기] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 기능은 2번 안에".
   시 · 도 칩 줄 + 검색칸 + 지도(실패하면 "지도 불러오기 실패 · 목록으로 고르기" 문구 + 구 격자) → **검색칸 하나**(치는 즉시 제안 8곳).
   지도 SDK 를 받지 않으므로 실패 문구가 설 자리도 없다. 고르면 그 동네 홈(/town/[id]). 키보드 ↑↓ · Enter · Esc.
   규칙(lib/region/region-map filterRegionMarkers): 앞 일치 먼저 · 두 글자부터 포함 일치. 값(글 n)은 서버가 센 것만. */
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { filterRegionMarkers, type RegionMapMarker } from "@/lib/region/region-map";

export function TownHomeSearch({ markers }: { markers: RegionMapMarker[] }) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const hits = useMemo(() => filterRegionMarkers(markers, q, 8), [markers, q]);
  const open = q.trim().length > 0;
  return (
    <div className="relative md:max-w-[360px]">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-3" aria-hidden="true">
        <Icon name="search" size={16} />
      </span>
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            router.push(hits[active].href);
          } else if (e.key === "Escape") setQ("");
        }}
        placeholder="동네 이름(시 · 구)"
        aria-label="동네 홈 검색"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className="w-full rounded-xl border border-line bg-surface py-2.5 pl-9 pr-3 t-body font-bold text-ink outline-none focus:border-primary"
      />
      {open && (
        <div className="card absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl p-1">
          {hits.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="동네 홈 검색 결과" className="m-0 flex list-none flex-col p-0">
              {hits.map((m, i) => (
                <li key={m.id} role="option" aria-selected={i === active}>
                  <Link
                    href={m.href}
                    className={`flex min-h-10 items-center justify-between gap-2 rounded-lg px-3 no-underline hover:bg-bg ${i === active ? "bg-bg" : ""}`}
                  >
                    <span className="t-body font-bold text-ink">
                      {m.sido} {m.name}
                    </span>
                    {m.value ? <span className="t-caption t-num text-text-3">{m.value}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p id={listId} className="m-0 px-3 py-2 t-caption text-text-3">
              맞는 동네 없음
            </p>
          )}
        </div>
      )}
    </div>
  );
}
