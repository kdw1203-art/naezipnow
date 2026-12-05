/* [1224] 오늘의 실거래 — 소유자 2026-11-30 참고 화면("탭 + 2열 카드") · 소유자 선택: 새 화면 + 홈 입구 · 탭 = 거래 많은 · 최근 실거래 · 신고가.
   재료: ops.home_deal_cards(6시간마다 새로 고침) — lib/market/deal-cards. 세 판 모두 서버 HTML 에 그리고 탭(TodayTabs)이 보이는 판만 고른다.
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
    const cards = rows.filter((r) => r.kind === t.kind).map((r) => toDealCardView(r, now));
    /* [1225] 지역마다 빈 줄 — 칩으로 고른 지역에 카드가 없을 때만 보인다(globals .deal-area-scope 가 data-area 로 거른다) */
    const emptyAreas = DEAL_CARD_AREAS.filter((a) => !cards.some((c) => c.area === a.area && c.top));
    /* [1229 · B5] 서울 구 묶음마다 빈 줄 — 구 칩으로 고른 묶음에 카드가 없을 때만 보인다 */
    const emptyGus = DEAL_CARD_GUS.filter((g) => !cards.some((c) => c.gu === g.gu));
    panels[t.kind] = (
      <>
        {/* [1249 · 디자인 5] 2열 큰 카드(폰 한 화면 4건) → 왼쪽 정렬 줄 목록(폰 한 화면 10건 안팎) */}
        {cards.length > 0 && <DealRowList cards={cards} />}
        {emptyAreas.map((a) => (
          <p key={a.area} data-area={a.area} data-gu={a.area === "seoul" ? "all" : undefined} className="m-0 px-1 py-6 text-center t-sub text-text-3">
            {failed ? "불러오기 실패 · 잠시 후 다시" : "해당 거래 없음"}
          </p>
        ))}
        {emptyGus.map((g) => (
          <p key={g.gu} data-area="seoul" data-gu={g.gu} className="m-0 px-1 py-6 text-center t-sub text-text-3">
            {failed ? "불러오기 실패 · 잠시 후 다시" : "해당 거래 없음"}
          </p>
        ))}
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
