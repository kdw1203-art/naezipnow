"use client";

import { AreaError } from "@/app/components/AreaError";

/** [992 · A7] analysis 영역 오류 경계 — 루트로 떨어지지 않고 이 영역의 말로 안내한다. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AreaError
      area="analysis"
      title="분석 화면 불러오기 실패 · 잠시 후 다시"
      desc="결과 저장 시에만 횟수 차감"
      error={error}
      reset={reset}
      links={[{ href: "/analysis", label: "분석 허브" }, { href: "/", label: "홈" }]}
      inShell
    />
  );
}
