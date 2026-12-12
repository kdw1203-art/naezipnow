"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { TxTrendSection as Section } from "./TxTrendSection";

/* [1024 · 단지 상세] 타입 탭 + 매매|전세|월세 + 기간 칩 + 추이 그래프를 따로 받는 청크로 — 라우트 번들 예산에는 이 얇은 파일만 잡힌다.
   [1256 · B] 예전(next/dynamic)에는 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성 · 찬 함수)에서 그래프 대신 빈 판(420px)을 HTML 에 넣고
   그래프는 문서 끝에서 바꿔 끼웠다. 느린 폰 · PC 에서 빈 판이 먼저 그려졌다가 1.8초쯤 실제 그래프(PC 362px)로 바뀌며
   아래 칸이 58px 끌려 올라갔다(운영 측정 · 실사용 CLS 원인 scrub-plot). 이제 서버는 같은 부품을 바로 그린다(serverSyncLazy) —
   첫 HTML 에 그래프가 그대로 있고 바꿔 끼우기가 없다. 브라우저는 여전히 따로 받는 청크다. */
type Props = ComponentProps<typeof Section>;

const TxTrendSection = serverSyncLazy<Props>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./TxTrendSection") as typeof import("./TxTrendSection")).TxTrendSection
    : null,
  () => import("./TxTrendSection").then((m) => m.TxTrendSection),
);

export function TxTrendLazy(props: Props) {
  return (
    <Suspense fallback={<div className="skeleton h-[420px] w-full rounded-lg" aria-hidden="true" />}>
      <TxTrendSection {...props} />
    </Suspense>
  );
}

export default TxTrendLazy;
