"use client";
/* [1215 · 이어보기] 최근 본 지역 — 기기(localStorage)에만 남는 짧은 기록 + 홈 "최근 본" 칩 줄의 재료.
   최근 본 단지는 이미 있다(lib/recent-complexes/storage · nz_recent_complexes — 단지 화면이 기록한다). 지역은 기록하는 곳이 없어
   여기 따로 둔다: 지역 화면(/region/[id])이 방문을 남기고(RegionViewRecorder), 홈 검색 아래가 단지 · 지역을 시각순으로 섞어 최대 3칸.
   규칙: 서버로 보내지 않는다(로그인 불필요 · 개인 기록) · 저장 불가(프라이빗 모드 · 꺼진 저장소)면 조용히 없음 · 같은 지역은 한 칸(최신 시각). */
import { useEffect, useState } from "react";

export const RECENT_REGIONS_KEY = "nz_recent_regions";
export const RECENT_REGIONS_MAX = 8;
/** 홈 칩 줄 칸 수 */
export const RECENT_CHIPS_MAX = 3;
/** 같은 화면에서 기록이 바뀌었을 때(다른 탭은 storage 이벤트) */
const CHANGE_EVENT = "nuguzip:recent-regions";

export type RecentRegion = { id: string; name: string; at: number };

function valid(v: unknown): v is RecentRegion {
  return (
    !!v &&
    typeof v === "object" &&
    typeof (v as RecentRegion).id === "string" &&
    (v as RecentRegion).id.length > 0 &&
    typeof (v as RecentRegion).name === "string" &&
    typeof (v as RecentRegion).at === "number"
  );
}

/** 저장된 목록 → 같은 id 한 칸(최신) · 최신순 · 상한 */
export function normalizeRecentRegions(list: readonly unknown[], max = RECENT_REGIONS_MAX): RecentRegion[] {
  const seen = new Map<string, RecentRegion>();
  for (const v of list) {
    if (!valid(v)) continue;
    const prev = seen.get(v.id);
    if (!prev || prev.at < v.at) seen.set(v.id, { id: v.id, name: v.name.trim() || v.id, at: v.at });
  }
  return [...seen.values()].sort((a, b) => b.at - a.at).slice(0, max);
}

export function readRecentRegions(): RecentRegion[] {
  try {
    const raw = window.localStorage.getItem(RECENT_REGIONS_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    return Array.isArray(arr) ? normalizeRecentRegions(arr) : [];
  } catch {
    return [];
  }
}

/** 지역 화면 방문 한 번 — 맨 앞으로(같은 지역은 시각만 새로) */
export function recordRegionView(region: { id: string; name: string }, now = Date.now()): void {
  const id = region.id.trim();
  if (!id) return;
  try {
    const next = normalizeRecentRegions([{ id, name: region.name, at: now }, ...readRecentRegions()]);
    window.localStorage.setItem(RECENT_REGIONS_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // 저장 불가 환경 — 기록 없이 지나간다
  }
}

export type RecentChip = { key: string; kind: "complex" | "region"; label: string; href: string; at: number };

/** 단지 · 지역 기록 → 시각순 칩(최대 max). 같은 이름(단지 이름 = 지역 이름)은 앞의 것 하나 */
export function mergeRecentChips(
  complexes: ReadonlyArray<{ id: string; name: string; at: number }>,
  regions: readonly RecentRegion[],
  complexHref: (id: string) => string,
  max = RECENT_CHIPS_MAX,
): RecentChip[] {
  const all: RecentChip[] = [
    ...complexes.map((c) => ({ key: `c:${c.id}`, kind: "complex" as const, label: c.name, href: complexHref(c.id), at: c.at })),
    ...regions.map((r) => ({ key: `r:${r.id}`, kind: "region" as const, label: r.name, href: `/region/${encodeURIComponent(r.id)}`, at: r.at })),
  ].sort((a, b) => b.at - a.at);
  const out: RecentChip[] = [];
  const names = new Set<string>();
  for (const c of all) {
    const n = c.label.trim();
    if (!n || names.has(n)) continue;
    names.add(n);
    out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/** 최근 본 지역 — 마운트 뒤 읽는다(서버 렌더 · 첫 그림은 빈 목록 → 하이드레이션 안전). enabled=false 면 읽지 않는다 */
export function useRecentRegions(enabled = true): RecentRegion[] {
  const [items, setItems] = useState<RecentRegion[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const load = () => setItems(readRecentRegions());
    load();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === RECENT_REGIONS_KEY) load();
    };
    window.addEventListener(CHANGE_EVENT, load);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, load);
      window.removeEventListener("storage", onStorage);
    };
  }, [enabled]);
  return items;
}
