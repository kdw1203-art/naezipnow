/**
 * [1219 · 13 · 14] 좌표 → 가장 가까운 단지 하나 — 30초 노트의 "지금 여기: ○○ ›" · "사진 위치: ○○ · 채우기".
 *
 * 재료는 지도 고르기(NoteMapPick)와 같은 /api/map/clusters(포인트 모드 · 단지 id·이름·좌표)다 — 새 API 를 만들지 않는다.
 * 좌표 둘레 ±NEAR_RADIUS_M 상자를 포인트 줌으로 묻고, 그 안에서 직선거리로 가장 가까운 단지를 고른다(반경 밖이면 없음).
 * 이 모듈은 작성 화면이 지연 조각(QuickLocHint)으로만 부른다(/notes/new 첫 로드 예산 470KB).
 */
import { decodeNameIdSafe } from "@/lib/seo/complex-slug";
import { POINT_MODE_MIN_ZOOM } from "@/lib/map/pick-zoom";

export type LatLng = { lat: number; lng: number };
export type NearPoint = { id: string; name: string; lat: number; lng: number };
/** 작성 화면 위치(NoteLocationSearch 의 NoteLocation 과 같은 모양) */
export type NearLocation = { aptName: string; region: string; complexId: string; lat: number; lng: number };

/** 이 거리(미터) 안의 단지만 "여기"라고 말한다 — 단지 하나 둘레(대략 정문~끝 동) */
export const NEAR_RADIUS_M = 400;

/** 국내 좌표인가(지도 고르기와 같은 상자) */
export function inKorea(p: LatLng | null | undefined): p is LatLng {
  return (
    !!p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    p.lat >= 33 &&
    p.lat <= 39 &&
    p.lng >= 124 &&
    p.lng <= 132
  );
}

/** 두 좌표 사이 직선거리(미터 · 하버사인) */
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 좌표 둘레 상자(반경 m) — /api/map/clusters 의 minLat·maxLat·minLng·maxLng */
export function nearBox(at: LatLng, m: number = NEAR_RADIUS_M) {
  const dLat = m / 111_320;
  const dLng = m / (111_320 * Math.max(0.2, Math.cos((at.lat * Math.PI) / 180)));
  return { minLat: at.lat - dLat, maxLat: at.lat + dLat, minLng: at.lng - dLng, maxLng: at.lng + dLng };
}

/** 목록에서 가장 가까운 단지(반경 밖 · 모양이 틀린 항목은 버린다) */
export function nearestPoint(at: LatLng, points: readonly unknown[], maxM: number = NEAR_RADIUS_M): NearPoint | null {
  let best: { p: NearPoint; d: number } | null = null;
  for (const raw of points) {
    const o = raw as Partial<NearPoint> | null;
    if (!o || typeof o.id !== "string" || !o.id || typeof o.name !== "string" || !o.name.trim()) continue;
    if (typeof o.lat !== "number" || typeof o.lng !== "number") continue;
    const p: NearPoint = { id: o.id, name: o.name.trim(), lat: o.lat, lng: o.lng };
    if (!inKorea(p)) continue;
    const d = distanceM(at, p);
    if (d <= maxM && (!best || d < best.d)) best = { p, d };
  }
  return best ? best.p : null;
}

/** 상세 응답의 city·district → "서울 강남구"(지도 고르기 · suggest 와 같은 규칙) */
export function regionFromDetail(raw: unknown): string {
  const c = (raw as { complex?: { city?: unknown; district?: unknown } } | null)?.complex;
  const city = typeof c?.city === "string" ? c.city.trim() : "";
  const district = typeof c?.district === "string" ? c.district.trim() : "";
  if (!city) return district;
  return !district || city === district ? city : `${city} ${district}`;
}

/** 단지 점 → 작성 화면 위치. 지역은 id(name-id)에서 풀고, 안 풀리면 ""(부르는 쪽이 상세 응답으로 채운다) */
export function pointToLocation(p: NearPoint): NearLocation {
  const dec = decodeNameIdSafe(p.id);
  return { aptName: dec?.name || p.name, region: dec?.region ?? "", complexId: p.id, lat: p.lat, lng: p.lng };
}

/** 좌표 → 가장 가까운 단지(없음 · 실패 = null). 같은 좌표(소수 5자리 ≈ 1m)는 한 번만 묻는다 */
const cache = new Map<string, Promise<NearPoint | null>>();
export function findNearestComplex(at: LatLng, fetcher: typeof fetch = fetch): Promise<NearPoint | null> {
  if (!inKorea(at)) return Promise.resolve(null);
  const key = `${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const b = nearBox(at);
  const qs = new URLSearchParams({
    minLat: String(b.minLat),
    maxLat: String(b.maxLat),
    minLng: String(b.minLng),
    maxLng: String(b.maxLng),
    zoom: String(Math.max(POINT_MODE_MIN_ZOOM, 16)),
  });
  const p = fetcher(`/api/map/clusters?${qs.toString()}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { points?: unknown } | null) => (Array.isArray(j?.points) ? nearestPoint(at, j.points) : null))
    .catch(() => null);
  cache.set(key, p);
  return p;
}
