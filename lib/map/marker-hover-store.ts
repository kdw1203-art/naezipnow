/* [1256 · C] 지도 반응(INP) — 마커 호버 저장소. 지도 화면(app/map/map-client)이 한 번 만들어 호버 카드(app/map/MarkerHoverCard)와 나눠 갖는다.
   set 은 구독한 카드의 상태만 바꾼다 — 예전처럼 지도 화면 상태(hoverMarker)를 바꿔 화면 전체를 다시 그리지 않는다.
   순수 모듈(React 없음) — node:test 가 그대로 부른다(tests/unit/perf-1256-c). */

export type MarkerHoverListener<T> = (m: T | null) => void;

export type MarkerHoverStore<T> = {
  /** 마지막으로 넘긴 마커(없으면 null) — 카드가 붙을 때 처음 값 */
  get: () => T | null;
  /** 마커에 올라감 · 내려옴(null). 구독자에게 그대로 넘긴다(같은 값이어도 — 예전 setState 와 같은 규칙은 받는 쪽이 정한다) */
  set: (m: T | null) => void;
  subscribe: (fn: MarkerHoverListener<T>) => () => void;
};

export function createMarkerHoverStore<T>(): MarkerHoverStore<T> {
  let cur: T | null = null;
  const subs = new Set<MarkerHoverListener<T>>();
  return {
    get: () => cur,
    set: (m) => {
      cur = m;
      for (const fn of subs) fn(m);
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}
