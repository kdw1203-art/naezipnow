import { NextResponse } from "next/server";
import { foldHealthAlerts } from "@/lib/admin/health-alerts-fold";
import { authorizeCron } from "@/lib/cron/authorize";
import { getServiceSupabase } from "@/lib/supabase/service";
import { isEmailConfigured } from "@/lib/email/send";
import { logger } from "@/lib/log";
import {
  activeAlerts,
  clampInt,
  countByCheck,
  maxAlertId,
  newAlertsSince,
  parseMinSeverity,
  undeliveredCriticals,
  type RawAlertRow,
} from "@/lib/ops/alert-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * [1253 · 9] 운영 경보 피드 — 메일 밖의 두 번째 통로.
 *
 * 경보 메일(/api/cron/alert-email)이 2026-11-18 부터 SMTP 535 로 죽어, 그 뒤 심각 경보가 아무에게도 닿지 않았다.
 * GitHub Actions(.github/workflows/ops-alert.yml · scripts/ops-alert-issue.mjs)가 매시간 이 피드를 읽어 `ops-alert` 이슈 하나를
 * 갱신한다 — 새 경보마다 댓글 하나(GitHub 알림이 소유자에게 간다).
 *
 * 쿼리:
 *  · after=<id>      이 id 보다 새 경보만 newAlerts 에(커서 · 이슈 본문의 표식에 남는다). 없으면 0 — 창 안 전부.
 *  · min=critical|warn  newAlerts · active 의 심각도 하한(기본 critical).
 *  · days=<1..30>    읽는 창(기본 2일 · undelivered=1 이면 30일).
 *  · undelivered=1   메일이 마지막으로 나간 뒤 쌓인 심각 경보 요약(첫 이슈 본문용).
 * 응답의 글은 공개 저장소 이슈에 실리므로 lib/ops/alert-feed 가 가린다(열쇠 · 토큰 · 메일 · IP …).
 *
 * DB: 경보 RPC 한 번 + 마지막 메일 RPC 한 번(둘 다 작은 ops 표 · service_role 전용) — 시간당 1회.
 * 인증: Bearer CRON_SECRET(lib/cron/authorize · 다른 크론과 같다).
 */
const LIST_CAP = 30;

async function handle(req: Request) {
  if (!(await authorizeCron(req))) {
    return NextResponse.json({ error: "권한이 필요합니다." }, { status: 403 });
  }
  const sb = getServiceSupabase();
  if (!sb) {
    return NextResponse.json({ ok: false, reason: "no-db" }, { status: 500 });
  }

  const params = new URL(req.url).searchParams;
  const after = clampInt(params.get("after"), 0, 0, Number.MAX_SAFE_INTEGER);
  const min = parseMinSeverity(params.get("min"));
  const wantUndelivered = params.get("undelivered") === "1";
  const days = clampInt(params.get("days"), wantUndelivered ? 30 : 2, 1, 30);

  /* ops 는 PostgREST 에 열려 있지 않다 — alert-email 과 같은 SECURITY DEFINER RPC 로 읽는다(checked_at 내림차순) */
  const [alertsRes, lastRes] = await Promise.all([
    sb.rpc("admin_recent_health_alerts", { p_days: days, p_limit: 2000 }),
    sb.rpc("admin_last_alert_email"),
  ]);
  if (alertsRes.error) {
    logger.error("[ops-alert-feed] 경보 조회 실패", alertsRes.error);
    return NextResponse.json({ ok: false, reason: "query-failed" }, { status: 500 });
  }
  const rows = (Array.isArray(alertsRes.data) ? alertsRes.data : []) as RawAlertRow[];
  const lastRow = (Array.isArray(lastRes.data) ? lastRes.data[0] : lastRes.data) as { sent_at?: unknown } | null | undefined;
  const lastEmailAt = lastRes.error || !lastRow?.sent_at ? null : String(lastRow.sent_at);

  const fresh = newAlertsSince(rows, after, min);
  const now = new Date();
  const active = activeAlerts(foldHealthAlerts(rows as Array<Record<string, unknown>>, now, 200), min);

  return NextResponse.json({
    ok: true,
    now: now.toISOString(),
    days,
    /* 다음 실행의 커서 — 창이 비면 받은 after 를 그대로 돌려준다(커서가 뒤로 가지 않게) */
    lastId: Math.max(after, maxAlertId(rows) ?? 0),
    lastEmailAt,
    emailConfigured: isEmailConfigured(),
    newAlertsTotal: fresh.length,
    newAlerts: fresh.slice(0, LIST_CAP),
    newByCheck: countByCheck(fresh),
    activeTotal: active.length,
    active: active.slice(0, LIST_CAP),
    ...(wantUndelivered ? { undelivered: undeliveredCriticals(rows, lastEmailAt) } : {}),
  });
}

export async function GET(req: Request) {
  return handle(req);
}
export async function POST(req: Request) {
  return handle(req);
}
