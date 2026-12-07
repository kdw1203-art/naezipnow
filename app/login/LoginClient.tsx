"use client";

import { RESEND_COOLDOWN_SEC, stashAuthEmail, takeAuthEmail } from "@/lib/auth/signup-form";
import {
  capsLockOn,
  forgetLoginMethod,
  forgotHrefWithNext,
  recallLoginMethod,
  rememberLoginMethod,
  waitLabel,
  type LoginMethod,
} from "@/lib/auth/auth-ux";
import { readAuthedHint } from "@/lib/auth/authed-hint";
import { applyKeepLoginChoice, keepLoginDefault } from "@/lib/auth/keep-login";
import { CapsLockNote } from "@/app/components/auth/CapsLockNote";
import { ActionButton } from "@/app/components/ui/ActionButton";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "@/app/components/IntentLink";
import { safeInternalPath } from "@/lib/safe-path";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Logo } from "@/app/components/Logo";
import { useMoment } from "@/app/components/motion/moment-context";

import type { SocialProvider } from "@/lib/auth/configured-social";
import { InAppBrowserNotice, useInAppBrowser } from "@/app/components/auth/InAppBrowserNotice";
import { loginFailHint, type LoginFailHint } from "@/lib/auth/login-fail-hint";
import { trackPlatformEvent } from "@/lib/platform-events-client";

export type { SocialProvider };

/** `?callbackUrl=` 이 있으면 로그인 후 그 경로로 복귀 (내부 경로만 허용) */
function resolveCallbackUrl(): string {
  if (typeof window === "undefined") return "/";
  const cb = new URLSearchParams(window.location.search).get("callbackUrl");
  /* `//evil.com` 뿐 아니라 `/\evil.com` 도 막아야 한다 — 브라우저는 URL 파싱에서
     백슬래시를 슬래시로 정규화하므로 `/\evil.com` 은 `//evil.com` 과 같게 취급된다. */
  return safeInternalPath(cb, "/");
}

/* ---------- 진입 맥락 ----------
 *
 * 2026-07-27: 이 화면 위쪽에는 "방금 쓴 노트, 잃어버리지 않게 저장할게요" 라는
 * 제목과 "공작아파트 302동 · 오늘 / 체크 6항목 · 사진 4장 · 고려사항 2건" 카드가
 * **하드코딩**되어 있었다. 사용자가 쓴 적 없는 노트다.
 *
 * 코드에서 /login 으로 보내는 자리를 전부 세어 보면 25곳인데, 그중 노트 작성
 * 흐름은 app/notes/new/NoteForm.tsx 하나뿐이다. 나머지 24곳(구독·매물·분양·
 * 알림·관심단지·임장모임·포인트·추천·관리자…)에서 온 사람은 전부 "방금 쓴 노트"
 * 라는 문장과 남의 단지 이름을 보게 된다. 소유자가 "저 공간은 뭐하는 곳인지
 * 모르겠다"고 한 것이 정확한 반응이다 — 그 사람에게는 실제로 아무 의미가 없다.
 *
 * 그래서 지어낸 노트 카드를 걷어내고, callbackUrl 이 실제로 가리키는 경로에서만
 * 문구를 고른다. 맞는 경로가 없으면 일반 문구로 간다. 노트 문구는 정말 노트
 * 작성 중에 로그인 벽을 만난 사람에게만 나간다. */
/* [1028 · 제안 5] 제목은 한 줄(line1). 둘째 줄(line2)을 없앴고, 부제(sub)는 사실 명사 한 줄이 있을 때만 그린다. */
type LoginContext = { line1: string; sub: string };

/* 문구도 **실제로 켜져 있는 로그인 수단**만 말한다.
   "카카오·네이버·구글" 을 고정 문자열로 박아 두면, 그 셋 중 하나도 설정돼
   있지 않은 상태에서도 화면은 세 가지로 시작할 수 있다고 말하게 된다. */
const SOCIAL_LABEL: Record<SocialProvider, string> = {
  kakao: "카카오",
  google: "구글",
  toss: "토스",
};

const SOCIAL_BUTTON: Record<SocialProvider, { label: string; className: string }> = {
  /* 카카오 브랜드 가이드 — 버튼 배경 #FEE500, 라벨 #191919 (다크에서도 고정) */
  kakao: {
    label: "카카오로 로그인",
    className: "bg-[#fee500] text-[#191919] shadow-[0_6px_16px_rgba(254,229,0,.3)]",
  },
  toss: {
    label: "토스로 로그인",
    className: "bg-[#3182f6] text-white shadow-[0_6px_16px_rgba(49,130,246,.35)]",
  },
  google: {
    label: "Google로 로그인",
    className: "border border-line bg-surface text-text-1",
  },
};

/* [1253 · 42] 구글 단추에 표준 "G" 로고 — 글자만 있어 구글 로그인으로 바로 읽히지 않았다(구글 로그인 단추 규정: 흰 면 · 다크 면 위 4색 G).
   단추 면 · 테두리 · 글자는 테마 토큰 그대로, 로고 4색만 로고 그림의 색 */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width={18} height={18} aria-hidden="true" focusable="false" className="shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/* [1028 · 제안 5] 권유 제목("임장 기록을 이어가세요")과 "3초면 시작" 부제를 걷고 "로그인" 한 줄만.
   켜진 로그인 수단은 바로 아래 버튼이 말한다. */
function genericContext(): LoginContext {
  return { line1: "로그인", sub: "" };
}

/* 앞에서부터 순서대로 검사한다 — 더 구체적인 경로를 위에 둔다.
   여기 적힌 경로는 전부 실제로 /login?callbackUrl= 을 만드는 자리에서 가져왔다.
   [1028 · 제안 5] 제목은 "○○하려면 로그인이 필요해요" 한 줄. "로그인하면 보던 화면으로 돌아갑니다" 류 설명 부제는 지웠다
   (노트만 사실 한 줄 — 작성·수정 화면은 쓰던 내용을 1초마다 이 기기에 임시저장한다: app/notes/new/NoteForm.tsx). */
const CONTEXT_RULES: { prefix: string; ctx: LoginContext }[] = [
  {
    prefix: "/notes",
    ctx: {
      line1: "로그인 필요 · 노트 저장",
      sub: "작성 중인 노트는 이 기기에 임시저장",
    },
  },
  {
    prefix: "/subscription",
    ctx: { line1: "로그인 필요 · 요금제 선택", sub: "" },
  },
  {
    prefix: "/listings",
    ctx: { line1: "로그인 필요 · 매물 문의·등록", sub: "" },
  },
  {
    prefix: "/dev-deals",
    ctx: { line1: "로그인 필요 · 분양·개발 문의", sub: "" },
  },
  {
    prefix: "/town/groups",
    ctx: { line1: "로그인 필요 · 임장 모임 참여", sub: "" },
  },
  {
    prefix: "/qna",
    ctx: { line1: "로그인 필요 · 질문·답변", sub: "" },
  },
  {
    prefix: "/notifications",
    ctx: { line1: "로그인 필요 · 알림", sub: "" },
  },
  {
    prefix: "/my",
    ctx: { line1: "로그인 필요 · 내 정보", sub: "" },
  },
  {
    prefix: "/points",
    ctx: { line1: "로그인 필요 · 포인트 사용", sub: "" },
  },
  {
    prefix: "/recommend",
    ctx: { line1: "로그인 필요 · 맞춤 추천", sub: "" },
  },
];

/** [1219 · 41] "지난번 카카오로 로그인" — 이메일·카카오·구글·토스 모두 받침 없음/ㄹ 받침이라 "로" */
function lastMethodLine(m: LoginMethod): string {
  return `지난번 ${m === "password" ? "이메일" : SOCIAL_LABEL[m]}로 로그인`;
}

function contextForCallback(cb: string, fallback: LoginContext): LoginContext {
  const hit = CONTEXT_RULES.find((r) => cb === r.prefix || cb.startsWith(`${r.prefix}/`));
  return hit ? hit.ctx : fallback;
}

/* [965] Auth.js 가 `pages.error = "/login"` 으로 돌려보낼 때 붙이는 `?error=` 코드를
   한국어로 옮긴다. 예전엔 /api/auth/error 의 영문 기본 화면("Configuration")이
   떴다. 코드 목록: https://authjs.dev/reference/core/errors */
const AUTH_ERROR_COPY: Record<string, string> = {
  Configuration: "이 로그인 수단이 아직 설정되지 않았어요. 다른 방법으로 로그인해 주세요.",
  AccessDenied: "로그인이 거부됐어요. 계정 상태를 확인하거나 다른 방법으로 시도해 주세요.",
  OAuthAccountNotLinked:
    "같은 이메일로 다른 방법으로 가입된 계정이 있어요. 처음 가입한 방법으로 로그인해 주세요.",
  OAuthSignin: "소셜 로그인 시작 실패 · 잠시 후 다시",
  OAuthCallback: "소셜 로그인 응답 확인 실패 · 다시 시도",
  OAuthCreateAccount: "소셜 계정 가입 실패 · 잠시 후 다시",
  Callback: "로그인 처리 중 문제가 생겼어요. 다시 시도해 주세요.",
  CredentialsSignin: "이메일 또는 비밀번호가 맞지 않아요.",
  SessionRequired: "이 화면 · 로그인 필요",
  Verification: "인증 링크가 만료됐거나 이미 사용됐어요. 다시 요청해 주세요.",
};

function authErrorCopy(code: string | null, subCode: string | null): string | null {
  if (!code) return null;
  if (code === "verify_failed") {
    /* [1141] 인증 링크는 한 번만 쓴다 — 이미 인증을 마친 뒤 다시 누르면 여기로 온다(운영 2026-11-11: 인증은 됐는데 "실패"로 읽혔다) */
    return "인증 링크 만료 또는 이미 사용됨 · 인증을 마쳤다면 아래에서 바로 로그인";
  }
  if (code === "config") {
    return "로그인 설정 불러오기 실패 · 잠시 후 다시";
  }
  if ((subCode ?? "").toLowerCase() === "email_not_confirmed") {
    return EMAIL_NOT_CONFIRMED_COPY;
  }
  return AUTH_ERROR_COPY[code] ?? "로그인 실패 · 잠시 후 다시";
}

const EMAIL_NOT_CONFIRMED_COPY =
  "이메일 인증이 아직 안 됐어요. 받은 인증 메일의 링크를 눌러 주세요.";

/* [1230 · C9] ACCOUNT_BENEFITS(로그인 후 … 한 줄)는 걷었다 — 위 사실 세 칸(임장노트 · 관심 단지 · AI 분석)과 같은 말을 화면 아래에서 한 번 더 했다 */

/**
 * 소셜 로그인 버튼은 **서버가 확인한 목록**만 그린다.
 *
 * 2026-07-28: 운영에서 `/api/auth/providers` 가 `password` 하나만 돌려주는데
 * 화면에는 카카오·네이버·구글 버튼 셋이 다 떠 있었다. 누르면 NextAuth 가
 * `/api/auth/error?error=Configuration` 으로 보낸다 — 눌러야만 없다는 걸 아는
 * 버튼이다. 없는 수단을 그려 두는 건 연출이 아니라 잘못된 정보다.
 *
 * 그래서 부모(서버 컴포넌트)가 env 로 켜진 provider 만 넘겨준다. 클라이언트에서
 * `/api/auth/providers` 를 fetch 하는 방법도 있지만, 첫 렌더에 버튼이 있다가
 * 사라지는 깜빡임이 생기고 그 사이 클릭하면 같은 에러를 그대로 맞는다.
 */
export function LoginClient({
  social: socialAll,
  intro = null,
}: {
  social: SocialProvider[];
  /** [1222 · 28] 서비스 한 줄 + 예시 노트(서버 컴포넌트 AuthServiceLine — page.tsx 가 그려 넘긴다) */
  intro?: ReactNode;
}) {
  /* [1053] 앱 안 브라우저(네이버·카카오톡 등)에서는 구글 단추를 빼고 "기본 브라우저로 열기" 안내 — 구글이 웹뷰 로그인을 막는다 */
  const inApp = useInAppBrowser();
  const social = inApp ? socialAll.filter((p) => p !== "google") : socialAll;
  const googleBlocked = inApp !== null && socialAll.includes("google");
  const router = useRouter();
  const { showMoment } = useMoment();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState(false);
  const [signupDoneNotice, setSignupDoneNotice] = useState(false);
  /* [965] 미인증 계정 — 오류 문구 옆에 "인증 메일 다시 보내기" 를 붙인다 */
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [shake, setShake] = useState(false);
  /* [991] 실패 사유별 다음 행동 — 소셜 전용 계정이면 그 버튼을, 계정이 없으면 가입을,
     비밀번호가 틀렸으면 찾기를 바로 잇는다. 30일 실패 8건이 전부 한 문구였다. */
  const [failHint, setFailHint] = useState<LoginFailHint | null>(null);
  const [resendState, setResendState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const [resendNote, setResendNote] = useState<string | null>(null);
  /* [1040] 로그인 기능 추가 ─────────────────────────────────────────────
     caps        비밀번호 칸에서 Caps Lock 이 켜져 있다
     lastMethod  이 기기에서 마지막으로 쓴 수단([1219 · 41] "지난번 ○○로 로그인" 한 줄 + 그 단추 옅은 고리)
     authed      이미 로그인된 브라우저(힌트 쿠키) — 폼 위에 "계속" 길을 준다
     waitUntil   시도 한도 — 이 시각까지 제출을 막고 남은 시간을 센다
     resendUntil 인증 메일 재발송 대기(30초)
     forgotHref  비밀번호 찾기 — 가려던 곳(callbackUrl)을 이어 간다 */
  const [caps, setCaps] = useState(false);
  const [lastMethod, setLastMethod] = useState<LoginMethod | null>(null);
  /* [1219 · 41] 지금 이 화면에 있는 수단일 때만 말한다 — 비밀번호는 늘 있다 · 소셜은 켜진(그리고 앱 안 브라우저면 구글 뺀) 목록 */
  const lastShown: LoginMethod | null =
    lastMethod === "password" || (lastMethod !== null && (social as string[]).includes(lastMethod)) ? lastMethod : null;
  const [authed, setAuthed] = useState(false);
  const [continueHref, setContinueHref] = useState("/");
  const [waitUntil, setWaitUntil] = useState(0);
  const [resendUntil, setResendUntil] = useState(0);
  const [nowMs, setNowMs] = useState(0);
  const [forgotHref, setForgotHref] = useState("/forgot-password");
  const waitLeft = waitUntil > nowMs ? Math.ceil((waitUntil - nowMs) / 1000) : 0;
  const resendLeft = resendUntil > nowMs ? Math.ceil((resendUntil - nowMs) / 1000) : 0;
  /* 초 단위 눈금 — 기다릴 것이 있을 때만 돈다 */
  useEffect(() => {
    const until = Math.max(waitUntil, resendUntil);
    if (until <= Date.now()) return;
    setNowMs(Date.now());
    const t = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= until) window.clearInterval(t);
    }, 1000);
    return () => window.clearInterval(t);
  }, [waitUntil, resendUntil]);

  /* callbackUrl 은 window 에만 있다. 서버 렌더 결과와 첫 클라이언트 렌더가
     달라지면 하이드레이션이 깨지므로, 일반 문구로 시작해서 마운트 후에만
     구체 문구로 바꾼다. (useSearchParams 를 쓰면 Suspense 경계가 필요하다) */
  /* [1039] 오류가 새로 서면 한 번 흔든다(제출 때 error 가 null 로 갔다가 다시 서므로 같은 문구도 다시 흔들린다) */
  useEffect(() => {
    if (error) setShake(true);
  }, [error]);
  const generic = useMemo(() => genericContext(), []);
  const [ctx, setCtx] = useState<LoginContext>(generic);
  /* [970 · A-14] 가입 링크 — callbackUrl 이 홈이 아니면 그대로 싣는다(마운트 후, 같은 이유) */
  const [signupHref, setSignupHref] = useState("/signup");
  /* [1076] 자동 로그인(로그인 유지) — 끄면 브라우저를 닫을 때 로그아웃. lib/auth/keep-login.ts
     [1253 · 42] 기본 끔 — 공용 PC 에서 체크를 못 보고 로그인하면 30일 남았다. 지난번에 켰으면(nz_keep=1) 켜진 채로 시작한다
     (마운트 뒤 — 쿠키는 서버 렌더에 없다) */
  const [keep, setKeep] = useState(false);
  useEffect(() => {
    setKeep(keepLoginDefault(document.cookie));
  }, []);
  useEffect(() => {
    setCtx(contextForCallback(resolveCallbackUrl(), generic));
    const cb = resolveCallbackUrl();
    if (cb !== "/") setSignupHref(`/signup?callbackUrl=${encodeURIComponent(cb)}`);
    /* [1040] 비밀번호 찾기도 같은 곳으로 돌아오게 · 이미 로그인된 브라우저면 "계속" 길 · 최근 사용 수단 */
    setForgotHref(forgotHrefWithNext(cb));
    setContinueHref(cb);
    setAuthed(readAuthedHint());
    setLastMethod(recallLoginMethod());
    const params = new URLSearchParams(window.location.search);
    if (params.get("verified") === "1") setVerifiedNotice(true);
    /* [965] 가입은 됐는데 자동 로그인이 안 된 경우(SignupClient) */
    if (params.get("notice") === "signup_done") setSignupDoneNotice(true);
    /* [1039] 가입 화면이 탭 저장소로 넘긴 이메일(주소에 싣지 않는 길)을 먼저, 없으면 예전처럼 ?email= */
    const prefill = takeAuthEmail() ?? params.get("email");
    if (prefill?.includes("@")) setEmail(prefill);
    const errParam = params.get("error");
    const codeParam = params.get("code");
    const copy = authErrorCopy(errParam, codeParam);
    if (copy) {
      setError(copy);
      if (copy === EMAIL_NOT_CONFIRMED_COPY) setNeedsConfirm(true);
    }
    /* Auth.js OAuth 실패 시 ?error=… — 실패율 계측(비밀번호·이메일 미포함) */
    const oauthErr = errParam;
    if (
      oauthErr &&
      oauthErr !== "verify_failed" &&
      ["OAuthSignin", "OAuthCallback", "OAuthCreateAccount", "Callback", "AccessDenied", "Configuration"].some(
        (c) => oauthErr === c || oauthErr.toLowerCase().includes(c.toLowerCase()),
      )
    ) {
      /* [1040] 소셜 단추를 누르며 적어 둔 "최근 사용"은 성공했을 때만 사실이다 — 실패로 돌아왔으면 지운다 */
      forgetLoginMethod();
      setLastMethod(null);
      trackPlatformEvent({
        eventName: "auth_login_fail",
        source: "auth",
        campaign: "login_monitor",
        path: "/login",
        /* NextAuth 에러 리다이렉트는 어느 provider 였는지 알려주지 않는다 —
           카카오·구글 둘 다 이 경로로 온다. 특정 못 하는 값을 지어내지 않는다. */
        metadata: { provider: "oauth", reason: "oauth_error", code: oauthErr.slice(0, 40) },
      });
    }
  }, [generic]);

  async function socialSignIn(provider: SocialProvider) {
    setError(null);
    setBusy(provider);
    /* [1040] 다음 방문에 이 단추에 "최근 사용"을 붙인다(돌아오지 못하는 흐름이라 누를 때 적고, 실패로 돌아오면 지운다) */
    rememberLoginMethod(provider);
    applyKeepLoginChoice(keep);
    // 토스는 NextAuth OAuth 가 아니라 자체 리다이렉트 시작점을 쓴다 —
    // 인가 후 /auth/toss/callback 에서 세션이 만들어진다.
    if (provider === "toss") {
      window.location.href = `/api/auth/toss/start?callbackUrl=${encodeURIComponent(resolveCallbackUrl())}`;
      return;
    }
    try {
      // OAuth는 리다이렉트 플로우 — 성공 시 callbackUrl(기본 /) 로 돌아옵니다.
      await signIn(provider, { callbackUrl: resolveCallbackUrl() });
    } catch {
      setError("로그인 실패 · 잠시 후 다시");
      setBusy(null);
    }
  }

  /* [965] 미인증 계정의 인증 메일 재발송 — /api/auth/register 의 resendConfirmation
     경로. 비밀번호는 보내지 않는다(재발송에 필요 없고, 서버도 더는 덮어쓰지 않는다). */
  async function resendConfirmation() {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) {
      setError("올바른 이메일을 입력해 주세요.");
      return;
    }
    setResendState("busy");
    setResendNote(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, resendConfirmation: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        resent?: boolean;
      };
      if (!res.ok || data.resent === false) {
        setResendState("failed");
        setResendNote(
          data.error ?? data.message ?? "인증 메일 재발송 실패 · 잠시 후 다시",
        );
        return;
      }
      setResendState("sent");
      setResendNote(data.message ?? "인증 메일을 다시 보냈어요. 메일함의 새 링크를 눌러 주세요.");
      /* [1040] 30초 뒤 다시 보낼 수 있다(서버 한도 IP당 10분 5회를 화면에서 먼저 지킨다) */
      setResendUntil(Date.now() + RESEND_COOLDOWN_SEC * 1000);
    } catch {
      setResendState("failed");
      setResendNote("인증 메일 재발송 실패 · 잠시 후 다시");
    }
  }

  async function passwordSignIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNeedsConfirm(false);
    setFailHint(null);
    setResendState("idle");
    setResendNote(null);
    if (!email.trim().includes("@")) {
      setError("올바른 이메일을 입력해 주세요.");
      return;
    }
    if (!password) {
      setError("비밀번호를 입력해 주세요.");
      return;
    }
    setBusy("password");
    applyKeepLoginChoice(keep);
    try {
      const res = await signIn("password", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
        callbackUrl: resolveCallbackUrl(),
      });
      if (res?.error) {
        const hint = loginFailHint(`${res.error} ${res.code ?? ""}`);
        if (hint.kind === "rate_limited") {
          /* [1040] 시도 한도 — "비밀번호가 맞지 않아요"가 아니다. 남은 시간을 세고 그동안 제출을 막는다 */
          setError("로그인 시도 한도 초과");
          setFailHint(hint);
          if (hint.seconds > 0) setWaitUntil(Date.now() + hint.seconds * 1000);
        } else if (hint.kind === "email_not_confirmed") {
          setError(EMAIL_NOT_CONFIRMED_COPY);
          setNeedsConfirm(true);
        } else if (hint.kind === "social") {
          /* [991] 비밀번호가 없는 소셜 계정 — 버튼이 화면에 있으면 그리로, 없으면(env 미설정)
             사실만 말한다. 존재하지 않는 버튼을 누르라고 하지 않는다. */
          setError(`이 이메일은 ${SOCIAL_LABEL[hint.provider]} 계정으로 가입돼 있어요.`);
          setFailHint(hint);
        } else if (hint.kind === "no_account") {
          setError("이 이메일로 가입된 계정 없음");
          setFailHint(hint);
        } else {
          setError("비밀번호가 맞지 않아요.");
          setFailHint(hint);
        }
        return;
      }
      if (res?.ok) {
        rememberLoginMethod("password");
        /* 이동보다 먼저 부른다. Provider 가 루트에 있어서 화면이 바뀌어도
           장면은 이어진다 — 오히려 그 편이 전환을 덮어 준다. */
        /* [961] 환영 장면 — 네이비 면에 온점 도장 + 슬로건(인터랙션 라이브러리 03).
           로그인이 단순 통과가 아니라 맞이함이 된다. */
        showMoment({
          title: "로그인 완료",
          subtitle: "저장한 임장노트 · 관심 단지 · 알림 이어서",
          kind: "welcome",
        });
        router.push(resolveCallbackUrl());
        router.refresh();
        return;
      }
      setError("로그인 실패 · 잠시 후 다시");
    } catch {
      setError("로그인 실패 · 잠시 후 다시");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main
      id="main-content"
      /* [968 · 31] min-h-screen(100vh) → min-h-dvh: iOS 주소창이 보일 때 100vh 는 실제
         화면보다 커서 아래 링크가 주소창 뒤로 밀렸다 */
      className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-7 pb-8"
      style={{ paddingTop: "max(20px, env(safe-area-inset-top, 0px))" }}
    >
      <div className="flex justify-end">
        {/* [966] .tap — ✕ 링크 주변 8px 까지 눌린다 · [1054] 가짜 요소 대신 40×40 실상자(음수 여백으로 자리 그대로) */}
        <Link href="/" className="-mr-[12px] -mt-[12px] inline-flex h-10 w-10 items-center justify-center text-[15px] text-text-3" aria-label="닫기">
          ✕
        </Link>
      </div>
      {/* [994] 데스크톱은 카드가 위에 붙고 아래 250px 이 비었다 — lg 부터 세로 가운데(모바일은 그대로 위 정렬) */}
      <div className="mt-2 flex flex-1 flex-col gap-3.5 lg:justify-center lg:pb-10">
        <div className="rise-in">
          <Logo size={34} />
        </div>
        <h1 className="rise-in-1 t-title font-bold leading-[1.35] text-ink">
          {ctx.line1}
        </h1>
        {ctx.sub && <p className="rise-in-2 t-body text-text-2">{ctx.sub}</p>}
        {/* [1222 · 28] 밖에서 바로 들어온 사람에게 — 여기가 무엇인지 한 줄 + 예시 노트 */}
        {intro ? <div className="rise-in-2">{intro}</div> : null}
        {/* [1125 · 로그인 = 가입과 같은 꼴] 가입 화면(1122)의 사실 세 칸을 그대로 — 두 화면이 같은 말을 한다(무료 요금제 한도 · 권유 문장 없음) */}
        <ul className="rise-in-2 m-0 grid list-none grid-cols-3 gap-1.5 p-0" aria-label="로그인하면 쓰는 것">
          {[
            { k: "임장노트", v: "저장 · 사진 · 점수" },
            { k: "관심 단지", v: "10곳 · 새 실거래 알림" },
            { k: "AI 분석", v: "누적 3회 무료" },
          ].map((b) => (
            <li key={b.k} className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-bg px-2.5 py-2">
              <span className="t-sub font-bold text-ink">{b.k}</span>
              <span className="t-caption text-text-3">{b.v}</span>
            </li>
          ))}
        </ul>

        {verifiedNotice && (
          <div
            role="status"
            className="rise-in rounded-lg bg-primary-soft px-4 py-3 t-body font-bold text-primary"
          >
            이메일 인증이 완료됐어요. 이제 로그인해 주세요.
          </div>
        )}
        {signupDoneNotice && !verifiedNotice && (
          <div
            role="status"
            className="rise-in rounded-lg bg-primary-soft px-4 py-3 t-body font-bold text-primary"
          >
            가입이 완료됐어요. 방금 만든 계정으로 로그인해 주세요.
          </div>
        )}

        {/* [1040] 이미 로그인된 브라우저 — 다시 입력하게 두지 않고 가려던 곳으로 잇는다(다른 계정이면 아래 폼 그대로) */}
        {authed && !error && (
          <div role="status" className="rise-in flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line bg-surface px-4 py-2">
            <span className="t-sub font-bold text-ink">로그인 상태</span>
            <span className="flex items-center gap-1">
              <Link href={continueHref} className="inline-flex min-h-10 items-center px-2 t-sub font-bold text-primary no-underline">
                계속 ›
              </Link>
              <Link href="/logout" className="inline-flex min-h-10 items-center px-2 t-sub text-text-2 no-underline">
                로그아웃
              </Link>
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rise-in rounded-lg bg-danger-soft px-4 py-3 t-body font-bold text-danger"
          >
            {error}
            {failHint?.kind === "rate_limited" && (
              <div className="mt-1.5 t-caption font-bold text-text-2 t-num" aria-live="polite">
                {waitLeft > 0 ? `${waitLabel(waitLeft)} 뒤 다시` : "잠시 뒤 다시"} · 5분 안 10회 넘음
              </div>
            )}
            {failHint?.kind === "social" && (
              <div className="mt-2 t-sub font-semibold text-text-2">
                {social.includes(failHint.provider)
                  ? `아래 "${SOCIAL_BUTTON[failHint.provider].label}" 버튼으로 로그인해 주세요.`
                  : `${SOCIAL_LABEL[failHint.provider]} 로그인이 지금 이 화면에 없어요. 고객센터로 알려 주시면 계정을 이어 드릴게요.`}
              </div>
            )}
            {failHint?.kind === "no_account" && (
              <Link
                href={signupHref}
                /* [1039] 방금 친 이메일을 가입 화면이 이어받는다(다시 치지 않게) */
                onClick={() => stashAuthEmail(email)}
                className="mt-2 inline-block rounded-lg border border-danger/40 bg-surface px-3 py-1.5 t-sub font-bold text-danger no-underline"
              >
                이 이메일로 가입하기 ›
              </Link>
            )}
            {failHint?.kind === "bad_password" && (
              <Link
                /* [1040] 이메일은 주소(쿼리)가 아니라 탭 저장소로 · 가려던 곳(callbackUrl)은 이어 간다 */
                href={forgotHref}
                onClick={() => stashAuthEmail(email)}
                className="mt-2 inline-block rounded-lg border border-danger/40 bg-surface px-3 py-1.5 t-sub font-bold text-danger no-underline"
              >
                비밀번호 찾기 ›
              </Link>
            )}
            {needsConfirm && (
              <div className="mt-2 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={resendConfirmation}
                  disabled={resendState === "busy" || resendLeft > 0}
                  className="w-fit rounded-lg border border-danger/40 bg-surface px-3 py-1.5 t-sub font-bold text-danger disabled:opacity-60"
                >
                  {resendState === "busy"
                    ? "보내는 중…"
                    : resendLeft > 0
                      ? `다시 보내기 · ${resendLeft}초`
                      : resendState === "sent"
                        ? "인증 메일 한 번 더 보내기"
                        : "인증 메일 다시 보내기"}
                </button>
                {resendNote && (
                  <span
                    role="status"
                    className={`t-sub font-bold ${resendState === "sent" ? "text-ink" : "text-danger"}`}
                  >
                    {resendNote}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* 소셜을 이메일 폼·혜택 카드보다 위에 둔다 — 모바일 첫 화면에서
            스크롤 없이 Google 버튼을 바로 보이게 한다. */}
        {googleBlocked && inApp && (
          <div className="rise-in-3">
            <InAppBrowserNotice kind={inApp} />
          </div>
        )}
        {/* [1219 · 41] 이 기기에서 지난번에 쓴 수단 한 줄 — 지금 화면에 있는 수단일 때만(꺼진 소셜이면 말하지 않는다).
            [1040] 단추 안 "최근 사용" 알약 대신: 글 한 줄 + 그 단추에 옅은 테두리 고리(채움 파랑 없음) */}
        {lastShown && (
          <p className="rise-in-3 m-0 text-center t-sub text-text-2" data-last-login={lastShown}>
            {lastMethodLine(lastShown)}
          </p>
        )}
        {social.length > 0 && (
          <div className="rise-in-3 flex flex-col gap-2.5">
            {social.map((provider) => (
              <button
                key={provider}
                type="button"
                onClick={() => socialSignIn(provider)}
                disabled={busy !== null}
                className={`relative flex items-center justify-center gap-2.5 rounded-lg p-3.5 text-center text-[15px] font-bold disabled:opacity-60 ${SOCIAL_BUTTON[provider].className}${
                  lastShown === provider ? " ring-2 ring-line-strong ring-offset-2 ring-offset-bg" : ""
                }`}
              >
                {provider === "google" ? <GoogleG /> : null}
                {SOCIAL_BUTTON[provider].label}
              </button>
            ))}
            <div className="flex items-center gap-3 t-sub text-text-3">
              <span className="h-px flex-1 bg-bg" />
              또는 이메일로
              <span className="h-px flex-1 bg-bg" />
            </div>
          </div>
        )}

        <form
          onSubmit={passwordSignIn}
          /* [961] 실패하면 폼이 좌우로 흔들린다(420ms).
             [1039] 예전엔 key 를 바꿔 다시 재생했는데, 그러면 입력 칸이 통째로 새로 만들어져 실패할 때마다
             초점이 사라지고 폰 자판이 닫혔다. 흔들림은 상태(shake)로 켜고 끝나면 끈다 — 칸은 그대로 남는다. */
          onAnimationEnd={() => setShake(false)}
          className={`rise-in-3 flex flex-col gap-2 ${shake ? "njn-shake" : ""}`}
        >
          {/* [961] 떠오르는 라벨(인터랙션 라이브러리 03) — placeholder 가 아니라 실제 <label>
              이라 접근 가능한 이름이 그대로 남고(항목 47), 입력이 시작되면 위로 올라간다. */}
          {/* [968 · 29] 키보드 힌트 — 이메일은 "다음"(Enter 로 비밀번호 칸 이동), 비밀번호는
              "완료"(제출). 힌트만 붙이면 Enter 가 폼을 바로 제출해 빈 비밀번호로 실패하므로
              이메일 칸의 Enter 는 다음 칸으로 포커스를 옮긴다. inputMode="email" 은
              @ 가 있는 자판. */}
          <div className="njn-field">
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder=" "
              autoComplete="email"
              inputMode="email"
              enterKeyHint="next"
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                document.getElementById("login-password")?.focus();
              }}
            />
            <label htmlFor="login-email">이메일</label>
          </div>
          <div className="njn-field relative">
            <input
              id="login-password"
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder=" "
              autoComplete="current-password"
              enterKeyHint="done"
              style={{ paddingRight: 64 }}
              /* [1040] Caps Lock — 누를 때·뗄 때 둘 다 본다(Caps Lock 키 자체를 누른 순간도 잡힌다) */
              onKeyDown={(e) => setCaps(capsLockOn(e))}
              onKeyUp={(e) => setCaps(capsLockOn(e))}
              onBlur={() => setCaps(false)}
            />
            <label htmlFor="login-password">비밀번호</label>
            {/* [1039] 비밀번호 표시 — 가입 화면에만 있던 토글(오타를 눈으로 확인) */}
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-pressed={showPw}
              aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 표시"}
              className="absolute right-1 top-1/2 inline-flex h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-lg px-2 t-sub font-bold text-text-3"
            >
              {showPw ? "숨김" : "표시"}
            </button>
          </div>
          <CapsLockNote on={caps} />
          {/* [1076] 자동 로그인 — 20px 체크(1074 규칙) · 줄 전체가 손끝 칸(min-h-10). [1230 · C9] 체크 색 파랑 → 잉크(채움 단추와 같은 색) */}
          <label className="flex min-h-10 cursor-pointer items-center gap-2 px-0.5 t-sub text-text-2">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
              className="h-[20px] w-[20px] shrink-0 accent-ink"
            />
            {/* 한 줄(폰 390px 포함) — 설명은 지금 상태의 사실 하나만 */}
            <span className="truncate">
              <b className="font-bold text-ink">자동 로그인</b> · {keep ? "30일 유지" : "브라우저를 닫을 때 로그아웃"}
            </span>
          </label>
          <ActionButton
            type="submit"
            /* [1040] 시도 한도 대기 중에는 제출을 막고 단추가 남은 시간을 말한다(눌러도 같은 답 — 한도만 더 쓴다) */
            state={busy === "password" ? "busy" : waitLeft > 0 ? "idle" : error ? "error" : "idle"}
            disabled={(busy !== null && busy !== "password") || waitLeft > 0}
            busyLabel="로그인 중"
            errorLabel="정보를 확인해 주세요"
            className="rounded-lg p-3 text-center t-body font-bold"
          >
            {waitLeft > 0 ? `${waitLabel(waitLeft)} 뒤 다시` : "이메일로 로그인"}
          </ActionButton>
          <div className="text-center">
            {/* [1039] 친 이메일을 찾기 화면이 이어받는다 · 글자뿐이던 링크에 40px 손끝 칸 */}
            <Link
              href={forgotHref}
              onClick={() => stashAuthEmail(email)}
              /* [1230 · C9] text-xs → 같은 크기 램프 t-sub */
              className="inline-flex min-h-10 items-center px-3 t-sub font-bold text-text-2"
            >
              비밀번호 찾기
            </Link>
          </div>
        </form>


        {/* [1076] 소유자 "회원가입이 잘 보이도록" — 작은 글자 링크("계정이 없다면 회원가입")였다 → 로그인 단추와 같은 폭의
            테두리 단추. 화면의 채움 파랑은 "이메일로 로그인" 하나 그대로.
            [970 · A-14] 가입 링크에 callbackUrl 을 넘긴다 — 구독·페이월에서 로그인 벽을 만나 가입으로 갈아탄 사람이
            가입 뒤 홈(/welcome → 노트)으로 떨어져 하던 일을 잃었다. SignupClient 가 이 값을 읽어 /welcome?next= 로 잇는다. */}
        <div className="rise-in-5 flex flex-col gap-1.5">
          {/* [1230 · C12] min-h-11(44px 의도)은 폰 간격 눈금 3px 에서 33px 였다 → 40px 로 고정된 min-h-10 */}
          <Link
            href={signupHref}
            className="btn-outline flex min-h-10 items-center justify-center rounded-lg px-3 text-center t-body font-bold no-underline"
          >
            회원가입
          </Link>
          <p className="text-center t-caption text-text-3">계정이 없다면 · 무료 가입</p>
        </div>
        {/* [970 · A-13] 동의 문구에 약관·방침 실링크 — 동의 대상 문서를 열 수 없었다 */}
        <p className="text-center t-sub leading-[1.6] text-text-3">
          로그인하면{" "}
          <Link href="/legal/terms" className="tap-line underline underline-offset-2">
            이용약관
          </Link>
          ·
          <Link href="/legal/privacy" className="tap-line underline underline-offset-2">
            개인정보처리방침
          </Link>
          에 동의하게 됩니다 · <span className="whitespace-nowrap">만 14세 이상</span>
        </p>
      </div>
    </main>
  );
}
