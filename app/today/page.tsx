/* [1224] 오늘의 실거래 — 소유자 2026-11-30 참고 화면("탭 + 2열 카드") · 소유자 선택: 새 화면 + 홈 입구 · 탭 = 거래 많은 · 최근 실거래 · 신고가.
   재료: ops.home_deal_cards(6시간마다 새로 고침) — lib/market/deal-cards. 세 판 모두 서버 HTML 에 그리고 탭(TodayTabs)이 보이는 판만 고른다
   ([1253 · 21] 서버는 판마다 첫 화면 20줄만 — 다른 지역 · 구 묶음은 TodayTabs 가 /api/today-deals 에서).
   0건 · 실패는 그대로 말한다(지어내지 않는다). */
import { Header } from "@/app/components/Header";
import { DesktopSideNav } from "@/app/components/DesktopSideNav";
import { TabBar } from "@/app/components/TabBar";
import { Footer } from "@/app/components/Footer";
import { FooterNote } from "@/app/components/FooterNote";
import { PageHead } from "@/app/components/PageHead";
import { DealRowList } from "@/app/components/deals/DealRows";
import { DEAL_CARD_AREAS, DEAL_CARD_GUS, DEAL_CARD_TABS, loadDealCards, toDealCardView } from "@/lib/market/deal-cards";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { TodayTabs } from "./TodayTabs";

export const metadata = buildPageMetadata({
  title: "오늘의 아파트 실거래 — 거래 많은 단지 · 최근 실거래 · 신고가",
  description: "국토교통부 실거래 신고로 본 최근 30일 거래 많은 단지, 최근 신고된 실거래, 역대 최고가를 넘은 신고가 거래",
  path: "/today",
  og: { badge: "오늘의 실거래", sub: "거래 많은 · 최근 실거래 · 신고가" },
});

/* 원천은 6시간마다 바뀐다 — 화면은 1시간 */
export const revalidate = 3600;

export default async function TodayPage() {
  const { rows, failed } = await loadDealCards();
  const now = new Date();
  const panels: Record<string, React.ReactNode> = {};
  for (const t of DEAL_CARD_TABS) {
    /* [1253 · 21] 서버 HTML 은 첫 화면(서울 · 서울 전체 = 서울 순위 20 안)만 — 세 판 × 20줄.
       예전에는 세 판 × 세 지역 × 구 묶음 넷(약 400줄)을 다 그리고 CSS 로 20줄만 보였다 — HTML 809KB(그중 RSC 466KB) · DOM 4,158.
       다른 지역 · 구 묶음은 칩을 고를 때(또는 손이 닿을 때) TodayTabs 가 /api/today-deals(CDN 1시간)에서 받아 같은 모양으로 그린다. */
    const cards = rows.filter((r) => r.kind === t.kind && r.area === "seoul" && r.rank <= 20).map((r) => toDealCardView(r, now));
    panels[t.kind] = (
      <>
        {/* [1249 · 디자인 5] 2열 큰 카드(폰 한 화면 4건) → 왼쪽 정렬 줄 목록(폰 한 화면 10건 안팎) */}
        {cards.length > 0 && <DealRowList cards={cards} />}
        {/* [1225] 첫 화면에 카드가 없을 때만 보이는 빈 줄(다른 지역 · 구 묶음의 빈 줄은 TodayTabs 가 받은 뒤 그린다) */}
        {cards.length === 0 && (
          <p data-area="seoul" data-gu="all" className="m-0 px-1 py-6 text-center t-sub text-text-3">
            {failed ? "불러오기 실패 · 잠시 후 다시" : "해당 거래 없음"}
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <Header />
      <DesktopSideNav />
      <main id="main-content" className="mx-auto w-full max-w-[1240px] flex-1 px-3.5 pb-6 pt-3.5 md:px-5 md:pb-16 md:pt-5">
        <PageHead title="오늘의 실거래" className="mb-2 md:mb-3" />
        <TodayTabs tabs={DEAL_CARD_TABS} areas={DEAL_CARD_AREAS} gus={DEAL_CARD_GUS} panels={panels} />
        <FooterNote label="오늘의 실거래">
          {"국토교통부 매매 신고 · 직거래 제외 · 6시간마다 갱신"}
          <br />
          {"비교 = 같은 단지 같은 평형(전용 ±1.5㎡)"}
          <br />
          {"신고가 = 2022년 이후 최고가를 넘은 거래"}
        </FooterNote>
      </main>
      <Footer />
      <TabBar />
    </>
  );
}
