"use client";

/* [OPT-43] 전역 클라이언트 에러 수집 — 렌더 없음. 같은 메시지는 세션당 1회만
   보내 도배를 막는다(서버에도 IP 레이트리밋이 한 겹 더 있다). */
import { useEffect } from "react";
import { isBenignClientError, reloadOnceOnChunkFailure } from "@/lib/client/error-report";

/* [1222 · 5] 배포 직후 옛 탭이 지연 로드 조각(next/dynamic · import())을 못 받으면 오류 경계가 아니라 여기(전역 error ·
   unhandledrejection)로 떨어진다 — 운영 7일 ChunkLoadError 16회. 오류 경계와 같은 규칙(화면당 세션 1회)으로 새로고침한다.
   입력 중(포커스가 입력칸)이면 새로고침하지 않는다 — 쓰던 글을 날리지 않게. */
/* [1230 · A7] 새로고침을 걸었으면 true — 그때는 보고하지 않는다(새로고침이 고치는 일) */
function maybeReload(err: { message?: unknown; name?: unknown } | null | undefined): boolean {
  try {
    const a = document.activeElement as HTMLElement | null;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return false;
  } catch {
    /* 문서 접근 불가 — 그대로 진행 */
  }
  return reloadOnceOnChunkFailure(err);
}

export function ClientErrorReporter() {
  useEffect(() => {
    const seen = new Set<string>();
    const send = (message: string, stack?: string) => {
      /* [1254 · 10] ResizeObserver 루프 알림 · 내용 없는 다른 출처 "Script error." 는 보내지 않는다(lib/client/error-report) */
      if (isBenignClientError(message, stack)) return;
      const key = message.slice(0, 120);
      if (seen.has(key) || seen.size > 20) return;
      seen.add(key);
      try {
        const body = JSON.stringify({
          message,
          stack,
          path: window.location.pathname,
        });
        if (navigator.sendBeacon) {
          navigator.sendBeacon("/api/metrics/client-error", new Blob([body], { type: "application/json" }));
        } else {
          void fetch("/api/metrics/client-error", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            keepalive: true,
          });
        }
      } catch {
        /* 계측 실패는 무시 */
      }
    };
    const onError = (e: ErrorEvent) => {
      if (maybeReload({ message: e.message, name: e.error?.name })) return;
      send(e.message || "unknown error", e.error?.stack);
    };
    const onReject = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      if (maybeReload(r instanceof Error ? { message: r.message, name: r.name } : { message: r })) return;
      send(
        r instanceof Error ? r.message : typeof r === "string" ? r : "unhandled rejection",
        r instanceof Error ? r.stack : undefined,
      );
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);
  return null;
}
