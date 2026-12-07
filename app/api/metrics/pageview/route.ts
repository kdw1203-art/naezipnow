import { NextResponse, type NextRequest } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/service";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logger } from "@/lib/log";
import { countRow, isBotAgent, isCrossSite, normalizeRoute, type CountFacts } from "@/lib/metrics/page-count";
import { telemetryWritesDisabled } from "@/lib/metrics/telemetry-write";
import { isHumanBeacon } from "@/lib/metrics/human-visit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 1st-party 페이지뷰/체류 수집 (어드민 트래픽 대시보드용).
 *
 * 개인정보 원칙:
 *  - 이메일·IP 를 저장하지 않는다(레이트리밋 키로만 IP 를 순간 사용).
 *  - session_key 는 브라우저 sessionStorage 의 무작위 값 — 탭 세션 단위이고
 *    사용자 계정과 연결되지 않는다.
 *  - 이 API 를 부르는 TrafficRecorder 자체가 분석 동의(analytics=true) 뒤에서만
 *    동작한다. 동의 없이 온 요청도 저장은 되지만(구분 불가), 클라이언트가
 *    보내지 않는 것이 1차 방어다.
 *
 * 이벤트 3종:
 *  - view : { t:"view", viewId, path, sessionKey, agg? } → 행 삽입 (+ agg 가 있으면 익명 하루 수도 1)
 *  - leave: { t:"leave", viewId, durationMs } → 해당 행 duration 갱신(1회성)
 *  - count: { t:"count", path, landing?, referrerHost?, utmSource? } → [1053] 익명 하루 수만 1(동의 전·거부 방문)
 *    쿠키·식별자·IP·주소 원문 없음 — lib/metrics/page-count · public.bump_page_view_agg(service_role 전용).
 *    동의한 방문은 view 의 agg 로 같은 수를 올린다(요청 하나 — 화면 하나당 수 한 번).
 *
 * ── 재시도를 하지 않는 이유 (최적화 34 — 확인 후 기록) ──────────────────────
 * 이 라우트에는 재시도가 한 군데도 없다. 빠뜨린 게 아니라 그렇게 두기로 한
 * 것이므로 근거를 적어 둔다. 다음 사람이 "안정성 개선" 으로 재시도를 넣는 것을
 * 막는 게 이 문단의 목적이다.
 *
 *  1) 호출자가 `navigator.sendBeacon` 이다. 브라우저는 응답을 기다리지 않고
 *     페이지를 떠난다. 서버가 재시도로 200ms 를 더 쓰든 500 을 주든 화면에는
 *     아무 차이가 없고, 떠나는 요청 하나에 람다 시간만 더 태운다.
 *  2) 실패의 대부분은 재시도로 낫지 않는 종류다. 유니크 충돌(23xxx)은 같은
 *     비콘이 두 번 온 것이라 **정상**이고(그래서 조용히 무시한다), 그 외는
 *     연결·권한 문제라 같은 요청을 즉시 한 번 더 던져도 같은 결과다.
 *  3) 이 데이터의 용도는 어드민 트래픽 **추세**다. 회계 장부가 아니라서 한 건이
 *     비어도 판단이 뒤집히지 않는다. 반대로 재시도는 실패를 증폭시켜, DB 가
 *     힘들 때 비콘이 가장 많이 몰리는 시점에 부하를 두 배로 만든다.
 *  4) 대신 **실패를 삼키지는 않는다**. 중복이 아닌 오류는 warn 으로 남기고 500 을
 *     돌려준다 — 수집이 조용히 0건이 되는 상황(사실 우선 원칙에서 가장 나쁜
 *     실패)을 로그에서 볼 수 있어야 하기 때문이다.
 *
 * 재시도가 필요해지는 조건도 함께 적어 둔다: 이 표가 추세가 아니라 정산·과금의
 * 근거가 되는 날. 그때는 라우트 안에서 재시도할 게 아니라 클라이언트가 못 보낸
 * 비콘을 다음 방문에 함께 올리는 큐가 맞다.
 */

type Body = {
  t?: string;
  viewId?: string;
  path?: string;
  sessionKey?: string;
  visitorKey?: string;
  durationMs?: number;
  /* 유입 출처 — 랜딩(세션 첫 뷰)에만 온다. referrerHost 는 호스트 문자열만
     허용(URL 금지 — 검색어 등 개인정보가 실릴 수 있다). */
  /* [1053] 익명 하루 수 — view 에 실린 agg(이 화면을 수에 올릴 때만) */
  agg?: CountFacts;
  landing?: boolean;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /* [1253 · E45] 사람 증거 표시 — 브라우저(lib/client/human-input)가 사람 방문으로 본 문서만 1 을 싣는다 */
  hv?: unknown;
};

const HOST_RE = /^[a-z0-9.-]{1,120}$/i;
/** UTM 값 정제 — 우리가 발행하는 값 형식만(영숫자·-_.) 80자 */
function cleanUtm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, 80);
  return /^[\w.-]{1,80}$/.test(s) ? s : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_RE = /^[a-f0-9]{16,64}$/i;

export async function POST(req: NextRequest): Promise<Response> {
  /* [1106] 자동 점검 서버(CI E2E · 운영 키)는 아무것도 쓰지 않는다 — 이유는 lib/metrics/telemetry-write.ts */
  if (telemetryWritesDisabled()) return NextResponse.json({ ok: true, stored: false });
  /* 무인증 텔레메트리 — 페이지 이동당 2요청. 도배만 막는다. */
  const rl = rateLimit(`pageview:${getClientIp(req)}`, { limit: 120, windowMs: 60_000 });
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  /* [1053 · 방문 집계] 익명 하루 수 — 동의 전·거부 방문의 화면 하나당 한 번(TrafficRecorder) */
  if (body.t === "count") {
    const rawPath = String(body.path ?? "");
    if (!rawPath.startsWith("/") || rawPath.length > 300) return NextResponse.json({ ok: false }, { status: 400 });
    /* [1253 · E45] "사람 방문" 한 기준 — 컴퓨터 꼴 UA 는 사람 증거(hv)가 있어야 센다(lib/metrics/human-visit) */
    if (!isHumanBeacon(req.headers.get("user-agent"), body.hv)) return NextResponse.json({ ok: true, stored: false });
    const stored = await bumpCount(req, rawPath, body);
    return NextResponse.json({ ok: true, stored });
  }

  const viewId = String(body.viewId ?? "");
  if (!UUID_RE.test(viewId)) return NextResponse.json({ ok: false }, { status: 400 });

  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ ok: true, stored: false });

  /* [1080] 로봇·측정 도구(JS 를 돌리는 크롤러 · Lighthouse · 모니터)의 view/leave 는 행을 만들지 않는다 —
     count 경로는 이미 거르고 있었는데 view 경로만 그대로였다. 응답은 같다(클라이언트가 재시도하지 않게). */
  if (isBotAgent(req.headers.get("user-agent"))) return NextResponse.json({ ok: true, stored: false });
  /* [1253 · E45] view · leave 도 같은 기준 — 동의 표본(page_view_events)과 익명 수가 같은 "사람 방문"을 센다 */
  if (!isHumanBeacon(req.headers.get("user-agent"), body.hv)) return NextResponse.json({ ok: true, stored: false });

  if (body.t === "view") {
    const rawPath = String(body.path ?? "");
    const sessionKey = String(body.sessionKey ?? "");
    if (!rawPath.startsWith("/") || rawPath.length > 300 || !SESSION_RE.test(sessionKey)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const path = rawPath.split("?")[0].slice(0, 300);
    const isLanding = body.landing === true;
    /* 웹30 — 방문자 키(localStorage 무작위 값). 형식이 어긋나면 버린다 —
       세션 키와 달리 없어도 view 는 기록한다(재방문 지표만 표본에서 빠진다). */
    const visitorKey =
      typeof body.visitorKey === "string" && SESSION_RE.test(body.visitorKey)
        ? body.visitorKey.toLowerCase()
        : null;
    const referrerHost =
      isLanding && typeof body.referrerHost === "string" && HOST_RE.test(body.referrerHost.trim())
        ? body.referrerHost.trim().toLowerCase()
        : null;
    /* [1053] 이 화면을 익명 하루 수에도 올린다(동의 방문 — 따로 요청하지 않고 view 에 실려 온다) */
    const counting =
      body.agg && typeof body.agg === "object" ? bumpCount(req, path, body.agg as CountFacts) : Promise.resolve(false);
    const { error } = await sb.from("page_view_events").insert({
      view_id: viewId,
      route: normalizeRoute(path),
      path,
      session_key: sessionKey.toLowerCase(),
      visitor_key: visitorKey,
      is_landing: isLanding,
      referrer_host: referrerHost,
      utm_source: isLanding ? cleanUtm(body.utmSource) : null,
      utm_medium: isLanding ? cleanUtm(body.utmMedium) : null,
      utm_campaign: isLanding ? cleanUtm(body.utmCampaign) : null,
    });
    await counting;
    // unique(view_id) 충돌 = 중복 비콘 — 정상 무시
    if (error && !String(error.code) .startsWith("23")) {
      logger.warn("[pageview] insert 실패", error.message);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.t === "leave") {
    const duration = Math.round(Number(body.durationMs));
    if (!Number.isFinite(duration) || duration < 0) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    // 1시간 상한 — 밤새 열린 탭이 평균 체류를 왜곡하지 않게
    const capped = Math.min(duration, 3_600_000);
    /* duration 이 이미 있으면 덮지 않는다(첫 leave 가 확정값) */
    const { error } = await sb
      .from("page_view_events")
      .update({ duration_ms: capped })
      .eq("view_id", viewId)
      .is("duration_ms", null);
    if (error) {
      logger.warn("[pageview] duration 갱신 실패", error.message);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false }, { status: 400 });
}

/**
 * [1053] 익명 하루 수 1 — 로봇 · 다른 사이트에서 보낸 요청은 세지 않는다. 실패는 기록만(비콘이라 화면과 무관).
 * 재시도 없음 — 위 "재시도를 하지 않는 이유"와 같다(추세용 수).
 */
async function bumpCount(req: NextRequest, rawPath: string, facts: CountFacts): Promise<boolean> {
  if (isCrossSite(req.headers.get("sec-fetch-site"))) return false;
  const path = rawPath.split("?")[0].split("#")[0].slice(0, 300);
  const row = countRow(normalizeRoute(path), facts, req.headers.get("user-agent"), Date.now());
  if (!row) return false;
  const sb = getServiceSupabase();
  if (!sb) return false;
  const { error } = await sb.rpc("bump_page_view_agg", row);
  if (error) {
    logger.warn("[pageview] 익명 수 실패", error.message);
    return false;
  }
  return true;
}
