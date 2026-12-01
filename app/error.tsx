"use client";

import { useEffect } from "react";
import Link from "@/app/components/IntentLink";
import { useRouter } from "next/navigation";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { chunkReloadStarted, isChunkLoadFailure, reportClientError } from "@/lib/client/error-report";
import { useAutoRetryOnce } from "@/lib/client/auto-retry";

/**
 * G10: 라우트 세그먼트 에러 바운더리 — 지금까지 없어서, 렌더 중 예외가 나면
 * Next 기본 화면(영문)만 떴다. 실패를 "데이터 없음"처럼 보이게 하지 않고,
 * 무엇이 안 됐는지 + 다시 시도 경로를 한국어로 보여준다.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  /* [1025 · #30] 배포 직후 옛 청크를 든 탭은 "Loading chunk … failed" 로 이 화면을 본다(2026-09-28 프로덕션 2회 관측).
     코드 문제가 아니라 파일이 바뀐 것이므로 한 번만 새로고침한다 — 같은 세션에서 두 번째면 그대로 보여 준다(무한 새로고침 방지). */
  useEffect(() => {
    try {
      /* [1230 · A7] 판정을 공용(isChunkLoadFailure)으로 — 예전 이 화면의 정규식은 CSS 청크 · 파이어폭스 · 사파리 문구와
         이름만 ChunkLoadError 인 경우를 놓쳤다. 새로고침을 걸었으면 보고하지 않는다(새로고침이 고치는 일 — 아래 보고 effect). */
      if (!isChunkLoadFailure(error?.message, error?.name)) return;
      const key = "nz:chunk-reload:" + window.location.pathname;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, String(Date.now()));
      chunkReloadStarted.add(error);
      window.location.reload();
    } catch {
      /* noop */
    }
  }, [error]);

  /* [1051 · 단지 화면 시간 초과] 운영 실측(10-02~10-08): /complex/[id] "단지 정보 조회 시간 초과(4초)" 25회 · 같은 순간
     /region/[id] 곁다리 조회 동시 실패 — 원인은 화면이 아니라 몇 초짜리 DB 포화다(평시 15ms 조회). 사람이 "다시 시도"를
     누르기 전에 한 번만 저절로 다시 받는다.
     [1219 · 46] 단지 · 지역 화면만(2.5초) → 모든 오류 화면 · 1.5초 · 같은 주소 2분에 한 번(lib/client/auto-retry — 구역 오류 화면과 같은 훅).
     두 번째 실패면 이 화면 그대로 · 단추는 "다시 시도" 하나. */
  const router = useRouter();
  const retrying = useAutoRetryOnce(error, reset, () => router.refresh());

  useEffect(() => {
    // 서버 모니터링 싱크로 전달(실패해도 무시 — 에러 화면이 또 깨지면 안 된다)
    // [1027 · 제안 28] 브라우저 스택·오류 이름·빌드 표식을 같이 싣는다(lib/client/error-report)
    if (chunkReloadStarted.has(error)) return;
    reportClientError(error, "route");
  }, [error]);

  return (
    /* [1054] id="main-content" — 헤더 "본문으로 건너뛰기"가 오류 화면에서도 닿게 · 링크는 tap-line(폰 32px) */
    <main id="main-content" className="mx-auto flex min-h-[60vh] w-full max-w-[520px] flex-col items-center justify-center gap-4 px-6">
      <ErrorState
        /* [1028 · 제안 3·12] 오류 문구 표준 — "불러오지 못했어요" + "잠시 후 다시 시도해 주세요." */
        title={retrying ? "다시 불러오는 중" : "화면 불러오기 실패"}
        desc={retrying ? "잠시만 · 자동으로 한 번 더" : "잠시 후 다시 시도해 주세요."}
        cause={error.digest ? `오류 코드 ${error.digest}` : undefined}
        onRetry={reset}
        retryLabel="다시 시도"
        className="w-full"
      />
      <div className="flex gap-2 t-body">
        <Link href="/" className="tap-line font-bold text-primary">
          홈으로
        </Link>
        <span className="text-text-3">·</span>
        <Link href="/support" className="tap-line font-bold text-primary">
          문의하기
        </Link>
      </div>
    </main>
  );
}
