"use client";
/* [1213 · 홈 아래 카드 넷 → 둘] 소유자 2026-11-29 "중복은 하나로 · 기능 레이어가 너무 깊지 않게".
   지역 동향 · 실거래 금액 순위 · 거래 많은 단지(따로 선 카드 셋)를 "지역" 카드 하나의 탭으로 — 탭 한 번이면 바로(층 없음).
   칸 내용은 서버 조각 그대로 받아 전부 HTML 에 둔다(안 보이는 칸은 hidden — 크롤 경로 · 링크 그대로). 탭 상태만 클라이언트. */
import { useId, useState, type ReactNode } from "react";
import Link from "@/app/components/IntentLink";
import { Segmented } from "@/app/components/ui/Segmented";

export type HomeTab = { key: string; label: string; href?: string | null; content: ReactNode };

export function HomeTabCard({ title, tabs }: { title: string; tabs: HomeTab[] }) {
  const [key, setKey] = useState(tabs[0]?.key ?? "");
  const hid = useId();
  const cur = tabs.find((t) => t.key === key) ?? tabs[0];
  if (!cur) return null;
  return (
    <section aria-labelledby={hid} className="card flex flex-col gap-2.5 rounded-2xl p-[var(--pad-card)]">
      <div className="flex items-center justify-between gap-2">
        <h2 id={hid} className="t-section text-ink">
          {title}
        </h2>
        {cur.href && (
          <Link href={cur.href} className="tap-line inline-block shrink-0 py-[5px] t-sub font-bold text-primary no-underline">
            전체 ›
          </Link>
        )}
      </div>
      {tabs.length > 1 && (
        <Segmented options={tabs.map((t) => ({ value: t.key, label: t.label }))} value={cur.key} onChange={setKey} ariaLabel={`${title} 보기`} />
      )}
      {tabs.map((t) => (
        <div key={t.key} hidden={t.key !== cur.key} className={t.key === cur.key ? "flex flex-col gap-2" : "hidden"}>
          {t.content}
        </div>
      ))}
    </section>
  );
}

export default HomeTabCard;
