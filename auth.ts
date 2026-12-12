import { timingSafeEqual } from "node:crypto";
import NextAuth from "next-auth";
import { after } from "next/server";
import type { JWT } from "@auth/core/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Kakao from "next-auth/providers/kakao";
import { fetchAppUserByEmail } from "@/lib/auth/fetch-app-user";
import { isKakaoOAuthConfigured } from "@/lib/auth/kakao-oauth-config";
import type { UserRole } from "@/lib/auth/types";
import {
  isSupabaseConfigured,
  isSupabasePasswordLoginConfigured,
} from "@/lib/supabase/flags";
import { isTossLoginEnabled } from "@/lib/auth/toss-login";
import { recordAuthLoginOutcome } from "@/lib/auth/login-telemetry";
import { logger } from "@/lib/log";
import { isAllowlistedAdmin, resolveProjectAdminEmail } from "@/lib/auth/admin-emails";
import { keyRateLimit, memoryKeyRateLimit, getClientIp, AUTH_RATE_LIMIT } from "@/lib/rate-limit";

/* [1256 · D3] 로그인 응답 뒤의 메일(환영 · 관리자 로그인 알림) — after() 가 로그인 요청(waitUntil) 안에서 끝까지 돌린다.
   버려둔 Promise 는 응답 뒤 함수가 얼었다가 **다음 요청 안에서** 깨어난다: 2026-12-11 13:50 가입 →
   POST /api/auth/callback/password 의 환영 메일이 2초 뒤 /welcome 의 GET /api/me/onboarding 안에서 SMTP 535 와
   경보 RPC 를 돌렸다(그 요청 로그로 찍힘). after() 를 쓸 수 없는 자리(요청 밖)에서만 예전처럼 띄운다. 실패는 삼킨다. */
function afterSignInResponse(task: () => Promise<unknown>): void {
  const run = () => task().catch(() => {});
  try {
    after(run);
  } catch {
    void run();
  }
}

/** 프로덕션에서는 반드시 `AUTH_SECRET` 환경변수를 두세요. 비우면 세션 API가 500 → ClientFetchError 납니다. */
const DEV_AUTH_SECRET_FALLBACK =
  "local-dev-only-secret-do-not-use-in-production-min-32-chars";
let warnedMissingAuthSecret = false;

function resolveAuthSecret(): string | undefined {
  const fromAuth = process.env.AUTH_SECRET?.trim();
  if (fromAuth) return fromAuth;
  const fromLegacy = process.env.NEXTAUTH_SECRET?.trim();
  if (fromLegacy) return fromLegacy;
  if (process.env.NODE_ENV === "production") {
    /* 예전에는 여기서 에러만 찍고 개발용 상수를 그대로 돌려줬다. 그 상수는 이 저장소에
       공개돼 있으므로, 그렇게 뜬 프로덕션은 "세션이 되는" 게 아니라 **누구나 관리자
       세션 토큰을 위조할 수 있는** 상태다. 로그 한 줄로 넘길 문제가 아니라 뜨면 안 되는
       상태라서 던진다 — 부팅 실패가 조용한 인증 우회보다 낫다. 개발 동작은 그대로. */
    if (!warnedMissingAuthSecret) {
      logger.error(
        "[auth] AUTH_SECRET is missing in production. Refusing to boot with the public dev fallback.",
      );
      warnedMissingAuthSecret = true;
    }
    /* 단, `next build` 의 "Collecting page data" 단계는 NODE_ENV=production 으로 라우트
       모듈을 그냥 import 한다. 여기서 던지면 시크릿 유무와 무관하게 빌드가 깨지는데,
       빌드는 요청을 처리하지 않으므로 위조될 세션 자체가 없다. 막아야 하는 것은
       **런타임에 위조 가능한 시크릿으로 세션을 발급하는 것**이지 빌드가 아니다.
       그래서 빌드 단계에서만 서명에 쓰이지 않는 자리표시자를 돌려주고, 실제 요청
       경로에서는 그대로 던진다. (환경변수 누락 자체는 vercel.json 의 STRICT_ENV_CHECK=1
       → scripts/validate-env.mjs 가 빌드 앞단에서 이미 막는다. 이건 그 뒤의 2차 방어다.) */
    if (process.env.NEXT_PHASE === "phase-production-build") {
      return "build-phase-placeholder-never-signs-a-real-session-token";
    }
    throw new Error(
      "[auth] AUTH_SECRET(또는 NEXTAUTH_SECRET)이 프로덕션에 설정되어 있지 않습니다.",
    );
  }
  return DEV_AUTH_SECRET_FALLBACK;
}

const googleConfigured =
  Boolean(process.env.AUTH_GOOGLE_ID) &&
  Boolean(process.env.AUTH_GOOGLE_SECRET);

/* [945 · 실사용50 #10] 카카오 — 버튼 노출(configured-social)과 같은 판정 함수 */
const kakaoConfigured = isKakaoOAuthConfigured();

const supabasePassword = isSupabasePasswordLoginConfigured();
const tossLoginEnabled = isTossLoginEnabled();

const privateSiteLocked =
  (() => {
    const v = process.env.PRIVATE_SITE?.trim().toLowerCase();
    return v === "1" || v === "true" || v === "yes" || v === "on";
  })();

/** 비공개 모드에서는 이메일만 넣는 개발용 로그인을 막습니다(무단 접근 방지). */
const devEmailFallback =
  process.env.NODE_ENV !== "production" &&
  !privateSiteLocked &&
  !googleConfigured &&
  !supabasePassword;

/**
 * 비상 토큰 로그인 — EMERGENCY_ACCESS_TOKEN 환경변수에 임의의 긴 토큰을 넣으면
 * 로그인 페이지에 토큰 입력창이 표시됩니다. 토큰이 일치하면 관리자 이메일로 로그인됩니다.
 *
 * 이 프로바이더는 문자열 하나로 **관리자 권한**을 내주는 경로다. 프로덕션 배포에
 * 그냥 켜져 있으면 관리자 계정 전체가 그 환경변수 값 하나의 강도에 달린다. 그래서
 * 프로덕션(VERCEL_ENV=production)에서는 `EMERGENCY_ACCESS_ENABLED=1` 로 명시적으로
 * 켤 때만 등록한다 — 토큰만 남아 있다고 자동으로 살아나지 않는다.
 * (프리뷰/로컬은 종전대로 토큰만 있으면 동작한다.)
 */
const emergencyAccessAllowed =
  process.env.VERCEL_ENV !== "production" ||
  process.env.EMERGENCY_ACCESS_ENABLED?.trim() === "1";

const emergencyTokenConfigured =
  emergencyAccessAllowed && Boolean(process.env.EMERGENCY_ACCESS_TOKEN?.trim());

/**
 * 비밀값 비교는 상수 시간으로 한다. `!==` 는 첫 불일치 바이트에서 즉시 끝나므로
 * 응답 시간 차이로 토큰을 앞에서부터 한 글자씩 맞춰 갈 수 있다. 길이가 다르면
 * timingSafeEqual 이 던지므로 길이를 먼저 본다(길이 노출은 토큰 자체에 비하면 무해하다).
 */
function secretEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * 자격증명 로그인 시도 제한 — **authorize() 안에서** 건다.
 *
 * 왜 여기인가: 속도 제한과 Turnstile 은 /api/auth/login-guard 라는 별도 라우트에
 * 있었고, 그건 로그인 화면이 스스로 부르는 것이었다. 즉 화면을 거치지 않고
 * `/api/auth/callback/password` 로 바로 POST 하면 두 방어가 통째로 없다 —
 * 비밀번호 대입에 아무 제한이 없는 상태다. 프로바이더 안쪽은 우회할 방법이 없다.
 *
 * 키는 제출된 이메일 + (닿으면) IP 다. 이메일만 쓰면 한 공격자가 계정을 갈아 가며
 * 무제한으로 시도할 수 있고, IP 만 쓰면 공유 IP 뒤의 정상 사용자가 같이 막힌다.
 * 막혔는지(true/false)만 돌려준다. 호출부가 응답을 정한다 —
 * [1040] 비밀번호 로그인은 `rate_limited_<초>` 코드로 알리고(LoginRateLimitedError), 비상 토큰은 예전처럼 null.
 */
let lastDegradedWarnAt = 0;
async function credentialThrottleBlocked(
  scope: string,
  identity: string,
  request?: unknown,
): Promise<boolean> {
  const max = AUTH_RATE_LIMIT.max ?? 10;
  const windowMs = AUTH_RATE_LIMIT.windowMs ?? 5 * 60_000;
  const headers =
    request && typeof request === "object" && "headers" in request
      ? (request as { headers: Headers }).headers
      : null;
  const ip = headers ? getClientIp({ headers }) : "unknown";
  const keys = [
    `auth:${scope}:id:${identity.toLowerCase()}`,
    ...(ip !== "unknown" ? [`auth:${scope}:ip:${ip}`] : []),
  ];
  for (const key of keys) {
    let rl = await keyRateLimit(key, { max, windowMs });
    /* degraded = 공용 카운터(KV)를 못 셌다. 통과로 읽으면 "백엔드를 죽이면 무제한 대입" 이 되고,
       [1138] 막음으로 읽으면 KV 장애 동안 **모든 비밀번호 로그인이 막힌다**(운영 2026-11-11 실측:
       /api/health kv ok:false reason:network · 가입 직후 첫 로그인부터 "시도 한도 초과").
       그래서 인스턴스 메모리 카운터로 내려 같은 상한을 건다 — 막지도 풀지도 않는다. */
    if (rl.degraded) {
      /* [1195] 장애 동안 로그인마다 두 줄씩 찍혀 로그를 덮었다 — 인스턴스당 10분에 한 번 */
      if (Date.now() - lastDegradedWarnAt > 600_000) {
        lastDegradedWarnAt = Date.now();
        logger.warn(`[auth] 공용 카운터 장애 — 메모리 카운터로 · ${scope}`);
      }
      rl = memoryKeyRateLimit(key, { max, windowMs });
    }
    if (!rl.ok) {
      logger.warn(`[auth] 로그인 시도 제한 — ${scope}`);
      return true;
    }
  }
  return false;
}

/**
 * 테스트 계정 로그인 — `TEST_ACCOUNT_ENABLED=1` 일 때만 (운영 기본 off).
 */
const testAccountEnabled = process.env.TEST_ACCOUNT_ENABLED?.trim() === "1";

const testAccountId = process.env.TEST_ACCOUNT_ID?.trim() || "test";
const testAccountPassword = process.env.TEST_ACCOUNT_PASSWORD?.trim() || "test";
const testAccountName = process.env.TEST_ACCOUNT_NAME?.trim() || "test";

export const { handlers, signIn, signOut, auth } = NextAuth({
  secret: resolveAuthSecret(),
  /** AUTH_URL에 잘못된 pathname이 있어도 라우트가 /api/auth 로 고정되도록 (OAuth 콜백 404 방지) */
  basePath: "/api/auth",
  trustHost: true,
  /* [965] Auth.js 기본 화면을 쓰지 않는다. `pages` 가 비어 있으면 OAuth 실패는
     /api/auth/error 의 영문 기본 페이지("Configuration" 한 단어)로, 로그인 유도는
     /api/auth/signin 의 provider 나열 화면으로 떨어졌다 — 브랜드도 한국어도 없는
     화면이다. 실패는 /login?error=… 로 돌아와 화면이 한국어로 설명한다. */
  pages: {
    signIn: "/login",
    error: "/login",
    signOut: "/logout",
  },
  providers: [
    ...(googleConfigured
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
          }),
        ]
      : []),
    ...(kakaoConfigured
      ? [
          Kakao({
            clientId: process.env.AUTH_KAKAO_ID,
            clientSecret: process.env.AUTH_KAKAO_SECRET,
            /* 이메일 동의항목이 없는 앱(비즈 전환 전)은 email 이 비어 온다.
               이 앱의 세션·프로필 조회가 전부 email 키라서, 비면 로그인은
               되는데 어디에도 못 매이는 유령 세션이 된다 — 합성 주소로
               식별만 하고(발송 불가 도메인), 실이메일이 오면 그걸 쓴다. */
            profile(profile) {
              const kakaoId = String(profile.id);
              const email =
                profile.kakao_account?.email?.trim().toLowerCase() ||
                `kakao-${kakaoId}@noreply.nuguzip.com`;
              return {
                id: `kakao:${kakaoId}`,
                email,
                name:
                  profile.kakao_account?.profile?.nickname ??
                  `카카오회원${kakaoId.slice(-4)}`,
                image: profile.kakao_account?.profile?.profile_image_url ?? null,
                role: "user" satisfies UserRole,
              };
            },
          }),
        ]
      : []),
    ...(supabasePassword
      ? [
          Credentials({
            id: "password",
            name: "이메일",
            credentials: {
              email: { label: "이메일", type: "email" },
              password: { label: "비밀번호", type: "password" },
            },
            async authorize(credentials, request) {
              const email = String(credentials?.email ?? "").trim();
              if (!email) return null;
              const { authorizeWithPassword, LoginRateLimitedError } = await import(
                "@/lib/auth/password-login"
              );
              /* [1040] 한도에 걸리면 code=rate_limited_<초> 로 알린다 — 맞는 비밀번호를 넣고도 "틀렸다"는 말을
                 듣던 자리(LoginRateLimitedError 주석). 창(5분)이 곧 최대 대기다. */
              if (await credentialThrottleBlocked("password", email, request)) {
                throw new LoginRateLimitedError(Math.ceil((AUTH_RATE_LIMIT.windowMs ?? 300_000) / 1000));
              }
              /* [965] EmailNotConfirmedError(CredentialsSignin 하위) 는 그대로
                 던진다 — Auth.js 가 `code: "email_not_confirmed"` 로 화면에
                 전달한다. 다른 예외는 CallbackRouteError 로 감싸이므로 여기서
                 굳이 다시 포장하지 않는다. */
              return authorizeWithPassword(
                credentials as
                  | Record<"email" | "password", string>
                  | undefined,
              );
            },
          }),
          /* [1053] 메일 인증 뒤 자동 로그인 — 소유자 답 "인증 뒤 자동 로그인". 인증 링크를 확인한 Supabase 세션 토큰으로만,
             인증 시각 1시간 안(lib/auth/confirm-login). 실패하면 화면이 예전 길(로그인 화면 · 인증 완료 안내)로 간다 */
          Credentials({
            id: "email-confirm",
            name: "메일 인증 뒤 로그인",
            credentials: {
              accessToken: { label: "token", type: "text" },
            },
            async authorize(credentials, request) {
              const token = String(credentials?.accessToken ?? "").trim();
              if (!token || token.length > 8192) return null;
              /* 한도 키 = 토큰 안의 사용자 id(검증 전이라 키로만 · 판정은 Supabase getUser) + IP */
              const { jwtSubject } = await import("@/lib/auth/confirm-login");
              if (await credentialThrottleBlocked("email-confirm", jwtSubject(token) ?? "unknown", request)) return null;
              const { authorizeConfirmedSession } = await import("@/lib/auth/confirm-session");
              return authorizeConfirmedSession(token);
            },
          }),
        ]
      : []),
    ...(tossLoginEnabled
      ? [
          Credentials({
            id: "toss",
            name: "토스로 로그인",
            credentials: {
              authorizationCode: { label: "인가 코드", type: "text" },
              referrer: { label: "referrer", type: "text" },
            },
            async authorize(credentials) {
              const code = String(
                credentials?.authorizationCode ?? "",
              ).trim();
              const referrer =
                String(credentials?.referrer ?? "DEFAULT").trim() || "DEFAULT";
              if (!code) return null;
              try {
                const { exchangeTossLogin } = await import(
                  "@/lib/auth/toss-login-api"
                );
                const { linkTossUser } = await import(
                  "@/lib/auth/toss-user-store"
                );
                const { profile, tokens } = await exchangeTossLogin(
                  code,
                  referrer,
                );
                // userKey ↔ app_users 영구 매핑 + 토큰 보관 (best-effort).
                const linked = await linkTossUser(profile, tokens);
                return {
                  id: `toss:${profile.userKey}`,
                  email: linked.email,
                  name: profile.name ?? `토스회원${profile.userKey}`,
                  role: linked.role,
                };
              } catch (e) {
                logger.warn("[auth] toss login failed", e);
                return null;
              }
            },
          }),
        ]
      : []),
    ...(devEmailFallback
      ? [
          Credentials({
            id: "dev-email",
            name: "이메일(개발 전용)",
            credentials: {
              email: { label: "이메일", type: "email" },
            },
            async authorize(credentials) {
              const email = credentials?.email as string | undefined;
              if (!email?.includes("@")) return null;
              return {
                id: email,
                email,
                name: email.split("@")[0] || "사용자",
                role: "user" satisfies UserRole,
              };
            },
          }),
        ]
      : []),
    ...(emergencyTokenConfigured
      ? [
          Credentials({
            id: "emergency-token",
            name: "비상 토큰 로그인",
            credentials: {
              token: { label: "액세스 토큰", type: "password" },
            },
            async authorize(credentials, request) {
              const token = String(credentials?.token ?? "").trim();
              const expected = process.env.EMERGENCY_ACCESS_TOKEN?.trim();
              if (!token) return null;
              /* 문자열 하나로 관리자 권한을 내주는 경로다. 여기서는 이메일 같은
                 계정 식별자가 없으므로 IP 와 **전역 카운터** 로 묶는다 — 제출된
                 토큰을 키로 쓰면 값을 매번 바꾸는 대입에 카운터가 따라붙지 못하고,
                 비밀값을 키·로그로 흘리게 된다. 계정이 하나뿐인 경로라 전역 상한이
                 오히려 맞다. */
              if (await credentialThrottleBlocked("emergency-token", "global", request)) {
                return null;
              }
              if (!expected || !secretEquals(token, expected)) return null;
              const adminEmail = resolveProjectAdminEmail();
              if (!adminEmail) return null;
              return {
                id: adminEmail,
                email: adminEmail,
                name: "관리자",
                role: "admin" satisfies UserRole,
              };
            },
          }),
        ]
      : []),
    ...(testAccountEnabled
      ? [
          Credentials({
            id: "test-account",
            name: "테스트 계정",
            credentials: {
              username: { label: "아이디", type: "text" },
              password: { label: "비밀번호", type: "password" },
            },
            async authorize(credentials) {
              const username = String(credentials?.username ?? "").trim();
              const password = String(credentials?.password ?? "");
              if (username !== testAccountId || password !== testAccountPassword) {
                return null;
              }
              return {
                id: testAccountId,
                email: `${testAccountId}@nuguzip.com`,
                name: testAccountName,
                role: "user" satisfies UserRole,
              };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    /* [965] 제재 계정은 어떤 provider 로도 로그인되지 않는다. `app_users.is_banned`
       는 관리자 화면이 세우기만 하고 로그인 경로 어디에서도 읽지 않았다 — 제재가
       화면의 표시일 뿐이었다. false 를 돌려주면 Auth.js 가 AccessDenied 로 /login
       에 돌려보낸다(문구는 LoginClient 의 AUTH_ERROR_COPY). 관리자 허용 목록은
       예외 — 잠금 실수로 운영자가 갇히지 않게. */
    async signIn({ user }) {
      const email = typeof user?.email === "string" ? user.email : "";
      if (!email || !isSupabaseConfigured() || isAllowlistedAdmin(email)) return true;
      try {
        const profile = await fetchAppUserByEmail(email);
        if (profile.banned) {
          logger.warn("[auth] 제재 계정 로그인 거부");
          return false;
        }
      } catch {
        /* 판정을 못 하면 막지 않는다 — DB 장애가 전체 로그인 장애가 되지 않게 */
      }
      return true;
    },
    async jwt({ token, user }): Promise<JWT | null> {
      if (user?.email) {
        token.email = user.email;
        const u = user as { id?: string; role?: UserRole };
        token.sub = String(u.id ?? token.sub ?? user.email);
        if (isSupabaseConfigured()) {
          try {
            const profile = await fetchAppUserByEmail(user.email);
            token.role = profile.role;
            token.plan = profile.plan;
          } catch {
            token.role = u.role === "admin" ? "admin" : "user";
            token.plan = "free";
          }
        } else {
          token.role = u.role === "admin" ? "admin" : "user";
          token.plan = "free";
        }
      }
      const sessionEmail =
        (typeof token.email === "string" && token.email) ||
        (typeof user?.email === "string" ? user.email : undefined);
      if (sessionEmail && isAllowlistedAdmin(sessionEmail)) {
        token.role = "admin";
      }

      // 로그인 이후에도 DB plan·role 동기화 (결제·관리자 변경 반영)
      if (
        !user?.email &&
        typeof token.email === "string" &&
        token.email &&
        isSupabaseConfigured()
      ) {
        try {
          const profile = await fetchAppUserByEmail(token.email);
          /* [965] 로그인 뒤에 제재된 계정 — 세션을 여기서 끝낸다(null = 로그아웃).
             탈퇴 요청도 같은 플래그를 세우므로 요청 즉시 로그인이 풀린다. */
          if (profile.banned && !isAllowlistedAdmin(token.email)) return null;
          token.role = profile.role;
          token.plan = profile.plan;
        } catch {
          /* 기존 token 값 유지 */
        }
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id =
          (typeof token.sub === "string" && token.sub) ||
          session.user.email ||
          "";
        session.user.role =
          token.role === "admin" ? "admin" : "user";
        /* enterprise 를 free 로 눌러 버리던 매핑을 고친다(2026-08-02) —
           관리자 계정을 enterprise 로 올렸는데 세션에서는 free 로 보여
           클라이언트 게이트가 전부 잠긴 채였다. */
        session.user.plan =
          token.plan === "pro" || token.plan === "expert" || token.plan === "enterprise"
            ? token.plan
            : "free";
      }
      return session;
    },
  },
  events: {
    async signIn({ user, account }) {
      /* [945 #14] 환영 메일 — 모든 provider 의 첫 로그인에서 1회 (로그인을 기다리게 하지 않는다 · [1256 · D3] 응답 뒤 after).
         welcomed_at 원자 선점으로 중복 발송을 막는다 — 상세는 welcome-email.ts */
      if (typeof user?.email === "string" && user.email) {
        const email = user.email;
        const name = typeof user.name === "string" ? user.name : null;
        /* [1039] 구글·카카오로 처음 들어온 계정에 app_users 행을 만든다 — 예전엔 비밀번호 가입·토스만 만들어서
           소셜 가입자는 환영 메일이 안 가고(행이 전제), 온보딩·프로필 저장이 조용히 0행 갱신으로 끝났다.
           이미 있으면 읽기 한 번으로 끝난다. 실패해도 로그인은 막지 않는다(ensureAppUserRow 가 삼킨다).
           환영 메일보다 먼저 기다린다 — 메일 발송이 이 행의 welcomed_at 을 선점하기 때문. */
        if (account?.provider === "google" || account?.provider === "kakao") {
          try {
            const { ensureAppUserRow } = await import("@/lib/auth/ensure-app-user");
            const created = await ensureAppUserRow({ email, name });
            /* [1040] 방금 생긴 소셜 계정 — 화면에 적어 둔 필수 동의(약관·개인정보·만 14세)를 기록으로 남긴다 */
            if (created) {
              const { recordSocialSignupConsent } = await import("@/lib/auth/social-consent");
              await recordSocialSignupConsent(email);
            }
          } catch {
            /* 로그인은 그대로 */
          }
        }
        afterSignInResponse(() =>
          import("@/lib/auth/welcome-email").then(({ maybeSendWelcomeEmail }) => maybeSendWelcomeEmail(email, name)),
        );
        /* [945 #36] 관리자 계정 로그인은 매번 관측한다 — 2차 인증 전의 최소 방어 */
        if (isAllowlistedAdmin(email)) {
          const provider = account?.provider ?? "unknown";
          afterSignInResponse(() =>
            import("@/lib/auth/admin-login-alert").then(({ notifyAdminLogin }) => notifyAdminLogin({ email, provider })),
          );
        }
      }
      /* password 경로는 authorizeWithPassword 에서 이미 기록 — OAuth만 여기서 */
      const provider =
        account?.provider === "google"
          ? ("google" as const)
          : account?.provider === "kakao"
            ? ("kakao" as const)
            : null;
      if (!provider) return;
      await recordAuthLoginOutcome({
        ok: true,
        provider,
        userEmail: typeof user.email === "string" ? user.email : null,
        path: `/api/auth/callback/${provider}`,
      });
    },
  },
});
