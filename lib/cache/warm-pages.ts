/**
 * [1253 · 19] 공개 화면 미리 데우기 — /api/cron/warm-pages 가 쓰는 목록과 순차 실행기.
 *
 * ── 왜 필요한가 (운영 실측 2026-12 · 화면 84회 점검) ─────────────────────────
 * 15회가 캐시가 아니라 그 자리에서 새로 그린 응답이었다(x-vercel-cache REVALIDATED · MISS · PRERENDER) —
 * /dong 첫 응답 11.5초, /town/news 3.2초, /today 2.3초. 주기 만료(revalidate = N)는 원인이 아니다: 그건
 * 옛 화면을 먼저 주고 뒤에서 갱신한다(STALE). 문제는 수집 크론 뒤의 즉시 무효화(lib/cache/invalidate ·
 * revalidateTag("market") · revalidatePath)다 — Next 15 의 revalidateTag 는 항목을 그 자리에서 만료시켜
 * **다음 방문자가 렌더를 기다린다**(옛 화면을 주며 뒤에서 갱신하는 revalidateTag(tag, "max") 는 Next 16 부터).
 * 배포 직후 첫 방문도 같다. 그 첫 방문을 사람 대신 이 크론이 맞는다 — 수집·배포 직후 한 번 부르면 된다.
 *
 * ── DB 부담 ─────────────────────────────────────────────────────────────
 * 캐시에 있으면(HIT) 엣지에서 끝나 함수·DB 를 건드리지 않는다. 비었거나 무효화된 화면만 렌더되는데,
 * 그 렌더는 어차피 첫 방문자가 일으킬 것을 앞당길 뿐이다. 한 번에 한 화면 · 사이 1초 — 동시 렌더로
 * DB 를 몰아치지 않는다(DB 가 약하다: 7일 17회 다운).
 *
 * ── 목록 규칙 ───────────────────────────────────────────────────────────
 * ISR 화면만 넣는다 — 매 요청 렌더(force-dynamic) 화면은 데워 봐야 남는 게 없고 DB 만 읽는다.
 * 순서는 "무효화가 잦은 · 많이 여는" 순(실거래 적재가 비우는 화면 먼저). 30곳 상한(WARM_MAX_PAGES).
 */

/** 데울 경로 — 같은 오리진의 ISR 공개 화면만(테스트가 30곳 상한 · 중복 · 모양을 잠근다) */
export const WARM_PAGE_PATHS: readonly string[] = [
  /* 실거래 적재(molit · 하루 3회)가 비우는 화면 + 점검에서 차갑게 걸린 화면 */
  "/",
  "/dong",
  "/today",
  "/tx",
  "/map",
  "/analysis",
  "/analysis/timing",
  "/analysis/temperature",
  "/analysis/accuracy",
  "/analysis/gap",
  "/analysis/scenario",
  "/reports",
  "/digest",
  /* 동네 · 뉴스(뉴스 재검증 하루 3슬롯 · 글 작성이 비운다) */
  "/town",
  "/town/news",
  "/town/experts",
  "/notes",
  /* 청약 · 입주(supply 적재가 비운다) · 경매 · 정비사업 */
  "/apply",
  "/apply/calendar",
  "/supply",
  "/auctions",
  "/redevelopment",
  "/redev-list",
  "/rent",
  /* 안내 · 도구 */
  "/imjang",
  "/calculator",
  "/subscription",
  "/data-sources",
  "/support",
  "/about",
];

export const WARM_MAX_PAGES = 30;
/** 요청 사이 간격 — 동시 렌더를 만들지 않는다 */
export const WARM_SPACING_MS = 1_000;
/** 한 화면 상한 — 점검 최악 11.5초(/dong)의 두 배 남짓. 넘기면 그 화면만 timeout 으로 적고 다음으로 */
export const WARM_TIMEOUT_MS = 25_000;
/** 전체 상한 — 라우트 maxDuration(300초) 안에서 답을 돌려줄 여유를 남긴다 */
export const WARM_BUDGET_MS = 240_000;
/** 로그에서 가려낼 표식 — 봇 표식(lib/client/is-bot-ua BOT_RE)에 걸리지 않는 이름이라 문서 요청이 사람과 같은 길로 간다 */
export const WARM_USER_AGENT = "naezipnow-warm-pages/1";

export type WarmPageResult = {
  path: string;
  /** HTTP 상태 — 연결 실패 · 시간 초과면 null */
  status: number | null;
  /** 머리(header)까지 */
  ttfbMs: number | null;
  /** 본문 끝까지 */
  ms: number;
  /** x-vercel-cache 값 그대로(HIT · STALE · MISS · PRERENDER · REVALIDATED) */
  cache: string | null;
  /** age 헤더(초) */
  age: number | null;
  bytes: number | null;
  /** "timeout" 또는 오류 메시지 앞부분 */
  error: string | null;
};

export type WarmSummary = {
  origin: string;
  startedAt: string;
  totalMs: number;
  attempted: number;
  /** 2xx */
  ok: number;
  failed: number;
  /** 전체 상한에 걸려 열지 못한 경로 */
  skipped: string[];
  /** x-vercel-cache 값별 개수("-" = 헤더 없음 · 실패) */
  cache: Record<string, number>;
  slowest: { path: string; ms: number } | null;
  results: WarmPageResult[];
};

export type WarmOptions = {
  origin: string;
  paths?: readonly string[];
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  spacingMs?: number;
  timeoutMs?: number;
  budgetMs?: number;
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 같은 오리진의 경로만 · 중복 제거 · 상한 — 목록 밖 주소로 나가는 길(SSRF)을 만들지 않는다 */
export function normalizeWarmPaths(origin: string, paths: readonly string[]): string[] {
  const base = new URL(origin);
  const out: string[] = [];
  for (const raw of paths) {
    if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) continue;
    let u: URL;
    try {
      u = new URL(raw, base);
    } catch {
      continue;
    }
    if (u.origin !== base.origin) continue;
    const p = u.pathname + u.search;
    if (!out.includes(p)) out.push(p);
    if (out.length >= WARM_MAX_PAGES) break;
  }
  return out;
}

function errorLabel(err: unknown): string {
  const name = (err as { name?: string } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  const msg = err instanceof Error ? err.message : String(err);
  return msg.slice(0, 120) || "error";
}

async function warmOne(
  url: string,
  path: string,
  fetchImpl: typeof fetch,
  now: () => number,
  timeoutMs: number,
): Promise<WarmPageResult> {
  const t0 = now();
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: { "user-agent": WARM_USER_AGENT, accept: "text/html" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ttfbMs = Math.round(now() - t0);
    /* 본문까지 받아야 렌더 · 캐시 저장이 끝까지 간다(머리만 받고 끊으면 함수가 중간에 접힐 수 있다) */
    const body = await res.arrayBuffer();
    const ageRaw = Number(res.headers.get("age"));
    return {
      path,
      status: res.status,
      ttfbMs,
      ms: Math.round(now() - t0),
      cache: res.headers.get("x-vercel-cache"),
      age: Number.isFinite(ageRaw) && res.headers.has("age") ? ageRaw : null,
      bytes: body.byteLength,
      error: null,
    };
  } catch (err) {
    return {
      path,
      status: null,
      ttfbMs: null,
      ms: Math.round(now() - t0),
      cache: null,
      age: null,
      bytes: null,
      error: errorLabel(err),
    };
  }
}

/**
 * 경로를 하나씩 · 간격을 두고 연다. 실패한 화면은 적고 넘어간다(한 화면이 전체를 멈추지 않는다).
 * 전체 상한에 닿을 것 같으면(남은 시간 < 한 화면 상한) 나머지는 열지 않고 skipped 로 돌려준다.
 */
export async function warmPages(opts: WarmOptions): Promise<WarmSummary> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? (() => Date.now());
  const spacingMs = opts.spacingMs ?? WARM_SPACING_MS;
  const timeoutMs = opts.timeoutMs ?? WARM_TIMEOUT_MS;
  const budgetMs = opts.budgetMs ?? WARM_BUDGET_MS;
  const origin = new URL(opts.origin).origin;
  const paths = normalizeWarmPaths(origin, opts.paths ?? WARM_PAGE_PATHS);

  const started = now();
  const startedAt = new Date().toISOString();
  const results: WarmPageResult[] = [];
  const skipped: string[] = [];

  for (let i = 0; i < paths.length; i++) {
    if (i > 0 && spacingMs > 0) await sleep(spacingMs);
    if (now() - started + timeoutMs > budgetMs) {
      skipped.push(...paths.slice(i));
      break;
    }
    results.push(await warmOne(origin + paths[i], paths[i], fetchImpl, now, timeoutMs));
  }

  const cache: Record<string, number> = {};
  let ok = 0;
  let slowest: WarmSummary["slowest"] = null;
  for (const r of results) {
    const key = r.cache ?? "-";
    cache[key] = (cache[key] ?? 0) + 1;
    if (r.status !== null && r.status >= 200 && r.status < 300) ok += 1;
    if (!slowest || r.ms > slowest.ms) slowest = { path: r.path, ms: r.ms };
  }

  return {
    origin,
    startedAt,
    totalMs: Math.round(now() - started),
    attempted: results.length,
    ok,
    failed: results.length - ok,
    skipped,
    cache,
    slowest,
    results,
  };
}
