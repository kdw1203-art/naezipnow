"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useState } from "react";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { useToast } from "@/app/components/toast/use-toast";
import type { SavedSearchScope } from "@/lib/saved-search/types";
import { useReturnHref } from "@/lib/client/use-return-href";

/* [1009 · T] 결과 반응 — 누르는 동안 버튼 안에 도는 링(busy), 설정되면 체크가 한 번 튄다(njn-pop-once).
   실패 문구는 원인+해결을 한 줄로(토스트는 390px 에서 23자 안쪽). 해제는 여전히 관리 화면에서 한다(토글이 아니다).

   [개선 #13] 지역·키워드 알림 원탭 구독 버튼.
 *
 * 저장 검색(saved_searches)은 스토어·매처·크론·관리 화면까지 다 있는데 실제
 * 구독이 0건이었다 — 만들 수 있는 곳이 /my/saved-searches 뿐이라 아무도 못
 * 찾아서다. 이 버튼은 콘텐츠가 있는 자리(지역 허브·뉴스)에서 지금 보고 있는
 * 키워드를 한 번에 구독시킨다(생성과 동시에 alert_enabled=true).
 *
 * 동작: 클릭 → 목록 조회로 중복 확인 → 없으면 생성. 비로그인(401)은 로그인
 * 링크로 안내. 실패는 문구로 보여 주고 조용히 삼키지 않는다.
 */

type Phase = "idle" | "busy" | "done" | "exists" | "need-login" | "error";

export function KeywordAlertButton({
  scope,
  query,
  label,
  className = "",
}: {
  scope: SavedSearchScope;
  query: string;
  /** saved_searches.label 로 저장될 이름 — 기본값 "{query} 새 소식" */
  label?: string;
  className?: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const { showToast } = useToast();
  /* [1086 · A4] 로그인 뒤 이 화면으로 돌아와 알림을 마저 켠다(예전 맨 /login 은 홈으로 떨어졌다) */
  const loginHref = useReturnHref("login");

  const q = query.trim();
  if (!q) return null;

  /* [966] 결과를 토스트로도 — 버튼이 문장으로 바뀌는 것만으로는 스크롤 중에 놓친다.
     이 버튼은 구독만 만든다(해제는 /my/saved-searches) — 토글이 아니라 aria-pressed 는 없다. */
  async function subscribe() {
    if (phase === "busy" || phase === "done" || phase === "exists") return;
    setPhase("busy");
    const manage = { label: "관리", href: "/my/watchlist?tab=searches" } as const;
    try {
      // 중복 확인 — 같은 scope+query 가 이미 있으면 새로 만들지 않는다.
      const listRes = await fetch("/api/saved-searches", { cache: "no-store" });
      if (listRes.ok) {
        const body = (await listRes.json().catch(() => null)) as {
          items?: Array<{ scope?: string; query?: string }>;
        } | null;
        const exists = (body?.items ?? []).some(
          (it) => it.scope === scope && (it.query ?? "").trim().toLowerCase() === q.toLowerCase(),
        );
        if (exists) {
          setPhase("exists");
          showToast("이미 받고 있는 알림이에요", manage);
          return;
        }
      }
      const res = await fetch("/api/saved-searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: (label ?? `${q} 새 소식`).slice(0, 80),
          query: q,
          scope,
          filters: {},
          alertEnabled: true,
        }),
      });
      if (res.status === 401) {
        setPhase("need-login");
        return;
      }
      if (res.ok) {
        setPhase("done");
        showToast(`‘${q}’ 새 소식 알림을 설정했어요`, manage);
      } else {
        setPhase("error");
        showToast("알림을 설정하지 못했어요. 다시 눌러 주세요");
      }
    } catch {
      setPhase("error");
      showToast("연결이 끊겼어요. 다시 눌러 주세요");
    }
  }

  if (phase === "done" || phase === "exists") {
    return (
      <span className={`inline-flex items-center gap-1.5 t-sub font-medium text-text-2 ${className}`}>
        <Icon name="check" size={14} className={phase === "done" ? "njn-pop-once text-text-1" : "" /* [1215 · 46] 초록 → 중립 */} />
        {phase === "done" ? "알림 설정됨" : "이미 받고 있어요"} ·{" "}
        <Link href="/my/watchlist?tab=searches" className="underline underline-offset-2">
          관리
        </Link>
      </span>
    );
  }

  if (phase === "need-login") {
    return (
      <Link
        href={loginHref}
        className={`press inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 t-sub font-semibold text-ink tap-ripple ${className}`}
      >
        <Icon name="bell" size={14} />
        로그인하고 알림 받기
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={subscribe}
      disabled={phase === "busy"}
      aria-busy={phase === "busy" || undefined}
      className={`press inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 t-sub font-semibold text-ink tap-ripple ${className}`}
    >
      {phase === "busy" ? <span className="njn-ring njn-ring--ink" aria-hidden="true" /> : <Icon name="bell" size={14} />}
      {phase === "busy" ? "설정 중…" : phase === "error" ? "다시 시도" : `‘${q}’ 새 소식 알림`}
    </button>
  );
}
