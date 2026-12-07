"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useEffect, useId, useRef, useState } from "react";
import { planBadgeLabel } from "@/lib/subscriptions/labels";
import Link from "@/app/components/IntentLink";
import { useRoutePath } from "@/lib/client/route-path";
import { getSessionLite } from "@/lib/client/session-lite";
import { readAuthedHint } from "@/lib/auth/authed-hint";
import { loginReturnHref, signupReturnHref } from "@/lib/client/shell-gates";
import { visibleMenuItems } from "@/lib/nav/hidden-entries";

/* S13-13a 헤더 세션 영역 — /api/auth/session 지연 조회 (정적 셸 ISR 유지)
   로그인: 이니셜 원형 아바타 + 플랜 배지 + 드롭다운
   [1012 · 규칙 9] 플랜 배지의 "✦"(반짝이 기호)를 뗐다 — 배지는 검증된 사실 명사만("플러스" "전문가" "관리자").
   배지 형태도 연한 배경 + 같은 색 진한 글자 · 4px · 500 으로(어두운 잉크 알약 → primary-soft).
   비로그인: "로그인" 텍스트 링크 → /login
   [966] 메뉴 키보드 — Esc 닫고 트리거로 복귀 · ↑↓ 로 menuitem 사이 이동(순환) ·
   트리거에서 ↓/↑ 는 열면서 첫/마지막 항목으로. */

type SessionUser = {
  name?: string | null;
  email?: string | null;
  plan?: string | null;
  /* 세션 콜백(auth.ts)이 role 을 싣는다 — 관리자에게만 콘솔 링크를 그린다 */
  role?: string | null;
};

type AuthState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "user"; user: SessionUser };

/* [1012] 플랜 이름 리터럴을 지웠다 — 이름은 planBadgeLabel(lib/subscriptions/labels) 단일 출처
   (check:plan-labels 게이트). 배지에 붙던 ✦ 도 같은 판에서 뗐다(규칙 4). */
const PAID_PLANS = new Set(["pro", "expert", "enterprise"]);

const MENU = [
  { label: "마이", href: "/my" },
  { label: "내 매물", href: "/my/listings" },
  { label: "포인트 지갑", href: "/my/points" },
  { label: "크리에이터", href: "/my/creator" },
  /* [1054] "구독 관리"는 내 구독 화면(/my/subscription)으로 — 요금제 비교(/subscription)로 가던 것을 바로잡음.
     모바일 전체 메뉴·좌측 내비와 같은 목적지. 요금제 비교 진입은 아래 "무료" 배지가 맡는다. */
  { label: "구독 관리", href: "/my/subscription" },
  { label: "설정", href: "/my/settings" },
  { label: "고객센터", href: "/support" },
] as const;

export function HeaderAuth() {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  /* 트리거에서 ↓/↑ 로 열었을 때 첫/마지막 항목으로 포커스를 보낼 예약 */
  const focusOnOpenRef = useRef<"first" | "last" | null>(null);

  /* [970 · A-15] "로그인" 은 지금 화면으로 돌아오게 callbackUrl 을 싣는다. 쿼리는
     useSearchParams 대신 마운트 뒤 window 에서 읽는다 — 헤더는 정적(ISR) 페이지 전부에
     실리므로 useSearchParams 를 쓰면 Suspense 경계 없이는 프리렌더가 깨진다. 첫 렌더
     (서버·하이드레이션)는 경로만, 효과에서 쿼리를 더한다. */
  const pathname = useRoutePath() ?? "/";
  const [search, setSearch] = useState("");
  useEffect(() => {
    setSearch(window.location.search);
  }, [pathname]);
  const loginHref = loginReturnHref(pathname, search);
  /* [1086 · A4] 회원가입도 지금 화면으로 돌아오게(가입 → 관심 지역 → 하던 화면) */
  const signupHref = signupReturnHref(pathname, search);

  useEffect(() => {
    let cancelled = false;
    // 최적화 26 — 공유 세션 조회(페이지당 1회)로 수렴
    /* [1007 · V2a-2] 로그인 힌트 쿠키(nz_authed)가 없으면 getSessionLite 가 요청 없이 null 을
       준다 — 비회원·봇(하루 1,299회 중 사람 ~17회)에게 /api/auth/session 이 더는 나가지 않는다. */
    getSessionLite().then((s) => {
      if (cancelled) return;
      if (s?.user?.email) setState({ status: "user", user: s.user });
      else setState({ status: "guest" });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /* [1007 · V2a-2] 화면을 옮길 때 힌트와 표시가 어긋나 있으면 바로잡는다 — 요청은 힌트가 새로
     생겼을 때만 한 번(배포 직후 이미 로그인돼 있던 브라우저가 소프트 내비게이션으로 힌트를 받는
     경우), 힌트가 사라졌으면(다른 탭에서 로그아웃) 요청 없이 게스트로. */
  useEffect(() => {
    const hinted = readAuthedHint();
    if (state.status === "guest" && hinted) {
      let cancelled = false;
      getSessionLite().then((s) => {
        if (!cancelled && s?.user?.email) setState({ status: "user", user: s.user });
      });
      return () => {
        cancelled = true;
      };
    }
    if (state.status === "user" && !hinted) setState({ status: "guest" });
    return undefined;
    // 경로가 바뀔 때만 다시 본다 — state 를 의존성에 넣으면 조회 결과가 다시 조회를 부른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // 바깥 클릭으로 드롭다운 닫기
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  /* [966] 열린 동안 키보드 — Esc: 닫고 트리거로 복귀 · ↑↓: menuitem 순환 · Home/End.
     포커스가 메뉴 밖(트리거)에 있으면 ↓ 는 첫 항목, ↑ 는 마지막 항목으로. */
  useEffect(() => {
    if (!open) return;
    const items = () =>
      Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
      );
    const pending = focusOnOpenRef.current;
    focusOnOpenRef.current = null;
    if (pending) {
      const list = items();
      (pending === "first" ? list[0] : list[list.length - 1])?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      const list = items();
      if (list.length === 0) return;
      e.preventDefault();
      const cur = list.indexOf(document.activeElement as HTMLElement);
      let next = 0;
      if (e.key === "Home") next = 0;
      else if (e.key === "End") next = list.length - 1;
      else if (e.key === "ArrowDown") next = cur < 0 ? 0 : (cur + 1) % list.length;
      else next = cur <= 0 ? list.length - 1 : cur - 1;
      list[next]?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /* 세션 확인 중에도 게스트 링크를 그린다(#홈비판 — SSR/첫 페인트에 가입
     경로가 아예 없었다). 첫 방문 트래픽 대다수가 비로그인이라 게스트가
     기본값이 맞고, 로그인 사용자는 확인 후 아바타로 스왑된다(깜빡임 감수). */
  if (state.status === "loading" || state.status === "guest") {
    /* 웹5 — CTA 위계 정리. 회원가입이 아웃라인 필이라 헤더의 진짜 목표
       행동("노트 쓰기" 파랑 버튼)과 경쟁했다. 이 제품의 첫 행동은 가입이
       아니라 기록이다(로그인 없이 작성, 저장할 때 로그인) — 회원가입은
       로그인과 같은 텍스트 링크로 내려 시선 경쟁을 없앤다. */
    return (
      <div className="flex items-center gap-3">
        {/* [970 · A-19] 셸 링크는 프리페치 없음(사유는 Header.tsx) */}
        <Link
          href={loginHref}
          prefetch={false}
          /* [989] 실측(390×844) 33×20 — 헤더의 주요 조작인데 손가락 기준에 한참 못 미쳤다.
             글자 크기는 그대로 두고 좌우·상하 여백으로 44px 를 만든다(-mx 로 시각적
             정렬은 유지). 옆 아이콘과 gap-3(12px) 이라 히트 영역이 겹치지 않는다. */
          /* [1076] 폰에서는 숨긴다 — 회원가입 단추(소유자 "잘 보이도록")와 둘 다 두면 검색 칸이 40px 로 줄어 글자가 사라졌다
             (390px 실측). 폰 로그인은 전체 메뉴 첫 줄 · "마이" 탭(로그인 벽) · 가입 화면의 로그인 링크가 맡는다. */
          className="-mx-2 hidden whitespace-nowrap px-2 py-3 t-body font-bold text-text-1 transition-colors hover:text-primary md:inline"
        >
          로그인
        </Link>
        {/* [1076] 소유자 "회원가입이 잘 보이도록" — 폰에서는 아예 숨었고 PC 에서도 로그인보다 옅은 글자였다 → 채움 단추,
            폰에도 보인다(폰은 "노트 쓰기"가 숨어 있어 헤더의 채움 단추는 이것 하나). 손끝 칸 40px.
            [1077] 채움 파랑 → 브랜드 네이비 채움 — 파랑이면 화면마다의 주 행동 단추와 채움 파랑이 둘이 된다(운영 50쪽 실측). */}
        {/* [1215 · 39] 소유자 "회원가입 검은 알약이 화면에서 가장 튄다" → 로그인과 같은 작은 글자 링크.
            폰에서도 보인다(가입 경로 유지) · 손끝 칸은 여백으로 44px · 채움·알약 없음. */}
        <Link
          href={signupHref}
          prefetch={false}
          className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-1 t-sub font-semibold text-text-2 no-underline transition-colors hover:text-text-1"
        >
          회원가입
        </Link>
      </div>
    );
  }

  const { user } = state;
  const initial = (user.name?.trim() || user.email || "누")
    .charAt(0)
    .toUpperCase();
  /* 관리자는 플랜 대신 "관리자"로 표기 — 운영 계정임이 배지에서 바로 보이게. */
  const planBadge =
    user.role === "admin" ? "관리자" : user.plan && PAID_PLANS.has(user.plan) ? planBadgeLabel(user.plan) : undefined;

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          /* 닫힌 상태에서 ↓/↑ — 열면서 첫/마지막 항목으로(메뉴 버튼 관행) */
          if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          focusOnOpenRef.current = e.key === "ArrowDown" ? "first" : "last";
          setOpen(true);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="내 계정 메뉴"
        className="flex items-center"
      >
        {/* [976] 예전엔 from-line→to-line-strong 그라데이션이었다. 그 중간색(#ced3da)
            위에서 --primary 가 4.41:1 로 AA 를 아슬하게 못 넘겼다(axe 실측). 이
            동그라미는 모든 화면 헤더에 있다. primary-soft 는 대비 게이트가 이미
            --primary 와 짝으로 보증하는 면이다(5.94:1). */}
        <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-primary-soft t-body font-bold text-primary">
          {initial}
        </span>
      </button>
      {/* 웹2 — 플랜 배지를 드롭다운 토글에서 분리해 링크로. 유료·관리자 배지는
          이미 있었지만 무료 사용자에게는 아무것도 없어 업그레이드 진입점이
          드롭다운 두 단계 아래(구독 관리)에만 있었다. 무료는 "무료" 배지가
          /subscription 으로 바로 간다. 모바일 헤더는 폭이 좁아 종전대로 md+ 만. */}
      {planBadge ? (
        <Link
          href={user.role === "admin" ? "/admin" : "/subscription"}
          prefetch={false}
          className="hidden rounded-sm bg-primary-soft chip-pad t-sub font-medium text-primary no-underline md:inline-block"
        >
          {planBadge}
        </Link>
      ) : (
        <Link
          href="/subscription"
          prefetch={false}
          title="요금제 비교"
          className="hidden rounded-sm border border-line chip-pad t-sub font-medium text-text-3 no-underline transition-colors hover:border-primary hover:text-primary md:inline-block"
        >
          무료
        </Link>
      )}

      {open && (
        <div className="absolute right-0 top-full z-50 pt-2">
          {/* [970 · A-01] 계정 메뉴도 GNB 드롭다운과 같은 인라인 흰 배경이었다(다크에서 안 보임).
              [1012 · 규칙 1·2] 유리 → 불투명 surface + 1px 선 + 8px + --shadow-lg(드롭다운은 허용 자리). */}
          <div
            ref={menuRef}
            id={menuId}
            className="min-w-[168px] rounded-lg border border-line bg-surface p-1.5 [box-shadow:var(--shadow-md)] [animation:riseIn_180ms_var(--ease-out)_backwards]"
            role="menu"
            aria-label="내 계정"
          >
            <div className="truncate px-3 pb-1 pt-2 t-sub text-text-3">
              {user.name?.trim() || user.email}
            </div>
            {/* 관리자 콘솔 진입점 — 이 링크가 없어 관리자가 /admin 존재를
                모르는 상태였다(2026-08-02). 접근 제어는 서버 레이아웃이 한다. */}
            {user.role === "admin" && (
              <Link
                href="/admin"
                prefetch={false}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 t-body font-bold text-primary transition-colors hover:bg-[rgba(27, 75, 145,.08)]"
              >
                관리자 콘솔
              </Link>
            )}
            {/* [1253 · E44] 실사용 없는 입구(포인트 지갑)는 숨긴다 — lib/nav/hidden-entries */}
            {visibleMenuItems(MENU).map((m) => (
              <Link
                key={m.href}
                href={m.href}
                prefetch={false}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 t-body font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary"
              >
                {m.label}
              </Link>
            ))}
            <div className="mx-2 my-1 border-t border-line" />
            {/* [965] /logout 은 마운트 즉시 signOut 을 부르는 화면 — 프리페치되면 안 되므로
                <Link> 대신 <a>. (예전 /api/auth/signout 은 Auth.js 영문 확인 화면이었다) */}
            <a
              href="/logout"
              role="menuitem"
              className="block rounded-lg px-3 py-2 t-body font-semibold text-danger transition-colors hover:bg-danger-soft"
            >
              로그아웃
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
