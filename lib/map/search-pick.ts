/**
 * [1219 · 34] 지도 검색으로 고른 단지 — 그 핀을 다른 단지를 고를 때까지 강조한다.
 *
 * 왜: 검색에서 단지를 고르면 지도가 그리로 옮겨 가지만, 시트를 닫는 순간 핀이 다른 말풍선과 똑같아져
 * "방금 찾은 곳이 어디였지" 를 다시 찾아야 했다. 시트를 닫아도 강조는 남기고(브랜드 핀 · 선택 테두리),
 * 다른 단지를 고르거나 주소로 옮기면 푼다.
 *
 * 순수 함수만 둔다(단위검증: tests/unit/p1219-map-search.test.ts). NaverMap 은 타입만 빌린다.
 */
import type { MapMarkerData } from "@/components/map/NaverMap";

export type SearchPick = { id: string; name: string; lat: number; lng: number };

/** 좌표가 쓸 만한가 — 지오코딩 실패(NaN · 0,0)는 강조 핀을 만들지 않는다 */
export function makeSearchPick(
  id: string,
  name: string,
  lat: number | null | undefined,
  lng: number | null | undefined,
): SearchPick | null {
  if (!id) return null;
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { id, name, lat, lng };
}

/** 새 선택(selectedId)이 오면 — 같은 단지면 강조 유지, 다른 단지면 푼다. 선택이 닫힌 것(null)은 다른 선택이 아니다 */
export function keepPickFor(prev: SearchPick | null, selectedId: string | null): SearchPick | null {
  if (!prev) return null;
  if (selectedId == null) return prev;
  return prev.id === selectedId ? prev : null;
}

/** 말풍선 선택 테두리 — 열린 시트의 단지이거나 검색으로 고른 단지 */
export function isEmphasized(id: string, infoId: string | null, pickId: string | null): boolean {
  return id === infoId || (pickId != null && id === pickId);
}

/** 목록·포인트 밖이라 말풍선이 없는 고른 단지 — 브랜드 핀(선택 파문) 하나로 찍는다 */
export function pickMarker(pick: SearchPick): MapMarkerData {
  return {
    id: pick.id,
    lat: pick.lat,
    lng: pick.lng,
    label: pick.name,
    brandPin: true,
    selected: true,
    infoHtml: "",
  };
}
