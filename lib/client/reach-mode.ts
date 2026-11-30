/* [1219 · 50] "한 손 모드" — 큰 폰에서 위쪽 머리줄(로고 · 검색 · ☰)이 엄지에 안 닿는다.
   제안서의 "아래쪽 두 번 탭" 손짓은 화면 확대(더블 탭 줌)와 겹쳐 쓰지 않는다 — 대신 전체 메뉴 "화면 · 알림" 줄의 스위치로 켠다.
   켜면 <html data-reach="1"> · 이 기기에만 기억(localStorage nz_reach=1). 폰(md 미만)에서만 머리줄을 화면 1/3 쯤으로 내리는
   CSS 는 app/behaviors-1219.css. 그리기 전 적용은 app/layout.tsx REACH_SCRIPT(FONT_LG_SCRIPT 와 같은 모양). */
export const REACH_KEY = "nz_reach";
export const REACH_ATTR = "data-reach";

/** <head> 인라인 — 저장값이 "1" 이면 그리기 전에 html[data-reach="1"] (저장소가 막히면 아무것도 안 단다) */
export const REACH_SCRIPT =
  "(function(){try{if(localStorage.getItem('nz_reach')==='1')document.documentElement.setAttribute('data-reach','1')}catch(e){}})();";

/** 켜고 끄기 — 속성은 바로, 저장은 될 때만 */
export function setReachMode(on: boolean, doc: Document = document, store?: Storage | null): void {
  if (on) doc.documentElement.setAttribute(REACH_ATTR, "1");
  else doc.documentElement.removeAttribute(REACH_ATTR);
  try {
    const s = store === undefined ? window.localStorage : store;
    if (!s) return;
    if (on) s.setItem(REACH_KEY, "1");
    else s.removeItem(REACH_KEY);
  } catch {
    /* 저장 불가 — 이번 화면만 */
  }
}

export function isReachMode(doc: Document = document): boolean {
  return doc.documentElement.getAttribute(REACH_ATTR) === "1";
}
