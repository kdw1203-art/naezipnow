/* [1083] 법정동 실거래 — /dong/[region]/[dong] ("서울-송파구" / "잠실동").
   "잠실동 아파트 실거래가" 같은 동 단위 검색어를 받는 화면. 원천은 전부 이미 있는 집계(lib/dong/landing.ts 헤더).
   얇은 페이지 금지: 단지 3곳 · 최근 6개월 30건 미만은 noindex,follow(페이지는 있다 — 단지 상세의 동 칩이 여기로 온다).
   지역 슬러그는 /tx 와 같은 규칙(공백 → 하이픈)이라 /tx/<지역> ↔ /dong/<지역>/<동> 이 1:1 로 이어진다. */
import { countPublicNotesByRegionToken } from "@/lib/inspection/store-db";
import type { Metadata } from "next";
import { cache } from "react";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { AdZone } from "@/app/components/ads/AdZone";
import { RegionAlertButton } from "@/app/components/RegionAlertButton";
import { seoulGuByName, seoulGuHref } from "@/lib/seoul/upis-gu";
import { CitationBlock } from "@/app/components/CitationBlock";
import { Fineprint } from "@/app/components/Fineprint";
import { HScroll } from "@/app/components/HScroll";
import { DongComplexTable, type DongComplexWire } from "./DongComplexTable";
import { MiniBar } from "@/app/components/compact/MiniBar";
import { PageShell } from "@/app/components/PageShell";
import { QaBlock } from "@/app/components/QaBlock";
import { complexCanonicalPathFromNames } from "@/lib/complex/complex-store";
import { loadDongComplexes, loadDongPairs, loadDongSiblings, loadDongStats, type DongWindowStats } from "@/lib/dong/landing";
import {
  buildDongFaq,
  dongCitation,
  dongDescription,
  dongFromParam,
  dongIndexable,
  dongPath,
  dongTitle,
  regionFromSlug,
  regionSlugOf,
  ymDot,
  ymKo,
} from "@/lib/dong/format";
import { formatKrwShort } from "@/lib/market/format";
import { findTxRegionBySlug } from "@/lib/market/tx-bands";
import { catalogIdForTxRegionName } from "@/lib/region/changed-region-paths";
import { seoAlternates } from "@/lib/seo/alternates";
import { breadcrumbJsonLd, datasetJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { typeOgImages } from "@/lib/og/type-cards";
import { logger } from "@/lib/log";
import { map3dPath, map3dSupported } from "@/lib/map3d/geo";
import { FooterNote } from "@/app/components/FooterNote";
import { shortYm } from "@/lib/format/short";

/* [1230 · B10] 머리 아래 글자 링크 — 사이트 꼴(회색 + 꺾쇠 · 폰 40px) */
const TOP_LINK = "tap-line inline-flex min-h-10 items-center font-bold text-text-2 no-underline hover:text-ink md:min-h-6";

/* 7일 ISR — 원천(국토부 실거래)은 하루 1회 적재. /tx·/region 과 같은 눈금. 빈 배열 = 요청이 오면 그때 만들어 캐시(ISR 분류) */
export const revalidate = 604_800;
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;
export function generateStaticParams(): { region: string; dong: string }[] {
  return [];
}

type Params = { region: string; dong: string };

/* generateMetadata 와 본문이 같은 조회를 쓴다 — React cache 로 한 요청 안에서는 한 번 */
const loadComplexesCached = cache((region: string, dong: string) => loadDongComplexes(region, dong));
const loadStatsCached = cache((region: string, dong: string) => loadDongStats(region, dong));

/** 주소 → (지역, 동). 꼴이 아니면 null(→ 404 · 임의 문자열로 빈 페이지를 만들지 않는다) */
function parseParams(p: Params): { region: string; dong: string } | null {
  const region = regionFromSlug(p.region);
  const dong = dongFromParam(p.dong);
  return region && dong ? { region, dong } : null;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const parsed = parseParams(await params);
  if (!parsed) return { title: "동 실거래 | 내집나우", robots: { index: false, follow: false } };
  const complexes = await loadComplexesCached(parsed.region, parsed.dong);
  if (complexes.length === 0) return { title: "동 실거래 | 내집나우", robots: { index: false, follow: false } };
  const label = `${parsed.region} ${parsed.dong}`;
  const recent = complexes.reduce((s, c) => s + c.recentTradeCount, 0);
  /* 설명문의 월 중앙값은 본문과 같은 조회(서비스 키가 있을 때만) — 실패해도 메타는 낸다 */
  const stats = await loadStatsCached(parsed.region, parsed.dong).catch(() => null);
  const title = dongTitle(label, complexes.length, recent);
  const description = dongDescription(label, complexes.length, recent, complexes[0] ?? null, stats?.months ?? []);
  const path = dongPath(parsed.region, parsed.dong);
  return {
    title,
    description,
    alternates: seoAlternates(path),
    openGraph: { title, description, url: `https://naezipnow.com${path}`, type: "website", images: typeOgImages("dong", label) /* [1250 · 10] 유형별 공유 그림 */ },
    ...(dongIndexable(complexes.length, recent) ? {} : { robots: { index: false, follow: true } }),
  };
}

const n = (v: number) => v.toLocaleString("ko-KR");

export default async function DongLandingPage({ params }: { params: Promise<Params> }) {
  const parsed = parseParams(await params);
  if (!parsed) notFound();
  const { region, dong } = parsed;
  const label = `${region} ${dong}`;
  const regionSlug = regionSlugOf(region);

  /* 뼈대 — 0곳이면 404("없다"). 조회 실패는 던진다(5xx · 크롤러가 다시 온다) */
  const complexes = await loadComplexesCached(region, dong);
  if (complexes.length === 0) notFound();
  const recent = complexes.reduce((s, c) => s + c.recentTradeCount, 0);
  const top = complexes[0] ?? null;

  /* 곁다리 — 실패해도 페이지를 막지 않는다. 서비스 키가 없으면(로컬) stats 는 null(그 조각을 뺀다) */
  let stats: DongWindowStats | null = null;
  let statsFailed = false;
  try {
    stats = await loadStatsCached(region, dong);
  } catch (e) {
    statsFailed = true;
    logger.error(`[dong] ${label} 거래 창 조회 실패`, e);
  }
  /* [1095 · 기능] 이 동의 단지 비교 조합(거래 많은 순 6쌍) — 실패는 빈 배열(곁다리) */
  /* [1127] 이 구의 공개 임장노트 수 — 노트 지역은 구 단위라 동이 아니라 구 이름으로 센다. 실패 · 0건이면 줄 없음 */
  /* 여러 도시에 같은 이름이 있는 구(중구 · 동구 · 서구 · 남구 · 북구 · 강서구)는 도시까지 붙인 글자로 센다 — 다른 도시 노트가 섞이지 않게 */
  const lastToken = region.trim().split(/\s+/).pop() ?? "";
  const guToken = ["중구", "동구", "서구", "남구", "북구", "강서구"].includes(lastToken) ? region.trim() : lastToken;
  const [siblings, txRegion, pairs, guNotes] = await Promise.all([
    loadDongSiblings(region),
    findTxRegionBySlug(regionSlug).catch(() => null),
    loadDongPairs(region, dong),
    guToken ? countPublicNotesByRegionToken(guToken).catch(() => null) : Promise.resolve(null),
  ]);
  const others = siblings.filter((s) => s.dong !== dong).slice(0, 14);
  const regionHubId = catalogIdForTxRegionName(region);

  const months = stats?.months ?? [];
  const last12 = months.slice(-12);
  const older12 = months.slice(0, -12).reduce((s, m) => s + m.count, 0);
  const bands = stats?.bands ?? [];
  const deals = stats?.deals ?? [];
  const faq = buildDongFaq({ label, complexCount: complexes.length, recentTradeCount: recent, top, bands, months });
  const path = dongPath(region, dong);
  const firstYm = months[0]?.ym ?? null;
  const lastYm = months[months.length - 1]?.ym ?? null;

  const crumbs = breadcrumbJsonLd([
    { name: "홈", url: "/" },
    { name: "동별 실거래", url: "/dong" },
    { name: region, url: txRegion ? `/tx/${encodeURIComponent(regionSlug)}` : "/dong" },
    { name: dong, url: path },
  ]);
  const dataset = datasetJsonLd({
    path,
    name: `${label} 아파트 매매 실거래 집계`,
    description: `${label} 아파트 단지 ${n(complexes.length)}곳의 매매 실거래 — 최근 6개월 ${n(recent)}건 · 월별 추이 · 면적대별 중앙값 · 단지별 거래. 해제 신고분 제외.`,
    keywords: [dong, region, "아파트", "실거래가", "매매"],
    temporalCoverage: firstYm && lastYm ? `${firstYm.slice(0, 4)}-${firstYm.slice(4, 6)}/${lastYm.slice(0, 4)}-${lastYm.slice(4, 6)}` : null,
    variableMeasured: ["매매 신고 건수", "거래금액 중앙값", "거래금액 평균"],
    spatialCoverage: label,
  });

  const shown = complexes.slice(0, 30);
  const rest = complexes.slice(30);

  /* [1120] 최근 실거래 표 한 벌 — 앞 8건 · 나머지 접힘이 같은 꼴을 쓴다
     [1230 · B8] 열 순서 계약 → 단지 → 전용 → 층 → 금액 이던 것을 단지 → 금액 → 전용 → 층 → 계약으로(네이버부동산 실거래 표 순서 ·
     /tx 구간 표와 같은 규칙). 폰 390px 에서 금액이 맨 끝 열이라 화면 밖으로 밀려 "단지 · 날짜만 있는 표"로 보였다(운영 길음동).
     날짜는 짧은 꼴("26.11.21" · lib/format/short 와 같은 꼴) · 단지 이름은 폰 폭 46% 안에서 두 줄 */
  const dealDate = (d: (typeof deals)[number]) => `${shortYm(d.ym)}${d.day ? `.${String(d.day).padStart(2, "0")}` : ""}`;
  const dealTable = (rows: typeof deals, offset: number) => (
    <table className="w-full whitespace-nowrap text-left t-body">
      <thead>
        <tr className="border-b border-border t-sub text-text-3">
          <th className="py-2 font-medium">단지</th>
          <th className="py-2 pl-3 text-right font-medium">금액</th>
          <th className="py-2 pl-3 text-right font-medium">전용</th>
          <th className="py-2 pl-3 text-right font-medium">층</th>
          <th className="py-2 pl-3 text-right font-medium">계약</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d, i) => (
          <tr key={`${d.ym}-${d.day ?? 0}-${d.complexName}-${i + offset}`} className="border-b border-border last:border-b-0">
            <td className="py-2.5 font-bold text-ink">
              <Link
                href={complexCanonicalPathFromNames(region, d.complexName)}
                className="tap-line inline-block max-w-[46vw] whitespace-normal break-keep text-ink no-underline hover:text-primary md:max-w-none"
              >
                {d.complexName}
              </Link>
            </td>
            <td className="py-2.5 pl-3 text-right t-num font-bold text-ink">{formatKrwShort(d.priceKrw)}</td>
            <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{d.areaM2 ? `${Math.round(d.areaM2)}㎡` : "—"}</td>
            <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{d.floor ?? "—"}</td>
            <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{dealDate(d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <PageShell breadcrumb={`홈 › 동별 실거래 › ${region} › ${dong}`} title={`${label} 아파트 실거래`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript([crumbs, dataset]) }} />

      {/* 사실 한 줄 — [1230 · B10] 꼬리("국토교통부 실거래 · 매물 호가 아님")는 걷었다 — 출처는 옆 출처 줄 · 푸터가 말한다 */}
      <p className="rise-in mb-2 t-sub text-text-2">
        단지 <strong className="text-ink">{n(complexes.length)}곳</strong> · 최근 6개월 매매 신고{" "}
        <strong className="text-ink">{n(recent)}건</strong>
      </p>
      {/* [1206] 동 화면(30일 착지 1,190 · 사람 유입 1위)에 구독이 하나도 없었다 — 그 구 알림(청약 공고 · 새 등록 매물) 한 번 누르기.
          구독 대상은 동이 아니라 구/시(알림 크론 규칙 — lib/alerts/region-value). 문구·로그인 안내는 공용 버튼이 한다 */}
      {/* [1210 · 48] 같은 지역 정보 잇기 — 정비사업(서울은 구 결정 조서 화면) · 청약 공고. 알림 버튼과 한 줄 */}
      {/* [1230 · B10] 첫 화면 파란 링크 세 줄(알림 · 정비사업 · 청약 / 구 공개 임장노트 / 3D 보기 + 설명 글)이 표보다 먼저 폰 화면 ⅓을 차지했다 —
          한 줄(넘치면 감김)로 묶고 글자 링크는 사이트 꼴(회색 + 꺾쇠 · RegionAlertButton TEXT_LINK)로. 3D 설명 글("단지 · 역 · 학교 · 건물 높이")은 title 로 */}
      <div className="rise-in mb-4 flex flex-wrap items-center gap-x-3 gap-y-0 t-sub max-md:mb-3">
        <RegionAlertButton variant="link" region={region} name={region} />
        <Link
          href={(() => {
            const gu = region.startsWith("서울") ? seoulGuByName(lastToken) : null;
            return gu ? seoulGuHref(gu.slug) : "/redevelopment";
          })()}
          prefetch={false}
          className={TOP_LINK}
        >
          {region.startsWith("서울") ? `${lastToken} 정비사업 ›` : "정비구역 지도 ›"}
        </Link>
        <Link href="/apply" prefetch={false} className={TOP_LINK}>
          청약 공고 ›
        </Link>
        {/* [1127] 0건이어도 줄은 선다(소유자 "데이터가 없더라도") — "없음"으로 적고 첫 노트 쓰기로 잇는다. 조회 실패만 줄 없음 */}
        {guNotes != null &&
          (guNotes > 0 ? (
            /* [1129] 공개 노트 전체(/notes)가 아니라 그 구 이름으로 찾은 결과로 — 적은 건수와 눌러서 보는 목록이 같은 범위여야 한다 */
            <Link href={`/search?q=${encodeURIComponent(guToken)}`} prefetch={false} className={TOP_LINK}>
              {guToken} 공개 임장노트 {n(guNotes)}건 ›
            </Link>
          ) : (
            <span className="inline-flex min-h-10 items-center md:min-h-6">
              <span className="text-text-3">{guToken} 공개 임장노트 없음 · </span>
              <Link href="/notes/new" prefetch={false} className={`${TOP_LINK} ml-1`}>
                첫 노트 쓰기 ›
              </Link>
            </span>
          ))}
        {/* [1086 · 서울 3D] 서울 동은 3D 동네 지도로 — 건물 높이(OpenStreetMap) 위에 이 동 단지(평당 평균 단계)·역·학교 */}
        {map3dSupported(region) && (
          <Link href={map3dPath(region, dong)} prefetch={false} title={`${dong} 3D 동네 지도 · 단지 · 역 · 학교 · 건물 높이`} className={TOP_LINK}>
            {dong} 3D로 보기 ›
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
        <div className="min-w-0">
          {/* 단지 표 — 거래 많은 순 · 30곳 + 접힌 나머지(네이티브 details · JS 0) */}
          {/* [1102 · 첫 화면] 제목이 약속한 단지별 거래를 맨 위로 — 폰 첫 화면이 월별 막대 12줄("집계 중 0건" 포함)이었다 */}
          <section className="rise-in-2 card mb-4 p-[var(--pad-card)] max-md:mb-3">
            <h2 className="t-section text-ink">단지별 거래</h2>
            <p className="mt-0.5 t-caption text-text-3">최근 6개월 거래 많은 순 · 거래 평균은 전 기간 매매 평균</p>
            {/* [1092 · 비용] 표는 클라이언트 조각이 압축 행으로 그린다(DongComplexTable 머리 주석) — RSC 가 줄당 1.4KB → 100B 안팎 */}
            <DongComplexTable region={region} rows={shown.map(toWire(region))} rest={rest.map(toWire(region))} />
          </section>

          {/* 월별 추이 — 신고가 끝난 달과 들어오는 중인 달을 가른다(reporting-window). 서비스 키 없음 · 실패면 그 조각을 뺀다 */}
          {last12.length > 0 && (
            <section className="rise-in-1 card mb-4 p-[var(--pad-card)] max-md:mb-3">
              <h2 className="t-section text-ink">월별 매매 신고</h2>
              <p className="mt-0.5 t-caption text-text-3">
                최근 12개월 · 계약월 기준 · 중앙값은 그 달 거래금액{older12 > 0 ? ` · 그 앞 12개월 ${n(older12)}건` : ""}
              </p>
              <MiniBar
                className="mt-3"
                label="월별 매매 신고 건수"
                unit="건"
                /* [1102 · 빈 칸 접기] 집계 중인 달이 아직 0건이면 줄을 그리지 않는다(신고가 들어오는 중 — 0 은 사실이 아니다) */
                rows={last12.filter((m) => !(m.open && m.count === 0)).map((m) => ({
                  label: `${ymDot(m.ym)}${m.open ? " 집계 중" : ""}`,
                  value: m.count,
                  note: m.medianKrw ? `중앙값 ${formatKrwShort(m.medianKrw)}` : undefined,
                }))}
              />
            </section>
          )}
          {statsFailed && (
            <p className="mb-4 rounded-xl bg-bg px-4 py-3 t-sub text-text-3 max-md:mb-3">월별 추이 불러오기 실패 · 잠시 후 다시</p>
          )}

          {/* 면적대별 — 최근 12개월 · 거래 0 구간은 없음
              [1230 · B7] 이 칸에 면적대 표 대신 최근 실거래 표가 들어가 있었다([1127] 의 접힘 바꿈이 엉뚱한 칸에 붙었다) — 제목은 "면적대별 거래금액 · 4구간"인데
              안은 바로 아래 "최근 실거래"와 같은 20건(같은 표가 한 화면에 두 번). 면적대 표(중앙값 · 평균 · 거래)를 되살리고,
              "앞 8건 + 나머지 접힘"은 원래 겨냥했던 최근 실거래 칸으로 옮겼다. 흰 카드 안 판은 색을 걷는다(data-tone="plain" · 이중 테두리 없음) */}
          {bands.length > 0 && (
            <section className="rise-in-1 card mb-4 p-[var(--pad-card)] max-md:mb-3">
              <h2 className="t-section text-ink">면적대별 거래금액</h2>
              <p className="mt-0.5 t-caption text-text-3">최근 12개월 · {bands.length}구간</p>
              <div data-tone="plain">
                <HScroll className="lq-panel mt-3 max-md:mt-2">
                  <table className="w-full whitespace-nowrap text-left t-body">
                    <thead>
                      <tr className="border-b border-border t-sub text-text-3">
                        <th className="py-2 font-medium">전용면적</th>
                        <th className="py-2 pl-3 text-right font-medium">중앙값</th>
                        <th className="py-2 pl-3 text-right font-medium">평균</th>
                        <th className="py-2 pl-3 text-right font-medium">거래</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bands.map((b) => (
                        <tr key={b.slug} className="border-b border-border last:border-b-0">
                          <td className="py-2.5 font-bold text-ink">
                            {txRegion ? (
                              <Link href={`/tx/${encodeURIComponent(regionSlug)}/area/${b.slug}`} className="tap-line text-primary no-underline">
                                {b.label}
                              </Link>
                            ) : (
                              b.label
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right t-num font-bold text-ink">{b.medianKrw ? formatKrwShort(b.medianKrw) : "—"}</td>
                          <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{b.avgKrw ? formatKrwShort(b.avgKrw) : "—"}</td>
                          <td className="py-2.5 pl-3 text-right tabular-nums text-text-2">{n(b.count)}건</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </HScroll>
              </div>
            </section>
          )}

          {/* 최근 실거래 — 계약일 순 20건 · [1120] 앞 8건 + "나머지 N건" 접힘(같은 표 꼴 · 행은 HTML 에 그대로) */}
          {deals.length > 0 && (
            <section className="rise-in-2 card mb-4 p-[var(--pad-card)] max-md:mb-3">
              <h2 className="t-section text-ink">최근 실거래</h2>
              <p className="mt-0.5 t-caption text-text-3">계약일 순 {n(deals.length)}건 · 신고가 들어오는 중인 달 포함</p>
              {[deals.slice(0, 8), deals.slice(8)].map((part, pi) =>
                part.length === 0 ? null : pi === 0 ? (
                  <div key={pi} data-tone="plain">
                    <HScroll className="lq-panel mt-3 max-md:mt-2">{dealTable(part, 0)}</HScroll>
                  </div>
                ) : (
                  <details key={pi} className="group mt-2">
                    <summary className="tap-line flex min-h-10 cursor-pointer list-none items-center justify-center rounded-lg border border-line t-sub font-bold text-text-2 hover:bg-bg">
                      <span className="group-open:hidden">나머지 {n(part.length)}건 보기</span>
                      <span className="hidden group-open:inline">접기</span>
                    </summary>
                    <div data-tone="plain">
                      <HScroll className="lq-panel mt-2">{dealTable(part, 8)}</HScroll>
                    </div>
                  </details>
                ),
              )}
            </section>
          )}

          {/* [1095 · 기능] 단지 비교 — 같은 동 두 단지를 나란히(/complex/compare · 1,119쌍). 비교 화면은 단지 화면 "비교 담기"와 사이트맵에서만
              닿았다. 칩은 "A · B" 한 쌍 = 링크 하나 · 폰 40px */}
          {pairs.length > 0 && (
            <section className="rise-in-2 card mb-4 p-[var(--pad-card)] max-md:mb-3">
              <h2 className="t-section text-ink">단지 비교</h2>
              <p className="mt-0.5 t-caption text-text-3">같은 동 두 단지 나란히 · 최근 12개월 매매 신고 합 순 · {n(pairs.length)}쌍</p>
              <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
                {pairs.map((p) => (
                  <li key={p.href}>
                    <Link
                      href={p.href}
                      className="tile inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 t-sub font-bold text-ink no-underline md:min-h-8"
                    >
                      <span>{p.a}</span>
                      <span aria-hidden="true" className="text-text-3">·</span>
                      <span>{p.b}</span>
                      <span className="t-caption font-normal tabular-nums text-text-3">{n(p.pairTradeCount)}건</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <QaBlock title={`${dong} 실거래 Q&A`} items={faq} />
          <CitationBlock sentence={dongCitation(label, complexes.length, recent, months)} />

          <Fineprint className="mb-2">
            {/* [1213 간결] 출처(국토교통부 신고분 · 해제 제외)는 옆 출처 줄과 같다 — 여기는 기준만 */}
            계약월 기준 · 최근 6개월 = 단지 집계와 같은 값 · 신고 시차 30일({lastYm ? `${ymKo(lastYm)} 등 ` : ""}최근 달은 늘 수 있음) · 동 = 지번 주소의 읍·면·동(도로명만 제외) · 집계 내집나우
          </Fineprint>
          <AdZone placement="page_bottom" seed={3} plan={null} className="mt-6 max-md:mt-4" />
        </div>

        <aside className="flex flex-col gap-3 lg:sticky lg:top-[76px] lg:self-start">
          {others.length > 0 && (
            <section className="card rounded-2xl px-4 py-3">
              <h2 className="t-sub font-bold text-ink">{region}의 다른 동</h2>
              <p className="t-caption text-text-3">최근 6개월 거래 많은 순</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {others.map((s) => (
                  <Link
                    key={s.dong}
                    prefetch={false}
                    href={dongPath(region, s.dong)}
                    className="chip border border-line bg-bg px-3 py-1.5 t-sub font-bold text-text-2 no-underline transition-colors hover:border-primary hover:text-primary"
                  >
                    {s.dong} <span className="font-medium text-text-3">{n(s.recentTradeCount)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {/* [1230 · B10] 관련 화면 판 — 파란 판 → 흰 카드 안 줄(옆 "다른 동" 카드와 같은 면) */}
          <nav aria-label="관련 화면" className="card rounded-2xl px-4 py-1">
            <div data-tone="plain" className="lq-panel flex flex-col divide-y">
            {regionHubId && (
              <Link href={`/region/${encodeURIComponent(regionHubId)}`} className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
                {region} 지역 실거래 · 지수 <span aria-hidden="true" className="text-text-3">›</span>
              </Link>
            )}
            {txRegion && (
              <Link href={`/tx/${encodeURIComponent(regionSlug)}`} className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
                {region} 면적대·가격대 실거래 <span aria-hidden="true" className="text-text-3">›</span>
              </Link>
            )}
            {txRegion && (
              <Link href={`/imjang/${encodeURIComponent(regionSlug)}`} className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
                {region} 임장 가이드 <span aria-hidden="true" className="text-text-3">›</span>
              </Link>
            )}
            <Link href="/dong" className="flex min-h-[40px] items-center justify-between gap-2 py-2 t-sub font-bold text-ink no-underline">
              다른 동 <span aria-hidden="true" className="text-text-3">›</span>
            </Link>
            </div>
          </nav>
          <FooterNote as="p" className="px-1 t-caption leading-[1.6] text-text-3">
            출처 · 국토교통부 실거래가 공개시스템 신고분(해제 신고분 제외){firstYm && lastYm ? ` · ${ymDot(firstYm)}~${ymDot(lastYm)}` : ""}
          </FooterNote>
          <AdZone placement="sidebar" seed={4} plan={null} className="hidden lg:block" />
        </aside>
      </div>
    </PageShell>
  );
}

/** [1092] 단지 행 → 압축 행(DongComplexTable) — 지역은 화면 지역과 다를 때만 싣는다 */
const toWire =
  (pageRegion: string) =>
  (c: { name: string; region: string; buildYear: number | null; households: number | null; recentTradeCount: number; tradeCount: number; avgPriceManwon: number | null; avgAreaM2: number | null }): DongComplexWire => {
    const w: DongComplexWire = [c.name, c.buildYear, c.households, c.recentTradeCount, c.tradeCount, c.avgPriceManwon, c.avgAreaM2];
    if (c.region !== pageRegion) w.push(c.region);
    return w;
  };
