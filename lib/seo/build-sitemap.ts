import { DEFAULT_DESKTOP_ORIGIN } from "@/lib/platform-shell";
import "server-only";

import type { MetadataRoute } from "next";
import { logger } from "@/lib/log";
import { listPublicNotes } from "@/lib/inspection/store-db";
import { glossaryPaths } from "@/lib/seo/glossary-terms";
import {
  listBandSitemapEntries,
  listComplexSitemapEntries,
  periodToDate,
} from "@/lib/seo/sitemap-entries";
import { complexCanonicalPathFromNames } from "@/lib/complex/complex-store";
import { isArchivedPath } from "@/lib/seo/archived-routes";
import { weekSlugFor } from "@/lib/applyhome/calendar";
import { REGION_CATALOG } from "@/lib/region/catalog";
import { ACTIVE_AI_TOOL_IDS } from "@/lib/ai/ai-tools";
import { complexIndexTier, kstYm, tierInSitemap } from "@/lib/seo/complex-index-policy";
import { NEWS_TAGS } from "@/lib/news/tags";
import { GUIDES } from "@/lib/guides/catalog";
import { complexChunkRange } from "@/lib/seo/sitemap-slugs";

/**
 * 단지 사이트맵에 실을 최소 매매 실거래 건수.
 *
 * 1 = "거래가 한 건이라도 있는 단지만". 페이지의 noindex 조건(실거래 이력 0건)과
 * 같은 선이다. 색인률이 안정되면 3~5 로 올려 더 좁힐 수 있다.
 */
const SITEMAP_MIN_TRADE_COUNT = Number(process.env.SITEMAP_MIN_TRADE_COUNT ?? 1);

/* 사이트맵 본문 생성 — 정적 공개 라우트 + 공개 임장노트 + 단지 + 지역 + 실거래 구간.
   DB 조회 실패(env 미설정 등) 시 그 블록만 비우고 나머지는 그대로 낸다.

   ── G6 에서 바뀐 것 ────────────────────────────────────────────
   1) 단지 URL: searchComplexes() 는 내부 `.limit(800)` 때문에 5,147개 단지 중
      수백 개만 냈다. complex_sitemap_source 뷰로 전부 싣는다.
   2) lastModified: 예전엔 전 URL 에 `new Date()` 를 찍었다. 매 크롤마다 모든
      페이지가 방금 바뀌었다고 주장하는 셈이라, 크롤러 입장에선 신호가 아니라
      잡음이다(그리고 사실이 아니다). 이제는 확인된 갱신 시각이 있는 URL 에만
      적고, 없으면 아예 생략한다 — <lastmod> 는 선택 항목이다.
   3) changeFrequency: 삭제. Google 은 이 값을 무시한다고 명시했고, 우리가 적던
      "weekly" 는 근거 없는 추측이었다. priority 는 우리 쪽 상대 중요도 표현이라
      사실 주장이 아니므로 유지한다.

   ── 왜 app/sitemap.ts 가 아니라 이 모듈 + 라우트 핸들러인가 (실측 근거) ────
   메타데이터 규약(app/sitemap.ts)에서는 캐시 방식이 두 가지뿐이었고 둘 다 틀렸다.

   (a) `dynamic = "force-dynamic"`: 미들웨어가 붙인 크롤러 캐시 정책이 Next 자체
       헤더에 덮여 `public, max-age=0, must-revalidate` + `x-vercel-cache: MISS`
       로 나갔다. 크롤이 올 때마다 5,615개 URL(약 980KB)을 DB 조회 네 번으로
       새로 만들고 있었다.
   (b) `revalidate = 3600`: 캐시는 붙었지만 생성 시점이 **빌드 타임**으로 옮겨갔다.
       빌드 환경에는 SUPABASE_SERVICE_ROLE_KEY 가 없어서 getServiceSupabase() 가
       null 을 주고, 공개노트·단지·지역 세 블록이 통째로 비었다. 실측: 운영
       /sitemap.xml 이 5,615개 → 403개(정적 53 + 실거래 구간 350)로 줄었다.
       실거래 구간만 살아남은 이유는 그 로더만 getReadOnlySupabase() 폴백을
       쓰기 때문이다(lib/market/tx-bands.ts 주석 참고).

   그래서 라우트 핸들러(app/sitemap.xml/route.ts)로 옮겼다. 런타임에 생성하니
   서비스 롤이 항상 있고(= 데이터가 빠지지 않는다), 응답에 Cache-Control 을
   직접 실으니 Next 가 덮지 않는다(= CDN 공유 캐시가 실제로 걸린다). */

const BASE_URL = DEFAULT_DESKTOP_ORIGIN; /* [947] 도메인 단일 소스 */

const STATIC_ROUTES: Array<{ path: string; priority: number }> = [
  { path: "", priority: 1 },
  { path: "/notes", priority: 0.9 },
  { path: "/notes/templates", priority: 0.6 },
  /* /notes/compare 는 개인 비교 화면(noindex) — 사이트맵에서 제외 (항목 46) */
  { path: "/map", priority: 0.9 },
  /* /search 는 noindex(쿼리 화면) — 사이트맵에서 제외 (항목 46a) */
  { path: "/analysis", priority: 0.8 },
  { path: "/analysis/compare", priority: 0.6 },
  /* cycle/price/scenario/portfolio/switch 는 noIndex 데모·시뮬레이션 — 사이트맵에서 제외 */
  { path: "/analysis/timing", priority: 0.6 },
  /* [1110] 임장노트 분석 — AI 분석 허브의 내 임장노트 묶음이 온 자리 */
  { path: "/notes/analysis", priority: 0.5 },
  { path: "/analysis/temperature", priority: 0.6 },
  { path: "/analysis/gap", priority: 0.6 }, // [3차] 전세가율·갭 스크리너 — 실데이터

  { path: "/town", priority: 0.8 },
  { path: "/town/news", priority: 0.7 },
  { path: "/town/library", priority: 0.7 },
  /* [1047] /town/experts 는 여기서 뺐다 — 인증 전문가가 0명인 동안 목록은 noindex 라 정적 목록에 두면 "제출했는데 noindex"
     (seo.asset)가 된다. 인증 전문가가 생기면 loadExpertEntries 가 목록 · 분야 · 프로필을 함께 싣는다. */
  { path: "/town/groups", priority: 0.6 },
  // 단지 Q&A (커뮤니티 질문·답변)
  { path: "/qna", priority: 0.6 },
  // 서울 단지별 실거래 브라우즈 (국토부 실거래가 기반)
  { path: "/complex/browse", priority: 0.8 },
  // 지역 × 면적대·가격대 실거래 랜딩 인덱스 (A5) — 하위는 아래 bandEntries 로 개별 등록
  { path: "/tx", priority: 0.8 },
  // [1083] 법정동 실거래 허브 — 하위는 dongs 섹션으로 개별 등록
  { path: "/dong", priority: 0.7 },
  // 실매물 (집주인 직접·중개사 등록) + 중개사 제휴 안내
  { path: "/listings", priority: 0.8 },
  { path: "/partners", priority: 0.5 },
  // 임장 크리에이터 입점 랜딩 (성장 전략 U4 — 크리에이터 지참 관객 회로)
  { path: "/creators", priority: 0.5 },
  // 임장 가이드 허브 (전략 §4-2 — "임장" 키워드군 소유. 지역 상세는 imjang 섹션)
  { path: "/imjang", priority: 0.7 },
  { path: "/calculator", priority: 0.6 },
  { path: "/today", priority: 0.6 }, // [1224] 오늘의 실거래(거래 많은 · 최근 실거래 · 신고가)
  /* [개선 #6] 계산기 검색 랜딩 분리 — 방문 실측 상위 진입 경로의 키워드 확장 */
  { path: "/calculator/brokerage", priority: 0.6 },
  { path: "/calculator/jeonse-monthly", priority: 0.6 },
  { path: "/calculator/gap", priority: 0.6 },
  { path: "/calculator/rental-yield", priority: 0.6 },
  /* [1230] 취득세·청약 가점·분담금 */
  { path: "/calculator/acquisition-tax", priority: 0.6 },
  { path: "/calculator/subscription-score", priority: 0.6 },
  { path: "/calculator/contribution", priority: 0.6 },
  { path: "/calculator/capital-gains", priority: 0.6 },
  /* [1025 · 담당 S] 살까·빌릴까 — 매매·전세·월세 총비용(app/calculator/rent-vs-buy) */
  { path: "/calculator/rent-vs-buy", priority: 0.6 },
  { path: "/widget", priority: 0.5 }, // N17 — 시세 위젯 배포 안내
  /* [1025 · 브리핑] 중개사·임대인 소개 화면(정적). /complex/[id]/brief 는 noindex 라 싣지 않는다 */
  { path: "/pro", priority: 0.5 },
  // 가이드 (규제·세금 안내 · 계약 체크리스트)
  { path: "/guides", priority: 0.6 },
  { path: "/data-sources", priority: 0.5 },
  { path: "/guides/regulations", priority: 0.5 },
  { path: "/guides/contract", priority: 0.5 },
  { path: "/apply", priority: 0.6 },
  /* [개선 #17] 이번 주 청약 접수 일정 — 매주 스스로 새로워지는 표면 */
  { path: "/apply/calendar", priority: 0.6 },
  { path: "/digest", priority: 0.6 },
  // 정비사업 추적 라이트 — 단계 안내 + 정비사업 뉴스
  { path: "/redevelopment", priority: 0.6 },
  /* [1027] /data/records(공공 부동산 자료 현황)를 뺐다 — 11개 자료가 전부 "연동 대기"·0건이라 페이지도
     noindex 다(app/data/records/page.tsx generateMetadata). 자료가 들어오면 여기 다시 넣는다. */
  // 아파트 입주 예정 물량(공급 캘린더)
  { path: "/supply", priority: 0.7 },
  // 온비드 서울 공매 + 법원경매 물건
  { path: "/auctions", priority: 0.7 },
  // 개발물건 중개 (B2B 디벨로퍼 매칭)
  { path: "/dev-deals", priority: 0.7 },
  { path: "/dev-deals/partners", priority: 0.5 },
  { path: "/dev-deals/fees", priority: 0.4 },
  // 포인트 — [996] /listings/new 는 noindex 작성 폼이라 제출하지 않는다(seo.asset 경보 "제출된 URL 이 noindex")
  { path: "/points/shop", priority: 0.5 },
  // 발견 피드 — 탭바 2번 슬롯·비로그인 랜딩 (감사 P1-11)
  { path: "/subscription", priority: 0.5 },
  /* [990] 결제 수단 고지 — 전자상거래법 고지이자 PG·카드사 심사가 찾는 문서다.
     색인·크롤 경로가 없으면 "사이트에서 확인되지 않는다"는 판정이 되풀이된다. */
  { path: "/subscription/payment-methods", priority: 0.4 },
  { path: "/support", priority: 0.4 },
  { path: "/support/faq", priority: 0.5 }, // N15 — 답이 본문에 실린 FAQ 허브
  { path: "/safety", priority: 0.4 },
  { path: "/methodology", priority: 0.5 }, // G18 — 데이터 방법론 (EEAT·GEO 인용 근거)
  { path: "/glossary", priority: 0.5 }, // S14 — 정의형 용어사전
  { path: "/developers", priority: 0.4 }, // N20 — 공개 집계 JSON API 문서
  { path: "/reports", priority: 0.6 }, // S11 — 월간 실거래 리포트 허브
  { path: "/about", priority: 0.4 }, // G22 — 소개·운영 원칙
  // 법적 고지 허브 + 하위 8종 (감사 P1-11)
  { path: "/legal", priority: 0.3 },
  { path: "/legal/terms", priority: 0.3 },
  { path: "/legal/privacy", priority: 0.3 },
  { path: "/legal/location", priority: 0.3 },
  { path: "/legal/youth", priority: 0.3 },
  { path: "/legal/community", priority: 0.3 },
  { path: "/legal/expert", priority: 0.3 },
  { path: "/legal/fees", priority: 0.3 },
  { path: "/legal/privacy-request", priority: 0.3 },
  /* /login·/signup 은 noindex 계정 흐름 — 사이트맵에서 제외 (항목 46b) */
];

/* ══ N4 — 유형별 로더 ═══════════════════════════════════════════════════
   사이트맵 인덱스 분할(/sitemap.xml → /sitemap-{유형}.xml)을 하려면 블록을
   따로 부를 수 있어야 한다. 그래서 buildSitemap() 안에 인라인으로 있던 블록을
   그대로 함수로 뗐다(로직·우선순위·lastModified 규칙 모두 동일).

   합치는 buildSitemap() 은 없앴다. 인덱스로 바뀐 뒤로 부르는 곳이 없어졌는데,
   "언젠가 쓸지도 모르니 남긴다"는 이유로 두면 다음 사람이 살아 있는 경로로 읽고
   여기만 고친다. 유형별 개수 계측과 "비면 안 되는 블록이 비었다" 경고는
   lib/seo/sitemap-sections.ts 의 buildSitemapIndex() 로 옮겼다 — 실제로 매
   인덱스 요청마다 돌아가는 자리다. */

/**
 * 로더 공통 실패 처리 — **이유를 반드시 남긴다.**
 *
 * 원래 모든 로더가 `catch { return [] }` 였다. 그래서 "조회가 실패했다"와
 * "그 유형의 URL 이 원래 없다"가 호출부에서 완전히 같은 값으로 보였다.
 * 실제 사고: 단지 집계 쿼리가 PostgREST 8초 타임아웃에 걸려 취소되고 있었는데
 * 로그가 한 줄도 안 남아서, /sitemap-complexes.xml 이 503 을 내는 것만 보고
 * 원인을 역추적해야 했다. 25,171개 단지 URL 이 그동안 색인에서 빠져 있었다.
 *
 * ── 2026-07-26: 빈 배열로 바꾸는 것까지 그만둔다 ────────────────────────
 * 로그를 남기게 한 뒤에도 **반환값**은 여전히 `[]` 였다. 필수 유형은 그래도
 * 괜찮았다(0개 = 실패로 보고 503 을 낸다). 문제는 선택 유형이다 —
 * 리포트·공개노트·시장온도·주간 아카이브는 0개가 정상일 수 있어서, 조회 실패로
 * 생긴 `[]` 와 "원래 없음"이 호출부에서 **완전히 같은 값**이 된다. 그러면
 * 사이트맵 인덱스가 그 유형을 조용히 빼 버리고, 크롤러는 그것을
 * "이 URL 들은 이제 없다"로 읽는다. 못 읽은 것을 없어졌다고 광고하는 셈이다.
 *
 * 그래서 이제 실패를 **위로 던진다**. 두 호출부가 각자 맞게 처리한다:
 *   - 자식 라우트(sitemapSectionRoute): 503 + no-store — "지금은 못 준다"
 *   - 인덱스(buildSitemapIndex): 그 유형을 빼지 않고 싣고, 응답을 캐시하지 않음
 * 어느 쪽도 실패를 200 이나 "없음"으로 바꾸지 않는다.
 */
export class SitemapSectionError extends Error {
  readonly sectionName: string;
  constructor(sectionName: string, cause: unknown) {
    super(
      `[sitemap] "${sectionName}" 유형을 만들지 못했습니다 — ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      { cause },
    );
    this.name = "SitemapSectionError";
    this.sectionName = sectionName;
  }
}

async function section(
  name: string,
  load: () => Promise<MetadataRoute.Sitemap>,
): Promise<MetadataRoute.Sitemap> {
  try {
    return await load();
  } catch (e) {
    /* 로그는 여기서 남긴다 — 원인(cause)이 살아 있는 가장 가까운 자리다.
       호출부는 "무엇을 응답할지"만 정하면 된다. */
    logger.error(
      `[sitemap] "${name}" 유형을 만들지 못했습니다 — ${e instanceof Error ? e.message : String(e)}`,
    );
    throw new SitemapSectionError(name, e);
  }
}

/** 정적 라우트는 배포할 때 바뀐다 — 언제였는지 런타임에 알 방법이 없으므로
    lastModified 를 적지 않는다(추측한 날짜보다 없는 편이 정확하다). */
export function loadStaticEntries(): MetadataRoute.Sitemap {
  /* [992 · A1] 보관 경로는 정적 목록에 남아 있어도 싣지 않는다 — 목록 한 곳(archived-routes) */
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.filter((r) => !isArchivedPath(r.path)).map((r) => ({
    url: `${BASE_URL}${r.path}`,
    priority: r.priority,
  }));
  /* [1040 · seo.indexable_unsubmitted] AI 분석 도구 화면(/analysis/ai/<도구>) — 색인 대상(canonical 있음)인데 실려 있지
     않았다. 도구 목록 상수(AI_TOOL_IDS)에서 나오므로 조회가 없고, 도구가 늘면 같이 실린다. */
  /* [1109] 살아 있는 4종만 — 통합된 8종 주소는 308 이라 사이트맵에 싣지 않는다 */
  for (const tool of ACTIVE_AI_TOOL_IDS) {
    entries.push({ url: `${BASE_URL}/analysis/ai/${tool}`, priority: 0.6 });
  }
  /* [#53] 주간 청약 아카이브 — 최근 6주 슬러그(순수 날짜 계산, 조회 0회).
     주가 바뀌면 목록이 한 칸 굴러가고, 오래된 주 URL 은 페이지가 빈 상태를
     정직하게 그리므로 죽은 링크가 아니다. */
  for (let offset = 0; offset >= -5; offset -= 1) {
    entries.push({
      url: `${BASE_URL}/apply/calendar/${weekSlugFor(offset)}`,
      priority: offset === 0 ? 0.6 : 0.4,
    });
  }
  /* [992 · A1] 글감 스레드(/town/prompt/<i>)는 보관 — 사이트맵에서 뺐다 */
  /* [#64] 동네 홈 62곳 — 카탈로그 상수(dynamicParams=false 라 전부 실존) */
  for (const r of REGION_CATALOG) {
    entries.push({ url: `${BASE_URL}/town/${r.id}`, priority: 0.6 });
  }
  /* [#103] 뉴스 태그 허브 20곳 — 큐레이션 상수(dynamicParams=false) */
  for (const t of NEWS_TAGS) {
    entries.push({ url: `${BASE_URL}/town/news/tag/${t.slug}`, priority: 0.5 });
  }
  /* [945 #25] 실전 가이드 10편 — 카탈로그 상수(dynamicParams=false 라 전부 실존) */
  for (const g of GUIDES) {
    /* [1081 · lastmod] 가이드는 catalog 의 updatedAt(YYYY-MM-DD · 글을 고친 날)이 있을 때만 싣는다 — 없는 날짜를 지어내지 않는다 */
    const updated = g.updatedAt ? new Date(`${g.updatedAt}T00:00:00Z`) : undefined;
    entries.push({ url: `${BASE_URL}/guides/${g.slug}`, ...(updated && !Number.isNaN(updated.getTime()) ? { lastModified: updated } : {}), priority: 0.6 });
  }
  return entries;
}

export async function loadNoteEntries(): Promise<MetadataRoute.Sitemap> {
  return section("공개 임장노트", async () => {
    const notes = await listPublicNotes(200);
    const noteEntries: MetadataRoute.Sitemap = notes
      .filter((n) => n.isPublic)
      .map((n) => {
        const at = n.updatedAt ? new Date(n.updatedAt) : null;
        return {
          url: `${BASE_URL}/notes/${n.id}`,
          ...(at && !Number.isNaN(at.getTime()) ? { lastModified: at } : {}),
          priority: 0.7,
        };
      });

    /* N13 — 이달의 공개 임장노트. 위에서 읽은 노트로 그대로 계산한다(같은
       질의를 두 번 던지지 않는다). 기준 미달로 만들어지지 않는 달은
       bestNoteMonthsFrom 이 애초에 내보내지 않으므로, 사이트맵에 404 가
       될 URL 이 실리지 않는다. */
    const { bestNoteMonthsFrom } = await import("@/lib/inspection/best-notes");
    const bestMonths = bestNoteMonthsFrom(notes);
    if (bestMonths.length === 0) return noteEntries;
    return [
      ...noteEntries,
      { url: `${BASE_URL}/notes/best`, priority: 0.6 },
      ...bestMonths.map((m) => ({ url: `${BASE_URL}/notes/best/${m.ym}`, priority: 0.6 })),
    ];
  });
}

/**
 * 프로그래매틱 SEO 핵심 랜딩 — 단지 허브.
 *
 * ── 2026-08-05 두 가지를 고쳤다 ─────────────────────────────────────────────
 *
 * 1) **URL 을 complexCanonicalPathFromNames 로 만든다.**
 *    예전엔 `${BASE_URL}/complex/${c.id}` 로 직접 조립했다. 값 자체는 같지만,
 *    페이지의 canonical 과 "우연히" 같은 문자열일 뿐 강제되는 구조가 아니었다.
 *    실제로 페이지가 kapt 매칭 시 canonical 을 `/complex/kapt.X` 로 바꾸면서
 *    갈라졌고, 제출 URL 30%(약 7,700개)가 "대체 페이지"로 처리돼 색인되지 않았다.
 *    이제 양쪽 다 lib/complex/complex-store.ts 의 같은 함수를 부른다.
 *
 * 2) **거래가 없는 단지는 싣지 않는다.**
 *    상당수 단지 페이지가 "시세 준비 중 · 거래 없음 · 노트 0" 상태다. 이런 URL 을
 *    수만 개 제출하면 크롤 예산을 태우고 사이트 전체 품질 평가를 끌어내린다
 *    (구글 scaled content abuse). 페이지 쪽 generateMetadata 도 같은 조건으로
 *    noindex 를 내므로 둘의 판단이 일치한다 — 사이트맵에 넣어 놓고 noindex 를
 *    내보내는 모순이 생기지 않는다.
 *
 *    기준값은 SITEMAP_MIN_TRADE_COUNT(기본 1)로 조절한다. 거래가 들어오는 순간
 *    자동으로 다시 실리므로 별도 배치가 필요 없다.
 */
export async function loadComplexEntries(): Promise<MetadataRoute.Sitemap> {
  return section("단지", async () => {
    const complexes = await listComplexSitemapEntries();
    /* [1040 · seo.thin_content] 전 기간 3건 이상 + 최근 12개월 거래가 있는 단지만 싣는다(lib/seo/complex-index-policy).
       예전 기준은 "전 기간 1건 이상" 하나라, 이력 백필로 옛 거래가 들어올수록 지금은 거래가 끊긴 단지가 계속 실렸다
       (경보: 32,153곳 중 35.6%가 최근 12개월 3건 미만). 페이지의 색인 조건은 이 기준보다 넓다 — 사이트맵 ⊂ 색인. */
    const nowYm = kstYm();
    const tiers = { full: 0, stale: 0, sparse: 0, none: 0 };
    const eligible = complexes.filter((c) => {
      /* 마지막 계약월을 못 읽었으면(undefined) 최근 거래 기준은 적용하지 않는다 — 건수 기준만 */
      const tier = complexIndexTier(c.tradeCount, c.lastContractYm === undefined ? nowYm : c.lastContractYm, nowYm);
      tiers[tier] += 1;
      return tierInSitemap(tier) && c.tradeCount >= SITEMAP_MIN_TRADE_COUNT;
    });
    const dropped = complexes.length - eligible.length;
    if (dropped > 0) {
      /* 조용히 자르지 않는다. "전부 실었다"로 읽히면 색인률 해석이 틀어진다. */
      logger.info(
        `[sitemap] 단지 ${complexes.length}개 중 ${dropped}개 제외(최근 12개월 거래 없음 ${tiers.stale} · 전 기간 3건 미만 ${tiers.sparse + tiers.none}) — ${eligible.length}개 제출`,
      );
    }
    return eligible.map((c) => ({
      url: `${BASE_URL}${complexCanonicalPathFromNames(c.regionName, c.complexName)}`,
      ...(c.lastModified ? { lastModified: c.lastModified } : {}),
      priority: 0.8,
    }));
  });
}

/**
 * [1081] 단지 사이트맵 조각 — 통짜(loadComplexEntries)와 같은 목록(거래 많은 순)을 5,000개씩 자르고, 앞 조각일수록 priority 를
 * 높인다(1~5,000 → 0.9 · 5,001~10,000 → 0.8 · 나머지 0.7). 2.4만 URL 한 파일(350KB 이상)은 크롤러가 한 번에 다 읽지 않는다 —
 * 거래가 활발한 단지부터 읽히게 순서와 가중치를 준다. 조각이 비면 빈 urlset 을 내지 않고 허브 한 줄(sitemapSectionRoute 규칙).
 */
/* [1082] 조각 6개가 같은 목록을 쓴다 — 따뜻한 람다 안에서는 10분 동안 한 번만 읽는다(크롤러는 인덱스를 읽고 조각을 잇달아 받는다).
   빈 결과(조회 실패)는 기억하지 않는다. */
let complexListMemo: { at: number; p: Promise<MetadataRoute.Sitemap> } | null = null;
const COMPLEX_LIST_MEMO_MS = 10 * 60_000;
function loadComplexEntriesMemo(): Promise<MetadataRoute.Sitemap> {
  const now = Date.now();
  if (complexListMemo && now - complexListMemo.at < COMPLEX_LIST_MEMO_MS) return complexListMemo.p;
  const p = loadComplexEntries().then(
    (list) => {
      if (list.length === 0) complexListMemo = null;
      return list;
    },
    (e: unknown) => {
      complexListMemo = null;
      throw e;
    },
  );
  complexListMemo = { at: now, p };
  return p;
}

export async function loadComplexChunkEntries(chunkIndex: number): Promise<MetadataRoute.Sitemap> {
  const all = await loadComplexEntriesMemo();
  /* [1085] 목록이 조각 수보다 짧으면(운영 23,8xx곳 < 6조각 30,000) 마지막 조각은 늘 비어 503 을 냈다
     (운영 7일 48회 · 크롤러가 같은 주소를 계속 다시 읽는다). 전체 목록이 있는데 이 조각만 범위 밖이면 "원래 없음" —
     다른 optional 유형과 같은 규칙으로 허브(/map) 한 줄. 전체가 0개면 [] 그대로(조회 실패 → 503). 규칙은 complexChunkRange(순수). */
  const range = complexChunkRange(all.length, chunkIndex);
  if (range === "empty") return [];
  if (range === "hub") return [{ url: `${BASE_URL}/map`, priority: 0.5 }];
  const start = range.start;
  return all.slice(range.start, range.end).map((e, i) => {
    const rank = start + i;
    return { ...e, priority: rank < 5000 ? 0.9 : rank < 10_000 ? 0.8 : 0.7 };
  });
}

/** [1081] 월간 리포트 슬러그("2026-08") → 그 달 표가 확정되는 시각(두 달 뒤 1일 UTC). 꼴이 다르면 undefined */
export function reportClosedAt(slug: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})$/.exec(slug);
  if (!m) return undefined;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + 2, 1));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** [967 · 28b] 둘 중 더 최근 시각. 둘 다 없으면 undefined(lastmod 생략 — 기존 규칙). */
function latestOf(a: Date | undefined, b: Date | null | undefined): Date | undefined {
  const valid = [a, b].filter(
    (d): d is Date => d instanceof Date && !Number.isNaN(d.getTime()),
  );
  if (valid.length === 0) return undefined;
  return valid.reduce((x, y) => (y > x ? y : x));
}

/** 지역 허브 SEO 페이지 — market_region_price 61개 지역 (/region/[id]) */
export async function loadRegionEntries(): Promise<MetadataRoute.Sitemap> {
  return section("지역", async () => {
    const { getAllRegionSnapshots } = await import("@/lib/market/store");
    const { recentReportSlugs, reportSlugMayHaveData } = await import("@/lib/region/monthly-report");
    const { listTxRegions } = await import("@/lib/market/tx-bands");
    const { findByRegionNameCandidates } = await import("@/lib/market/region-name-candidates");
    const snapshots = await getAllRegionSnapshots();
    /* [967 · 28b] lastmod 가 07-01 에 굳어 있었다(SEO 탐침 critical). periodToDate(period) 는
       시세 스냅샷의 **월초**라 그 달 내내 같은 날짜를 내는데, 지역 페이지의 본문(실거래
       구간·최근 거래)은 매일 밤 적재로 바뀐다. 실거래 지역의 last_data_at(적재 시각)과
       비교해 더 최근 쪽을 쓴다. 지역 대조는 /region/[id] 페이지와 같은 후보 이름 규칙
       (findTxRegionForMarketRegion)이고, listTxRegions() 는 빌드당 한 번만 부른다 —
       모듈 캐시가 있긴 하지만 지역 62개 × 조회를 원칙으로 두지 않는다.
       실거래 목록을 못 읽으면 예전 규칙(월초)으로 그대로 낸다 — lastmod 는 선택 항목이고
       사이트맵 전체를 실거래 조회에 볼모 잡히게 하지 않는다. */
    let txRegions: Awaited<ReturnType<typeof listTxRegions>> = [];
    try {
      txRegions = await listTxRegions();
    } catch (e) {
      logger.warn("[sitemap] 지역 lastmod 보정용 실거래 지역 목록을 읽지 못했습니다 — 월초 규칙으로 냅니다", e);
    }
    const entries: MetadataRoute.Sitemap = [];
    /* [#79] 월간 리포트 — 최근 완결 6개월만 싣는다(사이트맵은 안전 부분집합:
       실거래가 있는 지역·월이 대부분이고, 없는 조합은 페이지가 404 로 정직하게
       말하지만 그런 URL 을 제출하지는 않도록 스냅샷 있는 지역만 돈다). */
    const reportSlugs = recentReportSlugs(6);
    for (const s of snapshots.values()) {
      const periodAt = periodToDate(s.period);
      const txRegion = findByRegionNameCandidates(txRegions, s.regionId, s.regionName);
      const txAt = txRegion?.lastDataAt ?? null;
      /* [1230 · A10] 이 지역 실거래의 마지막 계약 달 — 그보다 뒤 달의 리포트는 아직 적재 전이라 페이지가 404 다.
         운영 12-01 실측: 사이트맵의 "2026-11" 리포트 107개 중 다수가 404(그 달 거래 미적재 지역). 그런 주소는 싣지 않는다
         (실거래 목록을 못 읽었으면 예전처럼 모두 싣는다). */
      const latestTxYm = txRegion?.latestYm ?? null;
      const at = latestOf(periodAt, txAt);
      entries.push({
        url: `${BASE_URL}/region/${s.regionId}`,
        ...(at ? { lastModified: at } : {}),
        priority: 0.8,
      });
      /* [1069 · 수정일] /report(인덱스)는 **그 지역의 최신 달**을 그린다 — 바뀌는 시점이 지역 페이지와 같다.
         그래서 위에서 구한 at 을 그대로 쓴다(추가 조회 0).
         반면 /report/<지난달>은 끝난 달의 표라 내용이 더는 바뀌지 않는다 — 여기에 "방금 바뀌었다"를 적으면
         G6 에서 걷어낸 그 잡음이 돌아온다. 그래서 지난달 쪽은 lastmod 없이 그대로 둔다. */
      entries.push({
        url: `${BASE_URL}/region/${s.regionId}/report`,
        ...(at ? { lastModified: at } : {}),
        priority: 0.5,
      });
      /* [1232 · G1] 실거래 목록은 읽었는데 이 지역과 맞는 실거래 지역이 없으면 월 리포트는 싣지 않는다 — 운영 12-01 실측:
         부천(실거래는 원미·소사·오정 세 구로만 적재) 6개월이 전부 404 였다. 목록을 못 읽었으면(빈 배열) 예전처럼 싣는다. */
      const noTxMatch = txRegions.length > 0 && !txRegion;
      for (const slug of reportSlugs) {
        if (noTxMatch) break;
        if (!reportSlugMayHaveData(slug, latestTxYm)) continue;
        /* [1081 · lastmod] 끝난 달의 표가 **확정되는 시점**(신고 기한 = 다음 달 말 → 두 달 뒤 1일)을 lastmod 로 — 고정값이라
           1069 가 걷어낸 "방금 바뀌었다" 잡음이 아니고, 아직 신고 중인 달은 지역 페이지와 같은 at 을 쓴다. */
        const closedAt = reportClosedAt(slug);
        const lastModified = closedAt && closedAt.getTime() <= Date.now() ? closedAt : at;
        entries.push({
          url: `${BASE_URL}/region/${s.regionId}/report/${slug}`,
          ...(lastModified ? { lastModified } : {}),
          priority: 0.5,
        });
      }
    }
    /* [1024 · 원룸·오피스텔] /rent/[region] — 비아파트 전월세 행이 있는 수도권 지역만(0행은 noindex 라 싣지 않는다).
       하나라도 있으면 목록 /rent 도 같이. 조회 실패는 지역 사이트맵을 볼모 잡지 않는다(lastmod 와 같은 원칙). */
    try {
      const { getSudogwonRentCounts } = await import("@/lib/rent/region-counts");
      const { rentSitemapPaths } = await import("@/lib/rent/params");
      for (const path of rentSitemapPaths(await getSudogwonRentCounts())) {
        entries.push({ url: `${BASE_URL}${path}`, priority: path === "/rent" ? 0.6 : 0.5 });
      }
    } catch (e) {
      logger.warn("[sitemap] 원룸·오피스텔 실거래 지역 목록을 읽지 못했습니다 — /rent 항목 없이 냅니다", e);
    }
    return entries;
  });
}

/** A5 — 지역 × 면적대·가격대 실거래 랜딩. 거래 10건 이상인 셀만 페이지가 있으므로
    여기 실리는 URL 은 전부 실제 데이터가 있는 페이지다(사이트맵에 404 를 넣지 않는다). */
export async function loadBandEntries(): Promise<MetadataRoute.Sitemap> {
  return section("실거래 구간", async () => {
    const bands = await listBandSitemapEntries();
    return bands.map((b) => ({
      url: `${BASE_URL}${b.path}`,
      ...(b.lastModified ? { lastModified: b.lastModified } : {}),
      priority: b.isHub ? 0.7 : 0.6,
    }));
  });
}

/**
 * 지역 임장 가이드 — /imjang/[slug]. /tx 와 같은 지역 원천(listTxRegions,
 * minTx=10)이라 여기 실리는 URL 은 전부 실데이터가 있는 페이지다.
 * lastModified 는 그 지역 거래 데이터의 마지막 적재 시각(lastDataAt).
 */
export async function loadImjangEntries(): Promise<MetadataRoute.Sitemap> {
  return section("임장 가이드", async () => {
    const { listImjangRegions } = await import("@/lib/imjang/guide");
    const regions = await listImjangRegions(200);
    return regions.map((r) => ({
      url: `${BASE_URL}/imjang/${encodeURIComponent(r.slug)}`,
      ...(r.lastDataAt ? { lastModified: r.lastDataAt } : {}),
      priority: 0.6,
    }));
  });
}

/**
 * N11 — 시장 온도 주간 기록의 지역별 페이지.
 *
 * 아카이브에 **한 주라도 값이 있는 지역만** 싣는다. 대상 지역 목록
 * (TEMPERATURE_REGIONS)을 그대로 쓰면 지수 시계열이 부족해 아직 점수를 만들지
 * 못한 지역까지 광고하게 되는데, 그 페이지는 "아직 기록이 없습니다"만 적고
 * noindex 로 나간다 — 크롤러를 빈 페이지로 부르는 셈이다.
 *
 * lastModified 를 적지 않는 이유: 이 페이지의 내용은 "그 지역의 주간 기록 전체"라
 * 마지막 주의 날짜(week_start)는 내용이 바뀐 시각이 아니라 관측 구간의 이름이다.
 * 정확한 갱신 시각을 알려면 지역마다 observed_at 최댓값을 따로 읽어야 하는데,
 * 사이트맵 한 번에 62번의 추가 조회를 붙일 만한 값어치가 없다. 추측한 날짜를
 * 적느니 생략한다(정적 라우트와 같은 원칙).
 */
export async function loadTemperatureEntries(): Promise<MetadataRoute.Sitemap> {
  return section("시장 온도 주간 기록", async () => {
    const { listArchivedRegionIds } = await import("@/lib/market/temperature-archive");
    const ids = await listArchivedRegionIds();
    return ids.map((id) => ({
      url: `${BASE_URL}/analysis/temperature/${encodeURIComponent(id)}`,
      priority: 0.6,
    }));
  });
}

/**
 * N23 — 주간 다이제스트 아카이브.
 *
 * 완결된 주 중 수집 항목이 기준을 넘긴 주만 나온다(lib/digest/archive.ts).
 * 페이지가 404 로 답할 URL 을 사이트맵에 넣지 않는다는 원칙은 여기서도 같다.
 * lastmod 는 적지 않는다 — 주 페이지의 내용은 그 주가 끝난 뒤에는 사실상
 * 바뀌지 않고, 주소의 날짜가 이미 관측 구간을 말해 주기 때문이다.
 */
export async function loadDigestEntries(): Promise<MetadataRoute.Sitemap> {
  return section("주간 다이제스트 아카이브", async () => {
    const { listDigestWeeks } = await import("@/lib/digest/archive");
    const weeks = await listDigestWeeks();
    if (weeks.length === 0) return [];
    return [
      { url: `${BASE_URL}/digest/archive`, priority: 0.6 },
      ...weeks.map((w) => ({ url: `${BASE_URL}/digest/${w.slug}`, priority: 0.5 })),
    ];
  });
}

/* [992 · A1] loadExpertEntries·loadQnaEntries 삭제 — 전문가·Q&A 는 보관(비노출). */

/** S11 — 월간 실거래 리포트 (데이터 있는 달만 — 빈 리포트 URL 을 넣지 않는다) */
export async function loadReportEntries(): Promise<MetadataRoute.Sitemap> {
  return section("월간 실거래 리포트", async () => {
    const { listReportMonths } = await import("@/lib/reports/monthly");
    const { listSeasonAvailability } = await import("@/lib/reports/seasonal");
    const months = await listReportMonths();
    /* N12 — 계절 리포트는 같은 월 요약에서 순수 계산으로 나오므로 조회가 늘지
       않는다. 관측된 계절(모든 달이 확정 집계된 해가 1개 이상)만 싣는다 —
       페이지가 404 로 답할 URL 을 사이트맵에 넣지 않는다. */
    /* [1069 · 수정일] 운영 실측 2026-10-15: 월간 리포트 30쪽에 <lastmod> 가 하나도 없었다.
       추측한 날짜를 적지 않는다는 원칙(위 G6 주석)은 그대로지만, 여기엔 **확인된 시각**이 이미 있다 —
       ReportMonthSummary.updatedAt(그 달 집계가 마지막으로 갱신된 시각, RSS pubDate 가 쓰는 값).
       조회가 늘지 않는다(같은 listReportMonths 결과). 계절 리포트는 그 달들에서 순수 계산으로 나오므로
       여기 실린 달 중 가장 최근 갱신 시각을 쓴다 — 내용이 바뀌는 시점이 정확히 그때다. */
    const monthAt = (iso: string | null): Date | null => {
      if (!iso) return null;
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    let newestMonthAt: Date | undefined;
    for (const m of months) newestMonthAt = latestOf(newestMonthAt, monthAt(m.updatedAt));
    return [
      ...months.map((m) => {
        const at = monthAt(m.updatedAt);
        return {
          url: `${BASE_URL}/reports/${m.ym}`,
          ...(at ? { lastModified: at } : {}),
          priority: 0.7,
        };
      }),
      ...listSeasonAvailability(months).map((s) => ({
        url: `${BASE_URL}/reports/season/${s.def.slug}`,
        ...(newestMonthAt ? { lastModified: newestMonthAt } : {}),
        priority: 0.6,
      })),
    ];
  });
}

/**
 * 뉴스 요약 페이지 — 우리가 쓴 요약이 붙은 기사만.
 *
 * ── 왜 이 유형이 이제야 생겼나 ────────────────────────────────────────
 * 2026-07-27 판단은 옳았다. 그때 board_posts 공개 글은 전부 자동수집이었고
 * 118개 매체 기사의 **본문을 그대로** 싣고 있었다. 원문과 중복되는 얇은 페이지를
 * 사이트맵에 실을 이유가 없어서 허브(/town/news)만 STATIC_ROUTES 에 두었다.
 *
 * 2026-08-04 그 전제가 바뀌었다. 상세 페이지가 원문 본문 대신 우리가 새로 쓴
 * 요약 5문장·핵심 4개·FAQ 2개를 싣고 원문은 링크로 보낸다(app/town/news/[id]).
 * 중복도 전재도 아니게 됐으니 색인을 열었고, 사이트맵도 같이 연다.
 *
 * ── 싣는 기준 ─────────────────────────────────────────────────────────
 * 상세 페이지의 색인 조건과 **같은 값**을 쓴다(요약 120자 이상 + 핵심 3개 이상).
 * 조건이 갈리면 사이트맵이 noindex 페이지를 광고하게 된다 — 크롤러에게
 * "보지 말라고 막아 둔 걸 봐 달라"고 보내는 셈이다. 기준을 바꿀 일이 생기면
 * app/town/news/[id]/page.tsx 의 hasOwnNewsContent() 와 **함께** 고친다.
 *
 * lastModified 는 원문 발행 시각을 쓴다 — 추측이 아니라 확인된 시각이다.
 *
 * 조회 실패는 section() 이 던진다. 빈 배열로 바꾸지 않는다(이 파일 상단 주석).
 */
export async function loadNewsEntries(): Promise<MetadataRoute.Sitemap> {
  return section("뉴스 요약", async () => {
    const { getReadOnlySupabase } = await import("@/lib/newui/supabase-read");
    const supabase = getReadOnlySupabase();
    /* 못 읽는 것과 없는 것을 섞지 않는다 — 클라이언트가 없으면 던져서
       자식 라우트가 503 을 내게 한다(빈 <urlset> 200 은 거짓말이다). */
    if (!supabase) {
      throw new Error("Supabase 조회 클라이언트를 만들 수 없습니다");
    }

    const { data, error } = await supabase
      .from("news_articles")
      .select("board_post_id, summary, published_at, created_at, raw_meta")
      .not("board_post_id", "is", null)
      .order("collected_date", { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);

    return (data ?? [])
      .filter((r) => {
        const kp = (r.raw_meta as { seo?: { key_points?: unknown } } | null)?.seo
          ?.key_points;
        return (
          Array.isArray(kp) &&
          kp.length >= 3 &&
          typeof r.summary === "string" &&
          r.summary.trim().length >= 120
        );
      })
      .map((r) => {
        const slug = (r.raw_meta as { seo?: { slug?: string } } | null)?.seo?.slug;
        const path = slug
          ? `/town/news/${encodeURIComponent(slug)}-${r.board_post_id}`
          : `/town/news/${r.board_post_id}`;
        const at = new Date(String(r.published_at ?? r.created_at));
        return {
          url: `${BASE_URL}${path}`,
          ...(Number.isNaN(at.getTime()) ? {} : { lastModified: at }),
          priority: 0.6,
        };
      });
  });
}

/**
 * [1006] 이야기(이웃 글) 상세 — /town/story/[id]. posts 테이블의 사람 글 중 공개(public)
 * 만 싣는다(link_only 는 색인도 막는다 — app/town/story/[id]/page.tsx robots).
 *
 * 지금은 사람 글 0건이라 이 로더는 빈 배열을 돌려준다(0개 = 사실). 인덱스 배선
 * (lib/seo/sitemap-slugs.ts "story" · sitemap-sections.ts 등록 · app/sitemap-story.xml/route.ts)
 * 은 required: false 로 붙이면 되고, 그때까지는 /town(허브)이 STATIC_ROUTES 에 있어
 * 글이 생기면 피드 링크로 크롤된다. 실패는 section() 이 던진다.
 */
export async function loadStoryEntries(): Promise<MetadataRoute.Sitemap> {
  return section("이웃 글", async () => {
    const { listStoryPosts } = await import("@/lib/town/story");
    const posts = await listStoryPosts(500);
    return posts
      .filter((p) => p.visibility !== "link_only")
      .map((p) => {
        const at = new Date(p.updatedAt || p.createdAt);
        return {
          url: `${BASE_URL}/town/story/${p.id}`,
          ...(Number.isNaN(at.getTime()) ? {} : { lastModified: at }),
          priority: 0.6,
        };
      });
  });
}

/**
 * 정비사업 사이트맵 — ① 서울 자치구별 결정 조서 화면(/redevelopment/seoul · /redevelopment/seoul/[gu] 25곳)
 *                    ② 손으로 정리한 구역 상세(/redevelopment/[id] 40곳).
 * 조회 실패는 section() 이 위로 던진다(없어진 것으로 광고하지 않는다). 예시 데이터(is_sample)는 싣지 않는다.
 *
 * [1045 · 운영 경보 seo.sitemap_source] 이 사이트맵은 1027 부터 구역 40곳(redevelopment_projects · 2026-07-22 정리 뒤 갱신 없음)만
 * 실었다. 운영 점검이 두 가지를 짚었다:
 *   dead_source    — URL 40건이 갱신이 멈춘 표와 건수가 같고, 매일 적재되는 조서(seoul_upis_records 11,302행)는 색인에 한 건도 없다.
 *   lastmod_vanish — 1040 이 <lastmod> 를 뺐다. 75일째 울리던 "lastmod 가 낡았다" 경보가 **수리 없이** 꺼졌다.
 * 둘 다 맞는 지적이다. 1040 의 판단(구역 화면은 조서 이력도 함께 그리니 행의 정리 시점이 화면의 마지막 변경 시각이 아니다)은
 * 틀리지 않았지만, 날짜를 빼는 것은 고친 게 아니라 감시를 끈 것이었다. 이번에 한 일:
 *   ① 살아 있는 원천을 색인에 싣는다 — 자치구 화면 25곳 + 목차. <lastmod> = 그 구의 가장 최근 결정일(lib/seoul/upis-gu guLastmod).
 *      적재 시각을 적지 않는다(매일 전량을 다시 읽으므로 "오늘 바뀌었다"는 거짓말이 된다).
 *   ② 구역 40곳은 <lastmod> 를 다시 적는다 — 행의 updated_at(구역 자료를 정리한 시점). 화면이 그 뒤 조서로 달라졌을 수는 있어도
 *      "이 시점 이후로는 정리하지 않았다"는 사실 그대로다. 화면도 같은 시점을 적는다("2026.07 공개자료 기준").
 * 원천(서울시 결정 고시)은 월 단위로 몰려 공개된다(2026-03~09 월별 113 · 22 · 81 · 14 · 44 · 27 · 1건). 일 주기 임계로는 원천이
 * 조용한 달마다 상시 경보가 되므로, 점검 쪽에 이 사이트맵의 주기를 적었다(ops.sitemap_lastmod_cadence · 1045 마이그레이션).
 */
export async function loadRedevelopmentEntries(): Promise<MetadataRoute.Sitemap> {
  return section("정비사업 구역", async () => {
    const { listDbProjects } = await import("@/lib/redevelopment/store");
    const { redevDetailHref } = await import("@/lib/redevelopment/map-layer");
    const { listUpisGuLastDates } = await import("@/lib/seoul/upis-store");
    const { SEOUL_GU, SEOUL_GU_INDEX_HREF, guLastmod, seoulGuHref } = await import("@/lib/seoul/upis-gu");
    const [projects, lastDates] = await Promise.all([
      listDbProjects({ limit: 3000 }),
      listUpisGuLastDates(SEOUL_GU.map((g) => g.name)),
    ]);

    /* 자치구 화면 — 조서가 한 건도 없는 구는 싣지 않는다(빈 화면을 색인에 내지 않는다) */
    const guEntries: MetadataRoute.Sitemap = [];
    let newest: Date | null = null;
    for (const g of SEOUL_GU) {
      const at = guLastmod(lastDates.get(g.name));
      if (!lastDates.has(g.name)) continue;
      if (at && (!newest || at > newest)) newest = at;
      guEntries.push({
        url: `${BASE_URL}${seoulGuHref(g.slug)}`,
        ...(at ? { lastModified: at } : {}),
        priority: 0.6,
      });
    }
    const indexEntry: MetadataRoute.Sitemap =
      guEntries.length > 0
        ? [{ url: `${BASE_URL}${SEOUL_GU_INDEX_HREF}`, ...(newest ? { lastModified: newest } : {}), priority: 0.6 }]
        : [];

    const zoneEntries: MetadataRoute.Sitemap = projects
      .filter((p) => !p.isSample && p.id)
      .map((p) => {
        const at = p.updatedAt ? new Date(p.updatedAt) : null;
        return {
          url: `${BASE_URL}${redevDetailHref(p.id)}`,
          ...(at && !Number.isNaN(at.getTime()) ? { lastModified: at } : {}),
          priority: 0.5,
        };
      });

    return [...indexEntry, ...guEntries, ...zoneEntries];
  });
}

/**
 * [1047] 전문가 — 인증(관리자 승인) 전문가가 있을 때만: 목록(/town/experts) · 그 사람이 있는 분야(/town/experts/c/[type]) ·
 * 프로필(/town/experts/[id]). 페이지의 색인 조건(인증 0명이면 noindex)과 같은 판단이다 — 사이트맵 ⊂ 색인.
 * 모집 랜딩(/town/experts/join) · 등록(/town/experts/apply)은 늘 색인이라 늘 싣는다. lastmod 는 적지 않는다.
 */
export async function loadExpertEntries(): Promise<MetadataRoute.Sitemap> {
  const always: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/town/experts/join`, priority: 0.5 },
    { url: `${BASE_URL}/town/experts/apply`, priority: 0.5 },
  ];
  const { listExpertsAll } = await import("@/lib/experts/store-db");
  const { findExpertType } = await import("@/lib/experts/taxonomy");
  const loaded = await listExpertsAll();
  if (!loaded.ok) throw new Error("전문가 목록 조회 실패");
  const verified = loaded.items.filter((e) => e.isVerified);
  if (verified.length === 0) return always;
  const types = new Set(verified.map((e) => findExpertType(e.category)?.id).filter((x): x is NonNullable<typeof x> => Boolean(x)));
  return [
    { url: `${BASE_URL}/town/experts`, priority: 0.6 },
    ...[...types].map((t) => ({ url: `${BASE_URL}/town/experts/c/${t}`, priority: 0.5 })),
    ...verified.map((e) => ({ url: `${BASE_URL}/town/experts/${e.id}`, priority: 0.5 })),
    ...always,
  ];
}

/** N14 — 용어 개별 페이지. 코드 상수에서 나오므로 DB 조회도, 실패 경로도 없다.
    lastModified 는 적지 않는다 — 정적 라우트와 같은 이유로, 배포 시각을 런타임에
    알 수 없으니 추측한 날짜를 적느니 생략하는 편이 정확하다. */
export function loadGlossaryEntries(): MetadataRoute.Sitemap {
  return glossaryPaths().map((p) => ({
    url: `${BASE_URL}${p}`,
    priority: 0.4,
  }));
}

/** XML 텍스트 노드 이스케이프 — URL 에 `&` 가 섞여도 파싱이 깨지지 않게 한다. */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * MetadataRoute.Sitemap → sitemaps.org XML.
 *
 * 출력 형태는 Next 메타데이터 규약이 내던 것과 같게 맞춘다(요소 순서·줄바꿈 포함).
 * 크롤러가 보는 내용이 라우트 방식 변경만으로 달라지면 안 된다.
 */
export function serializeSitemap(entries: MetadataRoute.Sitemap): string {
  const body = entries
    .map((e) => {
      const parts = [`<loc>${xmlEscape(String(e.url))}</loc>`];
      if (e.lastModified) {
        const at = e.lastModified instanceof Date ? e.lastModified : new Date(e.lastModified);
        if (!Number.isNaN(at.getTime())) parts.push(`<lastmod>${at.toISOString()}</lastmod>`);
      }
      if (typeof e.priority === "number") parts.push(`<priority>${e.priority}</priority>`);
      return `<url>\n${parts.join("\n")}\n</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/**
 * [1083] 법정동 실거래 — /dong/<지역>/<동>. 문턱(단지 3곳 · 최근 6개월 50건 · lib/dong/format dongInSitemap)을 넘는 동만.
 * 거래 많은 순으로 priority 를 준다(앞 300곳 0.7 · 나머지 0.6). lastmod 는 적지 않는다(동 집계 뷰의 갱신 시각을 모른다 — 지어내지 않는다).
 */
export async function loadDongEntries(): Promise<MetadataRoute.Sitemap> {
  return section("동별 실거래", async () => {
    const { listSitemapDongs } = await import("@/lib/dong/landing");
    const { dongPath } = await import("@/lib/dong/format");
    const dongs = await listSitemapDongs();
    return dongs.map((d, i) => ({ url: `${BASE_URL}${dongPath(d.region, d.dong)}`, priority: i < 300 ? 0.7 : 0.6 }));
  });
}
