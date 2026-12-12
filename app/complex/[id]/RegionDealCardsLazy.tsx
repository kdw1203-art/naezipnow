"use client";
import nextDynamic from "next/dynamic";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import type { RegionDealCards as Cards } from "@/app/components/deals/RegionDealCards";
/* [1229 · A4] 같은 동네 최근 실거래 — 단지 라우트 번들 예산(435KB) 밖 청크로. 화면 밖 API 로 받는 부품이라 서버 HTML 에 그릴 값이 없다(ssr:false).
   [1256 · B] 예전 loading 은 null 이라 청크 · 데이터가 오면 칸이 통째 끼어들며 아래 면적대 칸을 밀었다(폰 CLS 0.094).
   이제 서버 HTML 부터 같은 제목 줄 + 같은 높이의 빈 줄 4개로 자리를 잡는다. 그 틀(RegionDealCardsShell)은 page(서버 컴포넌트)가 그려
   fallback 으로 넘긴다 — 틀 코드가 단지 화면 첫 번들(예산 435KB)에 실리지 않는다. next/dynamic 의 loading 은 부품 props 를 받지 못하므로
   컨텍스트로 넘긴다. 청크가 온 뒤 데이터를 받는 동안은 본 부품이 같은 틀을 그리고, 받아 보니 카드가 없으면 그때 접는다. */
const Fallback = createContext<ReactNode>(null);

function LoadingShell() {
  return useContext(Fallback);
}

const RegionDealCards = nextDynamic(() => import("@/app/components/deals/RegionDealCards").then((m) => m.RegionDealCards), {
  ssr: false,
  loading: LoadingShell,
});

export function RegionDealCardsLazy({ fallback = null, ...props }: ComponentProps<typeof Cards> & { fallback?: ReactNode }) {
  return (
    <Fallback.Provider value={fallback}>
      <RegionDealCards {...props} />
    </Fallback.Provider>
  );
}
