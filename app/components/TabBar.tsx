"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useEffect, useRef } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { useRoutePath } from "@/lib/client/route-path";
import Link from "next/link";
import { Icon } from "./Icon";
import { useTabBarCompact } from "@/lib/client/use-scroll-state";
import { tabBarActive } from "@/lib/client/shell-gates";
import { QUICK_NOTE_HOLD_MS, QUICK_NOTE_MOVE_PX, isPlainClick, isSameTabPath, scrollToTop } from "@/lib/client/tab-tap";

/** 균형 5슬롯(2-＋-2) — ＋가 정중앙에 오도록 재배치(2026-07-21 리디자인).
 *  홈·지도·기록(＋)·동네·마이. 통일 라인 아이콘 사용.
 *  [1003] 넷째 자리를 '분석' → '동네'로 되돌린다(소유자 지시 2026-09-17: "메뉴에서
 *  동네이야기가 있었는데 사라졌어"). [991] 이 자리를 분석에 준 근거는 30일 실측
 *  (/analysis 62회·251초 vs /town 31회·7초)이었는데, 60일로 늘려 다시 재면
 *  /town* 104뷰·24세션 vs /analysis* 111뷰·22세션 으로 사실상 동률이다 — 한 자리를
 *  분석이 독점할 근거가 없어졌다. 분석은 사라지지 않는다: 헤더 GNB(AI 분석 + 핵심
 *  4종)·좌측 내비·모바일 전체 메뉴·홈 AI 패널에 그대로 있다. 거꾸로 동네이야기는
 *  모바일에서 ☰ 를 열어야만 닿는 유일한 대분류였다.
 *  [970 · A-19] 셸에서 기본 프리페치를 남긴 곳은 이 5탭뿐 — 모바일에서 다음 이동 확률이
 *  가장 높은 링크다. 헤더·푸터·메뉴·알림 링크는 전부 prefetch={false}.
 *  [1085] 5탭도 기본 프리페치를 끄고 손이 닿을 때 · 첫 입력 뒤 쉬는 시간에 받는다(아래 TAB_IDLE_PREFETCH). */
const TABS: Array<{
  label: string;
  icon: string;
  href: string;
  center?: boolean;
  /** 이 탭을 함께 켜는 다른 경로 — 세그먼트 prefix */
  extra?: readonly string[];
  /** [1044] 이 탭 prefix 아래지만 켜지 않는 경로 */
  except?: readonly string[];
}> = [
  { label: "홈", icon: "house", href: "/" },
  { label: "지도", icon: "map", href: "/map" },
  // 중앙 ＋는 핵심 전환 동선 '노트 쓰기'(/notes/new) 고정
  /* [1218 · 43] 네이비 알약(.tabbar-write) 대신 다른 탭과 같은 20px 아이콘 칸 · 라벨만 강조(center) — [1230 · D3] 강조색은 잉크 */
  { label: "기록", icon: "square-plus", href: "/notes/new", center: true },
  /* [1003] 동네이야기 카테고리 다섯 칸 중 넷은 라우트가 app/town 밖이다
     (/apply·/auctions·/supply·/redevelopment — lib/town/category-links). 거기서도
     같은 탭이 켜져야 길을 잃지 않는다.
     [1044] 뉴스(/town/news)는 동네에서 떨어져 나온 대분류라 이 탭을 켜지 않는다(except) — 탭 다섯에 뉴스 자리는 없다. */
  /* [1216] 소유자 2026-11-29 "여기에는 동네 말고 임장노트를 넣어줘" — 넷째 칸 = 임장노트 목록(/notes).
     쓰기 화면(/notes/new)은 가운데 "기록" 칸이 켠다. 동네이야기는 머리 메뉴 · 동네 묶음에서 그대로 간다. */
  { label: "임장노트", icon: "notebook-pen", href: "/notes", except: ["/notes/new"] },
  { label: "마이", icon: "user", href: "/my" },
];

/** 모바일 하단 플로팅 글래스 탭바 — 중앙 정렬·균형 5슬롯.
 *
 * 모바일 실측 4(2026-08-02): 중앙 기록(+) 원이 스크롤 중에도 본문 위에 떠
 * 콘텐츠를 가렸다. 아래로 읽어 내려가는 동안(=콘텐츠 소비 중)은 바를 살짝
 * 내리고 반투명하게 접고, 위로 스크롤(=이동 의도)하면 즉시 복원한다. */
/* [1085 · 속도·비용] 탭 다섯의 기본 프리페치(화면에 보이면 곧바로)를 끄고 "뜻이 보일 때"로 바꾼다.
   운영 실측(2026-10-22 · 폰 Lighthouse · 단지 화면): 탭바가 늘 화면 안이라 모든 화면이 첫 로드 직후 홈·기록·동네·마이의
   RSC 를 받았다 — 압축 전 123 + 39 + 91KB(정적 셋) + /my(개인화 · 캐시 없음 → 화면마다 함수 1회). 이 프리페치를 막으면
   TBT 1,860 → 1,550ms · 전송 −66KB. 규칙: ① 손가락·마우스가 탭에 닿는 순간(touchstart·pointerenter·focus) 그 탭을 받는다
   (마이 포함 — 누르기 직전 1회) ② 정적 탭(홈·지도·기록·동네)은 첫 스크롤·터치 뒤 또는 15초 뒤 쉬는 시간에 미리 받는다
   (이동 속도는 예전과 같다) — 마이는 ①만. */
const TAB_IDLE_PREFETCH = ["/", "/map", "/notes/new", "/notes"] as const;
const TAB_PREFETCH_WAKE = ["scroll", "pointerdown", "touchstart", "keydown"] as const;
const TAB_PREFETCH_FALLBACK_MS = 15_000;

export function TabBar() {
  const pathname = useRoutePath();
  const router = useRouter();

  useEffect(() => {
    /* 탭바는 폰(md 미만)에서만 보인다 — 넓은 화면에서는 예전처럼 아무것도 미리 받지 않는다(숨은 링크는 프리페치되지 않았다) */
    if (typeof window.matchMedia === "function" && !window.matchMedia("(max-width: 767px)").matches) return;
    let done = false;
    let timer = 0;
    const run = () => {
      if (done) return;
      done = true;
      for (const ev of TAB_PREFETCH_WAKE) window.removeEventListener(ev, run);
      window.clearTimeout(timer);
      const go = () => {
        for (const href of TAB_IDLE_PREFETCH) if (href !== pathname) router.prefetch(href);
      };
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 });
      else window.setTimeout(go, 1500);
    };
    for (const ev of TAB_PREFETCH_WAKE) window.addEventListener(ev, run, { passive: true, once: true });
    timer = window.setTimeout(run, TAB_PREFETCH_FALLBACK_MS);
    return () => {
      done = true;
      for (const ev of TAB_PREFETCH_WAKE) window.removeEventListener(ev, run);
      window.clearTimeout(timer);
    };
  }, [router, pathname]);

  const intent = (href: string) => () => router.prefetch(href);
  const isActive = (tab: (typeof TABS)[number]) => tabBarActive(tab.href, pathname, tab.extra, tab.except);

  /* [1219 · 44] "기록" 길게(500ms) → 마지막 단지로 바로 노트 쓰기(lib/client/tab-gestures quickNoteHref). 누른 채 10px 넘게 움직이면 취소(스크롤).
     길게 눌러 이동했으면 뒤따르는 click 은 삼킨다 · 다음 누름에서 표식을 지운다(click 이 안 오는 기기도 있다). */
  const hold = useRef<{ t: number; x: number; y: number; fired: boolean }>({ t: 0, x: 0, y: 0, fired: false });
  const holdEnd = () => window.clearTimeout(hold.current.t);
  useEffect(() => holdEnd, []);
  const quickNote = {
    onPointerDown: (e: ReactPointerEvent) => {
      holdEnd();
      hold.current = {
        x: e.clientX,
        y: e.clientY,
        fired: false,
        t: window.setTimeout(() => {
          hold.current.fired = true;
          /* [1219 · 번들] 길게 누른 순간에만 받는다 — 주소 고르기(저장소 파싱) · 진동은 모든 화면 첫 로드에서 뺀다(탭바는 어디에나 실린다) */
          void Promise.all([import("@/lib/client/tab-gestures"), import("@/lib/client/haptics")])
            .then(([g, h]) => {
              h.tapHaptic();
              router.push(g.readQuickNoteHref());
            })
            .catch(() => router.push("/notes/new"));
        }, QUICK_NOTE_HOLD_MS),
      };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const h = hold.current;
      if (Math.abs(e.clientX - h.x) > QUICK_NOTE_MOVE_PX || Math.abs(e.clientY - h.y) > QUICK_NOTE_MOVE_PX) holdEnd();
    },
    onPointerUp: holdEnd,
    onPointerCancel: holdEnd,
    onPointerLeave: holdEnd,
    /* 안드로이드 길게 누르기 메뉴는 이 링크에서만 막는다 — iOS 링크 미리보기는 아래 style(-webkit-touch-callout) */
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
    style: { WebkitTouchCallout: "none" } as const,
  };

  /* [1219 · 43] 지금 화면의 탭을 다시 누르면 이동하지 않고 맨 위로(움직임 줄이기면 바로). 하위 화면(/notes/123)에서는 탭 첫 화면으로 — 예전 그대로 */
  const onTabClick = (tab: (typeof TABS)[number]) => (e: ReactMouseEvent) => {
    if (tab.center && hold.current.fired) {
      hold.current.fired = false;
      e.preventDefault();
      return;
    }
    if (isSameTabPath(tab.href, pathname) && isPlainClick(e)) {
      e.preventDefault();
      scrollToTop();
    }
  };

  /* [968 · 12] 접기 판정은 공용 스크롤 상태(리스너 하나·rAF)에서 받는다 — 규칙(아래로
     8px 이상 + 160px 아래면 접고, 위로 8px 이상이면 즉시 펼침)은 lib/client/
     use-scroll-state 의 순수 함수 nextTabBarCompact 그대로다. */
  const compact = useTabBarCompact();

  /* [968 · 40] 예전(모바일6)에는 쿠키 동의가 미결정이면 탭바를 통째로 접었다(null) —
     첫 방문자는 결정 전까지 지도·기록·동네 탭에 손이 닿지 않았다. 이제 배너 쪽이
     탭바 **위**(bottom: --nz-tabbar-offset)에 컴팩트하게 서고 탭바는 늘 그린다. */

  return (
    <nav
      className={`tabbar-autohide fixed left-1/2 z-50 w-[min(420px,calc(100%-28px))] -translate-x-1/2 transition-all duration-300 md:hidden ${
        compact ? "translate-y-[14px] opacity-85" : ""
      }`}
      /* 소유자 캡처(2026-08-04): 바가 콘텐츠 버튼을 가렸다 — 더 아래로,
         더 얇게. 바닥 여백 16→6px(safe-area 는 그대로 존중 — 홈 인디케이터
         아래로는 안 내린다). 글씨 11px 은 유지(이전 요청: 메뉴 글씨는 키움). */
      style={{ bottom: "max(6px, env(safe-area-inset-bottom, 0px))" }}
      aria-label="하단 내비게이션"
    >
      <div className="tabbar-row glass-strong grid grid-cols-5 items-stretch rounded-3xl px-2 pb-1 pt-1 shadow-[0_12px_32px_rgba(15,23,42,.18)]">
        {/* [1218 · 43] 소유자 "기록 칸도 다른 탭처럼" — 가운데 칸 전용 가지(.tabbar-write 네이비 알약)를 걷고 한 모양으로 그린다.
            다른 점은 하나: center 칸 라벨 · 아이콘은 늘 text-primary(주 행동). 채움 파랑 없음. */}
        {TABS.map((tab) => (
            <Link
              key={tab.label}
              href={tab.href}
              prefetch={false}
              onTouchStart={intent(tab.href)}
              onPointerEnter={intent(tab.href)}
              onFocus={intent(tab.href)}
              onClick={onTabClick(tab)}
              {...(tab.center ? quickNote : null)}
              aria-current={isActive(tab) ? "page" : undefined}
              /* [968 · 34] 탭 한 칸 = py 6 + 아이콘 20 + 간격 2 + 글자 12 + py 6 = 46px
                 (예전 py-1 은 42px 로 44px 터치 하한 미달). 바는 4px 자라 56px —
                 globals.css --nz-tabbar-offset 도 64→68px 로 같이 올렸다. */
              className={`relative flex flex-col items-center gap-[2px] py-1.5 transition-colors ${
                /* [970 · A-03] 활성 탭도 text-primary(사유는 위 "기록" 라벨 주석)
                   [975] 비활성 text-3 → text-2: 탭바는 반투명 유리라 뒤 배경이
                   비쳐 실제 바탕이 #d1d6dc 정도가 된다. 거기서 text-3 는 3.75:1
                   이었다(axe 실측). 이 라벨은 모든 화면 아래에 늘 떠 있다. */
                /* [1230 · D3] 파랑(text-primary) → 잉크 — 탭바는 링크 글자가 아니라 내비 상태라 머리 메뉴(1229 · E13)와 같은 잉크. 기록 칸도 잉크 */
                isActive(tab) || tab.center ? "text-ink" : "text-text-2"
              }`}
            >
              {/* [1000 · 리퀴드 글래스] 현재 탭 뒤에 떠 있는 연한 유리 알약 — 온점(아래)과 함께
                  "여기"를 면으로도 말한다. 색은 primary 10% 라 유리 뒤 배경이 어두워도 살아 있다. */}
              <span
                aria-hidden="true"
                className={`absolute inset-x-0.5 bottom-0.5 top-1 -z-10 rounded-lg transition-opacity duration-200 ${
                  isActive(tab)
                    ? "opacity-100 bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] [box-shadow:inset_0_1px_0_var(--glass-edge)]"
                    : "opacity-0"
                }`}
              />
              {/* [962] 현재 탭 = 온점. 탭이 바뀌면 한 번 튄다(njn-pop) — 브랜드 색이 상태 언어가 된다 */}
              <span
                className={`absolute top-0 h-[5px] w-[5px] rounded-full bg-brand-red transition-opacity ${
                  isActive(tab) ? "njn-pop-once opacity-100" : "opacity-0"
                }`}
              />
              <span
                className={`flex leading-none transition-transform duration-200 ${
                  isActive(tab) ? "scale-110" : ""
                }`}
              >
                <Icon name={tab.icon} size={20} />
              </span>
              <span
                className={`t-sub leading-none ${
                  isActive(tab) ? "font-bold" : "font-semibold"
                }`}
              >
                {tab.label}
              </span>
            </Link>
        ))}
      </div>
    </nav>
  );
}
