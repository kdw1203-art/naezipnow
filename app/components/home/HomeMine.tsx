"use client";
/* [1216 · 다시 온 사람] 노트 중심 홈 — 로그인했거나 단지를 본 적이 있으면 노트 쓰기 칸 아래에
   ① 최근 본 단지로 바로 쓰기(최대 3 · 기기 기록 + 로그인 시 서버 병합 — RecentComplexes)
   ② 내 최근 노트 3편(로그인 · /api/inspection/notes/mine)
   을 보인다. 처음 온 사람에게는 아무것도 그리지 않는다(첫 화면 그대로). 쓰다 만 노트는 ResumeDraftPopup 이 맡는다. */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { useRecentComplexes } from "@/app/components/RecentComplexes";
import { getSessionLite } from "@/lib/client/session-lite";
import { noteNewHref } from "./NoteStartSearch";

type MyNote = { id: string; title: string; region?: string; score?: number };

const SHOW = 3;

export function HomeMine() {
  const { items: recents } = useRecentComplexes(true);
  const [mine, setMine] = useState<MyNote[] | null>(null);

  useEffect(() => {
    let alive = true;
    getSessionLite()
      .then((s) => {
        if (!s) return null;
        return fetch("/api/inspection/notes/mine", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { items?: MyNote[] } | null) => (Array.isArray(j?.items) ? j.items : null));
      })
      .then((items) => {
        if (alive && items) setMine(items.slice(0, SHOW));
      })
      .catch(() => {
        /* 못 받으면 그 칸만 빠진다 */
      });
    return () => {
      alive = false;
    };
  }, []);

  const recent = recents.slice(0, SHOW);
  if (recent.length === 0 && (!mine || mine.length === 0)) return null;

  return (
    <section aria-label="이어서 쓰기" className="card mt-3 flex flex-col gap-3 rounded-2xl p-[var(--pad-card)] md:mt-4">
      {recent.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h2 className="m-0 t-sub font-bold text-text-2">최근 본 단지로 쓰기</h2>
          <div className="scroll-x-hidden-bar flex gap-2 overflow-x-auto">
            {recent.map((c) => (
              <Link
                key={c.id}
                href={noteNewHref({ name: c.name, region: c.region ?? null, id: c.id })}
                prefetch={false}
                className="chip inline-flex min-h-[40px] max-w-56 shrink-0 items-center border border-line bg-surface px-3 t-sub font-bold text-text-1 no-underline"
              >
                <span className="truncate">{c.name}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {mine && mine.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="m-0 t-sub font-bold text-text-2">내 최근 노트</h2>
            <Link href="/notes?tab=mine" prefetch={false} className="tap-line t-sub font-bold text-text-2 no-underline">
              전체 ›
            </Link>
          </div>
          <ul className="m-0 flex list-none flex-col p-0">
            {mine.map((n) => (
              <li key={n.id}>
                <Link
                  href={`/notes/${n.id}`}
                  prefetch={false}
                  className="press flex min-h-[44px] items-center justify-between gap-3 border-b border-divider no-underline"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate t-body font-bold text-ink">{n.title}</span>
                    {n.region ? <span className="truncate t-caption text-text-3">{n.region}</span> : null}
                  </span>
                  {typeof n.score === "number" ? (
                    <span className="shrink-0 rounded-md bg-bg px-1.5 py-0.5 t-caption font-bold tabular-nums text-text-3">
                      {n.score}점
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default HomeMine;
