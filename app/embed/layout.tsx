import type { Metadata } from "next";
import type { ReactNode } from "react";

/* ============================================================
   임베드 레이아웃 (항목 H39) — 블로그·카페 배포용 최소 셸.
   이 파일은 중첩 레이아웃이므로 <html>/<body> 를 넣지 않는다.
   루트 app/layout.tsx 의 <html><body> 가 그대로 적용되고,
   여기서는 사이트 크롬(Header/TabBar/Footer) 없이 카드만
   감싸는 가벼운 래퍼 div 만 제공한다.
   noindex: 임베드 페이지는 검색 색인 대상이 아니다.
   ============================================================ */

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/* [1253 · 30] 남의 블로그 안(iframe)에 뜨는 카드라, 루트 레이아웃이 모든 화면에 싣는 것 중 둘을 여기서 끈다(app/layout.tsx 는 그대로).
   ① 쿠키 동의 띠 — 결정 전이면 서버 HTML 에 그려지는데, 남의 페이지 안 iframe 은 저장소가 나뉘어(파티션) 늘 "결정 전"이라
      카드 아래를 덮었다. 운영 RUM(web_vitals · 최근 3주 /embed LCP 20건 중 19건)의 LCP 요소가 카드가 아니라 이 띠의 문구였다
      (요소 그리기 지연 0.5~33초). 분석 쿠키(GA4)는 동의해야만 싣으므로, 띠가 없는 이 iframe 은 늘 "필수만"과 같다.
      md+ 에서 띠 높이만큼 주던 body 아래 여백(globals.css .nz-consent-pad)도 걷는다.
   ② 애드센스 — data-nz-noads 표식으로 부트 스크립트(폭 1024px 미만: load 뒤 삽입)와 화면 전환 주입(AdSenseLoader)을 멈춘다.
      넓은 iframe 의 head 즉시 삽입은 lib/ads/adsense-policy 의 "/embed" 제외가 막는다. 카드에는 광고 칸이 없다 — 스크립트만 받고 있었다. */
const EMBED_SHELL_CSS = "[data-consent-banner]{display:none!important}body.nz-consent-pad{padding-bottom:0!important}";

export default function EmbedLayout({ children }: { children: ReactNode }) {
  return (
    <div data-nz-noads="" className="w-full bg-transparent p-2 sm:p-3">
      <style dangerouslySetInnerHTML={{ __html: EMBED_SHELL_CSS }} />
      {children}
    </div>
  );
}
