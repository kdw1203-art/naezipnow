"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { PriceTrendPanel as Panel } from "./PriceTrendPanel";

/* [1009 · C] 실거래가 추이(평형 탭 + ScrubLine)를 따로 받는 청크로 — ScrubLineLazy 와 같은 방식.
   서버 렌더는 그대로(첫 HTML 에 그래프가 있다)이고, 라우트 번들 예산(/complex/[id] 472/480KB)에는 이 얇은 파일만 잡힌다.
   클라이언트 이동으로 처음 그릴 때만 같은 높이의 빈 판이 잠깐 보인다(자리가 흔들리지 않게). */
/* [1256 · B] next/dynamic 은 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성)에서 본문 대신 빈 판을 HTML 에 넣고 문서 끝에서 바꿔 끼웠다 —
   빈 판과 본문 높이가 다르면 그만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const PriceTrendPanel = serverSyncLazy<ComponentProps<typeof Panel>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./PriceTrendPanel") as typeof import("./PriceTrendPanel")).PriceTrendPanel
    : null,
  () => import("./PriceTrendPanel").then((m) => m.PriceTrendPanel),
);

export function PriceTrendLazy(props: ComponentProps<typeof Panel>) {
  return (
    <Suspense fallback={<div className="skeleton h-[372px] w-full rounded-lg" aria-hidden="true" />}>
      <PriceTrendPanel {...props} />
    </Suspense>
  );
}

export default PriceTrendLazy;
