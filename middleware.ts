import { NextRequest, NextResponse } from "next/server";
import { applyPrivateSiteGate } from "@/lib/site-private-edge";
import { DEFAULT_DESKTOP_ORIGIN, normalizeHost } from "@/lib/platform-shell";
import { isArchivedPath } from "@/lib/seo/archived-routes";
import { WOODONG_PATHNAME_HEADER } from "@/lib/seo/request-pathname";
import { safeInternalPath } from "@/lib/safe-path";
import { EXACT_REDIRECTS, legacyRedirectStatus, resolvePrefixRedirect } from "@/lib/seo/redirect-map";
import { expectedComplexParam } from "@/lib/seo/complex-slug";
import { updateSession } from "@/utils/supabase/middleware";
import {
  applyMiniAppCors,
  applyMiniAppPreflight,
  isAllowedMiniAppOrigin,
} from "@/lib/mini-app/cors";
import { buildContentSecurityPolicy } from "@/lib/security/content-security-policy";
import { isBlockedCrawler } from "@/lib/security/blocked-crawlers";
import { CSP_REV_COOKIE, CSP_REVISION, currentDeployId, DEPLOY_COOKIE } from "@/lib/security/deploy-sync";
import {
  CRAWLER_ENDPOINT_CACHE_CONTROL,
  isCrawlerEndpoint,
  publicDocumentCacheControl,
} from "@/lib/http/cache-policy";
import {
  AUTHED_HINT_COOKIE,
  AUTHED_HINT_MAX_AGE_SEC,
  AUTHED_HINT_VALUE,
  decideAuthedHint,
  hasSessionCookieName,
} from "@/lib/auth/authed-hint";
import { loginRedirectHref, needsLoginAtEdge } from "@/lib/auth/edge-login-guard";
import {
  KEEP_LOGIN_COOKIE,
  KEEP_LOGIN_OFF,
  SESSION_MARK_COOKIE,
  SESSION_MARK_VALUE,
  sessionCookieNamesIn,
  shouldEndSession,
} from "@/lib/auth/keep-login";
import { isBotUserAgent } from "@/lib/client/is-bot-ua";
import { isScriptPageFetch } from "@/lib/security/bot-prefetch";
import { createCrawlGuard, CRAWL_LIMIT_BODY } from "@/lib/security/complex-crawl-guard";

/* [1007 · V2a-1] 로그인 힌트 쿠키(nz_authed) — 세션 쿠키 **유무**가 힌트와 다를 때만 Set-Cookie.
   같으면 아무것도 하지 않는다: 미들웨어가 쿠키를 심으면 그 응답은 아래 applySecurityHeaders 에서
   carriesUserState → no-store 가 되어 CDN 공유 캐시를 잃는다. 그래서 전이 순간(로그인 직후 첫 문서,
   로그아웃 직후 첫 문서)에만 붙는다. 판정·이름·수명은 lib/auth/authed-hint.ts 한 곳이다.
   반드시 applySecurityHeaders **앞**에서 불러야 한다(그쪽이 response.cookies 로 캐시 가능 여부를 잰다). */
function applyAuthedHint(request: NextRequest, response: NextResponse): void {
  const hasSession = hasSessionCookieName(request.cookies.getAll().map((c) => c.name));
  const hasHint = request.cookies.get(AUTHED_HINT_COOKIE)?.value === AUTHED_HINT_VALUE;
  const decision = decideAuthedHint({ hasSession, hasHint });
  if (decision === null) return;
  const isDev = process.env.NODE_ENV === "development";
  if (decision === "set") {
    response.cookies.set(AUTHED_HINT_COOKIE, AUTHED_HINT_VALUE, {
      path: "/",
      sameSite: "lax",
      secure: !isDev,
      httpOnly: false, // 클라이언트가 읽어야 하는 힌트다 — 비밀이 아니다("쿠키가 있다" 는 사실뿐)
      maxAge: AUTHED_HINT_MAX_AGE_SEC,
    });
    return;
  }
  response.cookies.set(AUTHED_HINT_COOKIE, "", {
    path: "/",
    sameSite: "lax",
    secure: !isDev,
    httpOnly: false,
    maxAge: 0,
  });
}

/* [1076] 자동 로그인을 끈 사람(nz_keep=0)이 브라우저를 닫았다 열면(nz_sess 사라짐) 세션을 여기서 끝낸다 —
   세션 쿠키(조각 포함)·nz_keep·nz_authed 를 지우고 **같은 주소로 302**(다음 요청은 비회원 · 서버 가드가 평소처럼).
   nz_keep 을 같이 지우므로 되돌이표는 없다. 문서 GET/HEAD 에만. 판정·이름은 lib/auth/keep-login.ts 한 곳. */
function endSessionIfBrowserClosed(request: NextRequest): NextResponse | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const names = request.cookies.getAll().map((c) => c.name);
  const sessionNames = sessionCookieNamesIn(names);
  const end = shouldEndSession({
    hasSession: sessionNames.length > 0,
    keepOff: request.cookies.get(KEEP_LOGIN_COOKIE)?.value === KEEP_LOGIN_OFF,
    hasMark: request.cookies.get(SESSION_MARK_COOKIE)?.value === SESSION_MARK_VALUE,
  });
  if (!end) return null;
  const isDev = process.env.NODE_ENV === "development";
  const redirect = NextResponse.redirect(new URL(request.nextUrl.pathname + request.nextUrl.search, request.url), 302);
  redirect.headers.set("Cache-Control", "no-store");
  for (const name of sessionNames) {
    /* `__Secure-` 이름은 Secure 가 없으면 브라우저가 Set-Cookie 를 버린다 — 삭제도 같은 속성으로 */
    redirect.cookies.set(name, "", { path: "/", sameSite: "lax", secure: name.startsWith("__Secure-") || !isDev, httpOnly: true, maxAge: 0 });
  }
  redirect.cookies.set(KEEP_LOGIN_COOKIE, "", { path: "/", sameSite: "lax", secure: !isDev, httpOnly: false, maxAge: 0 });
  redirect.cookies.set(AUTHED_HINT_COOKIE, "", { path: "/", sameSite: "lax", secure: !isDev, httpOnly: false, maxAge: 0 });
  return redirect;
}

function applySecurityHeaders(response: NextResponse, request?: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const isApiPath = request?.nextUrl.pathname.startsWith("/api") ?? false;
  // robots.txt·sitemap.xml 은 Accept 에 text/html 이 섞여 와서 문서로 오인된다.
  // 크롤러에게 세션 쿠키·Clear-Site-Data 를 심을 이유가 없으므로 따로 뗀다.
  const isCrawlerDoc = isCrawlerEndpoint(request?.nextUrl.pathname ?? "");
  const isDocument =
    !isCrawlerDoc &&
    (request?.headers.get("sec-fetch-dest") === "document" ||
      (request?.headers.get("accept")?.includes("text/html") ?? false));

  // CSP는 HTML 문서 응답에만 포함 (API·정적자산에는 불필요하고 노이즈)
  if (!isApiPath) {
    /* [#88] /embed/* 는 외부 iframe 삽입이 목적 — frame-ancestors 만 연다.
       next.config headers 의 경로 분기와 반드시 같은 판정이어야 한다(두 값이
       다르면 브라우저가 교집합을 강제해 임베드가 다시 죽는다). */
    const isEmbed = request?.nextUrl.pathname.startsWith("/embed/") ?? false;
    response.headers.set(
      "Content-Security-Policy",
      buildContentSecurityPolicy(isDev, { frameAncestors: isEmbed ? "any" : "self" }),
    );
  }
  // 모든 미들웨어 통과 응답에 타입 스니핑 방지 헤더 추가
  response.headers.set("X-Content-Type-Options", "nosniff");

  /* ── G5 공유 캐시 가능 여부를 "우리 쿠키를 심기 전에" 판정한다 ──────────────
     이전 구현은 배포·CSP 쿠키를 먼저 심고 나서 `cookies.getAll().length > 0` 로
     캐시 가능 여부를 봤다. 그런데 그 두 쿠키는 쿠키를 안 들고 오는 요청(= 첫 방문,
     CDN 재검증, 크롤러)에는 **항상** 붙는다. 그래서 조건이 영영 참이 되지 않아
     공개 캐시 헤더가 단 한 번도 나가지 못했다(운영에서 실측 확인).

     여기서 재는 것은 "사용자별 상태"뿐이다. 이 시점의 쿠키는 updateSession 이 실은
     Supabase 세션 갱신 쿠키밖에 없다. 배포 ID·CSP 리비전은 배포 전역 상수라
     사용자 상태가 아니지만, Set-Cookie 가 붙은 응답은 공유 캐시가 저장하지 않으므로
     공유 가능한 응답에는 아예 심지 않는다.

     안전 근거 — 쿠키를 건너뛴 응답에서 낡은 캐시가 남지 않는 이유(2026-08-04 정정):
     예전에는 여기에 "deploy-sync 인라인 스크립트가 /api/health 를 찔러 스스로
     복구한다"고 적혀 있었다. 그 스크립트는 import 하는 곳도, 읽는 data-* 속성도
     없어 **한 번도 실행된 적이 없다**(lib/security/deploy-sync.ts 제거 기록 참고).
     실제 근거는 캐시 헤더 자체다: 공유 가능한 문서에 나가는 값은
     `public, max-age=0, s-maxage=…`(lib/http/cache-policy.ts) 라 브라우저는
     그 HTML 을 재검증 없이 재사용하지 않는다 — 즉 이 응답들에는 애초에 비울
     "낡은 브라우저 캐시"가 생기지 않는다. 쿠키가 필요한 개인화 응답(로그인·API·
     POST)은 shareable 이 아니므로 그 자리에서 정상적으로 심긴다. */
  const carriesUserState = response.cookies.getAll().length > 0;
  const publicCache =
    request && !isCrawlerDoc ? publicDocumentCacheControl(request.nextUrl.pathname) : null;
  const shareable =
    !carriesUserState && (isCrawlerDoc || (isDocument && Boolean(publicCache)));

  const deployId = currentDeployId();
  const needsDeployCookie =
    !isCrawlerDoc &&
    !shareable &&
    Boolean(deployId) &&
    request?.cookies.get(DEPLOY_COOKIE)?.value !== deployId;
  if (deployId && needsDeployCookie) {
    response.cookies.set(DEPLOY_COOKIE, deployId, {
      path: "/",
      sameSite: "lax",
      secure: !isDev,
      maxAge: 60 * 60 * 24,
    });
  }
  const needsCspCookie =
    !isCrawlerDoc &&
    !shareable &&
    request?.cookies.get(CSP_REV_COOKIE)?.value !== CSP_REVISION;
  if (needsCspCookie) {
    response.cookies.set(CSP_REV_COOKIE, CSP_REVISION, {
      path: "/",
      sameSite: "lax",
      secure: !isDev,
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  if (isCrawlerDoc) {
    /* G6 — robots.txt·sitemap.xml 은 요청자와 무관하게 같은 내용이라 공유 캐시 가능.
       단 이 응답에 세션 쿠키가 실렸다면(로그인 사용자가 브라우저로 연 경우) 공개
       문서와 같은 이유로 캐시를 포기한다. 근거는 lib/http/cache-policy.ts 주석 참고. */
    response.headers.set(
      "Cache-Control",
      shareable ? CRAWLER_ENDPOINT_CACHE_CONTROL : "no-store",
    );
    response.headers.delete("Pragma");
    response.headers.delete("Expires");
  } else if (isDocument) {
    /* G5 — 공개 prerender 라우트만 CDN 공유 캐시를 허용한다.
       세션 쿠키가 실린 응답(로그인 사용자)은 사용자별 상태가 섞였으므로 no-store.
       판단 근거와 대상 목록은 lib/http/cache-policy.ts 주석 참고. */
    if (shareable) {
      response.headers.set("Cache-Control", publicCache as string);
    } else {
      // Vercel CDN이 추가하는 must-revalidate 포함 조합을 no-store로 덮어씀
      response.headers.set("Cache-Control", "no-store");
    }
    response.headers.delete("Pragma");
    response.headers.delete("Expires");
    if (needsCspCookie) {
      /* CSP 리비전 쿠키를 실제로 새로 심는 응답에서만 낡은 캐시를 비운다.
         쿠키를 심지 않는(= 공유 캐시로 나가는) 응답에 이게 섞이면 그 한 벌을 받는
         모든 방문자의 브라우저 캐시를 지우게 된다. needsCspCookie 는 위에서 이미
         !shareable 로 묶여 있어 그 경우가 나오지 않는다. */
      response.headers.set("Clear-Site-Data", '"cache"');
    }
  } else if (isApiPath) {
    if (!response.headers.has("Cache-Control")) {
      response.headers.set("Cache-Control", "no-store");
    }
    response.headers.delete("Pragma");
    response.headers.delete("Expires");
  }

  return response;
}

function requestWithPathnameHeader(request: NextRequest): NextRequest {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(WOODONG_PATHNAME_HEADER, request.nextUrl.pathname);
  return new NextRequest(request.nextUrl, { headers: requestHeaders });
}

/* N6 — 레거시·죽은 경로 표(구 EXACT_REDIRECTS)는 lib/seo/redirect-map.ts 로 옮겼다.
   표는 데이터고 이 파일은 보안 헤더·세션·게이트가 얽힌 실행 코드다. 분리해 두어야
   (1) 표 한 줄 고치려고 보안 코드를 열지 않고 (2) 검사 스크립트가 next/server 를
   끌어들이지 않고 표를 읽는다.

   옮기면서 딱 한 줄이 바뀌었다 — "/reports": "/analysis" 를 삭제했다.
   /reports 는 2026-07-25 부터 실제 월간 실거래 리포트 허브(app/reports/page.tsx)가
   있는 살아 있는 경로인데, 미들웨어가 파일 시스템 라우트보다 먼저 도는 탓에 그
   페이지가 통째로 가려져 있었다. 사이트맵·llms.txt 는 /reports 를 광고하는데 실제로는
   /analysis 로 308 되고 있었다. 같은 사고를 막으려고 scripts/check-redirect-map.mjs
   가 "from 이 아직 살아 있는 라우트인가"를 매 릴리스 검사한다. */

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((c) => {
    to.cookies.set(c.name, c.value);
  });
}

/**
 * 구 `?_wd=<rev>` 캐시 우회 파라미터 제거 — URL 을 https://nuguzip.com/ 형태로
 * 유지해야 네이버 지도 등 도메인/URL 등록형 API 연동이 가능하다.
 * (stale 캐시 대응은 CSP_REV_COOKIE 비교 + Clear-Site-Data 응답이 단독으로 담당)
 * 과거 공유·북마크된 `?_wd=` 링크는 파라미터를 벗겨 308 정규화한다.
 */
/* [939 · I004] /api/admin/* 전용 고정창 카운터 — 엣지 런타임 안전(전역 Map 뿐).
   창이 바뀌면 통째로 새 Map 으로 교체해 무한 성장도 막는다. */
const ADMIN_RL_MAX = 120;
const ADMIN_RL_WINDOW_MS = 60_000;
let adminRlWindowStart = 0;
let adminRlCounts = new Map<string, number>();

function adminApiRateLimit(request: NextRequest): NextResponse | null {
  const now = Date.now();
  if (now - adminRlWindowStart >= ADMIN_RL_WINDOW_MS) {
    adminRlWindowStart = now;
    adminRlCounts = new Map();
  }
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const n = (adminRlCounts.get(ip) ?? 0) + 1;
  adminRlCounts.set(ip, n);
  if (n <= ADMIN_RL_MAX) return null;
  return NextResponse.json(
    { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
    {
      status: 429,
      headers: {
        "Retry-After": Math.ceil((adminRlWindowStart + ADMIN_RL_WINDOW_MS - now) / 1000).toString(),
        "X-RateLimit-Limit": String(ADMIN_RL_MAX),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}

function maybeStripLegacyWdParam(request: NextRequest): NextResponse | null {
  if (request.method !== "GET") return null;
  if (!request.nextUrl.searchParams.has("_wd")) return null;
  const url = request.nextUrl.clone();
  url.searchParams.delete("_wd");
  return applySecurityHeaders(NextResponse.redirect(url, 308), request);
}

/* [1253 · 1] 단지 화면 몰림 제한 — 인스턴스 메모리 고정 창(판정 규칙·근거는 lib/security/complex-crawl-guard.ts) */
const complexCrawlGuard = createCrawlGuard();

function clientIp(request: NextRequest): string | null {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}

/** [1085] 서버 액션("use server")을 쓰는 화면 경로 — 이 밖의 Next-Action POST 는 엣지에서 400 */
const SERVER_ACTION_PATHS: readonly string[] = ["/safety"];

export async function middleware(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const isApi = request.nextUrl.pathname.startsWith("/api");
  const origin = request.headers.get("origin");
  const hostname = normalizeHost(host);

  /* [950 · 운영 필수 11] 가치 없는 크롤러는 엣지에서 끝낸다 — 함수(ISR 렌더)까지
     가지 않는다. 표는 robots.txt 와 같다(lib/security/blocked-crawlers.ts). 크론
     경로는 헤드리스 curl 이라 UA 가 겹칠 일이 없지만 원칙상 제외한다. */
  if (
    !request.nextUrl.pathname.startsWith("/api/cron/") &&
    isBlockedCrawler(request.headers.get("user-agent"))
  ) {
    return new NextResponse("crawler not permitted — see /robots.txt", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  /* [1085] 서버 액션이 없는 경로로 온 Next-Action POST — 이 사이트의 서버 액션은 /safety(app/safety/actions.ts) 한 곳뿐인데
     "/" 로 Next-Action 헤더 POST 가 와서 "Failed to find Server Action"(오래된·남의 배포 id) 오류가 7일 21회 쌓였다(운영 오류 묶음 2위 ·
     한 클라이언트의 자동 반복). 함수(ISR 렌더)까지 보내지 않고 엣지에서 400. 새 서버 액션을 만들면 SERVER_ACTION_PATHS 에 경로를 더한다
     (tests/unit/review-1085 가 "use server" 파일과 이 목록을 맞춰 본다). */
  if (
    request.method === "POST" &&
    request.headers.has("next-action") &&
    !SERVER_ACTION_PATHS.some((p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`))
  ) {
    return new NextResponse("no server action on this path", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  /* [1007 · V2a-6] /embed/* 는 외부 블로그·카페의 <iframe> 용이다 — noindex(app/embed/layout.tsx) 인데
     실측 1,723회/일 함수가 돌았다(ISR 3600s 인데도 롱테일 단지 id 마다 콜드 렌더). 크롤러(UA 표식·
     검색엔진 포함 — robots.txt 도 /embed 를 막는다)에게는 엣지에서 403. 사람의 iframe 요청은 브라우저
     UA 라 걸리지 않는다. 판정은 lib/client/is-bot-ua(리포터·web-vitals 라우트와 같은 규칙). */
  if (request.nextUrl.pathname.startsWith("/embed/") && isBotUserAgent(request.headers.get("user-agent"))) {
    return new NextResponse("embed widgets are for browsers — see /robots.txt", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  /* [1088 · 비용] 크롤러의 링크 미리 받기(prefetch) · 화면 안 이동 RSC 는 엣지에서 끝낸다(204 · 본문 없음 · 캐시 안 함).
     JS 를 실행하는 크롤러가 화면을 열면 next/link 가 보이는 링크를 전부 미리 받았다(로컬 측정 · PerplexityBot UA · 끝까지 스크롤:
     단지 화면 1회 21건 · 동 화면 36건 · 홈 27건) — 받는 곳 대부분이 캐시에 없는 롱테일 ISR 이라 그 자리에서 렌더·저장됐다.
     크롤러는 화면 안에서 이동하지 않으므로 쓸모가 없다(Next 도 자기 목록의 봇에게는 미리 받지 않는다 — 그 목록에 없는
     PerplexityBot · OAI-SearchBot · Amazonbot 등이 여기 걸린다). 크롤러가 화면을 여는 요청(문서)은 그대로 지나간다.
     판정은 lib/security/bot-prefetch(미들웨어에는 RSC 헤더가 지워져 온다 — Next-Url · Sec-Fetch-Dest 로 가른다).
     링크 쪽 규칙(사람도 "손이 닿을 때"만)은 app/components/IntentLink — 이 줄은 예전 번들 · 직접 부른 router.prefetch 몫. */
  if (
    isScriptPageFetch({ method: request.method, pathname: request.nextUrl.pathname, get: (name) => request.headers.get(name) }) &&
    isBotUserAgent(request.headers.get("user-agent"))
  ) {
    /* 1% 표본 — 막은 양과 누가 막혔는지(경로는 쿼리 없이 앞 60자) */
    if (Math.random() < 0.01) {
      const ua = (request.headers.get("user-agent") ?? "").slice(0, 120);
      console.info(`[bot-prefetch] 204 path=${request.nextUrl.pathname.slice(0, 60)} ua="${ua}"`);
    }
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  }

  /* [1253 · 1] 단지 화면(/complex/*) 몰림 제한 — DB 비정상 종료 17번(7일)이 전부 단지 화면 연속 렌더 직후였다.
     맨 "Mozilla/5.0"은 403, 봇은 계열별 · 해외 표식 없는 브라우저는 IP별 · 인스턴스 합계로 분당 상한을 넘으면 429(Retry-After).
     검색엔진(구글·네이버·다음·빙)은 넉넉한 상한만 건다. 막힌 요청은 5% 표본만 로그로 남긴다(누가 · 왜). */
  if (request.nextUrl.pathname.startsWith("/complex/")) {
    const ua = request.headers.get("user-agent");
    const decision = complexCrawlGuard.decide({
      method: request.method,
      pathname: request.nextUrl.pathname,
      userAgent: ua,
      country: request.headers.get("x-vercel-ip-country"),
      ip: clientIp(request),
      isBot: isBotUserAgent(ua),
      now: Date.now(),
    });
    if (decision.action !== "pass") {
      if (Math.random() < 0.05) {
        console.info(`[complex-guard] ${decision.status} reason=${decision.reason} ua="${(ua ?? "").slice(0, 100)}"`);
      }
      const headers: Record<string, string> = {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      };
      if (decision.action === "limit") headers["Retry-After"] = String(decision.retryAfterSec);
      return new NextResponse(
        decision.action === "block" ? "crawler not permitted — see /robots.txt" : CRAWL_LIMIT_BODY,
        { status: decision.status, headers },
      );
    }
  }

  /* [939 · I004] 관리자 API 속도 제한 — 25개 라우트의 유일한 관문(이 미들웨어)에서
     IP당 분 120회로 막는다. 관리자 화면의 정상 사용은 분당 수십 회를 넘지 않고,
     403 반복 탐침·스크레이핑이 이 문턱에 걸린다. 엣지 격리 인스턴스별 메모리라
     전역 정밀 카운터는 아니지만(격리마다 별도 창), 남용 패턴을 끊는 데는 충분하고
     오탐(정상 관리자 차단) 위험이 사실상 없다 — 정밀함보다 오탐 없음을 골랐다. */
  if (request.nextUrl.pathname.startsWith("/api/admin")) {
    const limited = adminApiRateLimit(request);
    if (limited) return applySecurityHeaders(limited, request);
  }

  // m.·www. → 정식 도메인 정규화 — 네이버 지도 등 URL 등록형 API 대응.
  // [947 · 도메인 전환 준비] NEXT_PUBLIC_SITE_ORIGIN 을 새 도메인으로 바꾸면
  // 구 도메인(nuguzip.com 계열)로 온 요청도 여기서 새 정식 도메인으로 308 —
  // 별도 코드 수정 없이 env 전환만으로 리다이렉트가 켜진다(경로·쿼리 보존).
  {
    const canonicalHost = normalizeHost(new URL(DEFAULT_DESKTOP_ORIGIN).host);
    const legacyHosts = new Set([
      "nuguzip.com",
      "www.nuguzip.com",
      "m.nuguzip.com",
      `www.${canonicalHost}`,
      `m.${canonicalHost}`,
    ]);
    /* [951→952 · 도메인 전환] 구 도메인 → 새 도메인 308 은 **NEXT_PUBLIC_SITE_ORIGIN 이 명시적으로
       설정된 뒤에만** 켠다. 코드 기본값만으로 켜지면, 새 도메인을 Vercel 에 붙이기 전에
       배포된 경우 nuguzip.com 요청이 아직 없는 호스트로 튕겨 사이트가 통째로 죽는다.
       952 현재 기본 origin 은 다시 nuguzip.com 이고(구매 전), 2026-09-08 구매 뒤
       `node scripts/domain-switch.mjs naezipnow.com` 이 기본값을 바꾼다. 그래도 이 분기는
       env 가 있어야만 산다. 순서: 도메인 구매·연결 → env 설정 → 재배포.
       www./m. 서브도메인 정규화(같은 도메인 안)는 env 와 무관하게 항상 켠다. */
    const redirectArmed = Boolean(process.env.NEXT_PUBLIC_SITE_ORIGIN?.trim());
    const sameFamily = hostname === `www.${canonicalHost}` || hostname === `m.${canonicalHost}`;
    /* /api/cron/* 는 예외 — GitHub Actions ETL 이 구 도메인으로 헤드리스 호출하고 308 을
       따라가지 않는다(vercel.app 리다이렉트 사고와 같은 기제). 워크플로의 크론 주소는
       구 도메인을 유지한다(docs/ops/domain-migration.md). */
    const isCronPath = request.nextUrl.pathname.startsWith("/api/cron/");
    if (
      hostname &&
      hostname !== canonicalHost &&
      legacyHosts.has(hostname) &&
      !isCronPath &&
      (redirectArmed || sameFamily)
    ) {
      const canonical = new URL(
        request.nextUrl.pathname + request.nextUrl.search,
        DEFAULT_DESKTOP_ORIGIN,
      );
      canonical.searchParams.delete("_wd");
      return applySecurityHeaders(NextResponse.redirect(canonical, 308), request);
    }
  }

  const wdStrip = maybeStripLegacyWdParam(request);
  if (wdStrip) return wdStrip;

  // 앱인토스 미니앱(Webview) CORS
  if (isApi && isAllowedMiniAppOrigin(origin)) {
    if (request.method === "OPTIONS") {
      const preflight = new NextResponse(null, { status: 204 });
      preflight.headers.set("Content-Type", "text/plain; charset=utf-8");
      applyMiniAppPreflight(preflight.headers, origin);
      return applySecurityHeaders(preflight, request);
    }
  }

  // 운영(production) 배포를 배포별 `*.vercel.app` URL(예: nuguzip-<hash>-...vercel.app)로
  // 열면 그 URL은 매 배포마다 바뀌어 네이버 지도 등 "도메인 화이트리스트" 기능이 깨진다.
  // 정식 도메인(nuguzip.com)으로 308 정규화해 항상 등록된 origin에서 동작하게 한다.
  // (preview 배포는 VERCEL_ENV !== "production" 이라 리다이렉트하지 않음 → 미리보기 테스트 보존)
  //
  // 단, /api/cron/* 는 제외 — Vercel 크론은 배포별 `*.vercel.app` URL 로 호출하고
  // 리다이렉트를 따라가지 않는다. 이 308 때문에 소셜 크론이 2026-08-16 02:00 UTC
  // 정시에 왔다가 함수 실행 없이 죽었다(실측: 런타임 로그 308, social_uploads 0행).
  // 크론 경로는 헤드리스 호출이라 도메인 화이트리스트 문제와 무관하고,
  // 인증은 핸들러 안의 authorizeCron(CRON_SECRET)이 그대로 지킨다.
  if (process.env.VERCEL_ENV === "production") {
    const isCronPath = request.nextUrl.pathname.startsWith("/api/cron/");
    if (!isCronPath && hostname.endsWith(".vercel.app")) {
      const canonical = new URL(
        request.nextUrl.pathname + request.nextUrl.search,
        DEFAULT_DESKTOP_ORIGIN,
      );
      const redirect = NextResponse.redirect(canonical, 308);
      return applySecurityHeaders(redirect, request);
    }
  }

  /* [#51] 단지 한글 슬러그 정규화 — /complex/{base64} 구 URL 26,126개와 낡은
     슬러그를 표준 슬러그로 308. DB 조회 0회(이름이 id 안에 인코딩돼 있다).
     스트리밍 이전(미들웨어)이라 상태코드가 확실히 308 로 나간다 — 페이지 단
     redirect 는 loading 경계 뒤라 200 으로 굳는 문제가 있었다(soft-404 실측과
     같은 기제). 어떤 예외도 사이트 전체를 못 세우게 통째로 감싼다. */
  /* [949 · 계측 → 1007 종료] /notes/new UA 표본(20%)은 뗐다. 답이 나왔다(2026-09-20 로그): 표식 없는
     데스크톱 크롬 UA(Chrome/144~150, X11·Win·Mac)의 헤드리스 크롤과 meta-webindexer — 사람이 아니다.
     하루 ~360건의 로그 이벤트(Observability Events 과금)를 더 낼 이유가 없다. 대응은 이 판의
     클라이언트 봇 판정·힌트 쿠키(비콘·세션 조회 차단)로 했다. */
  if (request.nextUrl.pathname.startsWith("/complex/")) {
    /* [949 · 계측] 단지 허브는 하루 6천 회 넘게 함수가 도는데(ISR 미스, 1.5초에 1개
       꼴로 롱테일을 훑는 크롤러) 런타임 로그에는 UA 가 남지 않아 **누가** 훑는지
       알 수 없었다. UA 앞 160자만 엣지 로그에 남긴다 — 사람 방문은
       web_vitals 로 이미 보이므로 이 표본은 사실상 봇 구성표다. 가치 없는 봇이면
       robots/차단으로, 검색엔진이면 크롤 예산 조정으로 대응한다(개인정보 아님).
       [1007] 5% → 1%: 구성은 이미 안다(PerplexityBot·Amazonbot·OAI-SearchBot·Googlebot·
       meta-webindexer·KeenableBot·표식 없는 크롬). 하루 ~445 → ~90 이벤트로 줄이되 추세는 남긴다. */
    if (Math.random() < 0.01) {
      const ua = (request.headers.get("user-agent") ?? "").slice(0, 160);
      /* [1088] 화면 요청(문서)과 스크립트 fetch(미리 받기 · 화면 안 이동 RSC)를 나눠 센다 */
      const kind = isScriptPageFetch({ method: request.method, pathname: request.nextUrl.pathname, get: (name) => request.headers.get(name) })
        ? " fetch=1"
        : "";
      console.info(`[ua-sample] complex ua="${ua}"${kind}`);
    }
    try {
      const rest = request.nextUrl.pathname.slice("/complex/".length);
      // 하위 세그먼트(/complex/tx/... 등)는 손대지 않는다 — 단지 상세 1세그먼트만.
      if (rest && !rest.includes("/")) {
        const expected = expectedComplexParam(rest);
        if (expected !== null) {
          const target = new URL(
            `/complex/${encodeURIComponent(expected)}${request.nextUrl.search}`,
            request.url,
          );
          return applySecurityHeaders(NextResponse.redirect(target, 308), request);
        }
      }
    } catch {
      /* 정규화 실패는 통과 — 페이지가 기존 규칙대로 처리한다 */
    }
  }

  const sessionResponse = await updateSession(requestWithPathnameHeader(request));
  const path = request.nextUrl.pathname.replace(/\/$/, "") || "/";

  // 단일 도메인 운영: 과거 `/m/*` 모바일 도메인 경로 레거시는 동일 도메인 루트 경로로 정규화합니다.
  if (path === "/m" || path.startsWith("/m/")) {
    const stripped = path === "/m" ? "/" : path.replace(/^\/m/, "");
    /* `/m//evil.com` 은 여기서 `//evil.com` 이 되고, new URL("//evil.com", origin) 은
       프로토콜 상대 URL 이라 **다른 호스트**로 해석된다 — 그대로 두면 우리 도메인이
       오픈 리다이렉터가 된다. `/` 하나로 시작하고 다음 글자가 `/`·`\` 가 아닌 경로만
       인정하고(백슬래시는 브라우저가 `/` 로 정규화한다), 나머지는 루트로 보낸다. */
    const normalizedMobilePath = safeInternalPath(stripped, "/");
    const target = new URL(normalizedMobilePath, request.url);
    request.nextUrl.searchParams.forEach((v, k) => target.searchParams.set(k, v));
    const redirect = NextResponse.redirect(target);
    copyCookies(sessionResponse, redirect);
    return applySecurityHeaders(redirect, request);
  }

  const target = EXACT_REDIRECTS[path];
  if (target) {
    const u = new URL(target, request.url);
    request.nextUrl.searchParams.forEach((v, k) => {
      if (k === "next" && !u.searchParams.has("callbackUrl")) {
        u.searchParams.set("callbackUrl", v);
      } else if (k !== "next") {
        u.searchParams.set(k, v);
      }
    });
    /* 영구 이전. GET·HEAD 는 301, 나머지는 메서드 보존을 위해 308.
       고른 근거는 lib/seo/redirect-map.ts 상단 주석 참고. */
    const redirect = NextResponse.redirect(u, legacyRedirectStatus(request.method));
    copyCookies(sessionResponse, redirect);
    return applySecurityHeaders(redirect, request);
  }

  /* [967 · 30d] 꼬리가 가변인 구 URL(/area/<지역명>, /community/tag/<태그>) — 표는
     lib/seo/redirect-map.ts PREFIX_REDIRECTS. 상태 코드·쿠키 처리는 위 정확 일치와 같다.
     원 요청의 쿼리는 대상이 이미 가진 키(?q= 등)를 덮지 않게만 이어 붙인다. */
  const prefixTarget = resolvePrefixRedirect(path);
  if (prefixTarget) {
    const u = new URL(prefixTarget, request.url);
    request.nextUrl.searchParams.forEach((v, k) => {
      if (k === "next") {
        if (!u.searchParams.has("callbackUrl")) u.searchParams.set("callbackUrl", v);
      } else if (!u.searchParams.has(k)) {
        u.searchParams.set(k, v);
      }
    });
    const redirect = NextResponse.redirect(u, legacyRedirectStatus(request.method));
    copyCookies(sessionResponse, redirect);
    return applySecurityHeaders(redirect, request);
  }

  // 구 커뮤니티 게시글 경로(/post/:id, /community/:id) → /town 피드로 1홉 직행.
  // (/community, /community/write, /community/create 는 위 EXACT_REDIRECTS 에서 먼저 처리됨)
  const postMatch = /^\/(?:post|community)\/([^/]+)$/.exec(path);
  if (postMatch) {
    const redirect = NextResponse.redirect(
      new URL(`/town?post=${encodeURIComponent(postMatch[1])}`, request.url),
      legacyRedirectStatus(request.method),
    );
    copyCookies(sessionResponse, redirect);
    return applySecurityHeaders(redirect, request);
  }

  /* [1007 · V2a-7] 로그인 전용 화면(/my/analyses·/admin 등 — 목록·기준은 lib/auth/edge-login-guard.ts)은
     세션 쿠키가 **없으면** 여기서 /login 으로 302. 실측 /my/analyses 367회/일이 함수를 띄워
     safeAuth() → redirect 로 끝나고 있었다. 서버 가드는 그대로(쿠키가 있으나 무효인 경우 담당).
     302 인 이유: 로그인하면 같은 URL 이 열린다 — 영구 이전이 아니다. */
  /* [1076] 자동 로그인 끔 + 브라우저 다시 열림 → 세션 종료(302 같은 주소). 로그인 가드보다 앞 — 종료 뒤 두 번째
     요청이 /my 류면 그때 가드가 /login 으로 보낸다. */
  if (!isApi) {
    const ended = endSessionIfBrowserClosed(request);
    if (ended) return applySecurityHeaders(ended, request);
  }

  if (
    !isApi &&
    needsLoginAtEdge(path) &&
    !hasSessionCookieName(request.cookies.getAll().map((c) => c.name))
  ) {
    const redirect = NextResponse.redirect(
      new URL(loginRedirectHref(path, request.nextUrl.search), request.url),
      302,
    );
    /* 쿠키에 따라 갈리는 응답 — 어떤 공유 캐시에도 남기지 않는다(문서가 아닌 Accept 로 와도) */
    redirect.headers.set("Cache-Control", "no-store");
    copyCookies(sessionResponse, redirect);
    applyAuthedHint(request, redirect);
    return applySecurityHeaders(redirect, request);
  }

  const gated = await applyPrivateSiteGate(request, sessionResponse);
  /* [992 · A1] 보관 영역은 색인에서 뺀다 — 라우트는 살아 있고 링크는 따라가되(follow),
     검색에는 나오지 않는다. 목록은 lib/seo/archived-routes.ts 하나다. */
  if (!isApi && isArchivedPath(path)) gated.headers.set("X-Robots-Tag", "noindex, follow");
  /* [992] `x-woodong-shell` 응답 헤더 삭제 — 단일 도메인 전환 뒤 항상 "desktop" 이었고 읽는
     곳이 0 이었다(모바일/데스크톱은 뷰포트 기준 반응형). 매 응답에 붙던 죽은 헤더. */
  if (isApi) applyMiniAppCors(gated.headers, origin);
  /* [1007 · V2a-1] 힌트 쿠키 전이 — 문서·RSC 응답에만(API 응답은 매처에서 대부분 빠졌고, 남은 것도
     브라우저 문서가 아니다). applySecurityHeaders 앞이어야 no-store 판정이 맞는다. */
  if (!isApi) applyAuthedHint(request, gated);
  return applySecurityHeaders(gated, request);
}

export const config = {
  matcher: [
    /*
     * Supabase 세션 갱신 + 레거시 리다이렉트 + 보안 헤더
     * [OPT-14] 정적 자산 제외 목록 확장 — sw.js·manifest·icons·fonts·robots·
     * sitemap·feed·.well-known 은 미들웨어(110KB)를 지날 이유가 없다.
     * [967 · 30b·30c] security.txt·app-ads.txt(public/ 정적 파일)도 같은 이유로 제외 —
     * 미들웨어를 지나면 문서로 오인돼 no-store 가 덮여 next.config 의 하루 캐시가 죽는다.
     *
     * [1007 · V2a-9] `/api/` 를 첫 매처에서 뺐다 — 미들웨어 호출 48,920회/일 중 API 몫(~10,000)이
     * 대부분 봇의 비콘·세션 조회였다. 미들웨어가 /api 에 하던 일은 아래 세 매처가 **조건부로** 이어받는다
     * (매처 조건은 엣지 라우팅 단계에서 평가되므로 안 맞는 요청은 함수가 뜨지 않는다):
     *   ① /api/admin/* — IP 당 분 120회 속도 제한(adminApiRateLimit)은 이 미들웨어가 유일한 관문.
     *   ② Origin 헤더가 있는 /api/* — 앱인토스 미니앱 CORS(applyMiniAppCors·preflight). CORS 헤더는
     *      Origin 이 실린 요청에만 의미가 있고 preflight(OPTIONS)는 항상 Origin 을 싣는다 → 손실 0.
     *      (사이트 자체의 same-origin POST 도 Origin 을 실으므로 여기 걸린다 — 봇의 GET 이 빠지는 게 핵심.)
     *   ③ 차단 크롤러 UA(lib/security/blocked-crawlers.ts BLOCKED_CRAWLERS 와 같은 13개 이름([1087] meta-webindexer 추가) — 매처는
     *      정적 문자열이어야 해서 여기 한 번 더 적는다; tests/unit/probes-1007.test.ts 가 동기화를 검사)
     *      의 /api/* — 엣지 403 유지.
     * 빠진 것과 그 근거: 보안 헤더(nosniff 등)는 next.config.ts headers() 의 `/api/:path*` 묶음(V2b)이
     * 그대로 싣는다. "라우트가 안 실었을 때만 no-store" 는 실질 손실이 없다 — 헤더 없는 API 응답은
     * Vercel 기본값(`public, max-age=0, must-revalidate`)이라 CDN 도 브라우저도 저장하지 않는다
     * (next.config.ts 의 같은 주석). Supabase 세션 갱신·vercel.app 호스트 정규화·`?_wd=` 제거·
     * PRIVATE_SITE 게이트는 API GET 에 필요 없다(각각 문서 요청이 담당·헤드리스 호출 무관·문서 URL 전용·
     * 운영은 PRIVATE_SITE 미사용 — 켤 때는 이 매처를 다시 볼 것).
     */
    "/((?!api/|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|robots\\.txt|security\\.txt|app-ads\\.txt|sitemap[^/]*\\.xml|feed\\.xml|icons/|fonts/|\\.well-known/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
    "/api/admin/:path*",
    /* [1053] 옛 주소(nuguzip.com)로 돌아온 로그인 콜백 — 위 "구 도메인 → 새 도메인 308"이 /api 에도 걸리게.
       운영 실측 2026-10-09: 서버 설정 AUTH_URL 이 옛 주소라 구글이 nuguzip.com/api/auth/callback/google 로 돌려보냈고,
       로그인을 시작한 naezipnow.com 의 확인 쿠키(PKCE)가 없어 "pkceCodeVerifier value could not be parsed" 로 실패했다.
       여기서 같은 경로·쿼리로 naezipnow.com 에 넘기면 쿠키가 있는 쪽에서 콜백이 끝난다(토큰 교환의 redirect_uri 는
       처음 보낸 nuguzip.com 그대로라 구글 검사도 통과). AUTH_URL 을 새 주소로 바꾼 뒤에는 이 매처에 걸릴 요청이 없다. */
    { source: "/api/auth/:path*", has: [{ type: "header", key: "host", value: "(?:www\\.|m\\.)?nuguzip\\.com" }] },
    { source: "/api/auth/:path*", has: [{ type: "header", key: "x-forwarded-host", value: "(?:www\\.|m\\.)?nuguzip\\.com" }] },
    { source: "/api/:path*", has: [{ type: "header", key: "origin" }] },
    {
      source: "/api/:path*",
      has: [
        {
          type: "header",
          key: "user-agent",
          value:
            ".*(?:AhrefsBot|SemrushBot|MJ12bot|DotBot|BLEXBot|DataForSeoBot|serpstatbot|Barkrowler|ZoominfoBot|PetalBot|Bytespider|ImagesiftBot|meta-webindexer).*",
        },
      ],
    },
  ],
};
