"use client";
/* [1216 · 다시 온 사람] 노트 중심 홈 — 로그인했거나 단지를 본 적이 있으면 노트 쓰기 칸 아래에
   ① 최근 본 단지로 바로 쓰기(최대 3 · 기기 기록 + 로그인 시 서버 병합 — RecentComplexes)
   ② 내 최근 노트 3편(로그인 · /api/inspection/notes/mine)
   을 보인다. 처음 온 사람에게는 아무것도 그리지 않는다(첫 화면 그대로). 쓰다 만 노트는 ResumeDraftPopup 이 맡는다. */
import { useEffect, useState } from "react";
import { THUMB_SCORE_CLASS } from "@/lib/format/score-band";
import Link from "@/app/components/IntentLink";
import { useRecentComplexes } from "@/app/components/RecentComplexes";
import { getSessionLite } from "@/lib/client/session-lite";
import { CoverImage } from "@/app/components/CoverImage";
import { noteNewHref } from "./NoteStartSearch";
import { HOME_HEAD, HOME_MORE, HOME_SECTION, HOME_THUMB, HOME_THUMB_NAME, HOME_THUMB_SIZES, HOME_TITLE, homeThumbFit } from "./home-rhythm";

/* [1218 · 5] /api/inspection/notes/mine 응답 = FeedNote(lib/notes/feed-note) — title 은 단지 이름(없으면 노트 제목),
   headline 은 노트 제목, coverUrl 은 고른 썸네일 → 첫 사진 → null */
type MyNote = { id: string; title: string; headline?: string; region?: string; score?: number; coverUrl?: string | null };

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
    /* [1226] 소유자 PC 캡처 "정리정돈" — 흰 카드 안 작은 제목 · 큰 썸네일(PC 3칸 = 한 장 300px)이 아래 공개 임장노트(6칸)와 꼴이 달랐다.
       카드 틀을 걷고 공개 임장노트와 같은 꼴: 제목 t-section · 썸네일 폰 3칸 · PC 6칸 */
    <section aria-label="이어서 쓰기" className="flex flex-col">
      {recent.length > 0 && (
        <div className={HOME_SECTION}>
          <div className={HOME_HEAD}>
            <h2 className={HOME_TITLE}>최근 본 단지로 쓰기</h2>
          </div>
          <div className="scroll-x-hidden-bar flex gap-2 overflow-x-auto px-1">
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
        <div className={HOME_SECTION}>
          <div className={HOME_HEAD}>
            <h2 className={HOME_TITLE}>내 최근 노트</h2>
            <Link href="/notes?tab=mine" prefetch={false} className={HOME_MORE}>
              전체 ›
            </Link>
          </div>
          {/* [1218 · 5] 글 세 줄 → 정사각 썸네일 셋(공개 임장노트 격자와 같은 꼴). 커버가 없으면 무채 칸 + 노트 제목 · 아래 한 줄은 단지 이름 */}
          <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 md:grid-cols-6 md:gap-3">
            {mine.map((n) => (
              <li key={n.id} className="min-w-0">
                <Link
                  href={`/notes/${n.id}`}
                  prefetch={false}
                  aria-label={[n.title, n.headline && n.headline !== n.title ? n.headline : null, typeof n.score === "number" ? `기록 점수 ${n.score}점` : null].filter(Boolean).join(" · ")}
                  className="press flex flex-col gap-1 no-underline"
                >
                  {/* [1252 · 1] 공개 노트 줄과 같은 틀(HOME_THUMB · 4:5) · 같은 그림 크기 */}
                  <span className={HOME_THUMB} aria-hidden="true">
                    {n.coverUrl ? (
                      <CoverImage src={n.coverUrl} alt="" sizes={HOME_THUMB_SIZES} imgClassName={homeThumbFit(n.coverUrl)} />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center p-2 text-center t-caption font-bold text-text-2">{n.headline || n.title}</span>
                    )}
                    {typeof n.score === "number" && n.score > 0 ? (
                      /* [1229 · 테마] 썸네일 위 점수 칩 한 꼴 · 0점(아직 안 채운 노트)은 칩 없음 */
                      <span className={`absolute bottom-1 right-1 rounded-md px-1.5 py-0.5 t-caption font-bold tabular-nums ${THUMB_SCORE_CLASS}`}>
                        {n.score}점
                      </span>
                    ) : null}
                  </span>
                  <span className={HOME_THUMB_NAME}>{n.title}</span>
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
