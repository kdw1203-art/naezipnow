"use client";

import nextDynamic from "next/dynamic";
import { Suspense, type ComponentProps } from "react";
import { serverSyncLazy } from "@/lib/client/server-sync-lazy";
import type { NoteComments as Comments } from "./NoteComments";
import type { NoteAudioTools as AudioTools } from "./NoteAudioTools";
import type { NoteSoftWall as SoftWall } from "./NoteSoftWall";
import type { KakaoShareButton as KakaoShare } from "@/app/components/KakaoShareButton";
import type { NoteHelpfulButton as Helpful } from "./NoteHelpfulButton";
import type { AiFeedbackButtons as AiFeedback } from "@/app/components/AiFeedbackButtons";
import type { AiRetryButton as AiRetry } from "./ai-retry-button";
import type { AiPendingCard as AiPending } from "./AiPendingCard";
import type { CompareTrayButton as CompareTray } from "@/app/components/CompareTrayButton";

/* [1051 · 배포 막힘] 노트 상세(/notes/[id])가 Vercel 빌드에서 496KB 로 미등재 상한(495KB)을 넘어 1047·1048 배포가 실패했다
   (로컬 495.2KB — Vercel 은 로컬에 없는 공개 설정값이 번들에 들어가 조금 더 크다). 독자 평가(NoteRatingLazy, 1043)와 같은 방식으로
   댓글 · 음성 메모 도구 · 가입 배너를 따로 받는 청크로 뺀다. 서버 렌더는 그대로(ssr:false 가 아니다 — 첫 HTML 에 댓글이 있다).
   라우트 번들에는 이 얇은 파일만 잡힌다. 클라이언트 이동으로 처음 그릴 때만 같은 자리의 빈 판이 잠깐 보인다. */
/* [1256 · B] 댓글은 빈 판(120px)이 있는 유일한 칸 — next/dynamic 은 서버 첫 렌더(ISR 첫 생성)에서 빈 판을 HTML 에 넣고 본문을 끝에서 바꿔 끼워
   높이 차이만큼 아래가 움직였다(CLS). 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크 그대로. */
const LazyComments = serverSyncLazy<ComponentProps<typeof Comments>>(
  typeof window === "undefined"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./NoteComments") as typeof import("./NoteComments")).NoteComments
    : null,
  () => import("./NoteComments").then((m) => m.NoteComments),
);
const LazyAudioTools = nextDynamic(() => import("./NoteAudioTools").then((m) => m.NoteAudioTools));
const LazySoftWall = nextDynamic(() => import("./NoteSoftWall").then((m) => m.NoteSoftWall));
/* [1086 · A7] 공개 노트 카카오톡 공유 — 단지·리포트와 같은 칩(KakaoShareButton). 노트 상세는 번들 상한(495KB)에 붙어 있어 따로 받는다 */
const LazyKakaoShare = nextDynamic(() => import("@/app/components/KakaoShareButton").then((m) => m.KakaoShareButton));
/* [1219 · 23] 공유 링크 첫 방문 띠 — 따로 받는 청크. 주소 · 저장소를 마운트 뒤에 보므로 서버 렌더 결과는 늘 빈 자리(null)다 */
const LazyShareArrivalBand = nextDynamic(() => import("./ShareArrivalBand").then((m) => m.ShareArrivalBand));
/* [1219 · 22] 도움됐어요 — 따로 받는 청크(수는 마운트 뒤 조회라 서버 렌더는 빈 자리) */
const LazyHelpful = nextDynamic(() => import("./NoteHelpfulButton").then((m) => m.NoteHelpfulButton));

/* [1232 · F10] 작성자 · 저장 직후에만 그리는 부품(AI 피드백 · AI 다시 요청 · AI 정리 기다림 카드 · 비교 담기)을 따로 받는 청크로.
   예전엔 라우트 번들에 정적으로 묶여 남의 노트를 읽는 사람(대부분 · 비로그인)도 내려받았다 — 그리지 않으면 이제 받지 않는다.
   서버 렌더는 그대로(ssr:false 아님 · talk-1051 규칙). */
const LazyAiFeedback = nextDynamic(() => import("@/app/components/AiFeedbackButtons").then((m) => m.AiFeedbackButtons));
const LazyAiRetry = nextDynamic(() => import("./ai-retry-button").then((m) => m.AiRetryButton));
const LazyAiPending = nextDynamic(() => import("./AiPendingCard").then((m) => m.AiPendingCard));
const LazyCompareTray = nextDynamic(() => import("@/app/components/CompareTrayButton").then((m) => m.CompareTrayButton));

export function AiFeedbackButtonsLazy(props: ComponentProps<typeof AiFeedback>) {
  return <LazyAiFeedback {...props} />;
}

export function AiRetryButtonLazy(props: ComponentProps<typeof AiRetry>) {
  return <LazyAiRetry {...props} />;
}

export function AiPendingCardLazy(props: ComponentProps<typeof AiPending>) {
  return <LazyAiPending {...props} />;
}

export function CompareTrayButtonLazy(props: ComponentProps<typeof CompareTray>) {
  return <LazyCompareTray {...props} />;
}

export function NoteCommentsLazy(props: ComponentProps<typeof Comments>) {
  return (
    <Suspense fallback={<div className="skeleton h-[120px] w-full rounded-lg" aria-hidden="true" />}>
      <LazyComments {...props} />
    </Suspense>
  );
}

export function NoteAudioToolsLazy(props: ComponentProps<typeof AudioTools>) {
  return <LazyAudioTools {...props} />;
}

export function NoteSoftWallLazy(props: ComponentProps<typeof SoftWall>) {
  return <LazySoftWall {...props} />;
}

export function NoteKakaoShareLazy(props: ComponentProps<typeof KakaoShare>) {
  return <LazyKakaoShare {...props} />;
}

export function ShareArrivalBandLazy() {
  return <LazyShareArrivalBand />;
}

export function NoteHelpfulLazy(props: ComponentProps<typeof Helpful>) {
  return <LazyHelpful {...props} />;
}
