"use client";
/* [1215 · 49] 비회원 관심 단지 문 — 로그인한 사람에게는 넘겨받은 버튼(children)을 그대로 그리고,
   비회원에게는 이 브라우저에 3곳까지 담는 하트 버튼을 그린다. 4번째에서 한 줄 "… 더 담으려면 가입"을 띄운다.

   쓰는 법(단지 · 지도 화면 담당이 감싼다 — 로그인 동작은 바뀌지 않는다):
     <GuestWatchGate complexId={id} complexName={name}>
       <WatchlistButton complexId={id} complexName={name} />
     </GuestWatchGate>

   · 첫 렌더(서버 · 하이드레이션)는 children — 로그인 판정(nz_authed 힌트)은 붙은 뒤에만 읽는다(깜빡임 없이 같은 마크업).
   · 저장소를 못 쓰면(사생활 보호 모드) children 그대로 — 예전처럼 누르면 가입 창.
   · 채움 파랑 없음 — 1px 선 + 하트(담김은 하트 채움). 한 줄 안내는 회색 글자 + 가입 글자 링크. */
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { readAuthedHint } from "@/lib/auth/authed-hint";
import { signupReturnHref } from "@/lib/client/shell-gates";
import {
  GUEST_WATCH_EVENT,
  GUEST_WATCH_FULL_LINE,
  addGuestWatch,
  isGuestWatching,
  removeGuestWatch,
} from "@/lib/client/guest-watchlist";

function storageWorks(): boolean {
  try {
    const k = "__nz_probe";
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function GuestWatchGate({
  complexId,
  complexName,
  children,
  className = "",
  icon = false,
}: {
  complexId: string;
  complexName: string;
  /** [1218 · 26] 단지 머리의 둥근 아이콘 단추(로그인 화면의 WatchlistButton variant="icon" 과 같은 꼴) */
  icon?: boolean;
  /** 로그인한 사람에게 그릴 원래 관심 버튼 */
  children: ReactNode;
  className?: string;
}) {
  const pathname = usePathname() ?? "/";
  const [mode, setMode] = useState<"unknown" | "guest" | "member">("unknown");
  const [watching, setWatching] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (readAuthedHint() || !storageWorks()) {
      setMode("member");
      return;
    }
    setMode("guest");
    setWatching(isGuestWatching(complexId));
    const onChange = () => setWatching(isGuestWatching(complexId));
    window.addEventListener(GUEST_WATCH_EVENT, onChange);
    return () => window.removeEventListener(GUEST_WATCH_EVENT, onChange);
  }, [complexId]);

  if (mode !== "guest") return <>{children}</>;

  const toggle = () => {
    if (watching) {
      removeGuestWatch(complexId);
      setWatching(false);
      setFull(false);
      return;
    }
    const r = addGuestWatch(complexId, complexName);
    if (r.status === "added" || r.status === "exists") {
      setWatching(true);
      setFull(false);
    } else if (r.status === "full") {
      setFull(true);
    }
  };

  return (
    <span className={`inline-flex flex-col items-start gap-1 ${className}`.trim()}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={watching}
        aria-label={icon ? (watching ? "관심 단지 해제" : "관심 단지 추가") : undefined}
        title={icon ? (watching ? "관심 단지" : "관심") : undefined}
        className={
          icon
            ? "press inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-text-1"
            : "press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 t-sub font-semibold text-text-1"
        }
      >
        <span className={watching ? "text-ink" : "text-text-2"}>
          <Icon name="heart" size={icon ? 18 : 16} /* [1219 · 7] 선 굵기 1.8 하나 — 관심 상태는 글자색(text-ink)이 말한다 */ />
        </span>
        {icon ? null : watching ? "관심 단지" : "관심"}
      </button>
      {full && (
        <span role="status" className="t-sub text-text-2">
          {GUEST_WATCH_FULL_LINE} ·{" "}
          <Link href={signupReturnHref(pathname)} prefetch={false} className="font-semibold text-text-1 underline underline-offset-2">
            가입
          </Link>
        </span>
      )}
    </span>
  );
}

export default GuestWatchGate;
