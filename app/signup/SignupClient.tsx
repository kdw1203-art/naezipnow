"use client";
/* [1026c · 폰 배율 1] 동의 체크박스 — 폰 간격 단위(3px)에서 h-5 가 15px 이었다. 20px 고정 + 40px 손끝 칸(span)으로 감싼다(옆 글자가 탭을 가져가지 않게). */

import { SIGNUP_FREE_DAYS } from "@/lib/billing/free-grant";
import { validateRequiredBasicInfo, type BasicField } from "@/lib/account/basic-info";
import { BasicInfoFields, EMPTY_DRAFT, basicFieldId, type BasicDraft } from "@/app/components/account/BasicInfoFields";
import { capsLockOn } from "@/lib/auth/auth-ux";
import { CapsLockNote } from "@/app/components/auth/CapsLockNote";
import { SignupSteps } from "@/app/components/auth/SignupSteps";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "@/app/components/IntentLink";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { trackPlatformEvent } from "@/lib/platform-events-client";
import { Icon } from "@/app/components/Icon";
import { stashSignupHandoff } from "@/lib/onboarding/signup-handoff";
import { markFreshSignup } from "@/lib/analytics/fresh-signup";
import { hasSession } from "@/lib/client/has-session";
import { useMoment } from "@/app/components/motion/moment-context";
import { safeInternalPath } from "@/lib/safe-path";
import type { SocialProvider } from "@/lib/auth/configured-social";
import { InAppBrowserNotice, useInAppBrowser } from "@/app/components/auth/InAppBrowserNotice";
import { markOncePerSession, useFirstInteraction } from "@/lib/client/human-gate";
import { browserFamily, deviceClass } from "@/lib/client/browser-family";
import { TurnstileWidget } from "@/app/components/TurnstileWidget";
import {
  NAME_MAX,
  PASSWORD_MIN,
  RESEND_COOLDOWN_SEC,
  emailProblem,
  emailTypoFix,
  mailboxFor,
  normalizeEmail,
  passwordProblem,
  scorePassword,
  stashAuthEmail,
  takeAuthEmail,
} from "@/lib/auth/signup-form";

/** [970 · A-14] 가입 뒤 목적지 — 온보딩(/welcome)을 거치되, 로그인 벽에서 넘어온
    callbackUrl 이 있으면 `?next=` 로 실어 온보딩 마지막 CTA 가 그리로 보낸다(WelcomeClient).
    내부 경로만(safeInternalPath), 홈이면 싣지 않는다. 마운트 후에만 읽는다(하이드레이션). */
function welcomeHrefFor(callbackUrl: string | null): string {
  const next = safeInternalPath(callbackUrl, "/");
  return next === "/" ? "/welcome" : `/welcome?next=${encodeURIComponent(next)}`;
}

const SOCIAL_BUTTON: Record<SocialProvider, { label: string; className: string }> = {
  /* 카카오 브랜드 가이드 — 배경 #FEE500 · 라벨 #191919 고정 */
  kakao: {
    label: "카카오로 가입",
    className: "bg-[#fee500] text-[#191919] shadow-[0_6px_16px_rgba(254,229,0,.3)]",
  },
  toss: {
    label: "토스로 가입",
    className: "bg-[#3182f6] text-white shadow-[0_6px_16px_rgba(49,130,246,.35)]",
  },
  google: {
    label: "Google로 가입",
    className: "border border-line bg-surface text-text-1",
  },
};

/* [개선 #9, 2026-08-22] 목표·관심지역 선택을 가입에서 **제거**했다.
   30일 실측: 진입 44명 → 목표 클릭 1명 → 완료 3명. 한 화면에 목표 3택 +
   지역 검색 + 계정 폼 + 동의 3종을 다 요구하던 것이 이탈 지점이었다.
   목표·지역은 가입 직후 온보딩(/welcome)이 **원래부터 다시 수집**하므로
   여기서 물을 이유가 없었다(중복 질문). 가입은 계정 최소한만 남긴다. */

type RegisterResponse = {
  error?: string;
  field?: string;
  detail?: string;
  code?: string;
  message?: string;
  emailConfirmationRequired?: boolean;
  resent?: boolean;
  user?: { id: string | number; email: string; name: string };
};

export function SignupClient({
  social: socialAll,
  captchaSiteKey = null,
  intro = null,
}: {
  social: SocialProvider[];
  /** [1222 · 28] 서비스 한 줄 + 예시 노트(서버 컴포넌트 AuthServiceLine — page.tsx 가 그려 넘긴다) */
  intro?: ReactNode;
  /** [1080] Turnstile 사이트 키 — 서버(page.tsx)가 런타임 환경에서 읽어 넘긴다(빌드 시 박히는 NEXT_PUBLIC 치환에 기대지 않는다). 없으면 캡차 없음 */
  captchaSiteKey?: string | null;
}) {
  /* [1053] 앱 안 브라우저에서는 구글 단추 대신 "기본 브라우저로 열기" — 로그인 화면과 같은 규칙 */
  const inApp = useInAppBrowser();
  const social = inApp ? socialAll.filter((p) => p !== "google") : socialAll;
  const googleBlocked = inApp !== null && socialAll.includes("google");
  const router = useRouter();
  const { showMoment } = useMoment();
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  /* [1138] 기본 정보(필수) — 생년월일 · 주소 · 휴대전화 · 직업 · 보유 주택 · 이용 목적 */
  /* [1142] 가입 폼 두 걸음 — 1 계정 · 2 기본 정보 · 동의 */
  const [formStep, setFormStep] = useState<1 | 2>(1);
  const [basic, setBasic] = useState<BasicDraft>(EMPTY_DRAFT);
  const [basicErr, setBasicErr] = useState<Partial<Record<BasicField, string>>>({});
  const setBasicField = (f: BasicField, v: string) => {
    setBasic((b) => ({ ...b, [f]: v }));
    if (basicErr[f]) setBasicErr((e) => ({ ...e, [f]: undefined }));
  };
  /* [개선 #9] 비밀번호 확인칸 제거 — 표시 토글로 오타를 눈으로 확인한다
     (칸 하나가 줄고, 모바일에서 두 번 입력하는 마찰이 사라진다). */
  const [showPw, setShowPw] = useState(false);
  /* [1039] 필수 동의 한 칸(약관·방침·만 14세) — 그 위에 "전체 동의"(선택 2개 포함)를 둔다 */
  const [agree, setAgree] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [agreeLocation, setAgreeLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [caps, setCaps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* [1039] 칸마다 오류 — 제출 때 한꺼번에 세우고, 고치면 그 칸만 지운다. 칸을 떠났을 때(touched)도 그 칸만 본다 */
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string; consent?: string }>({});
  const [touched, setTouched] = useState<{ email?: boolean }>({});
  /* [1039] 이미 가입된 이메일 — 문장 대신 다음 행동 두 개(로그인 · 비밀번호 찾기) */
  const [dupEmail, setDupEmail] = useState<string | null>(null);
  /* [1039] 자동 입력 봇 덫 — 사람 눈에 안 보이는 칸. 채워져 오면 서버가 거절한다 */
  const [hp, setHp] = useState("");
  /* [1080] Turnstile — 사이트 키가 있을 때만 위젯을 그리고 토큰을 가입 요청에 싣는다 */
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  /* [1039] 인증 메일 안내 화면 — 예전 "done" 분기("가입이 완료됐어요")는 도달할 수 없는 코드였다(자동 로그인 뒤 /welcome 으로 떠난다) */
  const [done, setDone] = useState(false);
  const [confirmHint, setConfirmHint] = useState<string | null>(null);
  const [resendWait, setResendWait] = useState(0);
  const doneTitleRef = useRef<HTMLHeadingElement | null>(null);
  /* [970 · A-14] 가입 뒤 목적지(/welcome 또는 /welcome?next=…) — 서버 렌더는 /welcome */
  const [welcomeHref, setWelcomeHref] = useState("/welcome");
  /* 로그인으로 되돌아가는 링크(뒤로·이미 계정이 있나요)도 같은 callbackUrl 을 유지한다 */
  const [loginHref, setLoginHref] = useState("/login");
  useEffect(() => {
    try {
      const cb = new URLSearchParams(window.location.search).get("callbackUrl");
      setWelcomeHref(welcomeHrefFor(cb));
      const safe = safeInternalPath(cb, "/");
      if (safe !== "/") setLoginHref(`/login?callbackUrl=${encodeURIComponent(safe)}`);
      /* [1039] 로그인 화면 "이 이메일로 가입하기"가 넘긴 주소 — 탭 저장소로 받는다(주소에 싣지 않는다) */
      const carried = takeAuthEmail();
      if (carried) setEmail(carried);
    } catch {
      /* 주소 파싱 실패 — 기본 /welcome · /login */
    }
  }, []);

  /* #44 가입 퍼널 계측 — /api/platform/event 로 fire-and-forget POST (실패해도 UI 무영향).
     step_1: 가입 화면에서 처음 움직임(1027 — 예전: 페이지 진입) · step_2: 목표 선택 · step_3: 기본정보/관심지역 첫 선택 ·
     step_4: 계정 폼 제출 시도 · signup_complete: 가입 성공. 스텝당 1회만 전송. */
  const firedSteps = useRef<Set<string>>(new Set());
  const trackStep = useCallback(
    (eventName: string, metadata?: Record<string, unknown>) => {
      if (firedSteps.current.has(eventName)) return;
      firedSteps.current.add(eventName);
      trackPlatformEvent({
        eventName,
        source: "signup",
        campaign: "funnel",
        metadata: { funnel: "signup", ...metadata },
      });
    },
    [],
  );

  /* [945 #11] 소프트 가입 프롬프트 수락 귀속 — SoftSignupProvider 가 남긴 키.
     "soft:watchlist_add" 형식. 가입 완료 시 register 의 source/campaign 으로
     보내져, 클릭 수가 아니라 **가입 완료 수**로 프롬프트 효과를 잰다. */
  const signupViaRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      signupViaRef.current = window.sessionStorage.getItem("nz_signup_via");
    } catch {
      signupViaRef.current = null;
    }
  }, []);
  /* [1027 · 제안 29] "가입 1단계"는 화면이 열릴 때가 아니라 **사람이 처음 움직인 뒤**, 세션당 한 번만 찍는다.
     운영 실측(2026-09-11~10-01): 451건이 찍혔는데 실제 가입은 2명 — 전부 신원 없는 PC 접속이었고
     화면만 열고 떠났다(상태 점검·화면 캡처로 보인다). 브라우저 계열·기기를 같이 남겨 다음에는 무엇이 찍었는지 보이게 한다.
     뒤 단계(step_4 · signup_complete)는 폼 제출에서 찍히므로 그대로다. */
  const moved = useFirstInteraction();
  useEffect(() => {
    if (!moved) return;
    if (!markOncePerSession("nz_evt_signup_step_1")) return;
    trackStep("signup_step_1", {
      ...(signupViaRef.current ? { via: signupViaRef.current } : {}),
      browser: browserFamily(navigator.userAgent),
      device: deviceClass(navigator.userAgent),
    });
  }, [moved, trackStep]);

  /* 관심 지역·목표·인구통계는 전부 온보딩(/welcome)이 수집한다(개선 #9). */
  useEffect(() => {
    stashSignupHandoff({ regions: [], profile: {}, purpose: null });
  }, []);

  const pw = scorePassword(password);
  const typoFix = emailTypoFix(email);
  const allAgreed = agree && agreeMarketing && agreeLocation;
  /* 칸을 떠난 뒤에만 그 칸 오류를 보인다(치는 중에는 조용히) — 제출 오류가 있으면 그것이 먼저 */
  const emailErr = fieldErr.email ?? (touched.email && email ? emailProblem(email) ?? undefined : undefined);
  /* 비밀번호는 치는 동안 강도 줄("5/8자")이 같은 말을 하므로, 오류 줄은 제출했을 때만 세운다(같은 말 두 줄 금지) */
  const passwordErr = fieldErr.password;

  /* 인증 메일 안내 화면으로 바뀌면 제목으로 초점 — 화면 낭독기가 바뀐 화면을 읽는다 */
  useEffect(() => {
    if (done) doneTitleRef.current?.focus();
  }, [done]);
  /* [1086 · A9] 인증 메일 링크는 새 탭에서 열리고 그 탭이 자동 로그인한다(1053) — 이 탭은 "메일을 보냈어요"에 멈춰 있었다.
     이 화면으로 돌아오면(탭 전환 · 창 초점) 세션을 한 번 보고, 로그인돼 있으면 같은 다음 단계(/welcome[?next])로 잇는다.
     비밀번호를 다시 쓰지 않는다(입력값 재사용 없음) — 세션 쿠키는 같은 브라우저의 탭이 함께 쓴다 */
  useEffect(() => {
    if (!done) return;
    let gone = false;
    const check = () => {
      if (gone || document.visibilityState !== "visible") return;
      void hasSession().then((ok) => {
        if (!ok || gone) return;
        gone = true;
        trackStep("signup_confirm_return", {});
        router.replace(welcomeHref);
      });
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [done, welcomeHref, router, trackStep]);
  /* 재발송 대기 — 1초씩 줄인다 */
  useEffect(() => {
    if (resendWait <= 0) return;
    const t = window.setTimeout(() => setResendWait((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendWait]);

  async function socialSignIn(provider: SocialProvider) {
    setError(null);
    setDupEmail(null);
    setSocialBusy(provider);
    stashSignupHandoff({ regions: [], profile: {}, purpose: null });
    trackStep("signup_step_4", { method: provider });
    /* [1086 · A8] 가입 화면에서 소셜을 고른 순간 — /welcome 의 가입 전환 집계가 이 표식이 있을 때만 센다 */
    markFreshSignup(provider);
    // 토스는 자체 리다이렉트 시작점 — 인가 후 /auth/toss/callback 이 세션을 만든다.
    // [970 · A-14] 목적지는 welcomeHref(/welcome 또는 /welcome?next=…)
    if (provider === "toss") {
      window.location.href = `/api/auth/toss/start?callbackUrl=${encodeURIComponent(welcomeHref)}`;
      return;
    }
    try {
      await signIn(provider, { callbackUrl: welcomeHref });
    } catch {
      setError("소셜 가입 실패 · 잠시 후 다시");
      setSocialBusy(null);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDupEmail(null);
    /* [1142] 첫 걸음 — 계정 칸만 검사하고 다음 걸음을 연다(서버 요청 없음) */
    if (formStep === 1) {
      const e1 = { email: emailProblem(email) ?? undefined, password: passwordProblem(password) ?? undefined };
      setFieldErr(e1);
      if (e1.email || e1.password) {
        document.getElementById(e1.email ? "signup-email" : "signup-password")?.focus();
        return;
      }
      /* [1147] 계정 칸을 넘어 기본 정보 걸음에 닿음 — 필수 칸을 늘린 뒤 어디서 그만두는지 재려는 표식(세션당 한 번) */
      trackStep("signup_step_2_basic");
      setFormStep(2);
      window.requestAnimationFrame(() => document.getElementById(basicFieldId("signup-basic", "birth"))?.focus());
      return;
    }
    trackStep("signup_step_4");
    const normalizedEmail = normalizeEmail(email);
    /* [1039] 세 칸을 한 번에 검사해 칸마다 표시하고, 첫 오류 칸으로 초점을 옮긴다(예전: 오류 한 줄 · 초점 그대로) */
    const errs = {
      email: emailProblem(email) ?? undefined,
      password: passwordProblem(password) ?? undefined,
      consent: agree ? undefined : "필수 동의 필요",
    };
    setFieldErr(errs);
    /* [1138] 기본 정보 — 첫 문제 칸 하나만 표시(위에서부터 차례로 고치게) */
    const bv = validateRequiredBasicInfo(basic);
    setBasicErr(bv.ok ? {} : { [bv.field]: bv.error });
    const firstBad = errs.email
      ? "signup-email"
      : errs.password
        ? "signup-password"
        : !bv.ok
          ? basicFieldId("signup-basic", bv.field)
          : errs.consent
            ? "signup-agree"
            : null;
    if (firstBad) {
      /* 계정 칸 문제면 첫 걸음으로 돌아가 그 칸을 보인다 */
      if (errs.email || errs.password) setFormStep(1);
      window.requestAnimationFrame(() => document.getElementById(firstBad)?.focus());
      return;
    }
    if (captchaSiteKey && !captchaToken) {
      setError("보안 확인 필요 · 아래 확인 칸을 완료한 뒤 다시");
      return;
    }
    setBusy(true);
    try {
      // 구 회원가입 API 스펙(/api/auth/register)에 맞춘 전송 필드
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          name: name.trim().slice(0, NAME_MAX),
          /* [1138] 여섯 칸 모두(서버가 다시 검사) */
          basic,
          source: signupViaRef.current ? "soft_signup" : "onboarding_signup",
          campaign: signupViaRef.current?.replace(/^soft:/, "") || "default",
          /* [1039] 인증 메일 링크를 누른 뒤에도 목적지(/welcome[?next])를 잃지 않게 서버로 보낸다 */
          next: welcomeHref,
          website: hp,
          ...(captchaToken ? { captchaToken } : {}),
          consent: {
            terms: true,
            privacy: true,
            age: true,
            marketing: agreeMarketing,
            location: agreeLocation,
          },
        }),
      });
      const raw = await res.text();
      let data: RegisterResponse;
      try {
        data = (raw ? JSON.parse(raw) : {}) as RegisterResponse;
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 409 || data.code === "already_registered") {
          setDupEmail(normalizedEmail);
          setFormStep(1);
          return;
        }
        /* [1039] 서버 원문(영문 DB·인증 메시지)은 화면에 붙이지 않는다 — 한글로 풀어 준 설명만 */
        const detail = data.detail && /[가-힣]/.test(data.detail) ? ` · ${data.detail}` : "";
        setError(`${data.error ?? "가입 실패 · 잠시 후 다시"}${detail}`);
        /* [1138] 서버가 기본 정보 칸을 짚으면 그 칸에도 표시 */
        const bf = typeof data.field === "string" && data.field.startsWith("basic-") ? (data.field.slice(6) as BasicField) : null;
        if (bf) {
          setBasicErr({ [bf]: data.error ?? "확인 필요" });
          document.getElementById(basicFieldId("signup-basic", bf))?.focus();
        }
        /* [1080] 토큰은 한 번만 쓴다 — 실패했으면 위젯을 새로 그려 새 토큰을 받는다 */
        if (captchaSiteKey) {
          setCaptchaToken(null);
          setCaptchaKey((k) => k + 1);
        }
        return;
      }
      /* [1039] 재발송(이미 만든 미인증 계정)은 새 가입이 아니다 — 완료로 세지 않는다 */
      if (!data.resent) {
        trackStep("signup_complete", {
          emailConfirmationRequired: Boolean(data.emailConfirmationRequired),
          ...(signupViaRef.current ? { via: signupViaRef.current } : {}),
        });
      }
      /* 귀속 소진 — 같은 탭의 다음 가입 시도에 새 프롬프트 없이 딸려가지 않게 */
      try {
        window.sessionStorage.removeItem("nz_signup_via");
      } catch {
        /* ignore */
      }
      if (data.emailConfirmationRequired) {
        setConfirmHint(data.resent ? "인증 메일 다시 보냄 · 새 링크 확인" : null);
        setResendWait(RESEND_COOLDOWN_SEC);
        setDone(true);
        return;
      }
      // 가입 직후 자동 로그인 → /welcome 온보딩으로 이동
      /* [965] 자동 로그인 결과를 본다. 예전엔 결과를 버리고 "가입이 끝났어요" 를
         띄운 뒤 /welcome 으로 보냈는데, 로그인이 안 됐으면 /welcome 이 곧장
         /login 으로 튕겨 축하 장면 뒤에 로그인 화면이 나오는 모순이 됐다.
         가입 자체는 성공했으니 로그인 화면으로 보내되 이유를 붙인다. */
      let signedIn = false;
      try {
        const res = await signIn("password", {
          email: normalizedEmail,
          password,
          redirect: false,
          callbackUrl: welcomeHref,
        });
        signedIn = Boolean(res?.ok) && !res?.error;
      } catch {
        signedIn = false;
      }
      /* [1086 · A8] 가입 완료(메일 인증이 필요 없는 설정) — 자동 로그인 성공 여부와 무관하게 이 브라우저가 방금 가입했다 */
      markFreshSignup("password");
      if (!signedIn) {
        /* [970 · A-14] 로그인 화면을 거쳐도 목적지(welcomeHref)는 유지 */
        stashAuthEmail(normalizedEmail);
        router.replace(`/login?callbackUrl=${encodeURIComponent(welcomeHref)}&notice=signup_done`);
        return;
      }
      showMoment({
        title: "가입이 끝났어요",
        subtitle: "관심 지역에 맞춰 첫 화면을 준비할게요",
        kind: "celebrate",
      });
      router.replace(welcomeHref);
      router.refresh();
    } catch {
      setError("네트워크 오류 · 잠시 후 다시");
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirm() {
    if (resendBusy || resendWait > 0) return;
    setResendBusy(true);
    setConfirmHint(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizeEmail(email), resendConfirmation: true, next: welcomeHref }),
      });
      const data = (await res.json().catch(() => ({}))) as RegisterResponse;
      if (!res.ok) {
        setConfirmHint(data.error ?? "재발송 실패 · 잠시 후 다시");
        return;
      }
      setConfirmHint("인증 메일 다시 보냄 · 새 링크 확인");
      setResendWait(RESEND_COOLDOWN_SEC);
    } catch {
      setConfirmHint("네트워크 오류 · 잠시 후 다시");
    } finally {
      setResendBusy(false);
    }
  }

  if (done) {
    const sentTo = normalizeEmail(email);
    const mailbox = mailboxFor(sentTo);
    const loginAfter = `/login?callbackUrl=${encodeURIComponent(welcomeHref)}`;
    return (
      <main
        id="main-content"
        /* [968 · 31] 100vh → dvh: iOS 주소창이 보일 때 세로 가운데 정렬이 아래로 밀렸다 */
        className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-4 px-7 pb-8"
        style={{ paddingTop: "max(20px, env(safe-area-inset-top, 0px))" }}
      >
        <SignupSteps current={1} className="rise-in" />
        <div className="rise-in card flex flex-col items-center gap-3 rounded-3xl p-7 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-[21px]">
            <Icon name="✉" size={24} />
          </span>
          <h1 ref={doneTitleRef} tabIndex={-1} className="t-title font-bold text-ink outline-none">
            인증 메일을 보냈어요
          </h1>
          {/* [1039] 다음에 할 일 세 칸 — 문장 두 줄 대신 순서(메일 열기 → 링크 누르기 → 로그인) */}
          <p className="break-all t-body font-bold text-ink">{sentTo}</p>
          {/* [1040] 번호 동그라미 3개 → 한 줄. 위의 가입 3단계 띠와 "1·2·3"이 두 벌이 되지 않게 */}
          <p className="t-caption text-text-3">메일함 열기 › 인증 링크 누르기 › 로그인</p>
          {/* [1086 · A9] 같은 브라우저에서 인증하면 이 화면도 이어서 간다(위 effect) */}
          <p className="t-caption text-text-3">이 브라우저에서 인증하면 이 화면도 다음 단계로 이동</p>
          <p aria-live="polite" className="min-h-[18px] t-sub font-bold text-primary">
            {confirmHint}
          </p>
          {/* 주요 행동 하나 — 아는 메일이면 메일함, 아니면 로그인 */}
          <Link
            href={mailbox ? mailbox.href : loginAfter}
            {...(mailbox ? { target: "_blank", rel: "noreferrer" } : {})}
            onClick={() => {
              if (!mailbox) stashAuthEmail(sentTo);
            }}
            className="btn-primary btn-cta w-full rounded-2xl p-[15px] text-center text-[15px]"
          >
            {mailbox ? `${mailbox.label} 열기` : "로그인하러 가기"}
          </Link>
          {mailbox && (
            <Link
              href={loginAfter}
              onClick={() => stashAuthEmail(sentTo)}
              className="w-full rounded-2xl border border-line bg-surface p-[15px] text-center t-section font-bold text-ink no-underline"
            >
              인증 뒤 로그인하러 가기
            </Link>
          )}
          <button
            type="button"
            disabled={resendBusy || resendWait > 0}
            onClick={resendConfirm}
            className="inline-flex min-h-10 items-center px-3 t-body font-bold text-primary disabled:text-text-3"
          >
            {resendBusy ? "보내는 중…" : resendWait > 0 ? `인증 메일 다시 보내기 · ${resendWait}초` : "인증 메일 다시 보내기"}
          </button>
          <p className="t-caption text-text-3">스팸함 확인 · 메일이 오기까지 1~2분</p>
          <div className="flex flex-wrap items-center justify-center gap-x-2">
            <button
              type="button"
              className="inline-flex min-h-10 items-center px-2 t-sub font-bold text-text-2"
              onClick={() => {
                setDone(false);
                setConfirmHint(null);
                setError(null);
              }}
            >
              이메일 고치기
            </button>
            <Link href="/" className="inline-flex min-h-10 items-center px-2 t-sub text-text-3">
              홈으로
            </Link>
          </div>
        </div>
      </main>
    );
  }

  /* [1230 · C10] 동의 줄 text-xs → 같은 크기 램프 t-sub · 체크 색 원시 색값(남색 hex) → 잉크 토큰 */
  const consentRow = "-mx-2.5 flex min-h-[40px] items-center gap-3 rounded-lg px-2.5 py-1 t-sub text-text-2";
  const consentBox = "h-[20px] w-[20px] shrink-0 accent-ink";
  const consentHit = "-ml-[10px] -mr-[4px] grid h-[40px] w-[40px] shrink-0 place-items-center";

  return (
    <main
      id="main-content"
      /* [968 · 31] 100vh → dvh (위 완료 화면과 같은 이유) */
      className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col gap-4 px-7 pb-8"
      style={{ paddingTop: "max(20px, env(safe-area-inset-top, 0px))" }}
    >
      <div className="flex items-center justify-between">
        {/* [1039] 뒤로 · 건너뛰기 — 글자만 있던 조작에 40px 손끝 칸 */}
        <Link href={loginHref} className="-ml-3 inline-flex h-10 w-10 items-center justify-center text-[15px] text-text-1" aria-label="뒤로">
          ‹
        </Link>
        {/* [1077] "건너뛰기"(앱 온보딩 말) → 로그인 화면과 같은 닫기 ✕ — 가입 화면에서 건너뛸 단계는 없다 */}
        <Link href="/" className="-mr-[12px] inline-flex h-10 w-10 items-center justify-center text-[15px] text-text-3" aria-label="닫기">
          ✕
        </Link>
      </div>

      {/* [1015 · 규칙 D] 마케팅 제목("30초면 시작할 수 있어요")·"만들어 드려요" 부제 → 명사 제목 + 사실 한 줄 */}
      {/* [1028 · 제안 5] 부제("가입 후 관심 지역·목표 선택 화면으로 이어집니다")를 지웠다 — 다음 화면 설명은 다음 화면이 한다 */}
      <h1 className="rise-in t-title font-bold leading-[1.35] text-ink">
        회원가입
      </h1>
      {/* [1167] 가입 혜택 한 줄 — 결제가 일어나지 않는다는 사실까지 */}
      <p className="rise-in m-0 mt-1 t-sub font-bold text-primary">
        가입 시 프로 요금제 {SIGNUP_FREE_DAYS}일 무료 · 자동 결제 없음
      </p>
      {/* [1222 · 28] 밖에서 바로 들어온 사람에게 — 여기가 무엇인지 한 줄 + 예시 노트 */}
      {intro ? <div className="rise-in -mt-2">{intro}</div> : null}
      {/* [1040] 가입 3단계 — 계정 → 메일 인증 → 관심 지역. 머리의 채움 막대(칸을 채운 비율)를 대신한다:
          "이 화면 다음에 무엇이 남았나"를 인증 메일 안내·환영 화면과 같은 띠로 잇는다 */}
      <SignupSteps current={0} className="rise-in" />
      {/* [1122 · 가입 화면] 가입하면 생기는 것 — 사실 세 칸(무료 요금제 한도 그대로 · 권유 문장 없음). 토스 · 카카오 가입 첫 화면의 "받는 것 요약" 꼴 */}
      <ul className="rise-in m-0 grid list-none grid-cols-3 gap-1.5 p-0" aria-label="무료 가입으로 쓰는 것">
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

      {googleBlocked && inApp && (
        <div className="rise-in-2">
          <InAppBrowserNotice kind={inApp} flow="signup" />
        </div>
      )}
      {social.length > 0 && (
        <div className="rise-in-2 flex flex-col gap-2.5">
          {social.map((provider) => (
            <button
              key={provider}
              type="button"
              onClick={() => socialSignIn(provider)}
              disabled={busy || socialBusy !== null}
              className={`rounded-lg p-3.5 text-center text-[15px] font-bold disabled:opacity-60 ${SOCIAL_BUTTON[provider].className}`}
            >
              {socialBusy === provider ? "연결 중…" : SOCIAL_BUTTON[provider].label}
            </button>
          ))}
          {/* [1039] 소셜 가입에도 동의 대상을 밝힌다 — 로그인 화면과 같은 한 줄(예전: 체크 없이 통과 · 문구 없음) */}
          <p className="text-center t-sub leading-[1.6] text-text-3">
            소셜 가입 시{" "}
            <Link href="/legal/terms" target="_blank" rel="noreferrer" className="tap-line underline underline-offset-2">
              이용약관
            </Link>
            ·
            <Link href="/legal/privacy" target="_blank" rel="noreferrer" className="tap-line underline underline-offset-2">
              개인정보처리방침
            </Link>{" "}
            동의 · <span className="whitespace-nowrap">만 14세 이상</span>
          </p>
          <div className="flex items-center gap-3 t-sub text-text-3">
            <span className="h-px flex-1 bg-bg" />
            또는 이메일로 가입
            <span className="h-px flex-1 bg-bg" />
          </div>
        </div>
      )}

      {/* [개선 #9] 목표 3택·관심지역 검색 블록 제거 — /welcome 온보딩이 수집한다.
          실측에서 이 두 블록 앞에서 거의 전원이 이탈했다(30일 44→1). */}
      {/* [1028 · 제안 5] 폼 머리 "계정 만들기 · 이메일로 가입"을 뺐다 — 바로 위 구분선이 "또는 이메일로 가입"이라 같은 말이 겹쳤다
          (소셜 수단이 없으면 제목 "회원가입" 아래 바로 폼) */}
      {/* [1039] noValidate — 브라우저 말풍선과 화면 오류가 섞이지 않게 검증은 화면이 한다(칸마다 표시 · 첫 오류 칸으로 초점) */}
      <form onSubmit={onSubmit} noValidate className="rise-in-5 flex flex-col gap-2">
        {/* [1039] 떠오르는 라벨(.njn-field · 로그인과 같은 꼴) — placeholder 를 이름표로 쓰던 것을 실제 보이는 <label> 로.
            [968 · 29] 키보드 힌트 — 이름·이메일은 "다음"(Enter 로 다음 칸), 비밀번호는 "완료". */}
        {/* [1142 · 가입 두 걸음] 계정(이름 · 이메일 · 비밀번호) → 기본 정보 · 동의. 필수 칸이 9개로 늘어 한 화면에 다 세우면 길다(991 의 이탈 교훈).
            같은 폼 · 같은 단추 — 첫 걸음에서는 계정 칸만 검사하고 다음 걸음을 연다. 숨긴 걸음도 DOM 에 남아 입력값을 잃지 않는다 */}
        {/* [1230 · C10] 폼 걸음 "1 / 2 · 계정" 이 바로 위 가입 단계 띠(1 계정 · 2 메일 인증 · 3 관심 지역)와 다른 수를 셌다(2단계? 3단계?) →
            첫 걸음은 띠가 말하므로 줄을 비우고, 둘째 걸음에서만 숫자 없이 "기본 정보 · 동의" 한 줄(읽기 프로그램 알림은 그대로) */}
        <p className="m-0 t-caption font-bold text-text-3 empty:hidden" aria-live="polite">
          {formStep === 1 ? "" : "기본 정보 · 동의"}
        </p>
        <div className={formStep === 1 ? "flex flex-col gap-2" : "hidden"}>
        <div className="njn-field">
          <input
            id="signup-name"
            name="name"
            type="text"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder=" "
            autoComplete="name"
            enterKeyHint="next"
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              document.getElementById("signup-email")?.focus();
            }}
          />
          <label htmlFor="signup-name">이름 (선택)</label>
        </div>
        <div className="njn-field">
          <input
            id="signup-email"
            name="email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErr.email) setFieldErr((f) => ({ ...f, email: undefined }));
              if (dupEmail) setDupEmail(null);
            }}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            placeholder=" "
            autoComplete="email"
            inputMode="email"
            enterKeyHint="next"
            aria-required="true"
            aria-invalid={emailErr ? true : undefined}
            aria-describedby={emailErr ? "signup-email-err" : undefined}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              document.getElementById("signup-password")?.focus();
            }}
          />
          <label htmlFor="signup-email">이메일</label>
        </div>
        {emailErr && (
          <p id="signup-email-err" className="-mt-1 px-1 t-caption font-bold text-danger">
            {emailErr}
          </p>
        )}
        {/* [1039] 흔한 도메인 오타(gmial.com · naver.con …) — 한 번 눌러 고친다(인증 메일이 닿지 않는 가입을 막는다) */}
        {typoFix && !emailErr && (
          <button
            type="button"
            onClick={() => setEmail(typoFix)}
            className="-mt-1 inline-flex min-h-10 items-center self-start px-1 t-sub font-bold text-primary"
          >
            {typoFix} 로 고치기
          </button>
        )}
        <div className="njn-field relative">
          <input
            id="signup-password"
            name="password"
            type={showPw ? "text" : "password"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErr.password) setFieldErr((f) => ({ ...f, password: undefined }));
            }}
            placeholder=" "
            autoComplete="new-password"
            enterKeyHint="done"
            aria-required="true"
            aria-invalid={passwordErr ? true : undefined}
            aria-describedby={passwordErr ? "signup-password-err" : "signup-password-meter"}
            style={{ paddingRight: 64 }}
            /* [1040] Caps Lock 표시 */
            onKeyDown={(e) => setCaps(capsLockOn(e))}
            onKeyUp={(e) => setCaps(capsLockOn(e))}
            onBlur={() => setCaps(false)}
          />
          <label htmlFor="signup-password">비밀번호 ({PASSWORD_MIN}자 이상)</label>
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
        {/* [1039] 비밀번호 강도 — 서버가 거절(유출·흔한 비밀번호)하기 전에 화면에서 먼저 보인다. 막대 4칸 + 낱말 */}
        {password.length > 0 && !passwordErr && (
          <div id="signup-password-meter" className="-mt-1 flex items-center gap-2 px-1">
            <span className="flex flex-1 gap-1" aria-hidden="true">
              {[1, 2, 3, 4].map((k) => (
                <i
                  key={k}
                  className={`h-1 flex-1 rounded-sm ${
                    k <= pw.score ? (pw.score <= 1 ? "bg-danger" : pw.score === 2 ? "bg-warning" : "bg-success") : "bg-line"
                  }`}
                />
              ))}
            </span>
            <span className={`t-caption font-bold ${pw.score <= 1 ? "text-danger" : pw.score === 2 ? "text-warning" : "text-success"}`}>
              {password.length < PASSWORD_MIN ? `${password.length}/${PASSWORD_MIN}자` : pw.hint}
            </span>
          </div>
        )}
        {passwordErr && (
          <p id="signup-password-err" className="-mt-1 px-1 t-caption font-bold text-danger">
            {passwordErr}
          </p>
        )}
        <CapsLockNote on={caps} />
        </div>
        <div className={formStep === 2 ? "flex flex-col gap-2" : "hidden"}>
        {/* [1138 · 기본 정보(필수)] 소유자 2026-11-11 — 접지 않고 펼쳐 둔다(필수 칸을 접어 두면 못 보고 지나친다) */}
        <fieldset className="m-0 mt-1 flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-surface px-3.5 pb-3 pt-2">
          <legend className="px-1 t-sub font-bold text-text-1">기본 정보</legend>
          <BasicInfoFields prefix="signup-basic" value={basic} onChange={setBasicField} errors={basicErr} />
        </fieldset>

        {/* [1039] 봇 덫 — 화면 밖 · 탭 순서 밖 · 낭독기 밖. 사람은 채울 수 없다 */}
        <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
        </div>

        {/* [1039] 전체 동의 — 세 칸을 한 번에(선택 2개 포함임을 같은 줄에 적는다). 아래 칸은 따로도 고를 수 있다 */}
        <div className={`mt-1 rounded-lg border px-3 py-1 ${fieldErr.consent ? "border-danger" : "border-line"}`}>
          <label className={`${consentRow} font-bold text-ink`}>
            <span className={consentHit}>
              <input
                type="checkbox"
                checked={allAgreed}
                onChange={(e) => {
                  setAgree(e.target.checked);
                  setAgreeMarketing(e.target.checked);
                  setAgreeLocation(e.target.checked);
                  if (e.target.checked && fieldErr.consent) setFieldErr((f) => ({ ...f, consent: undefined }));
                }}
                className={consentBox}
              />
            </span>
            <span>
              전체 동의 <span className="font-medium text-text-3">· 선택 2개 포함</span>
            </span>
          </label>
          <div className="border-t border-divider" />
          {/* [991] 동의 행 = 탭 대상. 체크박스 16px 만 목표였는데(989 게이트 지적) 행 전체를
              40px 높이 + 좌우 10px 여백으로 키운다 — label 이 토글하므로 행 어디를 눌러도 된다. */}
          <label className={consentRow}>
            <span className={consentHit}>
              <input
                id="signup-agree"
                type="checkbox"
                checked={agree}
                onChange={(e) => {
                  setAgree(e.target.checked);
                  if (e.target.checked && fieldErr.consent) setFieldErr((f) => ({ ...f, consent: undefined }));
                }}
                aria-required="true"
                aria-invalid={fieldErr.consent ? true : undefined}
                aria-describedby={fieldErr.consent ? "signup-consent-err" : undefined}
                className={consentBox}
              />
            </span>
            {/* [970 · A-13] 동의 대상 문서를 그 자리에서 열 수 있게 — 링크 없는 동의는 형식뿐이다.
                <label> 안의 <a> 는 HTML 활성화 규칙상 체크박스를 토글하지 않는다(대화형 자손).
                새 탭으로 열어 작성 중인 폼을 잃지 않게 한다. */}
            <span>
              <b className="text-ink">(필수)</b>{" "}
              <Link href="/legal/terms" target="_blank" rel="noreferrer" className="tap-line underline underline-offset-2">
                이용약관
              </Link>
              ·
              <Link href="/legal/privacy" target="_blank" rel="noreferrer" className="tap-line underline underline-offset-2">
                개인정보처리방침
              </Link>{" "}
              동의 · <span className="whitespace-nowrap">만 14세 이상</span>
            </span>
          </label>
          <label className={consentRow}>
            <span className={consentHit}>
              <input type="checkbox" checked={agreeMarketing} onChange={(e) => setAgreeMarketing(e.target.checked)} className={consentBox} />
            </span>
            <span>(선택) 혜택·소식 이메일 수신 · 설정에서 언제든 철회</span>
          </label>
          <label className={consentRow}>
            <span className={consentHit}>
              <input type="checkbox" checked={agreeLocation} onChange={(e) => setAgreeLocation(e.target.checked)} className={consentBox} />
            </span>
            <span>(선택) 위치정보 이용(주변 단지·지도 편의) · 설정에서 언제든 철회</span>
          </label>
        </div>
        {fieldErr.consent && (
          <p id="signup-consent-err" className="-mt-1 px-1 t-caption font-bold text-danger">
            필수 동의 필요 · 이용약관 · 개인정보처리방침 · 만 14세 이상
          </p>
        )}

        </div>

        {/* [1039] 이미 가입된 이메일 — 다음 행동 두 개를 바로 잇는다(예전: 서로 어긋나는 안내 한 문장 · 링크 없음) */}
        {dupEmail && (
          <div role="alert" className="rounded-lg bg-danger-soft px-4 py-3 t-body font-bold text-danger">
            이미 가입된 이메일
            <div className="mt-2 flex flex-wrap gap-2">
              <Link
                href={loginHref}
                onClick={() => stashAuthEmail(dupEmail)}
                className="inline-flex min-h-10 items-center rounded-lg border border-danger/40 bg-surface px-3 t-sub font-bold text-danger no-underline"
              >
                이 이메일로 로그인 ›
              </Link>
              <Link
                href={loginHref.replace(/^\/login/, "/forgot-password")}
                onClick={() => stashAuthEmail(dupEmail)}
                className="inline-flex min-h-10 items-center rounded-lg border border-danger/40 bg-surface px-3 t-sub font-bold text-danger no-underline"
              >
                비밀번호 찾기 ›
              </Link>
            </div>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-danger-soft px-4 py-3 t-body font-bold text-danger"
          >
            {error}
          </div>
        )}

        {captchaSiteKey && (
          /* [1080] 보안 확인(Turnstile) — 키가 있을 때만. 폭은 칸에 맞춘다 */
          <TurnstileWidget key={captchaKey} siteKey={captchaSiteKey} action="signup" onToken={setCaptchaToken} className="min-h-[65px]" />
        )}

        <button
          type="submit"
          disabled={busy || socialBusy !== null}
          className="btn-primary btn-cta rounded-2xl p-[15px] text-center text-[15px] disabled:opacity-60"
        >
          {busy ? "가입 중…" : formStep === 1 ? "다음 · 기본 정보" : "가입하고 노트 쓰기"}
        </button>
        {formStep === 2 && (
          <button type="button" onClick={() => setFormStep(1)} className="tap-line mx-auto min-h-10 px-3 t-sub font-bold text-text-2">
            이전 · 계정 고치기
          </button>
        )}
        {/* [1230 · C10] 로그인 링크 26px → 40px 손끝 칸 · text-xs → t-sub */}
        <div className="text-center t-sub text-text-3">
          이미 계정이 있다면{" "}
          <Link href={loginHref} className="tap-line inline-flex min-h-10 items-center font-bold text-primary">
            로그인
          </Link>
        </div>
      </form>
    </main>
  );
}
