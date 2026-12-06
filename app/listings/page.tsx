import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { ShellBreadcrumb } from "@/app/components/PageShell";
import { listApprovedListings } from "@/lib/listings/store-db";
import { DISTRICTS } from "@/lib/regions";
import { ListingCompareTray } from "@/components/ListingCompareTray";
import { LISTING_COMPARE_ENTRY_OPEN } from "./compare-entry";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { ListingsListClient } from "./ListingsListClient";
import { ComplianceNotice } from "@/app/components/ComplianceNotice";
import { AdZone } from "@/app/components/ads/AdZone";
import { logger } from "@/lib/log";

/* ============================================================
   실매물 목록 — /listings
   "중개사 제휴 + 집주인 직접 등록" 모델 (당근·네이버부동산 벤치마크).
   승인(approved)된 매물만 노출 · 유형/구 필터 · 최신순.
   ============================================================ */

/* 비용 실측(2026-08-10): 서버가 ?type/gu/complex 를 읽어 필터별 DB 질의 —
   영구 동적이라 크롤 1회 = 함수 호출 1회. 승인 매물은 ≤200건이라 전체를 한 번
   받고 ListingsListClient(클라이언트)에서 exact 일치로 거른다(서버 .eq 와 동의미).
   매물 등록·승인 반영은 최대 5분 늦는다(재검증 주기). 부스트 배지는 클라이언트
   에서 현재 시각으로 계산해 캐시와 무관하게 정확하다. */
/* [1010] 300 → 1,800(30분). 승인 목록을 바꾸는 쓰기(관리자 승인·반려·숨김·소유확인 ·
   소유자 수정·삭제 · 거래완료 · 끌어올리기)가 이제 전부 invalidateListingsIndex() 로
   /listings 를 즉시 비운다(lib/listings/invalidate-listings.ts). 사람이 쓴 것이 바로 보여야
   하는 화면이라 다른 목록만큼 길게 올리지 않는다 — 무효화가 빠진 경로가 혹시 있어도
   30분이면 받아 낸다. 등록(POST)은 status="pending" 이라 이 목록을 바꾸지 않는다. */
export const revalidate = 1_800;

export const metadata: Metadata = {
  /* [970 · C-25] 제목 접미 통일 `| 내집나우` */
  title: "실매물 — 집주인 직접·중개사 등록 매물 | 내집나우",
  /* [1082] 44자 → 설명문 — 화면에 있는 것만(등록 주체 · 검수 · 같은 단지 실거래가 비교 · 유형·구 필터 · 직접 등록) */
  description:
    "집주인 직접 등록 매물과 제휴 중개사 등록 매물을 검수 뒤 게재합니다. 같은 단지의 국토교통부 실거래가와 나란히 비교하고, 유형·지역으로 거르고, 내 집을 직접 등록할 수 있습니다.",
  // N7 — 필터·정렬 파라미터 조합이 별개 URL 로 색인되지 않도록 canonical 고정
  alternates: seoAlternates("/listings"),
  openGraph: pageOpenGraph("/listings") /* [1250] 그 쪽 제목·설명 + og:url — 루트(홈) 카드를 물려받지 않게 */,
};

export default async function ListingsPage() {
  /* listApprovedListings 는 조회 실패를 던진다. 여기서 잡아 ErrorState 를 그리는
     이유는, 그냥 올려 보내면 Next 의 일반 오류 화면이 떠서 필터·등록 버튼까지
     사라지기 때문이다. "매물 없음"라고 말하지 않는 것이 핵심이고, 화면은
     남겨 둔 채 "지금 못 읽었다"만 정확히 알린다. */
  let items: Awaited<ReturnType<typeof listApprovedListings>> | null = null;
  try {
    items = await listApprovedListings({});
  } catch (e) {
    /* [970 · C-09] 원인 원문(DB 오류)은 로그로만 — 화면엔 고정 문구 */
    logger.error("[listings] 매물 목록 조회 실패", e);
  }

  const seoulGus = DISTRICTS["서울특별시"];

  return (
    <>
      <ShellBreadcrumb>홈 › 실매물</ShellBreadcrumb>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 max-md:mb-3">
        <div>
          <h1 className="rise-in t-title font-bold text-ink">실매물</h1>
          {/* [1015 · 규칙 B] 괄호 부연("전국 등록은 가능, 목록 필터는 서울 중심") → 사실 한 줄(건수는 실데이터) */}
          {/* [1084 · D-065] "서울 구 단위 필터"는 구 칩이 보일 때(매물 1건 이상)만 — 0건이면 칩 줄을 숨기는데 부제만 남았다 */}
          <p className="mt-1 t-body text-text-3">
            {/* [1102] 0건이면 수를 적지 않는다 — 아래 빈 화면("검수를 통과한 매물 없음")이 같은 말 */}
            {items === null || items.length === 0 ? "검수 통과 매물만 노출" : `검수 통과 매물 ${items.length.toLocaleString("ko-KR")}건`}
            {items !== null && items.length > 0 ? " · 서울 구 단위 필터" : ""}
          </p>
        </div>
        {/* [1015 · 규칙 J] 채움 파랑은 목록 빈 화면·필터 초기화(ListingsListClient)에 — 상단 등록은 outline.
            [1084 · D-065] 0건이면 빈 화면에 "매물 등록하기"(채움)가 있어 위쪽 것은 뺀다(한 화면 같은 행동 두 번). 오류 화면도 자체 단추가 있다 */}
        {items !== null && items.length > 0 && (
          <Link href="/listings/new" className="btn-outline btn-md">
            매물 등록하기
          </Link>
        )}
      </div>

      {items === null ? (
        <ErrorState
          className="rise-in-1"
          title="매물 목록 불러오기 실패"
          desc="잠시 후 다시 시도해 주세요."
          action={{ href: "/listings/new", label: "매물 등록하기" }}
        />
      ) : (
        /* 필터 + 목록은 클라이언트(ListingsListClient) — SSR 은 전체를 HTML 에
           그리고, 필터는 마운트 후 location.search 로 적용(딥링크·뒤로가기 포함) */
        <ListingsListClient items={items} seoulGus={seoulGus} />
      )}

      {/* 매물 비교함 — 담긴 매물이 있을 때만 하단 고정 노출.
          [1009 · T 리뷰 MED-10] "비교하기"가 보관 경로(/listings/compare)로 가서, 소유자 결정 전까지 렌더하지 않는다(./compare-entry). */}
      {LISTING_COMPARE_ENTRY_OPEN && <ListingCompareTray />}

      {/* [1015 · 규칙 G] 광고 자리 — 페이지 끝 1곳(폰·데스크톱 같음). 첫 화면·필터·목록 사이에는 없다. */}
      {/* [1212] 매물 0건이면 광고 자리(집 안내 "실거래가 지도")를 그리지 않는다 — 바로 위 빈 화면의 "지도에서 실거래 보기 ›"와 같은 목적지였다 */}
      {items !== null && items.length > 0 && <AdZone placement="page_bottom" seed={3} plan={null} className="mt-8 max-md:mt-5" />}

      {/* 법적 고지 */}
      <div className="mt-4 rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        <p className="m-0">매물 정보 = 등록자(집주인·중개사) 직접 입력 · 정확성 책임은 등록자</p>
        <p className="m-0">검수는 형식 확인(진위·권리 보증 아님) · 내집나우는 광고 매체</p>
      </div>
      {/* 수익 문구 미기재 방침(소유자 방침 2026-08-11) — 마켓 표면 공통 고지 */}
      <ComplianceNotice variant="market" className="mt-2" />
    </>
  );
}
