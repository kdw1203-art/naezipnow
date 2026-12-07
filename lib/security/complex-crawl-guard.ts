/**
 * [1253 · 1] 단지 화면(/complex/*) 몰림 제한 — 엣지에서 판정하는 순수 모듈.
 *
 * ── 왜 ───────────────────────────────────────────────────────────────────────
 * DB 가 7일 동안 17번 비정상 종료됐고, 매번 직전에 단지 화면이 연달아 렌더됐다(예: 96초에 100곳,
 * PostgREST 호출 평소의 10배). 단지 화면은 2.4만 곳의 롱테일이라 크롤러가 훑으면 거의 전부 ISR
 * 미스 → 렌더 1번에 조회 15~20개가 DB 로 간다.
 * 운영 실측(2026-12-07 10:53~16:51 KST, 미들웨어 UA 1% 표본 100건 ≈ 단지 요청 1만 회):
 *   · 표식 없는 브라우저 UA 48건 — 엣지 지역이 sin1·iad1·sfo1·hnd1·cle1·gru1·bom1… 로 **한국(icn1)이 0건**
 *   · Amazonbot 21 · ClaudeBot 12 · 맨 "Mozilla/5.0"(플랫폼 없음) 7 · Applebot 4 · Yeti(네이버) 4(icn1)
 * 사람 방문(한국)은 거의 없고, 대부분 해외에서 오는 자동 수집이다.
 *
 * ── 규칙 (요청 1건 → pass / 403 / 429) ─────────────────────────────────────────
 * 1. 빈 UA · 맨 "Mozilla/5.0" → 403. 진짜 브라우저는 플랫폼 괄호를 반드시 싣는다.
 * 2. 검색엔진(구글·네이버·다음·빙·덕덕고) → 계열별 분당 SEARCH_ENGINE_PER_MIN. 넘으면 429(검색엔진은 429 를
 *    "천천히"로 받아들인다). 포털 검색 노출이 걸린 봇이라 넉넉히 둔다.
 * 3. 공유 미리보기 봇(카카오톡·페이스북·X·슬랙·텔레그램 …) → 계열별 분당 PREVIEW_BOT_PER_MIN.
 * 4. 그 밖의 봇 표식(Amazonbot·ClaudeBot·GPTBot·Applebot …) → 계열별 분당 OTHER_BOT_PER_MIN.
 *    소유자 승인으로 열어 둔 AI 검색 봇도 **막지는 않는다** — 속도만 묶는다(lib/seo/ai-crawlers.ts).
 * 5. 봇 표식 없는 브라우저
 *    · 해외(x-vercel-ip-country ≠ KR): IP 당 분당 FOREIGN_BROWSER_PER_IP, 이 인스턴스 해외 합계 분당 FOREIGN_BROWSER_TOTAL_PER_MIN
 *    · 국내(또는 나라 모름): IP 당 분당 DOMESTIC_PER_IP — 사람은 1분에 단지 40곳을 열지 않는다.
 *
 * ── 한계(알고 고른 것) ──────────────────────────────────────────────────────────
 * 카운터는 미들웨어 인스턴스 메모리다(지역·인스턴스마다 따로) — 전역 정밀 카운터가 아니다. 그래도 한 크롤러의
 * 몰림은 한 지역 인스턴스로 모이고(Amazonbot→iad1, ClaudeBot→cle1), 몰림의 꼭대기를 깎는 데는 충분하다.
 * 전역 제한은 Vercel 방화벽(소유자 설정)으로 보탠다. 창이 바뀌면 Map 을 통째로 새로 만들어 무한 성장도 막는다.
 */

export type CrawlGuardDecision =
  | { action: "pass" }
  | { action: "block"; status: 403; reason: string }
  | { action: "limit"; status: 429; retryAfterSec: number; reason: string };

export const CRAWL_GUARD_WINDOW_MS = 60_000;
export const SEARCH_ENGINE_PER_MIN = 60;
export const PREVIEW_BOT_PER_MIN = 30;
export const OTHER_BOT_PER_MIN = 12;
export const FOREIGN_BROWSER_PER_IP = 8;
export const FOREIGN_BROWSER_TOTAL_PER_MIN = 30;
export const DOMESTIC_PER_IP = 40;
/** 창 하나에서 기억하는 키의 상한 — 넘으면 창을 새로 시작한다(메모리 상한) */
const MAX_KEYS = 5_000;

const SEARCH_ENGINE_RE = /(googlebot|google-inspectiontool|storebot-google|yeti|daumoa|bingbot|duckduckbot)/i;
const PREVIEW_BOT_RE =
  /(kakaotalk-scrap|facebookexternalhit|facebookcatalog|twitterbot|slackbot|telegrambot|discordbot|whatsapp|linkedinbot|skypeuripreview|vkshare|pinterestbot|redditbot)/i;
/** 계열 이름 뽑기 — "Amazonbot/0.1" → "amazonbot". 이름을 못 뽑으면 "bot" 하나로 묶는다(더 엄격). */
const BOT_FAMILY_RE = /([a-z][a-z0-9_.-]{1,40}?(?:bot|spider|crawler))\b/i;

export type CrawlGuardInput = {
  method: string;
  pathname: string;
  userAgent: string | null;
  /** x-vercel-ip-country (대문자 2글자). 모르면 null */
  country: string | null;
  /** 요청자 IP (x-real-ip → x-forwarded-for 첫 값). 모르면 null */
  ip: string | null;
  /** 이미 봇 표식이 있는가(lib/client/is-bot-ua.isBotUserAgent) */
  isBot: boolean;
  now: number;
};

/** 이 모듈이 지키는 경로인가 — 단지 화면과 그 아래(실거래 상세 등). 문서·RSC 모두. */
export function isGuardedComplexPath(pathname: string): boolean {
  return pathname === "/complex" ? false : pathname.startsWith("/complex/");
}

/** 플랫폼 괄호조차 없는 UA — "Mozilla/5.0" 그대로거나 비어 있음 */
export function isBareUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  if (!ua) return true;
  return /^mozilla\/5\.0$/i.test(ua);
}

export type CrawlerClass = "search" | "preview" | "bot" | "browser";

export function classifyCrawler(userAgent: string | null, isBot: boolean): { cls: CrawlerClass; family: string } {
  const ua = userAgent ?? "";
  const se = ua.match(SEARCH_ENGINE_RE);
  if (se) return { cls: "search", family: se[1].toLowerCase() };
  const pv = ua.match(PREVIEW_BOT_RE);
  if (pv) return { cls: "preview", family: pv[1].toLowerCase() };
  if (isBot) {
    const fam = ua.match(BOT_FAMILY_RE);
    return { cls: "bot", family: fam ? fam[1].toLowerCase() : "bot" };
  }
  return { cls: "browser", family: "browser" };
}

/** 고정 창 카운터 — 인스턴스 메모리. 테스트는 createCrawlGuard 로 새 상태를 만든다. */
export function createCrawlGuard() {
  let windowStart = 0;
  let counts = new Map<string, number>();

  function hit(key: string, now: number): number {
    if (now - windowStart >= CRAWL_GUARD_WINDOW_MS || counts.size >= MAX_KEYS) {
      windowStart = now;
      counts = new Map();
    }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n;
  }

  function retryAfter(now: number, min = 30): number {
    const left = Math.ceil((windowStart + CRAWL_GUARD_WINDOW_MS - now) / 1000);
    return Math.max(min, left);
  }

  function decide(input: CrawlGuardInput): CrawlGuardDecision {
    const method = input.method.toUpperCase();
    if (method !== "GET" && method !== "HEAD") return { action: "pass" };
    if (!isGuardedComplexPath(input.pathname)) return { action: "pass" };

    if (isBareUserAgent(input.userAgent)) {
      return { action: "block", status: 403, reason: "bare-ua" };
    }

    const { cls, family } = classifyCrawler(input.userAgent, input.isBot);
    const now = input.now;

    if (cls === "search" || cls === "preview" || cls === "bot") {
      const cap = cls === "search" ? SEARCH_ENGINE_PER_MIN : cls === "preview" ? PREVIEW_BOT_PER_MIN : OTHER_BOT_PER_MIN;
      const n = hit(`f:${family}`, now);
      if (n > cap) {
        /* 검색엔진은 짧게(다시 와도 되는 시점이 곧 온다), 나머지 봇은 2분 */
        return {
          action: "limit",
          status: 429,
          retryAfterSec: cls === "search" ? retryAfter(now, 30) : retryAfter(now, 120),
          reason: `${cls}:${family}`,
        };
      }
      return { action: "pass" };
    }

    const country = (input.country ?? "").toUpperCase();
    const ip = input.ip?.trim() || "unknown";
    if (country && country !== "KR") {
      const perIp = hit(`fi:${ip}`, now);
      const total = hit("ft", now);
      if (perIp > FOREIGN_BROWSER_PER_IP || total > FOREIGN_BROWSER_TOTAL_PER_MIN) {
        return { action: "limit", status: 429, retryAfterSec: retryAfter(now, 60), reason: `foreign:${country}` };
      }
      return { action: "pass" };
    }
    const perIp = hit(`di:${ip}`, now);
    if (perIp > DOMESTIC_PER_IP) {
      return { action: "limit", status: 429, retryAfterSec: retryAfter(now, 60), reason: "domestic-ip" };
    }
    return { action: "pass" };
  }

  return { decide };
}

/** 429 화면 — 사람에게 보일 수 있으므로 한국어 한 줄. 캐시 금지. */
export const CRAWL_LIMIT_BODY =
  "요청이 많아 잠시 쉬고 있어요. 1~2분 뒤에 다시 열어 주세요. (Too many requests — please retry later.)";
