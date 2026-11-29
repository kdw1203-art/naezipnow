"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */

/* B10 — 헤더 알림 벨 + 미읽음 배지. 마운트 시 경량 카운트 조회.
   [967 · 24] 읽음 이벤트(nz:notifications-read)로 즉시 갱신 + 탭 복귀(visibility·
   focus)마다 30초 간격으로 다시 센다 — 예전엔 마운트 한 번뿐이라 다른 탭에서
   읽어도, 알림이 새로 와도 페이지를 옮기기 전엔 숫자가 그대로였다. */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { NOTIFICATIONS_READ_EVENT, readNotificationsReadDetail } from "@/lib/notifications/read-event";
import { useShellActive } from "@/lib/client/viewport-shell";
import { readAuthedHint } from "@/lib/auth/authed-hint";

/** 탭 복귀 재조회 최소 간격 — 탭을 오갈 때마다 서버를 두드리지 않는다 */
const REFETCH_MIN_INTERVAL_MS = 30_000;

export function NotificationBell({ variant }: { variant: "desktop" | "mobile" }) {
  const [count, setCount] = useState(0);
  const lastFetchAtRef = useRef(0);
  /* [968 · 41] 헤더는 이 벨을 두 벌(desktop=hidden md:flex · mobile=md:hidden) 마운트한다.
     보이지 않는 벌까지 마운트마다 /api/notifications/unread-count 를 불러 페이지마다
     같은 요청이 두 번 나갔다. 실제 뷰포트에 보이는 벌만 조회·리스너를 시작한다
     (판정·래치 규칙은 lib/client/viewport-shell — 홈 두 벌 섬과 같은 방식). */
  const active = useShellActive(variant);

  const refetch = useCallback((force: boolean) => {
    /* [1007 · V2a-2] 로그인 힌트 쿠키(nz_authed)가 없으면 부르지 않는다 — 비회원·봇에게 서버는
       어차피 0/401 이다. 실측 /api/notifications/unread-count 982회/일, 사람 페이지뷰 ~17. 힌트는
       미들웨어가 세션 쿠키 유무로 심으므로 로그인 직후 리다이렉트된 첫 화면부터 조회한다.
       탭 복귀·포커스 재조회도 같은 관문을 지난다(로그아웃 뒤 다른 탭이 두드리지 않게). */
    if (!readAuthedHint()) return;
    const now = Date.now();
    if (!force && now - lastFetchAtRef.current < REFETCH_MIN_INTERVAL_MS) return;
    lastFetchAtRef.current = now;
    fetch("/api/notifications/unread-count", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { count?: number | null } | null) => {
        /* null = "확인하지 못했다"(집계 실패) — 0 으로 그리지 않고 지금 값을 둔다 */
        if (j && typeof j.count === "number") setCount(j.count);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!active) return;
    /* 첫 조회는 그대로 — 간격 제한 없이 마운트 즉시 */
    refetch(true);

    /* [967 · 24] 읽음 처리 화면이 남은 수를 알려 주면 그 값으로 — 0 이면 배지가 사라진다 */
    const onRead = (ev: Event) => {
      const remaining = readNotificationsReadDetail(ev);
      if (remaining !== null) setCount(remaining);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refetch(false);
    };
    const onFocus = () => refetch(false);
    window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [refetch, active]);

  /* 모바일25 — 홈 화면 아이콘 배지(App Badging API). PWA 설치 사용자의
     앱 아이콘에 미읽음 수를 싣는다. 지원 브라우저(설치된 PWA 한정)에서만
     동작하고 미지원이면 아무 일도 없다 — 폴리필·대체 UI 없음(벨 배지가 이미
     그 역할이다). 값은 위에서 받은 실측 카운트 그대로. */
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (typeof nav.setAppBadge !== "function") return;
    if (count > 0) nav.setAppBadge(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [count]);

  const cls =
    variant === "desktop"
      ? "press relative hidden h-9 w-9 items-center justify-center rounded-xl bg-[var(--glass-bg)] text-text-1 transition-colors hover:text-primary md:flex"
      : /* [1054] 40×40 실상자(폰 배율에서도 40px) — 가짜 요소 히트 영역(33px) 대신 */
        "nz-authed-only press relative -my-[2px] flex h-10 w-10 items-center justify-center";
  const size = variant === "desktop" ? 18 : 19;

  return (
    /* [970 · A-19] 셸 링크는 프리페치 없음 — 벨은 두 벌(desktop·mobile) 마운트라 프리페치도
       두 번 나갔다(사유·예외는 Header.tsx / TabBar.tsx). */
    <Link
      href="/notifications"
      prefetch={false}
      aria-label={count > 0 ? `알림 ${count}건` : "알림"}
      className={cls}
    >
      <Icon name="bell" size={size} />
      {count > 0 && (
        /* [962] 읽지 않은 알림 = 주홍 온점 배지, 처음 뜰 때 파문 한 번(njn-badge) */
        <span className="njn-badge absolute right-0.5 top-0.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 t-caption font-bold leading-none">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
