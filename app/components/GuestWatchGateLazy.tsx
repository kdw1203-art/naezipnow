"use client";
/* [1215 · 49] 비회원 관심 단지 문을 붙은 뒤에 받는다 — 첫 화면(서버 · 하이드레이션)은 넘겨받은 버튼 그대로라
   GuestWatchGate 의 첫 렌더와 같은 마크업이다. 단지 화면 첫 로드 예산(435KB)을 넘기지 않으려고 조각을 따로 둔다. */
import { useEffect, useState, type ComponentType, type ReactNode } from "react";

type GateProps = { complexId: string; complexName: string; children: ReactNode; icon?: boolean };

export function GuestWatchGateLazy(props: GateProps) {
  const [Gate, setGate] = useState<ComponentType<GateProps> | null>(null);
  useEffect(() => {
    let alive = true;
    import("./GuestWatchGate")
      .then((m) => {
        if (alive) setGate(() => m.GuestWatchGate as ComponentType<GateProps>);
      })
      .catch(() => {
        /* 조각을 못 받으면 원래 단추 그대로 */
      });
    return () => {
      alive = false;
    };
  }, []);
  if (!Gate) return <>{props.children}</>;
  return <Gate {...props} />;
}

export default GuestWatchGateLazy;
