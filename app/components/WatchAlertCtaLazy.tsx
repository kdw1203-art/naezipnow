"use client";
/* [1253 · E44 · 예산] 관심 + 가격 알림 단추를 붙은 뒤에 받는다 — 본체(가입 창 · 업그레이드 · 토스트 · 담기 기록)를 단지 화면 첫 로드에
   넣었더니 /complex/[id] 가 443KB(예산 435KB · 로컬 컴파일 12-08)가 됐다. GuestWatchGateLazy 와 같은 꼴:
   첫 화면(서버 · 하이드레이션)은 본체의 첫 렌더와 같은 꼴 단추이고, 받기 전에 누르면 받는 즉시 그 누름을 이어 처리한다(죽은 단추 없음).
   검색 결과의 줄 카드(variant="strip")는 본체를 그대로 쓴다 — 이 조각은 단지 화면 · 레일용(단추 꼴)만. */
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Icon } from "@/app/components/Icon";
import { WATCH_ALERT_IDLE_LABEL } from "@/app/components/watch-alert-copy";
import type { WatchAlertSource } from "@/app/components/WatchAlertCta";

type CtaProps = { complexId: string; complexName: string; source: WatchAlertSource; autoStart?: boolean };

export function WatchAlertCtaLazy(props: Omit<CtaProps, "autoStart">) {
  const [Cta, setCta] = useState<ComponentType<CtaProps> | null>(null);
  const [pressed, setPressed] = useState(false);
  const loading = useRef(false);
  const alive = useRef(true);

  const load = useCallback(() => {
    if (loading.current) return;
    loading.current = true;
    import("./WatchAlertCta")
      .then((m) => {
        if (alive.current) setCta(() => m.WatchAlertCta as ComponentType<CtaProps>);
      })
      .catch(() => {
        /* 못 받으면 자리 단추 그대로 — 다시 누르면 다시 받는다 */
        loading.current = false;
      });
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  if (Cta) return <Cta {...props} autoStart={pressed} />;
  return (
    <button
      type="button"
      onClick={() => {
        setPressed(true);
        load();
      }}
      aria-busy={pressed}
      className="btn-secondary press inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 text-center t-body"
    >
      <Icon name="bell" size={16} />
      {WATCH_ALERT_IDLE_LABEL}
    </button>
  );
}

export default WatchAlertCtaLazy;
