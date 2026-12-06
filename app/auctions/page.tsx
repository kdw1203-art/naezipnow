import type { Metadata } from "next";
import { AdZone } from "@/app/components/ads/AdZone";
import { TownCategoryNav } from "@/app/town/TownCategoryNav";
import { TownHero } from "@/app/town/TownHero";
import { getAuctions, getActiveAuctionCount } from "@/lib/onbid/store";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { logger } from "@/lib/log";
import { AuctionsClient } from "./AuctionsClient";
import { AUCTION_DEFAULT_SIDO } from "@/lib/onbid/sido";
import { slimAuctionItems } from "./slim";

/* 비용 실측(2026-08-10, 사용량 절감 8차): 서버가 ?usage/gu/source 를 읽어
   요청마다 렌더 — 크롤 1회 = 함수 호출 1회였다. 다른 목록과 달리 전량
   클라이언트 필터로 못 바꾼다: 진행 물건 1,130건 > 페치 상한 200이라 필터
   결과가 조용히 축소된다(실측). 구조를 셋으로 갈랐다 —
   · 이 페이지(파라미터 없음): ISR 10분, 기본 목록 200건이 SSR HTML 에 전부.
   · 필터: /api/auctions (조합별 CDN 캐시 s-maxage=600) 를 클라이언트가 fetch.
   · source=court: AuctionsClient 안의 클라이언트 분기.
   D-day·진행/마감·캘린더는 클라이언트가 조회 시각으로 계산 — 요청 시각 기준
   이던 예전보다 오히려 신선하다(SSR 은 builtAtMs 로 하이드레이션 일치). */
/* [1010] 600 → 21,600(6시간). 위 구조대로 기본 목록 200건이 서버 HTML 에 전부 실리므로
   TTL 이 곧 신선도였다. 이제 온비드 적재 크론이 **물건이 실제로 들어왔을 때만**
   /auctions 를 비운다(app/api/cron/onbid-sync/route.ts) — 시간은 안전망으로만 남는다.
   D-day·진행/마감은 원래도 클라이언트가 조회 시각으로 계산하므로 TTL 과 무관하다. */
export const revalidate = 21_600;

export const metadata: Metadata = {
  /* [1028] "수도권"·"서울·경기·인천"은 [945] 전국 확장(5대 광역시) 전의 말이었다 — 지금 목록의 절반 가까이가 광역시 물건이다
     (2026-10-03 운영 진행 8,132건: 서울 2,465 · 경기 1,123 · 대구 1,071 · 부산 1,060 · 인천 957 · 울산 865 · 대전 591). */
  title: "공매 물건 (온비드) | 내집나우",
  description:
    "한국자산관리공사 온비드 공매 부동산. 서울·경기·인천과 5대 광역시의 아파트·오피스텔·빌라 감정가·최저입찰가·입찰일정. 공공 데이터 기반.",
  robots: { index: true, follow: true },
  // N7 — 필터·정렬 파라미터 조합이 별개 URL 로 색인되지 않도록 canonical 고정
  alternates: seoAlternates("/auctions"),
  openGraph: pageOpenGraph("/auctions") /* [1250] 그 쪽 제목·설명 + og:url — 루트(홈) 카드를 물려받지 않게 */,
};

/** 테마 구분: 공매·경매 = 보라 (딜·긴급). subtree 안에서 text-primary·bg-primary-soft·
 *  chip-active·btn-primary 가 보라로 재테마됨 (예시 배지 앰버는 그대로 대비 유지).
 *  [970 · B-36] 인라인 style 은 라이트 값만 심어 다크에서 연보라 배경이 형광처럼 떴다 —
 *  globals.css `.theme-auction`(+ `.dark .theme-auction`)로 옮겼다. */

export default async function AuctionsPage() {
  /* 2026-07-26: store 가 실패 때 `[]`·`0` 을 돌려주던 걸 던지도록 고쳤다.
     여기서 받아서 "지금 불러오지 못했다"고 말한다 — 물건이 0건인 것과 조회가
     죽은 것을 같은 화면으로 그리면 안 된다. ISR 에서 던지면 이전 정상 캐시가
     유지되고(stale), 캐시가 아예 없으면 이 에러 분기가 나간다. */
  /* [1248] 첫 목록은 수도권(서울 · 경기 · 인천) — 화면 기본값(AUCTION_DEFAULT_SIDO)과 같은 조건. 진행 건수는 전국 그대로 */
  const loaded = await Promise.all([
    getAuctions({ sido: AUCTION_DEFAULT_SIDO, limit: 200 }),
    getActiveAuctionCount(),
    getActiveAuctionCount({ sido: AUCTION_DEFAULT_SIDO }),
  ]).then(
    ([items, activeTotal, matchTotal]) => ({ ok: true as const, items, activeTotal, matchTotal }),
    (err: unknown) => {
      logger.error("[auctions] 온비드 공매 조회 실패", err);
      return { ok: false as const };
    },
  );

  if (!loaded.ok) {
    return (
      <>
        <TownHero href="/auctions" />
        <TownCategoryNav stick />
        <div className="theme-auction">
          <ErrorState
            title="공매 물건 불러오기 실패"
            desc="잠시 후 다시 시도해 주세요."
            action={{ href: "https://www.onbid.co.kr", label: "온비드 바로가기" }}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <TownHero href="/auctions" />
      <TownCategoryNav stick />
      <div className="theme-auction">
        <AuctionsClient
          initialItems={slimAuctionItems(loaded.items)}
          initialActiveTotal={loaded.activeTotal}
          initialMatchTotal={loaded.matchTotal}
          builtAtMs={Date.now()}
          adSlot={<AdZone placement="community_feed" seed={0} plan={null} />}
        />
        {/* [1230 · D10] 본문 아래 수익 보장 고지 상자는 걷는다 — 같은 글이 바로 아래 푸터에 늘 보인다(한 화면 두 번) · 공매는 온비드 공공데이터 */}
      </div>
    </>
  );
}
