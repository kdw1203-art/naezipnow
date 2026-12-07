/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import type { Metadata } from "next";
import { cache } from "react";
import { regionReportDescription, regionReportTitle } from "@/lib/region/report-meta";
import { HScroll } from "@/app/components/HScroll";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { PageShell } from "@/app/components/PageShell";
import { findCatalogRegionById } from "@/lib/region/catalog";
import {
  getRegionMonthlyReport,
  listRegionReportSlugsWithData,
  parseReportMonth,
  recentReportSlugs,
  type RegionMonthlyReport,
} from "@/lib/region/monthly-report";
import { formatKrwShort } from "@/lib/market/format";
import { formatEokMan } from "@/lib/format/eok-man";
import { Delta } from "@/app/components/num/Delta";
import { reportingClosed, reportingDeadlineLabel } from "@/lib/newui/reporting-window";
import { seoAlternates } from "@/lib/seo/alternates";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { logger } from "@/lib/log";
import { OG_SITE, ogUrl } from "@/lib/seo/page-metadata";
import { typeOgImages } from "@/lib/og/type-cards";
import { FooterNote } from "@/app/components/FooterNote";

/* ============================================================
   [#79] 월간 지역 리포트 — /region/[id]/report/2026-07
   시간이 지날수록 쌓이는 세 번째 프로그래매틱 축(지역 250p · 청약 주간 · 월간 리포트).
   "그때 얼마였지" 검색의 수신처: 특정 월에 고정된 시장 스냅샷.

   원칙(지역 허브와 동일):
   - 실데이터만. 값이 없으면 그 문장·칸을 만들지 않는다.
   - 완결 월(지난달까지)만 존재한다 — 진행 중인 달은 아직 "월간" 사실이 아니다.
   - 데이터가 전무한 월·지역 조합은 notFound (+ noindex 메타) — 껍데기 색인 방지.
   ============================================================ */

/* 완결 월 스냅샷 — 신고 지연 반영을 위해 하루 1회면 충분(원래 86400).
   [1010] 24h → 7일. "하루 1회면 충분" 은 시간이 아니라 **적재**를 재는 말이었다.
   신고 지연으로 값이 바뀌는 달은 최근 3개월뿐이고, 그 지역에 새 실거래가 들어오면
   lib/region/invalidate-market.ts 가 /region/{id}/report/{yyyy-mm} 를 바로 비운다.
   2년 전 달은 더 이상 바뀌지 않는데 24시간마다 다시 그리고 있었다 — 62지역 × 12개월이
   전부 그랬다. TTL 은 이제 안전망이고, 재생성은 적재가 정한다. */
export const revalidate = 604_800;
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;

export async function generateStaticParams(): Promise<
  Array<{ id: string; ym: string }>
> {
  return []; // 요청 시 ISR — 62지역 × 12개월을 빌드마다 만들지 않는다
}

function fmtYmLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4, 6))}월`;
}

function pct(a: number, b: number): number {
  return ((a - b) / b) * 100;
}

type Params = { id: string; ym: string };

/* [1082] generateMetadata 와 본문이 같은 리포트를 읽는다 — React cache 로 한 요청 안에서는 한 번만 조회(3 질의) */
const loadReport = cache((id: string, name: string, ym: string) => getRegionMonthlyReport(id, name, ym));

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id, ym: slug } = await params;
  const region = findCatalogRegionById(id);
  const ym = parseReportMonth(slug);
  if (!region || !ym) {
    return {
      title: "리포트 없음 | 내집나우",
      robots: { index: false, follow: false },
    };
  }
  const label = fmtYmLabel(ym);
  /* [1082] 제목·설명문에 그 달의 수(건수·평균·중앙값·전월세) — 본문과 같은 조회(loadReport · React cache 로 한 요청 안에서 한 번).
     조회 실패는 수 없는 틀로(메타가 5xx 를 내지 않는다 · 본문은 던진다). 리포트가 없으면 본문이 notFound. */
  const report = await loadReport(id, region.name, ym).catch(() => null);
  const open = !reportingClosed(ym, new Date());
  /* [970 · C-25] 접미 없던 제목에 `| 내집나우`(폴백 제목과 동일 접미) */
  const title = regionReportTitle(region.name, label, report, open);
  const description = regionReportDescription(region.name, label, report, open);
  return {
    title,
    description,
    alternates: seoAlternates(`/region/${id}/report/${slug}`),
    openGraph: { ...OG_SITE, url: ogUrl(`/region/${id}/report/${slug}`) /* [1250] */, title, description, type: "article", images: typeOgImages("region-report", `${region.name} ${label} 실거래 리포트`) /* [1250 · 10] */ },
  };
}

/* [1084 · D-074] KPI 칸 수 → 데스크톱 열 수(Tailwind 는 정적 클래스만 만든다) */
const FACT_COLS: Record<number, string> = {
  1: "md:grid-cols-2",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
  5: "md:grid-cols-5",
};

export default async function RegionMonthlyReportPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id, ym: slug } = await params;
  const region = findCatalogRegionById(id);
  const ym = parseReportMonth(slug);
  if (!region || !ym) notFound();

  let report: RegionMonthlyReport | null = null;
  try {
    report = await loadReport(id, region.name, ym);
  } catch (e) {
    logger.error(`[report] ${id} ${ym} 조회 실패`, e);
    throw e; // 못 읽음 = 5xx (없음과 다르다 — 크롤러에게 "다시 오라")
  }
  if (!report) notFound(); // 데이터가 전무한 월 — 껍데기를 만들지 않는다

  const label = fmtYmLabel(ym);
  /* [1009 · H] 신고 기한(말일 + 30일) 안의 달은 전월과 비교하지 않는다. 왜(리뷰 실측): parseReportMonth 가 "지난달"까지
     열어 두어(서버 UTC 기준) /region/gangnam/report/2026-08 이 신고 중인 8월(80건)을 7월(189건)과 견줘
     "▼ 57.7% 전월 대비"·"58% 줄었습니다"라고 적었다. 신고가 끝난 뒤 다시 그리면(하루 1회 재생성) 비교가 붙는다. */
  const open = !reportingClosed(ym, new Date());
  const deadline = reportingDeadlineLabel(ym);
  const volDelta =
    !open && report.tradeCount !== null && report.prevTradeCount !== null && report.prevTradeCount > 0
      ? pct(report.tradeCount, report.prevTradeCount)
      : null;
  const idxDelta =
    report.index && report.index.prev !== null && report.index.prev > 0
      ? pct(report.index.value, report.index.prev)
      : null;

  /* [1009 · H] 칸의 등락은 <Delta>(▲ 빨강 · ▼ 파랑 · 보합) + 비교 기준 — 예전엔 "전월 대비 12% 증가"·"전월 +0.12%"처럼
     칸마다 표기가 달랐다(부호·화살표·소수 자리). 문단 문장은 그대로 둔다. */
  const facts: Array<{ label: string; value: string; sub?: string; delta?: number | null }> = [];
  if (report.tradeCount !== null) {
    facts.push({
      label: "매매 신고",
      value: `${report.tradeCount.toLocaleString("ko-KR")}건`,
      delta: volDelta,
      sub: open ? `신고 중${deadline ? ` · ${deadline}까지` : ""}` : undefined,
    });
  }
  if (report.avgDealKrw !== null) {
    facts.push({ label: "평균 매매가", value: formatKrwShort(report.avgDealKrw) });
  }
  if (report.medianDealKrw !== null) {
    facts.push({
      label: "중앙값",
      value: formatKrwShort(report.medianDealKrw),
      sub: report.sampleTruncated
        ? `표본 ${report.sampleCount.toLocaleString("ko-KR")}건(상한)`
        : `${report.sampleCount.toLocaleString("ko-KR")}건 기준`,
    });
  }
  if (report.rentCount !== null) {
    facts.push({ label: "전월세 신고", value: `${report.rentCount.toLocaleString("ko-KR")}건` });
  }
  if (report.index) {
    facts.push({
      label: "매매가격지수",
      value: report.index.value.toFixed(1),
      sub: idxDelta === null ? "한국부동산원" : undefined,
      delta: idxDelta,
    });
  }

  /* 서술 문단 — 있는 값으로만 조립 */
  const paragraphs: string[] = [];
  if (report.tradeCount !== null) {
    const s: string[] = [
      open
        ? `${label} ${region.name} 아파트 매매 신고는 지금까지 ${report.tradeCount.toLocaleString("ko-KR")}건입니다. 신고 기한(계약 후 30일${
            deadline ? ` · ${deadline}` : ""
          })이 지나지 않아 더 늘어날 수 있어 전월과 비교하지 않았습니다.`
        : `${label} ${region.name} 아파트 매매 신고는 ${report.tradeCount.toLocaleString("ko-KR")}건입니다.`,
    ];
    if (volDelta !== null) {
      s.push(
        `전월(${report.prevTradeCount!.toLocaleString("ko-KR")}건)과 견주면 ${
          Math.abs(volDelta) < 1 ? "비슷한 수준" : `${Math.abs(volDelta).toFixed(0)}% ${volDelta > 0 ? "늘었" : "줄었"}습니다`
        }.`,
      );
    }
    if (report.medianDealKrw !== null) {
      s.push(`신고 가격의 중앙값은 ${formatKrwShort(report.medianDealKrw)}이었습니다.`);
    }
    paragraphs.push(s.join(" "));
  }
  if (report.index) {
    paragraphs.push(
      `한국부동산원 매매가격지수는 ${report.index.value.toFixed(1)}${
        idxDelta === null ? "입니다." : `로 전월 대비 ${idxDelta > 0 ? "+" : ""}${idxDelta.toFixed(2)}% ${idxDelta > 0 ? "올랐" : idxDelta < 0 ? "내렸" : "보합이었"}습니다.`
      }`,
    );
  }

  /* [1232 · G1] 앞뒤 달 단추도 데이터 있는 달로만 — 예전엔 2026-05 의 "← 2026년 4월"이 404 였다(넉 달 미적재). 못 읽으면 달력 그대로. */
  const calendarNear = recentReportSlugs(12);
  const nearWithData = await listRegionReportSlugsWithData(id, region.name, calendarNear).catch(() => null);
  const slugsNear = nearWithData ? calendarNear.filter((s) => s === slug || nearWithData.has(s)) : calendarNear;
  const idxInList = slugsNear.indexOf(slug);
  const newer = idxInList > 0 ? slugsNear[idxInList - 1] : null;
  const older = idxInList >= 0 && idxInList < slugsNear.length - 1 ? slugsNear[idxInList + 1] : null;

  return (
    <PageShell breadcrumb={`지역 › ${region.name} › 월간 리포트`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript([
            breadcrumbJsonLd([
              { name: "홈", url: "/" },
              { name: region.name, url: `/region/${id}` },
              { name: `${label} 리포트`, url: `/region/${id}/report/${slug}` },
            ]),
          ]),
        }}
      />

      <h1 className="rise-in t-title tracking-tight text-ink md:t-title">
        {region.name} 아파트 시장 · {label}
      </h1>
      <p className="rise-in-1 mt-1.5 t-sub text-text-3">
        {/* [1054] "하루 1회 갱신"은 1010 전(24h TTL) 문구 — 지금은 새 실거래 적재 때 비우고, 안전망 TTL 7일 */}
        {label} 고정 월간 스냅샷 · 새 실거래 신고분이 들어오면 갱신 ·{" "}
        <Link href={`/region/${id}`} className="font-bold text-primary">
          {region.name} 최신 시황 ›
        </Link>
      </p>

      {facts.length > 0 && (
        /* [1084 · D-074] 칸 수(3~5)에 맞춘 열 — md:grid-cols-5 고정이면 4칸일 때 오른쪽 한 칸이 비어 아래 요약 상자보다 짧았다 */
        <div className={`rise-in-1 mt-4 grid grid-cols-2 gap-1.5 ${FACT_COLS[Math.min(facts.length, 5)] ?? "md:grid-cols-5"}`}>
          {facts.map((f) => (
            <div key={f.label} className="card rounded-xl px-3 py-3 text-center">
              <div className="t-caption text-text-3">{f.label}</div>
              <div className="mt-0.5 truncate t-section text-ink tabular-nums">
                {f.value}
              </div>
              {f.delta !== undefined && f.delta !== null ? (
                <div className="mt-0.5 flex flex-wrap items-baseline justify-center gap-x-1 t-caption">
                  <Delta pct={f.delta} srContext="전월보다" />
                  <span className="text-text-3">전월 대비</span>
                </div>
              ) : f.sub ? (
                <div className="mt-0.5 truncate t-caption text-text-3">{f.sub}</div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {paragraphs.length > 0 && (
        <section className="rise-in-2 card mt-4 rounded-2xl px-5 py-4">
          {paragraphs.map((p) => (
            <p key={p.slice(0, 20)} className="t-body text-text-1">
              {p}
            </p>
          ))}
        </section>
      )}

      {report.topDeals.length > 0 && (
        <section className="rise-in-2 mt-6">
          <h2 className="mb-2 px-1 t-section text-ink">
            {label} 상위 실거래{" "}
            <span className="t-sub font-medium text-text-3">신고 금액순 5건</span>
          </h2>
          {/* [1015 · 규칙 I] 실거래 표 껍데기 = blue 리퀴드 판(스크롤 상자는 안쪽) */}
          <div className="lq-panel py-2" data-tone="blue">
          <HScroll>
            <table className="w-full min-w-[420px] t-body">
              <thead>
                <tr className="border-b border-line text-left t-sub text-text-3">
                  <th className="py-2 pr-3 font-semibold">단지</th>
                  <th className="py-2 pr-3 text-right font-semibold">전용면적</th>
                  <th className="py-2 pr-3 text-right font-semibold">신고가</th>
                  <th className="py-2 text-right font-semibold">계약일</th>
                </tr>
              </thead>
              <tbody>
                {report.topDeals.map((d, i) => (
                  <tr
                    key={`${d.complexName}-${i}`}
                    className="border-b border-divider last:border-0"
                  >
                    <td className="py-2.5 pr-3 font-bold text-ink">{d.complexName}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-text-1">
                      {d.areaM2 !== null ? `${Math.round(d.areaM2)}㎡` : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold tabular-nums text-ink">
                      {/* [1009 · H] 한 건의 신고가 = 정밀 표기("12억 4,500만") */}
                      {formatEokMan(d.priceKrw / 10_000)}
                    </td>
                    <td className="py-2.5 text-right t-sub tabular-nums text-text-3">
                      {d.contractDay !== null ? `${Number(ym.slice(4, 6))}.${d.contractDay}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </HScroll>
          </div>
          <FooterNote as="p" className="t-caption mt-1.5 px-1 text-text-3">
            신고 기한 30일 · 이후 추가·정정될 수 있음
          </FooterNote>
        </section>
      )}

      {/* 이전/다음 달 + 아카이브 — 프로그래매틱 그물 */}
      <div className="rise-in-3 mt-6 flex flex-wrap items-center gap-2">
        {older && (
          <Link
            href={`/region/${id}/report/${older}`}
            className="chip border border-line bg-surface px-3.5 py-2 t-body font-bold text-text-1"
          >
            ← {older.replace("-", "년 ")}월
          </Link>
        )}
        {newer && (
          <Link
            href={`/region/${id}/report/${newer}`}
            className="chip border border-line bg-surface px-3.5 py-2 t-body font-bold text-text-1"
          >
            {newer.replace("-", "년 ")}월 →
          </Link>
        )}
        <Link
          href={`/region/${id}/report`}
          className="chip border border-line bg-surface px-3.5 py-2 t-body font-bold text-primary"
        >
          전체 월간 아카이브
        </Link>
        <Link
          href={`/region/${id}`}
          className="chip border border-line bg-surface px-3.5 py-2 t-body font-bold text-primary"
        >
          {region.name} 지역 홈
        </Link>
      </div>

      <FooterNote label="출처" as="p" className="mt-6 t-sub text-text-3">
        국토교통부 실거래(취소 제외) · 한국부동산원 지수 · 투자 권유 아님
      </FooterNote>
    </PageShell>
  );
}
