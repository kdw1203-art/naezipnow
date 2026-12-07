/**
 * N6 — 죽은 URL 리다이렉트 맵
 *
 * 라우트를 지우거나 옮기면 그 URL 로 들어오던 외부 링크·북마크·검색엔진 색인이
 * 그냥 404 로 증발한다. 그래서 "없어진 경로 → 지금 그 역할을 하는 경로" 를
 * 코드로 관리하는 표를 둔다. 서치콘솔 크롤 오류에 죽은 URL 이 잡히면 여기에
 * 한 줄 추가하는 것이 정해진 절차다.
 *
 * ── 왜 미들웨어에서 떼어 왔나 ─────────────────────────────────────────────
 * 이 표는 데이터고 middleware.ts 는 보안 헤더·세션·게이트가 얽힌 실행 코드다.
 * 섞여 있으면 (1) 표를 고치려고 보안 코드를 열어야 하고 (2) 검증 스크립트가
 * next/server 를 끌어들이지 않고는 표를 읽을 수 없다. 이 파일은 의존성이
 * 하나도 없어서 Edge 미들웨어와 node 검사 스크립트가 똑같이 읽는다.
 *
 * ── 규칙 ──────────────────────────────────────────────────────────────────
 * 1. from 은 정확 일치 경로. 앞에 "/", 뒤 슬래시 없음, 쿼리 없음.
 * 2. to 는 **실존하는 라우트**여야 하고 **한 홉**이어야 한다. 다른 규칙의
 *    from 을 가리키면 2단 홉이 되어 색인 이관이 새어 나간다.
 * 3. **살아 있는 라우트를 from 으로 쓰면 안 된다.** 미들웨어는 파일 시스템
 *    라우트보다 먼저 돌기 때문에, 실수로 넣으면 멀쩡한 페이지가 조용히
 *    가려진다(실제로 /reports 가 그렇게 하루 동안 가려져 있었다 — 아래 참고).
 * 위 세 가지는 scripts/check-redirect-map.mjs 가 매 릴리스마다 검사한다.
 *
 * ── since 의 의미 ─────────────────────────────────────────────────────────
 * "이 규칙이 표에 들어온 날"이다. 레거시 블록의 2026-07-20 은 개편 커밋
 * dfd6a4d 에서 83개를 전수 점검·수리한 날이며, 그 이전의 개별 등록일은
 * 확인하지 않았다. 확인하지 않은 것을 확인한 척 적지 않는다.
 *
 * ── 상태 코드: 왜 301 인가 ────────────────────────────────────────────────
 * GET·HEAD 는 301, 나머지 메서드는 308 로 답한다.
 * - 301 은 이론상 POST 를 GET 으로 바꿔도 되는 코드다. 여기 있는 경로는 전부
 *   문서 탐색용이라 실제로 POST 가 올 일이 없지만, 온다면 메서드를 보존하는
 *   308 이 맞다. 그래서 메서드로 갈랐다.
 * - GET 에 301 을 쓰는 이유는 호환성이다. 301/308 은 구글 기준 색인 이관
 *   효과가 같지만, 308 은 2015년에야 표준이 된 코드라 이를 영구 이전으로
 *   다루지 않는 크롤러·도구가 남아 있다. 301 은 그런 여지가 없다.
 * - "301 은 브라우저가 영구 캐시해서 되돌리기 어렵다"는 통상의 걱정은 여기서는
 *   해당하지 않는다. 미들웨어가 이 응답들에 Cache-Control: no-store 를 붙이기
 *   때문이다(legacy 경로는 PUBLIC_CACHE_RULES 에 없어 shareable=false).
 *   되돌릴 수 있어야 한다는 요구가 실제로 있었다 — /reports 가 그 사례다.
 */

export type RedirectRule = {
  /** 정확 일치 경로 (쿼리 없음, 뒤 슬래시 없음) */
  from: string;
  /** 이동 대상. 쿼리스트링을 붙여도 된다. */
  to: string;
  /** 왜 이 규칙이 있는가 — 나중에 지워도 되는지 판단할 근거 */
  reason: string;
  /** 표에 들어온 날 (YYYY-MM-DD) */
  since: string;
};

type RedirectGroup = {
  reason: string;
  since: string;
  rules: readonly (readonly [from: string, to: string])[];
};

const REDIRECT_GROUPS: readonly RedirectGroup[] = [
  {
    reason: "구 Vite 앱(src/utils/routes.tsx)의 flat 경로 — Next 앱 라우터 경로로 이관",
    since: "2026-07-20",
    rules: [
      ["/register", "/signup"],
      ["/mypage", "/my"],
      ["/my-page", "/my"],
      ["/map-home", "/map"],
      ["/map-price", "/map"],
      ["/map-analysis", "/map"],
      ["/map/price", "/map"],
      ["/map/analysis", "/map"],
      ["/region-comparison", "/map"],
      ["/create-post", "/town/write"],
      ["/create-meeting", "/town/groups"],
      ["/inspection/create-meeting", "/town/groups"],
      ["/create-meeting-market", "/town"],
      ["/create-product", "/town"],
      ["/market/product/101", "/town"],
      ["/meeting-market", "/town"],
      ["/content-market", "/town"],
      ["/report", "/analysis"],
      ["/subscriptions", "/subscription"],
      ["/subscription-management", "/my"],
      ["/subscription-calendar", "/subscription"],
      ["/subscription-schedule", "/subscription"],
      ["/admin-dashboard", "/admin"],
      ["/inspection-hub", "/notes"],
      ["/inspection/hub", "/notes"],
      ["/my-inspection", "/notes"],
      ["/my-inspections", "/notes"],
      ["/my-inspection-reports", "/notes"],
      ["/inspection/create-report", "/notes"],
      ["/inspection/my-reports", "/notes"],
      ["/inspection/reports", "/notes"],
      ["/inspection/my-schedule", "/notes"],
      ["/comprehensive-calculator", "/calculator"],
      ["/investment-tools", "/calculator"],
      ["/compare-properties", "/search"],
      ["/property-comparison", "/search"],
      ["/apartment-comparison", "/search"],
      ["/properties", "/search"],
      ["/property-search", "/search"],
      ["/real-price", "/search"],
      ["/point-shop", "/subscription"],
      ["/expert", "/town/experts"],
      ["/experts", "/town/experts"],
      ["/expert-matching", "/town/experts"],
      ["/expert-verification", "/town/experts"],
      ["/development-info", "/town/news"],
      /* [1253 · 12] 뉴스 목록은 /town/news — /town 으로 보내면 동네 첫 화면이 나와 다시 찾아야 했다 */
      ["/news", "/town/news"],
      ["/notice", "/town"],
      ["/events", "/town"],
      ["/price-prediction", "/analysis/timing"],
      ["/ai-analysis/ai-prediction", "/analysis/timing"],
      ["/ai-analysis", "/analysis"],
      ["/ai", "/analysis"],
      ["/pricing", "/subscription"],
      ["/explore", "/map"],
      ["/calculators", "/calculator"],
      ["/chat", "/town/groups"],
      /* [1201] 자주 넘겨짚는 주소 — 운영 실측 404(목록 페이지가 다른 이름으로 있다) */
      ["/guide", "/guides"],
      ["/data", "/data-sources"],
      ["/region", "/analysis/timing"],
    ],
  },
  {
    reason: "IA 개편 — 커뮤니티·장터·모임을 /town 하위로 편입",
    since: "2026-07-20",
    rules: [
      ["/community", "/town"],
      ["/community/create", "/town/write"],
      ["/community/write", "/town/write"],
      ["/market", "/town"],
      ["/market/create", "/town"],
      ["/groups/create", "/town/groups"],
    ],
  },
  {
    reason: "법적 고지 문서를 /legal/* 로 이관",
    since: "2026-07-20",
    rules: [
      ["/terms", "/legal/terms"],
      ["/privacy", "/legal/privacy"],
    ],
  },
  {
    reason: "인증 경로를 /auth/* 에서 루트로 평탄화",
    since: "2026-07-20",
    rules: [
      ["/auth/login", "/login"],
      ["/auth/signup", "/signup"],
      ["/auth/register", "/signup"],
      ["/auth/forgot-password", "/forgot-password"],
      ["/auth/reset-password", "/reset-password"],
    ],
  },
  {
    reason: "계산기 세부 페이지를 단일 /calculator 로 통합",
    since: "2026-07-20",
    rules: [
    ],
  },
  {
    reason: "중복 페이지 삭제(dfd6a4d) — canonical 페이지로 흡수",
    since: "2026-07-20",
    rules: [
      ["/upgrade", "/subscription"],
      ["/my/dashboard", "/my"],
      ["/library", "/my"],
      ["/billing/success", "/payment/success?provider=stripe"],
    ],
  },
  {
    reason: "구 정보·개발용 페이지 삭제 — 대응 허브 또는 홈으로",
    since: "2026-07-20",
    rules: [
      ["/info/public-data", "/"],
      ["/info/redevelopment", "/town/news"],
      ["/supabase-guide", "/"],
      ["/supabase-connect", "/"],
    ],
  },
  {
    /* 2026-07-26 — 소스에 리터럴로 박혀 있던 죽은 경로들을 전수 점검하다 나왔다.
       이 표는 정확 일치만 하므로 `/experts` 는 있어도 `/inspection/create` 는
       없었고, 앱 안의 링크들이 실제로 그리로 가고 있었다. 링크 쪽은 실존 경로로
       고쳤지만(app/api/me/activity, lib/navigation/categories 등), 이미 색인·
       북마크된 URL 이 남아 있으므로 표에도 넣는다.

       `/presale` 은 리다이렉트조차 없어서 홈 퀵메뉴 "청약"이 404 였다. */
    reason: "2026-07-26 죽은 내부 링크 점검 — 실존 라우트로 이관",
    since: "2026-07-26",
    rules: [
      ["/presale", "/apply"],
      ["/info/map", "/map"],
      ["/groups", "/town/groups"],
      ["/create-expert", "/town/experts"],
      // 출석 체크 버튼은 /my/points 안에 있다(app/my/points/AttendanceButton.tsx)
      ["/attendance", "/my/points"],
      // 임장노트: 작성 = /notes/new, 그 외 임장 화면은 목록으로
      ["/inspection", "/notes"],
      ["/inspection/create", "/notes/new"],
      ["/inspection/explore", "/notes"],
      ["/inspection/session", "/notes"],
      ["/inspection/create-schedule", "/notes"],
      /* `ai-*` 는 분석 엔진(lib/ai/analysis-engine.ts)의 툴 식별자이지 라우트가
         아니다. 툴별 페이지는 없고 실존하는 건 허브 /analysis 다. 다만
         ai-compare 는 /analysis/compare 라는 같은 역할의 페이지가 실제로 있다. */
      ["/ai-analysis/ai-compare", "/analysis/compare"],
      ["/ai-analysis/ai-timing", "/analysis/timing"],
      ["/ai-analysis/ai-diagnosis", "/analysis"],
      ["/ai-analysis/ai-inspection", "/analysis"],
      ["/ai-analysis/ai-risk", "/analysis"],
      ["/ai-analysis/ai-simulator", "/analysis"],
      /* [1109] /analysis/portfolio 는 지워졌다(아래 1109 묶음) — 2단 홉이 되지 않게 같은 목적지로 */
      ["/ai-analysis/ai-portfolio", "/calculator"],
    ],
  },
  {
    reason: "오픈베타 — 구 프로토타입/허브 경로를 현 IA 로 흡수",
    since: "2026-07-29",
    rules: [
      ["/note/new", "/notes/new"],
      ["/note", "/notes"],
      ["/membership", "/subscription"],
      /* [1025] "/pro" 는 이제 실제 화면(중개사·임대인 입구 app/pro)이라 규칙에서 뺐다 — 옛 프로토타입 경로 흡수 목적은 끝났다. */
      ["/meetup", "/town/groups"],
      ["/faq", "/support"],
      ["/partnership", "/support"],
    ],
  },
  {
    /* [992] 정보구조 1차 — 순수 리다이렉트 페이지(page.tsx 가 redirect() 한 줄)를 표로 옮기고
       파일을 지웠다. 페이지 파일은 라우트 수에 잡히고, 빌드·타입·게이트 비용을 내며,
       "화면이 158개" 라는 숫자를 부풀린다. 표는 미들웨어에서 한 번에 돈다.
       /recommend(맞춤 추천)는 진입 1곳·30일 조회 0 — 통합 검색으로 보낸다.
       /complex/tx·/town/market·/town/prompt 는 동적 라우트(/complex/[id]·/town/[region])
       아래라 표에 넣으면 그 라우트를 가린다(게이트 규칙) — 그 셋은 페이지 파일로 남긴다.
       구 계산기 경로(/calculator/tax 등)는 /calculator/[tool] 이 모르는 id 를 /calculator 로
       보내므로 표에서 뺐다. */
    reason: "992 정보구조 1차 — 리다이렉트 페이지 파일 제거 · 보관 영역 입구 정리",
    since: "2026-09-13",
    rules: [
      ["/discover", "/town"],
      ["/points", "/my/points"],
      ["/seller", "/creators"],
      ["/recommend", "/search"],
      /* 사이클 전망(noIndex 학습용 도식)은 같은 주간 스냅숏을 읽는 시세·타이밍으로 */
      ["/analysis/cycle", "/analysis/timing"],
    ],
  },
  {
    /* [994] /my 17 → 7 — 관심(단지·매물·저장 검색)과 포인트(지갑·미션·초대)를 탭으로 합쳤다.
       옛 URL 은 같은 화면의 탭으로 간다(북마크·알림 링크·수신함 action_url 이 살아 있다). */
    reason: "[994] 마이 17→7 — 관심·포인트 하위 화면을 탭으로 병합",
    since: "2026-09-13",
    rules: [
      ["/my/wishlist", "/my/watchlist?tab=listings"],
      ["/my/saved-searches", "/my/watchlist?tab=searches"],
      ["/my/missions", "/my/points?tab=missions"],
      ["/my/referral", "/my/points?tab=referral"],
    ],
  },
  {
    /* [1084] /analysis/ai 는 상위 경로인데 라우트가 없다(하위 도구 /analysis/ai/<도구>만) — 직접 치거나 주소를 지워 올라오면 404 였다
       (운영 실측 2026-10-21). 도구 목록이 있는 분석 허브로 보낸다. */
    reason: "[1084] AI 도구 상위 경로 — 분석 허브로",
    since: "2026-10-22",
    rules: [["/analysis/ai", "/analysis"]],
  },
  {
    /* [1097 · 통폐합] 갈아타기 추천(/analysis/switch)은 추천 엔진이 없어 "준비 중" 빈 상태 한 장(noindex · robots 차단)이었고,
       그 화면의 유일한 행동이 시세·타이밍 분석이었다 — 화면을 지우고 거기로 보낸다(992 의 /analysis/cycle 과 같은 길).
       공개 자료 현황(/data/records)은 11개 자료 전부 0행 "준비 중"에 내부 링크 0 · 사이트맵 밖(1027) — 자료 출처 화면의 한 절로.
       요약 주간 목록(/digest/archive)은 /digest 와 /digest/[주] 에서만 닿던 목록 한 장 — /digest 의 한 절로(동적 형제 /digest/[week]
       아래라 리다이렉트 페이지 파일로 남긴다 · 여기 표에는 없다). */
    reason: "[1097] 통폐합 — 준비 중 빈 화면 · 0행 현황 화면을 역할이 있는 화면으로",
    since: "2026-10-31",
    rules: [
      ["/analysis/switch", "/analysis/timing"],
      ["/data/records", "/data-sources"],
    ],
  },
  {
    /* [1109 · AI 분석 통폐합] 자산 배분 시뮬레이터(/analysis/portfolio)는 등록 자산 0건 "준비 중" 빈 화면(noindex · 30일 2방문)이었고
       그 화면의 첫 행동이 대출·비용 계산기였다 — 화면을 지우고 거기로 보낸다. AI 도구 8종(/analysis/ai/<도구>)의 통합은 동적
       라우트 아래라 이 표가 아니라 라우트 안에서 308 한다(app/analysis/ai/[tool]/page.tsx · lib/ai/ai-tools RETIRED_AI_TOOLS). */
    reason: "[1109] AI 분석 통폐합 — 준비 중 빈 화면을 실제 계산기로",
    since: "2026-11-07",
    rules: [["/analysis/portfolio", "/calculator"]],
  },
  {
    /* 면적대별 실거래가 화면(noindex · 30일 6방문)은 지역 종합 화면(/region/[id] "면적대·가격대별 실거래" · 실거래 구간 탭)이 같은 사실을
       보여 줘 지웠다. 지역 시세 분석(/analysis/timing — 시 · 구 · 동 고르는 자리)으로. ?region= 는 넘어가지 않는다(정확 일치 표) —
       그 화면이 지역을 다시 고르게 한다. */
    reason: "[1110] AI 분석 2차 통폐합 — 지역 시세 도구 5 → 지역 시세 분석 하나",
    since: "2026-11-08",
    rules: [["/analysis/price", "/analysis/timing"]],
  },
];

/* 규칙을 평탄화하면서 from 중복을 즉시 터뜨린다.
   Record 리터럴로 두면 뒤에 온 값이 앞을 조용히 덮어써서, 표에는 두 줄이
   보이는데 실제로는 한 줄만 사는 상태가 된다. */
function flatten(groups: readonly RedirectGroup[]): readonly RedirectRule[] {
  const seen = new Map<string, string>();
  const out: RedirectRule[] = [];
  for (const group of groups) {
    for (const [from, to] of group.rules) {
      const previous = seen.get(from);
      if (previous !== undefined) {
        throw new Error(
          `[redirect-map] from "${from}" 이 두 번 나옵니다 — "${previous}" 와 "${to}" 중 하나를 지우세요.`,
        );
      }
      seen.set(from, to);
      out.push({ from, to, reason: group.reason, since: group.since });
    }
  }
  return out;
}

export const REDIRECT_RULES: readonly RedirectRule[] = flatten(REDIRECT_GROUPS);

/** 미들웨어용 O(1) 조회 표. */
export const EXACT_REDIRECTS: Record<string, string> = Object.fromEntries(
  REDIRECT_RULES.map((rule) => [rule.from, rule.to]),
);

/**
 * 레거시 경로 리다이렉트의 상태 코드.
 * 이유는 파일 상단 주석 참고 — 요약하면 크롤러 호환성은 301, 메서드 보존은 308.
 */
export function legacyRedirectStatus(method: string): 301 | 308 {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

/* ═══════════════════════════════════════════════════════════════════════════
   [967 · 30d] 접두 패턴 리다이렉트
   ───────────────────────────────────────────────────────────────────────────
   위 표는 정확 일치라 `/area/강남구` 같은 **꼬리가 가변인** 구 URL 은 잡지 못한다.
   2026-09-06 Vercel 7일 404 로그: `/area/<한글 지역명>` 3회, `/community/tag/<한글>`
   5회 — 구 Vite 앱의 지역·태그 페이지를 검색엔진과 북마크가 아직 기억하고 있다.
   미들웨어에 정규식을 직접 박지 않고(그건 /post·/community 한 건으로 충분히 지저분하다)
   여기 표로 둔다. 규칙은 정확 일치 표와 같다 — 1홉, 실존 라우트, 살아 있는 라우트를
   가리지 않음. scripts/check-redirect-map.mjs 가 to("probe") 의 결과와 접두의
   그림자 여부를 같이 검사한다.

   `/glossary/<모르는 슬러그>` 는 여기 넣지 않는다 — /glossary/[term] 은 살아 있는
   라우트고, 없는 용어는 그 페이지가 404 로 정직하게 답하는 것이 맞다. */

export type PrefixRedirectRule = {
  /** 접두 경로 — 앞 "/", 뒤 "/" 로 끝난다. 접두 뒤에 한 글자 이상 있어야 규칙이 산다. */
  fromPrefix: string;
  /** 접두를 뗀 나머지(퍼센트 디코딩·앞뒤 공백 제거·첫 세그먼트만)를 받아 이동 대상을 만든다. */
  to: (rest: string) => string;
  reason: string;
  since: string;
};

export const PREFIX_REDIRECTS: readonly PrefixRedirectRule[] = [
  {
    fromPrefix: "/area/",
    /* 지역명 → 통합 검색. /region/[id] 로 보내려면 이름→id 표가 미들웨어에 실려야
       하는데(엣지 번들 비대), 검색 페이지는 ?q= 를 그대로 입력창에 채워 준다. */
    to: (rest) => `/search?q=${encodeURIComponent(rest)}`,
    reason: "구 Vite 앱 지역 페이지(/area/<지역명>) — 통합 검색으로 이관",
    since: "2026-09-06",
  },
  {
    fromPrefix: "/community/tag/",
    /* 태그별 목록은 현 IA 에 없다. 태그 값과 무관하게 뉴스·동네 소식 허브로. */
    to: () => "/town/news",
    reason: "구 커뮤니티 태그 목록(/community/tag/<태그>) — /town/news 로 흡수",
    since: "2026-09-06",
  },
];

/**
 * 접두 규칙 조회 — 맞는 규칙이 있으면 이동 대상 경로(쿼리 포함 가능), 없으면 null.
 * path 는 미들웨어가 넘기는 값과 같은 꼴(뒤 슬래시 제거, 퍼센트 인코딩 유지)이어야 한다.
 * 디코딩이 깨진 꼬리(잘린 %EA 등)는 원문 그대로 넘긴다 — 규칙이 알아서 다시 인코딩한다.
 */
export function resolvePrefixRedirect(path: string): string | null {
  for (const rule of PREFIX_REDIRECTS) {
    if (!path.startsWith(rule.fromPrefix)) continue;
    const rawRest = path.slice(rule.fromPrefix.length).split("/")[0] ?? "";
    let rest = rawRest;
    try {
      rest = decodeURIComponent(rawRest);
    } catch {
      /* 깨진 인코딩은 원문 그대로 */
    }
    rest = rest.trim();
    if (!rest) return null;
    return rule.to(rest);
  }
  return null;
}
