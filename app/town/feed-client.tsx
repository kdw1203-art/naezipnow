"use client";
/* [1023 · 동네 ①②③] 카드 지역 글자 → 동네 홈 링크(카탈로그 매핑이 있을 때만) · 피드 조회 실패 고지 흰 카드 + "다시 시도"(첫 장 재조회) · 빈 상태 꼬리 설명문 → 사실 한 줄. */
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ExpertBadge, type ExpertBadgeData } from "@/app/components/ExpertBadge";
import { regionIdForName } from "@/lib/region/catalog";
import { Explain } from "@/app/components/explain/Explain";
import { usePathname, useRouter } from "next/navigation";
import { getHomePersonal } from "@/lib/client/home-personal";
import Link from "@/app/components/IntentLink";
import { seedGradient, seedCoverHeight } from "./shared";
import { ExampleBadge } from "../components/ExampleBadge";
import { Icon } from "@/app/components/Icon";
import { CoverImage } from "@/app/components/CoverImage";
import { useScrollRestore } from "@/lib/client/use-scroll-restore";
import {
  parseTownFeedFilters,
  townFeedFilterQuery,
  type TownFeedFilters,
} from "@/lib/town/feed-filters";

/* 동네이야기 통합 피드 — 오늘의집/인스타그램형 사진 우선 카드 그리드(매소너리).
   공개 임장노트(사진 우선) + 커뮤니티 글을 한 피드로 섞어 보여준다.
   서버에서 카드 배열을 만들어 내려주고, 여기선 필터 탭만 클라이언트로 처리.
   [1006] 이 피드는 **사람의 기록**만 싣는다(kind: note | post). 자동수집 뉴스는 여기
   들어오지 않는다 — 뉴스는 /town/news(뉴스룸)다. [1044] /town 의 "오늘의 뉴스" 스트립도 없어졌다
   (뉴스는 제 대분류 — app/components/nav-data.ts). */

export type FeedCard = {
  id: string;
  href: string;
  kind: "note" | "post";
  /** 실제 사진 URL — 없으면 지역/출처 시드 그라디언트 커버 */
  cover: string | null;
  /** [1015] cover 가 템플릿 썸네일(1200×630, 제목이 그림 안에 있음)이면 true — 카드는 그 비율 그대로 보인다 */
  coverTemplate?: boolean;
  title: string;
  author: string;
  region: string;
  /** 실측 저장(북마크) 수 — 지표가 없으면 undefined 로 두고 표시하지 않는다 */
  saves?: number;
  /** 임장노트 평균 평점(1~5) — 실데이터. 없으면 미표시 */
  rating?: number | null;
  tags: string[];
  visited: boolean;
  createdAt: number;
  isExample: boolean;
  /** 포인트 추천글 부스트 활성 — 정렬 우선 + '추천글' 배지 */
  boosted?: boolean;
  /** [959] 내집나우 Lab(데이터 분석 카드) 노트 — "직접 방문"이 아니라 "Lab 데이터"로 표기한다 */
  lab?: boolean;
  /** 사진 없는 커버에 크게 적을 이름(단지명 등) */
  aptName?: string | null;
  /** [1006] 이야기(이웃 글) 카드 — 실측 댓글 수. 노트 카드에는 없다. */
  comments?: number;
  /** [1006] 이야기 카드 — 첨부 사진 장수(커버 외 몇 장이 더 있는지 알리는 용도). */
  photos?: number;
  /** [1047] 작성자가 인증 전문가면 마크(문구·프로필 id) — 서버(lib/town/feed)가 채운다 */
  authorBadge?: ExpertBadgeData | null;
};

/* [1043] 유형 축(전체·임장노트·이야기)은 없어졌다 — 피드가 이웃 글만 싣는다. 필터 모양(lib/town/feed-filters)은 그대로라
   kind 는 늘 "all" 이다. 정렬 축만 남는다. */
type KindId = "all" | "note" | "post";

const SORTS = [
  { id: "reco", label: "추천순" },
  { id: "latest", label: "최신순" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

/* [959] 사진이 없는 카드의 커버 — 예전엔 연한 그라디언트 빈 상자였다(23장 중 절반이
   빈 상자라 피드가 "아무것도 없는 곳"처럼 보였다). 이제 **그 카드가 말하는 것**을 커버로
   그린다: 단지명(또는 제목)을 크게, 지역을 작게, 노트는 네이비 위 한지 글자, 이야기는 한지
   위 남색 글자. 사진처럼 꾸미지 않고 "데이터 카드"임을 드러낸다(가짜 사진 금지). */
function GeneratedCover({ card }: { card: FeedCard }) {
  const dark = card.kind === "note";
  const big = (card.aptName?.trim() || card.title).slice(0, 28);
  return (
    <div
      className={`absolute inset-0 flex flex-col justify-end p-3 ${
        dark ? "bg-brand-navy text-on-dark" : "bg-brand-hanji text-brand-hanji-ink"
      }`}
      aria-hidden="true"
    >
      <span
        className={`pointer-events-none absolute -right-3 -top-4 h-16 w-16 rounded-full ${
          dark ? "bg-brand-red-dark/25" : "bg-brand-red/15"
        }`}
      />
      {/* [975] 밝은 면 쪽이 opacity-70 이었다 — 부모색을 통째로 흐려서 2.9~3.5:1 이 됐다.
          흐리게 보이려면 색을 낮춰야지 투명도를 낮추면 안 된다(글자까지 사라진다). */}
      <span className={`t-caption font-bold tracking-wider ${dark ? "text-on-dark-muted" : "text-text-3"}`}>
        {card.region}
      </span>
      <span className="clamp-2 t-section leading-snug">{big}</span>
      {typeof card.rating === "number" && card.rating > 0 && (
        <span
          role="img"
          aria-label={`항목 평점 ${card.rating.toFixed(1)}`}
          className={`mt-1 t-caption font-bold ${dark ? "text-brand-red-dark" : "text-brand-red"}`}
        >
          ★ {card.rating.toFixed(1)}
        </span>
      )}
    </div>
  );
}

/* [959] Lab 노트는 현장 방문 기록이 아니라 데이터 분석 카드다 — "✓ 직접 방문" 대신 "Lab 데이터".
   사람이 다녀온 노트만 방문 배지를 단다. [1016] 폰 카드의 메타 줄도 같은 글자를 쓴다. */
function coverLabel(card: FeedCard): string {
  return card.kind === "note"
    ? card.lab
      ? "Lab 데이터"
      : card.visited
        ? "직접 방문"
        : "임장노트"
    : "이야기";
}

function Cover({ card, now, priority = false }: { card: FeedCard; now: number; priority?: boolean }) {
  const label = coverLabel(card);
  /* [970 · C-06] Lab 배지 text-brand-navy — 다크에서 반투명 흰 칩(bg-surface/90) 위에
     네이비가 그대로라 안 읽혔다. 잉크 토큰(다크에서 뒤집힘)으로. */
  const labelColor =
    card.kind === "note" ? (card.lab ? "text-ink" : "text-success") : "text-primary";
  const hasPhoto = Boolean(card.cover);
  return (
    <div
      /* [1016] 폰은 카드가 가로 한 줄(사진 왼쪽 · 글 오른쪽)이라 사진 칸을 1200×630 비율로 고정(시드 높이 무시).
         템플릿 썸네일은 제 비율, 사진은 위쪽 기준으로 잘린다. */
      className="relative w-full overflow-hidden max-md:h-auto! max-md:aspect-[1200/630] max-md:rounded-md"
      /* CLS 수리(2026-08-16 실측): 이미지가 자연 높이로 렌더돼 로드 순간
         카드가 통째로 자랐다 — /town p75 CLS 0.414 의 주범. 컨테이너가
         높이를 **먼저** 확정하고(카드별 시드 높이 = 기존 매소너리 리듬 유지)
         이미지는 absolute 로 그 안을 채운다. 로드 전후 높이가 같다 = 시프트 0. */
      style={{
        background: hasPhoto ? seedGradient(card.region || card.id) : undefined,
        /* [1015] 템플릿 썸네일은 제 비율(1200×630)로 — 시드 높이에 맞춰 자르면 제목이 잘린다(소유자 지시) */
        ...(card.coverTemplate ? { aspectRatio: "1200 / 630" } : { height: seedCoverHeight(card.id) }),
      }}
    >
      {hasPhoto ? (
        <CoverImage
          src={card.cover}
          alt={`${card.title} 커버 사진`}
          /* [1031 · 성능] 첫 3장은 eager + fetchpriority=high — /town LCP 요소가 이 커버였고 lazy 라 요청이 1.5초 늦게 나갔다(실측 p75 5,912ms) */
          priority={priority}
          imgClassName={`absolute inset-0 h-full w-full object-cover ${card.coverTemplate ? "" : "object-top"}`}
        />
      ) : (
        <GeneratedCover card={card} />
      )}
      {/* 위쪽 배지가 밝은 이미지 위에 올라가면 읽히지 않는다 — 아주 옅은 스크림 */}
      {hasPhoto && <span className="cover-scrim" aria-hidden="true" />}
      {/* [961] 글래스 — 사진 위에서만 블러 + 한지 알약이 떠오른다(데스크톱 호버 전용, CSS 가 판정) */}
      {hasPhoto && (
        <span className="njn-glass" aria-hidden="true">
          <span>{card.kind === "note" ? "노트 읽기" : "글 읽기"}</span>
        </span>
      )}
      {/* [1016] 폰 사진 칸(약 118px)에는 배지가 안 들어간다 — 글 쪽 메타 줄(FeedCardView)이 대신 적는다 */}
      <span
        className={`absolute left-2 top-2 z-10 rounded-md bg-surface/90 chip-pad t-caption font-bold max-md:hidden ${labelColor} ${
          card.kind === "note" && !card.lab && card.visited ? "njn-stamp njn-stamp--flat" : ""
        }`}
      >
        {label}
      </span>
      {/* [945-G] 24시간 내 새 글 — "지금 살아 있는 피드"의 실측 신호.
          점멸은 reduced-motion 에서 정지(badge-new 등록). */}
      {now - card.createdAt < 24 * 3600_000 && !card.isExample && (
        <span className="badge-new absolute right-2 top-2 z-10 t-caption max-md:right-1 max-md:top-1">NEW</span>
      )}
      {card.isExample && (
        <span className="absolute right-2 top-2 rounded-md bg-white/90 px-[3px] py-[2px] max-md:hidden">
          <ExampleBadge />
        </span>
      )}
    </div>
  );
}

/* [1023 · 동네 ①] 카드의 지역 배지 → 동네 홈(/town/{regionId}).
   카드 전체가 <Link> 라 안에 <a> 를 또 두면 중첩 앵커(유효하지 않은 HTML · 브라우저가 쪼갠다).
   그래서 role="link" 스팬이 클릭·Enter 를 카드 링크 대신 가로채 router.push 로 간다.
   카탈로그(lib/region/catalog regionIdForName)에 매핑이 없는 지역은 예전처럼 글자만 — 죽은 링크를 만들지 않는다.
   폰 24px 하한(min-h-[24px]). */
function RegionChip({ region, className }: { region: string; className: string }) {
  const router = useRouter();
  const regionId = regionIdForName(region);
  if (!regionId) return <span className={className}>{region}</span>;
  const href = `/town/${regionId}`;
  const go = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
    router.push(href);
  };
  return (
    <span
      role="link"
      tabIndex={0}
      data-href={href}
      aria-label={`${region} 동네 홈`}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") go(e);
      }}
      className={`${className} inline-flex min-h-[24px] cursor-pointer items-center hover:underline`}
    >
      {region}
    </span>
  );
}

/* [1006] 이야기(이웃 글) 카드 — 노트 카드와 **다른 재질**.
   노트는 사진·데이터가 먼저 오는 커버 카드지만, 이야기는 **사람이 먼저** 온다: 작성자
   머리글자·이름 → 제목 → 동네 배지 → 댓글·사진 수. 사진이 없으면 커버를 지어내지 않고
   (그라디언트·단지명 커버는 노트의 것) 글 카드로 선다. 규칙은 globals.css .story-card. */
function StoryCardView({ card, delay, now }: { card: FeedCard; delay: number; now: number }) {
  const author = card.author.trim() || "이웃";
  const initial = author.slice(0, 1);
  const isNew = now - card.createdAt < 24 * 3600_000;
  const comments = Math.max(0, card.comments ?? 0);
  const photos = Math.max(0, card.photos ?? 0);
  return (
    <div className={`mb-3 break-inside-avoid rise-in-${Math.min(delay, 6)}`}>
      <Link href={card.href} className={`story-card tile group block overflow-hidden no-underline ${card.cover ? "max-md:flex max-md:items-center max-md:gap-2.5 max-md:p-2.5" : ""}`}>
        {card.cover && (
          <div className="relative w-full overflow-hidden max-md:h-auto! max-md:w-[118px] max-md:shrink-0 max-md:aspect-[1200/630] max-md:rounded-md" style={{ height: seedCoverHeight(card.id) }}>
            <CoverImage
              src={card.cover}
              alt={`${card.title} 사진`}
              imgClassName="absolute inset-0 h-full w-full object-cover"
            />
            <span className="cover-scrim" aria-hidden="true" />
            {photos > 1 && (
              <span className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-md bg-surface/90 chip-pad t-caption font-bold text-ink">
                <Icon name="camera" size={11} />
                {photos}
              </span>
            )}
          </div>
        )}
        <div className={`flex min-w-0 flex-1 flex-col gap-2 px-3 pb-3 pt-3 ${card.cover ? "max-md:gap-1 max-md:p-0" : ""}`}>
          <div className="flex items-center gap-2">
            <span className="story-avatar" aria-hidden="true">
              {initial}
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <span className="min-w-0 truncate t-sub font-bold text-ink">{author}</span>
              {/* [1047] 카드 전체가 링크라 마크는 링크 없이(중첩 링크 금지) */}
              <ExpertBadge badge={card.authorBadge} link={false} />
            </span>
            <span className="story-kind t-caption">이야기</span>
            {isNew && <span className="badge-new t-caption">NEW</span>}
          </div>
          <div className="line-clamp-3 t-body font-bold leading-snug text-ink">
            {card.boosted && (
              <span className="mr-1.5 inline-block align-middle rounded-md bg-primary-soft px-1.5 py-0.5 t-caption font-bold text-primary">
                추천글
              </span>
            )}
            {card.title}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {card.region && (
              <RegionChip region={card.region} className="rounded-md bg-primary-soft px-1.5 py-px t-caption font-bold text-primary" />
            )}
            {card.tags.slice(0, 2).map((t) => (
              <span key={t} className="rounded-full bg-bg chip-pad t-caption font-semibold text-text-2">
                #{t}
              </span>
            ))}
          </div>
          {/* 댓글 수는 0 이어도 적는다 — 이야기는 대화이고, "댓글 0" 은 첫 답을 부르는 사실이다 */}
          <div className="flex items-center gap-3 t-sub text-text-3">
            <span className="inline-flex items-center gap-1">
              <Icon name="messages-square" size={12} />
              댓글 {comments}
            </span>
            {photos > 0 && (
              <span className="inline-flex items-center gap-1">
                <Icon name="camera" size={12} />
                사진 {photos}
              </span>
            )}
            {typeof card.saves === "number" && card.saves > 0 && (
              <span className="inline-flex items-center gap-1">
                <Icon name="bookmark" size={12} />
                {card.saves}
              </span>
            )}
          </div>
        </div>
      </Link>
    </div>
  );
}

function FeedCardView({ card, delay, now, priority = false }: { card: FeedCard; delay: number; now: number; priority?: boolean }) {
  if (card.kind === "post") return <StoryCardView card={card} delay={delay} now={now} />;
  return (
    <div className={`mb-3 break-inside-avoid rise-in-${Math.min(delay, 6)}`}>
      {/* [1016] 소유자: "모바일에서 이 부분은 각 카드가 가로 정렬이 되도록" — 폰은 사진(왼쪽 118px) + 글(오른쪽) 한 줄,
          md+ 는 전과 같은 세로 카드(매소너리). */}
      <Link
        href={card.href}
        className="card tile card-zoom group block overflow-hidden rounded-lg no-underline max-md:flex max-md:items-center max-md:gap-2.5 max-md:p-2.5"
      >
        <div className="max-md:w-[118px] max-md:shrink-0 md:contents">
          <Cover card={card} now={now} priority={priority} />
        </div>
        {/* [961] 호버 — 커버 아래 주홍 밑줄이 왼쪽에서 차오른다(인터랙션 라이브러리 04) */}
        <span className="njn-card-bar max-md:hidden" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-3 pb-3 pt-2.5 max-md:gap-1 max-md:p-0">
          <span className="t-caption font-bold text-text-3 md:hidden">{coverLabel(card)}</span>
          <div className="line-clamp-2 t-body font-bold text-ink">
            {card.boosted && (
              <span className="mr-1.5 inline-block align-middle rounded-md bg-primary-soft px-1.5 py-0.5 t-caption font-bold text-primary">
                추천글
              </span>
            )}
            {card.title}
          </div>
          {card.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {card.tags.slice(0, 3).map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-bg chip-pad t-caption font-semibold text-text-2"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
          {/* 지역을 작성자 뒤 메타 텍스트에서 **배지**로 올린다. (B20)
              동네이야기의 축은 지역인데, 목록에서 어느 동네 글인지 훑어지지 않았다.
              "홍길동 · 관양동" 처럼 이름 뒤에 붙어 있으면 눈이 그걸 찾지 않는다. */}
          {card.region && (
            <RegionChip region={card.region} className="w-fit rounded-md bg-primary-soft px-1.5 py-px t-caption font-bold text-primary" />
          )}
          <div className="flex items-center justify-between t-sub text-text-3">
            <span className="min-w-0 truncate">{card.author}</span>
            {typeof card.rating === "number" && card.rating > 0 ? (
              <span
                role="img"
                aria-label={`항목 평점 ${card.rating.toFixed(1)}`}
                className="inline-flex shrink-0 items-center gap-1"
              >
                ★ {card.rating.toFixed(1)}
              </span>
            ) : typeof card.saves === "number" ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                <Icon name="bookmark" size={12} />
                {card.saves}
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </div>
  );
}

/**
 * 피드 안에 광고를 끼워 넣는 위치.
 * lib/ads/adsense-policy 의 정책은 "커뮤니티는 8번째마다"지만, 지금 슬롯이 내려주는
 * 크리에이티브는 한 개뿐이라 8칸마다 반복하면 같은 배너가 화면에 여러 번 잡힌다.
 * 그래서 첫 지점(8번째 카드 뒤)에서 한 번만 넣는다. 카드가 8개도 안 되면
 * 피드가 짧다는 뜻이므로 그리드 아래에 붙인다.
 */
const AD_AFTER_INDEX = 7;

/**
 * 추천 정렬 점수 — 실데이터(최신성 + 노트 평점 + 글 저장수)만 사용한다.
 * 예전의 "계산식 저장수(평점×40)" 허수를 없애고, 평점 1점 = 신선도 6시간,
 * 저장 1건 = 1시간(최대 20건)만큼 가산해 최신순을 보정한다.
 */
function recommendScore(c: FeedCard): number {
  const ratingBoost = (c.rating ?? 0) * 6 * 3_600_000;
  const savesBoost = Math.min(c.saves ?? 0, 20) * 3_600_000;
  return c.createdAt + ratingBoost + savesBoost;
}

/* [967 · 19] "더 보기"로 받은 다음 장은 sessionStorage 에 잠깐 남긴다 — 상세로 갔다
   뒤로 오면 서버는 첫 장(40장)만 다시 그리므로, 이게 없으면 스크롤 복원이 목록
   길이보다 아래를 가리켜 실패한다. 30분 지나면 버린다(오래된 목록을 붙이지 않기). */
const MORE_CACHE_KEY = "nz_town_feed_more";
const MORE_CACHE_TTL_MS = 30 * 60_000;
const PAGE_SIZE = 30;

/** 첫 장의 가장 오래된 카드 시각 — 다음 장이 "어디서부터"인지의 경계 */
function oldestOf(cards: FeedCard[]): number {
  const stamps = cards.map((c) => c.createdAt).filter((t) => t > 0);
  return stamps.length > 0 ? Math.min(...stamps) : 0;
}

function readMoreCache(firstOldest: number): { extra: FeedCard[]; more: boolean } | null {
  try {
    const raw = window.sessionStorage.getItem(MORE_CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { extra?: FeedCard[]; more?: boolean; at?: number; firstOldest?: number };
    if (!Array.isArray(v.extra) || typeof v.at !== "number") return null;
    if (Date.now() - v.at > MORE_CACHE_TTL_MS) return null;
    /* 첫 장의 경계가 그때와 다르면(새 글이 들어와 첫 장이 밀렸다) 붙이지 않는다 —
       경계와 캐시 사이에 못 본 카드가 끼어 빈틈이 생긴다. */
    if (v.firstOldest !== firstOldest) return null;
    return { extra: v.extra, more: Boolean(v.more) };
  } catch {
    return null;
  }
}

function writeMoreCache(extra: FeedCard[], more: boolean, firstOldest: number) {
  try {
    if (extra.length === 0) window.sessionStorage.removeItem(MORE_CACHE_KEY);
    else {
      window.sessionStorage.setItem(
        MORE_CACHE_KEY,
        JSON.stringify({ extra, more, at: Date.now(), firstOldest }),
      );
    }
  } catch {
    /* 저장소 차단(프라이빗 모드) — 뒤로가기 때 첫 장만 보일 뿐 */
  }
}

export function TownFeed({
  cards,
  hasMore = false,
  loadFailed = false,
  ad = null,
  now = Date.now(),
  compactEmpty = false,
}: {
  cards: FeedCard[];
  /** [1222 · 20] 이웃 글 0건(실패 아님)일 때 빈 상태를 카드 대신 한 줄로 — 허브가 고르기 아래에 둘 때 */
  compactEmpty?: boolean;
  /** [1030 · 3차] 서버가 렌더한 시각 — "NEW"(24시간) 판정의 기준. 이 페이지는 revalidate 86,400 의 ISR 이라 서버 HTML 은
      최대 하루 전 것이다: 카드마다 Date.now() 로 판정하면 서버(렌더 때 NEW)와 클라이언트(지금은 24시간 지남)가 달라
      하이드레이션 불일치(React #418 · 2026-10-04 운영 실측 데스크톱·폰)로 피드 전체를 다시 그렸다. HomeTownBlock 과 같은 규칙. */
  now?: number;
  /** [967 · 19] 서버가 준 첫 장 너머에 카드가 더 있는가 — "더 보기" 버튼의 첫 상태 */
  hasMore?: boolean;
  /**
   * 피드 소스 조회가 **실패**했는가. 빈 목록이 "아직 없음"인지 "못 불러옴"인지는
   * 목록만 봐서는 구분이 안 된다 — 둘을 다르게 말하려면 이 플래그가 필요하다.
   */
  loadFailed?: boolean;
  /** 서버에서 렌더한 광고 슬롯(없으면 null) */
  ad?: ReactNode;
}) {
  /* [1043] 피드는 이웃 글만 싣는다(소유자 지시 — 임장노트는 /notes 로 분리). 유형 칸(전체·임장노트·이야기)이 없어졌고
     주소의 ?kind= 는 읽지 않는다(예전 링크 ?kind=note 로 들어와도 같은 목록 · 주소에서 kind 는 지워진다). */
  const kind: KindId = "all";
  const [sort, setSort] = useState<SortId>("reco");
  /* 내 관심지역 — 로그인 사용자만. 홈에서 정한 지역이 여기서 초기화되던 문제(B21).
     null = 아직 모름 / [] = 설정 안 함 → 칩을 그리지 않는다. */
  const [myRegions, setMyRegions] = useState<string[] | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);

  /* [967 · 21] 필터 ↔ URL 동기화(?kind=&sort=&mine=1) — 새로고침·공유해도 같은 목록.
     이 페이지는 revalidate(ISR) 라 useSearchParams 를 쓰면 프리렌더 HTML 에서 피드
     서브트리가 Suspense 폴백으로 비어 나간다(/town/news 에서 실측한 교훈,
     NewsListClient 주석). 그래서 마운트 후 location.search 를 한 번 읽고, 이후엔
     history.replaceState 로 쓴다(서버 왕복 없음 — search-client 와 같은 방식).
     첫 렌더는 URL 과 무관하게 기본값이라 SSR HTML 과 하이드레이션이 일치한다. */
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    const apply = () => {
      const f = parseTownFeedFilters(window.location.search);
      setSort(f.sort);
      setOnlyMine(f.mine);
    };
    apply();
    setUrlRead(true);
    /* 뒤로가기·앞으로가기로 쿼리가 바뀌면 다시 읽는다 */
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
  }, []);
  const filters: TownFeedFilters = useMemo(() => ({ kind, sort, mine: onlyMine }), [sort, onlyMine]);
  useEffect(() => {
    if (!urlRead) return; // URL 을 읽기 전에 기본값으로 덮어쓰면 딥링크가 지워진다
    try {
      const next = townFeedFilterQuery(filters, window.location.search);
      const cur = window.location.search;
      if (next !== cur) {
        window.history.replaceState(null, "", `${window.location.pathname}${next}`);
      }
    } catch {
      /* history 갱신 실패 — 목록 동작과 무관 */
    }
  }, [filters, urlRead]);

  /* [967 · 19] 다음 장 — /api/town/feed 로 이어 붙인다 */
  const [extra, setExtra] = useState<FeedCard[]>([]);
  const [more, setMore] = useState(hasMore);
  const [moreLoading, setMoreLoading] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [moreRestored, setMoreRestored] = useState(false);
  const firstOldest = useMemo(() => oldestOf(cards), [cards]);
  useEffect(() => {
    const cached = readMoreCache(firstOldest);
    if (cached && cached.extra.length > 0) {
      setExtra(cached.extra);
      setMore(cached.more);
    }
    setMoreRestored(true);
    // 첫 장은 서버 props 라 마운트 때 한 번만 맞춰 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!moreRestored) return;
    writeMoreCache(extra, more, firstOldest);
  }, [extra, more, moreRestored, firstOldest]);

  const allCards = useMemo(() => {
    if (extra.length === 0) return cards;
    const seen = new Set(cards.map((c) => c.id));
    return [...cards, ...extra.filter((c) => !seen.has(c.id))];
  }, [cards, extra]);

  /* [1023 · 동네 ②] 서버 첫 장의 실패 플래그를 로컬로 든다 — "다시 시도" 가 성공하면 고지를 내린다.
     같은 fetch(/api/town/feed)를 쓰되 경계를 지금 시각으로 두어 첫 장을 다시 받는다(카드 0장이어도 동작). */
  const [failed, setFailed] = useState(loadFailed);
  const [retrying, setRetrying] = useState(false);

  /** /api/town/feed 한 장 — 더 보기(경계 = 가장 오래된 카드)와 다시 시도(경계 = 지금)가 같이 쓴다 */
  const fetchPage = useCallback(
    async (beforeMs: number) => {
      const before = new Date(beforeMs).toISOString();
      const r = await fetch(
        `/api/town/feed?before=${encodeURIComponent(before)}&limit=${PAGE_SIZE}`,
        { cache: "no-store" },
      );
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { items?: FeedCard[]; hasMore?: boolean; loadFailed?: boolean };
      const items = Array.isArray(j.items) ? j.items : [];
      setExtra((prev) => {
        const have = new Set([...cards, ...prev].map((c) => c.id));
        return [...prev, ...items.filter((c) => !have.has(c.id))];
      });
      return { hasMore: Boolean(j.hasMore), loadFailed: Boolean(j.loadFailed) };
    },
    [cards],
  );

  const loadMore = useCallback(async () => {
    if (moreLoading) return;
    const oldest = oldestOf(allCards);
    if (oldest <= 0) {
      setMore(false);
      return;
    }
    setMoreLoading(true);
    setMoreError(null);
    try {
      const j = await fetchPage(oldest);
      /* 한쪽 소스가 실패한 장은 "마지막"이 아니라 "일부를 못 받았다"고 말하고,
         버튼을 남겨 다시 누를 수 있게 한다 */
      setMore(j.hasMore || j.loadFailed);
      if (j.loadFailed) setMoreError("일부 글 불러오기 실패 · 잠시 후 다시");
    } catch {
      setMoreError("더 불러오기 실패 · 잠시 후 다시");
    } finally {
      setMoreLoading(false);
    }
  }, [allCards, fetchPage, moreLoading]);

  /* [1023 · 동네 ②] 첫 장 다시 시도 — 서버(ISR)가 실패한 소스를 지금 다시 읽는다. 성공하면 고지가 내려가고
     받은 카드는 기존 목록에 합쳐진다(중복 제거). 다시 실패하면 고지는 그대로다. */
  const retryFeed = useCallback(async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const j = await fetchPage(Date.now());
      setFailed(j.loadFailed);
      if (j.hasMore) setMore(true);
    } catch {
      setFailed(true);
    } finally {
      setRetrying(false);
    }
  }, [fetchPage, retrying]);

  /* [966] 상세 → 뒤로가기 스크롤 복원. 카드는 props 로 이미 와 있고 커버 높이는
     시드로 먼저 확정되므로(위 Cover 주석) 첫 렌더가 곧 ready 다.
     [967 · 21] 키는 경로 + **현재 필터 쿼리**로 직접 조립한다 — 마운트 때 한 번 읽는
     기본 키(useScrollRestoreKey)는 필터를 바꾼 뒤 나갈 때와 돌아올 때가 어긋난다.
     ready 는 URL 을 읽어 필터가 확정되고(urlRead) 다음 장 캐시까지 붙은 뒤(moreRestored). */
  const pathname = usePathname();
  useScrollRestore(
    `${pathname}${townFeedFilterQuery(filters, "")}`,
    urlRead && moreRestored && allCards.length > 0,
  );
  useEffect(() => {
    let dead = false;
    getHomePersonal<{ primaryRegion: string | null; regions: string[] | null }>()
      .then((p) => {
        if (dead || !p) return;
        const list = [p.primaryRegion, ...(p.regions ?? [])]
          .map((r) => String(r ?? "").trim())
          .filter(Boolean);
        setMyRegions([...new Set(list)]);
      })
      .catch(() => {
        /* 개인화 실패 — 칩을 안 그린다. 빈 결과를 "내 지역 글이 없다"로 오인시키지 않는다. */
      });
    return () => {
      dead = true;
    };
  }, []);

  /* 카드의 region 표기("서울 강남구")와 관심지역 표기("강남구")가 다를 수 있어
     한쪽이 다른 쪽을 포함하면 같은 지역으로 본다. */
  const matchesMine = useCallback(
    (c: FeedCard) => {
      const list = myRegions ?? [];
      if (list.length === 0) return true;
      const r = (c.region ?? "").replace(/\s+/g, "");
      if (!r) return false;
      return list.some((m) => {
        const n = m.replace(/\s+/g, "");
        return n.length > 1 && (r.includes(n) || n.includes(r));
      });
    },
    [myRegions],
  );

  const mineCount = useMemo(
    () => (myRegions && myRegions.length > 0 ? allCards.filter(matchesMine).length : 0),
    [allCards, myRegions, matchesMine],
  );
  /* [1054] 관심지역이 없는 계정(또는 비로그인)이 ?mine=1 을 열면 거를 기준이 없다 — 필터를 끈다(URL 도 같이 정리됨). */
  useEffect(() => {
    if (onlyMine && myRegions !== null && myRegions.length === 0) setOnlyMine(false);
  }, [onlyMine, myRegions]);

  const visible = useMemo(() => {
    const list = onlyMine ? allCards.filter(matchesMine) : allCards;
    /* 포인트 추천글은 정렬과 무관하게 맨 앞 — 배지('추천글')로 이유를 밝힌다 */
    const byBoost = (a: FeedCard, b: FeedCard) => Number(b.boosted ?? false) - Number(a.boosted ?? false);
    if (sort === "latest")
      return [...list].sort((a, b) => byBoost(a, b) || b.createdAt - a.createdAt);
    return [...list].sort((a, b) => byBoost(a, b) || recommendScore(b) - recommendScore(a));
  }, [allCards, sort, onlyMine, matchesMine]);

  return (
    <>
      {/* [1043] 유형 칸(전체·임장노트·이야기)은 없어졌다 — 피드가 이웃 글 하나뿐이다. 관심지역 칩·글쓰기 링크는 있을 때만 */}
      <div className="mb-2 flex flex-wrap items-center gap-2 empty:hidden">
        {/* 홈에서 정한 관심지역을 여기서도 쓴다 (B21) — 없으면 그리지 않는다.
            "0개"가 나오는 칩을 만들어 두면 눌러 보고 실망하게 된다. */}
        {/* [1054] ?mine=1 로 들어왔는데 내 지역 글이 0건이면 칩이 안 그려져 "내 관심지역 글 없음"에서 못 빠져나왔다 —
            켜져 있는 동안은 0건이어도 칩을 그려 끌 수 있게 한다. */}
        {myRegions && myRegions.length > 0 && (mineCount > 0 || onlyMine) && (
          <button
            type="button"
            aria-pressed={onlyMine}
            onClick={() => setOnlyMine((v) => !v)}
            className={`chip px-3 py-1.5 t-sub font-bold ${
              onlyMine ? "chip-active" : "border border-line bg-surface text-text-2"
            }`}
          >
            내 관심지역
            <span className="t-num ml-1 font-normal">{mineCount}</span>
          </button>
        )}
        {/* 관심지역이 있으면 그 동네로 바로 글쓰기 (B22) — 매번 지역부터
            다시 고르게 하지 않는다. */}
        {myRegions && myRegions.length > 0 && (
          <Link
            href={`/town/write?region=${encodeURIComponent(myRegions[0])}`}
            className="ml-auto t-sub font-bold text-primary no-underline"
          >
            {myRegions[0]}에 글쓰기 ›
          </Link>
        )}
      </div>

      {/* [1043] 글이 한 건도 없으면 정렬 줄을 그리지 않는다("추천순 · 0개 표시 중"은 세울 것이 없는 목록의 정렬이다) */}
      {allCards.length > 0 && (
      <div className="mb-3 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <div className="seg" role="group" aria-label="정렬">
            {SORTS.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={sort === o.id}
                onClick={() => setSort(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span className="t-sub text-text-3">
            {visible.length.toLocaleString("ko-KR")}개 표시 중
          </span>
        </div>
        {/* [B24] 추천의 **기준**을 적는다. 무엇이 위로 올라오는지 모르는 순위는
            "누가 밀어준 글"로 읽힌다 — 실제로는 위 recommendScore 가 전부다.
            좁은 화면에서 세그먼트 옆에 붙이면 잘리므로 제 줄을 준다. */}
        {/* [970 · C-21] "올린 시각이 빠른 순서" 는 오래된 글부터라는 뜻이라 실제 정렬
            (createdAt 내림차순 = 최근 글부터)과 반대로 읽혔다 */}
        {/* [1015 · 규칙 B·C] 정렬 설명 문장·"임장노트 N = 사람 노트 · Lab 데이터 카드" 부연은 ⓘ 하나로 접었다(소유자 지시) */}
        <Explain
          title="정렬 기준"
          body={[sort === "reco" ? "추천순: 최신 글이 먼저, 저장 수만큼 위로." : "최신순: 최근에 올린 글부터."]}
        />
      </div>
      )}

      {failed && (
        /* [1023 · 동네 ②④] 위험색 면(bg-danger-soft) → 흰 카드 + "다시 시도"(40px). 문장은 사실만 —
           실패했다는 것과 지금 손에 든 글 수. 권유("새로고침해 주세요")·설명("글이 없다는 뜻은 아니에요")은 걷었다. */
        <div
          role="alert"
          className="rise-in-2 card mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 t-sub text-ink"
        >
          <span>
            일부 글 조회 실패 · 받은 글 <b className="t-num">{allCards.length}</b>건
          </span>
          <button
            type="button"
            onClick={retryFeed}
            disabled={retrying}
            aria-busy={retrying}
            className="btn-soft btn-md rounded-xl disabled:opacity-60"
          >
            {retrying ? "불러오는 중…" : "다시 시도"}
          </button>
        </div>
      )}

      {compactEmpty && !failed && !more && allCards.length === 0 ? (
        /* [1222 · 20] 허브 0건 — 고르기 아래 한 줄(카드 · 두 줄 · 단추 없음). 무엇이 0건인지 + 쓰기 입구 하나 */
        <p className="m-0 px-1 t-sub text-text-3">
          아직 이웃 글이 없어요 ·{" "}
          <Link href="/town/write" className="font-bold text-primary no-underline">
            첫 이야기 쓰기 ›
          </Link>
        </p>
      ) : visible.length === 0 ? (
        /* [1101 · 빈 칸 접기] 큰 빈 판(위아래 48px · 핀 그림 · 세 줄)을 한 줄 띠로 — 문장(무엇이 0건인지) · 단추는 그대로.
           동네 허브는 지금 사람 글 0건이라 이 판이 화면 아래 절반을 차지했다(운영 캡처 2026-11-02). */
        <div className="rise-in-3 card flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl px-4 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
          {/* 조회 실패로 목록이 비었을 때 "글이 없어요"라고 하면 사실이 아니다.
              [967 · 19] 아직 안 받은 장이 남아 있을 때도 마찬가지 — "없다"가 아니라
              "지금까지 받은 것에는 없다"고 말하고 더 보기로 잇는다. */}
          <div className="t-body font-bold text-ink">
            {failed
              ? "글 불러오기 실패"
              : !onlyMine && !more
                ? /* [1006] 이웃 글 0건 — 지금 운영 실측(사람 글 0건)이 그대로 보이는 자리다. 지어내지 않는다 */
                  "이웃 글 없음"
                : more
                  ? "지금까지 받은 글에는 이 조건 없음"
                  : onlyMine
                    ? "내 관심지역 글 없음"
                    : "이 조건의 글 없음"}
          </div>
          {/* [1023 · 동네 ③] 설명문 꼬리("…남기면 바로 보여요"·"…가장 먼저 노출돼요") → 사실 한 줄.
              무엇을 셌는지(유형 · 관심지역)와 0건, 더 받을 장이 있으면 지금 손에 든 수. */}
          <div className="t-sub text-text-3">
            이 피드 · {onlyMine ? "내 관심지역 " : ""}
            이웃 글 0건
            {more && allCards.length > 0 ? ` · 받은 글 ${allCards.length.toLocaleString("ko-KR")}건` : ""}
          </div>
          </div>
          {/* [1023 · 동네 ②] 실패면 "다시 시도" 가 먼저(위 고지와 같은 함수). 글쓰기는 채움 파랑을 쓰지 않는다 —
              이 화면의 채움 파랑은 머리의 "이야기 쓰기" 하나(화면당 1개). */}
          {failed ? (
            <button
              type="button"
              onClick={retryFeed}
              disabled={retrying}
              aria-busy={retrying}
              className="btn-soft btn-md shrink-0 rounded-xl disabled:opacity-60"
            >
              {retrying ? "불러오는 중…" : "다시 시도"}
            </button>
          ) : (
            <Link href="/town/write" className="btn-soft btn-md shrink-0 rounded-xl no-underline">
              {allCards.length === 0 ? "첫 이야기 쓰기" : "글쓰기"}
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* [1016] 폰은 한 열(카드가 가로 한 줄) · md+ 매소너리 3~4열 */}
          <div className="flex flex-col md:block md:columns-3 md:gap-3 lg:columns-4">
            {visible.map((card, i) => (
              <Fragment key={card.id}>
                <FeedCardView card={card} delay={(i % 6) + 1} now={now} priority={i < 3} />
                {ad && i === AD_AFTER_INDEX && (
                  <div className="mb-3 break-inside-avoid">{ad}</div>
                )}
              </Fragment>
            ))}
          </div>
          {ad && visible.length <= AD_AFTER_INDEX && <div className="mt-1">{ad}</div>}
        </>
      )}

      {/* [967 · 19] 더 보기 / 마지막 — 필터와 무관하게 전체 피드의 다음 장을 붙인다
          (유형·정렬·관심지역은 받은 카드 위에서 다시 계산된다). 빈 화면에서도
          그려야 "첫 장엔 없지만 다음 장엔 있는" 노트를 찾아갈 수 있다.
          [970 · C-22] 단, 더 받을 것도 없고 이 조건에 보이는 것도 0이면 "마지막이에요 ·
          24개를 다 봤어요" 가 "0개 표시 중" 바로 아래 붙어 모순처럼 읽힌다 — 푸터 생략.
          보일 때는 "이 조건 N / 전체 M" 으로 무엇을 센 건지 밝힌다. */}
      {(more || (allCards.length > 0 && visible.length > 0)) && (
        <div className="mt-2 flex flex-col items-center gap-2">
          {moreError && (
            <p role="alert" className="t-sub text-text-2">
              {moreError}
            </p>
          )}
          {more ? (
            <button
              type="button"
              onClick={loadMore}
              disabled={moreLoading}
              aria-busy={moreLoading}
              className="btn-soft tap rounded-xl px-5 py-2.5 t-body font-bold disabled:opacity-60"
            >
              {moreLoading ? "불러오는 중…" : "더 보기"}
            </button>
          ) : (
            <p role="status" className="t-sub text-text-3">
              목록 끝 · 이 조건 {visible.length.toLocaleString("ko-KR")} / 전체{" "}
              {allCards.length.toLocaleString("ko-KR")}개
            </p>
          )}
        </div>
      )}
    </>
  );
}
