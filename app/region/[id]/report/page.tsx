/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { PageShell } from "@/app/components/PageShell";
import { ACTIVE_REGION_CATALOG, findCatalogRegionById } from "@/lib/region/catalog";
import { sameSidoFirst } from "@/lib/market/sido-group";
import { listRegionReportSlugsWithData, recentReportSlugs } from "@/lib/region/monthly-report";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { RegionTabs } from "@/app/components/region/RegionTabs";

/* [#79] 월간 리포트 아카이브 인덱스 — /region/[id]/report
   최근 완결 월 목록으로 월 페이지에 링크한다. 목록 자체는 데이터 조회가 없어
   가볍고, 각 월 페이지가 데이터 없으면 404 로 정직하게 말한다. */

/* [1010] 24h → 7일. 이 인덱스는 recentReportSlugs(12) — 달력에서 계산하는 코드 상수라
   데이터 조회가 없다. 실제로 바뀌는 순간은 두 가지뿐이고 둘 다 비움이 있다:
     · 달이 바뀔 때 → 목록에 새 달이 붙는다. 매일 도는 크론이
       lib/region/invalidate-market.ts regionReportPaths() 로 이 경로를 함께 비운다.
     · 그 지역 실거래가 바뀔 때 → 같은 호출이 최근 완결 월과 함께 비운다. */
export const revalidate = 604_800;
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;

export async function generateStaticParams(): Promise<Array<{ id: string }>> {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const region = findCatalogRegionById(id);
  if (!region) {
    return { title: "지역 없음 | 내집나우", robots: { index: false, follow: false } };
  }
  /* [970 · C-25] 접미 없던 제목에 `| 내집나우`(폴백 제목과 동일 접미) */
  const title = `${region.name} 월간 아파트 시장 리포트 아카이브 | 내집나우`;
  const description = `${region.name} 아파트 매매 거래량·평균가·상위 실거래를 월별로 고정한 스냅샷 아카이브. 매월 자동 축적됩니다.`;
  return { title, description, alternates: seoAlternates(`/region/${id}/report`), openGraph: pageOpenGraph(`/region/${id}/report`) /* [1250] */ };
}

export default async function RegionReportIndexPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const region = findCatalogRegionById(id);
  if (!region) notFound();

  /* [1232 · G1] 데이터 있는 달만 칸으로 — 예전엔 달력 12칸을 그대로 그려 넉 달(2026-01~04)이 404 로 가는 링크였다.
     못 읽으면(null) 예전처럼 12칸 그대로. */
  const calendar = recentReportSlugs(12);
  const withData = await listRegionReportSlugsWithData(id, region.name, calendar).catch(() => null);
  const slugs = withData ? calendar.filter((s) => withData.has(s)) : calendar;

  return (
    <PageShell breadcrumb={`지역 › ${region.name} › 월간 리포트`}>
      <h1 className="rise-in t-title tracking-tight text-ink">
        {region.name} 월간 리포트 아카이브
      </h1>
      {/* [1101 · 지역 화면 한 벌] 지역 탭 줄 */}
      <RegionTabs id={id} current="report" className="rise-in mt-2" />
      {/* [1015 · 규칙 B·D] 기능 설명 문단 → 사실 한 줄 */}
      <p className="rise-in-1 mt-1.5 max-w-[640px] t-sub text-text-3">
        매월 1일 직전 달 고정 · 거래량·평균가·중앙값·지수
      </p>

      {slugs.length === 0 && <p className="rise-in-1 mt-4 t-body text-text-2">아직 고정된 달이 없어요</p>}
      <div className="rise-in-1 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {slugs.map((s) => (
          <Link
            key={s}
            href={`/region/${id}/report/${s}`}
            className="card tile rounded-2xl px-4 py-3.5"
          >
            <div className="t-section text-ink tabular-nums">
              {s.replace("-", "년 ")}월
            </div>
            <div className="mt-0.5 t-sub text-text-3">월간 시장 요약 →</div>
          </Link>
        ))}
      </div>

      <div className="rise-in-2 mt-6">
        <Link
          href={`/region/${id}`}
          className="chip inline-flex min-h-10 items-center border border-line bg-surface px-3.5 py-2 t-body font-bold text-primary"
        >
          ← {region.name} 지역 홈 (최신 시황)
        </Link>
      </div>

      {/* [#106] 다른 지역 아카이브 — 62개 월간 축의 내부 링크 그물 */}
      <section className="rise-in-3 mt-7">
        <h2 className="mb-2 px-1 t-body font-bold text-ink">다른 지역 월간 리포트</h2>
        <div className="flex flex-wrap gap-1.5">
          {/* [970 · B-33] 같은 시/도 지역을 먼저 — 예전엔 카탈로그 앞 16개(=서울 25구)만
              나와 대구·부산 리포트에서도 "다른 지역"이 늘 서울이었다. */}
          {sameSidoFirst(ACTIVE_REGION_CATALOG, id)
            .slice(0, 16)
            .map((r) => (
              <Link
                key={r.id}
                href={`/region/${r.id}/report`}
                className="chip border border-line bg-surface px-3 py-1.5 t-sub font-bold text-text-2"
              >
                {r.name}
              </Link>
            ))}
        </div>
      </section>
    </PageShell>
  );
}
