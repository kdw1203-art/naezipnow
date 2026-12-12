"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { HomeRegionTable as Body } from "./HomeRegionTableBody";

/* [1127 · 번들] 지역 동향 표(1125 부터 순서 칩이 있어 클라이언트 조각)를 따로 받는 청크로 — ScrubLineLazy(1009)와 같은 방식.
   서버 렌더는 그대로(첫 그림 · 크롤 HTML 에 표가 있다). 홈 첫 번들에서 표 · 등락 표기 코드가 빠진다(예산 495KB).
   클라이언트 이동으로 처음 그릴 때만 같은 높이의 빈 판이 잠깐 보인다. */
/* [1256 · B] next/dynamic 은 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성)에서 본문 대신 빈 판을 HTML 에 넣고 문서 끝에서 바꿔 끼웠다 —
   빈 판과 본문 높이가 다르면 그만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const Table = serverSyncLazy<ComponentProps<typeof Body>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./HomeRegionTableBody") as typeof import("./HomeRegionTableBody")).HomeRegionTable
    : null,
  () => import("./HomeRegionTableBody").then((m) => m.HomeRegionTable),
);

export function HomeRegionTable(props: ComponentProps<typeof Body>) {
  return (
    <Suspense fallback={<div className="skeleton h-[220px] w-full rounded-lg" aria-hidden="true" />}>
      <Table {...props} />
    </Suspense>
  );
}

export default HomeRegionTable;
