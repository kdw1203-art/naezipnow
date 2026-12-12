"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { DealList as DealListType } from "./DealList";

/* [1009 · C] 실거래 한 건 목록을 따로 받는 청크로 — 목록 부품 + 금액·면적 표기(eok-man·area-unit, terser ≈ 3KB)가
   허브 라우트 번들(472/480KB)에 실리지 않게. 서버 HTML 은 그대로(요약 탭은 기본 탭이라 첫 HTML 에 목록이 있다). */
/* [1256 · B] next/dynamic 은 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성)에서 본문 대신 빈 판을 HTML 에 넣고 문서 끝에서 바꿔 끼웠다 —
   빈 판과 본문 높이가 다르면 그만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const DealList = serverSyncLazy<ComponentProps<typeof DealListType>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./DealList") as typeof import("./DealList")).DealList
    : null,
  () => import("./DealList").then((m) => m.DealList),
);

export function DealListLazy(props: ComponentProps<typeof DealListType>) {
  return (
    <Suspense fallback={<div className="skeleton h-[290px] w-full rounded-xl" aria-hidden="true" />}>
      <DealList {...props} />
    </Suspense>
  );
}

export default DealListLazy;
