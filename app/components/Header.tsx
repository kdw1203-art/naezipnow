"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useRoutePath } from "@/lib/client/route-path";
import Link from "next/link";
import { Logo } from "./Logo";
import { HeaderAuth } from "./HeaderAuth";
import { HeaderSearch } from "./HeaderSearch";
import { MobileMenu } from "./MobileMenu";
import { NotificationBell } from "./NotificationBell";
import { NAV, navGroupOf } from "./nav-data";
import { Icon } from "./Icon";
import { useScrolledPast } from "@/lib/client/use-scroll-state";

/** 9m GNB — 호버 드롭다운(리퀴드 글래스) · 트렌드 갱신: 스크롤 인지 · 언더라인 인디케이터
 *  NAV 데이터는 nav-data.ts 공유 (데스크탑 GNB · 모바일 전체 메뉴 동기화) */

/** 글래스 플로팅 GNB — 데스크탑은 메뉴+검색+CTA, 모바일은 로고+아이콘 */
/* [1229] 머리 "노트 쓰기"를 감추는 화면 — 본문에 같은 단추가 이미 있거나(홈 · 공개 노트) 그 화면이 쓰기 자체(작성) */
const HIDE_HEADER_WRITE = new Set(["/", "/notes", "/notes/new"]);

export function Header() {
  const pathname = useRoutePath();
  /* [1044] 대분류 활성은 "가장 긴 접두 하나"(nav-data navGroupOf) — 뉴스(/town/news)가 동네(/town)에서 떨어져 나와
     예전 startsWith 로는 뉴스 화면에서 동네·뉴스가 둘 다 켜진다. */
  const activeLabel = navGroupOf(pathname)?.label ?? null;
  const moreItems = NAV.filter((item) => item.more);
  const moreActive = moreItems.some((item) => item.label === activeLabel);

  /* [968 · 12] 스크롤 인지 — 공용 스크롤 상태(리스너 하나·rAF)에서 8px 경계만 받는다.
     예전엔 이 컴포넌트가 scroll 이벤트마다 setState 했다(터치는 프레임당 여러 번). */
  const scrolled = useScrolledPast(8);
  /* [1206 → 1217] 홈 첫 화면에서 머리 검색을 감추던 규칙은 걷었다 — 홈 첫 판이 사이트 검색이 아니라 "다녀온 단지"(노트 쓰기) 검색이 됐고,
     감춘 자리가 빈칸으로 보였다(소유자 캡처). 머리 검색은 어느 화면에서나 같은 자리에 있다. */

  return (
    <header
      /* [968 · 12] 축소는 transform 으로만 — 예전엔 padding-top 14→8 · h-12→h-11 로
         sticky 상자 높이를 바꿔 **문서 전체를 리플로우**시켰다(스크롤마다 8px 경계를
         오갈 때). 이제 바깥 상자는 그대로 두고 안쪽 셸을 scale(.96) 한다(CSS
         .header-scrolled, 합성기 전용). 상자가 안 줄어 생기는 투명 띠는 pointer-events
         로 본문에 넘긴다(.site-header). */
      className="site-header sticky top-0 z-50 px-3.5 md:px-5"
      /* [1217 · 머리 여백] 소유자 캡처(설치 앱): 머리줄이 상태바 띠에 붙어 위가 잘려 보였다 — 세이프에어리어 아래로 띄운다.
         [1223] 소유자 캡처: 위 공간이 비어 보였다 — 8 → 4px · 브라우저 탭 14 → 10px(바깥 띠는 바탕색, globals .site-header) */
      /* [1229 · 상태바] 소유자 캡처(iOS 26 설치 앱): 알약 위 가장자리가 흐렸다 — iOS 26 이 상태바 아래로 조금 더 번지는 시스템 흐림을 얹어
         4px 띄운 알약 윗변이 그 안에 들었다. 세이프에어리어 + 14px 로 흐림 밖에 둔다(브라우저 탭은 세이프에어리어 0 이라 10px 그대로) */
      style={{ paddingTop: "max(10px, calc(env(safe-area-inset-top, 0px) + 14px))" }}
    >
      <div
        /* [1003] 가로 예산 — NAV 가 4 → 5 대분류(요금제 추가)가 되면서 한 줄이 그만큼
           길어졌다. 라벨을 줄이면 대분류 이름이 표면마다 달라지므로(모바일 전체 메뉴·
           좌측 내비가 같은 NAV 를 읽는다) **간격만** 좁힌다: 묶음 사이 md 10px ·
           lg 16px · xl 부터 원래 24px. 실측 기준은 "어느 폭에서도 4칸 시절보다 넓어지지
           않을 것" 이다 — lg(1024px)에서 검색 필드(232px)까지 들어오는 구간이 가장 빠듯해
           거기서 8px 을 돌려받는다. 아래 메뉴 항목 패딩도 같은 계단을 쓴다.
           [1008 · J → 1011] NAV 는 5 → 6 이었다가 다시 5 로 돌아왔다("내 집 마련"이 임장노트 하위로).
           아래 lg 간격 12px 은 6칸 시절의 여유값이라 5칸에서는 더 넉넉하다 — 좁히는 방향이라 되돌리지 않는다.
           실측(Playwright, 비로그인 — 로그인 아바타보다 "로그인·
           회원가입"이 16px 넓어 가장 빠듯하다): 1024px 에서 16px 이 모자라 알림 벨(36→29px)·노트 쓰기(78→69px)가
           눌려 찌그러졌다. lg 묶음 간격만 16 → 12px(칸 6개 × 4px = 24px 회수) — 1024px 에 8px 이 남고,
           768·900px(검색 필드 없음)과 xl(24px) 은 그대로다. 라벨·글자 크기는 건드리지 않는다. */
        className={`header-shell mx-auto flex max-w-[1240px] items-center gap-2 rounded-2xl px-3.5 md:gap-2 md:px-5 lg:gap-2.5 xl:gap-6 ${
          /* 모바일3 — 본문 밀도를 줄인 뒤(2026-08-03 토큰 축소) 헤더가 상대적으로
             커 보였다. 모바일만 한 단계 축소: 56px→48px. 44px 는 터치 타깃 하한선이라
             그 밑으로는 내리지 않는다(스크롤 축소도 48×.96=46px 에서 멈춘다). md+ 원복. */
          scrolled ? "glass-strong header-scrolled h-12 md:h-14" : "glass h-12 md:h-14"
        }`}
      >
        {/* [970 · A-19] 셸 링크는 뷰포트 프리페치를 끈다 — 헤더·푸터·메뉴만으로 페이지마다
            RSC 프리페치가 24건씩 나갔다. 다음 이동 확률이 가장 높은 모바일 탭바 5탭만
            기본 프리페치를 남긴다(TabBar.tsx). */}
        <Link href="/" prefetch={false} aria-label="내집나우 홈" className="press njn-logo shrink-0">
          <Logo />
        </Link>

        {/* 데스크탑 메뉴 — 9m 호버 드롭다운 + 언더라인 인디케이터 */}
        {/* [1108] 대분류 6 → 7("실거래") — 운영 실측(Playwright · 비로그인): 7칸이면 1024px 에서 70px · 768px 에서 72px 이 넘쳐 알림 벨이 18px 로 찌그러졌다
            (6칸 시절에도 각 10 · 15px 이 넘치고 있었다). 라벨은 그대로 두고 **간격만** 한 계단 더: 항목 좌우 패딩 md 4 · lg 6 · xl 14px, 항목 사이 md 0 · lg 2px,
            묶음 사이 md 8 · lg 10 · xl 24px, 검색칸 lg 180 · xl 252px(HeaderSearch), "노트 쓰기" md 12 · lg 16px. 실측 뒤: 768 · 1024 · 1100 · 1280 넘침 0 · 벨 36px. */}
        <nav className="hidden shrink-0 gap-0 t-body font-semibold text-text-1 md:flex lg:gap-0.5">
          {NAV.filter((item) => !item.more).map((item) => {
            const active = activeLabel === item.label;
            return (
              <div
                key={item.label}
                className="group relative"
                /* [966] 드롭다운은 CSS(group-focus-within)로만 열린다 — 키보드 사용자가
                   Esc 로 닫을 길이 없었다. 활성 요소를 blur 하면 focus-within 이 풀린다.
                   (브라우저는 blur 된 자리를 다음 Tab 시작점으로 기억한다) */
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  const el = document.activeElement;
                  if (el instanceof HTMLElement && e.currentTarget.contains(el)) el.blur();
                }}
              >
                <Link
                  href={item.href}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  data-active={active ? "true" : undefined}
                  /* [1003] 좌우 패딩 14→10px(xl 부터 14px 로 복귀) — 위 gap 축소와 같은
                     사유다. 글자 크기·라벨은 그대로 두고, whitespace-nowrap 으로 좁아질
                     때 라벨이 두 줄로 접히지 않게 한다(접히면 헤더 높이가 흔들린다). */
                  className={
                    active
                      ? "nav-underline block whitespace-nowrap rounded-lg bg-primary-soft px-1 py-[7px] text-primary transition-colors lg:px-1.5 xl:px-3.5"
                      : "nav-underline block whitespace-nowrap rounded-lg px-1 py-[7px] text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.07)] hover:text-primary lg:px-1.5 xl:px-3.5"
                  }
                >
                  {item.label}
                </Link>
                {/* [999] 드롭다운은 모든 md+ 폭에서 hover/focus 로 연다(소유자 지시 — 998 의 lg:hidden 되돌림).
                    좌측 내비는 가장자리 hover 오버레이라 둘이 겹치지 않는다. */}
                {item.children && (
                  <div className="invisible absolute left-0 top-full z-50 pt-2 opacity-0 transition-all duration-[180ms] group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                    {/* [970 · A-01] 인라인 흰 배경(rgba(255,255,255,.9))을 걷었다 — 다크에서 흰 판 위
                        밝은 글자라 항목이 안 보였다. .popover-surface 는 surface 토큰 92%(양 테마). */}
                    <div className="glass-strong dropdown-panel popover-surface min-w-[168px] rounded-2xl p-1.5">
                      {item.children.map((c) => (
                        <Link
                          key={c.href + c.label}
                          href={c.href}
                          prefetch={false}
                          /* [963] whitespace-nowrap — "통합 지도 (탐색·실거래·매물)" 이
                             168px 패널 안에서 3줄로 접혀 메뉴가 세로로 길어졌다.
                             메뉴 항목은 접지 않고 패널이 가장 긴 라벨에 맞춰 넓어진다. */
                          className="block whitespace-nowrap rounded-lg px-3 py-2 t-body font-semibold text-text-1 transition-all duration-[120ms] hover:translate-x-0.5 hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary"
                        >
                          {c.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {/* [1127 · 핵심 넷 + 더보기] 소유자 2026-11-10(토스 심사 완료 뒤) — 상단은 임장노트 · 지도 · AI 분석 · 동네 넷만 펼치고,
              뉴스 · 요금제는 "더보기" 하나로 접는다(nav-data more). 링크는 전부 서버 HTML 에 그대로 있다(크롤 경로 · 요금제 두 번에 닿음).
              뉴스 · 요금제 화면에 있으면 "더보기"가 켜진다. 좌측 내비 · 모바일 전체 메뉴 · 푸터는 여섯 그대로. */}
          {moreItems.length > 0 && (
            <div
              className="group relative"
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                const el = document.activeElement;
                if (el instanceof HTMLElement && e.currentTarget.contains(el)) el.blur();
              }}
            >
              <button
                type="button"
                aria-haspopup="true"
                /* 누르면 초점을 잡아 판을 연다 — 사파리 · 터치 화면은 버튼을 눌러도 초점이 가지 않아 hover 없이는 열 수 없었다 */
                onClick={(e) => e.currentTarget.focus()}
                data-active={moreActive ? "true" : undefined}
                className={
                  moreActive
                    ? "nav-underline block whitespace-nowrap rounded-lg bg-primary-soft px-1 py-[7px] font-semibold text-primary transition-colors lg:px-1.5 xl:px-3.5"
                    : "nav-underline block whitespace-nowrap rounded-lg px-1 py-[7px] font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.07)] hover:text-primary lg:px-1.5 xl:px-3.5"
                }
              >
                더보기
              </button>
              <div className="invisible absolute left-0 top-full z-50 pt-2 opacity-0 transition-all duration-[180ms] group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                <div className="glass-strong dropdown-panel popover-surface flex min-w-[168px] gap-1 rounded-2xl p-1.5">
                  {moreItems.map((item) => (
                    <div key={item.label} className="flex min-w-[150px] flex-col">
                      {/* 묶음 이름은 글자만 — 첫 하위 링크(뉴스룸 · 요금제·이용권)가 같은 목적지다 */}
                      <span className="block whitespace-nowrap px-3 pb-0.5 pt-1.5 t-caption font-bold text-text-3">{item.label}</span>
                      {(item.children ?? []).map((c) => (
                        <Link
                          key={c.href + c.label}
                          href={c.href}
                          prefetch={false}
                          className="block whitespace-nowrap rounded-lg px-3 py-2 t-body font-semibold text-text-1 transition-all duration-[120ms] hover:translate-x-0.5 hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary"
                        >
                          {c.label}
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </nav>

        {/* [972] 모바일 헤더 가운데 — 예전엔 그냥 빈 칸(flex-1)이었다.
            393px 실측: 로고 93px · 오른쪽 아이콘 묶음 120px 사이에 49px 이 아무것도
            없이 떠 있었고, 검색은 19px 짜리 돋보기 하나로만 들어갈 수 있었다
            (소유자 캡처의 상단 표시). 그 빈 칸을 검색 진입점으로 채운다 —
            데스크탑 HeaderSearch 와 같은 재질(--glass-bg)·같은 자리다.
            입력이 아니라 링크인 이유: sticky 헤더 안에서 키보드를 올리면 헤더가
            뷰포트와 함께 튀고, 검색 페이지(/search)가 최근 검색·자동완성을 이미
            다 갖고 있다. 오른쪽 묶음의 돋보기 아이콘은 이걸로 대체해 뺐다. */}
        {/* [1217 · 머리 빈칸] 소유자 캡처(로그인 · 홈 첫 화면): 폰 머리줄 가운데가 텅 비었다 — [1206] 홈에서 검색칸을 감춘 자리.
            홈 첫 판은 이제 "다녀온 단지"(노트 쓰기) 검색이라 사이트 검색과 하는 일이 달라, 폰 검색칸은 어느 화면에서나 늘 보인다.
            좁은 칸("단지 · ..." 로 잘림)은 짧은 글자 "검색" 으로 · 전체 이름은 aria-label */}
        <Link
          href="/search"
          prefetch={false}
          aria-label="단지 · 지역 · 동네 검색"
          className="field-focus press flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-[var(--glass-bg)] px-3 t-sub text-text-3 no-underline md:hidden"
        >
          <Icon name="search" size={15} className="shrink-0" />
          {/* [1215 · 47] 한 검색 — 단지 · 지역 · 동네를 한 칸에서(/search 묶음 결과) */}
          <span className="truncate">검색</span>
        </Link>
        <div className="hidden flex-1 md:block" />

        {/* 데스크탑 검색 — P2-14 인라인 자동완성 (HeaderSearch) · [1206] 홈 첫 화면은 큰 검색 판과 겹쳐 감춘다(자리는 유지) */}
        <div className="hidden lg:block">
          <HeaderSearch />
        </div>

        {/* 데스크탑 알림 진입점 (P2-3) — 미읽음 배지 포함(B10) */}
        <NotificationBell variant="desktop" />

        {/* [1030 · 4차] 헤더 "노트 쓰기"는 outline — 채움 파랑은 화면의 행동 하나에만(규칙 9 · 1014 "보조 채움은 다음 판에 outline").
            2026-10-04 운영 데스크톱 실측: 43경로 중 22경로가 헤더 파랑 + 화면 파랑(단지 홈·공개 노트는 둘 다 "노트 쓰기")으로 둘이었다.
            헤더는 모든 화면에 있으니 헤더 쪽을 내리면 화면마다 그 화면의 행동(알림 받기·검색·쓰기)이 유일한 파랑이 된다.
            폰 헤더엔 이 버튼이 없어 폰은 전과 같다. (마이크로 인터랙션: 리프트 + 글로우 유지)
            [1073] PC 글자 단계를 올리자(본문 13 → 14) 1024px 에서 "노트  쓰기"가 두 줄로 접혔다 — 한 줄 고정 · 줄지 않음.
            남는 폭은 가운데 검색칸(flex-1 min-w-0)이 내준다. */}
        {/* [1227] 소유자 "노트 쓰기 중복" — 홈은 본문 첫 판이 노트 쓰기라 머리 단추를 감춘다(다른 화면은 그대로)
            [1229] 같은 중복 — 공개 노트(/notes)는 왼쪽 레일 채움 "노트 쓰기", 작성 화면(/notes/new)은 이미 쓰는 중이라 감춘다 */}
        {!HIDE_HEADER_WRITE.has(pathname ?? "") && (
          <Link
            href="/notes/new"
            prefetch={false}
            className="btn-outline btn-cta press hidden shrink-0 whitespace-nowrap px-3 py-[9px] t-body transition-transform hover:-translate-y-0.5 hover:[box-shadow:var(--shadow-glow)] md:block lg:px-4"
          >
            노트 쓰기
          </Link>
        )}

        {/* 세션 영역 — 로그인 시 아바타+플랜 배지+드롭다운 / 비로그인 시 로그인 링크 */}
        <HeaderAuth />

        {/* 모바일 아이콘 + 전체 메뉴(☰) */}
        {/* [972] 돋보기 아이콘은 위 검색 필드로 옮겼다 — 같은 헤더에 검색 진입점을
            둘 두면 좁은 폭만 더 먹는다. gap 도 12→8px(필드에 폭을 넘긴다). */}
        {/* [989] gap 8→12px 로 되돌린다. 8px 이면 벨·메뉴의 44px 히트 영역이 4px 겹쳐
            겹친 구간에서 나중에 그려진 ☰ 가 벨의 탭을 가져갔다(실측: 벨의 실효 폭 40px).
            12px 이면 두 히트 영역이 정확히 맞닿고 겹치지 않는다 — 검색 필드는 4px 만
            줄어든다(flex-1 이라 체감 없음). */}
        {/* [1054] 폰 배율(1012 · --spacing 3px) 뒤로는 h-8 = 24px · after:-inset-1.5 = 4.5px 라 실효 탭이 33px 로
            줄어 있었다(운영 실측 390px). 가짜 요소 대신 단추 상자를 40×40(h-10/w-10 은 배율과 무관하게 40px 고정)으로
            하고 사이 간격 0 — 두 상자가 맞닿아 겹치지 않는다. 아이콘 자리는 그대로(-mr 8px 로 패딩 안쪽으로 당김). */}
        <div className="-mr-[8px] flex shrink-0 items-center gap-0 text-text-1 md:hidden">
          <NotificationBell variant="mobile" />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
