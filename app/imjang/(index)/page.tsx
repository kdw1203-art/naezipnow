import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { listImjangRegions } from "@/lib/imjang/guide";
import { IMJANG_CHECKPOINTS } from "@/lib/imjang/checkpoints";
import type { TxRegionSummary } from "@/lib/market/tx-bands";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { seoAlternates } from "@/lib/seo/alternates";
import { logger } from "@/lib/log";
import { DEFAULT_OG_IMAGES } from "@/lib/seo/page-metadata";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { HELP_TABS } from "@/app/town/hub-tabs";
import { RegionMapPicker } from "@/app/components/region/RegionMapPicker";
import { imjangMapMarkers } from "@/lib/region/region-switch";
import { REGION_CATALOG } from "@/lib/region/catalog";

/* ============================================================
   임장 가이드 인덱스 — /imjang (전략 정본 §4-2)

   "임장" 키워드군의 허브. 지역 목록은 /tx 와 같은 원천(실거래 구간이 있는
   지역만)이라, 여기 실리는 지역 링크는 전부 실데이터가 있는 페이지다.
   조회 실패는 실패로 그린다 — 지역이 없는 것과 못 읽은 것은 다른 말이다.
   ============================================================ */

/* [B001 1단계] 1h → 24h. 이 페이지의 원천(국토부 실거래)은 하루 1번 적재라
   더 자주 재렌더할 이유가 없다 — 26k 페이지 크롤 재렌더가 DB 를 밀던 문제의 반쪽. */
/* [1010] 24h → 7일. 크롤러 재방문이 ≈2.2일이라 하루 눈금은 방문마다 재렌더와 거의 같았다.
   이 화면의 원천은 국토부 실거래뿐이고(거래 많은 순 상위 48곳), 적재 크론이 이번 슬라이스에서
   건드린 지역이 있으면 이 인덱스를 즉시 비운다 —
   app/api/cron/molit-transactions-ingest → invalidateImjangForTxRegions(). */
export const revalidate = 604_800;

const PATH = "/imjang";

type IndexData = { regions: TxRegionSummary[]; loadError: string | null };

async function loadIndex(): Promise<IndexData> {
  try {
    return { regions: await listImjangRegions(48), loadError: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error("[/imjang] 지역 목록 조회 실패 (조회 실패):", message);
    return { regions: [], loadError: message };
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { regions, loadError } = await loadIndex();
  const title = "임장 가이드 — 지역별 답사 준비와 현장 체크포인트 | 내집나우";
  const description =
    regions.length > 0
      ? `${regions.length}개 지역의 임장(현장 답사) 가이드: 실거래 데이터로 단지 우선순위를 잡고, 현장에서만 확인되는 체크포인트 ${IMJANG_CHECKPOINTS.length}가지로 답사합니다. 실거래는 누구나 봅니다. 현장은 가 본 사람만 압니다.`
      : `임장(현장 답사) 준비 가이드: 실거래 데이터로 단지 우선순위를 잡고, 현장 체크포인트 ${IMJANG_CHECKPOINTS.length}가지로 답사합니다.`;
  return {
    title,
    description,
    alternates: seoAlternates(PATH),
    ...(loadError ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url: `https://naezipnow.com${PATH}`, type: "website", images: DEFAULT_OG_IMAGES },
  };
}

export default async function ImjangIndexPage() {
  const { regions, loadError } = await loadIndex();
  const imjang = imjangMapMarkers(regions, REGION_CATALOG);

  const crumbs = breadcrumbJsonLd([
    { name: "홈", url: "/" },
    { name: "임장 가이드", url: PATH },
  ]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(crumbs) }} />
      {/* [1121 · 기능 통폐합] 가이드 묶음 탭 */}
      <SectionTabs tabs={HELP_TABS} current="/imjang" label="도움말" className="mb-3" />

      {/* [1015 · 규칙 B·D] 설명 문단("임장(臨場)은 … 남기세요") → 사실 한 줄. "시세" 낱말은 실거래만 있는 화면이라 쓰지 않는다 */}
      <p className="rise-in mb-4 t-sub text-text-2 max-md:mb-3">
        {regions.length > 0 ? `지역 가이드 ${regions.length}곳 · ` : ""}현장 체크포인트 {IMJANG_CHECKPOINTS.length}가지 · 실거래 데이터가 정리된 지역만 ·{" "}
        {/* [1215 · 8] 여정 ↔ 임장 가이드 — 여정(/journey) 4단계 "현장 확인"이 여기로 오고, 여기서 여정으로 돌아간다 */}
        <Link href="/journey" prefetch={false} className="tap-line font-bold text-primary no-underline">
          내 집 마련 여정 ›
        </Link>
      </p>

      {/* 지역 목록 — 실데이터 있는 지역만, 거래 많은 순 */}
      <section className="mb-6 max-md:mb-4">
        <h2 className="mb-2 t-section text-ink">
          지역별 가이드 <span className="t-sub font-medium text-text-3">지도 · 검색으로 고르기</span>
        </h2>
        {loadError ? (
          <div className="card rounded-2xl px-4 py-4">
            <p className="t-body font-bold text-ink">지역 목록 불러오기 실패</p>
            <p className="mt-1 t-sub leading-[1.6] text-text-2">잠시 후 다시 시도해 주세요.</p>
          </div>
        ) : regions.length === 0 ? (
          <div className="card rounded-2xl px-4 py-4 t-body text-text-2">
            아직 구간이 정리된 지역이 없습니다.
          </div>
        ) : (
          /* [1122 · 많으면 지도 · 필터 · 검색] 48칩 벽 → 지역 고르기 지도(검색 · 시/도 필터 · 말풍선 = 실거래 건수) + 닫힌 전체 목록(크롤 경로) */
          <>
            <RegionMapPicker
              markers={imjang.markers}
              label="임장 가이드 지역 고르기 지도"
              valueLabel="말풍선 = 국토교통부 실거래 신고 건수(가이드가 있는 지역만)"
              defaultSido="경기"
              heightClass="h-[520px] max-md:h-[400px]"
            />
            <details className="group mt-2 px-1">
              <summary className="tap-line flex min-h-10 cursor-pointer list-none items-center gap-1 t-sub font-bold text-text-2">
                전체 목록 {regions.length}곳 · 거래 많은 순
                <span aria-hidden="true" className="text-text-3 transition-transform group-open:rotate-180">
                  {/* dead-control-ok: summary 가 눌리는 자리 — 꺾쇠는 열림 표시 */}⌄
                </span>
              </summary>
              <div className="mt-1 flex flex-wrap gap-2 max-md:gap-1.5">
                {regions.map((r) => (
                  <Link
                    key={r.slug}
                    prefetch={false}
                    href={`/imjang/${encodeURIComponent(r.slug)}`}
                    className="chip bg-surface px-3.5 py-2 t-body font-bold text-text-1 shadow-sm no-underline hover:text-primary"
                  >
                    {r.name}
                    <span className="ml-1.5 t-sub font-medium text-text-3">{r.txCount.toLocaleString("ko-KR")}건</span>
                  </Link>
                ))}
              </div>
            </details>
          </>
        )}
      </section>

      {/* [1182 · 개편] 소유자(2026-11-15) "해당 페이지 개편". 체크포인트 10줄 세로 목록(각 두 줄 · 화면 하나를 다 썼다) →
          두 열 · 항목당 제목 + 이유(작은 글씨). 쓰기 버튼은 제목 줄 오른쪽. */}
      <section className="mb-6 max-md:mb-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="t-section text-ink">
            현장 체크포인트 {IMJANG_CHECKPOINTS.length} <span className="t-sub font-medium text-text-3">데이터로 확인되지 않는 항목</span>
          </h2>
          <span className="flex flex-wrap items-center gap-2">
            <Link href="/notes/new" className="btn-primary press rounded-xl px-4 py-2.5 t-body no-underline">
              임장노트 쓰기 ›
            </Link>
            <Link href="/tx" className="chip bg-surface px-3.5 py-2.5 t-body font-bold text-text-2 shadow-sm no-underline">
              지역별 실거래 구간
            </Link>
          </span>
        </div>
        <ol className="card m-0 grid list-none grid-cols-2 gap-x-6 rounded-2xl px-4 py-1.5 max-md:grid-cols-1 max-md:px-3.5">
          {IMJANG_CHECKPOINTS.map((c, i) => (
            <li key={c.title} className="flex min-w-0 items-baseline gap-2.5 border-b border-line py-2 last:border-b-0 md:[&:nth-last-child(2)]:border-b-0">
              <span className="t-num w-6 shrink-0 t-sub font-bold text-primary">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1">
                <span className="block t-body font-bold text-ink">{c.title}</span>
                <span className="block t-caption text-text-3">{c.why}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
