/* [1256 · D3] SMTP 인증 실패 쿨다운 — 인스턴스(프로세스) 하나에 하나.
 *
 * 2026-11-18 SMTP 비밀번호가 바뀐 뒤 사이트 메일이 535 로 막혀 있다(get_runtime_errors 3일 75건 ·
 * alert-email · daily-digest · milestone-greetings · 환영 메일). 535 는 받는 사람과 무관하게 같은 답인데
 * 발송기는 메일마다 다시 로그인했다 — 메일 수만큼 오류 줄이 쌓이고, 로그인 실패가 쌓이면 메일 계정이 잠길 수 있고,
 * 실패마다 운영 경보 RPC 를 기다렸다.
 *
 * 규칙: 한 계정(호스트 + 아이디)이 인증 실패를 받으면 10분 동안 그 계정으로 접속하지 않는다.
 *  - 그동안의 메일은 접속 없이 바로 실패로 돌려준다. 사유 문구는 그대로 "SMTP 인증 실패…" 로 시작한다 —
 *    다이제스트 차단기(lib/digest/mail-breaker isMailAccountFailure)도 같은 판정을 한다.
 *  - 로그는 쿨다운을 시작할 때 한 줄. 동시에 나가 있던 메일이 뒤이어 받은 535 는 조용히 센다.
 *  - 10분이 지나면 한 번 다시 해 본다. 비밀번호를 고친 배포는 새 인스턴스라 처음부터 나간다.
 * 이 파일은 접속하지 않는다(시각을 받아 판정만) — 단위 테스트가 규칙을 고정한다. */

export const SMTP_AUTH_COOLDOWN_MS = 10 * 60_000;

/** smtpFailureReason 의 계정 실패 문구("SMTP 인증 실패(535) · …", 짝 포트 실패 꼬리 포함)인가 */
export function isSmtpAuthFailureReason(reason: string | null | undefined): boolean {
  return /SMTP 인증 실패/.test(String(reason ?? ""));
}

/** 쿨다운 열쇠 — 같은 호스트 · 같은 아이디. 포트는 넣지 않는다(짝 포트로 바꿔도 같은 계정이다) */
export function smtpCooldownKey(cfg: { host: string; user: string | null }): string {
  return `${cfg.host.toLowerCase()}|${cfg.user ?? ""}`;
}

export type SmtpCooldownHit = {
  /** 호출부에 돌려줄 사유 — 첫 실패 사유 + 남은 시간 */
  reason: string;
  until: number;
  /** 이번 쿨다운에서 건너뛴 메일 수(이번 것 포함) */
  skipped: number;
};

export interface SmtpAuthCooldown {
  /** 지금 이 계정으로 보내면 안 되면 그 사유(건너뛴 수를 하나 센다) · 보내도 되면 null. 끝난 쿨다운은 여기서 접는다 */
  check(key: string, now: number): SmtpCooldownHit | null;
  /** 인증 실패를 적는다 — 새 쿨다운을 시작했으면 로그 한 줄, 이미 쿨다운 중이면 null */
  fail(key: string, reason: string, now: number): string | null;
  /** 발송 성공 — 쿨다운을 지운다. 앞서 건너뛴 메일이 있었으면 그 사실 한 줄, 없으면 null */
  ok(key: string): string | null;
}

type Entry = { until: number; reason: string; skipped: number };

function minutes(ms: number): number {
  return Math.max(1, Math.ceil(ms / 60_000));
}

export function createSmtpAuthCooldown(ms: number = SMTP_AUTH_COOLDOWN_MS): SmtpAuthCooldown {
  const active = new Map<string, Entry>();
  /* 끝난 쿨다운에서 건너뛴 수 — 다음 실패 줄(또는 회복 줄)에 한 번 싣고 지운다 */
  const carried = new Map<string, number>();

  const fold = (key: string, now: number): Entry | null => {
    const e = active.get(key);
    if (!e) return null;
    if (now < e.until) return e;
    active.delete(key);
    if (e.skipped > 0) carried.set(key, (carried.get(key) ?? 0) + e.skipped);
    return null;
  };

  return {
    check(key, now) {
      const e = fold(key, now);
      if (!e) return null;
      e.skipped += 1;
      return {
        reason: `${e.reason} · 발송 멈춤 ${minutes(e.until - now)}분 남음(접속 안 함)`,
        until: e.until,
        skipped: e.skipped,
      };
    },
    fail(key, reason, now) {
      const e = fold(key, now);
      if (e) {
        e.skipped += 1;
        return null;
      }
      active.set(key, { until: now + ms, reason, skipped: 0 });
      const before = carried.get(key) ?? 0;
      carried.delete(key);
      return (
        `[email] ${reason} — 이 인스턴스는 ${minutes(ms)}분 동안 SMTP 발송을 멈춘다(그동안 메일은 접속 없이 실패로 돌려준다)` +
        ` · Vercel 환경변수 SMTP_USER · SMTP_PASS 확인` +
        (before > 0 ? ` · 지난 멈춤 동안 건너뛴 메일 ${before}통` : "")
      );
    },
    ok(key) {
      const e = active.get(key);
      const skipped = (e?.skipped ?? 0) + (carried.get(key) ?? 0);
      active.delete(key);
      carried.delete(key);
      return skipped > 0 ? `[email] SMTP 발송 회복 — 인증 실패로 멈춘 동안 건너뛴 메일 ${skipped}통(다시 보내지 않았다)` : null;
    },
  };
}
