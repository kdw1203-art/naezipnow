"use client";
import nextDynamic from "next/dynamic";
import { createContext, useContext, type ComponentProps } from "react";
import type { RegionDealCards as Cards } from "@/app/components/deals/RegionDealCards";
import { DealRowListSkeleton, RegionDealCardsShell } from "@/app/components/deals/RegionDealCardsShell";
/* [1229 · A4] 같은 동네 최근 실거래 — 단지 라우트 번들 예산(435KB) 밖 청크로. 화면 밖 API 로 받는 부품이라 서버 HTML 에 그릴 값이 없다(ssr:false).
   [1256 · B] 예전 loading 은 null 이라 청크 · 데이터가 오면 칸이 통째 끼어들며 아래 면적대 칸을 밀었다(폰 CLS 0.094).
   이제 서버 HTML 부터 같은 제목 줄 + 같은 높이의 빈 줄 4개로 자리를 잡는다. next/dynamic 의 loading 은 부품 props 를 받지 못하므로
   제목 · 바깥 여백은 컨텍스트로 넘긴다. 받아 보니 카드가 없으면 그때 접는다(빈 판 없음). */
type Props = ComponentProps<typeof Cards>;
const ShellProps = createContext<Pick<Props, "title" | "className"> | null>(null);

function LoadingShell() {
  const p = useContext(ShellProps);
  if (!p) return null;
  return (
    <RegionDealCardsShell title={p.title} className={p.className} busy>
      <DealRowListSkeleton />
    </RegionDealCardsShell>
  );
}

const RegionDealCards = nextDynamic(() => import("@/app/components/deals/RegionDealCards").then((m) => m.RegionDealCards), {
  ssr: false,
  loading: LoadingShell,
});

export function RegionDealCardsLazy(props: Props) {
  return (
    <ShellProps.Provider value={props}>
      <RegionDealCards {...props} />
    </ShellProps.Provider>
  );
}
