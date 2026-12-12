import "server-only";

import type { SmtpConfig } from "@/lib/email/smtp-config";
import { isSmtpConnectFailure, smtpBothPortsReason, smtpFailureReason, smtpFallbackConfig } from "@/lib/email/smtp-config";
import { createSmtpAuthCooldown, isSmtpAuthFailureReason, smtpCooldownKey } from "@/lib/email/smtp-auth-cooldown";
import { logger } from "@/lib/log";

/* [1042 · 메일 발송] SMTP 로 한 통 보내기 — lib/email/send.ts 의 sendEmail 만 부른다.
 *
 * nodemailer 는 여기서만, 보낼 때만 불러온다(dynamic import) — 메일을 보내지 않는 요청의 시작 시간에 얹지 않는다.
 * 시간 제한: 접속 8초 · 인사 8초 · 무응답 15초(포트마다). 서버가 죽어 있어도 요청이 붙잡히지 않는다
 * (비밀번호 찾기는 발송이 실패하면 Supabase 메일로 넘어가고, 그 밖의 호출부는 실패를 값으로 받는다).
 * 실패는 throw 하지 않는다 — 사유 한 줄({ sent:false, reason })로 돌려준다. 비밀번호·서버 응답 원문은 로그에 싣지 않는다. */

export interface SmtpMail {
  from: string;
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

/* [1256 · D3] cooldown — "started": 이 실패가 인증 실패 쿨다운을 시작했다(로그 한 줄을 남겼다 · 운영 경보 대상).
   "active": 쿨다운 중이라 접속하지 않았거나, 이미 시작된 쿨다운 뒤에 도착한 같은 535 — 로그 · 경보를 다시 하지 않는다. */
export type SmtpSendResult =
  | { sent: true; id?: string }
  | { sent: false; reason: string; cooldown?: "started" | "active" };

type Transport = { sendMail: (m: SmtpMail) => Promise<{ messageId?: string }>; close: () => void };

async function sendOnce(cfg: SmtpConfig, mail: SmtpMail): Promise<{ id?: string }> {
  let transporter: Transport | null = null;
  try {
    const mod = await import("nodemailer");
    const createTransport = mod.createTransport ?? mod.default.createTransport;
    transporter = createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      requireTLS: cfg.requireTLS,
      ...(cfg.user && cfg.pass ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 15_000,
      /* 본문은 우리가 만든 글자뿐이다 — 파일·URL 첨부 경로는 닫아 둔다 */
      disableFileAccess: true,
      disableUrlAccess: true,
    }) as Transport;
    const info = await transporter.sendMail({
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      ...(mail.text ? { text: mail.text } : {}),
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
    });
    return { id: info.messageId };
  } finally {
    try {
      transporter?.close();
    } catch {
      /* 닫기 실패는 결과를 바꾸지 않는다 */
    }
  }
}

/* [1181] 연결 실패(시간 초과·거절·TLS 악수)면 짝 포트(465 ↔ 587)로 한 번 더. 인증·주소 거절은 다시 하지 않는다. */
/* 같은 인스턴스 안에서는 통한 포트를 기억한다 — 메일마다 8초씩 기다리지 않는다 */
const workingPort = new Map<string, number>();

/* [1256 · D3] 인증 실패 쿨다운 — 인스턴스에 하나(규칙은 lib/email/smtp-auth-cooldown). 535 를 한 번 받으면
   10분 동안 같은 계정으로 접속하지 않고, 메일마다 찍던 오류 줄 대신 쿨다운을 시작할 때 한 줄만 남긴다. */
const authCooldown = createSmtpAuthCooldown();

/** 실패 하나를 돌려줄 모양으로 — 인증 실패는 쿨다운에 적고(처음만 한 줄), 그 밖은 예전처럼 메일마다 한 줄 */
function failed(key: string, reason: string): SmtpSendResult {
  if (isSmtpAuthFailureReason(reason)) {
    const line = authCooldown.fail(key, reason, Date.now());
    if (line) logger.error(line);
    return { sent: false, reason, cooldown: line ? "started" : "active" };
  }
  logger.error("[email] SMTP 발송 실패:", reason);
  return { sent: false, reason };
}

function succeeded(key: string, id: string | undefined): SmtpSendResult {
  const line = authCooldown.ok(key);
  if (line) logger.warn(line);
  return { sent: true, id };
}

export async function sendViaSmtp(input: SmtpConfig, mail: SmtpMail): Promise<SmtpSendResult> {
  /* [1256 · D3] 이 계정이 쿨다운 중이면 접속하지 않는다 — 바로 실패(사유는 "SMTP 인증 실패…" 그대로 · 로그 없음) */
  const key = smtpCooldownKey(input);
  const hit = authCooldown.check(key, Date.now());
  if (hit) return { sent: false, reason: hit.reason, cooldown: "active" };

  const known = workingPort.get(input.host);
  const cfg = known && known !== input.port ? smtpFallbackConfig(input) : input;
  try {
    const r = await sendOnce(cfg, mail);
    return succeeded(key, r.id);
  } catch (e) {
    if (!isSmtpConnectFailure(e)) return failed(key, smtpFailureReason(e));
    const alt = smtpFallbackConfig(cfg);
    try {
      const r = await sendOnce(alt, mail);
      workingPort.set(alt.host, alt.port);
      logger.warn(`[email] SMTP 포트 ${cfg.port} 연결 실패 → ${alt.port} 로 발송 · SMTP_PORT 를 ${alt.port} 로 바꾸면 빨라진다`);
      return succeeded(key, r.id);
    } catch (e2) {
      return failed(key, smtpBothPortsReason(cfg.port, alt.port, smtpFailureReason(e2)));
    }
  }
}
