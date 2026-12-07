/**
 * [1253 · 15] 다이제스트 메일 차단기 — 한 실행 안에서 메일이 "계정 문제"로 막히면 남은 사람에게는 보내지 않는다.
 *
 * SMTP 인증 실패(535 · EAUTH)와 Resend 키 거절(HTTP 401 · 403)은 받는 사람과 무관하게 같은 답이다.
 * 2026-11-18 SMTP 비밀번호가 바뀐 뒤 일일 · 주간 다이제스트가 실행마다 "동의자 수 × 포트 둘"만큼 로그인 실패를 쌓았다 —
 * 메일은 0통인데 계정이 잠길 수 있고, 벽시계 예산을 실패가 먹고, 실패마다 운영 경보(ops.email:smtp)를 다시 쓴다.
 * 첫 계정 실패에서 이번 실행의 메일만 끈다(수신함 · 푸시는 그대로). 주소 거절 · 일시 거절 · 연결 실패는
 * 사람 · 순간마다 다를 수 있어 끄지 않는다. 다음 실행은 다시 한 번 시도한다 — 비밀번호를 고치면 그날 바로 나간다.
 */

/** 계정 단위 실패인가 — lib/email/smtp-config smtpFailureReason · lib/email/send(Resend) 의 사유 문구 기준 */
export function isMailAccountFailure(reason: string | null | undefined): boolean {
  const r = String(reason ?? "");
  return /SMTP 인증 실패/.test(r) || /^HTTP 40[13]$/.test(r);
}

export type MailOutcome = { sent: true } | { sent: false; reason: string };

export type MailBreaker = {
  /** 지금 메일을 보내도 되나(발송 설정 있음 · 끊기지 않음) */
  readonly on: boolean;
  /** 끊은 사유(끊겼을 때만) */
  readonly stopped: string | null;
  /** 발송 결과 하나를 본다 — 계정 실패면 이번 실행의 메일을 끈다. 처음 끊을 때만 true */
  note(r: MailOutcome): boolean;
};

export function createMailBreaker(configured: boolean): MailBreaker {
  let stopped: string | null = null;
  return {
    get on() {
      return configured && stopped === null;
    },
    get stopped() {
      return stopped;
    },
    note(r) {
      if (r.sent || stopped !== null || !isMailAccountFailure(r.reason)) return false;
      stopped = r.reason;
      return true;
    },
  };
}
