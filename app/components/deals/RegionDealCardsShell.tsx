/* [1256 · B] 지역 실거래 카드 칸의 틀(제목 줄) · 자리 잡기 줄 — 데이터 없이 그릴 수 있는 부분만.
   예전에는 /api/region-deals 가 올 때까지 칸째 비워 두었다가(null) 도착하면 제목 + 4줄(폰 약 300px)이 끼어들어
   아래에 보이던 칸(면적대 · 호가 점검)을 화면 밖으로 밀었다(운영 측정 · 폰 3.5초 · CLS 0.094).
   이제 서버 HTML 부터 같은 제목 줄과 같은 높이의 빈 줄 4개로 자리를 잡고, 값이 오면 같은 높이의 줄로 바뀐다.
   거래가 있는 단지의 97%는 카드가 4장이라 밀림이 없다(카드가 모자라면 그만큼 줄고, 0장이면 칸을 접는다).
   단지 화면은 본 부품을 늦게 받으므로(RegionDealCardsLazy) 이 파일은 가볍게 — 링크 말고는 아무것도 들이지 않는다. */
import type { ReactNode } from "react";
import Link from "@/app/components/IntentLink";

export function RegionDealCardsShell({
  title,
  className = "",
  busy = false,
  children,
}: {
  title: string;
  className?: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`flex flex-col gap-2.5 ${className}`} aria-busy={busy || undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 t-section text-ink">{title}</h2>
        <Link href="/today" prefetch={false} className="shrink-0 t-sub font-bold text-text-2 no-underline">
          오늘의 실거래 ›
        </Link>
      </div>
      {children}
    </section>
  );
}

const NBSP = "\u00a0";
const NAME_W = ["w-28", "w-24", "w-32", "w-20"] as const;

/* 줄 하나 = DealRow(DealRows.tsx)와 같은 틀 · 같은 글자 크기의 빈 글자(&nbsp;)가 줄 높이를 그대로 만들고,
   막대(.skeleton)는 그 위에 떠 있어(absolute) 높이를 바꾸지 않는다. DealRow 의 틀 클래스를 바꾸면 여기도 — 시험이 잡는다. */
function DealRowSkeleton({ i }: { i: number }) {
  return (
    <li className="min-w-0">
      <span className="flex min-h-14 items-center gap-3 border-b border-line py-2.5">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="relative min-w-0 t-body font-bold">
              {NBSP}
              <span className={`skeleton absolute inset-y-[22%] left-0 ${NAME_W[i % NAME_W.length]}`} />
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 t-caption">
            <span className="relative min-w-0">
              {NBSP}
              <span className="skeleton absolute inset-y-[22%] left-0 w-40" />
            </span>
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="relative t-body font-bold">
            {NBSP}
            <span className="skeleton absolute inset-y-[22%] right-0 w-16" />
          </span>
        </span>
      </span>
    </li>
  );
}

/** DealRowList 와 같은 격자(폰 한 열 · PC 두 열)에 빈 줄 rows 개 */
export function DealRowListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-x-8 p-0 md:grid-cols-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <DealRowSkeleton key={i} i={i} />
      ))}
    </ul>
  );
}
