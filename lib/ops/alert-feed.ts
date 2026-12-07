/**
 * [1253 · 9] 운영 경보 피드 — 순수 함수(tests/unit/review-1253-b). 라우트는 app/api/cron/ops-alert-feed.
 *
 * 왜: 경보를 관리자 화면 밖으로 내보내던 유일한 통로(메일 · /api/cron/alert-email)가 11-18 부터 죽었다(SMTP 535).
 * 마지막 발송 11-17 23:05 이후 심각 경보 70여 건(molit 27 · kosis 19 · news 8 · …)이 아무에게도 닿지 않았다.
 * GitHub Actions(.github/workflows/ops-alert.yml)가 매시간 이 피드를 읽어 `ops-alert` 이슈 하나에 새 경보마다 댓글을 단다 —
 * GitHub 알림이 메일 대신 소유자에게 간다.
 *
 * 저장소가 공개라 이슈에 싣는 글은 가린다(redactAlertText): 열쇠 · 토큰 · JWT · 메일 · IP · 긴 식별자 · 주소의 비밀 쿼리 ·
 * Supabase 프로젝트 주소. 서명 꼬리(#sig:…)는 내부 열쇠라 걷는다. 길이도 자른다.
 */
import type { HealthAlertRow } from "@/lib/admin/health-alerts-fold";

export type RawAlertRow = {
  id?: unknown;
  checked_at?: unknown;
  check_name?: unknown;
  severity?: unknown;
  detail?: unknown;
};

export type FeedAlert = { id: number; at: string; check: string; severity: "critical" | "warn"; detail: string };
export type FeedActive = { check: string; severity: "critical" | "warn"; count: number; since: string; last: string; detail: string };
export type MinSeverity = "critical" | "warn";

const SEVERITY_RANK: Record<string, number> = { critical: 2, warn: 1 };

/** 공개 이슈에 실어도 되게 가린다 — 값을 지우고 자리만 남긴다("***") */
export function redactAlertText(input: unknown, max = 300): string {
  let s = String(input ?? "");
  s = s.replace(/\s*#sig:\S+/g, "");
  s = s.replace(/\b(Bearer|Basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 ***");
  s = s.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g, "***");
  s = s.replace(
    /([?&;](?:service_?key|servicekey|api_?key|apikey|key|token|access_token|secret|password|passwd|pw|sig|signature|auth|crtfc_key|client_secret)=)[^&\s"']+/gi,
    "$1***",
  );
  s = s.replace(/\b(service_?key|api_?key|secret|password|token)(\s*[:=]\s*)["']?[^\s"',;]{6,}/gi, "$1$2***");
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g, "***@***");
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "***.***.***.***");
  s = s.replace(/\b[a-z0-9]{20}\.supabase\.(co|in)\b/gi, "***.supabase.$1");
  /* 긴 덩어리는 "무작위로 보일 때만"(대 · 소문자 · 숫자가 섞임 = base64 키 · 토큰) 또는 16진(해시 · uuid) — 경로("api/cron/molit-…")는 둔다 */
  s = s.replace(/[A-Za-z0-9+/=_-]{32,}/g, (m) => {
    const randomish = /\d/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m);
    return randomish || /^[0-9a-f]{32,}$/i.test(m.replace(/-/g, "")) ? "***" : m;
  });
  s = s.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function severityOf(v: unknown): "critical" | "warn" | null {
  const s = String(v ?? "").toLowerCase();
  return s === "critical" || s === "warn" ? s : null;
}

function idOf(v: unknown): number | null {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** 창 안 가장 큰 id(심각도와 무관 · ok 줄 포함) — 다음 실행의 커서 */
export function maxAlertId(rows: readonly RawAlertRow[]): number | null {
  let max: number | null = null;
  for (const r of rows) {
    const id = idOf(r.id);
    if (id !== null && (max === null || id > max)) max = id;
  }
  return max;
}

/** after 보다 새 경보 — 심각도 하한 이상 · ok(회복) 줄 제외 · id 오름차순(오래된 것부터 댓글) */
export function newAlertsSince(rows: readonly RawAlertRow[], after: number, min: MinSeverity): FeedAlert[] {
  const floor = SEVERITY_RANK[min];
  const out: FeedAlert[] = [];
  for (const r of rows) {
    const id = idOf(r.id);
    const severity = severityOf(r.severity);
    if (id === null || id <= after || !severity || SEVERITY_RANK[severity] < floor) continue;
    out.push({
      id,
      at: String(r.checked_at ?? ""),
      check: redactAlertText(r.check_name, 80),
      severity,
      detail: redactAlertText(r.detail),
    });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** 검사별 건수(많은 순) — 댓글 상한을 넘긴 나머지를 한 줄로 적을 때 */
export function countByCheck(list: ReadonlyArray<{ check: string }>): Array<{ check: string; count: number }> {
  const by = new Map<string, number>();
  for (const a of list) by.set(a.check, (by.get(a.check) ?? 0) + 1);
  return [...by.entries()].map(([check, count]) => ({ check, count })).sort((a, b) => b.count - a.count);
}

/** 지금 울리는 경보(접기 결과 · lib/admin/health-alerts-fold) — 심각 먼저 · 발생 많은 순 */
export function activeAlerts(folded: readonly HealthAlertRow[], min: MinSeverity): FeedActive[] {
  const floor = SEVERITY_RANK[min];
  return folded
    .filter((a) => a.active && (SEVERITY_RANK[a.severity] ?? 0) >= floor)
    .map((a) => ({
      check: redactAlertText(a.checkName, 80),
      severity: (a.severity === "critical" ? "critical" : "warn") as "critical" | "warn",
      count: a.count,
      since: a.firstAt,
      last: a.checkedAt,
      detail: redactAlertText(a.detail, 200),
    }))
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.count - a.count);
}

/** 메일이 마지막으로 나간 뒤 쌓인 심각 경보 — 아무에게도 닿지 않은 것(검사별 건수) */
export function undeliveredCriticals(
  rows: readonly RawAlertRow[],
  lastEmailAt: string | null,
): { count: number; checks: Array<{ check: string; count: number }> } {
  const since = lastEmailAt ? Date.parse(lastEmailAt) : Number.NEGATIVE_INFINITY;
  const missed: Array<{ check: string }> = [];
  for (const r of rows) {
    if (severityOf(r.severity) !== "critical") continue;
    const t = Date.parse(String(r.checked_at ?? ""));
    if (!Number.isFinite(t) || t <= since) continue;
    missed.push({ check: redactAlertText(r.check_name, 80) });
  }
  return { count: missed.length, checks: countByCheck(missed) };
}

export function parseMinSeverity(v: string | null): MinSeverity {
  return v === "warn" ? "warn" : "critical";
}

/** 정수 쿼리 값 — 범위 밖 · 숫자 아님이면 기본값 */
export function clampInt(v: string | null, def: number, lo: number, hi: number): number {
  const n = Number(v);
  if (v === null || v.trim() === "" || !Number.isFinite(n)) return def;
  return Math.min(hi, Math.max(lo, Math.floor(n)));
}
