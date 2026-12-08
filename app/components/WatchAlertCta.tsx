"use client";
/**
 * [1253 · E44] 관심 단지 + 가격 알림 — 단추 하나. 검색에서 단지를 찾은 사람이 그 자리에서 "이 단지 알림"을 켠다.
 *
 * 왜: 30일 실사용 — 가입 5명 · 비교 · 관심 · 알림 0(제안 1253 #44). 관심 등록은 단지 화면 머리의 하트 아이콘에만 있었고,
 * 가격 알림은 관심 단지 화면(/my/watchlist) 안의 범위 칸에만 있었다 — 검색으로 들어온 사람이 둘을 잇는 길이 없었다.
 *
 * 하는 일(사실만): 누르면 관심 단지로 담는다(POST /api/me/watchlist). 담긴 단지는 따로 켜지 않아도
 *  · 새 실거래가 올라오면 알림(watchlist-new-tx · 기본 켜짐)
 *  · 대표 면적 시세가 1% 넘게 움직이면 알림함에 알림(price-alerts 크론)
 * 이 나간다. 가격 범위(얼마 아래 · 위)는 관심 단지 화면에서 정한다 — 토스트의 "범위 정하기"가 그리로 간다.
 * 비로그인이면 가입 창(soft signup)을 띄우고 이 단지를 적어 둔다(lib/client/pending-watch) — 가입을 마치면 단지 화면으로
 * 돌아오고, 그 화면의 관심 단추(hub-client WatchlistButton)가 한 번만 마저 담는다(같은 창 이름 PENDING_WATCH_ACTION).
 *
 * 깔때기(검색 → 단지 보기 → 관심·알림 → 가입): 누름은 watch_alert_click(어디서 눌렀나 source), 담기는 서버의
 * watchlist_add(같은 source) · 가입 창은 soft_signup_prompt_*(action watchlist_add) · 가입은 signup_complete.
 * 같은 화면의 다른 관심 단추와 상태를 맞춘다(hub-client 와 같은 window 이벤트 이름).
 *
 * 쓰는 곳: 검색 결과(단지 묶음 아래 · variant="strip") · 단지 화면 하단 행동 칸(variant="button" — 통합자가 page.tsx 에 단다) ·
 * 데스크톱 레일(ComplexRail watchId).
 * 담는 id 는 이름 id(canonical_id — 검색 결과 id 와 같은 꼴). K-apt 와 맞은 단지의 화면 id(`kapt.…`)는 두 알림 크론
 * (watchlist-new-tx · price-alerts)이 decodeComplexId → null 로 건너뛴다 — 그 id 로 담으면 알림이 한 번도 나가지 않는다.
 */
import { useEffect, useRef, useState } from "react";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { useSoftSignup } from "@/app/components/soft-signup/soft-signup-context";
import { useUpgradePaywall } from "@/app/components/upgrade-paywall-context";
import { useToast } from "@/app/components/toast/use-toast";
import { primeWatching, readWatching } from "@/app/complex/[id]/watchlist-status";
import { clearPendingWatch, PENDING_WATCH_ACTION, savePendingWatch } from "@/lib/client/pending-watch";
import { trackPlatformEvent } from "@/lib/platform-events-client";
import { complexHrefFromId } from "@/lib/seo/complex-slug";
import { WATCH_ALERT_IDLE_LABEL } from "@/app/components/watch-alert-copy";

/** hub-client 의 이벤트 이름과 같다 — 히어로 하트 · 폰 하단 바 · 이 단추가 한 상태를 말한다.
 *  담은 뒤 권유 한 줄(hub-client WatchAlertHint "가격 알림도 받기 ›" · 이벤트 nuguzip:watch-added)은 하트용이라 내지 않는다 —
 *  이 단추와 토스트("범위 정하기")가 이미 알림을 말한다(같은 말 두 번). */
const WATCHLIST_EVENT = "nuguzip:watchlist";

/** 어디서 눌렀나 — 서버 watchlist_add 의 metadata.source 와 같은 값(app/api/me/watchlist WATCH_SOURCES) */
export type WatchAlertSource = "search" | "complex";

export const WATCH_ALERT_COPY = {
  idle: WATCH_ALERT_IDLE_LABEL,
  on: "알림 받는 중",
  busy: "켜는 중…",
  stripTitle: "이 단지 알림 받기",
  bar: "가격 알림 받기",
  stripBody: "새 실거래가 올라오거나 시세가 1% 넘게 움직이면 알려 드려요.",
  signupTitle: "이 단지 알림을 받을까요?",
  signupBenefit: "가입하면 이 단지를 관심 단지로 담아 두고, 새 실거래가 올라오거나 시세가 1% 넘게 움직일 때 알려 드려요.",
  done: "관심 단지에 담았어요 · 새 실거래와 시세 변동을 알려 드려요",
} as const;

export function WatchAlertCta({
  complexId,
  complexName,
  source,
  variant = "button",
  autoStart = false,
}: {
  /** 이름 id(canonical_id) — kapt id 는 알림 크론이 건너뛴다(머리 주석) */
  complexId: string;
  complexName: string;
  source: WatchAlertSource;
  /** "button" = 행동 칸의 둘째 단추(btn-secondary 꼴) · "strip" = 검색 결과 아래 한 줄 카드 ·
   *  "bar" = [1254 · 1] 폰 하단 바의 채움 단추(관심 전에만 — 담은 뒤엔 바가 노트 쓰기로 돌아간다) */
  variant?: "button" | "strip" | "bar";
  /** [1253 · E44 · 예산] 붙기 전 자리 단추(WatchAlertCtaLazy)를 이미 눌렀다 — 관심 여부를 읽은 뒤 그 누름을 한 번 이어서 처리한다 */
  autoStart?: boolean;
}) {
  const { promptSignup } = useSoftSignup();
  const { handleUpgradeResponse } = useUpgradePaywall();
  const { showToast } = useToast();
  const [watching, setWatching] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  /* 비로그인이면 요청 없이 false(watchlist-status · 단지별 30초 공유 프라미스) · 다른 관심 단추의 토글을 받아 같은 상태로 */
  useEffect(() => {
    let cancelled = false;
    setWatching(null);
    void readWatching(complexId).then((w) => {
      if (!cancelled) setWatching(w);
    });
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ complexId: string; watching: boolean }>).detail;
      if (d && d.complexId === complexId) setWatching(d.watching);
    };
    window.addEventListener(WATCHLIST_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(WATCHLIST_EVENT, onChange);
    };
  }, [complexId]);

  /* 자리 단추에서 넘어온 누름 — 관심 여부(watching)를 읽은 뒤 한 번만. 이미 담겨 있으면 아무것도 하지 않는다 */
  const autoRef = useRef(autoStart);
  useEffect(() => {
    if (!autoRef.current || watching === null) return;
    autoRef.current = false;
    if (!watching) void turnOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 누름 한 번만 잇는다(watching 이 정해진 첫 때)
  }, [watching]);

  async function turnOn() {
    if (busyRef.current || watching) return;
    trackPlatformEvent({
      eventName: "watch_alert_click",
      source,
      campaign: "funnel",
      metadata: { funnel: "core", complexId: complexId.slice(0, 120), ...(variant === "bar" ? { placement: "bar" } : {}) },
    });
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/me/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complexId, complexName, source }),
      });
      if (res.status === 401) {
        /* 가입을 마치고 단지 화면으로 돌아오면 그 화면의 관심 단추가 마저 담는다(창을 닫으면 기록도 버린다) */
        savePendingWatch(complexId, complexName);
        promptSignup({
          action: PENDING_WATCH_ACTION,
          title: WATCH_ALERT_COPY.signupTitle,
          benefit: WATCH_ALERT_COPY.signupBenefit,
          callbackUrl: complexHrefFromId(complexId),
          onDismiss: () => clearPendingWatch(),
        });
        return;
      }
      const j = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (handleUpgradeResponse(res.status, j)) {
        showToast(j.error ?? "관심 단지 한도에 도달했어요 — 다른 단지를 빼면 담을 수 있어요");
        return;
      }
      if (!res.ok) {
        showToast(j.error ?? "알림을 켜지 못했어요. 잠시 후 다시 눌러 주세요.");
        return;
      }
      setWatching(true);
      primeWatching(complexId, true);
      window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT, { detail: { complexId, watching: true } }));
      showToast(WATCH_ALERT_COPY.done, { label: "범위 정하기", href: "/my/watchlist" });
    } catch {
      showToast("네트워크 오류로 알림을 켜지 못했어요. 연결을 확인하고 다시 눌러 주세요.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const on = watching === true;
  const label = busy ? WATCH_ALERT_COPY.busy : on ? WATCH_ALERT_COPY.on : WATCH_ALERT_COPY.idle;

  /* 켠 뒤에는 단추가 아니라 다음 할 일(범위 정하기) — 끄기는 단지 화면 하트 · 관심 단지 화면이 맡는다(실수로 끄지 않게) */
  const action = on ? (
    <Link
      href="/my/watchlist"
      prefetch={false}
      className="btn-secondary inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 text-center t-body"
    >
      <Icon name="check" size={16} />
      {WATCH_ALERT_COPY.on}
    </Link>
  ) : (
    <button
      type="button"
      onClick={() => void turnOn()}
      disabled={busy}
      aria-busy={busy}
      className="btn-secondary press inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 text-center t-body disabled:opacity-60"
    >
      <Icon name="bell" size={16} />
      {label}
    </button>
  );

  /* [1254 · 1] 폰 하단 바 — 네이버로 단지 화면에 들어온 15세션 중 11세션이 한 쪽만 보고 떠났고(재방문 30일 70명 중 7명),
     노트 쓰기는 14일 열기 10 → 저장 2. 다시 올 이유(새 실거래 · 시세 알림)를 채움 하나로 앞에 둔다. 담긴 뒤 바는 노트 쓰기로 돌아간다 */
  if (variant === "bar") {
    return (
      <button
        type="button"
        onClick={() => void turnOn()}
        disabled={busy || on}
        aria-busy={busy}
        className="btn-primary press ml-1 inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 t-body font-bold whitespace-nowrap disabled:opacity-60"
      >
        <Icon name="bell" size={18} />
        {busy ? WATCH_ALERT_COPY.busy : on ? WATCH_ALERT_COPY.on : WATCH_ALERT_COPY.bar}
      </button>
    );
  }

  if (variant === "strip") {
    return (
      <div className="mt-2 flex items-center gap-3 rounded-xl bg-primary-soft px-3 py-2.5" data-watch-alert-cta={source}>
        <span className="min-w-0 flex-1">
          <span className="block truncate t-sub font-bold text-ink">
            {complexName} · {on ? WATCH_ALERT_COPY.on : WATCH_ALERT_COPY.stripTitle}
          </span>
          <span className="block t-caption text-text-2">{WATCH_ALERT_COPY.stripBody}</span>
        </span>
        <span className="shrink-0">{action}</span>
      </div>
    );
  }
  return action;
}
