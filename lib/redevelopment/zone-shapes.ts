/* [1161 · 정비구역 경계] 서울특별시 「서울시 의제처리구역 위치정보」(서울 열린데이터광장 OA-20957 · 2026-09)의 정비구역 도형을
   지도에 그린다. 자료는 public/data/seoul-zone-shapes.json(좌표 변환 · 화면용 단순화만 한 것 · 법적 효력 없는 참고 자료).
   **지금 진행 중인 구역만** 그린다 — 지도에 찍힌 구역(정리본 40곳 + 국토교통부 목록)의 점이 도형 안에 있거나, 이름이 같고 가까울 때만 짝짓는다.
   순수 규칙(server-only · React 없음) — 지도 화면 · node:test 가 같이 쓴다. */
import { sameZoneKey, zoneNameKey } from "./zone-locate";

export type ZoneShape = { n: string; k: string; c: [number, number]; a: number; p: number[] };
export type ZoneShapeFile = { meta: { source: string; asOf: string; note: string }; zones: ZoneShape[] };

export const ZONE_SHAPES_URL = "/data/seoul-zone-shapes.json";
/* [1206] 서울 밖은 브이월드 지구단위계획구역(정비사업 이름) 참고 경계 — lib/redevelopment/vworld-zone-shapes */
export const ZONE_SHAPES_CREDIT = "구역 경계 서울특별시 의제처리구역 위치정보(2026-09) · 서울 밖 국토교통부 도시계획정보(지구단위계획구역) · 법적 효력 없는 참고 자료";

/** 점이 고리 안에 있나 — p 는 [경도, 위도, 경도, 위도 …] */
export function pointInShape(lng: number, lat: number, p: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 두 점 사이 거리(m) — 서울 위도 기준 평면 근사(수 km 안에서 충분) */
export function roughMeters(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const dx = (aLng - bLng) * 88_000;
  const dy = (aLat - bLat) * 111_000;
  return Math.hypot(dx, dy);
}

/** 이름으로 짝지을 때 허용하는 거리 — 구역 대표점과 도형 중심 사이 */
export const SHAPE_NAME_MATCH_M = 1200;

/* [1256 · C] 지도 반응(INP) — 지도를 멈출 때마다 구역 목록이 새로 와 redevShown → redevMatched 가 다시 돌고,
   구역마다 도형 수천 개를 훑으며 도형 이름 열쇠(zoneNameKey · 정규식 두 번)를 매번 새로 만들었다(폰 4배 감속 실측 한 번에 약 640ms 중 580ms).
   ① 도형 이름 열쇠는 도형마다 한 번만 만든다 ② 같은 도형 배열 · 같은 구역(이름 · 좌표)의 짝짓기 결과는 다시 쓴다.
   도형 배열(zoneShapes 상태)은 늘 새 배열로 바뀌고(setZoneShapes([...])) 고쳐 쓰지 않는다 — 배열이 바뀌면 결과도 새로 만든다.
   길이가 달라지면(누가 push 했다면) 그 배열의 결과를 버린다. 결과는 예전과 같다(같은 입력 → 같은 도형). */
const shapeKeyMemo = new WeakMap<ZoneShape, string>();
function shapeNameKey(s: ZoneShape): string {
  let k = shapeKeyMemo.get(s);
  if (k === undefined) {
    k = zoneNameKey(s.n);
    shapeKeyMemo.set(s, k);
  }
  return k;
}
const matchMemo = new WeakMap<readonly ZoneShape[], { len: number; hits: Map<string, ZoneShape | null> }>();

/** 구역 하나의 도형 찾기 — **이름이 같은 도형만**: ① 점을 품는 것(가장 작은 것) ② 가까운 것. 없으면 null(그리지 않는다).
    이름이 다른데 점만 안에 든 도형은 쓰지 않는다 — 대표점이 근사값이라 옆 구역에 들 수 있다(실측: 장위4 → 장위8). */
export function matchZoneShape(zone: { name: string; lat: number; lng: number }, shapes: readonly ZoneShape[]): ZoneShape | null {
  let memo = matchMemo.get(shapes);
  if (!memo || memo.len !== shapes.length) {
    memo = { len: shapes.length, hits: new Map() };
    matchMemo.set(shapes, memo);
  }
  const memoKey = `${zone.name}\u0000${zone.lat}\u0000${zone.lng}`;
  const cached = memo.hits.get(memoKey);
  if (cached !== undefined) return cached;
  const found = matchZoneShapeUncached(zone, shapes);
  memo.hits.set(memoKey, found);
  return found;
}

function matchZoneShapeUncached(zone: { name: string; lat: number; lng: number }, shapes: readonly ZoneShape[]): ZoneShape | null {
  const key = zoneNameKey(zone.name);
  let insideNamed: ZoneShape | null = null;
  let near: { s: ZoneShape; d: number } | null = null;
  for (const s of shapes) {
    const d = roughMeters(zone.lng, zone.lat, s.c[0], s.c[1]);
    if (d > 3000) continue;
    const named = sameZoneKey(key, shapeNameKey(s)) !== null;
    if (pointInShape(zone.lng, zone.lat, s.p)) {
      if (named && (!insideNamed || s.a < insideNamed.a)) insideNamed = s;
    } else if (named && d <= SHAPE_NAME_MATCH_M && (!near || d < near.d)) near = { s, d };
  }
  return insideNamed ?? near?.s ?? null;
}

/** [1166] 지번을 못 찾은 구역의 위치 — **이름이 꼭 같은 도형이 서울 전체에 하나뿐일 때만** 그 도형의 중심을 쓴다.
    둘 이상이면 고르지 않는다(null). 호출하는 쪽이 그 좌표의 자치구를 한 번 더 확인한다(역지오코딩). */
export function uniqueShapeCenter(zoneName: string, shapes: readonly ZoneShape[]): { lng: number; lat: number; shapeName: string } | null {
  const key = zoneNameKey(zoneName);
  if (key.length < 3) return null;
  let hit: ZoneShape | null = null;
  for (const s of shapes) {
    if (sameZoneKey(key, shapeNameKey(s)) !== "eq") continue;
    if (hit && roughMeters(hit.c[0], hit.c[1], s.c[0], s.c[1]) > 600) return null;
    if (!hit || s.a > hit.a) hit = s;
  }
  return hit ? { lng: hit.c[0], lat: hit.c[1], shapeName: hit.n } : null;
}

/* [1203] 서울 전역 구역 — 재개발닷컴처럼 지도에 구역이 다 보이게. 도형 자료(2,336곳)에는 끝난 구역도 섞여 있어(지정 이력),
   진행 중 목록과 짝지어지지 않은 도형은 **옅은 회색 점선**으로만 그린다(진행 여부 미확인이라고 범례에 적는다). */
export const ZONE_HISTORY_COLOR = "#8e8e93";
export const ZONE_HISTORY_LABEL = "지정 이력 구역 · 진행 여부 미확인";

/** 짝지어지지 않은 도형 중 화면 안(경계 상자가 겹치는)에 있는 것 — bounds 가 없으면 전부 */
export function historyShapesIn(
  shapes: readonly ZoneShape[],
  used: ReadonlySet<ZoneShape>,
  bounds: { swLat: number; swLng: number; neLat: number; neLng: number } | null,
  limit = 1500,
): ZoneShape[] {
  const out: ZoneShape[] = [];
  for (const s of shapes) {
    if (used.has(s)) continue;
    if (bounds) {
      const [lng, lat] = s.c;
      /* 중심점이 화면 안(작은 여유 포함)일 때만 — 구역은 수백 m 라 중심 기준이면 충분 */
      const padLat = (bounds.neLat - bounds.swLat) * 0.1;
      const padLng = (bounds.neLng - bounds.swLng) * 0.1;
      if (lat < bounds.swLat - padLat || lat > bounds.neLat + padLat || lng < bounds.swLng - padLng || lng > bounds.neLng + padLng) continue;
    }
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}
