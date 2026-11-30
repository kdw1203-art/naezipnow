"use client";

import { AreaError } from "@/app/components/AreaError";

/** [992 · A7] payment 영역 오류 경계 — 루트로 떨어지지 않고 이 영역의 말로 안내한다. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AreaError
      area="payment"
      title="결제 결과 화면에 문제가 생겼어요"
      desc="결제는 결제창에서 처리됨 · 이용권은 마이, 내역은 구독 관리에서 확인"
      error={error}
      reset={reset}
      links={[{ href: "/my", label: "마이에서 플랜 확인" }, { href: "/subscription#billing", label: "결제 내역" }]}
    />
  );
}
