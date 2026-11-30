"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { NAV, menuOrder, navGroupOf } from "./nav-data";
import { ThemeToggle } from "./ThemeToggle";
import { FontSizeToggle } from "./FontSizeToggle";
import { isReachMode, setReachMode } from "@/lib/client/reach-mode";
import nextDynamic from "next/dynamic";

/* [1058] PushSubscribe(+ lib/push/subscribe-client)는 시트가 열린 뒤에만 내려받는다 — 이 메뉴는 레이아웃에 있어 정적 import 는 모든 화면의 첫 번들에 실린다(1058 에서 커져 /my/settings 497KB · /complex 479KB). */
const PushSubscribe = nextDynamic(() => import("@/components/PushSubscribe").then((m) => m.PushSubscribe), { ssr: false });
import { Icon } from "./Icon";
import { getSessionLite } from "@/lib/client/session-lite";
import { loginReturnHref, signupReturnHref } from "@/lib/client/shell-gates";
import { useScrollLock } from "@/lib/client/use-scroll-lock";
import { isInstalled, trackPwa } from "@/lib/client/pwa-install";
import {
  captureInstallPrompt,
  isIosSafari,
  requestIosInstallHint,
  takeDeferredInstallPrompt,
  useInstallPromptAvailable,
} from "@/lib/client/pwa-install-prompt";

/** [1219 · 50] "한 손 모드" 스위치 — 글자 크게(FontSizeToggle)와 같은 줄 모양. 상태는 <html data-reach> 가 원본(lib/client/reach-mode) */
function ReachToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isReachMode()), []);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        setReachMode(!on);
        setOn(!on);
      }}
      className="flex items-center gap-2.5 rounded-lg px-3 py-[9px] t-body font-semibold text-text-2 transition-colors active:text-primary"
    >
      <Icon name="phone" size={17} />
      <span className="truncate">한 손 모드</span>
      <span aria-hidden="true" className={`ml-auto t-sub font-bold ${on ? "text-primary" : "text-text-3"}`}>
        {on ? "켬" : "끔"}
      </span>
    </button>
  );
}

/** [968 · 36] 시트를 오른쪽(가장자리 쪽)으로 이만큼 끌면 닫힌다 */
const SWIPE_CLOSE_PX = 60;

/** 모바일 전체 메뉴 — ☰ 트리거 + 우측 슬라이드 글래스 시트 (md:hidden)
 *  GNB 4 대분류 + 서비스·내 계정·고객지원 섹션까지 노출하는 전체 사이트 디렉토리.
 *  닫힘: 배경 탭 · ✕ · 라우트 변경. 열림 동안 body 스크롤 잠금.
 *  오버레이는 createPortal로 document.body에 렌더 — 헤더 글래스의 backdrop-filter가
 *  position:fixed 컨테이닝 블록이 되어 시트 높이가 헤더로 클램프되던 문제를 회피. */

/** 대분류 라벨 → 라인 아이콘 이름 ([1003] 요금제 · [1011] "내 집 마련"은 임장노트 하위로 내려가 표에서 빠졌다 — 사유는 nav-data.ts) */
const CAT_ICON: Record<string, string> = {
  /* [1110] 실거래 대분류는 뺐다(nav-data) — 여섯 묶음 */
  임장노트: "notebook-pen",
  /* [1202] 지도 + AI 분석 → 지도·분석 한 칸 · 더보기 "도구" */
  "지도·분석": "map",
  동네: "messages-square",
  뉴스: "newspaper",
  도구: "calculator",
  요금제: "credit-card",
};

/* [1218 · 44] 묶음 순서는 하단 탭과 같게 — nav-data menuOrder 주석 */
const MENU_NAV = menuOrder(NAV);

type LinkItem = { label: string; href: string; icon: string };

/* [991] 전체 메뉴 43링크 → 12. 서비스 12개 묶음(추천·템플릿·Q&A·매물·개발물건·
   정비사업·데이터 현황·상점·제휴)은 30일 동안 이 메뉴에서 열린 적이 없거나(체류 1~3초)
   991 원칙 ② 에 따라 보관 대상이다. 계정은 마이·구독·설정 셋, 지원은 고객센터 하나 —
   포인트·알림·매물은 마이 안에서, 법적 고지·가이드는 푸터에서 닿는다. */
const ACCOUNT_LINKS: LinkItem[] = [
  { label: "마이페이지", href: "/my", icon: "user" },
  /* [1056 · C4] 관심 단지 · 포인트·미션 — 데스크톱 좌측 내비(DesktopSideNav 마이 묶음)에는 있는데 폰 전체 메뉴에만 없었다.
     아이콘은 Icon.tsx ICON_PATHS 에 있는 이름만(heart = 관심, coin = 포인트). */
  { label: "관심 단지", href: "/my/watchlist", icon: "heart" },
  { label: "포인트·미션", href: "/my/points", icon: "coin" },
  /* [1000] 구독 "관리"는 /my/subscription(내 플랜·결제 내역·해지) — /subscription 은 파는 화면 */
  { label: "구독 관리", href: "/my/subscription", icon: "crown" },
  { label: "설정", href: "/my/settings", icon: "settings" },
];

const SUPPORT_LINKS: LinkItem[] = [
  { label: "고객센터", href: "/support", icon: "life" },
  { label: "내 문의", href: "/my/support", icon: "mail" },
];

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  /* 소유자 캡처(2026-08-04) — 로그인했는데 하단에 "로그인" 버튼이 그대로.
     하단 버튼이 세션과 무관한 하드코딩이었다. HeaderAuth 와 같은 경량 세션
     조회로 상태를 반영한다(판정 전 null 동안은 중립 렌더 — 틀린 버튼을
     먼저 보여주지 않는다). */
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  /* [1007 · V2a-3] 시트는 한 번만 마운트해 두지만(아래 2026-08-18 결정), 그 안의 PushSubscribe 는
     **처음 열릴 때** 마운트한다. 예전엔 페이지마다 닫힌 시트 안에서 마운트되어 서비스워커 조회까지
     돌았다(공개키 GET 943회/일은 PushSubscribe 쪽에서 없앴다). 한 번 열리면 계속 마운트해 둔다 —
     열고 닫을 때마다 다시 만들지 않는다. */
  const [everOpened, setEverOpened] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  /* [966] ☰ → 시트를 aria-controls 로 잇는다(포털이라 DOM 상 떨어져 있어도 id 로 연결) */
  const sheetId = useId();
  /* pointerdown 즉시 열기의 레이스 방어 — 여는 손가락을 떼는 순간의 click 이
     방금 나타난 딤 배경에 떨어져 "열리자마자 닫히는" 문제(로컬 재현 확인).
     열림 직후 350ms 동안은 배경 닫기를 무시한다(✕ 버튼·ESC 는 가드 없음). */
  const openedAtRef = useRef(0);
  /* [1217 · 메뉴가 안 닫혀] 소유자 캡처(설치 앱): ✕ 를 눌러도 메뉴가 다시 열렸다(운영 재현).
     ✕ 는 머리줄 ☰ 와 같은 자리(오른쪽 위)에 있고, ✕ 가 pointerdown 에서 닫으면 시트가 즉시 inert 가 되어
     손을 떼는 순간의 click 이 아래 ☰ 로 떨어져 openMenu 가 다시 불렸다. 닫은 뒤 400ms 동안은 열기를 무시한다. */
  const closedAtRef = useRef(0);
  const pathname = usePathname();

  const openMenu = () => {
    if (Date.now() - closedAtRef.current < 400) return;
    openedAtRef.current = Date.now();
    setOpen(true);
    setEverOpened(true);
  };
  /* 닫은 직후 손을 떼며 나오는 click 한 번을 삼킨다 — 시트가 inert 가 되면 그 click 이 아래 페이지(링크 · ☰)로 떨어졌다
     (운영 재현: 딤을 눌러 닫았더니 그 밑의 /about 링크로 이동). 400ms 안의 첫 click 만 · 그 뒤 자동 해제 */
  const swallowNextClick = () => {
    const swallow = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 400);
  };
  const closeMenu = (e?: { type?: string }) => {
    closedAtRef.current = Date.now();
    if (e?.type === "pointerdown") swallowNextClick();
    setOpen(false);
  };
  const closeFromBackdrop = (e?: { type?: string }) => {
    if (Date.now() - openedAtRef.current < 350) return;
    closeMenu(e);
  };

  useEffect(() => {
    setMounted(true);
    let cancelled = false;
    // 최적화 26 — 공유 세션 조회로 수렴(HeaderAuth 와 같은 요청 재사용)
    getSessionLite().then((s) => {
      if (!cancelled) setLoggedIn(Boolean(s?.user?.email));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  /* [970 · A-15] 하단 "로그인" 도 지금 화면으로 돌아오게 — 쿼리는 마운트 뒤 window 에서
     (HeaderAuth 와 같은 사유: 정적 셸에서 useSearchParams 는 Suspense 경계가 필요하다). */
  const [search, setSearch] = useState("");
  useEffect(() => {
    setSearch(window.location.search);
  }, [pathname]);
  const loginHref = loginReturnHref(pathname, search);
  /* [1086 · A4] 회원가입도 지금 화면으로 돌아오게(가입 → 관심 지역 → 하던 화면) */
  const signupHref = signupReturnHref(pathname, search);

  /* [968 · 35] 배경 스크롤 잠금 — 예전 body.style.overflow="hidden" 은 iOS 사파리가
     무시해 시트 뒤 페이지가 그대로 스크롤됐다. 공용 훅(body fixed + 위치 복원)으로. */
  useScrollLock(open);

  /* [968 · 36] 스와이프 닫기 — 시트(오른쪽에서 나온 패널) 위에서 손가락을 오른쪽으로
     60px 이상 끌면 닫힌다. 세로 이동이 더 크면 목록 스크롤로 보고 손을 뗀다.
     리스너는 전부 passive(스크롤을 막지 않는다) · 마우스는 제외(터치·펜만). */
  const swipe = useRef<{ id: number; x: number; y: number; decided: boolean } | null>(null);
  const onPanelPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, decided: false };
  }, []);
  useEffect(() => {
    if (!open) return;
    const el = panelRef.current;
    if (!el) return;
    const onMove = (e: PointerEvent) => {
      const s = swipe.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.decided) {
        /* 축 판정: 어느 쪽이든 8px 넘게 움직인 첫 순간에 한 번만 정한다 */
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.decided = true;
        if (Math.abs(dy) > Math.abs(dx)) {
          swipe.current = null; // 세로 스크롤 — 제스처 포기
          return;
        }
      }
      if (dx >= SWIPE_CLOSE_PX) {
        swipe.current = null;
        closedAtRef.current = Date.now();
        setOpen(false);
      }
    };
    const onEnd = () => {
      swipe.current = null;
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerup", onEnd, { passive: true });
    el.addEventListener("pointercancel", onEnd, { passive: true });
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
      swipe.current = null;
    };
  }, [open]);

  /* [968 · 47] "홈 화면에 추가" — 브라우저가 beforeinstallprompt 를 보내 왔으면(Chromium)
     그 이벤트로 설치 다이얼로그를 띄우고, iOS 사파리면 공유 시트 안내(IosInstallHint)를
     연다. 이미 앱으로 실행 중(standalone)이거나 둘 다 아니면 항목을 그리지 않는다 —
     눌러도 아무 일도 없는 버튼은 만들지 않는다. */
  const installAvailable = useInstallPromptAvailable();
  const [iosSafari, setIosSafari] = useState(false);
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    captureInstallPrompt();
    setIosSafari(isIosSafari());
    setStandalone(isInstalled());
  }, []);
  const showInstallItem = !standalone && (installAvailable || iosSafari);
  const onInstallClick = useCallback(async () => {
    setOpen(false);
    const deferred = takeDeferredInstallPrompt();
    if (deferred) {
      trackPwa("pwa_install_menu_click", { via: "prompt" });
      try {
        await deferred.prompt();
        const choice = await deferred.userChoice;
        trackPwa("pwa_install_prompt_result", { outcome: choice.outcome, source: "menu" });
      } catch {
        /* 이미 소비된 이벤트 — 조용히 넘긴다(다음 페이지 로드에 다시 온다) */
      }
      return;
    }
    if (isIosSafari()) {
      trackPwa("pwa_install_menu_click", { via: "ios-hint" });
      requestIosInstallHint();
    }
  }, []);

  /* 항목 48 — 모바일 주 내비게이션인데 ESC·포커스 이동·복원이 전부 없었다.
     열리면 패널로 포커스를 옮기고, ESC 로 닫으며, 닫히면 연 버튼으로 되돌린다.
     (Tab 순환까지 필요한 다른 다이얼로그는 ui/Modal 이 담당 — 이 메뉴는 링크
     목록이라 순환보다 ESC·복원이 실질이다.) */
  useEffect(() => {
    if (!open) return;
    const restoreTo =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      restoreTo?.focus?.();
    };
  }, [open]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  /* [1044] 대분류는 "가장 긴 접두 하나"만 켠다(nav-data navGroupOf) — 뉴스 화면에서 동네·뉴스가 같이 켜지지 않게 */
  const activeNavLabel = navGroupOf(pathname)?.label ?? null;

  /* [1217 · 메뉴칸] 내 계정 · 지원 줄도 위 하위 링크와 같은 타일(높이 44 · 옅은 면) */
  const rowClass = (href: string) =>
    isActive(href)
      ? "flex min-h-11 items-center gap-2.5 rounded-xl bg-primary-soft px-3 t-body font-bold text-primary"
      : "flex min-h-11 items-center gap-2.5 rounded-xl bg-bg px-3 t-body font-semibold text-text-1 transition-colors active:bg-primary-soft active:text-primary";

  return (
    <>
      <button
        type="button"
        aria-label="전체 메뉴 열기"
        aria-expanded={open}
        aria-controls={sheetId}
        onPointerDown={openMenu}
        onClick={openMenu}
        /* [1054] 40×40 실상자(h-10/w-10 은 폰 배율에서도 40px) — after:-inset 히트 영역(33px) 대신 */
        className="relative -my-[2px] flex h-10 w-10 items-center justify-center rounded-xl text-text-1 transition-colors active:bg-[rgba(27, 75, 145,.08)] md:hidden"
      >
        <Icon name="menu" size={20} />
      </button>

      {/* 소유자 캡처(2026-08-18) — "열고 닫는 게 너무 느리다". 원인은 렌더 비용:
          시트 전체(링크 45개 + PushSubscribe 의 서비스워커 조회)가 **열 때마다
          마운트**되고 닫을 때 통째로 언마운트됐다. 한 번만 마운트해 두고
          transform/opacity 만 전환한다 — 열기는 즉시(트리거도 pointerdown),
          닫기는 200ms 슬라이드로 대칭. 닫힌 동안은 inert+invisible 로 포커스·
          보조기술에서 제외(visibility 는 전환이 끝난 뒤 꺼진다). */}
      {mounted &&
        createPortal(
        <div
          id={sheetId}
          role="dialog"
          aria-modal="true"
          aria-label="전체 메뉴"
          aria-hidden={!open}
          inert={!open}
          className={`fixed inset-0 z-[60] md:hidden ${
            open ? "visible" : "invisible [transition:visibility_0s_linear_220ms]"
          }`}
          /* [1217] 설치 앱(iOS)에서 딤 · 시트가 화면 아래 끝까지 안 닿았다(소유자 캡처 아래 회색 띠) — 큰 뷰포트 높이 이상 */
          style={{ minHeight: "100lvh" }}
        >
          {/* 배경 딤 — blur 없는 순수 딤(2026-08-04 결정 유지) + pointerdown 즉시 닫기 */}
          <button
            type="button"
            aria-label="메뉴 닫기"
            onPointerDown={closeFromBackdrop}
            onClick={closeFromBackdrop}
            className={`absolute inset-0 h-full w-full cursor-default transition-opacity duration-200 ${
              open ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            style={{ background: "rgba(20,26,38,.45)" }}
          />

          <div
            ref={panelRef}
            tabIndex={-1}
            onPointerDown={onPanelPointerDown}
            /* [968 · 35] 링크를 누르면 **내비게이션 전에** 닫는다(캡처 단계). 스크롤 잠금
               해제가 이전 스크롤 위치를 복원하는데, pathname 효과로 닫으면 새 페이지가
               커밋된 뒤라 새 페이지가 옛 위치로 튄다. 클릭 이벤트 안의 setState 는
               라우터 전환(transition)보다 먼저 커밋·효과 실행되므로 복원이 옛 페이지에서
               끝난 뒤 이동한다. */
            onClickCapture={(e) => {
              const t = e.target as Element | null;
              if (t?.closest("a")) setOpen(false);
            }}
            /* glass-strong(backdrop-filter) 제거 — 패널 배경이 불투명 surface 라
               블러는 보이지 않으면서 비용만 냈다. 그림자로 대체.
               전환은 transform 만(합성기 전용) — 레이아웃·페인트 비용 0. */
            className={`absolute right-0 top-0 flex h-full w-[86%] max-w-[360px] transform-gpu flex-col rounded-l-3xl outline-none shadow-[-16px_0_44px_rgba(15,23,42,.22)] transition-transform duration-200 [transition-timing-function:var(--ease-out)] ${
              open ? "translate-x-0" : "translate-x-full"
            }`}
            style={{
              background: "var(--surface)",
              paddingTop: "max(16px, env(safe-area-inset-top, 0px))",
              paddingBottom: "max(16px, env(safe-area-inset-bottom, 0px))",
            }}
          >
            <div className="flex items-center justify-between px-5 pb-2 pt-1">
              <span className="t-section font-bold text-ink">전체 메뉴</span>
              <button
                type="button"
                aria-label="메뉴 닫기"
                onPointerDown={closeMenu}
                onClick={closeMenu}
                className="relative -mr-[8px] flex h-10 w-10 items-center justify-center rounded-xl text-text-2 transition-colors active:bg-[rgba(27, 75, 145,.08)]"
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-2 pt-1">
              {/* 통합 검색 진입 */}
              <Link
                    prefetch={false}
                href="/search"
                className="mb-3 flex items-center gap-2 rounded-xl bg-[rgba(127,140,158,.08)] px-3.5 py-2.5 t-body text-text-3 ring-1 ring-line"
              >
                <Icon name="search" size={16} />
                지역·단지·매물 검색
              </Link>

              {/* 6 대분류 + 하위 메뉴 ([1003] 요금제 · [1008] 내 집 마련 포함 — NAV 를 그대로 읽는다) */}
              {/* [1217 · 메뉴칸] 소유자 "메뉴칸 개선" — 대분류 이름과 하위 링크가 같은 굵기 · 같은 간격의 글자 줄이라 어디까지가 한 묶음인지,
                  어디가 누르는 자리인지 안 보였다. 대분류 = 작은 머리(아이콘 · 이름 · ›), 하위 = 2열 타일(높이 44 · 옅은 면). 묶음 사이만 넓게 */}
              <nav className="flex flex-col gap-4">
                {MENU_NAV.map((item) => (
                  <div key={item.label}>
                    <Link
                    prefetch={false}
                      href={item.href}
                      className={
                        activeNavLabel === item.label
                          ? "flex min-h-10 items-center gap-2 px-1 t-body font-bold text-primary"
                          : "flex min-h-10 items-center gap-2 px-1 t-body font-bold text-ink transition-colors active:text-primary"
                      }
                    >
                      <Icon name={CAT_ICON[item.label] ?? "search"} size={18} />
                      <span className="flex-1">{item.label}</span>
                      <span aria-hidden="true" className="t-sub text-text-3">›</span>
                    </Link>
                    {item.children && (
                      <div className="mt-1 grid grid-cols-2 gap-1.5">
                        {item.children.map((c) => (
                          <Link
                    prefetch={false}
                            key={c.href + c.label}
                            href={c.href}
                            className="flex min-h-11 items-center truncate rounded-xl bg-bg px-3 t-body font-semibold text-text-1 transition-colors active:bg-primary-soft active:text-primary"
                          >
                            {/* [970 · A-26] 2열 칸에서 잘리던 긴 라벨은 shortLabel(nav-data) */}
                            {c.shortLabel ?? c.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </nav>

              {/* [991] 내 계정 + 고객지원 — 한 묶음(2열). 서비스 12개 묶음은 삭제(파일 위 주석). [1056 · C4] 관심 단지 · 포인트·미션 추가로 일곱 줄. */}
              <div className="mt-5">
                <div className="mb-1 px-1 t-sub font-bold uppercase tracking-wide text-text-3">
                  내 계정 · 지원
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[...ACCOUNT_LINKS, ...SUPPORT_LINKS].map((l) => (
                    <Link prefetch={false} key={l.href + l.label} href={l.href} className={rowClass(l.href)}>
                      <Icon name={l.icon} size={17} />
                      <span className="truncate">{l.label}</span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* 화면·알림 설정 */}
              <div className="mt-5">
                <div className="mb-1 px-1 t-sub font-bold uppercase tracking-wide text-text-3">
                  화면 · 알림
                </div>
                <div className="grid grid-cols-2 items-center gap-x-1">
                  <ThemeToggle />
                  {/* [1218 · 49] 글자 크게 — 이 기기에만 기억(nz_font_lg) · 그리기 전 적용은 app/layout FONT_LG_SCRIPT */}
                  <FontSizeToggle />
                  {/* [1219 · 50] 한 손 모드 — 켜면 폰에서 머리줄을 화면 1/3 쯤으로 내린다(app/behaviors-1219.css) · 이 기기에만 기억 */}
                  <ReachToggle />
                  {/* [1007 · V2a-3] 처음 열릴 때부터 마운트 — 닫힌 시트에서 서비스워커를 두드리지 않는다.
                      [1058] 비로그인은 구독하지 않는다 — 권한을 허용해도 서버 저장이 401 이라 "알림 켜짐"만 남고 알림은 안 왔다.
                      로그인(설정으로 복귀)으로 보낸다. 판정 전(null)은 PushSubscribe 가 로그인 힌트로 스스로 가른다. */}
                  {loggedIn === false ? (
                    <Link
                      prefetch={false}
                      href="/login?callbackUrl=%2Fmy%2Fsettings"
                      className="flex items-center gap-2.5 rounded-lg px-3 py-[9px] t-body font-semibold text-text-2 transition-colors active:text-primary"
                    >
                      <Icon name="bell" size={17} />
                      <span className="truncate">알림 켜기 · 로그인</span>
                    </Link>
                  ) : (
                    <>{everOpened && <PushSubscribe />}</>
                  )}
                  {/* [968 · 47] 홈 화면에 추가 — 설치 배너(3일째 방문 조건)를 기다리지 않고
                      사용자가 직접 누르는 진입점. 설치 앱에서는 숨긴다. */}
                  {showInstallItem && (
                    <button
                      type="button"
                      onClick={onInstallClick}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-[9px] t-body font-semibold text-text-2 transition-colors active:bg-[rgba(27, 75, 145,.08)] active:text-primary"
                    >
                      <Icon name="square-plus" size={17} />
                      <span className="truncate">홈 화면에 추가</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 하단 — 세션 상태 반영 + primary CTA.
                판정 전(null)에는 마이페이지만(중립) — 틀린 로그인 버튼을 먼저
                보여주지 않는다. */}
            <div className="flex flex-col gap-2 border-t border-line px-4 pt-3">
              <div className="flex gap-2">
                {loggedIn === false && (
                  <Link prefetch={false} href={loginHref} className="glass flex-1 rounded-xl py-2.5 text-center t-body font-bold text-text-1">
                    로그인
                  </Link>
                )}
                {/* [1076] 비회원에게 "마이페이지"는 로그인 벽으로 가는 길일 뿐 — 그 자리에 회원가입(소유자 "잘 보이도록") */}
                {loggedIn === false ? (
                  <Link prefetch={false} href={signupHref} className="glass flex-1 rounded-xl py-2.5 text-center t-body font-bold text-primary">
                    회원가입
                  </Link>
                ) : (
                  <Link prefetch={false} href="/my" className="glass flex-1 rounded-xl py-2.5 text-center t-body font-bold text-text-1">
                    마이페이지
                  </Link>
                )}
                {loggedIn === true && (
                  /* [965] /logout 화면 — 프리페치되면 안 되므로 <a> (HeaderAuth 와 동일 사유) */
                  <a href="/logout" className="glass flex-1 rounded-xl py-2.5 text-center t-body font-bold text-text-2">
                    로그아웃
                  </a>
                )}
              </div>
              <Link prefetch={false} href="/notes/new" className="btn-primary rounded-xl py-3 text-center t-body font-bold">
                임장노트 쓰기
              </Link>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
