"use client";

import nextDynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { NoteComments as Comments } from "./NoteComments";
import type { NoteAudioTools as AudioTools } from "./NoteAudioTools";
import type { NoteSoftWall as SoftWall } from "./NoteSoftWall";
import type { KakaoShareButton as KakaoShare } from "@/app/components/KakaoShareButton";
import type { NoteHelpfulButton as Helpful } from "./NoteHelpfulButton";

/* [1051 · 배포 막힘] 노트 상세(/notes/[id])가 Vercel 빌드에서 496KB 로 미등재 상한(495KB)을 넘어 1047·1048 배포가 실패했다
   (로컬 495.2KB — Vercel 은 로컬에 없는 공개 설정값이 번들에 들어가 조금 더 크다). 독자 평가(NoteRatingLazy, 1043)와 같은 방식으로
   댓글 · 음성 메모 도구 · 가입 배너를 따로 받는 청크로 뺀다. 서버 렌더는 그대로(ssr:false 가 아니다 — 첫 HTML 에 댓글이 있다).
   라우트 번들에는 이 얇은 파일만 잡힌다. 클라이언트 이동으로 처음 그릴 때만 같은 자리의 빈 판이 잠깐 보인다. */
const LazyComments = nextDynamic(() => import("./NoteComments").then((m) => m.NoteComments), {
  loading: () => <div className="skeleton h-[120px] w-full rounded-lg" aria-hidden="true" />,
});
const LazyAudioTools = nextDynamic(() => import("./NoteAudioTools").then((m) => m.NoteAudioTools));
const LazySoftWall = nextDynamic(() => import("./NoteSoftWall").then((m) => m.NoteSoftWall));
/* [1086 · A7] 공개 노트 카카오톡 공유 — 단지·리포트와 같은 칩(KakaoShareButton). 노트 상세는 번들 상한(495KB)에 붙어 있어 따로 받는다 */
const LazyKakaoShare = nextDynamic(() => import("@/app/components/KakaoShareButton").then((m) => m.KakaoShareButton));
/* [1219 · 23] 공유 링크 첫 방문 띠 — 따로 받는 청크. 주소 · 저장소를 마운트 뒤에 보므로 서버 렌더 결과는 늘 빈 자리(null)다 */
const LazyShareArrivalBand = nextDynamic(() => import("./ShareArrivalBand").then((m) => m.ShareArrivalBand));
/* [1219 · 22] 도움됐어요 — 따로 받는 청크(수는 마운트 뒤 조회라 서버 렌더는 빈 자리) */
const LazyHelpful = nextDynamic(() => import("./NoteHelpfulButton").then((m) => m.NoteHelpfulButton));

export function NoteCommentsLazy(props: ComponentProps<typeof Comments>) {
  return <LazyComments {...props} />;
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
