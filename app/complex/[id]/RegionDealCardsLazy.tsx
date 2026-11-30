"use client";

import nextDynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { RegionDealCards as Cards } from "@/app/components/deals/RegionDealCards";

/* [1229 · A4] 같은 동네 최근 실거래 — 단지 라우트 번들 예산(435KB) 밖 청크로. 화면 밖 API 로 받는 부품이라 서버 HTML 에 그릴 것이 없다(ssr:false) ·
   카드가 없으면 자리도 잡지 않는다(빈 판 없음) */
const RegionDealCards = nextDynamic(() => import("@/app/components/deals/RegionDealCards").then((m) => m.RegionDealCards), {
  ssr: false,
  loading: () => null,
});

export function RegionDealCardsLazy(props: ComponentProps<typeof Cards>) {
  return <RegionDealCards {...props} />;
}
