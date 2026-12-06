import type { Metadata } from "next";
import { HubBreadcrumbLd } from "@/app/components/seo/HubBreadcrumbLd";
import Link from "@/app/components/IntentLink";
import { PageShell } from "../../components/PageShell";
import {
  SEOUL_BROWSE_REGIONS,
  listDistrictComplexSummaries,
  regionDisplayName,
  type ComplexSummary,
  type ComplexTxRegion,
} from "@/lib/market/complex-transactions";
import { ComplexSummaryTable } from "../../components/ComplexSummaryTable";
import { seoAlternates } from "@/lib/seo/alternates";
import { ogUrl } from "@/lib/seo/page-metadata";
import { logger } from "@/lib/log";
import { FooterNote } from "@/app/components/FooterNote";

/* ============================================================
   서울 단지 브라우즈 — /complex/browse?district=서울+강남구
   구 고르기(제목 옆 접힘 · [1115]) → 해당 구 단지별 실거래 요약.
   국토부 실거래가(market_transactions) 기반 — 매물 호가 아님.
   비로그인 열람 허용(index 대상).
   ============================================================ */

const DEFAULT_REGION_ID = "gangnam";

function resolveRegion(districtParam: string | undefined): ComplexTxRegion {
  const fallback =
    SEOUL_BROWSE_REGIONS.find((r) => r.id === DEFAULT_REGION_ID) ?? SEOUL_BROWSE_REGIONS[0];
  if (!districtParam) return fallback;
  const q = districtParam.trim().replace(/\s+/g, " ");
  return (
    SEOUL_BROWSE_REGIONS.find(
      (r) => r.id === q || r.name === q || regionDisplayName(r) === q,
    ) ?? fallback
  );
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ district?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const region = resolveRegion(sp.district);
  const label = regionDisplayName(region);
  const title = `${label} 아파트 단지별 실거래 현황 | 내집나우`;
  const description = `${label} 아파트 단지별 최근 실거래가 · 평단가 · 12개월 거래량 · 국토교통부 실거래가 기준 · 매물 호가 아님 · 서울 25개 구`; /* [1029 · 20] 낱말 꼴 */
  return {
    title,
    description,
    robots: { index: true, follow: true },
    // 구 필터(`?district=`)는 canonical 에서 떨어뜨린다 — 같은 표를 필터만 바꿔 보여주는
    // URL 들이 각자 색인되면 신호가 쪼개진다.
    alternates: seoAlternates("/complex/browse"),
    openGraph: {
      url: ogUrl("/complex/browse") /* [1250] og:url = canonical */,
      title,
      description,
      siteName: "내집나우",
      locale: "ko_KR",
      type: "website",
      /* [C004] 12페이지 실측에서 og:image 없는 페이지가 여기와 /tx 뿐이었다.
         공유 카드가 빈 회색으로 나가면 눌리지 않는다 — 제목 박힌 동적 카드. */
      images: [
        {
          url: `/api/og?${new URLSearchParams({ title: `${label} 단지별 실거래` }).toString()}`,
          width: 1200,
          height: 630,
        },
      ],
    },
  };
}

export default async function ComplexBrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ district?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const region = resolveRegion(sp.district);
  const label = regionDisplayName(region);
  /* [1118] 순서 고르기 — 최신 거래(기본) · 거래 많은 · 평단가 높은(같은 30곳 안에서 다시 줄 세운다 · 새 조회 없음) */
  const sort = sp.sort === "tx" || sp.sort === "price" ? sp.sort : "recent";
  /* 조회 실패와 "거래 0건"을 구분해서 넘긴다 — 예전에는 둘 다 "준비 중입니다"로
     나갔는데, 장애 중에 그 문장은 거짓이다. */
  let summaries: ComplexSummary[] = [];
  let summariesFailed = false;
  try {
    summaries = await listDistrictComplexSummaries(region, 30);
  } catch (e) {
    summariesFailed = true;
    logger.error(
      `[/complex/browse] ${region.id} 단지 요약 조회 실패:`,
      e instanceof Error ? e.message : String(e),
    );
  }

  const ordered =
    sort === "tx"
      ? [...summaries].sort((a, b) => b.txCount12m - a.txCount12m)
      : sort === "price"
        ? [...summaries].sort((a, b) => (b.avgPricePerPyeongKrw ?? -1) - (a.avgPricePerPyeongKrw ?? -1))
        : summaries;
  const SORTS: Array<{ key: typeof sort; label: string }> = [
    { key: "recent", label: "최신 거래순" },
    { key: "tx", label: "거래 많은 순" },
    { key: "price", label: "평단가 높은 순" },
  ];
  const sortHref = (k: string) =>
    `/complex/browse?district=${encodeURIComponent(label)}${k === "recent" ? "" : `&sort=${k}`}`;
  return (
    <PageShell breadcrumb="홈 › 단지 실거래 › 서울 단지 목록" title="서울 단지별 실거래 현황">
      <HubBreadcrumbLd trail={[{ name: "단지별 실거래 현황", path: "/complex/browse" }]} />
      {/* [1015 · 규칙 B·D] 사용법 문장("구를 선택해 … 확인하세요")은 걷고 출처 한 줄만 */}
      <FooterNote as="p" className="rise-in mb-4 t-caption text-text-3 max-md:mb-2">국토교통부 실거래가 기준 · 매물 호가 아님</FooterNote>

      {/* [1230 · B13] 첫 화면 파란 링크 줄("지역별 면적대·가격대 실거래 보기 ›")은 아래 다음 행동 줄로 — 폰 첫 화면이 제목 → 구 · 순서 → 목록으로 바로 선다 */}

      {/* 해당 구 단지 요약 */}
      <section className="rise-in-2 mb-6 max-md:mb-3">
        {/* [1115 · 5개 넘으면 필터] 25개 구 칩 벽(PC 두 줄 · 폰 가로 밀기) → 제목 옆 "구 바꾸기" 접힘 하나(JS 없음 · 25개 링크는 펼친 판 안 = 크롤 경로 그대로) */}
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <h2 className="t-section text-ink">
            {label} 단지별 현황{" "}
            {/* [1230 · B13] 불러오기 실패 · 0곳이면 "최근 거래 0곳"을 적지 않는다 — 아래 판이 한 번 말한다 */}
            {!summariesFailed && summaries.length > 0 && (
              <span className="t-sub font-medium text-text-3">
                최근 거래 {summaries.length}곳
              </span>
            )}
          </h2>
          <details className="group relative">
            <summary className="press flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-lg border border-line bg-surface px-3 t-sub font-bold text-text-2">
              {region.name} · 구 바꾸기
              <span aria-hidden="true" className="text-text-3 transition-transform group-open:rotate-180">
                {/* dead-control-ok: summary 가 눌리는 자리 — 꺾쇠는 열림 표시 */}⌄
              </span>
            </summary>
            <div className="card absolute right-0 z-20 mt-1 grid w-[min(92vw,420px)] grid-cols-3 gap-1 rounded-xl p-2 md:grid-cols-5">
              {SEOUL_BROWSE_REGIONS.map((r) => {
                const active = r.id === region.id;
                return (
                  <Link
                    key={r.id}
                    href={`/complex/browse?district=${encodeURIComponent(regionDisplayName(r))}`}
                    aria-current={active ? "page" : undefined}
                    /* [1230 · B13] 고른 구 = 파란 바탕 → 순서 칩과 같은 선택 꼴(chip-active · 테마) */
                    className={`flex min-h-10 items-center justify-center rounded-lg px-2 t-sub font-bold no-underline ${
                      active ? "chip-active border" : "text-text-2 hover:bg-bg"
                    }`}
                  >
                    {r.name}
                  </Link>
                );
              })}
            </div>
          </details>
        </div>
        {/* [1118] 순서 칩 — 증권 앱 순위 탭 꼴(링크 · JS 없음) */}
        <nav aria-label="순서" className="mb-2 flex gap-1.5 px-0.5">
          {SORTS.map((o) => (
            <Link
              key={o.key}
              href={sortHref(o.key)}
              aria-current={sort === o.key ? "true" : undefined}
              className={`chip inline-flex min-h-10 items-center px-3 t-sub font-bold no-underline md:min-h-9 ${
                sort === o.key ? "chip-active" : "border border-line bg-surface text-text-2"
              }`}
            >
              {o.label}
            </Link>
          ))}
        </nav>
        {/* [1118] 순위 목록 판 — 흰 카드(리퀴드 파랑 판은 표 시절의 껍데기) */}
        <div className="card rounded-2xl px-3 py-2 md:px-4">
          <ComplexSummaryTable
            summaries={ordered}
            ranked={sort !== "recent"}
            regionId={region.id}
            failed={summariesFailed}
          />
        </div>
      </section>

      {/* CTA — [1230 · B13] 파란 채움 단추 → 사이트 채움(btn-primary · 잉크). 폰은 두 단추가 반반 한 줄(이름이 꺾이지 않게 · 44px),
          위에서 내려온 면적대·가격대 링크는 그 아래 회색 글자 한 줄 */}
      <section className="rise-in-3 mb-4 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          <Link
            href={`/region/${region.id}`}
            className="btn-primary inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-center t-body font-bold no-underline"
          >
            {region.name} 지역 허브 보기
          </Link>
          {/* [1102] "지도에서 보기" · "임장노트 쓰기"는 아래 탭바(지도 · 기록)와 같은 길이라 뺐다 */}
          <Link
            href="/analysis/compare"
            className="card tile inline-flex min-h-11 items-center justify-center px-5 text-center t-body font-bold text-ink no-underline"
          >
            단지끼리 비교하기
          </Link>
        </div>
        {/* A5 — 면적대·가격대 랜딩 진입점 */}
        <Link href="/tx" className="tap-line inline-flex min-h-10 items-center self-start t-sub font-bold text-text-2 no-underline hover:text-ink">
          지역별 면적대·가격대 실거래 보기 ›
        </Link>
      </section>
    </PageShell>
  );
}
