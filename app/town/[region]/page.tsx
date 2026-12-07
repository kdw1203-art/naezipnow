/* [1024 → 1101] 원룸·오피스텔 월세(수도권만 · /rent/[region]) — 머리 sub 의 링크 한 줄 → 지역 탭 줄(RegionTabs)의 "전월세". 조회 추가 없음. */
/* [1023 · 동네 ① → 1101] 머리 캡션(facts) — 이 동네 공개 임장노트 N(최근 3건 제목은 아래 목록과 같아 뺐다). 페이지가 이미 읽는 노트 배열만 센다. */
/* [1022 · 정렬·글씨·테마] 지시 4 — 머리 한 모양(PageHead) · 램프 글자 · 흰 카드 테마 · 사실 문장. 자세한 사유는 본문의 [1022 · 정렬·글씨·테마] 주석. */
import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { PageHead } from "@/app/components/PageHead";
import {
  REGION_CATALOG,
  findCatalogRegionById,
  normalizeRegionKey,
} from "@/lib/region/catalog";
import { readTownPosts } from "@/lib/newui/board-posts";
import { listPublicNotes, type InspectionNote } from "@/lib/inspection/store-db";
import { noteCoverUrl } from "@/lib/notes/cover/resolve";
import { maskNoteAuthor, seedGradient } from "@/lib/town/shared";
import { CoverImage } from "@/app/components/CoverImage";
import { getAllRegionSnapshots, getRegionSeries, getRegionSnapshot } from "@/lib/market/store";
import { Spark } from "@/app/components/viz/Spark";
import { Fineprint } from "@/app/components/Fineprint";
import type { RegionMarketSnapshot } from "@/lib/market/types";
import type { Post } from "@/lib/types/post";
import { formatKrwShort } from "@/lib/market/format";
import { townMetaDescription } from "@/lib/seo/town-description";
import { KeywordAlertButton } from "@/app/components/KeywordAlertButton";
import { seoAlternates } from "@/lib/seo/alternates";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { logger } from "@/lib/log";
import { buildDeadlineAt, shortenFallbackPageLife, withBuildDeadline } from "@/lib/data/build-fallback";
import { relativeTimeLabel } from "@/lib/format/relative-time";
import { cityOfRegion, groupRegionsByCity } from "@/lib/town/region-groups";
import { isStoryPost } from "@/lib/town/story";
import { postAttachments } from "@/lib/community/attachments";
import { Icon } from "@/app/components/Icon";
import { AdZone } from "@/app/components/ads/AdZone";
import { RegionTabs } from "@/app/components/region/RegionTabs";
import { RegionDealCards } from "@/app/components/deals/RegionDealCards";
import { marketRegionNameCandidates } from "@/lib/market/region-name-candidates";
import { DEFAULT_OG_IMAGES, OG_SITE, ogUrl } from "@/lib/seo/page-metadata";
/* ============================================================
   [#64] 동네 홈 — /town/{regionId}
   /town?region= 쿼리 필터를 "우리 동네 상주 공간"으로 승격한 정식 페이지.
   그 지역의 이웃 글 · 시세 요약 · 공개 임장노트 · 키워드 알림을
   한 화면에 모으고, 시장 데이터 페이지(/region/[id])와 상호 링크한다.
   [1044] "이 동네 뉴스" 칸을 걷었다(소유자 지시 2026-10-06: "뉴스랑 동네글을 분리해줘") — 뉴스는 뉴스 메뉴
   (뉴스룸 /town/news, 지역 칩으로 좁힌다)에만 선다. 아래 [1006] 문단의 뉴스 스트립 설명은 그 전 이야기다.

   구분: /region/[id] = 시장 데이터(숫자), /town/[id] = 동네 생활(이웃 글 · 공개 임장노트).
   [1006] 사람 기록(이웃 글 · 임장노트)과 "이 동네 뉴스"는 **시각적으로 다른 블록**이다 —
   이웃 글은 작성자 머리글자가 앞에 오는 이야기 카드(.story-*), 뉴스는 한지 면 스트립
   (.news-strip, 출처·시각)으로 뉴스룸을 가리킨다. 이웃 글 상세는 /town/story/[id].
   generateStaticParams + dynamicParams=false — 카탈로그 62곳만 존재한다
   (임의 문자열은 빌드 매니페스트 밖이라 미들웨어 전에 정적 404 — soft-404 없음).
   ============================================================ */

/* [1007] 600초 → 6시간. 62개 동네 홈(HTML ~185KB)이 하루 198회 크롤되며 10분마다 다시
   구워졌다. 이웃 글·공개 노트·뉴스 적재 지점이 invalidateTownFeed/invalidateAfterIngest("news")
   로 62곳을 한 번에 비우므로(revalidatePath("/town/[region]","page")) 시간 TTL 은 안전망이다. */
/* [1010] 6시간 → 7일. 하루 198회 크롤 · 크롤러 재방문 ≈2.2일이라 6시간 눈금은 방문마다
   재렌더와 같았다(62곳 × HTML ~185KB). 내용을 바꾸는 지점은 전부 라우트 단위로 62곳을 한 번에
   비운다 — invalidateTownFeed()(이웃 글·댓글·공감·채택·공개 노트 저장/전환/삭제)와
   invalidateAfterIngest("news")(뉴스 적재·주간 글·지역 소개 글). 시간 TTL 은 안전망이다. */
export const revalidate = 604_800;
export const dynamicParams = false;

export function generateStaticParams(): Array<{ region: string }> {
  return REGION_CATALOG.map((r) => ({ region: r.id }));
}

type Params = { region: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { region: id } = await params;
  const region = findCatalogRegionById(id);
  if (!region) return { title: "동네 없음 | 내집나우" };
  /* [970 · C-25] 접미 없던 제목에 `| 내집나우`(폴백 제목과 동일 접미) */
  /* [1044] 제목·설명에서 뉴스를 뺐다 — 이 화면은 더 이상 기사를 싣지 않는다(없는 것을 제목에 적지 않는다) */
  const title = `${region.name} 동네 홈 · 이웃 글 · 시장 요약 | 내집나우`;
  /* [1082] 설명문 — 130쪽이 같은 40자 틀이었다. 스냅샷(본문과 같은 조회 · 따뜻한 캐시)의 값이 있으면 지역의 수로 시작한다 */
  const snap = await getRegionSnapshot(id).catch(() => null);
  const description = townMetaDescription(region.name, snap);
  return {
    title,
    description,
    alternates: seoAlternates(`/town/${id}`),
    openGraph: { ...OG_SITE, url: ogUrl(`/town/${id}`) /* [1250] */, title, description, type: "website", images: DEFAULT_OG_IMAGES },
  };
}

/** 글이 이 지역 것인가 — city/district/tags/제목의 정규화 키 포함 매칭 */
function postMatchesRegion(p: Post, nameKey: string): boolean {
  if (!nameKey) return false;
  const fields = [p.city, p.district, ...(p.tags ?? [])];
  for (const f of fields) {
    const k = normalizeRegionKey((f ?? "").trim());
    if (k && (k === nameKey || k.includes(nameKey) || nameKey.includes(k))) return true;
  }
  return normalizeRegionKey(p.title).includes(nameKey);
}

function noteMatchesRegion(n: InspectionNote, nameKey: string): boolean {
  const k = normalizeRegionKey(n.region ?? "");
  return Boolean(k && (k.includes(nameKey) || nameKey.includes(k)));
}

/** [967 · 32] 지역 홈 카드의 상대시각 — 시간 단위("방금"·N시간 전·N일 전(30일)·UTC "08.19").
 *  분 표기가 없고 "방금" 인 기존 얼굴을 그대로 옵션으로 넘긴다. 본체는 lib/format/relative-time.ts */
function relTime(iso: string): string {
  return relativeTimeLabel(iso, Date.now(), { unit: "hour", justNow: "방금", maxDays: 30, fallback: "md-utc" });
}

export default async function TownRegionHomePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { region: id } = await params;
  const region = findCatalogRegionById(id);
  if (!region) notFound();
  const nameKey = normalizeRegionKey(region.name);

  /* 실패는 섹션 단위로 접는다 — 동네 홈이 한 소스 장애로 통째로 죽지 않게 */
  /* [1015] listPublicNoteCards → listPublicNotes: 노트 행의 썸네일(noteCoverUrl — metadata.cover·photos 를 읽는다)을
     그리려면 카드 전용 컬럼만으로는 부족하다(브리프 규칙 H). 공개 노트는 34편 남짓이고 이 화면은 7일 ISR 이라
     무게는 감당된다(프로필 /u/[handle] 과 같은 호출). */
  /* [1038 · 11·18] 16주 매매지수(스파크라인) · 같은 시·도 지역 스냅샷(인근 비교 막대) — 실패하면 그 조각만 뺀다 */
  /* [1253 · 5] 빌드 중에는 다섯 조회를 30초(BUILD_DEADLINE_MS)에 끊는다 — 늦은 칸만 접고 굽는다(62곳 중 한 곳이 120초 빌드 상한을
     넘겨 배포가 실패했다). 런타임은 상한 없음(deadline null). 접힌 칸이 있는 판은 빌드·런타임 모두 수명을 2분으로 —
     7일 동안 빈 칸으로 얼지 않고 다음 방문이 뒤에서 완성본으로 다시 굽는다. */
  const deadline = buildDeadlineAt();
  const [postsR, notesR, snapR, seriesR, allSnapR] = await Promise.allSettled([
    withBuildDeadline(readTownPosts(), deadline),
    withBuildDeadline(listPublicNotes(100), deadline),
    withBuildDeadline(getRegionSnapshot(id), deadline),
    withBuildDeadline(getRegionSeries(id, "sale_index", "weekly", 16), deadline),
    withBuildDeadline(getAllRegionSnapshots(), deadline),
  ]);
  if (postsR.status === "rejected") logger.error(`[town/${id}] 글 조회 실패`, postsR.reason);
  if (notesR.status === "rejected") logger.error(`[town/${id}] 노트 조회 실패`, notesR.reason);
  if (snapR.status === "rejected") logger.error(`[town/${id}] 시세 조회 실패`, snapR.reason);
  if ([postsR, notesR, snapR, seriesR, allSnapR].some((r) => r.status === "rejected")) {
    await shortenFallbackPageLife(`/town/${id}`);
  }

  const allPosts: Post[] = postsR.status === "fulfilled" ? postsR.value : [];
  const regionPosts = allPosts.filter((p) => postMatchesRegion(p, nameKey));
  /* 이웃 글 = 사람이 쓴 글(자동수집 제외) · link_only 는 목록에 싣지 않는다 */
  const communityPosts = regionPosts
    .filter((p) => isStoryPost(p) && p.visibility !== "link_only")
    .slice(0, 8);
  /* [1023 · 동네 ①] 지역 일치 노트 전량(읽어 온 100편 안에서)을 먼저 들고, 목록은 6편만 그린다.
     머리 캡션의 N 은 전량 쪽 — 목록 6편을 "N편" 이라 부르면 실제보다 적게 말한다. */
  const regionNotes: InspectionNote[] =
    notesR.status === "fulfilled" ? notesR.value.filter((n) => noteMatchesRegion(n, nameKey)) : [];
  const notes: InspectionNote[] = regionNotes.slice(0, 6);
  /* 최근 3건 — listPublicNotes 는 최신순이므로 앞 3편 */
  const snapshot: RegionMarketSnapshot | null =
    snapR.status === "fulfilled" ? snapR.value : null;
  const spark: number[] = seriesR.status === "fulfilled" ? seriesR.value.map((r) => r.value) : [];
  const sparkDelta = spark.length >= 2 ? ((spark[spark.length - 1] - spark[0]) / spark[0]) * 100 : null;
  /* [1038 · 18] 인근 지역 평균 매매가 — 같은 시·도 카탈로그 지역 중 값 있는 곳 상위 5(자기 지역 포함) */
  const allSnaps = allSnapR.status === "fulfilled" ? allSnapR.value : null;
  const ownCityForBars = cityOfRegion(id);
  const nearby = allSnaps
    ? groupRegionsByCity(undefined, null)
        .find((g) => g.city === ownCityForBars)
        ?.items.map((r) => ({ id: r.id, name: r.name, avg: allSnaps.get(r.id)?.avgSale ?? 0 }))
        .filter((r) => r.avg > 0)
        .sort((a, b) => b.avg - a.avg) ?? []
    : [];
  const nearbyTop = (() => {
    if (nearby.length === 0) return [];
    const idx = nearby.findIndex((r) => r.id === id);
    if (idx < 0) return nearby.slice(0, 5);
    const start = Math.max(0, Math.min(idx - 2, nearby.length - 5));
    return nearby.slice(start, start + 5);
  })();
  const nearbyMax = nearbyTop.reduce((m, r) => Math.max(m, r.avg), 0);
  const postsFailed = postsR.status === "rejected";
  /* [1078] 이웃 글 0건(실패 아님) — 빈 블록을 공개 임장노트 아래로 */
  const storiesEmpty = !postsFailed && communityPosts.length === 0;
  /* [1248] 신고가 카드용 실거래 표기("강남구" → "서울 강남구") — 상위 시처럼 후보가 여럿이면(구 여럿) 고르지 않는다 */
  const dealNames = marketRegionNameCandidates(id, region.name);
  const dealRegion = dealNames.length === 1 ? dealNames[0] : dealNames.length === 2 ? dealNames[1] : null;
  /* [970 · C-17] "다른 동네" 접기에서 기본으로 펼칠 시·도 = 지금 보는 동네의 시·도 */
  const ownCity = cityOfRegion(id);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript([
            breadcrumbJsonLd([
              { name: "홈", url: "/" },
              { name: "동네이야기", url: "/town" },
              { name: `${region.name} 동네 홈`, url: `/town/${id}` },
            ]),
          ]),
        }}
      />

      {/* 헤더 — 동네 이름 + 행동 */}
      {/* [1022 · 정렬·글씨·테마] 브레드크럼 + h1 → 공용 PageHead(아이콘 칩 40 · h1 · 사실 한 줄 | 버튼 둘). 브레드크럼은 sub 자리의 링크로. */}
      <PageHead
        icon="pin"
        title={`${region.name} 동네 홈`}
        sub={
          <>
            <Link href="/town" className="inline-flex min-h-[24px] items-center text-text-2 no-underline hover:underline">
              동네이야기
            </Link>
            {" › 동네 홈"}
            {/* [1213 간결] 구성 나열("이웃 글 · 시세 · 공개 임장노트")은 걷었다 — 바로 아래 탭 줄이 말한다 */}
            {/* [1101] 원룸·오피스텔 월세 링크는 아래 지역 탭 줄의 "전월세" 가 맡는다(수도권만 · 같은 판정 isSudogwonRegion) */}
          </>
        }
        subOnPhone
        className="mb-4 max-md:mb-3"
        /* [1023 · 동네 ①] 이 동네 공개 임장노트 N. 0편이면 캡션을 그리지 않는다(PageHead 규칙).
           [1101 · 같은 사실 한 번] "최근 3건(제목 링크)" 은 뺐다 — 바로 아래 "공개 임장노트" 목록의 앞 세 편과 같은 노트였다(폰에서 세 줄). */
        facts={
          regionNotes.length > 0 ? (
            <span>
              이 동네 공개 임장노트 <b className="t-num text-ink">{regionNotes.length}</b>
            </span>
          ) : undefined
        }
        actions={
          <>
            <KeywordAlertButton scope="news" query={region.name} label={`${region.name} 새 소식`} />
            <Link
              href={`/town/write?region=${encodeURIComponent(region.name)}`}
              className="btn-primary btn-md rounded-xl no-underline"
            >
              이 동네 이야기 쓰기
            </Link>
          </>
        }
      />

      {/* [1101 · 지역 화면 한 벌] 지역 탭 줄 — 개요 · 실거래 구간 · 전월세 · 시장 온도 · 동네(여기) · 월간 리포트 */}
      <RegionTabs id={id} current="town" className="-mt-1 mb-4 max-md:mb-3" />

      {/* 시세 요약 스트립 — /region 페이지의 축약판 + 상호 링크.
          [1038 · 11] 글줄 → 타일 3개(평균 매매가 · 전세가율 · 거래) + 16주 지수 스파크라인 */}
      {snapshot && (
        <Link
          href={`/region/${id}`}
          className="rise-in-1 card tile mb-5 flex flex-wrap items-stretch gap-2 px-3 py-3 no-underline max-md:mb-3 max-md:px-2.5 max-md:py-2.5"
        >
          {snapshot.avgSale && snapshot.avgSale > 0 && (
            <div className="min-w-[120px] flex-1 rounded-lg bg-bg px-3 py-2.5">
              {/* [1249 · 디자인 16] 소유자 승인 — 좁은 칸에서 이름 · 보조 글이 세 줄로 접혀 칸 높이가 들쭉날쭉했다. 칸마다 이름 한 줄 · 값 · 보조 한 줄 */}
              <div className="truncate t-caption text-text-3">평균 매매가</div>
              <div className="t-section t-num text-ink">{formatKrwShort(snapshot.avgSale)}</div>
              {typeof snapshot.saleChangeMonthly === "number" && Number.isFinite(snapshot.saleChangeMonthly) && (
                <div
                  className={`truncate t-caption t-num ${snapshot.saleChangeMonthly > 0 ? "text-up" : snapshot.saleChangeMonthly < 0 ? "text-down" : "text-text-3"}`}
                  title="매매지수 전월 대비"
                >
                  전월 {snapshot.saleChangeMonthly > 0 ? "▲" : snapshot.saleChangeMonthly < 0 ? "▼" : ""}
                  {Math.abs(snapshot.saleChangeMonthly).toFixed(1)}%
                </div>
              )}
            </div>
          )}
          {snapshot.jeonseRatio !== undefined && Number.isFinite(snapshot.jeonseRatio) && (
            <div className="min-w-[110px] flex-1 rounded-lg bg-bg px-3 py-2.5">
              <div className="truncate t-caption text-text-3">전세가율</div>
              <div className="t-section t-num text-ink">{snapshot.jeonseRatio.toFixed(1)}%</div>
            </div>
          )}
          {typeof snapshot.tradeCount === "number" && snapshot.tradeCount > 0 && (
            <div className="min-w-[100px] flex-1 rounded-lg bg-bg px-3 py-2.5">
              {/* [1084] 출처·기준월 — 같은 달을 지역 상세는 국토부 신고(집계 중 80건), 여기는 부동산원 거래 현황(180건)으로 적어
                  숫자가 서로 틀린 것처럼 보였다(운영 실측). 원천이 다르다는 사실을 칸에 적는다 */}
              <div className="truncate t-caption text-text-3">거래</div>
              <div className="t-section t-num text-ink">{snapshot.tradeCount.toLocaleString("ko-KR")}건</div>
              {/* [1249 · 디자인 16] 기준월 · 원천은 값 아래 한 줄(이름 칸이 "거래 · 10월 · / 부동산원" 두 줄로 접혔다) */}
              <div className="truncate t-caption text-text-3">
                {/^\d{6}$/.test(snapshot.period) ? `${Number(snapshot.period.slice(4, 6))}월 · ` : ""}
                {snapshot.source === "reb" ? "부동산원" : snapshot.source === "kb" ? "KB" : snapshot.source === "kosis" ? "통계청" : "수집 자료"}
              </div>
            </div>
          )}
          {spark.length >= 4 && (
            <div className={`min-w-[150px] flex-1 rounded-lg bg-bg px-3 py-2.5 ${sparkDelta != null && sparkDelta < 0 ? "text-down" : "text-up"}`}>
              <div className="t-caption text-text-3">{spark.length}주 매매지수</div>
              <Spark values={spark} width={150} height={34} smooth className="mt-1 block w-full" />
            </div>
          )}
          <span className="flex shrink-0 items-center px-2 t-body font-bold text-primary">시장 데이터 →</span>
        </Link>
      )}

      {/* [1038 · 18] 인근 지역 평균 매매가 — 같은 시·도 지역 5곳 막대(자기 지역 파랑) */}
      {nearbyTop.length >= 2 && (
        <section aria-label="인근 지역 평균 매매가" className="rise-in-1 card mb-5 px-4 py-3.5 max-md:mb-3 max-md:px-3.5">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="t-section text-ink">인근 지역 평균 매매가</h2>
          </div>
          <div className="flex flex-col gap-1.5">
            {nearbyTop.map((r) => (
              <Link key={r.id} href={`/town/${r.id}`} className="flex items-center gap-2 no-underline">
                <span className={`w-20 shrink-0 truncate t-sub ${r.id === id ? "font-bold text-ink" : "text-text-2"}`}>{r.name}</span>
                <div className="relative h-2.5 flex-1 rounded bg-bg">
                  <div className={`absolute left-0 h-2.5 rounded ${r.id === id ? "bg-primary" : "bg-primary opacity-35"}`} style={{ width: `${Math.max(3, Math.round((r.avg / nearbyMax) * 100))}%` }} />
                </div>
                <b className={`w-16 shrink-0 text-right t-sub t-num ${r.id === id ? "text-primary" : "text-ink"}`}>{formatKrwShort(r.avg)}</b>
              </Link>
            ))}
          </div>
          <Fineprint>월간 평균 매매가 · 같은 시·도 안 지역 · 값 있는 곳만</Fineprint>
        </section>
      )}

      {/* [1044] 2단(이웃 글 | 이 동네 뉴스) → 이웃 글 한 단. 뉴스 칸이 빠져 격자가 필요 없다 */}
      {/* [1078] 이웃 글이 0건이면 빈 카드가 공개 임장노트(내용 있음)보다 위에 섰다(운영 실측) → 빈 블록은 아래로(order) · 한 줄로 */}
      <div className="flex flex-col">
      <div className={storiesEmpty ? "order-2 mt-6 max-md:mt-3" : ""}>
        {/* 이웃 글 — 사람의 기록. 이야기 카드 규칙(.story-*): 작성자가 먼저, 그다음 제목·댓글·사진
            [1015] 제목 옆 "사람의 기록"·"뉴스룸" 부연 라벨을 걷었다(소유자 지시 4 · 브리프 규칙 C). 행 목록은
            리퀴드 판 hanji(사람이 쓴 글). 행 메타는 당근 동네 글 카드 순서(작성자 · N시간 전 · 공감 · 댓글 · 사진). */}
        <section className="rise-in-1" aria-labelledby="region-stories-title">
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 id="region-stories-title" className="t-section text-ink">
              이웃 글
            </h2>
            {/* [1044] ?kind=post 를 뗐다 — 1043 부터 피드는 이웃 글뿐이라 유형 필터가 없다 */}
            <Link href="/town" className="inline-block py-[5px] t-sub font-bold text-primary">
              이야기 피드 ›
            </Link>
          </div>
          {postsFailed ? (
            <div className="card rounded-2xl px-5 py-6 t-body text-text-2 max-md:px-3.5 max-md:py-4">
이웃 글 불러오기 실패 · 잠시 후 다시
            </div>
          ) : communityPosts.length === 0 ? (
            /* [1006] 0건은 0건이라고 — 지어낸 글 없음 · [1078] 큰 빈 카드 → 한 줄(글 + 링크) */
            <>
              <div className="card flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 max-md:px-3.5">
                <p className="m-0 t-body text-text-2">{region.name} 이웃 글 없음</p>
                <Link
                  href={`/town/write?region=${encodeURIComponent(region.name)}`}
                  className="tap-line t-sub font-bold text-primary no-underline"
                >
                  첫 이야기 쓰기 ›
                </Link>
              </div>
              {/* [1248 · 빈 동네] 이웃 글이 0건이면 이 동네 신고가 · 최근 실거래 카드(오늘의 실거래와 같은 카드 · 화면 밖 API)를
                  그 아래에 둔다 — 빈 줄 하나만 남기지 않는다. 뉴스는 싣지 않는다(뉴스는 동네와 따로 · 1044). 카드가 없으면 칸째 없음 */}
              {dealRegion && (
                <RegionDealCards region={dealRegion} title={`${region.name} 최근 신고가 · 실거래`} className="mt-3" />
              )}
            </>
          ) : (
            <div>
              <ul className="lq-panel flex flex-col" data-tone="hanji">
                {communityPosts.map((p) => {
                  const author = p.authorLabel?.trim() || "이웃";
                  const photoCount = postAttachments(p).length;
                  return (
                    <li key={p.id} className="border-b last:border-0">
                      <Link
                        href={`/town/story/${p.id}`}
                        className="flex items-center gap-3 py-3 no-underline transition-colors"
                      >
                        <span className="story-avatar" aria-hidden="true">
                          {author.slice(0, 1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate t-body font-bold text-ink">{p.title}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 t-sub text-text-3">
                            <span className="font-bold text-text-2">{author}</span>
                            <span>{relTime(p.createdAt)}</span>
                            {p.likeCount > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Icon name="heart" size={11} />
                                공감 {p.likeCount}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Icon name="messages-square" size={11} />
                              댓글 {p.commentCount}
                            </span>
                            {photoCount > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Icon name="camera" size={11} />
                                사진 {photoCount}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 t-body font-bold text-text-3">›</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

      </div>

      {/* 공개 임장노트
          [1015] 카드 왼쪽에 44px 정사각 썸네일(noteCoverUrl — 템플릿/첫 사진, 없으면 단색 칸)을 붙였다(브리프 규칙 H).
          정사각 자리라 wide 판은 필요 없다. "Lab 데이터"·"직접방문" 배지는 걷고 작성자 이름을 메타 줄에 둔다(규칙 C). */}
      <section className={`rise-in-3 ${storiesEmpty ? "order-1" : "mt-6 max-md:mt-3"}`}>
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="t-section text-ink">
            {region.name} 공개 임장노트{" "}
            {/* [1023 · 동네 ①] 머리 캡션과 같은 수(지역 일치 전량) — 목록 6편과 다른 수를 두 번 말하지 않는다 */}
            {regionNotes.length > 0 && (
              <span className="t-sub font-medium text-text-3">{regionNotes.length}편</span>
            )}
          </h2>
          <Link href="/notes" className="inline-block py-[5px] t-sub font-bold text-primary">
            임장노트 홈 ›
          </Link>
        </div>
        {notes.length === 0 ? (
          <div className="card flex flex-col items-start gap-2 rounded-2xl px-5 py-6 max-md:px-3.5 max-md:py-4">
            {/* [970 · C-20] 해요체 통일 · [1015] 한 줄로 */}
            <p className="t-body text-text-2">{region.name} 공개 임장노트 없음</p>
            <Link
              href={`/notes/new?region=${encodeURIComponent(region.name)}`}
              className="btn-soft rounded-lg px-3.5 py-2 t-sub font-bold"
            >
              {region.name} 임장노트 쓰기 ›
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
            {notes.map((n) => {
              const cover = noteCoverUrl(n);
              return (
                <Link
                  key={n.id}
                  href={`/notes/${n.id}`}
                  className="card tile flex items-start gap-3 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3"
                >
                  <span
                    className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg"
                    style={{ background: seedGradient(n.region || n.id) }}
                    aria-hidden="true"
                  >
                    {/* [1253 · G4] 44px 칸에 원본(Lab 노트는 1080×1350 카드 PNG · 장당 0.2~1MB — [1253 · 18] 검색 실측)을 그대로 받던 것 —
                        /_next/image 변환 후보(sizes 44px → 48·96·256w)만. 다 죽으면 아무것도 안 그려 칸의 단색 바탕이 남는다 */}
                    {cover && <CoverImage src={cover} sizes="44px" imgClassName="block h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate t-body font-bold text-ink">{n.title}</span>
                    <span className="mt-0.5 flex items-center gap-2 t-sub text-text-3">
                      {n.aptName && <span className="truncate">{n.aptName}</span>}
                      <span className="shrink-0">{maskNoteAuthor(n.authorLabel, n.authorEmail)}</span>
                    </span>
                    {/* [1030 · 2차] `block` 이 line-clamp 의 display:-webkit-box 를 덮어 두 줄 자르기가 안 됐다(본문 10여 줄이 그대로 — 운영 실측) */}
                    {n.summary && (
                      <span className="mt-1 line-clamp-2 t-sub text-text-2">{n.summary}</span>
                    )}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
      </div>

      {/* 다른 동네 + 지도 — [970 · C-17] 예전엔 카탈로그 앞 16곳(서울 위주)만 보였다.
          시·도별 <details> 로 전량을 접어 두고, 지금 보는 동네의 시·도만 기본 펼침. */}
      <section className="rise-in-4 mt-8 max-md:mt-4" aria-labelledby="other-towns-title">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
          <h2 id="other-towns-title" className="t-body font-bold text-ink">
            다른 동네 홈
          </h2>
          <Link
            href={`/map?region=${encodeURIComponent(region.name)}`}
            className="inline-block py-[5px] t-sub font-bold text-primary"
          >
            지도에서 {region.name} 보기 ›
          </Link>
        </div>
        {/* [1120 · 5개 넘으면 필터] 시·도 접힘 9개 + 펼친 시·도 칩 벽(서울 25칸) → "다른 동네 고르기" 접힘 하나 — 판 안에 시·도별 링크 전량(크롤 경로 그대로) · 지금 시·도가 맨 앞 */}
        <details className="group relative">
          <summary className="press flex min-h-10 w-fit cursor-pointer list-none items-center gap-1 rounded-lg border border-line bg-surface px-3 t-sub font-bold text-text-2">
            다른 동네 고르기 · {ownCity ?? "전국"} 먼저
            <span aria-hidden="true" className="text-text-3 transition-transform group-open:rotate-180">
              {/* dead-control-ok: summary 가 눌리는 자리 — 꺾쇠는 열림 표시 */}⌄
            </span>
          </summary>
          <div className="card mt-1 flex max-h-[60vh] flex-col gap-3 overflow-y-auto rounded-xl p-3">
            {[...groupRegionsByCity(REGION_CATALOG, id)]
              .sort((x, y) => (x.city === ownCity ? -1 : y.city === ownCity ? 1 : 0))
              .map((g) => (
                <div key={g.key}>
                  <p className="m-0 mb-1 px-1 t-caption font-bold text-text-3">
                    {g.city} · {g.items.length}곳
                  </p>
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
                    {g.items.map((r) => (
                      <Link
                        key={r.id}
                        href={`/town/${r.id}`}
                        aria-current={r.id === id ? "page" : undefined}
                        className={`flex min-h-10 items-center justify-center rounded-lg px-2 text-center t-sub font-bold no-underline ${
                          r.id === id ? "bg-primary-soft text-primary" : "text-text-2 hover:bg-bg"
                        }`}
                      >
                        {r.name}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </details>
      </section>

      {/* [1015] 광고 — 페이지 끝 1곳(브리프 규칙 G: 첫 화면 밖). 이 화면에 광고 자리가 없었다.
          ISR 7일 페이지라 plan={null} + AdFreeGate(클라이언트)가 유료 플랜을 가린다. */}
      <AdZone placement="page_bottom" seed={0} plan={null} className="mt-6 max-md:mt-4" />
    </>
  );
}
