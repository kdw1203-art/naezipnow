/**
 * [1256 · D3] SMTP 535 — 인증 실패 쿨다운(인스턴스당 10분 · 로그 한 줄) · 로그인 메일은 응답 뒤(after).
 *
 * 실측(get_runtime_errors 3일): "[email] SMTP 발송 실패: SMTP 인증 실패(535)" 75건 —
 * alert-email(매시) · daily-digest · milestone-greetings · /api/me/onboarding. onboarding 줄은
 * 그 라우트가 보낸 메일이 아니라, 2초 앞의 POST /api/auth/callback/password 가 버려 둔 환영 메일이
 * 다음 요청(/welcome 의 GET /api/me/onboarding) 안에서 깨어나 찍은 것이었다(2026-12-11 13:50:39 → 13:50:41).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import net from "node:net";
import type { AddressInfo } from "node:net";
import {
  SMTP_AUTH_COOLDOWN_MS,
  createSmtpAuthCooldown,
  isSmtpAuthFailureReason,
  smtpCooldownKey,
} from "@/lib/email/smtp-auth-cooldown";
import { smtpBothPortsReason, smtpFailureReason } from "@/lib/email/smtp-config";
import { isMailAccountFailure } from "@/lib/digest/mail-breaker";
import { sendViaSmtp } from "@/lib/email/smtp-send";

const read = (p: string) => readFileSync(p, "utf8");
const AUTH_535 = smtpFailureReason({ code: "EAUTH", responseCode: 535 });

/* ── 1. 순수 규칙 ─────────────────────────────────────────────────────── */

test("D3 쿨다운 — 첫 535 에 한 줄 · 10분 동안 접속 안 함 · 사유는 계정 실패 문구 그대로", () => {
  const cd = createSmtpAuthCooldown();
  const key = smtpCooldownKey({ host: "smtp.naver.com", user: "a@naver.com" });
  const t0 = 1_000_000;
  assert.equal(cd.check(key, t0), null, "처음엔 보내 본다");

  const line = cd.fail(key, AUTH_535, t0);
  assert.ok(line, "쿨다운을 시작할 때 한 줄");
  assert.match(line!, /^\[email\] SMTP 인증 실패\(535\) · 계정·비밀번호 확인 — 이 인스턴스는 10분 동안 SMTP 발송을 멈춘다/);
  assert.match(line!, /SMTP_PASS/);

  const hit = cd.check(key, t0 + 60_000);
  assert.ok(hit);
  assert.match(hit!.reason, /^SMTP 인증 실패\(535\)/);
  assert.match(hit!.reason, /9분 남음/);
  assert.equal(hit!.skipped, 1);
  /* 다이제스트 차단기 · 발송기 경보 판정이 같은 문구를 본다 */
  assert.ok(isMailAccountFailure(hit!.reason));
  assert.ok(isSmtpAuthFailureReason(hit!.reason));

  /* 이미 나가 있던 메일이 뒤이어 받은 535 — 줄을 더 남기지 않는다 */
  assert.equal(cd.fail(key, AUTH_535, t0 + 61_000), null);
  assert.equal(cd.check(key, t0 + SMTP_AUTH_COOLDOWN_MS - 1)!.skipped, 3);

  /* 10분 뒤에는 한 번 다시 해 본다 — 또 실패하면 새 줄 하나(지난 멈춤 동안 건너뛴 수를 싣는다) */
  assert.equal(cd.check(key, t0 + SMTP_AUTH_COOLDOWN_MS), null);
  const again = cd.fail(key, AUTH_535, t0 + SMTP_AUTH_COOLDOWN_MS + 500);
  assert.ok(again);
  assert.match(again!, /지난 멈춤 동안 건너뛴 메일 3통/);
});

test("D3 쿨다운 — 성공하면 풀린다 · 건너뛴 메일이 있었으면 회복 한 줄 · 계정마다 따로", () => {
  const cd = createSmtpAuthCooldown(1000);
  const a = smtpCooldownKey({ host: "SMTP.example.com", user: "a@example.com" });
  const b = smtpCooldownKey({ host: "smtp.example.com", user: "b@example.com" });
  assert.equal(a, "smtp.example.com|a@example.com", "호스트는 소문자 · 포트는 열쇠에 없다");
  assert.ok(cd.fail(a, AUTH_535, 0));
  assert.ok(cd.check(a, 10));
  assert.equal(cd.check(b, 10), null, "다른 계정은 막지 않는다");
  assert.equal(cd.check(a, 1000), null);
  assert.match(cd.ok(a)!, /건너뛴 메일 1통/);
  assert.equal(cd.ok(a), null, "회복 줄은 한 번");
  assert.equal(cd.check(a, 1001), null);
});

test("D3 판정 — 인증 실패만 멈춘다(주소 거절 · 연결 실패 · 일시 거절은 사람 · 순간마다 다르다)", () => {
  assert.ok(isSmtpAuthFailureReason(AUTH_535));
  assert.ok(isSmtpAuthFailureReason(smtpFailureReason({ code: "EAUTH", responseCode: 534 })));
  assert.ok(isSmtpAuthFailureReason(smtpBothPortsReason(465, 587, AUTH_535)), "짝 포트에서 받은 535 도");
  for (const e of [{ code: "EENVELOPE", responseCode: 553 }, { code: "ETIMEDOUT" }, { responseCode: 451 }, null]) {
    assert.equal(isSmtpAuthFailureReason(smtpFailureReason(e)), false, JSON.stringify(e));
  }
});

/* ── 2. 실제 발송기(nodemailer) — 로컬 가짜 SMTP 서버 ───────────────────── */

type Mode = "authFail" | "ok" | "rejectFrom";

async function fakeSmtp() {
  const state = { mode: "authFail" as Mode, connections: 0, auths: 0, mails: 0 };
  const server = net.createServer((sock) => {
    state.connections += 1;
    let buf = "";
    let inData = false;
    sock.setEncoding("utf8");
    sock.on("error", () => {});
    sock.write("220 fake.test ESMTP\r\n");
    sock.on("data", (chunk: string) => {
      buf += chunk;
      let i: number;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            state.mails += 1;
            sock.write("250 2.0.0 queued as FAKE\r\n");
          }
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO") sock.write("250-fake.test\r\n250-AUTH PLAIN\r\n250 8BITMIME\r\n");
        else if (cmd === "HELO") sock.write("250 fake.test\r\n");
        else if (cmd === "AUTH") {
          state.auths += 1;
          sock.write(state.mode === "authFail" ? "535 5.7.8 Username and Password not accepted\r\n" : "235 2.7.0 Accepted\r\n");
        } else if (cmd === "MAIL") sock.write(state.mode === "rejectFrom" ? "553 5.7.1 Sender rejected\r\n" : "250 2.1.0 OK\r\n");
        else if (cmd === "DATA") {
          inData = true;
          sock.write("354 Go ahead\r\n");
        } else if (cmd === "QUIT") {
          sock.write("221 bye\r\n");
          sock.end();
        } else sock.write("250 OK\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return { state, port, close: () => new Promise<void>((r) => server.close(() => r())) };
}

function captureConsole() {
  const errors: string[] = [];
  const warns: string[] = [];
  const orig = { error: console.error, warn: console.warn };
  console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
  console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
  return { errors, warns, restore: () => Object.assign(console, orig) };
}

const MAIL = { from: "내집나우 <bot@example.com>", to: "user@example.com", subject: "시험", html: "<p>시험</p>" };

test("D3 sendViaSmtp — 535 한 번에 로그 한 줄 · 쿨다운 동안 접속 0회 · 10분 뒤 성공하면 회복", async () => {
  const smtp = await fakeSmtp();
  const con = captureConsole();
  const realNow = Date.now;
  try {
    const cfg = { host: "127.0.0.1", port: smtp.port, secure: false, requireTLS: false, user: "d3-seq@example.com", pass: "x" };
    const r1 = await sendViaSmtp(cfg, MAIL);
    assert.equal(r1.sent, false);
    assert.equal(!r1.sent && r1.reason, AUTH_535);
    assert.equal(!r1.sent && r1.cooldown, "started");
    assert.equal(smtp.state.auths, 1);

    const r2 = await sendViaSmtp(cfg, MAIL);
    const r3 = await sendViaSmtp(cfg, MAIL);
    for (const r of [r2, r3]) {
      assert.equal(r.sent, false);
      assert.equal(!r.sent && r.cooldown, "active");
      assert.ok(!r.sent && isMailAccountFailure(r.reason));
    }
    assert.equal(smtp.state.connections, 1, "쿨다운 중에는 접속하지 않는다");
    assert.equal(con.errors.length, 1, `오류 줄은 하나: ${con.errors.join(" | ")}`);
    assert.match(con.errors[0], /10분 동안 SMTP 발송을 멈춘다/);

    /* 10분 뒤 · 비밀번호가 고쳐진 서버 — 다시 접속해 보내고, 회복 한 줄(건너뛴 2통) */
    Date.now = () => realNow() + SMTP_AUTH_COOLDOWN_MS + 60_000;
    smtp.state.mode = "ok";
    const r4 = await sendViaSmtp(cfg, MAIL);
    assert.equal(r4.sent, true);
    assert.equal(smtp.state.mails, 1);
    assert.equal(con.warns.filter((w) => /SMTP 발송 회복/.test(w)).length, 1);
    assert.match(con.warns.find((w) => /SMTP 발송 회복/.test(w))!, /건너뛴 메일 2통/);
    const r5 = await sendViaSmtp(cfg, MAIL);
    assert.equal(r5.sent, true);
    assert.equal(con.warns.filter((w) => /SMTP 발송 회복/.test(w)).length, 1);
    assert.equal(con.errors.length, 1);
  } finally {
    Date.now = realNow;
    con.restore();
    await smtp.close();
  }
});

test("D3 sendViaSmtp — 동시에 나간 메일들이 모두 535 를 받아도 오류 줄은 하나 · 주소 거절은 예전처럼 메일마다", async () => {
  const smtp = await fakeSmtp();
  const con = captureConsole();
  try {
    const cfg = { host: "127.0.0.1", port: smtp.port, secure: false, requireTLS: false, user: "d3-par@example.com", pass: "x" };
    const rs = await Promise.all([sendViaSmtp(cfg, MAIL), sendViaSmtp(cfg, MAIL), sendViaSmtp(cfg, MAIL)]);
    assert.equal(smtp.state.auths, 3, "셋 다 이미 접속 중이었다");
    assert.deepEqual(rs.map((r) => (!r.sent ? r.cooldown : "sent")).sort(), ["active", "active", "started"]);
    assert.equal(con.errors.length, 1);

    /* 인증은 되는데 발신 주소를 거절 — 계정 문제가 아니므로 멈추지 않고, 줄도 메일마다 */
    smtp.state.mode = "rejectFrom";
    const other = { ...cfg, user: "d3-from@example.com" };
    const a = await sendViaSmtp(other, MAIL);
    const b = await sendViaSmtp(other, MAIL);
    for (const r of [a, b]) {
      assert.equal(r.sent, false);
      assert.match(!r.sent ? r.reason : "", /^SMTP 주소 거절\(553\)/);
      assert.equal(!r.sent ? r.cooldown : "sent", undefined);
    }
    assert.equal(con.errors.filter((e) => /\[email\] SMTP 발송 실패: SMTP 주소 거절/.test(e)).length, 2);
  } finally {
    con.restore();
    await smtp.close();
  }
});

/* ── 3. 배선 ──────────────────────────────────────────────────────────── */

test("D3 배선 — 발송기는 쿨다운을 먼저 보고, 경보 RPC 는 쿨다운을 시작한 실패에서만", () => {
  const smtp = read("lib/email/smtp-send.ts");
  const body = smtp.slice(smtp.indexOf("export async function sendViaSmtp"));
  assert.ok(body.indexOf("authCooldown.check(key, Date.now())") >= 0);
  assert.ok(body.indexOf("authCooldown.check(key, Date.now())") < body.indexOf("sendOnce("), "접속보다 먼저");
  assert.match(smtp, /const authCooldown = createSmtpAuthCooldown\(\);/);
  /* 인증 실패는 쿨다운 줄 하나 — 메일마다 찍던 "[email] SMTP 발송 실패:" 는 인증 외 실패에만 */
  const failedFn = smtp.slice(smtp.indexOf("function failed("), smtp.indexOf("function succeeded("));
  assert.ok(failedFn.indexOf("isSmtpAuthFailureReason(reason)") < failedFn.indexOf('logger.error("[email] SMTP 발송 실패:"'));

  const send = read("lib/email/send.ts");
  const active = send.indexOf('if (!r.sent && r.cooldown === "active") return { sent: false, reason: r.reason };');
  assert.ok(active > 0);
  assert.ok(active < send.indexOf('reportOpsAlert("ops.email:smtp", "critical"'), "쿨다운 중 메일은 경보 RPC 앞에서 돌아간다");
  /* 공개 모양은 그대로 — 내부 표식(cooldown)은 sendEmail 밖으로 나가지 않는다 */
  assert.match(send, /return r\.sent \? r : \{ sent: false, reason: r\.reason \};/);
  assert.match(send, /export type SendEmailResult =\s+\| \{ sent: true; id\?: string \}\s+\| \{ sent: false; reason: string \};/);
});

test("D3 배선 — 로그인 메일은 after() 로 로그인 요청 안에서 · onboarding 라우트는 메일을 부르지 않는다", () => {
  const auth = read("auth.ts");
  assert.match(auth, /import \{ after \} from "next\/server";/);
  assert.match(auth, /function afterSignInResponse\(task: \(\) => Promise<unknown>\): void \{\s+const run = \(\) => task\(\)\.catch\(\(\) => \{\}\);\s+try \{\s+after\(run\);\s+\} catch \{\s+void run\(\);\s+\}\s+\}/);
  assert.match(auth, /afterSignInResponse\(\(\) =>\s+import\("@\/lib\/auth\/welcome-email"\)/);
  assert.match(auth, /afterSignInResponse\(\(\) =>\s+import\("@\/lib\/auth\/admin-login-alert"\)/);
  assert.doesNotMatch(auth, /void import\("@\/lib\/auth\/(welcome-email|admin-login-alert)"\)/);

  for (const p of ["app/api/me/onboarding/route.ts", "app/api/me/onboarding/verify.ts"]) {
    const src = read(p);
    assert.doesNotMatch(src, /lib\/email|sendEmail|welcome-email/, `${p} 는 메일을 기다리지 않는다`);
  }
});
