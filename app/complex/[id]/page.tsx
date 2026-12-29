/* [1026c · 번들] 방문 기록기(RecentComplexRecorder)·거리뷰 버튼(RoadviewButtonLazy)만 첫 로드에서 가볍게 — 배포 빌드 479/480KB 여유. */
/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import { ComplexAiVerdictsLazy } from "./ComplexAiVerdictsLazy";
import { RegionExpertPromo } from "@/app/components/experts/ExpertPromo";
import { cache } from "react";
import { loanRegionFromRegionName } from "@/lib/finance/loan-rules";
import { logger } from "@/lib/log";
import {
  createTimeoutBreaker,
  recordSuccess,
  recordTimeout,
  shouldSkipRetry,
} from "@/lib/db/timeout-breaker";
import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import {
  getComplexBaseById,
  getComplexBaseFromSharedTrades,
  skeletonComplexRowFromId,
  encodeComplexId,
  enrichComplexRow,
  getTransactionHistoryWithBands,
  getComplexPosts,
  getComplexDeals,
  getComplexDealMarks,
  applyDealMarks,
  listComplexesInDistrict,
  listComplexesInDong,
  COMPLEX_DEALS_ROW_CAP,
  type AreaBandRow,
  type ComplexRow,
  type ComplexTransactionRow,
  type ComplexTransactionRowWithBands,
} from "@/lib/complex/complex-store";
/* [1009 · C] 첫 화면 대표 실거래가(AI 분석과 같은 규칙)·평형별 추이·최근 실거래 목록 — 순수 계산 */
import {
  baseSince,
  hubHeadline,
  recentDealTuples,
  type HubDeal,
  type HubHeadline,
} from "@/lib/complex/hub-price";
import { changeLabel } from "@/lib/format/delta";
import { hubFaqPriceAnswer, hubMetaPrice } from "@/lib/complex/hub-meta";
/* [1009 · C 리뷰] 월별 줄 등락의 기준 달(전월/빈 달 다음은 그 달) — 요약 탭 미리보기 줄은 서버에서 센다 */
import { monthDeltaView, ymRangeShort, type MonthDeltaView } from "@/lib/complex/month-delta";
import { formatEokMan } from "@/lib/format/eok-man";
import { buildSummaryTiles } from "@/lib/complex/summary-tiles";
/* [1024 · 단지 상세 v2] 네이비 히어로(HubPriceHero)·지표 칸·단지 정보 목록(ComplexInfoGrid)을 걷고 시안(mock1024/complex-d)의
   흰 머리(PageHead) → 개요 스트립 8칸 → 타입 탭·매매|전세|월세·기간 칩·추이 그래프 → 최근 실거래 표 → 전세가율·갭 → 관리비 →
   학교·지하철 → 임장노트 → 인근 단지 순으로 바꿨다. 대표가(hubHeadline)는 제목·공유 카드·JSON-LD·FAQ 에 그대로 쓴다. */
import type { ComplexInfoFacts } from "./ComplexInfoGrid";
import { ExplainLazy as Explain } from "./ExplainLazy";
import { PageHead } from "../../components/PageHead";
import { ComplexOverviewStrip, overviewCompactCells } from "./ComplexOverviewStrip";
import { askingSummaryLine } from "@/lib/complex/asking-check";
import { TxTrendLazy } from "./TxTrendLazy";
import { RecentDealsTable } from "./RecentDealsTable";
import { JeonseGapCards } from "./JeonseGapCards";
import { MgmtFeeCard } from "./MgmtFeeCard";
import { ComplexRail, type RailStat } from "./ComplexRail";
import { buildTxTrendData, headFactText, recentDealRows, recentMedian } from "./complex-v2-model";
/* [995] 읍면동 파싱·평형 요약·최근 12개월 건수 — 순수 함수(단위테스트 complex-seo-995) */
import {
  parseDong,
  areaBandTitle,
  bandPriceLabel,
  ymShortLabel,
  countDealsInWindow,
  resolveRegionId,
} from "@/lib/complex/dong";
import { kstParts } from "@/lib/format/kst";
import { shortYm } from "@/lib/format/short";
import { floorLabel } from "@/lib/complex/deal-format";
import { areaTypeKey } from "@/lib/market/tx-extremes";
/* [967 · 16] 억/만 표기·전월비·행 변환은 클라이언트 필터(면적대·정렬)와 같은
   구현을 써야 하므로 lib 로 옮겼다 — 이 파일 안의 사본을 지웠다. */
import { ALL_BANDS, formatManwon, toHubTrades, toHubTradeWire, tradeDeltaBases, type HubTradeWire } from "@/lib/complex/hub-trades";
/* [967 · 17] 모바일 하단 액션 바(관심·노트·호가 점검·AI 분석) — 클라이언트, 원래 CTA 가 보이면 숨김.
   [1008 · Q] 본체는 처음 스크롤할 때 받는다(MobileActionBarLazy — 번들 상쇄) */
import { MobileActionBarLazy } from "./MobileActionBarLazy";
import {
  prefetchComplexSections,
  sectionRegionLabel,
  axisRegionName,
  loadAreaBands,
  loadRentHistory,
  loadHubInspectionNotes,
  withSectionBudget,
} from "./section-loaders";
/* [1007 · P2] 전세가율·자료 완성도 — 지도 패널(detail API)과 같은 순수 모듈·같은 규칙 */
import {
  buildComplexFacts,
  type ComplexFacts,
  type ComplexNotesBrief,
  type RentSample,
  type TradeSample,
} from "@/lib/complex/complex-facts";
import { getTradeWindowSamples } from "@/lib/complex/complex-trade-window";
import { ComplexFactsCard } from "./ComplexFactsCard";
import {
  ComplexHubTabs,
  WatchlistButton,
  WatchAlertHint,
  type HubTrade,
  type HubNote,
  type HubListing,
} from "./hub-client";
/* [968 · 4] 차트는 서버가 그려 탭 컴포넌트에 엘리먼트로 넘긴다.
   [1009 · C] 서버 SVG → 평형별 ScrubLine(따로 받는 청크 PriceTrendLazy — 라우트 번들 밖) */
import type { PricePoint } from "./PriceTrendChart";
import { complexCanonicalPath, decodeComplexId } from "@/lib/complex/complex-store";
/* [1089 · 비용] 결과 요약 · 다요인 분석은 사람이 볼 때 따로 받는다(ISR 실효 수명 1시간 → 7일 · 이유는 그 파일 머리 주석) */
import { ComplexInsightPanels } from "./ComplexInsightPanels";
import { Fineprint } from "@/app/components/Fineprint";
import { FooterNote } from "@/app/components/FooterNote";
import { pureIdFromParam, complexHrefFromId, decodeNameIdSafe } from "@/lib/seo/complex-slug";
import { tagComplexPageRegion } from "@/lib/complex/region-tag-cache";
/* [1222 · 6] 부분 렌더 판의 수명을 낮춘다(던지지 않고 그린다 — 이유·Next 15 방식은 그 파일 머리 주석) */
import { shortenComplexPageLife } from "@/lib/complex/degraded-page-life";
import { getCachedCoord } from "@/lib/map/complex-geocode";
import { settle, startDeadline, SIDE_SECTION_BUDGET_MS, type Deadline } from "@/lib/data/section-budget";
import { getMarketFreshnessDateLabel } from "@/lib/newui/freshness";
import { RecentComplexRecorder } from "../../components/RecentComplexRecorder";
import { MarketFreshnessLine } from "../../components/MarketFreshnessLine";
/* [1015 · 규칙 J] Q&A(QaBlock)·퍼가기(EmbedSnippet) 카드는 페이지 맨 끝 "데이터 출처" 접힘(ComplexFactsCard) 안으로 */
import { AdZone } from "@/app/components/ads/AdZone";
import { complexPageIndexable, complexShowsAds } from "@/lib/seo/complex-index-policy";
import type { FaqItem } from "@/lib/seo/jsonld";
/* [968 · 3 · 4] 후기 섹션은 뷰포트 근처에서 청크·데이터를 함께 받는 래퍼로 */
import { ComplexReviewsLazy } from "./ComplexReviewsLazy";
/* [1057 · B8] 단지 토론 — 같은 지연 래퍼 방식(판 코드는 라우트 번들 밖). 범위 판정은 서버(talkScopeForComplex) */
import { ComplexTalkLazy } from "./ComplexTalkLazy";
import { talkScopeForComplex } from "@/lib/talk/regions";
import { ComplexAreaBands } from "./ComplexAreaBands";
import { RegionRelative } from "./RegionRelative";
import { NearbyExperts } from "./NearbyExperts";
import { ComplexAreaMapLazy } from "./ComplexAreaMapLazy";
import { ComplexRentSection } from "./ComplexRentSection";
/* [1213 간결 · 36] 학교 · 역 · 정비사업(NearbyRedevelopment) · 입주 예정(UpcomingSupply) = "주변" 한 칸 */
import { ComplexAround } from "./ComplexAround";
import { dongPath } from "@/lib/dong/format";
import { loadComplexPairLinks } from "@/lib/dong/landing";
import { complexHrefFromNames } from "@/lib/seo/complex-slug";
import { map3dPath, map3dSupported } from "@/lib/map3d/geo";
import { ComplexReadMore } from "./ComplexReadMore";
import { ShareLinkButton } from "@/app/components/ShareLinkButton";
import { ComplexRecordsSection } from "./ComplexRecordsSection";
import { ComplexRelatedNews } from "./ComplexRelatedNews";
import { ComplexNearby } from "./ComplexNearby";
/* [1008 · Q] 브리핑 본체는 누를 때 받는다(번들 상쇄) · 호가 점검 펼침 버튼 */
import { AskingCheckToggle } from "./AskingCheckToggle";
import { SEOUL_BROWSE_REGIONS, buildComplexTxSlug } from "@/lib/market/complex-transactions";
import {
  complexResidenceJsonLd,
  breadcrumbJsonLd,
  jsonLdScript,
  webPageJsonLd,
  complexEntityId,
} from "@/lib/seo/jsonld";
/* [1006 · E] 인용 가능한 요약(GEO) — 순수 함수, 실거래 최신월이 있을 때만 문단을 만든다 */
import {
  buildComplexCitableSummary,
  freshnessLabelToIsoDate,
  AI_SUMMARY_SELECTOR,
} from "@/lib/seo/citable-summary";
import { seoAlternates } from "@/lib/seo/alternates";
import { ComplexDealBadges } from "./ComplexDealBadges";
import { RegionDealCardsLazy } from "./RegionDealCardsLazy";
import { DealRowListSkeleton, RegionDealCardsShell } from "@/app/components/deals/RegionDealCardsShell";
/* [1218 · 26] 거리뷰 단추는 위치 지도 카드(ComplexAreaMap · 따로 받는 청크) "크게 보기" 옆으로 — 머리 "더보기"를 걷었다 */
import {
  listApprovedListings,
  LISTING_TYPE_LABEL,
  type PublicListing,
} from "@/lib/listings/store-db";
import { GuestWatchGateLazy as GuestWatchGate } from "@/app/components/GuestWatchGateLazy";
import { WatchAlertCtaLazy as WatchAlertCta } from "@/app/components/WatchAlertCtaLazy"; /* [1253 · E44 · 예산] 본체는 붙은 뒤에 */
import { ComplexViewBeacon } from "@/app/components/ComplexViewBeacon";

/* [1213 간결] 요약 글 끝의 기준 · 고지 한 줄 — 두 갈래(대표가 · 월평균 폴백)가 같은 글을 쓴다(한 곳에서만 적는다) */
const SUMMARY_BASIS = "국토교통부 실거래·공공데이터 기준 · 투자 권유 아님 · 현장 확인 후 판단";

/* [1055] 한국 연도(준공 연차 셈) */
function kstYear(): number {
  return kstParts(Date.now())?.year ?? new Date().getUTCFullYear();
}

/* ============================================================
   단지 허브 (연동 중심축 화면, SEO 핵심 랜딩 겸용)
   실데이터: market_transactions(국토부 실거래) → getComplexById·getTransactionHistory
   + posts(getComplexPosts). 존재하지 않는 단지 → notFound() (사실 우선: 목업 금지).
   (#150 — 이전 주석은 complexes·complex_transactions 를 가리켰으나 두 테이블은
    운영 DB에 없다. 단지·시세 모두 market_transactions 에서 파생된다.)
   비로그인 열람 허용 — index 대상.
   ============================================================ */

/* ── 캐시(운영 P0) ────────────────────────────────────────────────────────
   이 페이지는 searchParams·쿠키·세션을 쓰지 않는다. 주소 하나에 HTML 한 벌이다.

   2026-07-28 사고: `revalidate` 만 적어 두면 ISR 이 되는 줄 알았는데 아니었다.
   동적 세그먼트(`[id]`)에 generateStaticParams 가 없으면 Next 는 이 라우트를
   "요청마다 서버 렌더"로 분류한다. 그러면 응답에 Next 가 직접
   `private, no-cache, no-store` 를 실어 보내고, 미들웨어가 앞서 붙여 둔 공유
   캐시 헤더는 그 값에 덮인다. 빌드 산출물로도 확인된다 —
   .next/prerender-manifest.json 의 dynamicRoutes 에 이 라우트가 없었다.
   사이트맵에 실린 25,310개 단지 주소가 크롤될 때마다 CDN 을 건너뛰고 함수를
   불렀고, Vercel 무료 티어 함수 호출 100만 회가 그렇게 소진됐다.

   빈 배열을 돌려주는 generateStaticParams 가 그 분류를 바꾼다. 빌드 때는 아무
   경로도 미리 만들지 않고(프리렌더 예산은 그대로), 첫 요청에 한 벌 렌더해서
   ISR 캐시에 넣은 뒤 revalidate 창 동안 CDN 이 그걸 재사용한다.

   재검증 창을 2분에서 1시간으로 넓힌 이유: 함수 호출 수를 정하는 눈금이
   바로 이 값이다. 시세 원본은 국토부 실거래라 하루 단위로 들어오지만 이 화면엔
   임장노트·Q&A·매물처럼 사람이 실시간으로 쓰는 것도 같이 있어서 하루를 통째로
   묵히지는 않는다. 1시간이면 그 손해는 감당할 만하고, 크롤러가 같은 주소를
   하루에 몇 번씩 긁어도 오리진 렌더는 시간당 한 번으로 접힌다.
   lib/http/cache-policy.ts 의 같은 경로 규칙도 3600 으로 맞춰 뒀다.
   ──────────────────────────────────────────────────────────────────────── */
/* [A003·B001 1단계 2026-08-31] 1시간 → 6시간.
   실거래는 하루 1번 적재된다(etl.yml molit 매일). 그런데 이 페이지 26,229개가
   1시간마다 만료되니, 크롤러가 훑을 때마다 무거운 재렌더(7갈래 조회)가 돌았고
   그 동시 재렌더가 DB 를 밀어 "단지 정보 조회 시간 초과" 611건/7일을 만들었다.
   6시간이면 재렌더 빈도가 1/6 — 커뮤니티 섹션(단지 이야기·Q&A)의 반영 지연
   상한도 6시간이라 실사용 피해가 없다. */
/* [1010] 6시간 → 7일. 위 판단의 전제("시간이 신선도를 맡는다")를 바꾼다.
   실측(2026-09-20~22 Vercel 청구 2일치): 이 라우트 하루 11,523 렌더 vs 사람 방문 30일 27회.
   크롤러 재방문 간격이 ≈2.2일인데 TTL 이 6시간이라, 크롤러가 올 때마다 거의 100% 재렌더가
   돌았다(운영 샘플 4/4 x-vercel-cache: REVALIDATED). 재렌더 1회 = ISR Write + Fluid CPU +
   Fast Origin Transfer(HTML gz ≈35KB) — 청구서의 절반이 여기서 나왔다.

   TTL 을 재방문 간격보다 훨씬 길게 잡는 대신, **이 화면의 내용을 바꾸는 쓰기 지점에서
   그 단지만 즉시 비운다.** 그래서 신선도는 오히려 좋아진다(옛날엔 최대 6시간 지연):
     · 단지 이야기 글·수정·삭제·댓글·공감 → app/api/community/posts/** (invalidateComplexById)
     · 공개 임장노트 저장·공개 전환·수정·삭제 → app/api/inspection/notes/**
     · 매물 승인·반려·수정·삭제·거래완료 → app/api/listings/** · app/api/admin/listings
     · 실거래 적재 → app/api/cron/molit-transactions-ingest (그 실행이 실제로 적재한 단지만)
   거주민 후기는 클라이언트가 /api/complex-reviews 로 직접 받으므로 ISR HTML 과 무관하다.
   비우는 경로 표기는 lib/complex/complex-invalidate.ts 주석 참고(정규 주소는 슬러그가 붙는다). */
export const revalidate = 2_592_000;
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;

/* 빈 배열 = "빌드 때 미리 만들 경로는 없다". dynamicParams 기본값(true)이라
   실제 요청이 오면 그때 만들어 캐시한다. 지우면 다시 완전 동적 SSR 로 돌아가고
   위 사고가 그대로 재현되므로, scripts/check-cache-policy.mjs 가 이 라우트가
   prerender-manifest 의 dynamicRoutes 에 있는지 매 빌드마다 확인한다. */
export function generateStaticParams(): { id: string }[] {
  return [];
}

/**
 * 곁다리 5개 중 몇 개가 실패하면 "무너진 판"으로 보는가.
 * [1222 · 6] 예전엔 이 기준에서 던졌다(오류 화면). 이제는 그리고, 판의 수명만 2분으로 줄인다(loadView · degraded-page-life).
 * 자세한 이유는 loadView() 안의 주석과 /region/[id] 의 같은 이름 상수 참고.
 * (실거래 상세 링크가 질의를 그만두면서 6개 → 5개가 됐다. "거의 다 실패했다"는
 *  뜻을 유지하려고 5/6 이던 기준을 4/5 로 함께 낮춘다.)
 */
const SIDE_FAILURE_ABORT_THRESHOLD = 4;

/* [968 · 1] 곁다리 예산을 둘로 나눈다.
   - 실거래(tx)는 히어로(시세·KPI 6칸·타이틀·OG)의 정체성이다 — 종전 공유 예산(8초)을
     그대로 둔다. 3초로 줄이면 느린 DB 에서 "조회 실패" 히어로가 6시간 캐시에 얼어붙는
     빈도가 늘어난다(base 와 함께 "히어로 파도"를 이룬다).
   - 나머지 넷(이야기·인근·좌표·매물)은 5초(오케스트레이터 조정 — 3초로 두면 DB 가
     3~5초로 느린 저녁 집계 창에서 4/5 실패 → 5xx 가 잦아진다. 5초는 "느리지만 완성본"과
     "빈 껍데기 캐시 방지" 사이의 절충). 넘기면 settle() 이 { ok:false } 로 접고
     toView 가 "노트 ?"·"매물 ?"(조회 실패)로 정직하게 그린다 — 확인: 예전 8초 때와 같은
     경로라 새 폴백 코드는 없다. 이 넷이 렌더를 8초까지 붙들 이유가 없었다.
   - 섹션 컴포넌트 7종(면적대·지역대비·전월세·Q&A·정비사업·입주물량·노트/기사)도 같은
     3초 시계(section-loaders.ts withSectionBudget)를 본다 — 예전엔 상한이 없어 로더
     하나가 읽기 타임아웃(최대 45초)까지 페이지를 붙들 수 있었다.
   왜 Suspense 가 아닌가: 이 라우트는 ISR(generateStaticParams + revalidate) 이고
   Next 15.5 는 정적 생성 렌더에서 스트림의 allReady 를 기다린 뒤 첫 바이트를 낸다
   (next/dist/server/stream-utils/node-web-streams-helper.js continueFizzStream,
   app-render.js generateStaticHTML = supportsDynamicResponse !== true). 경계를 둬도
   ISR 미스의 TTFB 는 그대로이고, 캐시 정책 게이트(check-cache-policy.mjs)가 요구하는
   ISR 분류를 깨지 않는 한 스트리밍은 불가능하다. 그래서 파도 수·상한만 줄인다. */
const SIDE_QUERY_BUDGET_MS = 5_000;
/* [1103] 곁다리 "한 번 더"의 예산 — loadView 의 그 자리 주석. 다시 묻는 넷은 한 줄짜리 인덱스 조회라(1~5ms) 3초는
   "줄 선 연결이 풀리기를 기다리는 시간"이다. 최악의 렌더가 3초 길어지는 대신 5xx(→ 화면 전체 재렌더)를 피한다. */
const SIDE_RETRY_BUDGET_MS = 3_000;

/**
 * generateMetadata 와 본문은 같은 요청 안에서 각자 이 둘을 불렀다 — 즉 렌더
 * 한 번에 똑같은 쿼리가 두 번씩, 합쳐서 두 왕복이 통째로 낭비였다.
 * React cache() 로 묶으면 요청당 한 번만 실제로 나간다
 * (/complex/tx/[slug] 의 loadPageData 와 같은 방식).
 *
 * 인자가 같아야 합쳐진다는 점이 중요하다. 그래서 메타데이터도 본문과 똑같이
 * TX_HISTORY_MONTHS 를 넘긴다 — getTransactionHistory 는 limit 과 무관하게
 * 이 단지의 실거래를 전부 읽어서 월별로 접은 뒤 마지막 limit개만 남긴다.
 */
/* 대표행 조회 상한.
   [973] 10초 → 4초. 이 조회는 평시 **15.8ms** 다(프로덕션 실행 계획 실측,
   mt_trade_complex_geo_idx 인덱스 스캔 22행). 10초는 평시의 600배이고, 그만큼
   기다린다고 답이 오지 않는다 — 그 시간 동안 붙잡는 건 함수 하나와 DB 연결
   하나다. 2026-09-07 사고에서 그 붙잡음이 포화를 더 키웠다(아래 사고 메모).
   4초는 "느린 날에도 성공할 수 있는 값"과 "포화를 키우지 않는 값" 사이다.
   주의: 시간 초과는 **throw** 다 — null 로 바꾸면 notFound() 가 "조회 실패"를
   "없는 단지(404)"로 위장하고, 그 404 가 ISR 로 6시간 얼어붙는다. */
/* [1222 · 1] 4초 → 2.5초(2차도 2.5초). 운영 7일 "단지 정보 조회 시간 초과 (4000ms)" 719건 · 사용자 128명 — 4초를 다 기다려도
   답이 오지 않았고(평시 15ms), 4+0.35+4초 뒤엔 오류 화면이었다. 이제 ① 질의가 인덱스 키 순서로 몇 줄만 읽고(complex-store
   getComplexBaseById) ② 두 번 다 넘기면 던지지 않고 **이미 띄운 공용 매매 행**으로 화면을 세운다(loadComplexBase 의 폴백).
   폴백이 있으니 오래 기다릴 이유가 줄었다 — 최악의 대표행 대기 8.35초 → 5.35초(+ 폴백 대기 상한 COMPLEX_BASE_FALLBACK_WAIT_MS). */
const COMPLEX_ROW_TIMEOUT_MS = 2_500;
/** 2차 시도 상한 — 1차와 같게 둔다(아래 breaker 가 회수를 막는다). */
const COMPLEX_ROW_RETRY_TIMEOUT_MS = 2_500;
/** [1222 · 1] 대표행이 끝내 실패했을 때 공용 매매 행(렌더 시작에 띄워 둔 것)을 더 기다리는 상한 */
const COMPLEX_BASE_FALLBACK_WAIT_MS = 3_000;
/* 재시도 1회. 이 조회 자체는 빠르므로 일시적 오류(PostgREST 503 등)에는 다시
   물어보는 게 맞다. 2026-08-24~25 에 181건(사용자 32명)이 10초를 넘겼을 때도
   원인은 이 쿼리가 아니라 그 시각 DB 포화였고, 그런 포화는 몇 초면 지나간다. */
const COMPLEX_ROW_RETRY_DELAY_MS = 350;

/* ──────────────────────────────────────────────────────────────────────────
   [973] 2026-09-07 사고 메모 — 이 블록이 왜 이렇게 생겼나

   Vercel 경보: /complex/[id] 5xx 급증(오류율 43.1% · 실패 135건), 로그에
   "단지 정보 조회 시간 초과 (6000ms)" 271건 · 서버 컴포넌트 렌더 오류 53건,
   같은 창에서 Supabase 503 14건 + Timeout 4건.

   원인은 이 페이지가 아니라 **DB 포화**였다(그 시각 분석용 대용량 질의 한 건이
   29.5초를 먹었다 — pg_stat_statements 실측). 하지만 이 코드가 포화를 **키웠다**:
     · Promise.race 상한은 약속만 버리고 질의를 취소하지 않았다 → 버려진 질의가
       Postgres 안에 계속 살아 있었다.
     · 그 위에 350ms 뒤 재시도가 하나를 더 얹었다 → 요청 하나가 살아 있는 질의 둘.
     · 조회는 상한 없는 **쓰기용** 클라이언트를 쓰고 있어 503 재시도도 없었다.

   그래서 세 가지를 바꿨다.
     1. 읽기 전용 클라이언트로(시도별 상한·총 예산·503 백오프) — complex-store.ts
     2. 상한이 끝나면 AbortSignal 로 **질의를 실제로 끊는다**
     3. 시간 초과가 연달아 나면 재시도를 잠깐 끈다(lib/db/timeout-breaker.ts)
   ────────────────────────────────────────────────────────────────────────── */
const rowBreaker = createTimeoutBreaker();

/** 시간 초과를 알아보는 표식 — 로그·차단기 판정이 문자열 비교에 기대지 않게. */
class QueryTimeoutError extends Error {}

/**
 * 상한 + **취소**. 예전 구현은 Promise.race 만 했다(취소 없음).
 * 넘긴 signal 을 조회에 실어 보내야 상한이 실제로 질의를 끊는다.
 */
function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    run(ac.signal),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ac.abort();
        reject(new QueryTimeoutError(`${label} (${ms}ms)`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer)) as Promise<T>;
}

/* [949] 대표행을 두 단계로 받는다 — base(실거래 대표행, 시간 초과·재시도 포함) 와
   enrich(대장 마스터). loadView 는 base 를 받는 즉시 곁다리 조회와 섹션 프리페치를
   enrich 와 **나란히** 띄운다(직렬 파도 하나 제거). generateMetadata·본문은 여전히
   완성본(loadComplexRow)을 쓰고, React cache() 라 base 는 요청당 한 번만 조회된다. */
/* [1222 · 1] 폴백으로 세운 대표행 표식 — loadView 가 보고 이 판의 수명을 낮춘다(주소·준공년이 빈 판을 7일 얼리지 않게).
   enrich 는 같은 객체를 제자리에서 채우므로(applyMasterEnrich) 보강 뒤에도 표식이 남는다. */
const fallbackBaseRows = new WeakSet<ComplexRow>();

/** [1222 · 1] 대표행이 끝내 실패했을 때 — 공용 매매 행이 "있다"고 말하면 그 행으로, 아니면 원래 오류를 다시 던진다(404 로 위장 금지) */
async function baseFallbackOrThrow(id: string, cause: unknown): Promise<ComplexRow> {
  let row: ComplexRow | null = null;
  const timer = startDeadline(COMPLEX_BASE_FALLBACK_WAIT_MS);
  try {
    row = await Promise.race([getComplexBaseFromSharedTrades(id), timer.expired]);
  } catch {
    row = null;
  } finally {
    timer.done();
  }
  /* [1248 · A2] 공용 매매 행마저 없으면 URL 의 이름 · 지역으로 최소 대표행 — 오류 화면 대신 머리를 그리고 수명은 2분(대표행 폴백) */
  if (!row) row = skeletonComplexRowFromId(id);
  if (!row) throw cause;
  fallbackBaseRows.add(row);
  logger.warn("[complex] 대표행 조회 실패 — 공용 매매 행으로 화면을 세운다(주소·준공년 없음 · 짧은 수명)", {
    id,
    message: cause instanceof Error ? cause.message : String(cause),
  });
  return row;
}

const loadComplexBase = cache(async (id: string) => {
  const label = "단지 정보 조회 시간 초과";
  /* [1222 · 1] 공용 매매 행(loadTxHistory → complex-store loadTradeRowsShared)을 **지금** 띄운다 — 예전엔 대표행이 온 뒤
     loadView 가 띄웠다(직렬 파도 하나). 키는 이름 id 로 계산한 canonical_id 라 loadView · generateMetadata 의 같은 호출과
     React cache 로 합쳐진다(추가 질의 0 · 없는 단지에만 빈 인덱스 조회 1회). kapt id 는 대표행을 받아야 키를 안다 — 그대로. */
  const named = decodeComplexId(id);
  if (named) void loadTxHistory(encodeComplexId(named.region, named.name), TX_HISTORY_MONTHS).catch(() => undefined);
  try {
    const row = await withTimeout(
      (signal) => getComplexBaseById(id, signal),
      COMPLEX_ROW_TIMEOUT_MS,
      label,
    );
    recordSuccess(rowBreaker);
    return row;
  } catch (first) {
    const timedOut = first instanceof QueryTimeoutError;
    if (timedOut) recordTimeout(rowBreaker, Date.now());

    /* [973] 포화 중에는 재시도가 약이 아니라 독이다 — 밀리고 있는 DB 에 같은
       질의를 하나 더 얹는 일이다. 최근 창 안에서 시간 초과가 연달아 났으면
       한 번만 물어보고 실패를 올려보낸다(화면은 error.tsx 가 한국어로 그린다).
       성공 한 번이면 바로 원상복귀한다. */
    if (timedOut && shouldSkipRetry(rowBreaker, Date.now())) {
      logger.warn("[complex] 단지 조회 시간 초과 연속 — 재시도 생략(부하 경감)", {
        id,
        strikes: rowBreaker.strikes,
      });
      /* [1222 · 1] 던지지 않고 폴백 — 같은 질의를 또 얹지 않고, 이미 띄운 공용 매매 행만 기다린다 */
      return baseFallbackOrThrow(id, first);
    }

    logger.warn("[complex] 단지 조회 1차 실패 — 1회 재시도", {
      id,
      timedOut,
      message: first instanceof Error ? first.message : String(first),
    });
    await new Promise((r) => setTimeout(r, COMPLEX_ROW_RETRY_DELAY_MS));
    /* 주의: 시간 초과는 여전히 **throw** 다. null 로 바꾸면 notFound() 가
       "조회 실패"를 "없는 단지(404)"로 위장하고, 그 404 가 ISR 로 얼어붙는다. */
    try {
      const row = await withTimeout(
        (signal) => getComplexBaseById(id, signal),
        COMPLEX_ROW_RETRY_TIMEOUT_MS,
        label,
      );
      recordSuccess(rowBreaker);
      return row;
    } catch (second) {
      if (second instanceof QueryTimeoutError) recordTimeout(rowBreaker, Date.now());
      /* [1222 · 1] 두 번 다 실패 — 오류 화면 대신 공용 매매 행으로(행이 없거나 그마저 실패면 예전처럼 던진다) */
      return baseFallbackOrThrow(id, second);
    }
  }
});
/** 대장 보강 상한. [973] 예전엔 **상한이 없었다** — base 가 성공한 뒤 이 보강이
 *  밀리면 함수 상한(300초)까지 붙잡힐 수 있었다. 보강은 세대수·난방 같은 곁다리라
 *  없어도 화면이 선다(그 폴백은 원래부터 있다). 2.5초면 평시(수십 ms)의 100배다. */
const COMPLEX_ENRICH_TIMEOUT_MS = 2_500;

const loadComplexRow = cache(async (id: string) => {
  const base = await loadComplexBase(id);
  if (!base) return null;
  /* enrich 는 내부에서 실패를 삼키고(로그) base 를 그대로 돌려준다 — 예전
     getComplexById 와 같은 계약. [973] 여기에도 상한과 취소를 건다. 넘기면
     **던지지 않고** base 를 그대로 쓴다 — 곁다리가 페이지를 죽이면 안 된다. */
  try {
    return await withTimeout(
      (signal) => enrichComplexRow(base, signal),
      COMPLEX_ENRICH_TIMEOUT_MS,
      "단지 대장 보강 시간 초과",
    );
  } catch (e) {
    logger.warn("[complex] 대장 보강 상한 초과 — 실거래만으로 계속", {
      id,
      message: e instanceof Error ? e.message : String(e),
    });
    return base;
  }
});
/* [967 · 16] area_m2 를 함께 읽어 월별 행에 면적대 분할(bands)을 싣는 로더로 교체.
   월별 숫자는 getTransactionHistory 와 같은 규칙 — 메타데이터·본문이 같은 값을 본다. */
const loadTxHistory = cache(getTransactionHistoryWithBands);

/* [1007 · P2] 매매 12개월 **원표본** — 전세가율(6개월 중앙값)·면적대 중앙값 재료. 이 페이지가
   이미 읽는 월별 집계(loadTxHistory)는 평균·최저·최고로 접혀 있어 중앙값을 만들 수 없다
   (complex-trade-window.ts 주석). 이 한 질의(계약월 인덱스 창, 상한 2,000행)만 더 나간다 —
   대표행(base)이 오는 즉시 띄워 본문 2차 파도와 나란히 돈다(직렬 파도 추가 0). kapt id·
   미설정은 null(모른다) — 0건으로 위장하지 않는다. */
const loadTradeWindow = cache((canonicalId: string) => getTradeWindowSamples(canonicalId));

/* [1009 · C] 매매 **한 건 단위**(계약일·층 포함) — 첫 화면 대표 실거래가·평형별 추이·최근 실거래 목록의 재료.
   loadTxHistory 가 이미 읽은 공용 행(complex-store loadTradeRowsShared, React cache)을 그대로 쓴다 — 추가 질의 0.
   키는 canonical_id(name-id) — kapt URL 로 열린 단지도 같은 행이다. */
const loadDeals = cache((canonicalId: string) => getComplexDeals(canonicalId));
/* [1028] 직거래·등기 표식 — 단지 상세의 추이 머리·최근 실거래 표만 쓴다(렌더당 1회) */
const loadDealMarks = cache((canonicalId: string) => getComplexDealMarks(canonicalId));

/**
 * [1007 · P2] 허브의 facts 재료 — 전부 **이미 띄운** 로더에서 받는다(전월세 원표본·임장노트는
 * prefetchComplexSections 가 base 시점에 띄운 것과 같은 인자 → React cache 적중, 추가 왕복 0).
 * 실패·예산 초과는 null(모른다)로 넘긴다 — buildComplexFacts 가 "지금 불러오지 못했어요"로 적는다.
 */
async function loadHubFacts(args: {
  row: ComplexRow | null;
  complexId: string;
  name: string;
  city: string;
  dong: string;
}): Promise<ComplexFacts> {
  const region = sectionRegionLabel(args.city, args.dong);
  const [trades, rents, notes] = await Promise.all([
    args.row
      ? withSectionBudget(loadTradeWindow(args.row.canonical_id)).catch((): TradeSample[] | null => null)
      : Promise.resolve<TradeSample[] | null>(null),
    withSectionBudget(loadRentHistory(region, args.name)).then(
      /* 로더의 null 은 "24개월 신고 없음"(complex-rent.ts) — 원표본 [] 로. 던지면 모른다(null). */
      (hist): RentSample[] | null => hist?.samples ?? [],
      (): RentSample[] | null => null,
    ),
    withSectionBudget(loadHubInspectionNotes(args.complexId, args.name)).then(
      (r): ComplexNotesBrief | null =>
        r.failed
          ? null
          : {
              count: r.notes.length,
              latest: r.notes[0]
                ? { id: r.notes[0].id, title: r.notes[0].title, visitDate: r.notes[0].visitDate, decision: null }
                : null,
            },
      (): ComplexNotesBrief | null => null,
    ),
  ]);
  return buildComplexFacts({ complex: args.row, trades, rents, notes });
}

/** 위 두 loader 가 쓰는 실거래 이력 개월 수 — 메타데이터·본문이 반드시 같아야 한다.
 *  허브 밀도: 18→24개월 (패널 detail API 와 맞춤). */
const TX_HISTORY_MONTHS = 24;

interface HubView {
  id: string;
  name: string;
  /** 시군구(row.district) — 이름은 dong 이지만 "송파구" 다. 지역 라벨·지도 링크가 전부 이 값을 쓴다. */
  dong: string;
  /** 시/도 — JSON-LD addressRegion 용 (dong 은 시군구라 addressLocality) */
  city: string;
  /** [995] 읍면동("잠실동") — 대표행 address 에서 파싱. 못 뽑으면 null(지어내지 않는다). */
  emd: string | null;
  /** [995] "다른 단지" 블록 제목 — 동 단위로 찾았으면 "{읍면동} 다른 단지", 구로 물러섰으면 "{시군구} 다른 단지" */
  nearbyLabel: string;
  /** 총 세대수 — 대장 마스터에 매칭됐을 때만 값이 있다 */
  households: number | null;
  /** [1006 · E] 준공년 — 인용 요약 문장용(없으면 null, 문장에서 빠진다) */
  buildYear: number | null;
  metric: {
    /** 최근 **달** 실거래 평균(면적 혼합, eok1) — 메타데이터 제목·JSON-LD priceRange·FAQ 와 같은 값.
        [1009 · C] 첫 화면 대표가는 따로(HubPriceHero — 평형 기준). 이 값은 "월평균 · 면적 혼합"으로만 적는다. */
    price: string;
    priceSub: string;
    /** [1009 · C] 최근 달 "2026.08" — KPI 칸의 기준 달(없으면 null) */
    priceYm: string | null;
    listings: string;
    listingsSub: string;
    notes: string;
    notesSub: string;
    /** 최근 집계 기간 거래 건수 라벨 */
    deals: string;
    dealsSub: string;
    /** 준공/경과 라벨 */
    age: string;
    ageSub: string;
  };
  /** 상단 칩용 요약 스펙 */
  chips: string[];
  aiTitle: string;
  aiBody: string;
  /* [967 · 15] myRecord 문자열은 지웠다 — ISR HTML 은 방문자 공용이라 "로그인하면…"
     같은 개인 상태 문구를 서버가 그릴 수 없다. 내 기록 탭은 클라이언트가
     /api/me/complex-records 로 직접 읽는다. */
  listingsLabel: string;
  infoRows: { label: string; value: string }[];
  /** [1009 · C] 단지 정보 격자(네이버식) — 값이 있는 항목만 칸이 된다 */
  spec: ComplexInfoFacts;
  trades: HubTrade[];
  /** [1091] 같은 월별 집계의 전송용 압축 행 — 클라이언트 탭(ComplexHubTabs)에는 이것만 넘긴다(RSC 12KB → 약 5KB) */
  tradesWire: HubTradeWire[];
  /** [970 · B-16] 집계 기간(trades 개월) 안의 실거래 **건수** 합 — 조회 실패면 null.
      trades.length 는 개월 수라 "실거래 N건"에 쓰면 틀린다. */
  dealCount: number | null;
  notes: HubNote[];
  /** 노트 조회가 실패했는지 — 빈 목록을 "없음"으로 단정하지 않기 위해 */
  notesFailed: boolean;
  /** 이 단지에 연결된 글 쓰기 (/town/write?complex=…) */
  notesWriteHref: string;
  listings: HubListing[];
  /** 실거래 월별 평균 시계열 (차트용 · 실데이터만) */
  priceSeries: PricePoint[];
  /** 내부 링크 그물(#34) — 같은 동 다른 단지 (0건이면 섹션 미표시) */
  /** [1108] recent = 최근 6개월 매매 신고 건수(매트뷰 열 · 없으면 null) — 인근 단지 줄의 사실 하나 */
  nearby: { id: string; name: string; meta: string; recent: number | null }[];
  /** 국토부 실거래 이력 상세(/complex/tx) — 동일 단지명 매칭 시에만 링크 */
  txHref: string | null;
  /** 지도 좌표 — 거리뷰·JSON-LD geo 용 (목업 폴백은 없음 → 거리뷰 자동 숨김) */
  lat?: number | null;
  lng?: number | null;
  /**
   * 이번 렌더에서 **조회에 실패한** 곁다리 섹션 이름들.
   *
   * 왜 필요한가: 이 화면은 실패를 전부 `.catch(() => [])` 로 삼키고 있었다.
   * 그러면 UI 가 "실매물 준비 중" · "시세 준비 중" 을 그린다 — 우리가 확인한
   * 사실이 아니다. 우리는 *못 읽었을* 뿐이다. 조회 실패는 데이터 없음이 아니다.
   */
  loadFailures: string[];
}

/* ===== 실데이터 변환 (map/page.tsx 방식) =====
   formatManwon·pctDelta·deltaLabel·toTrades 는 [967 · 16] 에서
   lib/complex/hub-trades.ts 로 옮겼다(클라이언트 필터와 같은 구현). */

/** 부스트 활성 여부 (만료·null 은 false) */
function isBoostActive(boostUntil: string | null): boolean {
  if (!boostUntil) return false;
  const t = Date.parse(boostUntil);
  return Number.isFinite(t) && t > Date.now();
}

/** 매물 가격 라벨 (WON → 매매/전세/월세). 값 없으면 "—". */
function listingPriceLine(l: PublicListing): string {
  if (l.listingType === "monthly") {
    return `월세 ${formatManwon((l.depositKrw ?? 0) / 1e4)}/${formatManwon((l.monthlyKrw ?? 0) / 1e4)}`;
  }
  const krw = l.listingType === "sale" ? l.priceKrw : l.depositKrw;
  return `${LISTING_TYPE_LABEL[l.listingType]} ${formatManwon((krw ?? 0) / 1e4)}`;
}

/** PublicListing → HubListing (허브 매물 탭 카드). D8: 빈 탭에 실 매물 연결. */
function toHubListing(l: PublicListing): HubListing {
  const boost = isBoostActive(l.boostUntil);
  const meta =
    [
      l.areaM2 != null ? `전용 ${l.areaM2}㎡` : null,
      l.floor != null ? `${l.floor}층` : null,
      l.regionName,
    ]
      .filter(Boolean)
      .join(" · ") || "실매물";
  return {
    /* [967 · 18] React key — 같은 가격의 매물이 둘이면 price 키가 충돌한다 */
    id: l.id,
    badge: LISTING_TYPE_LABEL[l.listingType],
    urgent: boost,
    price: listingPriceLine(l),
    /* [1012 · 규칙 9] "부스트"(홍보 상태)는 배지에서 뺀다 — 검증 사실("집주인 확인", 기준 사이트 표기)만 */
    priceNote: l.ownerVerified ? "집주인 확인" : null,
    meta,
    agent: l.authorLabel,
  };
}

interface ComplexPostRow {
  id: string;
  title: string;
  created_at: string;
  district: string | null;
  city: string | null;
  like_count: number | null;
  comment_count: number | null;
  view_count: number | null;
}

/* 내부 링크 그물(#34): 같은 동(district) 단지 조회 → 카드 데이터.
   [995] 자기 자신 제외는 canonical_id 로도 본다 — kapt 매칭 단지는 id 가 `kapt.…` 인데
   목록 행은 name-id 라 id 비교만으로는 자기 단지가 "다른 단지"에 섞였다. */
function toNearby(rows: ComplexRow[], selfId: string, selfCanonicalId?: string): HubView["nearby"] {
  return rows
    .filter((c) => c.id !== selfId && (!selfCanonicalId || c.canonical_id !== selfCanonicalId))
    .slice(0, 8)
    .map((c) => {
      const parts: string[] = [];
      if (c.build_year) parts.push(`${c.build_year}년`);
      if (c.households) parts.push(`${c.households.toLocaleString("ko-KR")}세대`);
      if (c.parking_per_hh) parts.push(`주차 ${c.parking_per_hh}`);
      return {
        id: c.id,
        name: c.name,
        meta: parts.length > 0 ? parts.join(" · ") : axisRegionName(c.city, c.district),
        recent: typeof c.recent_trade_count === "number" ? c.recent_trade_count : null,
      };
    });
}

/* [995] 같은 동 단지가 이보다 적으면(자기 제외) 구 단위로 물러선다 — 동 안에 거래
   이력 단지가 한두 곳뿐이면 "다른 단지" 블록이 너무 비어 내부 링크 구실을 못 한다. */
const NEARBY_DONG_MIN = 3;

type NearbyScope = "dong" | "district";

/**
 * [995] "다른 단지" 후보 — 읍면동이 있으면 **동 단위를 먼저** 묻고, 자기 제외 3곳
 * 미만일 때만 구 단위를 한 번 더 묻는다. 즉 평소엔 예전과 같은 왕복 1회, 동이
 * 작을 때만 +1회. 둘 다 complex_tx_stats_base(단지 단위 매트뷰) 조회라 3~4ms 다.
 */
async function loadNearbyRows(
  row: ComplexRow,
  emd: string | null,
  signal: AbortSignal,
): Promise<{ rows: ComplexRow[]; scope: NearbyScope }> {
  if (!row.district) return { rows: [], scope: "district" };
  if (emd) {
    const inDong = await listComplexesInDong(row.district, emd, 9, signal);
    const others = inDong.filter((c) => c.canonical_id !== row.canonical_id).length;
    if (others >= NEARBY_DONG_MIN) return { rows: inDong, scope: "dong" };
  }
  return { rows: await listComplexesInDistrict(row.district, 9, signal), scope: "district" };
}

/**
 * 서울 단지 — /complex/tx 상세 링크. **DB 를 다시 읽지 않는다.**
 *
 * 예전에는 여기서 listComplexTransactions(row.name, region, 1) 을 한 번 더 던져
 * "이 단지 실거래가 있나"를 확인했다. 같은 렌더에서 loadTxHistory 가 이미 같은
 * 단지의 market_transactions 를 읽고 있는데도 왕복이 하나 더 나갔고, 서울 단지는
 * 트래픽의 대부분이라 그 왕복이 매 렌더마다 붙었다.
 *
 * 대신 이미 읽은 실거래(txRows)로 판정한다. 두 질의의 조건이 포함관계라서
 * 성립한다 — getTransactionHistory 쪽이 /complex/tx 쪽의 **부분집합**이다:
 *   - complex_name  : 양쪽 같은 등치
 *   - region_name   : 이쪽은 dec.region("서울 OO구") 등치, 저쪽은
 *                     transactionRegionCandidates → ["OO구", "서울 OO구"] 중 하나.
 *                     city/district 는 splitRegion(dec.region) 에서 나오므로
 *                     `${city} ${district}` === dec.region 이 항상 참이다.
 *   - transaction_type='trade' · is_cancelled=false : 양쪽 같음
 *   - property_type='apartment' : 저쪽에만 있지만, market_transactions 에
 *                     행을 넣는 유일한 경로(lib/market/molit-transactions.ts)가
 *                     이 값을 상수로 박아 넣는다(실측 654,815행 전부 apartment).
 *   - deal_amount   : 이쪽 > 0 ⊂ 저쪽 not null
 * 즉 실거래가 1건이라도 잡혔으면 /complex/tx 페이지도 반드시 1건 이상을 본다 —
 * 죽은 링크(그 페이지는 0건이면 notFound)를 내보낼 일이 없다.
 */
function txDetailHref(row: ComplexRow, txRows: ComplexTransactionRow[]): string | null {
  if (txRows.length === 0) return null;
  if (!row.city?.startsWith("서울")) return null;
  const region = SEOUL_BROWSE_REGIONS.find((r) => r.name === row.district?.trim());
  if (!region) return null;
  return `/complex/tx/${buildComplexTxSlug(row.name, region.id)}`;
}

function toView(
  row: ComplexRow,
  /* [967 · 16] 면적대 분할(bands)이 실린 월별 행 — 시세 탭 필터 재료 */
  tx: ComplexTransactionRowWithBands[],
  posts: ComplexPostRow[],
  nearby: HubView["nearby"],
  txHref: string | null,
  listingRows: PublicListing[] = [],
  /** 조회에 실패한 섹션 이름 — "없음"과 "못 읽음"을 다른 문장으로 그리기 위해 */
  loadFailures: string[] = [],
  /** [995] 읍면동(파싱 결과)과 "다른 단지" 조회 범위 */
  place: { emd: string | null; nearbyScope: NearbyScope } = { emd: null, nearbyScope: "district" },
): HubView {
  const txFailed = loadFailures.includes("실거래");
  const listingsFailed = loadFailures.includes("매물");
  const postsFailed = loadFailures.includes("단지 이야기");
  const latest = tx.length > 0 ? tx[tx.length - 1] : null;
  /* [1009 · C 리뷰] 여기서 만들던 "▲ 15.8% 전월비"(면적 혼합 월평균끼리, 거래 있던 앞 달과의 비교)를 걷었다 — FAQ·요약 폴백에
     실려 첫 화면 대표가("29억 6,750만원 ▼0.8%")와 다른 말을 했다. 월평균은 "면적 혼합"이라고만 적는다. */
  const txRange = tx.length > 0 ? ymRangeShort(tx[0].yyyymm, tx[tx.length - 1].yyyymm) : null;
  const dong = row.district || row.city || "지역";
  /* [995] 동 단위로 찾았을 때만 동 이름을 제목에 쓴다 — 구 결과에 동 라벨을 붙이면 거짓말이다 */
  const nearbyLabel =
    place.nearbyScope === "dong" && place.emd ? `${place.emd} 다른 단지` : `${dong} 다른 단지`;
  // D8: 이 단지 실 매물(승인) 연결 — 없으면 빈 배열(클라이언트가 안내 문구 표시)
  const hubListings = listingRows.map(toHubListing);
  // 사실 우선: 실거래 데이터가 없으면 목업 대신 빈 배열(클라이언트가 안내 문구 표시)
  const trades = tx.length > 0 ? toHubTrades(tx) : [];
  const tradesWire = tx.length > 0 ? toHubTradeWire(tx) : [];
  // 차트용 월별 평균 시계열 (tx는 과거→최신 정렬) — 실데이터만
  const priceSeries: PricePoint[] = tx.map((r) => ({
    ym: r.yyyymm,
    avgManwon: r.avg_manwon,
    dealCount: r.deal_count,
  }));
  const notes: HubNote[] =
    posts.length > 0
      ? posts.slice(0, 12).map((p) => {
          const eng = [
            `공감 ${p.like_count ?? 0}`,
            p.comment_count != null && p.comment_count > 0
              ? `댓글 ${p.comment_count}`
              : null,
            p.view_count != null && p.view_count > 0 ? `조회 ${p.view_count}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return {
            /* [967 · 18] React key — 제목이 같은 글이 둘이면 title 키가 충돌한다 */
            id: p.id,
            title: p.title,
            author: `${p.district ?? dong} · ${p.created_at.slice(5, 10).replace("-", ".")}`,
            score: eng || `공감 ${p.like_count ?? 0}`,
          };
        })
      : [];

  const dealSum = tx.reduce((s, r) => s + (r.deal_count || 0), 0);
  const chips: string[] = [];
  if (row.build_year) {
    chips.push(
      `${row.build_year}년 · ${kstYear() - row.build_year}년차`,
    );
  }
  if (row.households) chips.push(`${row.households.toLocaleString("ko-KR")}세대`);
  if (row.building_count) chips.push(`${row.building_count}동`);
  if (row.parking_per_hh) chips.push(`주차 ${row.parking_per_hh}대/세대`);
  if (row.builder_name) chips.push(row.builder_name);
  if (row.heating) chips.push(row.heating);
  if (hubListings.length > 0) chips.push(`매물 ${hubListings.length}`);
  if (posts.length > 0) chips.push(`이야기 ${posts.length}`);
  /* [1009 · C 리뷰] "N개월"의 N 은 거래 있는 달 수였다 — 실제 계약월 범위로("26.01~26.08 134건") */
  if (dealSum > 0 && txRange) chips.push(`${txRange} ${dealSum}건`);

  const infoRows: { label: string; value: string }[] = [];
  if (row.build_year) {
    const age = kstYear() - row.build_year;
    infoRows.push({ label: "준공", value: `${row.build_year}년 (경과 ${age}년)` });
  }
  if (row.households)
    infoRows.push({ label: "세대수", value: `${row.households.toLocaleString("ko-KR")}세대` });
  if (row.building_count)
    infoRows.push({ label: "동 수", value: `${row.building_count.toLocaleString("ko-KR")}동` });
  if (row.parking_count)
    infoRows.push({ label: "주차", value: `${row.parking_count.toLocaleString("ko-KR")}대` });
  if (row.parking_per_hh)
    infoRows.push({ label: "세대당 주차", value: `${row.parking_per_hh}대` });
  if (row.builder_name) infoRows.push({ label: "시공사", value: row.builder_name });
  if (row.heating) infoRows.push({ label: "난방", value: row.heating });
  /* [1009 · C] "유형"(building_type)은 데이터가 아니라 상수("아파트" — 실거래 적재가 아파트만 받는다)라 뺐다 */
  if (row.total_floors) infoRows.push({ label: "층수", value: `${row.total_floors}층` });
  if (row.kapt_code) infoRows.push({ label: "단지코드", value: row.kapt_code });
  infoRows.push({
    label: "주소",
    value: row.road_address || row.address || axisRegionName(row.city, row.district),
  });

  return {
    id: row.id,
    name: row.name,
    dong,
    city: row.city,
    emd: place.emd,
    nearbyLabel,
    households: row.households,
    buildYear: row.build_year ?? null,
    metric: {
      /* 실패와 없음을 절대 같은 문장으로 그리지 않는다.
         "시세 준비 중" 은 "아직 쌓이지 않았다"는 뜻이고, 조회 실패에 그 문장을
         쓰면 방문자에게 거짓말이 된다. */
      /* [1009 · C] "시세 준비 중" → "실거래 없음" — 실거래만 있는 화면에 "시세"라는 말을 쓰지 않는다(표기 표준) */
      price: txFailed ? "조회 실패" : latest ? formatManwon(latest.avg_manwon) : "실거래 없음",
      priceSub: txFailed
        ? "실거래를 불러오지 못했습니다"
        : latest
          ? "월평균 · 면적 혼합"
          : "실거래 수집 중",
      priceYm: latest ? `${latest.yyyymm.slice(0, 4)}.${latest.yyyymm.slice(4, 6)}` : null,
      // D8: 실 매물 연동 — 등록 건수 반영(없으면 "—", 못 읽었으면 그렇다고 적는다)
      listings: listingsFailed ? "매물 ?" : hubListings.length > 0 ? `매물 ${hubListings.length}` : "매물 —",
      listingsSub: listingsFailed
        ? "조회 실패"
        : hubListings.length > 0
          ? "등록된 실매물"
          : "등록 대기",
      /* [970 · B-17] 이 KPI 는 동네이야기 글 수다 — 탭 라벨("이야기")과 맞춘다 */
      notes: postsFailed ? "이야기 ?" : `이야기 ${posts.length.toLocaleString("ko-KR")}`,
      /* [1012 · 규칙 6] "첫 이야기를 남겨보세요"(권유) → 사실("아직 글 없음") */
      notesSub: postsFailed
        ? "조회 실패"
        : posts.length > 0
          ? "동네이야기 글"
          : "아직 글 없음",
      deals: txFailed ? "거래 ?" : dealSum > 0 ? `${dealSum}건` : "—",
      /* [1009 · C] "최근 N개월"의 N 은 **거래가 있는 달 수**였다(3개 달에 거래가 흩어진 단지도 "최근 3개월").
         실제로 센 계약월 범위를 적는다 — "26.01~26.08" */
      dealsSub: txFailed ? "조회 실패" : dealSum > 0 && txRange ? txRange : "실거래 없음",
      age: row.build_year
        ? `${kstYear() - row.build_year}년`
        : "—",
      ageSub: row.build_year ? `${row.build_year}년 준공` : "준공 미확인",
    },
    chips,
    aiTitle: `요약 · ${row.name}`,
    /* [1015 · 규칙 D] 대시(—)로 잇던 문장을 마침표로, "~드려요"를 사실 한 줄로 */
    aiBody: txFailed
      ? "실거래 불러오기 실패 · 잠시 후 다시"
      : latest
        ? [
            /* [1009 · C 리뷰] 대표가를 못 세웠을 때만 쓰는 폴백 — 무엇의 평균인지 적고 혼합 전월비는 싣지 않는다 */
            `${latest.yyyymm.slice(0, 4)}.${latest.yyyymm.slice(4, 6)} 실거래 평균 ${formatManwon(latest.avg_manwon)}(면적 혼합${
              latest.deal_count ? ` · ${latest.deal_count}건` : ""
            })`,
            row.households ? `총 ${row.households.toLocaleString("ko-KR")}세대` : null,
            row.build_year ? `${row.build_year}년 준공` : null,
            row.builder_name ? `시공사 ${row.builder_name}` : null,
            SUMMARY_BASIS,
          ]
            .filter(Boolean)
            .join(" · ")
        : "아직 신고된 매매 실거래 없음",
    listingsLabel: listingsFailed
      ? "매물 정보 불러오기 실패 · 잠시 후 다시"
      : hubListings.length > 0
        ? `등록 실매물 ${hubListings.length}건 · 국토부 실거래가 비교 기준`
        : "등록된 실매물 없음",
    infoRows,
    spec: {
      households: row.households,
      buildingCount: row.building_count,
      parkingCount: row.parking_count,
      parkingPerHh: row.parking_per_hh,
      heating: row.heating,
      builder: row.builder_name,
      buildYear: row.build_year ?? null,
      roadAddress: row.road_address,
      address: row.address,
      kaptCode: row.kapt_code,
    },
    trades,
    tradesWire,
    dealCount: txFailed ? null : dealSum,
    notes,
    notesFailed: postsFailed,
    /* [1058 · C2] 글쓰기 링크의 단지 키는 canonical_id(name-id). 틀린 사실: row.id(K-apt 매칭 시 `kapt.A…`)를 넘겼는데
       POST /api/community/posts 는 decodeComplexId 로 풀리는 값만 받아 kapt id 는 버린다 — 글이 단지에 안 묶인 채 저장됐다. */
    notesWriteHref: `/town/write?complex=${encodeURIComponent(row.canonical_id)}&complexName=${encodeURIComponent(
      row.name,
    )}`,
    priceSeries,
    // D8: 이 단지 실 매물(승인) 연결
    listings: hubListings,
    nearby,
    txHref,
    lat: row.lat,
    lng: row.lng,
    loadFailures,
  };
}

async function loadView(id: string): Promise<HubView | null> {
  // 사실 우선: 존재하지 않는 단지는 목업 대신 null → notFound()
  const t0 = Date.now();
  const base = await loadComplexBase(id);
  if (!base) return null;
  const tBase = Date.now();
  const dec = decodeComplexId(id);

  /* [949] 대표행(base)만 있으면 시작할 수 있는 섹션 조회에 지금 불을 붙인다.
     결과는 섹션 컴포넌트가 같은 로더로 받는다(section-loaders.ts). */
  prefetchComplexSections({
    complexId: id,
    name: base.name,
    city: base.city,
    district: base.district,
  });

  /* enrich(대장 마스터)는 곁다리 조회와 나란히 돈다. 곁다리 중 row.id 를 쓰는
     단지 이야기(getComplexPosts)만 enrich 결과를 기다린다 — kapt 매칭이 되면
     id 가 kapt 형태로 바뀌고 글은 그 id 로 묶여 있기 때문이다.
     주의: enrichComplexRow 는 base 객체를 **제자리에서** 채운다(applyMasterEnrich) —
     그래서 base 와 enriched 는 같은 참조이고, 아래에서 base.id 를 "enrich 전 값"으로
     쓰면 안 된다. 축 요약 키(kapt 형태일 수 있는 id)는 enrich 가 끝나는 순간 띄운다. */
  const rowP = loadComplexRow(id);
  /* [1089] 예전 이 자리의 축 요약 미리 띄우기(prefetchAxisSummary — 결과 요약 · 다요인 분석 조회)는 뺐다 — 두 판은 화면 렌더가 아니라
     사람이 볼 때 /api/complex/insight 로 받는다(ComplexInsightPanels). [1028] 키는 그대로 canonical_id(아래 rowForFacts). */
  const row: ComplexRow = base; // name·district·canonical_id·address 는 enrich 가 바꾸지 않는다
  /* [995] 읍면동 — address 문자열에서만 얻을 수 있다(대표행에 컬럼이 없다). 메타데이터도
     같은 함수로 같은 값을 만든다(순수 함수라 캐시가 필요 없다). */
  const emd = parseDong(row.address);

  /* 곁다리가 **함께** 쓰는 예산 — [968 · 1] 실거래(히어로) 8초 · 나머지 넷 3초.
     예전에는 각 조회가 `.catch(() => [])` 로 실패를 빈 배열로 바꿔서
     "없다"고 그렸고, 느릴 때는 각자 읽기 타임아웃(25초)을 꽉 채워 페이지가
     통째로 매달렸다. 이제 늦거나 실패한 섹션만 접고 페이지는 제때 그린다. */
  const heroBudget = startDeadline(SIDE_SECTION_BUDGET_MS);
  const budget = startDeadline(SIDE_QUERY_BUDGET_MS);
  /* 항목 25: budget.signal 을 로더에 넘겨, 예산 초과로 접힌 섹션의 PostgREST
     요청이 실제로 끊기게 한다(안 끊으면 최대 45초 더 살아 연결을 붙잡는다).
     loadTxHistory 는 React cache() 로 렌더 내 재사용(아래 tx 재호출)되므로
     signal 을 받지 않는다 — 인자에 신호를 섞으면 dedupe 키가 깨진다. */
  /* [1103] 곁다리 넷(이야기·인근·좌표·매물)을 예산을 받는 함수로 묶었다 — 아래 "한 번 더"(SIDE_RETRY_BUDGET_MS)가
     같은 조회를 새 예산으로 다시 부르기 위해서다. 인자·예산 연결·로그 이름은 예전 그대로다. */
  const side = {
    /* [1058 · C2] 단지 이야기 조회 키도 canonical_id. 틀린 사실: "글은 kapt id 로 묶여 있다" — 글 API 는 kapt id 를
       받지 않으므로(위 notesWriteHref 주석) kapt id 로 묶인 글은 존재할 수 없고, 운영 DB 실측(2026-10-12)도 0건이다.
       정규 키로 저장된 글이 이 칸에 보이게 한다. */
    posts: (budget: Deadline) =>
      settle(
        `${row.name} 단지 이야기`,
        rowP.then((r) => getComplexPosts((r ?? row).canonical_id, 12, budget.signal)),
        budget.expired,
      ),
    // #34: 같은 동 다른 단지 — 자기 자신 제외분 확보 위해 더 넓게.
    // [995] 읍면동 먼저, 3곳 미만이면 구로 물러선다(loadNearbyRows).
    nearby: (budget: Deadline) =>
      row.district
        ? settle(
            `${row.district}${emd ? ` ${emd}` : ""} 인근 단지`,
            loadNearbyRows(row, emd, budget.signal),
            budget.expired,
          )
        : Promise.resolve({
            ok: true as const,
            data: { rows: [] as ComplexRow[], scope: "district" as NearbyScope },
          }),
    // 좌표(캐시만) — 거리뷰·JSON-LD geo 용. 없으면 좌표 없이 진행.
    // [1043] 예전엔 캐시에 없으면 이 자리에서 외부 지오코더를 불렀다(최대 3회 직렬 — 처음 열리는 단지의 TTFB 1초대).
    //        좌표를 채우는 일은 백필 크론이 맡는다 — 화면은 있는 값만 읽는다.
    coord: (budget: Deadline) =>
      dec
        ? settle(
            `${row.name} 좌표`,
            getCachedCoord(dec.region, dec.name),
            budget.expired,
          )
        : Promise.resolve({ ok: true as const, data: null }),
    // D8: 이 단지명으로 등록된 승인 매물 (정확 일치)
    listings: (budget: Deadline) =>
      settle(
        `${row.name} 등록 매물`,
        listApprovedListings({ complexName: row.name, signal: budget.signal }),
        budget.expired,
      ),
  };
  const [enriched, txR, postsR1, sameDongR1, coordR1, listingsR1] = await Promise.all([
    rowP,
    /* canonical_id 를 쓴다 — row.id 는 kapt 매칭 시 `kapt.A10027336` 이 되는데
       getTransactionHistory 는 decodeComplexId 로 시작하고 그 함수는 kapt id 에
       null 을 준다. 그래서 실거래가 160~212건 있는 단지가 조용히 빈 배열을 받아
       "실거래 없음 · 시세 준비 중"으로 그려지고 있었다(2026-08-05 표본 12개 중 6개).
       canonical_id 는 항상 name-id 라 decode 가 반드시 성공한다. */
    settle(`${row.name} 실거래 이력`, loadTxHistory(row.canonical_id, TX_HISTORY_MONTHS), heroBudget.expired),
    side.posts(budget),
    side.nearby(budget),
    side.coord(budget),
    side.listings(budget),
  ]);
  budget.done();
  heroBudget.done();
  let [postsR, sameDongR, coordR, listingsR] = [postsR1, sameDongR1, coordR1, listingsR1];
  /* [1103] 곁다리 "한 번 더" — 아래 4/5 중단 판정 **앞에서**, 실거래(히어로)는 받았는데 곁다리 넷이 한꺼번에 접혔을 때만.
     운영 사실(Vercel 2026-11-01T22:21 · 한 클라이언트): 단지 화면 ~20쪽이 같은 순간 "5개 중 4개 조회 실패"로 5xx 가 됐다.
     실패한 넷은 전부 한 줄짜리 인덱스 조회다 — complex_geocode PK(평균 1.8ms) · complex_tx_stats_base(2~5ms) ·
     posts / listings(둘 다 0행 표). 무거운 실거래(8초 예산)는 같은 렌더에서 **성공**했으니 DB 가 내려간 게 아니라
     몰린 렌더가 PostgREST 연결 대기열에 줄을 서서 5초 예산이 먼저 끝난 것이다. 그 상태에서 던지면 크롤러는 5xx 를
     받고, 다시 오면 화면 전체(조회 ~20개)를 처음부터 다시 그린다 — 실패한 넷만 3초 더 물어보는 쪽이 DB 에 훨씬 싸다.
     중단 원칙(빈 껍데기를 7일 캐시에 남기지 않는다)은 그대로다: 다시 물어도 넷이 접히면 예전처럼 던진다.
     [973] 의 교훈(포화 중 재시도는 독)을 따라, 대표행 시간 초과가 연달아 난 창(rowBreaker)에서는 다시 묻지 않는다. */
  const firstSideFailures = [txR, postsR1, sameDongR1, coordR1, listingsR1].filter((r) => !r.ok).length;
  const sideRetried =
    txR.ok && firstSideFailures >= SIDE_FAILURE_ABORT_THRESHOLD && !shouldSkipRetry(rowBreaker, Date.now());
  if (sideRetried) {
    const retry = startDeadline(SIDE_RETRY_BUDGET_MS);
    [postsR, sameDongR, coordR, listingsR] = await Promise.all([
      postsR.ok ? postsR : side.posts(retry),
      sameDongR.ok ? sameDongR : side.nearby(retry),
      coordR.ok ? coordR : side.coord(retry),
      listingsR.ok ? listingsR : side.listings(retry),
    ]);
    retry.done();
  }
  /* [949 · 계측] 본문 파도 시간 — 대표행(base)과 enrich+곁다리 파도를 따로 잰다.
     느린 렌더(600ms↑)는 전부, 나머지는 5% 표본만 남긴다. ISR 미스의 TTFB 는
     이 두 파도 + 섹션 파도이므로, 배포 뒤 이 로그로 "어느 파도가 남았는지"를 읽는다. */
  const tSides = Date.now();
  if (tSides - t0 >= 600 || Math.random() < 0.05) {
    // logger.info 는 운영에서 침묵한다(lib/log.ts) — 이 줄은 운영 로그가 목적이다.
    /* [1103] retry=1 이면 "한 번 더"를 탄 렌더 — fail 은 다시 물은 뒤의 실패 수, fail1 은 첫 파도의 실패 수 */
    console.info(
      `[complex-timing] base=${tBase - t0}ms wave2=${tSides - tBase}ms total=${tSides - t0}ms ` +
        `fail=${[txR, postsR, sameDongR, coordR, listingsR].filter((r) => !r.ok).length} ` +
        `fail1=${firstSideFailures} retry=${sideRetried ? 1 : 0} id=${id.slice(0, 40)}`,
    );
  }
  const rowFinal: ComplexRow = enriched ?? row;

  /* [1222 · 6] 아래 세 문단의 "던진다"는 이제 "그리고 판 수명을 2분으로 줄인다"로 읽는다(바로 아래 sideCollapsed 주석).
     껍데기를 캐시에 얼리지 않는다 (/region/[id] 의 SIDE_FAILURE_ABORT_THRESHOLD
     와 같은 판단). 한두 섹션이 늦는 것은 평상시에도 있는 일이고 그때는 아래
     문구들이 "조회 실패"라고 정직하게 말해 준다. 하지만 5개 중 4개가 한꺼번에
     실패했다면 그건 섹션 문제가 아니라 DB 가 내려간 것이고, 그렇게 만들어진
     빈 화면이 revalidate=120 으로 2분간 고정된다. 5xx 는 캐시되지 않으므로
     던지는 쪽이 정확하다 — "지금은 못 준다"가 "이 단지는 원래 비어 있다"보다
     참이다. */
  /* [968 · 1] 예산이 5초로 짧아졌으니 "4개 실패"에는 5초를 넘긴 것도 든다. DB 가
     5~8초로 느린 동안엔 예전처럼 늦게라도 완성본을 내는 대신 5xx(캐시 안 됨)가
     난다 — 그 상태의 반쪽짜리 페이지가 6시간 얼어붙는 것보다 낫다는 같은 판단이다. */
  /* [1103] 판정은 "한 번 더"(위) 뒤의 결과로 한다 — 다시 물어 살아난 곁다리는 실패로 세지 않는다. 기준(4/5)·던지는 뜻은 그대로. */
  const sideResults = [txR, postsR, sameDongR, coordR, listingsR];
  const sideFailures = sideResults.filter((r) => !r.ok).length;
  /* [1222 · 6] 던지지 않는다 — 판의 수명만 줄인다. 운영 7일: 이 throw(4/5 · 5/5)와 아래 실거래 throw 가 단지 수십 곳에서 각
     ~10회 — ISR 미스(첫 렌더)마다 사람에게 오류 화면이 갔다. "빈 껍데기를 7일 캐시에 남기지 않는다"는 원칙은 그대로 지키되,
     방법을 "렌더 중단(5xx)"에서 "실패한 칸만 접고 그린 뒤 이 판의 ISR 수명을 2분으로"(shortenComplexPageLife)로 바꾼다.
     noStore()/connection() 은 이 라우트(런타임 정적 생성)에서 500("static to dynamic at runtime")이 된다 — 그 파일 머리 주석.
     판정(4/5 기준 · "한 번 더" 뒤의 결과)은 로그로만 남긴다 — ops 가 같은 신호를 읽게. */
  const sideCollapsed = sideFailures >= SIDE_FAILURE_ABORT_THRESHOLD;
  if (sideCollapsed) {
    logger.warn(
      `[/complex/${id}] 곁다리 섹션 ${sideResults.length}개 중 ${sideFailures}개 조회 실패 — ` +
        "실패한 칸만 접고 짧은 수명으로 그린다",
    );
  }
  /* [1053 → 1222 · 6] 실거래(히어로) 실패도 던지지 않는다. 예전엔 "실거래 불러오기 실패 · 잠시 후 다시" 판이 7일 캐시에
     얼어붙는 것을 막으려 던졌다 — 이제 같은 걱정을 수명(2분)으로 푼다. 화면은 toView 의 txFailed 갈래("조회 실패" ·
     "실거래 불러오기 실패 · 잠시 후 다시")와 본문의 txFailed 분기(추이·표·호가 요약을 "없음"이 아니라 "못 읽음"으로)가 그린다.
     거래가 없는 단지는 여기 오지 않는다 — loadTxHistory 는 "거래 없음"에 빈 배열(ok: true)을, 조회 오류에만 throw 하고
     (complex-store loadTradeRowsShared), settle() 은 그 throw 와 8초 예산 초과만 ok: false 로 접는다. */
  /* [1053] 실거래(히어로) 하나만 실패해도 던진다. revalidate 가 7일(604_800)이라, 여기서 "실거래 불러오기
     실패 · 잠시 후 다시" 화면을 그려 내보내면 그 문장이 ISR 캐시에 7일 동안 얼어붙는다 — "잠시 후"가 일주일이 된다.
     던지면: 재검증 중이면 Next 는 직전 캐시본을 계속 내보내고(실패한 재렌더는 캐시에 쓰지 않는다), 첫 렌더면
     app/error.tsx 가 /complex 에서 한 번 자동 재시도한다.
     거래가 없는 단지는 여기 오지 않는다 — loadTxHistory 는 "거래 없음"에 빈 배열(ok: true)을, 조회 오류에만
     throw 하고(complex-store loadTradeRowsShared), settle() 은 그 throw 와 8초 예산 초과만 ok: false 로 접는다.
     아래 loadFailures("실거래")·txFailed 분기는 이제 본문에서 닿지 않지만, 같은 뷰를 쓰는 경로가 생겨도 거짓
     "없음"을 그리지 않게 남겨 둔다. */
  if (!txR.ok) {
    logger.warn(`[/complex/${id}] 실거래 이력 조회 실패(오류·예산 초과) — 실거래 칸을 "잠시 후 다시"로 접고 짧은 수명으로 그린다`);
  }

  /* 실패한 섹션 이름을 뷰까지 들고 간다 — toView 가 "없음"과 "못 읽음"을
     다른 문장으로 그릴 수 있도록. 좌표·링크는 없어도 화면이 조용히 줄어들
     뿐이라(거리뷰 숨김 등) 문구로 알릴 것이 없어 목록에 넣지 않는다. */
  const loadFailures: string[] = [];
  if (!txR.ok) loadFailures.push("실거래");
  if (!postsR.ok) loadFailures.push("단지 이야기");
  if (!listingsR.ok) loadFailures.push("매물");

  /* [1222 · 6] "못 읽음" 문구가 든 판 · 곁다리가 무너진 판 · 대표행 폴백 판([1222 · 1])은 7일이 아니라 2분만 산다.
     정상 판(전부 성공)은 부르지 않는다 — 수명 · 비용 그대로. 1~2칸("매물 ?" · "이야기 ?")만 접힌 판도 예전엔 7일을 살았다 —
     같은 장치로 함께 짧게 둔다(그 판의 재렌더는 방문이 있을 때만 · 비용은 방문 수가 상한). */
  const degradedReasons = [
    ...(fallbackBaseRows.has(base) ? ["대표행 폴백"] : []),
    ...(sideCollapsed ? [`곁다리 ${sideFailures}/${sideResults.length} 실패`] : []),
    ...loadFailures.map((f) => `${f} 실패`),
  ];
  if (degradedReasons.length > 0) await shortenComplexPageLife(id, degradedReasons);

  const coord = coordR.ok ? coordR.data : null;
  const located: ComplexRow = coord ? { ...rowFinal, lat: coord.lat, lng: coord.lng } : rowFinal;
  const nearbyRows = sameDongR.ok ? sameDongR.data.rows : [];
  return toView(
    located,
    txR.ok ? txR.data : [],
    postsR.ok ? postsR.data : [],
    toNearby(nearbyRows, located.id, located.canonical_id),
    txDetailHref(located, txR.ok ? txR.data : []),
    listingsR.ok ? listingsR.data : [],
    loadFailures,
    { emd, nearbyScope: sameDongR.ok ? sameDongR.data.scope : "district" },
  );
}

/** [1009 · C 리뷰] 월별 줄(전체)마다 등락 기준 — 앞 줄이 전달이면 "전월 대비", 가운데 달이 비었으면 "26.02 대비" */
function tradeDeltaViews(trades: HubTrade[]): Record<string, MonthDeltaView> {
  const bases = tradeDeltaBases(trades, ALL_BANDS);
  const out: Record<string, MonthDeltaView> = {};
  for (const t of trades) out[t.ym] = monthDeltaView(t.ym, bases.get(t.ym));
  return out;
}

/* ===== SEO — 단지명 title/description, 비로그인 열람 허용 (index 대상) ===== */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id: rawId } = await params;
  /* [#51] 슬러그 장식 제거 — 조회 계층은 언제나 순수 id 만 받는다
     (장식이 섞인 id 가 decodeComplexId 에 들어가면 "없음"으로 위장된다). */
  const id = pureIdFromParam(decodeURIComponent(rawId));
  /* 사실 우선: 존재하지 않는 단지는 목업 메타 대신 noindex 안내.
     여기 try/catch 로 실패를 null 로 바꾸던 자리다. getComplexById 는 없는
     단지에만 null 을 주고 조회 실패는 던지도록 일부러 만들어졌는데(그 함수
     주석 참고), 그 설계를 이 catch 가 되돌리고 있었다 — 실재하는 단지가
     장애 몇 초 때문에 "찾을 수 없습니다" + noindex,nofollow 로 나갔다.
     이제 던지게 둔다: 본문과 똑같이 5xx 가 되고, 크롤러는 "나중에 다시 오라"로
     읽는다. 404·noindex 는 정말 없는 단지에만 남는다. */
  const row: ComplexRow | null = await loadComplexRow(id);
  if (!row) {
    /* ⚠ 알려진 한계(2026-08-10 실측): loading.tsx 스트리밍 때문에 없는 단지도
       HTTP 200 으로 나간다(소프트 404). generateMetadata 의 notFound() 로도
       상태 코드를 바꿀 수 없음을 봇 UA 포함으로 확인했다 — 200 이 먼저 커밋된다.
       noindex 가 색인 유입을 막고 있으므로 당장의 방어는 유효하다. 진짜 404 를
       원하면 loading 경계 위에서 존재 확인이 필요하다(구조 변경 — 워크오더). */
    return {
      title: "단지 없음 | 내집나우",
      description: "없는 단지 · 주소 확인 · 단지 찾기",
      robots: { index: false, follow: false },
    };
  }

  const name = row.name;
  /* [1081 · #9] 시·구가 같은 도시(원주시·청주시 …)는 한 번만 — 예전엔 "원주시 원주시 명륜동"(설명·OG·주소에 전부) */
  const region = axisRegionName(row.city, row.district) || "지역";
  /* [995] 읍면동 — 본문(loadView)과 같은 순수 함수·같은 address 라 값이 같다 */
  const emd = parseDong(row.address);
  /* [1009 · C] "시세 준비 중" → "실거래 없음" — 첫 화면과 같은 말(실거래만 있는 곳에 "시세" 낱말을 쓰지 않는다).
     이 값은 거래 없는 단지의 공유 카드(OG 이미지 쿼리)에 그대로 실린다. */
  let price = "실거래 없음";
  let delta = "";
  /* .catch(() => []) 로 삼키던 자리다. 실패하면 price 가 "시세 준비 중"으로
     남고 그 문자열이 OG 이미지 쿼리에 그대로 실려, 공유 카드가 "아직 시세를
     안 만들었다"고 단정했다 — 사실은 못 읽은 것뿐이다. 본문도 실패하면 던지므로
     메타데이터도 똑같이 던진다. */
  /* 본문(line ~527)과 **반드시 같은 인자**여야 한다 — loadTxHistory 는 cache() 라
     인자가 다르면 렌더 안에서 두 번 조회하고, 메타데이터와 본문이 다른 값을 말한다.
     canonical_id 를 쓰는 이유는 본문 쪽 주석 참고. */
  /* [995] 면적대는 본문이 base 시점에 띄우는 섹션 로더(loadAreaBands, React cache)를
     같은 인자(순수 id)로 부른다 — 추가 질의 없이 같은 약속을 받는다. 3초 공유 예산을
     넘기거나 실패하면 null 로 접고 설명에서 평형 숫자만 뺀다(실패 로그는 섹션
     컴포넌트 ComplexAreaBands 가 한 번 남긴다 — 여기서 또 적지 않는다).
     실거래(8초 예산)와 나란히 기다리므로 메타데이터 해석 시간은 늘지 않는다. */
  /* [1009 · C] 한 건 단위 매매(loadDeals)도 같이 — 제목·설명·공유 카드의 숫자를 첫 화면 대표가와 맞춘다.
     본문과 같은 인자(canonical_id)라 React cache 적중이고, 행은 loadTxHistory 가 읽은 공용 행이라 추가 질의 0.
     실패·예산 초과는 null → 예전 월평균 문구로 접는다(메타데이터 때문에 페이지가 실패하지 않게). */
  /* [1053] 실거래에도 본문과 같은 8초 예산(SIDE_SECTION_BUDGET_MS)을 건다. 예전엔 예산 없이 기다려서, 본문이
     8초에 접은 뒤에도 메타데이터가 읽기 타임아웃(최대 45초)까지 렌더를 붙들 수 있었다. 넘기면 던진다 — 본문도
     같은 실패에 던지므로(loadView) 결과는 같은 5xx 이고, 캐시에는 아무것도 쓰지 않는다. 같은 약속(React cache)을
     기다리는 것이라 질의는 늘지 않는다. */
  /* [1222 · 6] 넘기거나 실패하면 **던지지 않는다**(null = 모른다) — 본문(loadView)도 이제 같은 실패에 그리고 판 수명을 2분으로
     줄인다. 메타데이터만 던지면 화면 전체가 다시 오류 화면이 된다. 모를 때는 값 없는 제목 · 가격 없는 공유 카드 · index 유지. */
  const metaTxBudget = startDeadline(SIDE_SECTION_BUDGET_MS);
  const [txMeta, bands, metaDeals]: [ComplexTransactionRow[] | null, AreaBandRow[] | null, HubDeal[] | null] =
    await Promise.all([
      Promise.race([loadTxHistory(row.canonical_id, TX_HISTORY_MONTHS), metaTxBudget.expired])
        .then(
          (d): ComplexTransactionRow[] | null => d,
          (): ComplexTransactionRow[] | null => null,
        )
        .finally(() => metaTxBudget.done()),
      withSectionBudget(loadAreaBands(id)).then(
        (d) => d,
        () => null,
      ),
      withSectionBudget(loadDeals(row.canonical_id)).then(
        (d) => d,
        (): HubDeal[] | null => null,
      ),
    ]);
  const txUnknown = txMeta === null;
  const tx: ComplexTransactionRow[] = txMeta ?? [];
  /* [1222 · 6] 못 읽었으면 "실거래 없음"이라고 단정하지 않는다(공유 카드 큰 숫자) — 낱말만 */
  if (txUnknown) {
    price = "실거래가";
    /* 본문은 성공했어도 제목 · 설명이 가격 없이 나간 판이다 — 7일 얼리지 않는다(같은 렌더 · 같은 수명 장치) */
    await shortenComplexPageLife(id, ["메타데이터 실거래 실패"]);
  }
  const latest = tx.length > 0 ? tx[tx.length - 1] : null;
  /** "▲ 1.2%" — 보합·비교 불가면 "" (설명 문장·OG 카드가 각자 조립) */
  let deltaPct = "";
  if (latest) {
    /* [1009 · C 리뷰] 대표가가 없을 때의 폴백 — 그 달 평균(면적 혼합)만. 예전엔 "▲ 15.8% 전월비"를 붙였는데, 면적 혼합
       평균끼리이고 앞 달이 비면 두세 달 전과의 비교였다(월별 줄 기준 달 주석 — lib/complex/month-delta). */
    price = formatManwon(latest.avg_manwon);
  }
  /* [1009 · C] 제목·설명·공유 카드 = 첫 화면 대표가(HubPriceHero 와 같은 hubHeadline). 예전 값은 "그 달 평형 혼합 평균 ·
     혼합 평균끼리의 전월비"라, 실측 헬리오시티 공유 카드가 "30.9억 ▲ 15.8% 전월비"(8월 4건 84·110㎡ vs 7월 11건 39·59㎡ 포함)
     인데 들어오면 첫 화면은 "29억 6,750만원 ▼0.8%"였다 — 방향까지 반대. 대표가가 없으면(한 건 목록이 비었거나 실패) 예전 문구. */
  const head: HubHeadline | null =
    latest && metaDeals && metaDeals.length > 0
      ? hubHeadline(metaDeals, new Date(), { capped: metaDeals.length >= COMPLEX_DEALS_ROW_CAP })
      : null;
  /** 설명 괄호 — 이 가격이 무엇의 값인지(lib/complex/hub-meta, 테스트 hub-price-1009). [1055] 제목에는 더 붙이지 않는다(60자 안) */
  let descNote: string | null = null;
  /** 공유 카드 큰 숫자 — 언제나 짧은 표기(한 건의 정밀 표기는 카드에서 두 줄로 떨어진다) */
  let ogPrice: string | null = null;
  if (head) {
    const m = hubMetaPrice(head);
    price = m.price;
    ogPrice = m.ogPrice;
    deltaPct = m.deltaPct;
    delta = m.ogDelta;
    descNote = m.descNote;
  }

  /* [945 · 실사용50 #24] 타이틀에 최신 실거래가·시점 — 검색결과에서
     "잠실엘스 실거래가"를 찾는 사람에게 클릭 전에 답의 존재를 보여준다.
     값은 위에서 이미 읽은 월별 집계의 최신월 평균(추가 조회 없음) — 시점을
     같이 적어 오래된 값이 현재가로 읽히지 않게 한다. 거래 없는 단지는
     수치 없는 기본 타이틀(없는 값을 타이틀에 지어내지 않는다).
     [1009 · C] 대표가(head)가 있으면 제목 괄호는 "84㎡ 26.7~8월 6건 평균"(titleNote), 없을 때만 이 월평균·최신월. */
  const ymLabel = ymShortLabel(latest?.yyyymm);
  /* [995] 검색 의도 "단지명 시세/실거래/평형" — 제목에 읍면동·평형, 설명에 최근 12개월
     건수·평형별 최근가·세대수·준공을 싣는다. 값이 없는 조각은 통째로 뺀다("undefined"·
     빈 괄호 금지). 12개월 창은 오늘(KST) 기준 달력이다 — 거래가 있는 달만 행으로
     오므로 "마지막 12행"이 아니라 달력으로 센다(countDealsInWindow). */
  const now = kstParts(Date.now());
  const nowYm = now ? `${now.year}${String(now.month).padStart(2, "0")}` : "";
  const n12 = countDealsInWindow(tx, nowYm, 12);
  const bandsText = areaBandTitle(bands, bandPriceLabel, 2);
  const emdPrefix = emd ? `${emd} ` : "";
  /* [1054] "시세" → 실거래 낱말(이 화면의 가격은 전부 국토부 실거래 · 1009·C 표기 표준을 제목·JSON-LD 까지)
     [1055] 제목을 60자 안으로 — 괄호 설명(평형·기간·건수)과 "평형별 실거래·거래 이력"까지 붙여 56~70자라 검색 결과에서
     읍면동·브랜드가 잘렸다. 괄호 설명은 설명(description)에 그대로 있다. */
  const title = latest
    ? `${name} 실거래가 ${price} · ${emdPrefix}실거래·거래 이력 | 내집나우`
    : `${name} ${emdPrefix}실거래·매물·임장노트 | 내집나우`;
  const placeLabel = `${region}${emd ? ` ${emd}` : ""}`;
  const priceNote = [ymLabel ? `${ymLabel} 신고분` : null, deltaPct ? `전월비 ${deltaPct}` : null]
    .filter(Boolean)
    .join(", ");
  const description = latest
    ? [
        descNote
          ? `${placeLabel} ${name} 최근 실거래가 ${price}(${descNote})`
          : `${placeLabel} ${name} 최신 실거래 평균 ${price}${priceNote ? `(${priceNote})` : ""}`,
        n12 > 0 ? `최근 12개월 ${n12}건` : null,
        `평형별 ${bandsText || "실거래"}`,
        row.households ? `${row.households.toLocaleString("ko-KR")}세대` : null,
        row.build_year ? `${row.build_year}년 준공` : null,
        "이웃 임장노트",
      ]
        .filter(Boolean)
        .join(" · ") + "."
    : `${placeLabel} ${name} 단지 홈 · 실거래가 · 매물 · 이웃 임장노트 · 안전 진단`; /* [1029 · 20] 낱말 꼴 · "실거래 시세" 바로잡음 */
  // 동적 OG 이미지 — 실데이터 값 URL 인코딩 (metadataBase 기준 절대화)
  // [995] 지역 줄에 읍면동까지("서울 송파구 잠실동") — 카드 템플릿은 그대로다.
  const ogQuery = new URLSearchParams({ name, price: ogPrice ?? price, region: placeLabel });
  if (delta) ogQuery.set("delta", delta);
  /* [997] 평형별 최근가 칩(설명과 같은 2개) — 공유 카드에서도 검색 의도("평형")에 답한다 */
  if (bandsText) ogQuery.set("bands", bandsText.split(" · ").slice(0, 3).join("|"));
  const ogImageUrl = `/api/og/complex?${ogQuery.toString()}`;

  // G6: 단지 허브는 사이트맵 URL 의 대부분(2.5만 건)을 차지하는 롱테일 랜딩이다.
  // canonical 이 없으면 `?utm_...`·중복 진입 경로마다 별개 URL 로 색인돼 신호가 쪼개진다.
  //
  // N-fix(2026-08-05): 여기서 `row.id` 를 쓰고 있었다. kapt 매칭이 되면 id 가
  // `kapt.A10027336` 으로 바뀌는데, 사이트맵은 (region_name, complex_name) 만 가진
  // 집계 MV 에서 만들어져 그 형태를 낼 수 없다. 그래서 제출 URL 과 canonical 이
  // 갈라졌고, 구글은 제출 URL 을 "대체 페이지(적절한 표준 태그 있음)"로 처리해
  // 색인하지 않았다. 실측 30%(약 7,700개 URL).
  // canonical_id 는 kapt 매칭 여부와 무관하게 항상 name-id 라 사이트맵과 일치한다.
  const alternates = seoAlternates(complexCanonicalPath(row));

  /* 선별 색인 — 실거래가 한 건도 없는 단지는 "시세 준비 중 · 거래 없음 · 노트 0"
     만 남는 템플릿 페이지다. 이런 URL 을 2만 개 색인 요청하면 크롤 예산을 태우고
     사이트 전체 품질 평가를 끌어내린다(구글 scaled content abuse).
     follow 는 유지해서 내부 링크는 계속 따라가게 둔다.
     tx 는 위에서 이미 읽었으므로 추가 조회가 없다. 거래가 들어오는 순간
     자동으로 색인 대상이 된다 — 별도 배치가 필요 없다. */
  /* [1040 · seo.thin_content] "한 건이라도" → 최근 12개월에 1건 이상이거나 창(24개월) 안에 3건 이상.
     옛 거래 1~2건만 남은 단지는 그래프·평형별 표가 서지 않는 얇은 화면이다. 사이트맵 기준(전 기간 3건 + 최근 12개월 거래)은
     이 조건보다 좁다 — 사이트맵에 실린 단지가 noindex 로 나가는 일은 없다(lib/seo/complex-index-policy). */
  const windowDeals = tx.reduce((s, r) => s + (r.deal_count || 0), 0);
  /* [1222 · 6] 실거래를 못 읽은 판(2분 수명)은 색인 여부를 바꾸지 않는다 — noindex 를 내면 실재 단지가 다음 크롤(≈2일)까지 빠진다 */
  const hasSubstance = txUnknown || (tx.length > 0 && complexPageIndexable(windowDeals, n12));

  return {
    title,
    description,
    robots: hasSubstance
      ? { index: true, follow: true }
      : { index: false, follow: true },
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical as string,
      siteName: "내집나우",
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${name} 실거래가 카드`,
        },
      ],
    },
    /* [995] 트위터 카드 — OG 만 있으면 X 는 작은 summary 카드로 접는다. 큰 이미지 카드는
       twitter:card 를 명시해야 나온다(다른 상세 페이지 /listings·/town/news 와 같은 모양). */
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function ComplexHubPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  /* [#51] 장식 슬러그 제거 — 아래 전 조회가 순수 id(base64·kapt)만 쓰게 한다 */
  const complexId = pureIdFromParam(decodeURIComponent(id));
  /* 신선도 라벨은 row 에 의존하지 않는다 — 본문 로드와 병렬로 받는다.
     (직렬이면 이 페이지의 3단 직렬 최악이 그만큼 더 길어진다.) */
  const [v, freshness, rowForFacts] = await Promise.all([
    loadView(complexId),
    // 데이터 신선도 라벨(#21) — 조회 실패 시 null → 캡션 미표시
    getMarketFreshnessDateLabel(),
    /* [1007] 대장 보강행 — loadView 안의 같은 React cache 약속(추가 조회 0). 실패는 loadView 쪽이 던진다. */
    loadComplexRow(complexId).catch((): ComplexRow | null => null),
    /* [1007] 매매 원표본 창 — 대표행(base, enrich 전)이 오는 즉시 띄운다(canonical_id 는 enrich 가
       바꾸지 않는다). 본문 2차 파도(enrich+곁다리)와 나란히 돌아 직렬 파도가 늘지 않는다. */
    loadComplexBase(complexId)
      .then((b) => {
        if (b) void loadTradeWindow(b.canonical_id).catch(() => undefined);
      })
      .catch(() => undefined),
  ]);
  // 사실 우선: 존재하지 않는 단지는 목업 대신 404
  if (!v) notFound();
  /* [1089] 실거래 지역 태그 — 실거래 적재가 이 지역을 건드리면 이 화면도 비워진다(lib/complex/region-tag 머리 주석).
     지역은 이름 id(canonical_id) 안의 값 = 실거래 region_name. 데이터 캐시 읽기 한 번 · 화면 수명(7일)은 그대로. */
  const nameId = decodeNameIdSafe(rowForFacts?.canonical_id ?? complexId);
  await tagComplexPageRegion(nameId?.region, nameId?.name);
  /* [1007 · P2] 전세가율·자료 완성도 — 지도 패널과 같은 규칙(buildComplexFacts). 재료는 위에서
     이미 띄운 로더들(전월세 원표본·임장노트·매매 원표본 창)이라 여기서 기다리기만 한다. */
  const facts = await loadHubFacts({
    row: rowForFacts,
    complexId,
    name: v.name,
    city: v.city,
    dong: v.dong,
  });

  /* [1009 · C] 대표 실거래가(AI 분석과 같은 규칙) · 평형별 추이 · 최근 실거래 목록 — loadView 가 이미 받은 공용 행.
     실거래 조회가 실패했으면 부르지 않는다(같은 행이라 같이 실패한다 — "없음"으로 그리지 않는다). */
  const txFailed = v.loadFailures.includes("실거래");
  const deals: HubDeal[] | null = txFailed
    ? null
    : await withSectionBudget(loadDeals(rowForFacts?.canonical_id ?? complexId)).catch((): HubDeal[] | null => null);
  /* 월별 이력은 있는데 한 건 목록만 비면(키가 안 풀림 등) "거래 없음"이라 단정하지 않는다 — 모른다(null) */
  const dealsKnown: HubDeal[] | null =
    deals && (deals.length > 0 || v.priceSeries.length === 0) ? deals : null;
  const nowDate = new Date();
  /* [1009 · C 리뷰] 읽기 상한에 걸렸으면 가장 이른 달을 비교 기준에서도 뺀다(그래프와 같은 기간) */
  const dealsCapped = (dealsKnown?.length ?? 0) >= COMPLEX_DEALS_ROW_CAP;
  const headline: HubHeadline | null = dealsKnown ? hubHeadline(dealsKnown, nowDate, { capped: dealsCapped }) : null;
  /* [1024] 평형별 월평균 시계열(hubSeries → PriceTrendChart/ScrubLine)은 본문 그래프(TxTrendSection — 타입별 월 중앙값 +
     거래량 + 신고가/신저가, complex-v2-model.buildTxTrendData)로 대체했다. hubSeries 는 lib 에 그대로 남아 있다. */
  const dealTuples = dealsKnown ? recentDealTuples(dealsKnown, 60) : [];
  /* 요약 탭 첫 카드 — 예전엔 "AI 요약"이라 적힌 칸에 규칙으로 이은 문장(면적 혼합 월평균·전월비)이 있었다.
     AI 가 쓴 글이 아니고, 첫 화면 대표가와 다른 숫자를 말했다. 지도 단지 패널과 같은 한 줄(facts.summaryLine —
     있는 숫자만)에 대표가 문장을 앞세운다. 둘 다 없으면 예전 문장. */
  /* [1029 · 4] 낱말 꼴 — "최근 실거래가 10억 1,167만원 · 전용 59㎡ 최근 6건 평균 · 25.01 거래 6건 평균 대비 ▲3억 2,800만(48%)" */
  const headlineLine =
    headline?.kind === "rep"
      ? [
          `최근 실거래가 ${formatEokMan(headline.priceManwon, { unit: "만원" })} · ${
            headline.basis === "band" ? headline.bandLabel : `전용 ${headline.unitM2}㎡`
          } 최근 ${headline.sampleSize}건 평균`,
          headline.base
            ? changeLabel({
                curr: headline.priceManwon,
                base: headline.base.avgManwon,
                since: baseSince(headline.base).replace(/보다$/, " 대비"),
                unit: "manwon",
              })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : headline?.kind === "single"
        ? `최근 실거래 ${formatEokMan(headline.priceManwon, { unit: "만원" })} · 한 건`
        : null;
  /* [1015 · 규칙 D] 대시(—) 잇기 금지 · [1029 · 4] 조각은 가운뎃점으로 */
  const summaryBody =
    facts.summaryLine || headlineLine
      ? [headlineLine, facts.summaryLine].filter(Boolean).join(" · ") +
        ` · ${SUMMARY_BASIS}`
      : v.aiBody;
  /* 계산기 프리필 — 첫 화면 대표가와 같은 숫자(없으면 최근 달 평균) */
  const calcManwon =
    headline?.priceManwon ??
    (v.priceSeries.length > 0 ? Math.round(v.priceSeries[v.priceSeries.length - 1]?.avgManwon ?? 0) : 0);

  /* [995] 지역 허브 id·라벨("서울 송파구") — 브레드크럼 칩·JSON-LD 탐색경로·"시장 보기"
     알약이 같은 값을 쓴다(resolveRegionId 주석 참고). */
  const regionId = resolveRegionId(v.city, v.dong);
  const regionLabel = axisRegionName(v.city, v.dong) || v.dong;
  /* [1058 · C2] 후기·토론의 단지 키 = canonical_id(name-id · kapt URL 로 열려도 같은 값). 틀린 사실: `v.id === complexId` 로
     실단지를 가렸는데 K-apt 대장에 연결된 단지는 enrich 가 v.id 를 `kapt.A…` 로 바꿔 정규 주소에서 그 비교가 늘 거짓 —
     거주민 후기·단지 토론 섹션이 그 단지들에서 영영 안 그려졌다. 목업(mock-1)·해독 안 되는 id 는 그대로 숨긴다. */
  const socialId = rowForFacts?.canonical_id ?? complexId;
  const socialOk = complexId !== "mock-1" && decodeComplexId(socialId) !== null;
  /* [1083] 읍면동 칩 → 법정동 실거래 페이지(/dong/<지역>/<동>). 지역은 정규 id 에 든 market_transactions.region_name 그대로 —
     이 단지가 그 동 집계(search_complex_mv · 같은 parseDong 규칙)에 들어 있으니 주소가 산다. 해독 안 되면 예전 앵커. */
  const dongHref = (() => {
    const dec = decodeComplexId(socialId);
    return dec && v.emd ? dongPath(dec.region, v.emd) : null;
  })();
  /* [1095 · 기능] 이 단지가 낀 비교 조합(/complex/compare · 1,119쌍) — 인근 단지 옆 "단지 비교" 칩. 7일 데이터 캐시 한 벌(lib/dong/landing) ·
     실패는 빈 배열. 비교 화면은 그동안 "비교 담기" 트레이와 사이트맵에서만 닿았다 */
  const pairLinks = await (() => {
    const dec = decodeComplexId(socialId);
    return dec ? loadComplexPairLinks(dec.region, dec.name) : Promise.resolve([]);
  })();
  /* [1086 · 서울 3D] 서울 단지는 3D 동네 지도로(이 단지를 고른 채로 연다 · focus = 지도 API 와 같은 단지 주소 규칙) */
  const map3dHref = (() => {
    const dec = decodeComplexId(socialId);
    return dec && v.emd && map3dSupported(dec.region) ? map3dPath(dec.region, v.emd, complexHrefFromNames(dec.region, dec.name)) : null;
  })();
  /* [1057 · B8] 단지 토론 범위 — 토론 지역·해독 가능한 id 일 때만(아니면 null) */
  const talkScope = socialOk ? talkScopeForComplex(socialId, regionId) : null;

  /* JSON-LD — 이 페이지가 설명하는 실체는 "단지 하나"다.
     G6 이전엔 ApartmentComplex(@id 있음)와 별도의 Residence(@id 없음) 두 노드를
     같이 내보내 같은 건물이 서로 다른 두 엔티티로 읽혔다. 하나로 합치고,
     Residence 쪽에만 있던 좌표·읍면동을 ApartmentComplex 로 옮겼다.
     값은 전부 페이지가 이미 가진 실데이터 — 없으면 필드 자체를 넣지 않는다. */
  const complexAddress = v.infoRows.find((r) => r.label === "주소")?.value ?? null;
  /* JSON-LD 에는 확인된 값만 넣는다. "시세 준비 중"·"조회 실패" 같은 상태
     문구가 priceRange 로 새 나가면 구조화 데이터가 곧 거짓말이 된다. */
  /* [1009 · C 리뷰] priceRange·FAQ = 첫 화면 대표가(제목·공유 카드와 같은 hubMetaPrice). 대표가가 없을 때만 예전 월평균 */
  const complexPriceRange = headline
    ? hubMetaPrice(headline).price
    : v.metric.price && !/준비|수집|실패|없음|\?/.test(v.metric.price)
      ? v.metric.price
      : null;

  /* [1006 · E] 인용 요약 재료 — 전부 loadView 가 이미 읽은 값이다(추가 질의 없음).
     priceSeries 는 과거→최신 정렬(toView). 12개월 창은 메타데이터와 같은 달력 규칙
     (countDealsInWindow, 오늘 KST 기준). 실거래 조회 실패면 요약을 만들지 않는다 —
     "조회 실패"를 인용 문장에 실을 수는 없다. */
  const latestPoint = v.priceSeries.length > 0 ? v.priceSeries[v.priceSeries.length - 1] : null;
  const nowKst = kstParts(Date.now());
  /* [1055] 연차는 한국 연도 — 서버 UTC 연도면 1월 1일 00~09시(KST) 재생성이 작년 연차를 7일 캐시했다 */
  const nowYmForSummary = nowKst ? `${nowKst.year}${String(nowKst.month).padStart(2, "0")}` : "";
  const citable = buildComplexCitableSummary({
    name: v.name,
    regionLabel: regionLabel,
    emd: v.emd,
    latestYm: latestPoint?.ym ?? null,
    latestAvgManwon: latestPoint?.avgManwon ?? null,
    latestDealCount: latestPoint?.dealCount ?? null,
    deals12m: countDealsInWindow(v.priceSeries, nowYmForSummary, 12),
    households: v.households,
    buildYear: v.buildYear,
    txFailed: v.loadFailures.includes("실거래"),
    /* [1007] 2~4번째 문장은 패널 한 줄 요약과 같은 조각(complex-facts) — 두 화면이 같은 숫자를 말한다 */
    fragments: facts.summaryFragments,
  });
  /* dateModified = 국토교통부 실거래 마지막 적재 성공일(market_ingest_log) — 렌더 시각이 아니다.
     캡션이 없으면(조회 실패) 날짜도 넣지 않는다. */
  const dataModifiedIso = freshnessLabelToIsoDate(freshness);

  const complexJsonLd = [
    /* WebPage + speakable — 아래 <section data-ai-summary> 를 가리킨다. 요약이 없으면
       speakable 도 넣지 않는다(없는 셀렉터를 가리키지 않는다). */
    webPageJsonLd({
      path: `/complex/${encodeURIComponent(complexId)}`,
      name: `${v.name} 실거래가·임장노트`,
      description: citable?.text ?? null,
      dateModified: dataModifiedIso,
      speakableSelectors: citable ? [AI_SUMMARY_SELECTOR] : [],
      mainEntityId: complexEntityId(complexId),
    }),
    complexResidenceJsonLd({
      id: complexId,
      name: v.name,
      address: complexAddress,
      // 시/도는 addressRegion. 읍면동(emd)이 있으면 그것이 addressLocality 이고,
      // 없으면 예전처럼 dong(=row.district, 시군구)을 둔다 — [995]
      regionName: v.city,
      locality: v.dong,
      dong: v.emd,
      lat: v.lat,
      lng: v.lng,
      households: v.households,
      priceRange: complexPriceRange,
    }),
    /* 예전엔 여기에 { name: v.dong } 이 끼어 있었다. 동 이름만 있고 갈 수 있는
       페이지가 없어 item(URL)이 빠졌고, 구글은 이걸 심각 오류로 보고 이 페이지의
       탐색경로를 통째로 무시했다(2026-07-27 Search Console). 링크 없는 라벨은
       탐색경로의 단계가 아니다.
       [995] 지역 허브(/region/{id})가 풀리는 단지는 홈 → 지역 → 단지 세 단계 — 세
       항목 모두 URL 이 있다. 안 풀리면 예전 두 단계 그대로(없는 URL 을 지어내지 않는다). */
    breadcrumbJsonLd([
      { name: "홈", url: "/" },
      ...(regionId ? [{ name: regionLabel, url: `/region/${regionId}` }] : []),
      { name: v.name, url: `/complex/${encodeURIComponent(complexId)}` },
    ]),
  ];

  /* [967 · 17] 임장노트 프리필 주소를 한 번만 만든다 — CTA·상단 알약·하단 액션 바·
     내 기록 탭이 전부 같은 주소여야 한다(NoteForm 은 ?apt=&region=&complexId=&lat=&lng=
     를 읽는다). 예전엔 세 곳이 각자 조립해 좌표가 빠지는 곳이 있었다. */
  const noteHref = (() => {
    const params = new URLSearchParams({ apt: v.name });
    if (v.dong) params.set("region", v.dong);
    if (complexId) params.set("complexId", complexId);
    if (typeof v.lat === "number" && typeof v.lng === "number") {
      params.set("lat", String(v.lat));
      params.set("lng", String(v.lng));
    }
    return `/notes/new?${params.toString()}`;
  })();
  /* [992 · A1] 하단 바 세 번째 칸: 전문가 상담(/town/experts, 보관) → 이 단지 AI 분석.
     다요인 분석 아래 "이 단지 AI 분석 받기"([1108] · 예전 ComplexNotesNewsAi)와 같은 목적지(분석 허브가 complexId 를 받는다). */
  const analysisHref = `/analysis?complexId=${encodeURIComponent(complexId)}`;

  /* [1008 · Q] 호가 점검 — 실거래가 있거나(없음이 확인되지 않았거나) 할 때만 입구를 둔다.
     거래가 한 건도 없는 단지에 "호가 점검"을 걸면 누른 뒤 "비교할 거래 없음"만 남는다. */
  const showAsking = v.priceSeries.length > 0 || v.loadFailures.includes("실거래");
  /* 호가 점검 API 키 — 실거래 조회 키는 name-id(canonical_id). kapt URL 로 열린 단지도 같은 키로 */
  const askingApiId = rowForFacts?.canonical_id ?? complexId;


  /* ── [1024 · 단지 상세 v2] 시안 재료 — 전부 이미 띄운 로더의 값(추가 질의 0) ───────────────────────────
     · 전월세 월별(loadRentHistory — loadHubFacts 가 같은 인자로 이미 기다렸다 → React cache 적중)
     · 매매 한 건(dealsKnown) → 타입 탭·월 중앙값·신고가/신저가·최근 실거래 표·레일 요약
     · 관리비는 MgmtFeeCard 가 kapt 코드로 따로 읽는다(없으면 카드 생략) */
  const region = sectionRegionLabel(v.city, v.dong);
  const rentHist = await withSectionBudget(loadRentHistory(region, v.name)).catch(() => null);
  /* [1028] 직거래·등기 표식 — 못 읽으면(실패·예산 초과) 표식 없이 예전 그대로 그린다 */
  /* [1043 · 성능] 표식 조회와 해제 행 조회를 함께 띄운다 — 서로 무관한 두 조회가 줄을 서 있었다(처음 열리는 단지의 직렬 왕복 하나).
     실패·예산 초과의 뜻은 그대로다: 표식 없음(null) · 해제 없는 표(null → recentRows). */
  const dealKey = rowForFacts?.canonical_id ?? complexId;
  const [dealMarks, dealsWithCancelled] = dealsKnown
    ? await Promise.all([
        withSectionBudget(loadDealMarks(dealKey)).catch(() => null),
        withSectionBudget(getComplexDeals(dealKey, { includeCancelled: true })).then(
          (d): HubDeal[] | null => d,
          (): HubDeal[] | null => null,
        ),
      ])
    : [null, null];
  const dealsForV2: HubDeal[] = applyDealMarks(dealsKnown ?? [], dealMarks);
  const recentRows = recentDealRows(dealsForV2, 10);
  /* [1025 · #8] 최근 실거래 **표**만 해제 신고 행을 같이 본다(취소선 + "해제" 배지 — recentDealRows 가 신고가에서 뺀다).
     대표가·추이·머리 사실 줄(recentRows[0])은 기본 경로(해제 제외) 그대로. 해제 행 조회가 실패·예산 초과면 해제 없는 표. */
  const recentRowsWithCancelled = dealsWithCancelled
    ? recentDealRows(applyDealMarks(dealsWithCancelled, dealMarks), 10)
    : recentRows;
  /* 이번 달(KST) — 못 구하면(이론상) 가장 최근 계약월로 대신한다(빈 문자열로 달 산술을 하지 않는다) */
  const nowYmV2 = nowYmForSummary || recentRows[0]?.ym || "";
  const trend = txFailed ? null : buildTxTrendData(dealsForV2, rentHist?.months ?? null, nowYmV2);
  const repType = trend?.types[0] ?? null;
  /* 가장 최근 계약(전 타입) — 머리 사실 줄 "최근 계약 YYYY-MM-DD" */
  const latestDeal = recentRows[0] ?? null;
  const thisYear = nowYmV2.slice(0, 4);
  const dealsThisYear = thisYear ? dealsForV2.filter((d) => d.ym.startsWith(thisYear)).length : 0;
  const median3 = repType && nowYmV2 ? recentMedian(dealsForV2, nowYmV2, 3, repType.key) : null;
  /* [1219 · 31] 표의 "내 평형만" — 거래 가장 많은 타입(그래프 기본 타입)의 최근 6건. 표와 같은 재료(해제 행 포함 · 같은 순서) */
  const tableBand = repType
    ? {
        key: Number(repType.key),
        rows: recentDealRows(
          (dealsWithCancelled ? applyDealMarks(dealsWithCancelled, dealMarks) : dealsForV2).filter(
            (d) => areaTypeKey(d.area) === repType.key,
          ),
          6,
        ),
      }
    : null;
  /* [1219 · 27 · 30] 최근 실거래가 한 줄(위에 붙는 한 줄 · PC 레일 요약 카드) — 머리 사실 줄과 같은 한 건(latestDeal) */
  const latestPrice = latestDeal ? formatEokMan(latestDeal.man) : null;
  const railStats: RailStat[] = [];
  /* [1101 · 같은 사실 한 번] 레일 첫 칸 "최근 실거래 · ㎡ / 값 / 날짜 · 층"은 뺐다 — 바로 옆 그래프 머리(최근 실거래 · 날짜 · 층 · 값)와
     그 아래 표 첫 줄이 같은 한 건을 이미 말한다(운영 고덕국제신도시금호어울림 3억 9,900만이 한 화면에 세 번). 레일은 그래프에 없는 값만. */
  if (median3?.medianMan != null && repType) {
    railStats.push({
      key: "median3",
      label: "매매 중앙 · 3개월",
      value: formatEokMan(median3.medianMan),
      sub: `${median3.count}건 · ${repType.areaM2}㎡`,
    });
  }
  /* [1115 · 같은 사실 한 번] 레일 "전세가율" 칸은 뺐다 — 본문 전세가율 · 갭 카드(JeonseGapCards)가 같은 값(같은 재료 facts.jeonseRatio)을 계산식과 함께 말한다 */
  if (dealsThisYear > 0) {
    railStats.push({ key: "year", label: `${thisYear} 거래`, value: `${dealsThisYear.toLocaleString("ko-KR")}건`, sub: "매매 · 해제 제외" });
  }
  /* [1054] 읽기 상한(COMPLEX_DEALS_ROW_CAP)에 걸린 대단지는 "1,000건 · 20XX-XX 부터"가 사실이 아니다 — 받은 행의
     가장 이른 달일 뿐이고 그 앞에 더 있다. 상한이면 "이상"(+)으로 적고 시작 달은 적지 않는다.
     [1215 · 2] 머리 사실 두 줄("국토교통부 실거래 21-01 부터 · 매매 282건 · 전월세 422건 / 최근 계약 …") → 칩 하나("매매 282 · 전월세 422").
     출처 · 시작 달은 푸터(headNote) · 최근 계약일은 바로 아래 그래프 머리("최근 실거래 · 26.10.31")가 말한다(같은 사실 한 번). */
  const headCount = txFailed
    ? "실거래 불러오기 실패"
    : dealsForV2.length > 0 || (rentHist?.totalCount ?? 0) > 0
      ? /* [1218 · 28] 문장 꼴 — 건수 뒤 "건" */
        `매매 ${dealsForV2.length.toLocaleString("ko-KR")}${dealsCapped ? "+" : ""}건${rentHist ? ` · 전월세 ${rentHist.totalCount.toLocaleString("ko-KR")}건` : ""}`
      : "신고된 실거래 없음";
  const headNote = txFailed
    ? null
    : [
        dealsCapped ? "국토교통부 실거래 · 매매 건수는 읽기 상한 이상" : trend?.firstYm ? `국토교통부 실거래 ${shortYm(trend.firstYm)}부터` : null,
        latestDeal ? `최근 계약 ${shortYm(latestDeal.ym)}${latestDeal.day ? `.${String(latestDeal.day).padStart(2, "0")}` : ""}` : null,
      ]
        .filter(Boolean)
        .join(" · ") || null;
  /* [1215 · 3] K-apt 값이 둘 이하(은마: 준공만)면 따로 선 카드("준공 · 48년차 1979") 대신 제목 아래 칩 — 셋 이상이면 예전 8칸 격자 */
  const overviewChips = overviewCompactCells(
    rowForFacts ?? { households: v.households, building_count: null, build_year: v.buildYear, parking_per_hh: null, heating: null, builder_name: null },
    { nowYear: nowKst?.year },
  );
  /* [1215 · 33] 같은 동네 비교 칩 — 이 단지가 낀 비교 조합 중 거래 많은 하나(/complex/compare). 전체 목록은 아래 인근 단지 */
  const topPair = pairLinks[0] ?? null;
  /* [1036 · 밀도] 머리글 부제 = 주소 하나(도로명 우선). 지번 주소·K-apt 코드는 아래 "데이터 출처" 접힘(ComplexFactsCard)에 */
  const headSub = [v.spec.roadAddress?.trim() || v.spec.address?.trim() || null].filter(Boolean).join(" · ");
  const jibunExtra =
    v.spec.roadAddress?.trim() && v.spec.address?.trim() && v.spec.roadAddress.trim() !== v.spec.address.trim()
      ? `지번 ${v.spec.address.trim()}`
      : null;

  /* [1218 · 28] 머리 사실 = 문장 한 줄("1,615세대 · 2017년 · 매매 207건") — 칩 셋을 걷었다. 비교 조합은 줄 끝 작은 글 링크 */
  const regionKey = decodeComplexId(complexId);
  const headFactLine = [...(overviewChips ?? []).map(headFactText), headCount].join(" · ");
  /* [1218 · 30] 호가 점검 머리 한 줄 — 같은 면적대 최근 12개월(3건 미만이면 24개월) 매매의 건수 · 중앙값 · 범위. 서버 값(추가 조회 0) */
  const askingSummary = showAsking && !txFailed && nowYmV2 ? askingSummaryLine(dealsForV2, nowYmV2) : null;

  /* [1213 간결 · 35] 하단 행동 = 채움 하나(노트 쓰기) + 둘째 단추 둘(비교 담기 · 호가 점검) — 데스크톱 레일(ComplexRail)과 같은 셋.
     "지도에서 보기"는 위치 지도 카드의 "크게 보기 ›" · 매물 탭 지도 단추와 같은 곳이라 걷었다 · 여정 입구는 상단 메뉴가 맡는다. */
  /* [1230 · B4] 다음 행동 하나가 또렷하게 — "노트 쓰기" → "이 단지 노트 쓰기"(무엇에 쓰는지). 셋째 단추(호가 점검)가 있으면 채움은 한 줄을
     다 쓰고 둘째 둘이 아래 줄(폰 3칸에서는 이름이 두 줄로 꺾였다). 레일 · 폰 하단 바도 같은 이름 */
  /* [1253 · E44] 관심·알림 키 = 이름 id(canonical_id). K-apt 매칭 단지는 v.id 가 `kapt.…` 인데 알림 크론(watchlist-new-tx ·
     price-alerts)이 그 id 를 풀지 못해 건너뛰었다 — 하트 · 알림 단추 · 하단 바가 한 키를 쓴다(운영 관심 단지 2건 · kapt id 0건) */
  const watchId = rowForFacts?.canonical_id ?? v.id;
  const cta = (
    <div className="grid grid-cols-2 gap-2">
      {/* 연결성: 단지명·지역·단지ID·좌표 프리필로 임장노트 작성 진입 */}
      <Link href={noteHref} className={`btn-primary btn-cta rounded-lg p-3 text-center t-body ${showAsking ? "col-span-2" : ""}`}>
        이 단지 노트 쓰기
      </Link>
      {/* [1253 · E44] 비교 담기(실사용 없음 · lib/nav/hidden-entries) 자리에 관심 + 가격 알림 단추 하나 */}
      <WatchAlertCta complexId={watchId} complexName={v.name} source="complex" />
      {showAsking && (
        <a href="#asking-check" className="btn-secondary inline-flex items-center justify-center rounded-lg p-3 text-center t-body">
          호가 점검
        </a>
      )}
    </div>
  );

  /* [1087] 셸은 layout.tsx 가 그린다(로딩 스켈레톤과 한 벌만) — 여기는 셸 안쪽만 */
  return (
    <>
      {/* JSON-LD(ApartmentComplex + Breadcrumb) — 단지 하나를 한 노드로 기술 */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(complexJsonLd) }}
      />

      {/* 최근 본 단지 기록 (localStorage nz_recent_complexes · 목업 폴백은 미기록) */}
      <RecentComplexRecorder id={v.id} name={v.name} region={v.dong} />

      {/* [968 · 2] fold — 첫 화면(브레드크럼·머리·개요 스트립)은 767px 이하에서 rise-in 지연 리빌을 끈다 */}
      <div className="fold">
        {/* [1215 · 1] 브레드크럼 = 작은 글 한 줄(지역 › 동 · 3D 동네) — 예전 칩 셋(지역 · "동 실거래 ›" · "3D 동네 ›")이 제목보다 먼저 한 줄을 차지했다.
            주소는 그대로: [995] 시군구 = 지역 허브 · [1083] 읍면동 = 법정동 실거래(/dong) · [1086] 서울 3D 동네 지도 */}
        <nav aria-label="위치" className="rise-in flex flex-wrap items-center gap-x-1.5 t-caption text-text-3">
          <Link
            href={regionId ? `/region/${regionId}` : `/map?region=${encodeURIComponent(v.dong)}`}
            className="tap-line font-bold text-text-2 no-underline hover:text-primary"
          >
            {regionLabel}
          </Link>
          {v.emd && <span aria-hidden="true">›</span>}
          {v.emd &&
            (dongHref ? (
              <Link
                href={dongHref}
                prefetch={false}
                title={`${v.emd} 아파트 실거래`}
                className="tap-line font-bold text-text-2 no-underline hover:text-primary"
              >
                {v.emd}
              </Link>
            ) : v.nearby.length > 0 ? (
              <a href="#nearby-complexes" className="tap-line font-bold text-text-2 no-underline">
                {v.emd}
              </a>
            ) : (
              <span className="font-bold text-text-2">{v.emd}</span>
            ))}
          {map3dHref && (
            <>
              <span aria-hidden="true">·</span>
              <Link
                href={map3dHref}
                prefetch={false}
                title={`${v.emd} 3D 동네 지도`}
                className="tap-line no-underline hover:text-primary"
              >
                3D 동네 ›
              </Link>
            </>
          )}
        </nav>

        {/* [1024] 머리 — 흰 면 PageHead(소유자가 시안을 봤으므로 네이비 머리를 이 모양으로). 아이콘 칩 + 단지명 + 주소 한 줄 |
            관심·공유(·거리뷰), 아래 실측 캡션 줄(있는 값만). */}
        <PageHead
          className="mt-3"
          icon="building"
          title={v.name}
          sub={headSub || `${v.dong}${v.city && v.city !== v.dong ? ` · ${v.city}` : ""}`}
          inlineActions
          actions={
            <>
              {/* [1218 · 26] 머리 단추 = 아이콘 둘(관심 · 공유 · 이름은 aria-label) — "더보기"(카카오톡 · 거리뷰)를 걷었다.
                  카카오톡은 폰 "공유"의 시스템 공유 시트가 같은 길 · 거리뷰는 위치 지도 카드 "크게 보기" 옆. */}
              {/* [1215 · 49] 비로그인도 관심 단지 3곳까지 이 기기에 — 로그인이면 원래 단추 그대로 */}
              <GuestWatchGate complexId={watchId} complexName={v.name} icon>
                <WatchlistButton complexId={watchId} complexName={v.name} variant="icon" />
              </GuestWatchGate>
              {/* [1046] 공유 링크에 출처 표시 — 관리자 트래픽의 '공유 유입'과 가입 채널('공유 링크')이 이 값을 센다.
                  지금 화면 경로는 그대로 두고 쿼리만 바꾼다(정규 URL 은 canonical 이 지킨다). */}
              <ShareLinkButton
                url="?utm_source=share&utm_medium=complex"
                title={`${v.name} 실거래가·임장노트`}
                variant="icon"
                className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-text-1"
              />
            </>
          }
          facts={
            /* [1218 · 28] 사실 문장 한 줄(세대 · 준공 · 거래 건수) + 끝에 비교 조합 작은 글 링크 — 예전 칩 셋
               [1229 · A2] 아래 배지 한 줄 — 이 단지가 오늘의 실거래 신고가 · 거래 많은 표에 들 때만(화면 밖 API · ComplexDealBadges) */
            <>
            <p className="m-0 t-sub text-text-2 tabular-nums">
              {headFactLine}
              {topPair && (
                <>
                  {" · "}
                  <Link
                    href={topPair.href}
                    prefetch={false}
                    title={`${v.name} · ${topPair.other} 비교 · 두 단지 최근 12개월 매매 ${topPair.pairTradeCount.toLocaleString("ko-KR")}건`}
                    /* [1232 · G9] 회색 글자 링크 → 파란 글자 링크(본문 속 링크 규칙) — 둘레 글(text-2)과 대비 1.4:1 이라 링크로 안 보였다(운영 접근성 검사) */
                    className="tap-line font-bold text-primary no-underline"
                  >
                    {topPair.other} 비교 ›
                  </Link>
                </>
              )}
            </p>
            <ComplexDealBadges complexId={complexId} />
            </>
          }
        />
        {/* [1219 · 28] 관심 등록 뒤 한 줄 권유(가격 알림 · 로그인 · 단지마다 한 번) — 붙은 뒤에만 선다 */}
        <WatchAlertHint complexId={watchId} />
        {/* [1219 · 27] 머리 끝 표식 — 이 줄이 화면 위로 지나가면 위에 단지명 · 최근가 한 줄이 붙는다(ComplexMiniBar) */}
        <div id="complex-head-end" aria-hidden="true" />
        {headNote && <FooterNote label="실거래">{headNote}</FooterNote>}

        {/* [1024] 개요 스트립 8칸 — K-apt(세대·동·준공·주차/세대·승강기·난방·건설사·관리). 없는 값은 "—" */}
        {!overviewChips && (
          <ComplexOverviewStrip
            row={rowForFacts ?? { households: v.households, building_count: null, build_year: v.buildYear, parking_per_hh: null, heating: null, builder_name: null }}
            nowYear={nowKst?.year}
          />
        )}

        {/* [1101 · 첫 화면] 인용 요약 카드는 최근 실거래 표 아래로 내렸다 — 폰 첫 화면에서 가격(그래프 머리)보다 먼저 서서 대표가를
            한 화면 아래로 밀었고, 그래프 머리 · 표가 같은 달 숫자를 다시 말했다(운영 폰 캡처 2026-11-02). 글 · speakable 은 그대로. */}
      </div>
      {/* [968 · 2] fold 끝 */}

      {/* 본문 | 오른쪽 레일(lg) — 시안 cx-grid. [체크] lg:grid 의 base 는 grid-cols-1 · 사이드바 트랙은 minmax(0,1fr) */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
        <div className="min-w-0">
          {/* [1024] 타입 탭(폰 sticky) → 매매|전세|월세 → 기간 칩 → 추이 그래프(월 중앙값 선·거래량 막대·신고가▲·신저가▼) */}
          {/* [1091 · 같은 사실 두 곳 금지] 실거래가 없거나 못 읽은 단지에서 이 자리의 안내 카드("… 실거래 없음" · "불러오기 실패")는
              머리 줄(신고된 실거래 없음)과 바로 아래 최근 실거래 표의 빈 상태가 같은 말을 이미 한다 — 한 화면에 같은 문장이 셋이었다
              (운영 실측 성원대치2단지). 그래프는 실거래가 있을 때만, 없으면 아무것도 그리지 않는다. */}
          {trend && <TxTrendLazy data={trend} complexName={v.name} />}

          {/* [1024] 최근 실거래 표 — 신고가 배지 · 해제 취소선. "전체 N건"은 실거래 탭(?tab=price) */}
          <RecentDealsTable
            rows={recentRowsWithCancelled}
            total={txFailed ? null : dealsForV2.length}
            allHref={`${rowForFacts ? complexCanonicalPath(rowForFacts) : `/complex/${encodeURIComponent(complexId)}`}?tab=price`}
            failed={txFailed}
            /* [1108] 국토부 실거래 이력 — 표 아래 링크 한 줄(예전엔 본문 중간의 카드 한 장) */
            historyHref={v.txHref ?? null}
            /* [1213 간결 · 33] 그래프가 먼저 — 그래프가 있으면 표는 머리 한 줄(펼치기) 뒤로 */
            collapsed={Boolean(trend)}
            /* [1219 · 31] "내 평형만" 토글 하나(거래 가장 많은 타입) */
            band={txFailed ? null : tableBand}
          />
          {/* [1229 · A4] 단지 → 다음 행동 — 같은 시군구 신고가 · 최근 실거래 카드(이 단지 빼고 최대 4장 · 화면 밖 API). 없으면 칸째 없음 */}
          {regionKey && (
            <RegionDealCardsLazy
              region={regionKey.region}
              exclude={regionKey.name}
              title="같은 동네 최근 실거래"
              className="mt-3"
              /* [1256 · B] 받는 동안 같은 높이의 틀(제목 · 빈 줄 4) — 서버에서 그려 넘긴다(첫 번들 밖) */
              fallback={
                <RegionDealCardsShell title="같은 동네 최근 실거래" className="mt-3" busy>
                  <DealRowListSkeleton />
                </RegionDealCardsShell>
              }
            />
          )}

          {/* [1024] 전세가율 · 갭 — 같은 재료(complex-facts 6개월 중앙값, 전 타입) */}
          <JeonseGapCards jeonse={facts.jeonseRatio} reason={facts.jeonseRatioReason} />

          {/* [1024] 관리비 — complex_mgmt_fee 가 있을 때만 카드 */}
          <MgmtFeeCard kaptCode={rowForFacts?.kapt_code ?? v.spec.kaptCode} />

          {/* [#96] 학교·지하철 — [1213 간결 · 36] 아래 "주변" 한 칸(ComplexAround)의 첫 칩으로 옮겼다 */}

          {/* 면적대·지역 대비 — [995] id="area-bands" 앵커. [968 · 7] cv-auto */}
          <div id="area-bands" className="cv-auto mt-3 grid scroll-mt-24 grid-cols-1 gap-3 lg:grid-cols-2">
            <ComplexAreaBands complexId={complexId} compact />
            <RegionRelative complexId={complexId} compact />
          </div>

          {/* [1008 · Q] 호가 점검 — 머리말은 서버 HTML, 펼침 버튼만 클라이언트, 본체·데이터는 펼칠 때.
              [1218 · 30] 머리 아래 결과 한 줄(askingSummaryLine) · "열기/접기" → "호가 넣기" 한 번(접기 없음) */}
          {showAsking && (
            <section id="asking-check" aria-labelledby="asking-check-title" className="rise-in-1 mt-3 scroll-mt-24">
              <div className="card flex flex-wrap items-center justify-between gap-x-3 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-2.5">
                <div className="min-w-0 flex-1">
                  <h2 id="asking-check-title" className="flex flex-wrap items-center gap-x-1 t-section text-ink">
                    호가 점검
                    <Explain
                      term="hoga"
                      body="호가가 같은 면적대 최근 실거래 사이 어디쯤인지"
                      how={[
                        /* [1213 간결] 설명 줄은 낱말 꼴 한 줄씩 */
                        "같은 면적대 최근 12개월 매매(3건 미만이면 24개월) 최저·중앙값·최고 사이 위치",
                        "적정가·목표가 아님 · 층·향·수리 상태 미반영",
                        "해제된 거래 제외 · 3건 미만이면 위치 표시 안 함",
                      ]}
                      source="국토교통부 실거래가"
                    />
                  </h2>
                  {/* [1218 · 30] 결과 한 줄은 펼치지 않아도 보인다(서버 HTML) — 단추는 내 호가를 넣는 입력만 연다 */}
                  {askingSummary && <p className="m-0 mt-0.5 t-sub text-text-2 tabular-nums">{askingSummary}</p>}
                </div>
                <AskingCheckToggle apiId={askingApiId} />
              </div>
            </section>
          )}

          {/* 데이터 신선도 캡션(#21) — market_ingest_log 최근 성공 기준 */}
          <MarketFreshnessLine label={freshness} className="rise-in-1 mt-1.5" />

          {/* [1210 · 34] 단지를 보면 바로 4가지 AI 판정 한 줄씩(규칙 판정 · 화면에 들어올 때 한 번 받는다).
              [1213 간결 · 34] 단지 화면의 판정은 이 칸 하나 — 아래 결과 요약(투자 점수 · 판단 카드 · "AI 종합 진단 받기 ›")은 걷었다(ComplexInsightView) */}
          <ComplexAiVerdictsLazy complexId={complexId} className="mt-3" />

          {/* [OPT-48] 허브 2.0 결과 요약(라이브 컨텍스트) + [1048] AI 다요인 분석(심리 · 뉴스 · 관심도 · 거래량 · 추이 · 추세 · 매물·공급 · 금리).
              [1089] 둘 다 사람이 볼 때 따로 받는다(ComplexInsightPanels → /api/complex/insight) — 같은 자리 · 같은 마크업.
              이 단지 월별 건수 · 주력 평형 월 중위는 위 거래 그래프 값을 그대로 넘긴다(새 조회 0). */}
          <ComplexInsightPanels
            complexId={rowForFacts?.canonical_id ?? v.id}
            regionName={axisRegionName(v.city, v.dong)}
            series={trend ? { yms: trend.yms, counts: trend.all.counts, mainValues: trend.types[0]?.values } : null}
          />
          {/* [1108 → 1213 간결] 이 단지 AI 입구는 위 "AI 한 줄 판정" 칸 하나(줄마다 그 도구 화면) — 예전엔 아래 임장노트 카드 안
              "AI 분석" 소제목 + 단추가 하나 더 섰다(AI 진입 12 → 3 · 화면당 입구 하나). 폰 하단 바의 AI 칸(analysisHref)은 그대로. */}

          {/* 요약·실거래·노트 탭([1218 · 31] 다섯 → 셋 · 이야기 + 내 기록 = 노트 · 매물은 요약 아래) — [1024] 그래프·최근 실거래 목록은 위 본문이 맡는다(priceChart null · summaryDeals false).
              실거래 탭(면적대 필터·정렬·월별 표·계산기)은 그대로. */}
          <div className="mt-3">
            <ComplexHubTabs
              /* [1230 · B6] 빈 제목 — 탭 이름 "요약"이 곧 제목(같은 낱말 두 번 금지) */
              aiTitle=""
              aiBody={summaryBody}
              listingsLabel={v.listingsLabel}
              tradesWire={v.tradesWire}
              notes={v.notes}
              notesFailed={v.notesFailed}
              notesWriteHref={v.notesWriteHref}
              /* [967 · 15] 내 기록 탭의 API 조회 키 — 순수 id */
              complexId={complexId}
              altComplexId={v.id !== complexId ? v.id : undefined}
              complexName={v.name}
              noteHref={noteHref}
              priceRegion={axisRegionName(v.city, v.dong) || undefined}
              loanRegion={loanRegionFromRegionName(axisRegionName(v.city, v.dong)) ?? undefined}
              listings={v.listings}
              priceChart={null}
              latestAvgManwon={calcManwon}
              deals={dealTuples}
              dealsFailed={txFailed}
              tradeDeltas={dealTuples.length === 0 ? tradeDeltaViews(v.trades) : undefined}
              summaryDeals={false}
              /* [1107] 요약 = 숫자 네 칸(대표가 · 비교 · 12개월 매매 · 전세 중앙) — 준공 · 세대 · 전세가율은 위 개요 · 카드가 말한다 */
              summaryTiles={buildSummaryTiles({ headline, tradeSummary: facts.tradeSummary, rentSummary: facts.rentSummary }).filter(
                /* [1115 · 같은 사실 한 번] "최근 실거래가"(대표가)는 위 결과 요약 첫 칸 · 그래프 머리가 같은 값을 말한다 — 요약 탭은 그 밖의 칸만 */
                (t) => t.key !== "price",
              )}
            />
          </div>

          {/* [1108 · 단지 상세 A안] 아래쪽 묶음 순서 — 실거래(위) → 분석(다요인 · AI 입구 하나) → 전월세 → 기록(임장노트 · 후기 · 토론 한 자리)
              → 동네(관련 기사 · 인근 단지+비교 · 정비사업 · 입주물량 · 전문가) → 읽을거리 → 출처. 예전엔 임장노트 카드 · 거주민 후기 ·
              단지 토론이 세 머리로 흩어져 각각 "없음"으로 비었고, 인근 단지와 비교 칩이 같은 상대 단지를 두 번 말했다. */}
          {/* [#94 잔여] 전월세 실거래 이력(월별 표) — 실거래 묶음의 끝 */}
          <ComplexRentSection region={region} name={v.name} trades={dealsKnown} />

          {/* 기록 — 임장노트(서버 HTML) · 거주민 후기 · 단지 토론(지연 조각)을 칩 한 줄로.
              후기는 실단지(정규 name-id 로 해독되는 단지)에만([1058 · C2] 키는 socialId) · 토론은 수도권 토론 지역의 해독 가능한 단지만([1057 · B8]) */}
          <ComplexRecordsSection
            complexId={complexId}
            name={v.name}
            region={v.dong}
            reviews={socialOk ? <ComplexReviewsLazy complexId={socialId} complexName={v.name} /> : null}
            talk={
              talkScope ? (
                <div id="complex-talk" className="flex scroll-mt-24 flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                    <span className="t-caption text-text-3">이 단지 토론 · 새 글 30초마다</span>
                    <Link href={`/talk?region=${encodeURIComponent(talkScope.regionId)}`} className="tap-line t-sub font-bold text-primary no-underline">
                      {talkScope.regionName} 토론 ›
                    </Link>
                  </div>
                  <ComplexTalkLazy scope={talkScope} />
                </div>
              ) : null
            }
          />

          {/* 동네 — 관련 기사(자동수집 · 1044 분리 유지) */}
          <ComplexRelatedNews name={v.name} region={v.dong} />

          {/* 인근 단지 + 단지 비교(#34 · 1095 → 1108 한 목록) — lg 에서는 오른쪽 레일이 같은 조각을 보인다(폰·태블릿만). [995] #nearby-complexes 앵커 */}
          {(v.nearby.length > 0 || pairLinks.length > 0) && (
            <section id="nearby-complexes" className="cv-auto rise-in-5 mt-6 scroll-mt-24 max-md:mt-3 lg:hidden" aria-labelledby="nearby-complexes-title">
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 id="nearby-complexes-title" className="t-section text-ink">
                  인근 단지
                </h2>
                {v.nearby.length > 0 && (
                  <span className="t-sub text-text-3">
                    {v.nearbyLabel} · {v.nearby.length}곳
                  </span>
                )}
              </div>
              <div className="card rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-2.5">
                <ComplexNearby nearby={v.nearby} pairs={pairLinks} label={v.nearbyLabel} />
              </div>
            </section>
          )}

          {/* [1047] 위치 · 주변 지도 — 폰·태블릿(데스크톱은 오른쪽 레일 맨 위). 숨은 쪽은 지도를 만들지 않는다(media) */}
          {typeof v.lat === "number" && typeof v.lng === "number" && (
            <div className="mt-6 max-md:mt-3 lg:hidden">
              <ComplexAreaMapLazy lat={v.lat} lng={v.lng} name={v.name} buildYear={v.buildYear ?? null} media="mobile" />
            </div>
          )}

          {/* [1213 간결 · 36] 주변 = 학교 · 역(#96) · 정비사업(D3) · 입주 예정(D4) 한 칸 · 칩 한 줄(빈 것은 빠진다) */}
          <ComplexAround lat={v.lat} lng={v.lng} name={v.name} sigungu={v.dong} city={v.city} />
          {/* [1047] 이 지역 인증 전문가 — 승인된 사람이 없으면 그리지 않는다 */}
          {/* [1144] 이 지역 전문가 홍보(무료 100일 또는 프로 구독 중인 인증 전문가 · "홍보" 표시) */}
          <RegionExpertPromo sigungu={v.dong} city={v.city} />
          <NearbyExperts sigungu={v.dong} city={v.city} />

          {/* [1083] 읽을거리 · 용어 — 가이드 2 · 용어 2([1108] 4 · 4 → 2 · 2 — 단지 화면 끝의 안내 링크는 둘씩이면 길이 난다) */}
          <ComplexReadMore />

          {/* [1006 · E] 인용 가능한 요약(GEO) — 서버 HTML 에 "어디의 무엇이 언제 기준 얼마"가 완결 문장으로 있어야 AI 검색이
              이 페이지를 출처로 댈 수 있다. data-ai-summary 는 위 WebPage JSON-LD 의 speakable.cssSelector 가 가리키는 자리.
              실거래가 없거나 조회 실패면 섹션 자체가 없다(껍데기 금지).
              [1215 · 6] 화면 위쪽은 숫자 카드만 — 네 줄 문장 카드는 페이지 끝(데이터 출처 위) 작은 글 한 단으로 내렸다.
              숨기지 않는다(서버 HTML · 보이는 글 그대로 · speakable 유지). 2~4번째 문장 · 기준은 푸터(Fineprint). */}
          {citable && (
            <section
              data-ai-summary=""
              id="ai-summary"
              aria-label={`${v.name} 실거래 요약`}
              className="mt-6 scroll-mt-24 px-1 max-md:mt-3"
            >
              <p className="m-0 t-caption text-text-3">{citable.sentences[0]}</p>
              <Fineprint className="mt-1" label="기준 · 출처">
                {citable.sentences.slice(1).join(" ")}
                {citable.sentences.length > 1 ? " · " : ""}국토교통부 실거래 단순 평균 · 매물 호가 아님 · 집계 내집나우(naezipnow.com)
              </Fineprint>
            </section>
          )}

          {/* [1015 · 규칙 J] 페이지 맨 끝 "데이터 출처" 접힘 하나 */}
          {(() => {
            const faq: FaqItem[] = [];
            if (headline) {
              faq.push({ q: `${v.name} 최근 실거래가는 얼마인가요?`, a: hubFaqPriceAnswer(v.name, headline) });
            } else if (complexPriceRange && v.metric.priceYm) {
              faq.push({
                q: `${v.name} 최근 실거래가는 얼마인가요?`,
                a: `${v.name}의 ${v.metric.priceYm} 실거래 평균은 ${v.metric.price}입니다(그 달 거래 전체 평균 · 평형 혼합). 매물 호가가 아닌 국토교통부에 신고된 실거래 기준이며, 면적대별 실거래가는 위 면적대별 표에 있습니다.`,
              });
            }
            if (typeof v.households === "number" && v.households > 0) {
              faq.push({
                q: `${v.name}는 몇 세대 단지인가요?`,
                a: `${v.name}는 ${v.dong}에 위치한 총 ${v.households.toLocaleString("ko-KR")}세대 단지입니다 (공동주택 공공데이터 기준).`,
              });
            }
            const sources = [
              ...(v.priceSeries.length > 0 || txFailed ? ["국토교통부 아파트 매매 실거래가 신고(해제 신고 제외)"] : []),
              ...(facts.completeness.have.includes("rent") ? ["국토교통부 전월세 실거래 신고"] : []),
              ...(v.households || v.spec.kaptCode ? [`공동주택 단지 정보(K-apt) · 공공데이터포털${v.spec.kaptCode ? ` · ${v.spec.kaptCode}` : ""}`] : []),
              /* [1036 · 밀도] 머리글에서 내려온 지번 주소 */
              ...(jibunExtra ? [`${jibunExtra} · 국토교통부 실거래 신고 주소`] : []),
              ...(v.buildYear ? ["준공연도 · 국토교통부 실거래 신고분"] : []),
            ];
            return (
              <ComplexFactsCard
                facts={facts}
                noteHref={noteHref}
                spec={v.spec}
                faq={faq}
                sources={sources}
                embedId={v.priceSeries.length > 0 ? complexId : null}
              />
            );
          })()}

          {/* 태블릿 CTA — id 는 하단 액션 바의 감시 대상([967 · 17]). lg 는 레일이 맡는다.
              [1249 · 디자인 11] 폰에서는 걷었다 — 하단 바(관심 · 호가 · 비교 · AI · 노트 쓰기)가 같은 넷을 늘 맡고, 페이지 끝에 같은 단추 셋이
              또 있었다. 폰에서 이 칸은 display:none 이라 감시 대상이 화면에 들어오지 않아 바가 끝까지 남는다 */}
          <div id="complex-actions-bottom" className="rise-in-4 mt-4 hidden md:block lg:hidden">
            {cta}
          </div>
        </div>

        {/* [1024] 데스크톱 오른쪽 레일 — 요약 4칸 · 행동 3개 · 인근 단지 · AI 브리핑 · 광고 */}
        <ComplexRail
          stats={railStats}
          complexId={complexId}
          name={v.name}
          region={v.dong}
          noteHref={noteHref}
          /* [1219 · 30] 레일 맨 위에 붙는 요약 — 최근 실거래가 한 줄 + 노트 쓰기 */
          latest={
            latestDeal && latestPrice
              ? {
                  price: latestPrice,
                  typeM2: latestDeal.typeM2,
                  sub: `${shortYm(latestDeal.ym)}${latestDeal.day ? `.${String(latestDeal.day).padStart(2, "0")}` : ""}${
                    latestDeal.floor != null ? ` · ${floorLabel(latestDeal.floor)}` : ""
                  }`,
                }
              : null
          }
          askingHref={showAsking ? "#asking-check" : null}
          nearby={v.nearby}
          pairs={pairLinks}
          nearbyLabel={v.emd && v.nearbyLabel.startsWith(v.emd) ? v.emd : v.dong}
          briefingRegion={v.dong ?? v.city ?? ""}
          location={typeof v.lat === "number" && typeof v.lng === "number" ? { lat: v.lat, lng: v.lng, buildYear: v.buildYear ?? null } : null}
          watchId={watchId}
        />
      </div>

      {/* [1015 · 규칙 G] 페이지 끝 광고 1 */}
      {/* [1040] 거래 3건 미만(창 24개월)인 얇은 화면에는 광고 칸을 두지 않는다 — 건수를 못 읽었으면 예전대로 */}
      {complexShowsAds(v.dealCount) && (
        <AdZone placement="page_bottom" seed={1} plan={null} className="mt-6 max-md:mt-3" />
      )}

      {/* [1253 · E45] 깔때기 "단지 보기" 비콘 — 그리는 것 없음 · 코드는 화면이 뜬 뒤 받는다 */}
      <ComplexViewBeacon complexId={watchId} />

      {/* [967 · 17] 모바일 하단 액션 바 — 관심·노트 쓰기·호가 점검·AI 분석. 하단 CTA 블록이 화면에 있으면 숨긴다 */}
      <MobileActionBarLazy
        complexId={watchId}
        complexName={v.name}
        noteHref={noteHref}
        analysisHref={analysisHref}
        askingHref={showAsking ? "#asking-check" : undefined}
        region={v.dong}
        sentinelIds={["complex-actions-bottom"]}
        /* [1219 · 27] 머리를 지나면 위에 붙는 한 줄 — 같은 때 따로 받는다(첫 로드 JS 밖) */
        mini={{ name: v.name, price: latestPrice, typeM2: latestDeal?.typeM2 ?? null, sentinelId: "complex-head-end", hideWhileId: "tx-trend" }}
      />
    </>
  );
}
