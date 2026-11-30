"use client";
/* [1219 · 46] 오류 화면 — 사람이 "다시 시도"를 누르기 전에 첫 그림 뒤 1.5초에 한 번만 저절로 다시 받는다.
   운영 오류 대부분은 몇 초짜리 DB 포화 · 순간 네트워크라(1051 실측) 한 번 더 받으면 대개 그려진다.
   고리 막기: 같은 주소는 2분에 한 번(sessionStorage) · 저장소가 막혀도 이 탭 안에서는 모듈 기억으로 한 번 · 한 화면 마운트당 한 번(ref).
   배포 직후 옛 청크 실패는 따로 한 번 새로고침하므로(reloadOnceOnChunkFailure) 여기서는 건너뛴다.
   app/error.tsx · app/components/AreaError(구역 오류 여덟 곳 이상) · app/global-error.tsx 가 같은 훅을 쓴다. */
import { startTransition, useEffect, useRef, useState } from "react";
import { isChunkLoadFailure } from "./error-report";

export const AUTO_RETRY_DELAY_MS = 1500;
export const AUTO_RETRY_WINDOW_MS = 120_000;
export const AUTO_RETRY_KEY_PREFIX = "nz:auto-retry:";

/* sessionStorage 가 막힌 탭(사생활 창 일부) — 모듈이 살아 있는 동안은 같은 규칙을 여기 기억한다 */
const memo = new Map<string, number>();

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** 이 주소에서 저절로 다시 받아도 되는가 — 되면 시각을 남기고 true(한 번 쓰면 2분 동안 false) */
export function claimAutoRetry(path: string, now: number, store: KV | null, mem: Map<string, number> = memo): boolean {
  const key = AUTO_RETRY_KEY_PREFIX + path;
  let last = mem.get(key) ?? 0;
  try {
    if (store) last = Math.max(last, Number(store.getItem(key) || 0) || 0);
  } catch {
    /* 읽기 실패 — 모듈 기억만 */
  }
  if (now - last < AUTO_RETRY_WINDOW_MS) return false;
  mem.set(key, now);
  try {
    store?.setItem(key, String(now));
  } catch {
    /* 쓰기 실패 — 모듈 기억이 막는다 */
  }
  return true;
}

/** 저절로 한 번 다시 받는 중이면 true(그동안 화면 문구를 "다시 불러오는 중"으로). refresh 는 서버 렌더 오류용(router.refresh) */
export function useAutoRetryOnce(
  error: (Error & { digest?: string }) | null | undefined,
  reset: () => void,
  refresh?: () => void,
): boolean {
  const [retrying, setRetrying] = useState(false);
  /* idle → armed(타이머 대기) → done | skip. 개발 모드 StrictMode 의 effect 두 번 실행에도 판정은 한 번 · 타이머는 다시 건다 */
  const phase = useRef<"idle" | "armed" | "done" | "skip">("idle");
  /* 최신 콜백을 ref 로 — reset · refresh 가 렌더마다 새로 와도 타이머를 다시 걸지 않는다 */
  const fns = useRef({ reset, refresh });
  useEffect(() => {
    fns.current = { reset, refresh };
  });

  useEffect(() => {
    if (phase.current === "idle") {
      let ok = false;
      try {
        if (!isChunkLoadFailure(error?.message, error?.name)) {
          let store: KV | null = null;
          try {
            store = window.sessionStorage;
          } catch {
            store = null;
          }
          ok = claimAutoRetry(window.location.pathname, Date.now(), store);
        }
      } catch {
        ok = false;
      }
      phase.current = ok ? "armed" : "skip";
      if (ok) setRetrying(true);
    }
    if (phase.current !== "armed") return;
    const t = window.setTimeout(() => {
      phase.current = "done";
      setRetrying(false);
      startTransition(() => {
        fns.current.refresh?.();
        fns.current.reset();
      });
    }, AUTO_RETRY_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [error]);

  return retrying;
}
