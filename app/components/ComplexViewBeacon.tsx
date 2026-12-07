"use client";
/**
 * [1253 · E45] 단지 화면 깔때기 비콘 — 그리는 것 없음. 계측 조각(lib/client/complex-view-beacon)은 붙은 뒤에 받는다
 * (/complex/[id] 첫 로드 예산 435KB — 이 파일은 불러오기 한 줄 · 효과 하나뿐).
 * 다는 곳: app/complex/[id]/page.tsx 본문 아무 데나 한 번 — <ComplexViewBeacon complexId={v.id} />(통합자 몫).
 */
import { useEffect } from "react";

export function ComplexViewBeacon({ complexId }: { complexId: string }) {
  useEffect(() => {
    let stop: (() => void) | null = null;
    let dead = false;
    const path = window.location.pathname;
    void import("@/lib/client/complex-view-beacon")
      .then((m) => {
        if (!dead) stop = m.startComplexViewBeacon(complexId, path);
      })
      .catch(() => {});
    return () => {
      dead = true;
      stop?.();
    };
  }, [complexId]);
  return null;
}
