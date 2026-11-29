"use client";
/* [1215 · 알림 = 탭 줄 벨 하나] 지역 화면 "‘강남구’ 새 소식 알림" 알약 단추(시세 흐름 카드 아래 · KeywordAlertButton)를
   탭 줄 오른쪽("바꾸기" 옆) 40px 벨 하나로 접었다 — 소유자 2026-11-29 "1줄 이상은 1줄로 · 기능은 2번 안에".
   하는 일은 그대로: 누르면 지역 이름 키워드로 뉴스 · 동네글 알림을 구독한다(saved_searches · scope "news" · 생성과 동시에 알림 켬).
   같은 키워드가 이미 있으면 새로 만들지 않는다 · 비로그인(401)은 로그인 뒤 이 화면으로 돌아오는 링크 · 실패는 토스트로 말한다.
   글자가 없는 단추라 이름은 aria-label · title 로(스크린리더 · 마우스 올림 둘 다). 해제는 관리 화면에서(토글이 아니다). */
import { useState } from "react";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { useToast } from "@/app/components/toast/use-toast";
import { useReturnHref } from "@/lib/client/use-return-href";

type Phase = "idle" | "busy" | "done" | "exists" | "need-login" | "error";

const MANAGE_HREF = "/my/watchlist?tab=searches";
/* 탭 줄(.news-tabs · 40px · 밑줄)과 같은 높이 · 같은 밑줄 — "바꾸기" 단추와 한 줄 */
const BELL = "press flex min-h-10 w-10 shrink-0 items-center justify-center border-b border-border text-text-2 no-underline";

export function RegionNewsBell({ query, label }: { query: string; label?: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const { showToast } = useToast();
  const loginHref = useReturnHref("login");
  const q = query.trim();
  if (!q) return null;
  const name = `‘${q}’ 새 소식 알림`;

  async function subscribe() {
    if (phase === "busy" || phase === "done" || phase === "exists") return;
    setPhase("busy");
    const manage = { label: "관리", href: MANAGE_HREF } as const;
    try {
      const listRes = await fetch("/api/saved-searches", { cache: "no-store" });
      if (listRes.ok) {
        const body = (await listRes.json().catch(() => null)) as { items?: Array<{ scope?: string; query?: string }> } | null;
        const exists = (body?.items ?? []).some(
          (it) => it.scope === "news" && (it.query ?? "").trim().toLowerCase() === q.toLowerCase(),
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
        body: JSON.stringify({ label: (label ?? `${q} 새 소식`).slice(0, 80), query: q, scope: "news", filters: {}, alertEnabled: true }),
      });
      if (res.status === 401) {
        setPhase("need-login");
        showToast("로그인하면 알림을 받을 수 있어요", { label: "로그인", href: loginHref });
        return;
      }
      if (res.ok) {
        setPhase("done");
        showToast(`${name}을 설정했어요`, manage);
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
    const text = `${name} ${phase === "done" ? "설정됨" : "받는 중"} · 관리`;
    return (
      <Link href={MANAGE_HREF} aria-label={text} title={text} className={BELL}>
        <Icon name="check" size={16} className={phase === "done" ? "njn-pop-once text-primary" : "text-primary"} />
      </Link>
    );
  }
  if (phase === "need-login") {
    const text = `로그인하고 ${name} 받기`;
    return (
      <Link href={loginHref} aria-label={text} title={text} className={BELL}>
        <Icon name="bell" size={16} />
      </Link>
    );
  }
  const busy = phase === "busy";
  const text = busy ? `${name} 설정 중` : phase === "error" ? `${name} 다시 시도` : name;
  return (
    <button
      type="button"
      onClick={subscribe}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={text}
      title={text}
      className={`${BELL} disabled:opacity-60`}
    >
      {busy ? <span className="njn-ring njn-ring--ink" aria-hidden="true" /> : <Icon name="bell" size={16} />}
    </button>
  );
}

export default RegionNewsBell;
