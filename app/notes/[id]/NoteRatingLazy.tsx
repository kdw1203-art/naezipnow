"use client";

import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { NoteRating as Rating } from "./NoteRating";

/* [1043 · 임장노트 참여] 독자 평가를 따로 받는 청크로 — 단지 화면의 TxTrendLazy 와 같은 방식.
   서버 렌더는 그대로다(첫 HTML 에 평균·인원·별이 있다 — ssr:false 가 아니다). 라우트 번들(/notes/[id] 상한 495KB)에는
   이 얇은 파일만 잡힌다. 클라이언트 이동으로 처음 그릴 때만 같은 높이의 빈 판이 잠깐 보인다. */
/* [1256 · B] next/dynamic 은 서버가 lazy 를 처음 만나는 렌더(ISR 첫 생성)에서 본문 대신 빈 판을 HTML 에 넣고 문서 끝에서 바꿔 끼웠다 —
   빈 판과 본문 높이가 다르면 그만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const NoteRating = serverSyncLazy<ComponentProps<typeof Rating>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./NoteRating") as typeof import("./NoteRating")).NoteRating
    : null,
  () => import("./NoteRating").then((m) => m.NoteRating),
);

export function NoteRatingLazy(props: ComponentProps<typeof Rating>) {
  return (
    <Suspense fallback={<div className="skeleton h-[68px] w-full rounded-lg" aria-hidden="true" />}>
      <NoteRating {...props} />
    </Suspense>
  );
}

export default NoteRatingLazy;
