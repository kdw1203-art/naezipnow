import { createElement, lazy, type ComponentType, type ReactNode } from "react";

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

/**
 * [1256 · E] 서버의 Suspense 대체물(fallback)도 본문과 같은 부품으로 — 브라우저는 빈 판 그대로.
 *
 * React 19.2 서버 렌더는 이미 다 그린 경계라도 본문이 500바이트를 넘고 앞서 보낸 HTML 이 12.8KB 를 넘으면 그 경계를 따로 뺀다:
 * 제자리에는 fallback 을 쓰고, 본문은 문서 끝 <div hidden id="S:n"> 에 두었다가 스크립트($RC)로 바꿔 끼운다 — 큰 화면의 거의 모든 경계가 그렇다.
 * fallback 이 빈 판이면 바꿔 끼우는 순간 높이 차이만큼 아래가 움직인다(운영: 단지 추이 그래프 빈 판 420px → 본문 345~448px · 폰 CLS 0.026).
 * fallback 을 본문과 같은 부품으로 그리면 바꿔 끼워도 높이가 같다. fallback HTML 은 하이드레이션하지 않으므로(경계가 끝나면 본문만 맞춘다)
 * 브라우저 쪽 fallback(빈 판 — 클라이언트 이동으로 처음 그릴 때만 보인다)과 달라도 된다.
 * 본문에 다른 부품이 찾는 고정 id 가 있으면 사본에서는 빼야 한다 — 바꿔 끼우기 전에 그 id 를 찾은 부품이 곧 지워질 사본을 붙잡는다.
 */
export function serverFallback<P extends object>(server: ComponentType<P> | null, props: P, skeleton: ReactNode): ReactNode {
  return server ? createElement(server, props) : skeleton;
}
