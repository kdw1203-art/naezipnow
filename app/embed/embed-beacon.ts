/* [1253 · 30] 임베드 채택 비콘(#107 — 부모 페이지(host)만 일집계 · 개인 식별 없음)의 인라인 스크립트. 순수 문자열(node:test 가 그대로 본다).
   예전엔 두 위젯이 같은 줄을 카드 **맨 앞**에 따로 적었다 — 카드 글보다 먼저 오는 인라인 스크립트는 앞선 스타일시트를 기다리며
   파서를 세우고, 첫 그림 전에 POST 한 건을 더 띄웠다. 이제 카드 맨 끝에 두고 load 뒤에 보낸다(집계는 호스트 · 일 단위라 늦어도 같다).
   ES5(구형 웹뷰의 블로그 앱 안에서도 문법 오류 없이) · 보내는 본문({ref, kind})은 /api/embed/beacon 그대로. */
import type { EmbedKind } from "./embed-href";

export function embedBeaconScript(kind: EmbedKind): string {
  return (
    "(function(){function s(){try{var r=document.referrer;if(r&&navigator.sendBeacon){" +
    `navigator.sendBeacon("/api/embed/beacon",new Blob([JSON.stringify({ref:r,kind:${JSON.stringify(kind)}})],{type:"application/json"}))` +
    "}}catch(e){}}" +
    'if(document.readyState==="complete")s();else window.addEventListener("load",s);})();'
  );
}
