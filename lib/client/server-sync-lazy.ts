import { lazy, type ComponentType } from "react";

/**
 * [1256 · B] 서버는 같은 부품을 바로(동기) 그리고, 브라우저는 따로 받는 청크(React.lazy)로 받는다.
 *
 * next/dynamic(ssr 켬 + loading)은 서버가 그 lazy 를 처음 만나는 렌더(ISR 첫 생성 · 찬 함수)에서 본문 대신 loading 빈 판을 HTML 에 넣고
 * 본문은 문서 끝에 숨겨 두었다가 바꿔 끼운다(React 스트리밍). 느린 폰 · PC 에서는 빈 판이 먼저 그려지고, 빈 판 높이가 본문과 다르면
 * 바뀌는 순간 그 차이만큼 아래 칸이 움직인다(운영 측정: 단지 추이 그래프 빈 판 420px → 실제 362px · 1.8초 · 아래 58px 끌림).
 *
 * 쓰는 쪽은 반드시 이 꼴로 — typeof window 는 빌드가 상수로 바꾸므로(서버 'undefined' · 브라우저 'object') require 쪽은 브라우저 번들에서 빠진다:
 *   const X = serverSyncLazy(
 *     typeof window === "undefined" ? (require("./X") as typeof import("./X")).X : null,
 *     () => import("./X").then((m) => m.X),
 *   );
 * 그리고 <Suspense fallback={같은 높이 빈 판}> 으로 감싼다 — 서버 · 브라우저가 같은 경계를 가져야 하이드레이션 중 청크가 아직일 때
 * React 가 서버 HTML 을 그대로 두고 기다린다(빈 판 없음). 빈 판은 클라이언트 이동으로 처음 그릴 때만 잠깐 보인다.
 */
export function serverSyncLazy<P extends object>(
  server: ComponentType<P> | null,
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> {
  return server ?? (lazy(() => load().then((c) => ({ default: c }))) as unknown as ComponentType<P>);
}
