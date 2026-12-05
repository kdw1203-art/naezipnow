"use client";

/**
 * S22 — 쿠키 동의 배너.
 *
 * 결정 전에만 표시되고, "필수만 허용"이 시각적으로 동등한 선택지다
 * (다크 패턴 금지 — 거절 버튼을 흐리게 만들지 않는다). 분석 쿠키는
 * 동의한 경우에만 GA4 로더(components/ga4-gtag-loader.tsx)가 싣는다.
 */
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useCookieConsent } from "./use-cookie-consent";
import { consentBannerBottom, consentBodyClasses } from "@/lib/client/shell-gates";

export function CookieConsentBanner() {
  const { state, decide } = useCookieConsent();
  const pathname = usePathname() ?? "/";
  const open = state.status === "undecided";
  /* [1054 · 속도] 결정 전(loading 포함)에는 서버 HTML 에도 그린다 — 이미 결정한 브라우저는 layout 의 CONSENT_SCRIPT 가
     그리기 전에 html[data-cc="1"] 을 세워 CSS 로 숨기고, 하이드레이션 뒤 decided 가 되면 여기서 내린다.
     예전엔 하이드레이션 뒤에야 나타나 글이 적은 화면에선 이 배너가 LCP(4.1초)였다. */
  const visible = state.status !== "decided";

  /* [970 · A-39 · A-20] 배너가 떠 있는 동안 body 에 표식을 남긴다 — globals.css 가
     .nz-consent-open 으로 "맨 위로" FAB 를 숨기고(배너 밑에 깔려 눌리지 않았다),
     .nz-consent-pad 로 md+ body 아래 여백을 줘 코너 카드가 화면 우하단 CTA 를 덮어도
     스크롤로 빠져나가게 한다(/map 은 pad 없음 — 판정은 shell-gates consentBodyClasses). */
  /* [1104 · 속도] 첫 문서에서는 app/layout.tsx 의 CONSENT_BODY_SCRIPT 가 같은 조건으로 그리기 전에 이미 달아 둔다 — 여기 add 는
     이미 있는 class 라 바뀌는 게 없고(스타일 재계산 없음), 결정 · 경로 이동 때 걷고 다시 다는 일은 종전대로 이 효과가 한다.
     loading 동안은 건드리지 않는다. 스크립트와 훅 사이에 다른 탭이 결정한 드문 경우만 decided 에서 걷는다(없는 class 면 그대로). */
  const decided = state.status === "decided";
  useEffect(() => {
    if (!open) {
      if (decided) document.body.classList.remove(...consentBodyClasses("/"));
      return;
    }
    const classes = consentBodyClasses(pathname);
    document.body.classList.add(...classes);
    return () => document.body.classList.remove(...classes);
  }, [open, pathname, decided]);

  /* [1248 · 사용자 친화] 폰에서 아래로 내리면 띠를 접고, 위로 올리면 다시 편다 — 한 줄 띠(1210 · 43)도 탭바 위에서
     홈 카드 · 목록 끝 줄을 가렸다. 결정 전에는 분석 쿠키를 싣지 않으므로(위 S22) 접어 둔 동안도 거절과 같은 상태다.
     md+ 코너 카드는 그대로(접지 않는다). */
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    if (!open) return;
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 24) return;
      setTucked(y > lastY && y > 80);
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [open]);
  const tuck = tucked && typeof window !== "undefined" && !window.matchMedia("(min-width: 768px)").matches;

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="쿠키 사용 동의"
      /* 제안 웹1(2026-08-03): 데스크탑에서 중앙 하단 배치가 모든 화면의 본문·CTA
         를 가렸다(캡처 6장 전부). md+ 는 우하단 코너 카드로 내리고, 모바일은
         탭바 위 중앙 유지. */
      /* [968 · 40] 예전(모바일6)엔 결정 전 탭바를 접고 배너가 그 자리(bottom 16px)에
         섰다 — 첫 방문자는 결정 전까지 탭에 손이 안 닿았다. 이제 탭바는 늘 있고
         배너가 탭바 위에 컴팩트하게 선다(bottom 은 CSS 변수로 — 인라인 값이 md+ 의
         코너 카드 위치를 덮지 않게 사용자 정의 속성으로 넘긴다). */
      /* [970 · A-20] md+ 코너 카드가 /subscription 플랜 카드 CTA 를 덮었다. 중앙 하단으로
         되돌리는 안은 위(2026-08-03)에서 이미 기각된 배치라, 자리는 두고 body.nz-consent-open
         (위 효과) 에 md+ 아래 여백을 줘 스크롤로 CTA 가 배너 위로 올라오게 한다(globals.css). */
      className={`fixed inset-x-0 z-[70] bottom-[var(--nz-consent-bottom)] px-3.5 transition-[transform,opacity] duration-200 motion-reduce:transition-none md:inset-x-auto md:bottom-5 md:right-5 md:px-0 ${
        tuck ? "pointer-events-none translate-y-[calc(100%+16px)] opacity-0" : ""
      }`}
      inert={tuck}
      style={{ "--nz-consent-bottom": consentBannerBottom(pathname) } as CSSProperties}
      /* [966] 인쇄 제외 표식 — 고정 클래스가 없어 속성으로 잡는다(globals.css @media print) */
      data-noprint
      data-consent-banner
    >
      {/* 모바일 실측(2026-08-02): 글래스 60% 불투명이라 밑 본문 글자가 배너 문구와
          겹쳐 읽혔고, 패딩까지 더해 화면 하단 1/3 을 차지했다. 동의는 법적 행위의
          UI 다 — 배경을 사실상 불투명(94%)으로 올리고 여백을 줄인다. */}
      {/* [#89] 흰색 고정 배경이 다크에서 회색 글자와 만나 읽을 수 없었다 —
          글래스 토큰(양 테마 정의됨)으로 교체. */}
      {/* [968 · 40] 컴팩트: 여백 14→12px, 문구는 두 줄 안(모바일 폭 기준), 버튼은
          40px 높이 한 줄. 탭바와 같이 서도 하단 1/3 을 넘지 않는다. 블러(backdrop-blur)는
          걷었다 — 탭바 글래스 위에 블러 층을 하나 더 얹을 이유가 없고(항목 13), 블러
          없이 80% 유리면 밑 글자가 비치므로 면은 불투명 surface 토큰(양 테마)으로. */}
      {/* [1210 · 43] 폰은 **한 줄 띠** — 문구 왼쪽 · 단추 둘 오른쪽(높이 약 52px). 예전 두 줄 카드가 캡처마다 탭바 위를 크게 가렸다 */}
      <div className="mx-auto flex max-w-[560px] flex-col gap-1.5 rounded-2xl border border-line bg-surface p-2.5 shadow-[var(--shadow-md)] max-md:flex-row max-md:items-center max-md:gap-2 max-md:rounded-xl max-md:px-3 max-md:py-1.5 md:max-w-[360px] md:gap-2 md:p-3.5">
        {/* [1218 · 46] 폰은 **한 줄 고정** — 문구를 "분석 쿠키 동의 시에만 · 방침" 으로 줄이고 nowrap · 넘치면 말줄임(390px 에서 약 300px).
            글자는 램프(t-sub) · 임의 px 걷음. 선택 둘(필수만 · 모두 허용)과 방침 링크는 그대로 */}
        <p className="t-sub leading-normal text-text-1 max-md:min-w-0 max-md:flex-1 max-md:truncate max-md:whitespace-nowrap max-md:py-1">
          {/* [1187] 두 문장(폰 두 줄) → 한 줄. 운영 실측(2026-11-15 · 390px): 배너가 화면 아래 110px 를 덮었다 */}
          <span className="max-md:hidden">통계 분석 쿠키는 <b>동의한 경우에만</b> 사용 ·{" "}</span>
          <span className="md:hidden">분석 쿠키 <b>동의 시에만</b> ·{" "}</span>
          {/* [970 · A-19] 셸 링크 — 프리페치 없음 */}
          {/* [989] 문단 속 단독 링크 — 인라인 세로 패딩은 줄 높이를 바꾸지 않으면서
              히트만 24px 로 넓힌다(이 문단에 다른 링크가 없어 겹칠 상대가 없다) */}
          <Link
            href="/legal/privacy"
            prefetch={false}
            className="py-1 font-bold text-primary underline"
          >
            <span className="max-md:hidden">개인정보처리방침</span>
            <span className="md:hidden">방침</span>
          </Link>
        </p>
        <div className="flex gap-2 max-md:shrink-0 max-md:gap-1.5">
          <button
            type="button"
            onClick={() => decide(false)}
            aria-label="필수만 허용"
            className="min-h-[40px] flex-1 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 t-sub font-bold text-text-1 max-md:min-h-[36px] max-md:flex-none max-md:px-2.5 max-md:py-1"
          >
            필수만
          </button>
          <button
            type="button"
            onClick={() => decide(true)}
            className="btn-primary min-h-[40px] flex-1 whitespace-nowrap rounded-lg px-3 py-2 t-sub max-md:min-h-[36px] max-md:flex-none max-md:px-2.5 max-md:py-1"
          >
            모두 허용
          </button>
        </div>
      </div>
    </div>
  );
}
