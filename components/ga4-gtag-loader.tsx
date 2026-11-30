"use client";

/**
 * S22 — GA4 로더 (동의 게이트).
 *
 * 동작 조건 두 가지가 모두 참일 때만 gtag 를 싣는다:
 *   1) NEXT_PUBLIC_GA4_ID 설정 (예: G-XXXXXXX) — 없으면 아무것도 안 함
 *   2) 쿠키 동의 배너에서 "모두 허용" 선택 (useCookieConsent)
 * 동의 전·거절 시에는 스크립트 로드 자체가 없다 — 로드해 놓고 이벤트만
 * 안 보내는 방식이 아니라, 요청 한 번도 나가지 않는 방식이다.
 *
 * G24 — AI 검색 유입(chatgpt.com·perplexity.ai 등)은 GA4 리퍼러 리포트에서
 * 세그먼트로 분리해 본다(코드 아님, 콘솔 설정).
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useCookieConsent } from "./consent/use-cookie-consent";
import { safePageLocation } from "@/lib/analytics/safe-page-location";
import { claimSignupConversion } from "@/lib/analytics/fresh-signup";
import {
  googleAdsId,
  purchaseConversionLabel,
  sendAdsConversion,
  signupConversionLabel,
} from "@/lib/analytics/google-ads";

/* 측정 ID — 2026-07-26 소유자 제공(G-XEJPECJM53). 측정 ID는 모든 방문자의
   페이지 HTML에 노출되도록 설계된 공개 값이라(시크릿 아님) 코드 기본값으로 둔다.
   교체가 필요하면 Vercel 환경변수 NEXT_PUBLIC_GA4_ID 가 이 값을 덮어쓴다.
   ※ 구글 안내문은 <head>에 무조건 삽입하라고 하지만, 우리는 의도적으로
   쿠키 동의를 거친 뒤에만 로드한다 — 동의 없이 로드하지 않는 것이 방침이다. */
const GA4_ID = process.env.NEXT_PUBLIC_GA4_ID?.trim() || "G-XEJPECJM53";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function Ga4GtagLoader() {
  const { state } = useCookieConsent();
  const pathname = usePathname();
  /* [1230 · 조회수 집계] 동의 모드 v2(고급형).
     예전엔 "모두 허용"을 누른 사람만 gtag 를 실었다 — 배너를 그냥 지나친 방문자(대다수)는 GA4 에 한 건도 안 잡혀,
     애드센스와 연결한 GA4 의 페이지별 조회수·수익 보고가 실제보다 크게 적었다.
     이제 세 갈래다:
       · 아직 고르지 않음(undecided) → gtag 를 싣되 analytics_storage=denied — 쿠키 없이 익명 핑만 간다(구글이 모델링해 집계).
       · 허용(granted)              → analytics_storage=granted · 구글 광고 태그(AW) config 도 이때만.
       · 거절(refused)              → 종전대로 아무것도 싣지 않는다(명시적으로 거절한 사람에게는 요청도 안 보낸다).
     ad_storage·ad_user_data·ad_personalization 은 건드리지 않는다 — 여기서 denied 를 걸면 같은 페이지의 애드센스가
     비개인 맞춤 광고로 바뀌어 단가가 떨어진다(애드센스는 이 동의 배너와 무관하게 종전대로 동작). */
  const granted = state.status === "decided" && state.consent.analytics;
  const refused = state.status === "decided" && !state.consent.analytics;
  const enabled = GA4_ID !== "" && (state.status === "undecided" || granted) && !refused;

  // 최초 로드 (미결정·허용 시 1회)
  useEffect(() => {
    if (!enabled) return;
    /* 큐(dataLayer + gtag 껍데기)는 한 번만 만든다.
       ※ "window.gtag 가 있으면 통째로 return" 하면 안 된다 — 아래 스크립트
       주입을 idle 로 미루면서 effect 가 두 번 도는 경우(StrictMode·재마운트)
       두 번째 실행이 여기서 빠져나가 스크립트가 영영 안 실린다. 큐 생성과
       스크립트 주입은 각자 멱등하게 둔다. */
    if (!window.gtag) {
      window.dataLayer = window.dataLayer ?? [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      /* [1230] 동의 기본값은 config 보다 먼저 — 순서가 바뀌면 첫 핑이 쿠키를 쓴다 */
      window.gtag("consent", "default", {
        analytics_storage: granted ? "granted" : "denied",
        wait_for_update: 500,
      });
      window.gtag("js", new Date());
      // SPA 라우팅이라 page_view 는 아래 pathname effect 에서 수동 전송
      window.gtag("config", GA4_ID, { send_page_view: false, anonymize_ip: true });
    }

    /* 최적화 18 — gtag/js 는 **한가할 때** 내려받는다.
       위까지가 계측의 본체다: dataLayer 와 window.gtag(=push 하는 껍데기)가
       이미 있으므로, 아래 스크립트가 늦게 와도 그 사이 발생한 page_view·전환
       이벤트는 큐에 쌓였다가 로드 직후 그대로 전송된다 — 유실이 없다.
       그래서 이 요청만 뒤로 미룰 수 있다. 재방문자(동의 이미 완료)의 경우
       예전에는 하이드레이션 직후 곧바로 나가서 첫 화면 자원과 대역폭·연결을
       놓고 경쟁했다. requestIdleCallback 은 사파리 17.4 미만에 없으므로
       setTimeout 으로 대체하고, 계속 바쁜 페이지에서 영영 안 실리지 않도록
       3초 상한(timeout)을 둔다. */
    const load = () => {
      if (document.getElementById("ga4-gtag")) return;
      const s = document.createElement("script");
      s.id = "ga4-gtag";
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
      document.head.appendChild(s);
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(load, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(load, 1200);
    return () => window.clearTimeout(id);
    /* [1230] granted 는 첫 동의 기본값에만 쓴다 — 이후 바뀌면 아래 consent update effect 가 맡는다(여기서 다시 돌면 스크립트 재주입 판정만 반복) */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  /* [1230] 동의 상태가 바뀌면 gtag 에 알린다. 허용으로 바뀐 순간부터 쿠키를 쓰고, 구글 광고 태그(리마케팅)는
     허용한 사람에게만 얹는다 — NEXT_PUBLIC_GOOGLE_ADS_ID(AW-…) 미설정이면 무동작. */
  useEffect(() => {
    if (!window.gtag) return;
    if (granted) {
      window.gtag("consent", "update", { analytics_storage: "granted" });
      const awId = googleAdsId();
      if (awId) window.gtag("config", awId);
    } else if (refused) {
      /* [1230 · 리뷰] 미결정 중에 gtag 가 실린 뒤 거절하면, consent update 만으로는 다른 호출부(노트 저장·LP 버튼 등
         window.gtag 존재로 판정)가 계속 쿠키 없는 이벤트 핑을 보낸다. 거절은 "요청 없음"이라 GA 를 끄고 진입점을 걷는다. */
      window.gtag("consent", "update", { analytics_storage: "denied" });
      (window as unknown as Record<string, unknown>)[`ga-disable-${GA4_ID}`] = true;
      window.gtag = undefined;
    }
  }, [granted, refused, enabled]);

  // 라우트 변경마다 page_view
  useEffect(() => {
    if (!enabled || !window.gtag || !pathname) return;
    window.gtag("event", "page_view", {
      page_path: pathname,
      page_location: safePageLocation(window.location.href),
    });
  }, [enabled, pathname]);

  /* 광고 전환 이벤트 — 페이지 컴포넌트를 건드리지 않고 URL 로 판정한다.
     (결제 성공·가입 완료 페이지는 다른 세션들이 활발히 고치는 파일이라
     여기 로더 한 곳에서 잡는 편이 충돌도 적고 누락도 없다.)

     /payment/success: 토스 successUrl 리다이렉트 쿼리(orderId·amount)를 그대로
     쓴다 — 광고 성과 집계용 표시 값이고, 실제 승인 금액 검증은 서버 confirm 이
     별도로 한다(여기 값으로 돈이 움직이지 않는다). transaction_id=orderId 라
     새로고침해도 구글 쪽에서 중복 전환으로 집계되지 않지만, 같은 세션의
     이벤트 재발사 자체도 sessionStorage 로 한 번 더 막는다. */
  useEffect(() => {
    /* [1230] 전환(구매·가입)은 종전대로 허용한 사람만 — 광고 전환 핑이 같이 나간다 */
    if (!granted || !window.gtag || !pathname) return;
    try {
      if (pathname === "/payment/success") {
        const sp = new URLSearchParams(window.location.search);
        const orderId = sp.get("orderId") ?? "";
        const amount = Number(sp.get("amount"));
        if (!orderId) return;
        const onceKey = `nz_conv_purchase_${orderId}`;
        if (sessionStorage.getItem(onceKey)) return;
        sessionStorage.setItem(onceKey, "1");
        window.gtag("event", "purchase", {
          transaction_id: orderId,
          ...(Number.isFinite(amount) && amount > 0
            ? { value: amount, currency: "KRW" }
            : {}),
        });
        sendAdsConversion(window.gtag, purchaseConversionLabel(), {
          ...(Number.isFinite(amount) && amount > 0 ? { value: amount } : {}),
          transactionId: orderId,
        });
      } else if (pathname === "/welcome") {
        /* [1086 · A8] 방금 가입한 브라우저에서만(가입 화면·메일 인증 화면이 남긴 표식 · lib/analytics/fresh-signup) — 예전엔
           /welcome 을 열 때마다(탭당 1회) 나가, 홈의 "관심 지역 수정"으로 온 기존 회원까지 가입으로 셌다. 표식당 한 번 */
        const method = claimSignupConversion();
        if (!method) return;
        window.gtag("event", "sign_up", { method });
        sendAdsConversion(window.gtag, signupConversionLabel(), {});
      }
    } catch {
      /* storage 접근 불가(프라이빗 모드 등) — 전환 집계는 광고 최적화용
         부가 신호라, 실패해도 화면 흐름에는 아무 영향을 주지 않는다. */
    }
  }, [granted, pathname]);

  return null;
}
