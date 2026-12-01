import { formatKstDate } from "@/lib/format/kst";
import { HScroll } from "@/app/components/HScroll";
import type { Metadata } from "next";
import { AdZone } from "@/app/components/ads/AdZone";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { ShellBreadcrumb, ShellTitle } from "../../components/PageShell";
import { RegionTabs } from "@/app/components/region/RegionTabs";
import { catalogIdForTxRegionName } from "@/lib/region/region-tabs";
import {
  findTxRegionBySlug,
  listTxRegions,
  type BandCell,
  type TxRegionSummary,
} from "@/lib/market/tx-bands";
import { BAND_KIND_LABEL, type BandKind } from "@/lib/market/bands";
import { formatKrwShort, formatYmRange } from "@/lib/market/format";
import { breadcrumbJsonLd, jsonLdScript, type FaqItem } from "@/lib/seo/jsonld";
import { seoAlternates } from "@/lib/seo/alternates";
import { QaBlock } from "@/app/components/QaBlock";
import { CitationBlock } from "@/app/components/CitationBlock";
import { DEFAULT_OG_IMAGES } from "@/lib/seo/page-metadata";
import { loadDongSiblings } from "@/lib/dong/landing";
import { dongIndexable, dongPath } from "@/lib/dong/format";
import { FooterNote } from "@/app/components/FooterNote";
import { RegionDealCards } from "@/app/components/deals/RegionDealCards";

/* ============================================================
   지역 실거래 구간 허브 — /tx/[region]
   그 지역의 면적대·가격대 랜딩을 한자리에 모은다.
   region 슬러그는 market_transactions.region_name 의 공백을 하이픈으로 바꾼 값이며,
   DB 에 없는 값은 404 (임의 문자열로 빈 페이지가 양산되는 걸 막는다).
   ============================================================ */

/* [B001 1단계] 1h → 24h. 이 페이지의 원천(국토부 실거래)은 하루 1번 적재라
   더 자주 재렌더할 이유가 없다 — 26k 페이지 크롤 재렌더가 DB 를 밀던 문제의 반쪽. */
/* [1010] 24h → 7일. 위 판단은 맞았지만 눈금이 여전히 시간이었다. 실거래 수집은 시군구
   슬라이스 회전이라 **하루에 바뀌는 지역은 16~24곳**뿐인데, 24시간 TTL 은 214개 지역
   전부를 매일 다시 그리게 한다. 이제 바뀐 지역만
   lib/region/invalidate-market.ts invalidateChangedMarketRegions() 가 비우고,
   안 바뀐 지역은 7일 내내 CDN HIT 이다(재렌더 0 · ISR Write 0). */
export const revalidate = 604_800;
/* 빈 배열 = "빌드 때 미리 만들 경로는 없다". 이 export 가 있어야 Next 가 이
   라우트를 ISR 로 분류한다 — 없으면 `revalidate` 를 적어 둬도 요청마다 서버
   렌더로 돌면서 Next 가 `private, no-cache, no-store` 를 실어 보내고, CDN 은
   한 벌도 재사용하지 못한다(2026-07-28 함수 호출 소진 사고. 자세한 내용은
   app/complex/[id]/page.tsx 의 같은 자리 주석). dynamicParams 기본값이 true 라
   실제 요청이 오면 그때 만들어 캐시한다. */
export function generateStaticParams(): { region: string }[] {
  return [];
}


/**
 * null 은 "그런 지역이 없다"(→ 404) 일 때만이다. 조회 실패는 던진다 —
 * 예전의 `.catch(() => null)` 은 DB 장애를 404 로 바꿔 크롤러에게 "이 URL 은
 * 없어졌다" 고 확정 신고하는 꼴이었다(5xx 는 재시도를 부르지만 404 는 색인에서
 * 지운다). 자세한 경위는 lib/market/tx-bands.ts 헤더 참고.
 */
async function load(regionSlug: string): Promise<TxRegionSummary | null> {
  return findTxRegionBySlug(regionSlug);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ region: string }>;
}): Promise<Metadata> {
  const { region: slug } = await params;
  const region = await load(slug);
  if (!region) {
    return { title: "지역 실거래 구간 | 내집나우", robots: { index: false, follow: false } };
  }
  const range = formatYmRange(region.firstYm, region.latestYm);
  const title = `${region.name} 아파트 실거래 ${region.txCount.toLocaleString("ko-KR")}건 — 면적대·가격대별 | 내집나우`;
  const description = `${region.name} 아파트 매매 실거래를 면적대(${region.areaCells.length}구간)·가격대(${region.priceCells.length}구간)로 나눠 봅니다. 국토교통부 신고 기준${
    range ? ` ${range}` : ""
  } ${region.txCount.toLocaleString("ko-KR")}건. 매물 호가가 아닙니다.`;
  const path = `/tx/${encodeURIComponent(region.slug)}`;
  return {
    title,
    description,
    alternates: seoAlternates(path),
    openGraph: { title, description, url: `https://naezipnow.com${path}`, type: "website", images: DEFAULT_OG_IMAGES },
  };
}

function BandTable({
  region,
  kind,
  cells,
}: {
  region: TxRegionSummary;
  kind: BandKind;
  cells: BandCell[];
}) {
  if (cells.length === 0) return null;
  /* [1015 · 규칙 I·M] 표 껍데기 lq-panel(blue = 실거래). 열 순서는 네이버부동산 실거래 표(단지 → 가격 → 거래일)를 따라
     구간(정체) → 중앙값·평균(가격) → 거래·단지(건수) 순. [규칙 C] 제목 옆 부연은 캡션 한 줄로. */
  return (
    <section className="rise-in-1 card mb-4 p-[var(--pad-card)] max-md:mb-3">
      <h2 className="t-section text-ink">{BAND_KIND_LABEL[kind]}별</h2>
      <p className="mt-0.5 t-caption text-text-3">
        {kind === "area" ? "전용면적 기준" : "거래금액 기준"} · {cells.length}구간
      </p>
      {/* [1230 · B11] 흰 카드 안 색판(면적대 파랑 · 가격대 초록 — 섹션 순서 자동 순환)을 걷고 줄만(data-tone="plain") — 같은 꼴 표 둘이 색만 달랐다 */}
      <div data-tone="plain"><HScroll className="lq-panel mt-3 max-md:mt-2">
        {/* [1054] min-w-[460px] 걷음 — 다섯 열 값이 짧아(구간·억·건·곳) 폰 334px 틀에 다 들어간다. 칸은 nowrap 으로
            한 값이 두 줄로 갈라지지 않게 하고, 그래도 넘치면 HScroll 이 "옆으로 밀어" 단서를 낸다. */}
        <table className="w-full whitespace-nowrap text-left t-body">
          <thead>
            <tr className="border-b border-border t-sub text-text-3">
              <th className="py-2 font-medium">{kind === "area" ? "전용면적" : "거래금액"}</th>
              <th className="py-2 pl-3 text-right font-medium">중앙값</th>
              <th className="py-2 pl-3 text-right font-medium">평균</th>
              <th className="py-2 pl-3 text-right font-medium">거래</th>
              <th className="py-2 pl-3 text-right font-medium">단지</th>
            </tr>
          </thead>
          <tbody>
            {cells.map((c) => (
              <tr key={c.bandSlug} className="border-b border-border last:border-b-0">
                <td className="py-2.5">
                  <Link
                    href={`/tx/${encodeURIComponent(region.slug)}/${kind}/${c.bandSlug}`}
                    className="inline-flex min-h-[40px] items-center font-bold text-primary no-underline hover:underline md:min-h-6"
                  >
                    {c.bandLabel}
                  </Link>
                </td>
                <td className="py-2.5 pl-3 text-right t-num font-bold text-ink">{formatKrwShort(c.medianKrw)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{formatKrwShort(c.avgKrw)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{c.txCount.toLocaleString("ko-KR")}건</td>
                <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{c.complexCount.toLocaleString("ko-KR")}곳</td>
              </tr>
            ))}
          </tbody>
        </table>
      </HScroll></div>
    </section>
  );
}

/* G5+G12 — 지역 Q&A: 이 페이지가 이미 가진 실데이터로만 답을 만든다.
   수치가 없으면 그 질문은 넣지 않는다(빈 답·추정 금지). */
function buildRegionFaq(region: TxRegionSummary, range: string | null): FaqItem[] {
  const items: FaqItem[] = [];
  if (region.txCount > 0) {
    items.push({
      q: `${region.name} 아파트 실거래는 몇 건인가요?`,
      a: `국토교통부 신고 기준${range ? ` ${range}` : ""} ${region.name} 아파트 매매 실거래는 ${region.txCount.toLocaleString("ko-KR")}건, 거래 단지는 ${region.complexCount.toLocaleString("ko-KR")}곳 이상입니다. 매물 호가가 아닌 신고된 실거래만 집계한 값입니다.`,
    });
  }
  const topArea = [...region.areaCells].sort((a, b) => b.txCount - a.txCount)[0];
  if (topArea) {
    items.push({
      q: `${region.name}에서 가장 거래가 많은 면적대는 어디인가요?`,
      a: `전용면적 ${topArea.bandLabel} 구간이 ${topArea.txCount.toLocaleString("ko-KR")}건으로 가장 많이 거래됐고, 이 구간의 거래금액 중앙값은 ${formatKrwShort(topArea.medianKrw)}입니다${range ? ` (${range} 신고 기준)` : ""}.`,
    });
  }
  const topPrice = [...region.priceCells].sort((a, b) => b.txCount - a.txCount)[0];
  if (topPrice) {
    items.push({
      q: `${region.name} 아파트는 주로 어느 가격대에서 거래되나요?`,
      a: `${topPrice.bandLabel} 구간의 거래가 ${topPrice.txCount.toLocaleString("ko-KR")}건으로 가장 많습니다${range ? ` (${range} 신고 기준)` : ""}. 계약 후 신고까지 최대 30일의 시차가 있어 최근 달 수치는 이후 늘어날 수 있습니다.`,
    });
  }
  return items;
}

export default async function TxRegionPage({
  params,
}: {
  params: Promise<{ region: string }>;
}) {
  const { region: slug } = await params;
  const region = await load(slug);
  if (!region) notFound();

  const range = formatYmRange(region.firstYm, region.latestYm);
  const faq = buildRegionFaq(region, range);

  /* 웹9 — 같은 시/도의 다른 지역 칩. region.name 은 "서울 강남구" 꼴이라 첫
     토큰이 시/도다(좌표 인접 계산은 다음 단계 — 지금은 행정 그룹만). 실재하는
     허브(listTxRegions 결과 = /tx 목록과 동일)만 링크한다 — 죽은 링크 금지.
     조회 실패면 칩 없이 렌더한다(보조 내비게이션이라 페이지를 막지 않는다). */
  /* [1083] 동별 실거래 — 이 지역의 동(최근 6개월 거래 많은 순 · 상한 20) 중 색인 문턱(단지 3곳 · 30건)을 넘는 것만.
     실패는 빈 배열(보조 내비게이션). 실거래 구간 214쪽 → 동 1,100여 쪽으로 가는 크롤 경로. */
  const dongs = (await loadDongSiblings(region.name)).filter((d) => dongIndexable(d.complexCount, d.recentTradeCount));
  const sido = region.name.split(" ")[0] ?? "";
  let siblings: TxRegionSummary[] = [];
  if (sido) {
    try {
      siblings = (await listTxRegions())
        .filter((r) => r.slug !== region.slug && r.name.split(" ")[0] === sido)
        .slice(0, 12);
    } catch {
      siblings = [];
    }
  }

  /* S18/G15 — Dataset 스키마: 이 페이지가 실제로 보여주는 집계를 데이터셋으로 기술.
     구글 데이터셋 검색 노출 + AI 의 출처 인식(원출처 국토교통부 명시). */
  const datasetJsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `${region.name} 아파트 매매 실거래 집계`,
    description: `${region.name} 아파트 매매 실거래 ${region.txCount.toLocaleString("ko-KR")}건의 면적대·가격대별 집계${range ? ` (${range} 신고 기준)` : ""}. 해제 신고분 제외.`,
    url: `https://naezipnow.com/tx/${encodeURIComponent(region.slug)}`,
    inLanguage: "ko-KR",
    creator: { "@id": "https://naezipnow.com/#organization" },
    isBasedOn: "https://rt.molit.go.kr",
    license: "https://naezipnow.com/methodology",
    keywords: [region.name, "아파트", "실거래가", "매매"],
    /* 항목 45 — 기계 판독용 신선도·기간·인용 가능한 API. 값은 전부 페이지가
       이미 가진 실데이터에서만 온다 — 없으면 필드 자체를 넣지 않는다. */
    ...(region.lastDataAt
      ? { dateModified: region.lastDataAt.toISOString().slice(0, 10) }
      : {}),
    ...(region.firstYm && region.latestYm
      ? {
          temporalCoverage: `${region.firstYm.slice(0, 4)}-${region.firstYm.slice(4, 6)}/${region.latestYm.slice(0, 4)}-${region.latestYm.slice(4, 6)}`,
        }
      : {}),
    distribution: [
      {
        "@type": "DataDownload",
        contentUrl: "https://naezipnow.com/api/public/v1/regions/monthly",
        encodingFormat: "application/json",
      },
    ],
  };
  const crumbs = breadcrumbJsonLd([
    { name: "홈", url: "/" },
    { name: "지역별 실거래 구간", url: "/tx" },
    { name: region.name, url: `/tx/${encodeURIComponent(region.slug)}` },
  ]);

  const catalogId = catalogIdForTxRegionName(region.name);
  return (
    /* [1087] 셸은 layout.tsx — 경로 줄·제목만 같은 마크업으로 */
    <>
      <ShellBreadcrumb>{`홈 › 지역별 실거래 구간 › ${region.name}`}</ShellBreadcrumb>
      <ShellTitle>{`${region.name} 면적대·가격대별 실거래`}</ShellTitle>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript([crumbs, datasetJsonLd]) }}
      />
      {/* [1101 · 지역 화면 한 벌] 카탈로그 지역이면 지역 탭 줄(개요 · 실거래 구간 · 전월세 · 시장 온도 · 동네 · 월간 리포트) */}
      {catalogId && <RegionTabs id={catalogId} current="tx" txSlug={region.slug} className="rise-in mb-3" />}

      {/* [1015 · 규칙 B] 사실 한 줄 — [1230 · B11] 폰에서 두 줄로 꺾이던 꼬리("신고 기준 · 국토교통부 실거래 · 매물 호가 아님")를 걷었다.
          출처 · 기간은 옆 출처 줄(FooterNote)이 말한다. 남는 것: 건수 · 단지 수 · 기간 */}
      <p className="rise-in mb-4 t-sub text-text-2 max-md:mb-3">
        <strong className="text-ink">{region.txCount.toLocaleString("ko-KR")}건</strong> · 단지{" "}
        <strong className="text-ink">{region.complexCount.toLocaleString("ko-KR")}곳 이상</strong>
        {range && ` · ${range}`}
      </p>

      {/* [1015 · 규칙 F·G] 데스크톱 2단 — 본문 + 340px 레일(같은 시/도 다른 지역 · 관련 화면 · 데이터 출처 · 광고 1). 폰은 한 열, 광고는 끝 1. */}
      <div className="grid grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
      <div className="min-w-0">
      {/* [1229 · A3] 표 위 카드 한 줄 — 이 지역 신고가 · 최근 실거래(오늘의 실거래와 같은 카드 · 화면 밖 API). 없으면 칸째 없음 */}
      <RegionDealCards region={region.name} title={`${region.name} 최근 실거래 · 신고가`} className="mb-4 max-md:mb-3" />
      <BandTable region={region} kind="area" cells={region.areaCells} />
      <BandTable region={region} kind="price" cells={region.priceCells} />

      {/* [1083] 동별 — 법정동 실거래 페이지(/dong/<지역>/<동>)로. 건수는 최근 6개월 매매 신고 */}
      {dongs.length > 0 && (
        <section className="rise-in-1 card mb-4 p-[var(--pad-card)] max-md:mb-3">
          <h2 className="t-section text-ink">동별</h2>
          <p className="mt-0.5 t-caption text-text-3">최근 6개월 거래 많은 순 · {dongs.length}곳</p>
          <div className="mt-3 flex flex-wrap gap-2 max-md:mt-2">
            {dongs.map((d) => (
              <Link
                key={d.dong}
                prefetch={false}
                href={dongPath(region.name, d.dong)}
                className="tile inline-flex min-h-10 items-center rounded-full border border-border px-3 py-1.5 t-sub font-bold text-ink md:min-h-8"
              >
                {d.dong}
                <span className="ml-1 font-medium text-text-3">{d.recentTradeCount.toLocaleString("ko-KR")}건</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* G5+G13 — 실데이터 기반 Q&A + FAQPage 스키마 (같은 배열에서 생성) */}
      <QaBlock title={`${region.name} 실거래 Q&A`} items={faq} />

      {/* G8 — 인용 유도: 출처·기준월이 붙은 완결 인용문 제공 */}
      {region.txCount > 0 && (
        <CitationBlock
          sentence={`내집나우(naezipnow.com) 집계에 따르면, ${region.name} 아파트 매매 실거래는${range ? ` ${range}` : ""} ${region.txCount.toLocaleString("ko-KR")}건이다 (국토교통부 실거래 신고 기반, 해제분 제외).`}
        />
      )}

      <FooterNote as="p" className="mb-2 t-caption text-text-3">
        10건 미만 구간 제외 · 전용면적 · 최근 달은 늘 수 있음
      </FooterNote>
      {/* [961] 광고 공간 — 페이지 끝 */}
      <AdZone placement="page_bottom" seed={1} plan={null} className="mt-6 max-md:mt-4" />
      </div>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-[76px] lg:self-start">
        {/* 웹9 — 같은 시/도 인접 지역 칩 (실재 허브만) */}
        {siblings.length > 0 && (
          <section className="card rounded-2xl px-4 py-3">
            <h2 className="t-sub font-bold text-ink">{sido}의 다른 지역</h2>
            <p className="t-caption text-text-3">거래 많은 순</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {siblings.map((s) => (
                <Link
                  key={s.slug}
                  prefetch={false}
                  href={`/tx/${encodeURIComponent(s.slug)}`}
                  className="chip border border-line bg-bg px-3 py-1.5 t-sub font-bold text-text-2 no-underline transition-colors hover:border-primary hover:text-primary"
                >
                  {s.name.slice(sido.length).trim() || s.name}
                </Link>
              ))}
            </div>
          </section>
        )}
        {/* [1230 · B11] 관련 화면 — 파란 판 → 흰 카드 안 줄(위 "다른 지역" 카드와 같은 면) */}
        <nav aria-label="관련 화면" className="card rounded-2xl px-4 py-1">
          <div data-tone="plain" className="lq-panel flex flex-col divide-y">
          {/* 시세(보기) → 임장(가기) 연결 — 같은 지역 원천이라 슬러그가 1:1 이다 */}
          <Link href={`/imjang/${encodeURIComponent(region.slug)}`} className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
            {region.name} 임장 가이드 <span aria-hidden="true" className="text-text-3">›</span>
          </Link>
          <Link href="/complex/browse" className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
            단지별 실거래 보기 <span aria-hidden="true" className="text-text-3">›</span>
          </Link>
          <Link href="/tx" className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
            다른 지역 <span aria-hidden="true" className="text-text-3">›</span>
          </Link>
          </div>
        </nav>
        <FooterNote as="p" className="px-1 t-caption leading-[1.6] text-text-3">
          출처 · 국토교통부 실거래가 공개시스템 신고분(해제 신고분 제외){range ? ` · ${range}` : ""}
          {region.lastDataAt ? ` · 갱신 ${formatKstDate(region.lastDataAt).replace(/\./g, "-")}` : ""}
        </FooterNote>
        <AdZone placement="sidebar" seed={2} plan={null} className="hidden lg:block" />
      </aside>
      </div>
    </>
  );
}
