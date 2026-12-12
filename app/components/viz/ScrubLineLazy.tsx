"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { ScrubLine as ScrubLineType } from "./ScrubLine";

/* [1009] ScrubLine 을 따로 받는 청크로 — 서버 렌더는 그대로(첫 그림에 차트가 있다), 브라우저는
   이 청크를 받은 뒤 그 부분만 살아난다. 라우트 번들 예산(app-build-manifest 의 라우트 파일 목록)에
   잡히지 않으므로 예산이 빠듯한 /complex/[id](472/480)·/map(354/375)·/notes/new(466/470)는 이쪽을 쓴다.
   클라이언트 이동으로 처음 그릴 때만 잠깐 같은 높이의 빈 판(스켈레톤)이 보인다 — 자리가 흔들리지 않게. */
/* [1256 · B] next/dynamic 은 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성)에서 본문 대신 빈 판을 HTML 에 넣고 문서 끝에서 바꿔 끼웠다 —
   빈 판과 본문 높이가 다르면 그만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const ScrubLine = serverSyncLazy<ComponentProps<typeof ScrubLineType>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./ScrubLine") as typeof import("./ScrubLine")).default
    : null,
  () => import("./ScrubLine").then((m) => m.default),
);

export function ScrubLineLazy(props: ComponentProps<typeof ScrubLineType>) {
  return (
    /* [1009 · 리뷰 RA] 머리(약 52px)+차트(176)+출처 줄(약 28) ≈ 256 — 228 이면 받은 뒤 아래가 밀렸다 */
    <Suspense fallback={<div className="skeleton h-[256px] w-full rounded-lg" aria-hidden="true" />}>
      <ScrubLine {...props} />
    </Suspense>
  );
}

export default ScrubLineLazy;
