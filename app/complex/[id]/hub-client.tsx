"use client";
/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */

import { Fineprint } from "@/app/components/Fineprint";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/app/components/IntentLink";
import nextDynamic from "next/dynamic";
import { useSoftSignup } from "@/app/components/soft-signup/soft-signup-context";
import { useUpgradePaywall } from "@/app/components/upgrade-paywall-context";
import { useToast } from "@/app/components/toast/use-toast";
import { Icon } from "@/app/components/Icon";
import { fromHubTradeWire, type HubTrade, type HubTradeWire } from "@/lib/complex/hub-trades";
import type { DealTuple } from "@/lib/complex/hub-price";
import { TradeRow } from "./TradeRow";
import type { MonthDeltaView } from "@/lib/complex/month-delta";
import type { SummaryTile } from "@/lib/complex/summary-tiles";
import { DealListLazy as DealList } from "./DealListLazy";
import { primeWatching, readWatching } from "./watchlist-status";
import { clearPendingWatch, hasPendingWatch, savePendingWatch, takePendingWatch } from "@/lib/client/pending-watch";
import { getSessionLite } from "@/lib/client/session-lite";
import type { DeferredRemover, Removal } from "@/app/my/watchlist/deferred-remove";
import { FooterNote } from "@/app/components/FooterNote";

/* [968 · 4] 기본 탭(요약)이 아닌 탭의 본문은 서버 HTML 에 없고 탭을 열 때만 필요하다.
   정적 import 는 첫 로드 JS 에 그대로 실리므로 next/dynamic 으로 뗀다. ssr:false 인
   이유: 첫 하이드레이션은 언제나 기본 탭이라 서버가 이 둘을 그릴 일이 없다(hub-client
   가 "use client" 라 ssr:false 도 허용된다 — MapClientLazy 주석 참고). */
const tabFallback = <div className="skeleton h-[180px] w-full rounded-lg" aria-hidden />;
const MyRecordsTab = nextDynamic(
  () => import("./MyRecordsTab").then((m) => m.MyRecordsTab),
  { ssr: false, loading: () => tabFallback },
);
const PriceTab = nextDynamic(() => import("./PriceTab").then((m) => m.PriceTab), {
  ssr: false,
  loading: () => tabFallback,
});

/* 시안 23b — 단지 허브 탭 전환 서브컴포넌트 · [1218 · 31] 탭 셋(요약 · 실거래 · 노트) */

/* [967 · 16] HubTrade 는 lib/complex/hub-trades.ts 로 옮겼다(서버 변환·클라이언트
   필터가 같은 타입을 본다). 기존 임포터(page.tsx)를 위해 재수출한다. */
export type { HubTrade } from "@/lib/complex/hub-trades";

export interface HubNote {
  /** posts.id — React key ([967 · 18]: 제목이 같은 글이 있어도 충돌하지 않게) */
  id: string;
  title: string;
  author: string;
  score: string;
}

export interface HubListing {
  /** 매물 id — React key ([967 · 18]: 같은 가격의 매물이 둘일 수 있다) */
  id: string;
  badge: string;
  urgent: boolean;
  price: string;
  priceNote: string | null;
  meta: string;
  agent: string;
}

/* ===== 비교 담기 버튼 — #412 로 app/components/CompareTrayButton.tsx 분리.
   [1253 · 예산] 호환용 재수출도 걷었다 — 이 파일은 "use client" 경계라 재수출 하나가 비교함 코드(버튼 + 비교함 저장소 · 약 4KB)를
   단지 화면 첫 로드에 붙였다(아무도 여기서 가져가지 않는데도). 쓰는 곳은 원본(@/app/components/CompareTrayButton)에서 직접 가져온다. ===== */

/* [967 · 17] 같은 단지의 관심 버튼이 한 화면에 둘(히어로·하단 바) 있다.
   한쪽에서 토글하면 다른 쪽도 같은 상태를 말해야 하므로 window 이벤트로 맞춘다
   (compare-tray·recent-complexes 가 쓰는 "nuguzip:*" 이벤트 관례). */
const WATCHLIST_EVENT = "nuguzip:watchlist";
type WatchlistDetail = { complexId: string; watching: boolean };
/* [1219 · 28] 새로 담기 성공만(되돌리기 · 가입 뒤 마저 담기 · 다른 인스턴스 동기화는 아님) */
const WATCH_ADDED_EVENT = "nuguzip:watch-added";

/* [1057 · B1] 관심 해제가 **즉시 DELETE** 하고 "되돌리기"가 POST 로 새 행을 만들었다 — 크론 기준가(last_price_krw ·
   last_price_band)·담은 날짜가 사라져 한 주기 알림을 놓쳤다. /my/watchlist([1009 · H])와 같은 지연 삭제 제어기를 쓴다:
   토스트가 닫힌 뒤(5.5초) DELETE, 그 전 되돌리기는 타이머 취소뿐(서버 행 그대로). 제어기는 모듈에 하나 — 히어로·하단 바
   두 인스턴스(하단 바는 스크롤마다 다시 마운트)가 같은 기다림을 본다. 화면은 window 이벤트([967 · 17])로 맞춘다.
   페이지가 가려지면(pagehide · hidden) 기다리던 삭제를 keepalive 로 바로 보낸다. */
const WATCH_COMMIT_DELAY_MS = 5_500;
type WatchItem = { complexId: string; complexName: string };
type ShowToast = ReturnType<typeof useToast>["showToast"];
const watchSink: { toast: ShowToast | null } = { toast: null };
const lastRemoval = new Map<string, Removal<WatchItem>>();
let watchRemover: DeferredRemover<WatchItem> | null = null;

function syncWatching(complexId: string, watching: boolean): void {
  primeWatching(complexId, watching);
  window.dispatchEvent(new CustomEvent<WatchlistDetail>(WATCHLIST_EVENT, { detail: { complexId, watching } }));
}

async function getWatchRemover(): Promise<DeferredRemover<WatchItem>> {
  if (watchRemover) return watchRemover;
  /* [1057] 지연 삭제기는 처음 뺄 때 내려받는다 — /complex/[id] 첫 번들 상한(480KB)에 1KB 를 더 싣지 않기 위해 */
  const { createDeferredRemover } = await import("@/app/my/watchlist/deferred-remove");
  if (watchRemover) return watchRemover;
  const toast = (m: string) => watchSink.toast?.(m);
  watchRemover = createDeferredRemover<WatchItem>({
    delayMs: WATCH_COMMIT_DELAY_MS,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
    sendDelete: (complexId, keepalive) =>
      fetch(`/api/me/watchlist?complexId=${encodeURIComponent(complexId)}`, { method: "DELETE", keepalive })
        .then((r) => r.ok)
        .catch(() => false),
    sendRestore: async (item) => {
      const res = await fetch("/api/me/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      if (res.ok) return { ok: true };
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: j.error };
    },
    onDeleteFailed: (r) => {
      syncWatching(r.key, true);
      toast("관심 단지에서 빼지 못했어요 · 연결을 확인해 주세요");
    },
    onUndoLocal: (r) => {
      syncWatching(r.key, true);
      toast("다시 관심 단지에 담았어요");
    },
    onRestored: (r) => {
      syncWatching(r.key, true);
      toast("다시 담았어요 · 알림 기준가는 새로 잡혀요");
    },
    onRestoreFailed: (_r, error) => toast(error ? `되돌리지 못했어요. ${error}` : "되돌리지 못했어요. 다시 눌러 주세요"),
  });
  const flush = () => watchRemover?.flush(true);
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  return watchRemover;
}

/* ===== 관심 단지(팔로우) 버튼 =====
   2026-07-27 이전 단지 홈 제목 옆의 "+ 단지 팔로우" 는 onClick 이 없는
   <button> 이었다. 파란 글씨로 눌러 보라고 말해 놓고 아무 일도 안 했다.
   지도 패널(ComplexInfoPanel)은 같은 기능을 /api/me/watchlist 로 이미
   제대로 쓰고 있었다 — 같은 API 를 붙인다.

   [1009 · C] 액션 반응(토스 관례) — 예전엔 켜도 꺼도 버튼 글자만 바뀌었고(히어로는 10px 한 줄 문구, 하단 바는 토스트),
   실수로 뺀 관심 단지를 되돌릴 길이 없었다. 이제
     · 켤 때: 하트가 한 번 튄다(njn-pop-once — 키를 바꿔 다시 재생, 모션 최소화면 꺼짐) + 토스트,
     · 끌 때: 토스트 "관심 단지에서 뺐어요" + **되돌리기**([1057 · B1] 지연 삭제 취소 — 서버 행 그대로. 보낸 뒤면 다시 담는다),
     · 요청 중: 글자 "저장 중…" + aria-busy, 두 번 눌러도 한 번만 나간다(busyRef),
     · 실패: 원인 + 할 일을 토스트로("…담지 못했어요 — 잠시 후 다시 눌러 주세요").
   히어로·하단 바 두 인스턴스는 [967 · 17] window 이벤트로 같은 상태를 말한다(되돌리기도 같은 길). */
export function WatchlistButton({
  complexId,
  complexName,
  tone = "light",
  variant = "default",
}: {
  complexId: string;
  complexName: string;
  /** [962] 네이비 히어로 위에서는 한지 글자 */
  tone?: "light" | "dark";
  /** [967 · 17] "bar" = 모바일 하단 액션 바의 단추([1215 · 8] · [1218 · 27] 아이콘 + 글) · [1218 · 26] "icon" = 단지 머리의 아이콘 단추 */
  variant?: "default" | "bar" | "icon";
}) {
  const { promptSignup } = useSoftSignup();
  const { handleUpgradeResponse } = useUpgradePaywall();
  const { showToast } = useToast();
  const [watching, setWatching] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  /* 켤 때마다 1씩 — 하트를 감싼 span 의 key 라 바뀌면 애니메이션이 처음부터 다시 붙는다 */
  const [pop, setPop] = useState(0);
  const busyRef = useRef(false);
  /* [1046] 가입 뒤 관심 등록 마저 담기 — 비동기 콜백에서 최신 apply 를 부르기 위한 손잡이 */
  const applyRef = useRef<((target: boolean, opts?: { replay?: boolean }) => Promise<void>) | null>(null);

  /* [968 · 3] 세션이 비면 요청 없이 false, 있으면 단지별 공유 프라미스(30초) —
     히어로 버튼과 하단 바가 같은 왕복 하나를 나눠 받고, 하단 바가 스크롤마다
     다시 마운트돼도 요청이 또 나가지 않는다(watchlist-status.ts). */
  useEffect(() => {
    let cancelled = false;
    readWatching(complexId).then((w) => {
      if (cancelled) return;
      setWatching(w);
      /* [1046] 가입 전에 이 단지에서 관심 등록을 눌렀고(lib/client/pending-watch), 지금 로그인돼 있으면 한 번만 담는다 */
      if (!w && hasPendingWatch(complexId)) {
        void getSessionLite().then((s) => {
          if (cancelled || !s?.user?.email) return;
          if (takePendingWatch(complexId)) void applyRef.current?.(true, { replay: true });
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [complexId]);

  /* [967 · 17] 다른 인스턴스(히어로 ↔ 하단 바)의 토글을 받아 같은 상태로 */
  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<WatchlistDetail>).detail;
      if (d && d.complexId === complexId) setWatching(d.watching);
    };
    window.addEventListener(WATCHLIST_EVENT, onChange);
    return () => window.removeEventListener(WATCHLIST_EVENT, onChange);
  }, [complexId]);

  /* [1057 · B1] 토스트는 전역(Provider)이라 모듈 제어기가 마지막으로 마운트된 버튼의 showToast 를 빌려 쓴다 */
  useEffect(() => {
    watchSink.toast = showToast;
  }, [showToast]);

  /** 서버를 target 상태로 맞춘다 — 켜기는 POST, 끄기는 지연 DELETE(되돌리기 = 취소) */
  async function apply(target: boolean, opts: { replay?: boolean } = {}) {
    if (busyRef.current) return;
    if (!target) {
      /* [1057 · B1] 즉시 DELETE 대신 기다림만 건다 — 화면은 바로 꺼지고 서버 행은 토스트가 닫힌 뒤에 지운다 */
      const remover = await getWatchRemover();
      const removal = remover.remove(complexId, { complexId, complexName }, 0);
      if (!removal) return;
      lastRemoval.set(complexId, removal);
      setWatching(false);
      syncWatching(complexId, false);
      showToast("관심 단지에서 뺐어요", { label: "되돌리기", onClick: () => void remover.undo(removal) });
      return;
    }
    /* 기다리는 삭제가 있으면 새 행(POST)이 아니라 그 삭제를 취소한다 — 안 그러면 5.5초 뒤 타이머가 방금 담은 행을 지운다 */
    const pending = lastRemoval.get(complexId);
    if (pending && pending.state === "pending") {
      await (await getWatchRemover()).undo(pending);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/me/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complexId, complexName }),
      });
      if (res.status === 401) {
        /* [1046] 다시 담기 중 세션이 끊겼으면 가입 창을 또 띄우지 않는다 */
        if (opts.replay) return;
        /* [1046] 가입을 마치고 이 단지로 돌아오면 마저 담는다 */
        savePendingWatch(complexId, complexName);
        promptSignup({
          action: "watchlist_add",
          title: "관심 단지로 저장할까요?",
          /* [1046] 가입 이유를 한 문장으로 — 관심 단지 새 실거래 메일(watchlist-new-tx, 기본 켜짐)이 실제로 하는 일 */
          benefit: "가입하면 이 단지에 새 실거래가 올라올 때 메일로 알려 드려요. 임장 기록도 한곳에 모여요.",
          callbackUrl: `/complex/${complexId}`,
          /* [1052] 창을 닫으면(가입 거절) 마저 담기 기록도 버린다 */
          onDismiss: () => clearPendingWatch(),
        });
        return;
      }
      const j = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };
      if (handleUpgradeResponse(res.status, j)) {
        showToast(j.error ?? "관심 단지 한도에 도달했어요 — 다른 단지를 빼면 담을 수 있어요");
        return;
      }
      if (!res.ok) {
        showToast(j.error ?? "관심 단지에 담지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setWatching(true);
      syncWatching(complexId, true);
      setPop((n) => n + 1);
      /* [1219 · 28] 로그인 사용자가 방금 새로 담았다(POST 200 — 401 은 위에서 끝났다) — 머리 아래 "가격 알림도 받기 ›" 한 줄(WatchAlertHint) */
      window.dispatchEvent(new CustomEvent<string>(WATCH_ADDED_EVENT, { detail: complexId }));
      if (opts.replay) {
        showToast("가입 전에 누른 관심 등록을 마쳤어요 · 새 실거래가 올라오면 알려 드려요");
      } else {
        /* [1058] 푸시 모듈(lib/push/subscribe-client · 1058 에서 커짐)은 담기에 성공한 뒤에만 내려받는다 — /complex/[id] 첫 번들 상한 480KB.
           [968 · 46] 관심 등록의 뜻이 "시세 변동 알림"인데 그 자리에서 푸시를 권하지 않았다. 아직 묻지 않은
           (default) 브라우저에만 토스트 액션으로 권한다 — 권한 프롬프트는 액션 탭(사용자 제스처)에서만 열린다. */
        const push = await import("@/lib/push/subscribe-client").catch(() => null);
        if (push && push.canOfferPush()) {
          showToast("관심 단지에 담았어요 · 실거래가 변동을 푸시로도 받을 수 있어요", {
            label: "푸시로 받기",
            onClick: () => {
              void push.subscribeToPush().then((r) => {
                const m = push.pushResultMessage(r);
                if (m) showToast(m);
              });
            },
          });
        } else {
          showToast("관심 단지에 담았어요 · 실거래가 변동을 알려 드려요");
        }
      }
    } catch {
      showToast("네트워크 오류로 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    applyRef.current = apply;
  });

  const heart = (size: number) => (
    <span key={pop} className={`inline-flex ${pop > 0 ? "njn-pop-once" : ""}`} aria-hidden="true">
      <Icon name="heart" size={size} className={watching ? "fill-current" : ""} />
    </span>
  );
  const label = busy ? "저장 중…" : watching ? "관심 단지" : "관심 등록";

  if (variant !== "default") {
    /* [1222 · 24] "bar" 는 이제 판 하나(MobileActionBar 의 유리판) 안의 단추 — 제 유리 · 그림자를 걷고 44px(h-11) · gap-0.5 로(바의 다른 아이콘 단추와 같은 꼴).
       [1215 · 8] 하단 단추 줄의 단추([1219 · 29] 52px · 아이콘 위 글 아래 gap-1 — MobileActionBar 와 같은 꼴) · [1218 · 27] 아이콘 아래 짧은 글 "관심"(아이콘만으로는 뜻을 몰랐다) ·
       [1218 · 26] "icon" = 단지 머리의 둥근 아이콘 단추(44px · 이름은 aria-label · title) */
    const bar = variant === "bar";
    return (
      <button
        type="button"
        onClick={() => void apply(!watching)}
        disabled={busy}
        aria-pressed={watching === true}
        aria-busy={busy}
        aria-label={watching ? "관심 단지에서 빼기" : "관심 단지로 저장"}
        title={label}
        className={`press inline-flex shrink-0 items-center justify-center disabled:opacity-60 ${
          bar ? "h-11 min-w-11 flex-col gap-0.5 rounded-xl px-1.5" : "size-11 rounded-full border border-line bg-surface"
        } ${watching ? "text-brand-red" : "text-text-1"}`}
      >
        {heart(18)}
        {bar && <span className="t-caption font-bold leading-none">관심</span>}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void apply(!watching)}
      disabled={busy}
      aria-pressed={watching === true}
      aria-busy={busy}
      aria-label={watching ? "관심 단지에서 빼기" : "관심 단지로 저장"}
      className={`press inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold disabled:opacity-60 ${
        tone === "dark"
          ? watching
            ? "brand-photo-chip"
            : "bg-brand-hanji text-brand-hanji-ink"
          : watching
            ? "border border-line bg-surface text-ink"
            : "border border-primary/30 bg-primary-soft text-primary"
      }`}
    >
      {heart(14)}
      {label}
    </button>
  );
}

/* [1219 · 28] 관심 등록 뒤 한 줄 권유 — "가격 알림도 받기 ›"(관심 단지 화면의 알림 범위 칸 · AlertRangeEditor).
   로그인 사용자가 이 단지를 **새로** 담았을 때만(WATCH_ADDED_EVENT · 비로그인 GuestWatchGate 는 이 이벤트를 내지 않는다) ·
   단지마다 한 번(이 기기 localStorage — 막혀 있으면 이번 화면에서만 한 번). 서버 HTML 에는 없다(붙은 뒤 이벤트로만 선다). */
const ALERT_HINT_KEY = "nz_alert_hint_seen";
export function WatchAlertHint({ complexId }: { complexId: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== complexId) return;
      let seen: string[] = [];
      try {
        seen = JSON.parse(localStorage.getItem(ALERT_HINT_KEY) ?? "[]") as string[];
        if (!Array.isArray(seen)) seen = [];
        if (seen.includes(complexId)) return;
        localStorage.setItem(ALERT_HINT_KEY, JSON.stringify([...seen.slice(-49), complexId]));
      } catch {
        /* 저장소가 막혀 있어도 이번엔 보여 준다 */
      }
      setShow(true);
    };
    window.addEventListener(WATCH_ADDED_EVENT, on);
    return () => window.removeEventListener(WATCH_ADDED_EVENT, on);
  }, [complexId]);
  if (!show) return null;
  return (
    <p className="rise-in m-0 mt-2 t-sub" role="status">
      {/* 토스트가 "담았어요"를 이미 말한다 — 여기는 다음 할 일 한 줄만 */}
      <Link href="/my/watchlist" className="tap-line inline-flex min-h-6 items-center gap-1 font-bold text-primary no-underline">
        <Icon name="bell" size={14} />
        가격 알림도 받기 ›
      </Link>
    </p>
  );
}

/* [970 · B-17] "노트" 탭의 내용은 동네이야기(board_posts) 글이라 라벨을 "이야기"로 —
   임장노트는 아래 기록 묶음(ComplexRecordsSection · [1108])이 따로 그린다. ?tab= id(notes)는 그대로
   둔다(공유·북마크 호환). */
/* [1009 · C] "시세" → "실거래" — 이 탭의 숫자는 전부 국토부 실거래 신고분이다(단지 단위 시세 원천 없음, 표기 표준).
   주소 id(price)는 그대로라 공유·북마크(?tab=price)는 계속 이 탭을 연다. */
/* [1218 · 31] 탭 다섯 → 셋(요약 · 실거래 · 노트). 이야기(동네이야기 글) + 내 기록(내 임장노트) = 노트 · 매물은 요약 아래(등록 매물이 있을 때만 카드).
   예전 주소(?tab=listings · ?tab=mine)는 그 내용이 옮겨 간 탭을 연다(TAB_ALIASES). */
const TABS = ["요약", "실거래", "노트"] as const;
type Tab = (typeof TABS)[number];
const DEFAULT_TAB: Tab = "요약";

/* [967 · 14] ?tab= 값 — 주소에 실리는 건 한글 라벨이 아니라 이 id 다(공유·북마크에
   퍼센트 인코딩된 한글이 실리지 않게). 모르는 값·없음 → 기본 탭. */
const TAB_IDS: Record<Tab, string> = {
  요약: "summary",
  실거래: "price",
  노트: "notes",
};
/* [1218 · 31] 걷은 탭의 예전 id → 옮겨 간 탭(공유 · 북마크 호환) */
const TAB_ALIASES: Record<string, Tab> = { listings: "요약", mine: "노트" };

function tabFromId(id: string | null): Tab {
  if (!id) return DEFAULT_TAB;
  return TABS.find((t) => TAB_IDS[t] === id) ?? TAB_ALIASES[id] ?? DEFAULT_TAB;
}

/** 현재 주소의 ?tab= 을 읽는다 — 마운트 뒤에만 부른다(프리렌더 HTML 은 기본 탭) */
function readTabFromLocation(): Tab {
  try {
    return tabFromId(new URLSearchParams(window.location.search).get("tab"));
  } catch {
    return DEFAULT_TAB;
  }
}

/** ?tab= 만 바꾼 주소(다른 파라미터·해시는 보존). 기본 탭이면 파라미터를 지운다. */
function hrefWithTab(tab: Tab): string {
  const usp = new URLSearchParams(window.location.search);
  if (tab === DEFAULT_TAB) usp.delete("tab");
  else usp.set("tab", TAB_IDS[tab]);
  const s = usp.toString();
  return `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`;
}

/* TradeRow·deltaClass 는 [968 · 4] 에서 ./TradeRow.tsx 로 옮겼다(시세 탭과 공유). */

export function ComplexHubTabs({
  aiTitle,
  aiBody,
  listingsLabel,
  tradesWire,
  notes,
  notesFailed = false,
  notesWriteHref,
  listings,
  priceChart,
  latestAvgManwon,
  complexId,
  complexName,
  noteHref,
  altComplexId,
  priceRegion,
  loanRegion,
  deals = [],
  dealsFailed = false,
  tradeDeltas,
  summaryDeals = true,
  summaryTiles,
}: {
  aiTitle: string;
  aiBody: string;
  /** [1107] 요약 숫자 칸(lib/complex/summary-tiles) — 두 칸 이상이면 문단 대신 칸으로 그린다 */
  summaryTiles?: readonly SummaryTile[];
  listingsLabel: string;
  /** [1091] 월별 집계의 압축 행 — 여기서 HubTrade[] 로 편다(표기 · 전월비 계산은 lib/complex/hub-trades 그대로) */
  tradesWire: HubTradeWire[];
  notes: HubNote[];
  /** 조회 자체가 실패했는지 — "아직 없어요"와 "지금 못 불러왔어요"는 다른 말이다. */
  notesFailed?: boolean;
  /** 이 단지에 연결된 글을 쓰러 가는 주소 (/town/write?complex=…) */
  notesWriteHref?: string;
  listings: HubListing[];
  /** [968 · 4] 서버(page.tsx)가 그린 PriceTrendChart — 요약·시세 탭이 같은 엘리먼트를 쓴다.
   *  시계열이 2개월 미만이면 null. 클라이언트로 점 배열·차트 코드를 보내지 않는다. */
  priceChart: ReactNode;
  /** 가장 최근 달 평균 매매가(만원) — 계산기 프리필용. 없으면 0. */
  latestAvgManwon: number;
  /** 순수 단지 id — 내 기록 API 조회 키·지도 딥링크(/map?complexId=) */
  complexId?: string;
  /** 계산기 프리필의 출처 표기용 단지명 (D69) */
  complexName?: string;
  /** [967 · 15] 임장노트 프리필 주소 — 페이지의 다른 CTA 와 같은 값 */
  noteHref?: string;
  /** [967 · 15] 같은 단지의 다른 표기 id(대장 매칭 시 kapt.…) — 내 기록 조회에 함께 쓴다 */
  altComplexId?: string;
  /** [970 · B-39] 시세 탭 "AI 시세 분석 보기"에 실을 지역("서울 중랑구") — 없으면 지역 없이 */
  priceRegion?: string;
  /** [1008] 계산기 지역(regulated·capital·other) — 서버가 lib/finance/loan-rules 로 정한 값. 없으면 사용자가 고른다 */
  loanRegion?: string;
  /** [1009 · C] 최근 실거래 한 건 단위(최신순, 최대 60) — [계약월, 일, 만원, 전용㎡, 층] */
  deals?: readonly DealTuple[];
  /** [1009 · C] 실거래 조회 실패 — "없음"과 다른 문장으로 */
  dealsFailed?: boolean;
  /** [1009 · C 리뷰] 월별 줄(전체)의 등락 기준 — 서버가 month-delta 로 센 값(요약 탭 미리보기 줄). 라우트 번들에 계산 코드를 싣지 않는다 */
  tradeDeltas?: Record<string, MonthDeltaView>;
  /** [1024] 요약 탭의 최근 실거래 목록 — 본문(최근 실거래 표)이 같은 목록을 이미 보여 주면 false(같은 사실 두 곳 금지). 실거래 탭은 그대로 */
  summaryDeals?: boolean;
}) {
  /* [1036 · 밀도] 요약 글 = 첫 문장 + 나머지(접힘). 문장 경계는 첫 ". "(마침표 + 공백 — "9.9억" 같은 소수점은 공백이 없다) */
  const trades: HubTrade[] = useMemo(() => fromHubTradeWire(tradesWire), [tradesWire]);
  const aiCut = aiBody.indexOf(". ");
  const aiLead = aiCut > 0 ? aiBody.slice(0, aiCut + 1) : aiBody;
  const aiRest = aiCut > 0 ? aiBody.slice(aiCut + 1).trim() : "";
  /* SSR·첫 하이드레이션은 언제나 기본 탭 — 프리렌더 HTML 과 정확히 일치해야 한다.
     주소의 ?tab= 은 마운트 뒤에 읽는다([967 · 14]). useSearchParams 를 쓰지 않는 이유:
     프리렌더 페이지에서는 가장 가까운 Suspense 경계까지 서버 HTML 을 비운다
     (/town/news 실측 — ListingsListClient·QnaListClient 주석 참고). */
  const [tab, setTabState] = useState<Tab>(DEFAULT_TAB);

  useEffect(() => {
    setTabState(readTabFromLocation());
    /* 뒤로/앞으로 — ?tab= 이 다른 항목으로 돌아오면 그 탭을 편다 */
    const onPop = () => setTabState(readTabFromLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /* 탭 전환은 replaceState — router.replace 는 같은 경로라도 RSC 페이로드를 다시
     받고(ISR 페이지라도 왕복 하나) loading.tsx 가 끼어들 수 있다. 검색 페이지
     (search-client.tsx)와 같은 방식. Next 14.1+ 는 history API 호출을 라우터와
     동기화하므로 usePathname/useSearchParams 를 쓰는 다른 컴포넌트도 새 값을 본다. */
  const setTab = (next: Tab) => {
    setTabState(next);
    try {
      window.history.replaceState(null, "", hrefWithTab(next));
    } catch {
      /* history 접근이 막힌 환경(iframe 등) — 탭은 바뀌고 주소만 못 바꾼다 */
    }
  };

  /* latestAvgManwon 은 서버(page.tsx)가 계산해 넘긴다 — 시세 탭 필터·정렬 상태는
     [968 · 4] PriceTab.tsx 로 옮겼다(탭이 열릴 때만 내려받는 청크). */

  /* [1107] 요약 탭의 "내 기록 · 임장노트 회차별 모음 · 내 기록 열기 ›" 카드는 걷었다 — 바로 위 탭 줄의 "내 기록" 탭과 같은 입구가
     한 화면에 둘이었다(같은 사실 두 곳). 탭은 그대로. */
  return (
    /* [968 · 2] fold — 767px 이하에서 이 안의 rise-in-* 리빌을 끈다(globals.css 의
       `.fold [class^="rise-in"]`). 탭 줄·기본 탭 본문은 첫 화면 안에 있어 지연 리빌이
       LCP 후보의 표시를 늦추기만 한다. 다른 탭 본문도 같은 자리에 뜨므로 함께 끈다. */
    <div className="fold flex flex-col gap-3">
      {/* 탭 칩([1218 · 31] 셋) — [967 · 14] tablist/tab 의미론 + 선택 상태.
          [968 · 34] `chip` — 보이는 높이(≈37px)는 그대로 두고 터치 기기에서만 히트 영역을
          44px 로 넓힌다(globals.css `button.chip::after`, pointer: coarse). `.chip` 이
          font-weight 600 을 강제하므로 선택 탭의 700 은 `font-bold!` 로 지킨다. */}
      <div className="rise-in-2 flex flex-wrap gap-1.5 t-body" role="tablist" aria-label="단지 정보 탭">
        {/* [1055] 탭 ↔ 판을 id 로 잇고(aria-controls/labelledby) ←/→ 로 옮긴다 — 전엔 role 만 있어 보조기기가 둘을 못 이었다 */}
        {TABS.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`hub-tab-${i}`}
            aria-selected={tab === t}
            aria-controls="hub-tabpanel"
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
              setTab(next);
              document.getElementById(`hub-tab-${TABS.indexOf(next)}`)?.focus();
            }}
            className={`chip px-3.5 py-2 transition-colors ${
              /* [970 · B-06] 네이비 탭 글자 text-surface → text-on-dark(다크에서 안 보였다) */
              tab === t
                ? "bg-brand-navy font-bold! text-on-dark"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* ===== 요약 ===== */}
      {tab === "요약" && (
        <div className="rise-in-3 flex flex-col gap-3" id="hub-tabpanel" aria-labelledby={`hub-tab-${TABS.indexOf(tab)}`} role="tabpanel">
          {/* [1009 · C] 예전엔 "AI" 표식이 붙은 패널(AIPanel)이었는데 AI 가 쓴 글이 아니라 공공데이터를 규칙으로 이은
              문장이다 — AI 분석 결과 요약과 같은 이름("공공데이터 자동 계산")으로 적는다. */}
          <div className="card flex flex-col gap-1.5 rounded-lg px-[15px] py-3.5">
            {/* [1220] 소유자 "이런 문구는 생략" — 「공공데이터 자동 계산」 꼬리표를 뺐다(출처는 푸터) */}
            {/* [1230 · B6] 탭 이름("요약")과 같은 카드 제목은 그리지 않는다 — 탭 바로 아래 "요약"이 두 번 */}
            {aiTitle && <span className="t-body font-bold text-ink">{aiTitle}</span>}
            {summaryTiles && summaryTiles.length >= 2 ? (
              /* [1107] 숫자 칸 — 열 조각을 이은 세 줄 문단 대신(준공 · 세대 · 전세가율은 위 개요 · 전세가율 카드가 말한다) */
              <>
                <dl className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-4">
                  {summaryTiles.map((t) => (
                    <div key={t.key} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-bg px-3 py-2.5" title={t.title}>
                      <dt className="t-caption text-text-3">{t.label}</dt>
                      <dd
                        className={`t-section t-num ${t.tone === "up" ? "text-up" : t.tone === "down" ? "text-down" : "text-ink"}`}
                      >
                        {t.value}
                      </dd>
                      {t.sub ? <dd className="truncate t-caption text-text-3">{t.sub}</dd> : null}
                    </div>
                  ))}
                </dl>
                <FooterNote label="요약">국토교통부 실거래 · 투자 권유 아님 · 현장 확인 후 판단</FooterNote>
              </>
            ) : (
              <>
                {/* [1036 · 밀도] 첫 문장만 본문 — 나머지 사실 낱말은 접힘(위 data-ai-summary 와 같은 글이라 폰에서 두 번 읽히던 6줄) */}
                <p className="break-words t-body leading-[1.6] text-text-1">{aiLead}</p>
                {aiRest && <Fineprint label="기준 · 출처">{aiRest}</Fineprint>}
              </>
            )}
          </div>
          {priceChart}
          {!summaryDeals ? null : deals.length > 0 ? (
            /* [1009 · C] 월별 평균 줄(8.4억 · N건 · 최저~최고) → 한 건 단위(계약일 · 전용 · 층 · 거래가, 네이버 관례).
               "전체 보기"는 실거래 탭(면적대 필터·월별 평균 표)으로 — 예전엔 누를 수 없는 글자("시세 탭에서 전체")였다. */
            <div className="card flex flex-col gap-2 rounded-lg px-3.5 py-3">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="t-sub font-bold text-text-2">
                  최근 실거래 <span className="tabular-nums">{Math.min(deals.length, 8)}건</span>
                </span>
                {/* [1009 · C 리뷰] 문장 속 링크가 아니라 혼자 서 있는 조작 — 40px(주요 조작). 줄 높이는 -my 로 그대로 */}
                <button
                  type="button"
                  onClick={() => setTab("실거래")}
                  className="press -my-2 inline-flex min-h-10 items-center px-1 t-sub font-bold text-primary"
                >
                  전체 보기 ›
                </button>
              </div>
              <DealList deals={deals.slice(0, 8)} />
              <FooterNote label="최근 거래">국토교통부 실거래가 · 해제 신고 제외 · 한 건 금액 그대로</FooterNote>
            </div>
          ) : trades.length > 0 ? (
            <div className="card flex flex-col rounded-lg px-3.5 py-2">
              <div className="flex items-baseline justify-between px-0.5 py-1.5">
                {/* [1009 · C 리뷰] 줄 수("N개월")는 거래 있는 달 수라 기간처럼 읽혔다 — 무엇의 평균인지(면적 혼합)와 등락 기준만 적는다.
                    기준은 앞 줄 — 모든 앞 줄이 전달이면 "전월 대비", 아니면 "앞 거래 달 대비"(빈 달 다음 줄엔 기준 달이 붙는다) */}
                <span className="min-w-0 t-sub font-bold text-text-2">
                  월평균 · 면적 혼합 ·{" "}
                  {trades
                    .slice(0, 18)
                    .every((t) => !tradeDeltas?.[t.ym]?.basis || tradeDeltas?.[t.ym]?.adjacent)
                    ? "전월 대비"
                    : "앞 거래 달 대비"}
                </span>
                <button
                  type="button"
                  onClick={() => setTab("실거래")}
                  className="press -my-2 inline-flex min-h-10 items-center px-1 t-caption font-bold text-primary"
                >
                  실거래 탭에서 전체 ›
                </button>
              </div>
              {/* [1015 · 규칙 I] 월별 실거래 줄 = blue 리퀴드 판(TradeRow 가 제 px 를 가져 판의 px 는 끈다) */}
              <div className="lq-panel overflow-hidden px-0!" data-tone="blue">
                {/* [967 · 18] key = yyyymm — 월별 집계라 목록 안에서 유일하다 */}
                {trades.slice(0, 18).map((t, i) => (
                  <TradeRow key={t.ym} t={t} dv={tradeDeltas?.[t.ym]} divider={i > 0 ? "top" : "none"} />
                ))}
              </div>
            </div>
          ) : (
            <div className="card rounded-lg px-[15px] py-6 text-center t-body text-text-3">
              {dealsFailed
                ? "실거래 불러오기 실패 · 잠시 후 다시"
                : "신고된 국토교통부 실거래 없음"}
            </div>
          )}
          {notes.length > 0 && (
            <div className="card flex flex-col gap-1.5 rounded-lg px-3.5 py-2.5">
              <div className="px-0.5 t-sub font-bold text-text-2">
                단지 이야기 미리보기 · {notes.length}건
              </div>
              {notes.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl bg-bg px-3 py-2"
                >
                  <div className="truncate t-sub font-bold text-ink">{n.title}</div>
                  <div className="mt-0.5 flex justify-between gap-2 t-caption text-text-3">
                    <span className="truncate">{n.author}</span>
                    <span className="shrink-0 font-bold text-primary">{n.score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* [1218 · 31] 매물 탭 → 요약 아래 카드(등록 매물이 있을 때만 — 없으면 빈 카드를 세우지 않는다) */}
          {listings.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="px-1 text-xs font-bold text-text-3">{listingsLabel}</div>
              {listings.map((l) => (
                <div
                  key={l.id}
                  /* [1012 · 규칙 9] 끌어올린 매물의 파란 테두리·빨간 배지 제거 — 나우블루는 CTA·링크 전용, 배지는 사실 명사만.
                     끌어올림은 정렬 순서로만 드러난다(store-db 가 boost_until 순으로 준다 — l.urgent 는 화면에 쓰지 않는다). */
                  className="card flex flex-col gap-1.5 rounded-2xl px-[15px] py-3.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-bg chip-pad t-sub font-medium text-text-2">
                      {l.badge}
                    </span>
                    <span className="t-body font-bold text-ink">{l.price}</span>
                    {l.priceNote && (
                      <span className="text-xs font-bold text-primary">{l.priceNote}</span>
                    )}
                  </div>
                  <div className="text-xs text-text-2">{l.meta}</div>
                  <div className="t-sub text-text-3">{l.agent}</div>
                </div>
              ))}
              {/* 예전엔 맨 /map — 단지 맥락이 통째로 사라져 전국 지도가 떴다 */}
              <Link
                href={complexId ? `/map?complexId=${encodeURIComponent(complexId)}` : "/map"}
                className="btn-soft rounded-xl p-3 text-center t-body"
              >
                {complexName ?? "이 단지"} 주변 매물 지도에서 보기
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ===== 시세 ===== [968 · 4] 본문은 PriceTab.tsx(동적 청크) — 필터·정렬·전체 표 */}
      {tab === "실거래" && (
        <div className="rise-in-3 flex flex-col gap-2.5" id="hub-tabpanel" aria-labelledby={`hub-tab-${TABS.indexOf(tab)}`} role="tabpanel">
          <PriceTab
            trades={trades}
            deals={deals}
            latestAvgManwon={latestAvgManwon}
            complexName={complexName}
            priceChart={priceChart}
            region={priceRegion}
            loanRegion={loanRegion}
          />
        </div>
      )}

      {/* ===== 노트 ===== [1218 · 31] 내 기록(내 임장노트 · [967 · 15] 탭이 열릴 때 클라이언트가 읽는다) → 단지 이야기(동네이야기 글) */}
      {tab === "노트" && (
        <div className="rise-in-3 flex flex-col gap-2.5" id="hub-tabpanel" aria-labelledby={`hub-tab-${TABS.indexOf(tab)}`} role="tabpanel">
          {complexId ? (
            <MyRecordsTab
              complexId={complexId}
              altComplexId={altComplexId}
              complexName={complexName ?? "이 단지"}
              noteHref={noteHref ?? "/notes/new"}
            />
          ) : (
            <div className="card rounded-lg px-[15px] py-6 text-center t-body text-text-3">
              이 단지의 기록은 단지 id 가 있어야 찾을 수 있어요
            </div>
          )}
          <div className="px-1 pt-1 t-sub font-bold text-text-2">단지 이야기</div>
          {notes.length === 0 && (
            <div className="card rounded-lg px-[15px] py-6 text-center t-body text-text-3">
              {notesFailed ? (
                /* [1015 · 규칙 D] 오류 한 줄 */
                "이야기 불러오기 실패 · 잠시 후 다시"
              ) : (
                /* [970 · B-17] 이 목록은 동네이야기 글 — "임장노트가 없다"고 적으면 아래
                   임장노트 섹션과 어긋난다 */
                /* [1012 · 규칙 6] 어디서(단지명) */
                `${complexName ?? "이 단지"} 이야기 없음`
              )}
            </div>
          )}
          {notes.map((n) => (
            <div
              key={n.id}
              /* [1009 · C] 누를 수 없는 카드라 .tile(호버 들림·눌림)을 뺐다 — 눌리는 척하면 죽은 컨트롤처럼 읽힌다 */
              className="card flex flex-col gap-0.5 rounded-lg px-3.5 py-3"
            >
              <div className="t-body font-bold text-ink">{n.title}</div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className="t-sub text-text-3">{n.author}</span>
                <span className="t-sub font-bold text-primary">{n.score}</span>
              </div>
            </div>
          ))}
          {/* [1015 · 규칙 J] 채움 파랑은 화면당 1개(히어로 아래 "임장노트 쓰기") — 여기는 outline */}
          {notesWriteHref && !notesFailed && (
            <Link
              href={notesWriteHref}
              className="btn-outline rounded-xl p-3 text-center t-body"
            >
              {complexName ?? "이 단지"} 이야기 쓰기
            </Link>
          )}
          {/* [970 · B-17] 탭 내용(동네이야기)과 같은 곳으로 — 예전엔 /notes(임장노트)로 보냈다 */}
          <Link href="/town" className="btn-soft rounded-xl p-3 text-center t-body">
            동네이야기 모두 보기
          </Link>
        </div>
      )}
    </div>
  );
}
