"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useCookieConsent } from "@/components/consent/use-cookie-consent";
import { getSessionLite } from "@/lib/client/session-lite";
import { isProbeSession } from "@/lib/client/probe";
import { isHumanVisit, whenHumanVisit } from "@/lib/client/human-input";
/* [1052 · 번들] 가입 경로 규칙(lib/growth/attribution-retry · SHA-256 해시)은 로그인한 동의 방문자에게만 받는다 —
   이 기록기는 모든 화면의 레이아웃에 있어 정적 import 면 모든 화면 첫 로드 JS 가 늘었다(로컬 실측 +0.6~1.5KB) */
const LEGACY_ATTR_DONE_KEY = "nz_attr_done"; // = attribution-retry LEGACY_ATTR_DONE_KEY(1046 의 브라우저 하나짜리 표시)

/* ============================================================
   1st-party 페이지뷰·체류 기록기 (어드민 트래픽 대시보드용).

   [1053] 예외 하나 — 익명 하루 수(countFacts · t:"count")는 동의와 무관하다(식별자 없음 · 아래 주석).

   개인정보 원칙 — GA4 와 같은 게이트를 쓴다:
   - 분석 동의(analytics=true)가 있어야만 동작한다. 동의 전·거부 시 아무것도
     보내지 않는다. 그래서 대시보드 숫자는 "분석 동의 사용자 표본"이다 —
     어드민 화면이 그 사실을 명기한다.
   - session_key 는 sessionStorage 무작위 값(탭 세션 단위) — 계정과 무관.

   측정 모델:
   - 경로 진입 시 view 비콘(viewId 발급).
   - 다음 경로 이동·문서 숨김(pagehide/visibilitychange) 시 leave 비콘으로
     체류(ms) 확정 — 서버는 첫 leave 만 반영한다. 숨김→복귀 후 추가 체류는
     세지 않는다(과대측정보다 과소측정을 택한다).
   ============================================================ */

const SESSION_STORAGE_KEY = "nz_traffic_session";
/* 웹30 — 재방문 지표용 방문자 키(localStorage). 세션 키는 탭 세션 단위라
   "다시 왔는가"를 이을 수 없다. 계정·PII 와 무관한 무작위 값이고, 세션 키와
   똑같이 분석 동의 뒤에서만 만들어지고 전송된다. 동의를 거부로 바꾸면
   지운다(아래 effect). */
const VISITOR_STORAGE_KEY = "nz_traffic_visitor";
/* [1046] 가입 경로 잇기를 마쳤는가 — [1052] 계정별 표시로 옮겼다(lib/growth/attribution-retry) */

function randomHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getSessionKey(): string | null {
  try {
    let k = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!k || !/^[a-f0-9]{16,64}$/.test(k)) {
      k = randomHex();
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, k);
    }
    return k;
  } catch {
    return null; // 프라이빗 모드 등 — 기록 없이 진행
  }
}

function getVisitorKey(): string | null {
  try {
    let k = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!k || !/^[a-f0-9]{16,64}$/.test(k)) {
      k = randomHex();
      window.localStorage.setItem(VISITOR_STORAGE_KEY, k);
    }
    return k;
  } catch {
    return null;
  }
}

/* [1053 · 방문 집계] 익명 하루 수 — 동의와 무관하게 화면 하나당 한 번 "수"만 보낸다.
   보내는 것: 화면 주소(서버가 /complex/[id] 처럼 접는다) · 이 문서의 첫 화면인가 · 첫 화면이면 들어온 호스트와 utm_source.
   쿠키 · 브라우저 저장소 · 식별자를 쓰지 않는다(첫 화면 표시도 이 문서 안의 변수 하나). 점검 로봇 세션은 보내지 않는다.
   동의한 방문은 아래 view 비콘에 실어 같은 수를 올린다(요청을 늘리지 않는다). */
let docLanded = false;
function countFacts(): Record<string, unknown> {
  if (docLanded) return {};
  docLanded = true;
  const out: Record<string, unknown> = { landing: true };
  try {
    if (document.referrer) {
      const u = new URL(document.referrer);
      if (u.host !== window.location.host) out.referrerHost = u.host;
    }
    const utm = new URLSearchParams(window.location.search).get("utm_source");
    if (utm) out.utmSource = utm;
  } catch {
    /* 리퍼러·주소 파싱 실패 — 첫 화면 표시만 */
  }
  return out;
}

function send(payload: Record<string, unknown>, useBeacon: boolean) {
  /* [1222 · 8] 자동화 브라우저(Playwright · Puppeteer · Selenium — navigator.webdriver=true)는 세지 않는다.
     UA 에서 "Headless" 를 지운 실행은 서버 isBotAgent 로 못 거른다 — 운영 7일 데스크톱 직접 방문 2,179회 중 상당수로 추정.
     [1253 · E45] 그 판정을 "사람 방문" 한 기준(lib/client/human-input · webdriver · 로봇 UA · 점검 표식 · 컴퓨터 꼴은 사람 증거)으로 넓혔다.
     보낼 때 hv: 1 을 싣는다 — 서버(isHumanBeacon)는 컴퓨터 꼴 UA 의 hv 없는 비콘을 버린다. */
  if (!isHumanVisit()) return;
  const body = JSON.stringify({ ...payload, hv: 1 });
  if (useBeacon && "sendBeacon" in navigator) {
    try {
      navigator.sendBeacon("/api/metrics/pageview", new Blob([body], { type: "application/json" }));
      return;
    } catch {
      /* sendBeacon 실패 → fetch 폴백 */
    }
  }
  void fetch("/api/metrics/pageview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

export function TrafficRecorder() {
  const pathname = usePathname();
  const { state } = useCookieConsent();
  const consented = state.status === "decided" && state.consent.analytics;
  const consentKnown = state.status !== "loading";

  /* [1053] 이 화면을 익명 수에 올렸는가 — 화면이 바뀌면 새로. 동의 전에 센 화면에서 동의하면 view 는 수를 다시 올리지 않는다 */
  const nav = useRef<{ path: string; counted: boolean } | null>(null);
  useEffect(() => {
    if (pathname && nav.current?.path !== pathname) nav.current = { path: pathname, counted: false };
  }, [pathname]);
  useEffect(() => {
    if (!consentKnown || consented || !pathname) return;
    const n = nav.current;
    if (!n || n.path !== pathname || n.counted) return;
    /* [1253 · E45] 사람 방문일 때만 센다 — 컴퓨터 꼴은 첫 진짜 입력(또는 다른 사이트에서 온 문서) 뒤. 그 전에 화면을 옮기면 이 화면은 세지 않는다 */
    return whenHumanVisit(() => {
      if (n.counted || nav.current !== n) return;
      n.counted = true;
      if (isProbeSession()) return;
      send({ t: "count", path: pathname, ...countFacts() }, false);
    });
  }, [consentKnown, consented, pathname]);

  /* 동의를 거부로 결정하면 방문자 키를 지운다 — 수집이 멈추는 것에 더해
     식별자 자체를 남기지 않는다. */
  useEffect(() => {
    if (state.status === "decided" && !state.consent.analytics) {
      try {
        window.localStorage.removeItem(VISITOR_STORAGE_KEY);
      } catch {
        /* 접근 불가 — 어차피 수집도 없다 */
      }
    }
  }, [state]);

  /* [1046 · 성장] 가입 경로 잇기 — "어디서 온 사람이 가입했나"를 알 길이 없었다(가입 기록에 출처가 없음).
     분석 동의한 방문자가 로그인 상태가 되면, 이 브라우저의 방문자 키를 한 번만 서버에 건넨다. 서버는
     그 키의 첫 착지(유입 호스트·UTM·첫 화면)를 가입 기록에 붙인다 — 가입 14일 안의 계정만(app/api/me/attribution).
     동의 전·거부면 아무것도 보내지 않는다(위 페이지뷰와 같은 게이트). 끝나면 다시 묻지 않는다. */
  /* [1052] 끝남 표시는 계정별(이메일 해시 — 원문은 저장하지 않는다) · 2xx·4xx 는 끝 · 네트워크·5xx 는 이 탭에서
     한 번만 더(다음 화면 이동 때). 규칙은 lib/growth/attribution-retry(단위 시험). 보내는 중엔 겹쳐 보내지 않는다. */
  const attrInFlight = useRef(false);
  useEffect(() => {
    if (!consented) return;
    let local: Storage | null = null;
    let session: Storage | null = null;
    try {
      local = window.localStorage;
      session = window.sessionStorage;
      local.removeItem(LEGACY_ATTR_DONE_KEY);
    } catch {
      return;
    }
    if (attrInFlight.current) return;
    const visitorKey = getVisitorKey();
    if (!visitorKey) return;
    let cancelled = false;
    void getSessionLite().then(async (s) => {
      if (cancelled || !s?.user?.email) return;
      const { attributionOutcome, claimAttributionAttempt, emailMarker, recordAttributionOutcome } = await import(
        "@/lib/growth/attribution-retry"
      );
      const marker = await emailMarker(s.user.email);
      if (cancelled || !marker || attrInFlight.current) return;
      if (!claimAttributionAttempt(marker, local, session)) return;
      attrInFlight.current = true;
      void fetch("/api/me/attribution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorKey }),
      })
        .then(
          (r) => recordAttributionOutcome(marker, attributionOutcome(r.status), local, session),
          () => recordAttributionOutcome(marker, attributionOutcome(null), local, session),
        )
        .finally(() => {
          attrInFlight.current = false;
        });
    });
    return () => {
      cancelled = true;
    };
  }, [consented, pathname]);

  /** 진행 중인 view — leave 1회 보장용 */
  const current = useRef<{ viewId: string; startedAt: number; closed: boolean } | null>(null);

  useEffect(() => {
    if (!consented || !pathname) return;
    const sessionKey = getSessionKey();
    if (!sessionKey) return;

    // 이전 페이지 마감
    const prev = current.current;
    if (prev && !prev.closed) {
      prev.closed = true;
      send({ t: "leave", viewId: prev.viewId, durationMs: Date.now() - prev.startedAt }, false);
    }

    /* [1253 · E45] view 도 사람 방문일 때만 — 컴퓨터 꼴은 첫 진짜 입력(또는 다른 사이트에서 온 문서) 뒤에 남긴다.
       체류는 화면이 열린 때(shownAt)부터 잰다. 입력 전에 화면을 옮기면 이 화면의 view 는 없다(익명 수와 같은 기준). */
    const shownAt = Date.now();
    let viewId: string | null = null;
    const stopWaiting = whenHumanVisit(() => {
      /* 유입 출처 — 세션 첫 뷰(랜딩)에만 붙인다. 내부 이동의 same-origin
         리퍼러는 유입이 아니고, 외부 리퍼러도 **호스트만** 보낸다(전체 URL 에는
         검색어가 실릴 수 있다 — 개인정보 원칙). UTM 은 우리가 발행한 값이라
         그대로. */
      let landing: Record<string, unknown> = {};
      try {
        if (!window.sessionStorage.getItem("nz_traffic_landed")) {
          window.sessionStorage.setItem("nz_traffic_landed", "1");
          let referrerHost: string | null = null;
          if (document.referrer) {
            try {
              const u = new URL(document.referrer);
              if (u.host !== window.location.host) referrerHost = u.host;
            } catch {
              /* 리퍼러 파싱 실패 — 없는 것으로 */
            }
          }
          const sp = new URLSearchParams(window.location.search);
          landing = {
            landing: true,
            ...(referrerHost ? { referrerHost } : {}),
            ...(sp.get("utm_source") ? { utmSource: sp.get("utm_source") } : {}),
            ...(sp.get("utm_medium") ? { utmMedium: sp.get("utm_medium") } : {}),
            ...(sp.get("utm_campaign") ? { utmCampaign: sp.get("utm_campaign") } : {}),
          };
        }
      } catch {
        /* sessionStorage 불가 — 랜딩 표기 없이 진행 */
      }

      viewId = crypto.randomUUID();
      current.current = { viewId, startedAt: shownAt, closed: false };
      const visitorKey = getVisitorKey();
      /* [1053] 아직 수에 안 올린 화면이면 이 비콘에 실어 올린다 */
      const n = nav.current;
      const agg = n && n.path === pathname && !n.counted && !isProbeSession() ? countFacts() : null;
      if (n && n.path === pathname) n.counted = true;
      send(
        {
          t: "view",
          viewId,
          path: pathname,
          sessionKey,
          ...(visitorKey ? { visitorKey } : {}),
          ...landing,
          ...(agg ? { agg } : {}),
        },
        false,
      );
    });

    const close = (useBeacon: boolean) => {
      const cur = current.current;
      if (!cur || cur.closed || cur.viewId !== viewId) return;
      cur.closed = true;
      send({ t: "leave", viewId: cur.viewId, durationMs: Date.now() - cur.startedAt }, useBeacon);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") close(true);
    };
    const onPageHide = () => close(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      stopWaiting();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [consented, pathname]);

  return null;
}
