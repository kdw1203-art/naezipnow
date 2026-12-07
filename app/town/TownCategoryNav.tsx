"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/app/components/IntentLink";
import { usePathname } from "next/navigation";
import { Icon } from "@/app/components/Icon";
import {
  TOWN_CATEGORY_LINKS,
  type TownCategoryLink,
} from "@/lib/town/category-links";

/**
 * 동네이야기 카테고리 바로가기 — 인터랙티브.
 * 카드를 누르면 설명이 접히며 세로로 살짝 줄어드는 "고정(pinned)" 애니메이션이
 * 재생되면서 해당 카테고리로 이동한다. 현재 경로와 일치하는 카드는 고정 상태로 표시.
 *
 * `stick` — 하위 카테고리 페이지에서 쓰는 모드. 헤더(스크롤 시 56px) 바로 아래에
 * 붙여 스크롤해도 카테고리 줄이 사라지지 않게 한다. 랜딩(`/town`)은 목록 자체가
 * 히어로 역할이라 고정하지 않는다.
 *
 * [970 · C-36] 카드는 <button onClick={router.push}> 였다 — 새 탭·중클릭·링크 복사가
 * 안 되고 크롤러에게는 링크가 아니었다(9개 카테고리 진입이 전부 JS 의존). <Link> 로
 * 바꾼다. 축소 애니메이션은 클릭 순간 pending 을 켜 같이 재생되고, 이동은 Link 가 한다
 * (setTimeout 으로 이동을 미루던 170ms 지연도 사라진다).
 */

type Item = TownCategoryLink;

/* [1213 간결] 소유자 2026-11-29 "1줄 이상은 1줄로 · 기능 레이어가 깊지 않게" — 여섯 칸을 한 줄에 다 세우지 않는다.
   앞 네 칸(이야기 · 청약 · 정비사업 · 전문가)만 보이고 나머지(입주 · 공매)는 줄 끝 "더보기" 한 번으로 같은 줄에 펼친다(한 겹 · 2탭 안).
   지금 보고 있는 칸이 나머지 쪽이면 처음부터 펼쳐 둔다(현재 위치가 숨지 않게). 뉴스는 이 줄에 없다(2026-10-06 — 제 대분류).
   칸 이름은 줄에서만 짧은 명사로 — 머리 · 빵부스러기 · aria-label 은 카탈로그 라벨(lib/town/category-links) 그대로. */
export const TOWN_NAV_PRIMARY: readonly string[] = ["/town", "/apply", "/redevelopment", "/town/experts"];
export const TOWN_NAV_SHORT: Readonly<Record<string, string>> = {
  "/town": "이야기",
  "/apply": "청약",
  "/redevelopment": "정비사업",
  "/town/experts": "전문가",
  "/supply": "입주",
  "/auctions": "공매",
};

export function TownCategoryNav({
  items = TOWN_CATEGORY_LINKS,
  stick = false,
}: {
  items?: Item[];
  stick?: boolean;
}) {
  const pathname = usePathname();
  const [pending, setPending] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  /* [1213 간결] 앞 네 칸(TOWN_NAV_PRIMARY 순서) + 나머지(카탈로그 순서) */
  const primary = TOWN_NAV_PRIMARY.map((h) => items.find((i) => i.href === h)).filter((i): i is Item => Boolean(i));
  const rest = items.filter((i) => !TOWN_NAV_PRIMARY.includes(i.href));

  /* 현재 경로와 일치하는 카테고리(있으면 고정 표시).
     [1011] 허브(/town)도 칸이 됐다 — 다만 `startsWith` 로 보면 /town/news 까지 허브로 잡히므로
     허브만 **정확히 일치**할 때만 활성으로 친다. 목록 순서상 허브가 첫 칸이라, 하위 화면에서는
     허브가 먼저 검사되고(불일치) 그다음 제 칸이 잡힌다. */
  const activeHref =
    items.find((i) => (i.href === "/town" ? pathname === "/town" : pathname.startsWith(i.href)))?.href ??
    null;
  const [moreOpen, setMoreOpen] = useState(() => rest.some((i) => i.href === activeHref));
  const shown = moreOpen ? [...primary, ...rest] : primary;

  /* [970 · B-20] 모바일에서 활성 카드가 레일 오른쪽 밖에 있었다(/supply·/auctions·
     /redevelopment 는 4~5번째 카드라 첫 화면 폭 밖). 마운트·경로 변경 때 활성 카드를
     가운데로 끌어온다 — 세로 스크롤은 건드리지 않는다(block: "nearest"). */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || !activeHref) return;
    const el = rail.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el) return;
    /* 감속 모션 존중 — 애니메이션 없이 위치만 맞춘다 */
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      el.scrollIntoView({ inline: "center", block: "nearest", behavior: reduce ? "auto" : "smooth" });
    } catch {
      /* 구형 브라우저(옵션 객체 미지원) — 그대로 둔다 */
    }
  }, [activeHref]);

  /* [1215 · 41] 폰에서 줄 끝 "더보기"가 오른쪽 페이드(mask)에 덮여 잘렸다(레일 안 마지막 칸이라 늘 흐림 28px 밑).
     단추를 레일 **밖** 줄 끝에 고정한다 — 칸들만 가로로 밀리고, 더보기 · 접기는 늘 보인다. 고정 · 여백은 바깥 줄이 맡는다 */
  return (
    <div
      className={`rise-in mb-5 flex items-center gap-2 max-md:mb-3 ${stick ? "" : "w-full"} ${
        stick
          ? /* 헤더는 sticky top-0 이고 스크롤 시 높이가 56px(패딩 8 + h-12)로 줄어든다.
               그 아래에 붙이고 z-40(헤더 z-50 미만)으로 두어 헤더가 항상 위에 오게 한다.
               좌우 -mx/px 는 컨테이너 패딩을 넘어 배경을 끝까지 채우기 위한 것.
               [970 · B-20] PageShell 모바일 패딩은 px-3.5(14px)·md 부터 px-5 — -mx-5 는
               모바일에서 6px 을 더 물어 레일이 화면 밖으로 삐져나갔다. 패딩과 같은 값으로. */
            "sticky top-[56px] z-40 -mx-3.5 bg-bg px-3.5 pt-2 md:-mx-5 md:px-5"
          : ""
      }`}
    >
    <div
      ref={railRef}
      /* 모바일 실측 11 — 스크롤바를 숨겨 두어 "더 있다"는 힌트가 우연히 잘린
         카드뿐이었다. 우측 가장자리 페이드(mask)로 이어짐을 암시한다(md+ 는
         전체가 보이므로 불필요 — 해제). */
      /* [1043] 고정 모드에서 w-full 을 뺐다 — w-full(=100%) 에 음수 좌우 여백을 주면 폭은 그대로인 채 왼쪽으로만 밀려
         오른쪽 끝이 본문보다 20px(폰 14px) 짧았다(청약·뉴스룸 등 하위 화면의 카드 줄이 본문 카드와 어긋나 보이던 이유).
         폭을 auto 로 두면 음수 여백만큼 양쪽으로 넓어져 안쪽 패딩과 상쇄된다. */
      className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] md:[mask-image:none]"
    >
      {shown.map((l) => {
        const pinned = pending === l.href || activeHref === l.href;
        const short = TOWN_NAV_SHORT[l.href] ?? l.label;
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={(e) => {
              /* 새 탭(⌘/Ctrl·중클릭)은 이 화면을 떠나지 않으므로 고정 표시를 남기지 않는다 */
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              setPending(l.href);
            }}
            aria-current={pinned ? "page" : undefined}
            /* [974] "모집 중" 표식을 이름에 넣는다 — 예전에는 빨간 점의 뜻이
               title 툴팁에만 있어 화면 낭독기·터치 기기에서는 아예 없는 정보였다.
               [1253 · 43] aria-label 을 뺐다 — 보이는 짧은 이름("이야기")이 낭독 이름("동네이야기 — …")에 없었다(label-content-name-mismatch).
               이름 = 보이는 짧은 이름 + 아래 sr-only(카탈로그 이름 · 설명 · 모집 중) */
            title={`${l.label} — ${l.desc}${l.humanSupplied ? " · 참여자를 모집 중인 칸" : ""}`}
            /* 제안 모바일2(2026-08-03) — 카드 축소: 모바일 92×76px(기존 104×92).
               md+ 는 가로 균등 분배 유지. */
            /* [959] 램프 상향(sub 12·caption 10)에 맞춰 높이 +4px. 그림자는 토큰 3단 중 md. */
            /* [1209] 소유자 "중복 · 크기 정리" — 폰은 큰 타일(80px · 설명 두 줄) 대신 알약 한 줄(아이콘 + 이름 · 40px). PC 그대로 */
            /* [1211] 소유자 "정리정돈"(PC 캡처) — PC 도 폰과 같은 알약 한 줄(아이콘 + 이름 · 40px). 큰 타일(96px · 설명 줄)이 머리 아래를 크게 차지했다.
               설명은 aria-label · title 에 그대로 → [1253 · 43] sr-only · title 에 그대로(relative 가 sr-only 를 가로 레일 안에 묶는다) */
            className={`press relative flex h-10 shrink-0 flex-row items-center justify-center gap-1.5 rounded-full border px-3 text-center no-underline transition-colors md:px-3.5 ${
              pinned
                ? /* [1229 · 테마] 고른 칸 = 잉크 테두리 · 흰 면(파랑 면 걷음) */ "border-ink bg-surface"
                : /* [1044] 뉴스룸 입구 칸(한지 면)은 없어졌다 — 뉴스는 제 대분류(nav-data "뉴스") */
                  "card tile border-transparent"
            }`}
          >
            {/* 아이콘 칩 — 9칸이 전부 같은 잉크색이라 목록이 평평했다.
                성격별 색을 입혀 스캔이 되게 한다. */}
            <span
              className={`tile-ico flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                pinned ? "bg-ink text-surface" : l.tone
              }`}
            >
              <Icon name={l.icon} size={14} />
            </span>
            {/* [959] 사람이 채우는 칸(전문가·모임·자료)은 "모집" 점 — 비어 있어도 놀라지 않게
                [974] `&& !pinned` 를 뺐다. 활성 카드에서만 점을 숨기니 **보고 있는
                페이지에 따라 빨간 점 개수가 3개였다 2개였다** 했다(소유자 캡처의
                두 장이 정확히 그 차이다). 같은 줄이 페이지마다 달라 보이면 그건
                상태 표시가 아니라 잡음이다. 파란 점(오른쪽 위)이 현재 위치를
                따로 말하므로 둘은 겹치지 않는다. */}
            {l.humanSupplied ? (
              <span
                className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-brand-red"
                aria-hidden="true"
              />
            ) : null}
            <span
              className={`whitespace-nowrap t-sub font-bold transition-colors ${
                pinned ? "text-ink" : "text-ink"
              }`}
            >
              {short}
            </span>
            <span className="sr-only">{` — ${short === l.label ? "" : `${l.label} · `}${l.desc}${l.humanSupplied ? " (모집 중)" : ""}`}</span>
          </Link>
        );
      })}
    </div>
      {rest.length > 0 && (
        /* [1213 간결] 나머지 칸 펼치기 — 같은 줄 안 한 겹(접기 안 접기 없음) · [1215 · 41] 레일 밖 줄 끝(잘리지 않게) */
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-label={moreOpen ? "카테고리 접기" : `카테고리 더보기 — ${rest.map((r) => r.label).join(" · ")}`}
          className="press card tile mb-1 flex h-10 shrink-0 items-center rounded-full border border-transparent px-3 t-sub font-bold text-text-2 md:px-3.5"
        >
          {moreOpen ? "접기" : "더보기"}
        </button>
      )}
    </div>
  );
}
