/* [1222 · 23] 폰 지도 "목록 보기" — 보이는 지도 화면을 따르는 목록 + 정렬 두 가지(순수 함수 · 테스트 공용).
   운영 실측(폰): 목록 머리가 늘 "서울 단지 30" 이었다. 서버가 구운 전국 거래량 상위 30곳(시드)에 최빈 시/도 이름을 붙인 것이라
   지도를 부산으로 옮겨도 머리는 "서울"이었고, 확대해 화면 인기 단지(/api/map/popular · 10곳)로 바뀐 뒤에도 "서울 단지 10" 이었다.
   이제 ① 머리 이름은 목록이 실제로 무엇인지(화면 기준 / 전국 인기) ② 화면 안 단지 점(/api/map/clusters 가 이미 준 포인트 ·
   새 조회 없음)을 인기 목록 뒤에 이어 붙인다 ③ 정렬 "거래 많은 순 / 가격순"(거래 수 = 최근 거래 건수 필드). */

export type MobileListSort = "trades" | "price";

export const MOBILE_LIST_SORTS: ReadonlyArray<{ id: MobileListSort; label: string }> = [
  { id: "trades", label: "거래 많은 순" },
  { id: "price", label: "가격순" },
];

export interface ListBounds {
  swLat: number;
  swLng: number;
  neLat: number;
  neLng: number;
}

/** 지도 포인트(클러스터 API · 점 모드) 중 목록이 쓰는 칸만 */
export interface ListPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  avgPriceManwon?: number;
  avgAreaM2?: number;
  buildYear?: number;
  households?: number;
  recentTrades?: number;
  txCount?: number;
}

/** 목록 카드 한 칸 — app/map/map-client DanjiItem 과 같은 모양(구조 타입으로 맞춘다 · lib 는 app 을 import 하지 않는다) */
export interface ListItemShape {
  id: string;
  name: string;
  note: string | null;
  meta: string;
  price: string;
  delta: string;
  deltaTone: "up" | "down" | "flat";
  size: string;
  lat: number;
  lng: number;
  avgPriceWon: number | null;
  momPct: number | null;
  areaM2: number | null;
  buildYear: number | null;
  households: number | null;
  buildingType: string | null;
  trades: never[];
  latestYm: string | null;
  latestDealCount: number | null;
}

/** 만원 → "12.3억" / "8,200만" / "—" — 화면 인기 단지 변환(map-client schedulePopularFetch)과 같은 표기 */
export function listPriceLabel(manwon: number | null | undefined): string {
  if (manwon == null || !Number.isFinite(manwon) || manwon <= 0) return "—";
  return manwon >= 10_000 ? `${(manwon / 10_000).toFixed(1)}억` : `${Math.round(manwon).toLocaleString("ko-KR")}만`;
}

export function inBounds(p: { lat: number; lng: number }, b: ListBounds): boolean {
  return p.lat >= b.swLat && p.lat <= b.neLat && p.lng >= b.swLng && p.lng <= b.neLng;
}

/** 포인트 하나 → 목록 카드. 거래 수는 최근 거래(recentTrades) — 없으면 평당가 표본 수(txCount) */
export function pointToListItem(p: ListPoint): ListItemShape {
  const manwon = p.avgPriceManwon != null && Number.isFinite(p.avgPriceManwon) ? p.avgPriceManwon : null;
  const deals = p.recentTrades ?? p.txCount;
  return {
    id: p.id,
    name: p.name,
    note: null,
    meta: p.buildYear ? `${p.buildYear}년` : "",
    price: listPriceLabel(manwon),
    delta: "",
    deltaTone: "flat",
    size: p.avgAreaM2 != null && Number.isFinite(p.avgAreaM2) ? `${Math.round(p.avgAreaM2)}㎡` : "",
    lat: p.lat,
    lng: p.lng,
    avgPriceWon: manwon !== null ? Math.round(manwon * 10_000) : null,
    momPct: null,
    areaM2: p.avgAreaM2 ?? null,
    buildYear: p.buildYear ?? null,
    households: p.households ?? null,
    buildingType: null,
    trades: [],
    latestYm: null,
    latestDealCount: deals != null && Number.isFinite(deals) && deals > 0 ? deals : null,
  };
}

/**
 * 화면 안 포인트를 목록 뒤에 잇는다 — 이미 목록에 있는 id · 화면 밖 · keep 이 거른 점은 뺀다. 목록 순서는 그대로(앞이 인기 순위).
 * keep: 지도 마커와 같은 조건(범위 · 단지 조건 · 출퇴근)을 호출부가 건넨다.
 */
export function appendViewportPoints<T extends { id: string }, P extends ListPoint>(
  base: readonly T[],
  points: readonly P[],
  bounds: ListBounds,
  toItem: (p: P) => T,
  keep: (p: P) => boolean = () => true,
): T[] {
  const have = new Set(base.map((d) => d.id));
  const out = [...base];
  for (const p of points) {
    if (!p.id || !p.name || have.has(p.id)) continue;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || !inBounds(p, bounds)) continue;
    if (!keep(p)) continue;
    have.add(p.id);
    out.push(toItem(p));
  }
  return out;
}

/** 정렬 — 거래 많은 순(최근 거래 건수 내림차순) · 가격순(평균 매매가 높은 순). 모르는 값은 맨 뒤 · 같으면 원래 순서 */
export function sortMobileList<T extends { latestDealCount: number | null; avgPriceWon: number | null }>(
  list: readonly T[],
  sort: MobileListSort,
): T[] {
  const key = (d: T): number | null => (sort === "price" ? d.avgPriceWon : d.latestDealCount);
  return list
    .map((d, i) => ({ d, i, k: key(d) }))
    .sort((a, b) => {
      const ak = a.k != null && Number.isFinite(a.k) ? a.k : null;
      const bk = b.k != null && Number.isFinite(b.k) ? b.k : null;
      if (ak === null && bk === null) return a.i - b.i;
      if (ak === null) return 1;
      if (bk === null) return -1;
      return bk - ak || a.i - b.i;
    })
    .map((x) => x.d);
}

/** 목록 머리 이름 — 화면 기준이면 "이 지역 단지", 줌아웃(전국 시드)이면 "전국 인기 단지". 예전 "서울 단지"(최빈 시/도)는 쓰지 않는다 */
export function mobileListTitle(scope: "viewport" | "nationwide"): string {
  return scope === "viewport" ? "이 지역 단지" : "전국 인기 단지";
}
