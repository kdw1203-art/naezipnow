/* [1218 · 49] "글자 크게" — 이 기기에만 기억하는 화면 설정(localStorage nz_font_lg=1 → <html data-font="lg">).
   그리기 전 스크립트(app/layout.tsx FONT_LG_SCRIPT)와 전체 메뉴 토글(FontSizeToggle)이 같은 키 · 같은 속성을 쓴다.
   글자 단계 토큰(--fs-*)을 ×1.12 로 올리는 CSS 는 app/globals.css 끝 [1218 · 49] 블록. 폰 배율(MSCALE · 뷰포트 width)은 건드리지 않는다. */
export const FONT_LG_KEY = "nz_font_lg";
export const FONT_LG_ATTR = "data-font";

/** <head> 인라인 — 저장값이 "1" 이면 그리기 전에 html[data-font="lg"] (저장소가 막히면 아무것도 안 단다) */
export const FONT_LG_SCRIPT =
  "(function(){try{if(localStorage.getItem('nz_font_lg')==='1')document.documentElement.setAttribute('data-font','lg')}catch(e){}})();";

/** 켜고 끄기 — 속성은 바로, 저장은 될 때만(사생활 창 등에서 막혀도 이번 화면은 바뀐다) */
export function setFontLarge(on: boolean, doc: Document = document, store?: Storage | null): void {
  if (on) doc.documentElement.setAttribute(FONT_LG_ATTR, "lg");
  else doc.documentElement.removeAttribute(FONT_LG_ATTR);
  try {
    const s = store === undefined ? window.localStorage : store;
    if (!s) return;
    if (on) s.setItem(FONT_LG_KEY, "1");
    else s.removeItem(FONT_LG_KEY);
  } catch {
    /* 저장 불가 — 이번 화면만 */
  }
}

export function isFontLarge(doc: Document = document): boolean {
  return doc.documentElement.getAttribute(FONT_LG_ATTR) === "lg";
}
