"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */
/* [1012 · 규칙 2] 손으로 적은 큰 그림자(rgba 16~60px) → 토큰(--shadow-md/lg) 또는 그림자 없이 1px 선 · 호버 들림(-translate-y) 제거 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useExperiment } from "@/lib/experiments/client";
import { useScrollLockLazy } from "@/lib/client/use-scroll-lock-lazy";

/**
 * A3 — 비로그인 액션 → 소프트 가입 프롬프트.
 *
 * 지금까지는 401 이 오면 곧바로 `/login` 으로 튕겼다. 사용자 입장에선
 * "관심 담기"를 눌렀는데 갑자기 로그인 화면이라, 뭘 하려다 말았는지 맥락이 끊긴다.
 * 대신 그 자리에서 "이걸 하면 뭐가 좋은지"를 한 줄로 보여주고,
 * 가입/로그인은 선택하게 한다. 닫으면 하던 화면 그대로 남는다.
 *
 * 퍼널 이벤트(`/api/platform/event`)로 노출·전환·이탈을 각각 남겨서
 * 어떤 액션이 가입으로 이어지는지 나중에 실제로 셀 수 있게 한다.
 * ToastProvider 와 같은 규약: Provider 밖에서 호출돼도 no-op 이 아니라
 * 최소한 로그인 페이지로는 보낸다(기능이 조용히 죽는 것보다 낫다).
 */

/* [1086] 문맥·훅·의도 타입은 soft-signup-context(부르는 화면은 그쪽을 import — 창 그리기·실험 등록부를 받지 않게). 여기서도 그대로 내보낸다 */
import { SoftSignupContext, softLoginHref as loginHref, type SoftSignupIntent } from "./soft-signup-context";
export { useSoftSignup, type SoftSignupIntent } from "./soft-signup-context";

/* A7 — 이 배너의 CTA 문구가 첫 실험 대상이다(lib/experiments/registry.ts).
   문구만 나뉘고 조건·혜택은 두 변형이 완전히 같다. "가입은 무료" 는 실제 사실이라
   어느 쪽 문구도 없는 이야기를 하지 않는다. */
const EXPERIMENT_KEY = "signup_cta_copy";

const CTA_LABEL: Record<string, string> = {
  control: "가입하고 이어하기",
  free_first: "무료로 가입하고 이어보기",
};

type ExperimentTag = { experimentKey: string; variant: string; anonId: string | null } | null;

function track(eventName: string, metadata: Record<string, unknown>, tag: ExperimentTag) {
  try {
    void fetch("/api/platform/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventName,
        source: "client",
        campaign: "funnel",
        path: typeof window !== "undefined" ? window.location.pathname : undefined,
        metadata,
        ...(tag
          ? { experimentKey: tag.experimentKey, variant: tag.variant, anonId: tag.anonId }
          : {}),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 계측 실패가 사용자 흐름을 막지 않는다
  }
}

export function SoftSignupProvider({ children }: { children: ReactNode }) {
  const [intent, setIntent] = useState<SoftSignupIntent | null>(null);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement | null>(null);

  /* 배정은 마운트 직후 끝난다. 이 배너는 사용자가 무언가를 누른 뒤에야 열리므로
     열릴 시점엔 ready 다 — 첫 렌더 깜빡임이 생기지 않는다. */
  const exp = useExperiment(EXPERIMENT_KEY);
  const tag: ExperimentTag = exp.active && exp.ready
    ? { experimentKey: EXPERIMENT_KEY, variant: exp.variant, anonId: exp.anonId }
    : null;
  const tagRef = useRef<ExperimentTag>(tag);
  tagRef.current = tag;

  const ctaLabel = CTA_LABEL[tag?.variant ?? "control"] ?? CTA_LABEL.control;

  const promptSignup = useCallback((next: SoftSignupIntent) => {
    setIntent(next);
    track("soft_signup_prompt_view", { action: next.action }, tagRef.current);
  }, []);

  const dismiss = useCallback(() => {
    setIntent((cur) => {
      if (cur) {
        track("soft_signup_prompt_dismiss", { action: cur.action }, tagRef.current);
        /* [1052] 가입 창을 닫았으면(가입 거절) 부르는 쪽의 뒷정리 — 관심 등록은 가입 뒤 마저 담기 기록을 버린다
           (나중에 다른 길로 로그인해 그 단지에 와도 묻지 않고 담기지 않게 · lib/client/pending-watch) */
        cur.onDismiss?.();
      }
      return null;
    });
  }, []);

  /* [1055] 시트 뒤 본문 스크롤 잠금 + 닫은 뒤 초점 복귀 — 전엔 폰에서 시트 뒤가 스크롤됐고 "로그인 없이 계속 보기" 뒤 초점이 body 로 떨어졌다 */
  useScrollLockLazy(!!intent, { markModal: true });
  useEffect(() => {
    if (!intent) return;
    const restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      restoreTo?.focus?.();
    };
  }, [intent, dismiss]);

  /* [1054] 돌아올 주소에 쿼리까지(?region=·?district=·?q= …) — 전에는 pathname 만 넘겨 가입 뒤 필터가 풀린 화면으로 돌아왔다.
     search 는 렌더 중 window 를 읽지 않도록 시트가 열릴 때(intent 바뀔 때)만 읽는다(SSR 과 첫 렌더 일치). */
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (intent) setSearch(window.location.search);
  }, [intent]);
  const callback = intent?.callbackUrl ?? `${pathname ?? "/"}${search}`;

  /* [1105 · 속도] 값 객체를 고정한다 — 렌더마다 새 { promptSignup } 를 내려 보내 마운트 뒤 다시 그릴 때 아직 하이드레이트 안 된
     Suspense 경계마다 React 가 렌더를 다시 시작했다(운영 단지 상세: 25회 · 메뉴 시트 2,127 요소를 매번 만들고 버림 · 925ms 작업 하나).
     브라우저에서 이 한 줄만 고쳐 TBT 1,364 → 540ms 실측(1105 속도 조사). */
  const contextValue = useMemo(() => ({ promptSignup }), [promptSignup]);

  return (
    <SoftSignupContext.Provider value={contextValue}>
      {children}
      {intent && (
        <div
          className="fixed inset-0 z-[190] flex items-end justify-center px-4 pb-[max(env(safe-area-inset-bottom,0px),16px)] sm:items-center sm:pb-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="soft-signup-title"
        >
          <button
            type="button"
            aria-label="닫기"
            onClick={dismiss}
            className="absolute inset-0 h-full w-full cursor-default bg-[rgba(11,20,40,.5)]"
          />
          <div className="relative w-full max-w-[380px] rounded-4xl border border-line bg-surface p-5 [box-shadow:var(--shadow-md)]">
            <div id="soft-signup-title" className="t-section font-bold text-ink">
              {intent.title}
            </div>
            <p className="mt-2 t-body leading-relaxed text-text-2">{intent.benefit}</p>
            {/* [1039] "가입하고 이어하기"는 가입 화면으로 — 예전엔 로그인 화면으로 보내 계정 없는 사람이 한 번 더 눌러야 했다.
                가입 화면은 callbackUrl 을 /welcome?next= 로 잇고, 아래 줄이 계정 있는 사람의 로그인 길이다 */}
            <a
              href={`/signup?callbackUrl=${encodeURIComponent(callback)}`}
              onClick={() => {
                track("soft_signup_prompt_click", { action: intent.action }, tagRef.current);
                /* [945 #11] 수락 → 실제 가입 완료 귀속. 가입 화면(/signup)이 이 키를
                   읽어 register 의 source/campaign 으로 보낸다 — "어떤 액션이 가입을
                   만들었나"를 클릭이 아니라 **가입 완료**로 셀 수 있게 된다. */
                try {
                  window.sessionStorage.setItem("nz_signup_via", `soft:${intent.action}`);
                } catch {
                  /* 계측 실패가 흐름을 막지 않는다 */
                }
              }}
              className="btn-primary mt-4 block rounded-xl px-4 py-3 text-center t-body font-bold no-underline"
            >
              {ctaLabel}
            </a>
            <button
              ref={closeRef}
              type="button"
              onClick={dismiss}
              className="mt-2 w-full rounded-xl px-4 py-2.5 text-center t-body font-semibold text-text-3"
            >
              {/* [1028 · 제안 5] 1인칭 말투("지금은 그냥 둘러볼게요") → 동사 + 대상 */}
              로그인 없이 계속 보기
            </button>
            {/* [1028 · 제안 5] 합니다체 한 문장 → 짧은 사실 두 줄(해요체) */}
            <p className="mt-2 text-center t-sub text-text-3">
              가입은 무료예요. 보던 화면으로 돌아와요.{" "}
              <a href={loginHref(callback)} className="inline-block py-[5px] font-semibold text-text-2 no-underline">
                로그인 ›
              </a>
            </p>
          </div>
        </div>
      )}
    </SoftSignupContext.Provider>
  );
}

export default SoftSignupProvider;
