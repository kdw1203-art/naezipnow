"use client";
/* [1216 · 노트 중심 홈] 소유자 2026-11-29 "임장노트 작성 위주의 홈" — 첫 화면 = 다녀온 단지를 찾으면 바로 노트 쓰기.
   단지를 고르면 /notes/new?apt=&region=&complexId= 로(노트 쓰기 화면의 위치 프리필 규칙 · app/notes/new/NoteForm),
   이름만 치고 들어가면 ?apt= 만. 제안은 머리 검색과 같은 원천(/api/search/unified)의 단지 묶음만 쓴다. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import type { ComplexPreview } from "@/lib/search/complex-preview";
import { useRecentComplexes } from "@/app/components/RecentComplexes";
import { getSessionLite } from "@/lib/client/session-lite";

const MAX = 5;

/* [1216 · 깔때기] 홈 → 노트 쓰기 화면 앞 단계. 노트 쓰기 화면의 깔때기(NoteForm noteFunnel)와 같은 표 · 같은 꼴.
   계측 모듈은 부를 때만 받는다(홈 첫 로드 가볍게) · 실패해도 흐름과 무관 */
type HomeStep = "home_note_search" | "home_note_pick" | "home_note_cta";
const fired = new Set<HomeStep>();
function homeFunnel(step: HomeStep, meta?: Record<string, unknown>) {
  if (step !== "home_note_cta" && fired.has(step)) return;
  fired.add(step);
  void import("@/lib/platform-events-client")
    .then(({ trackPlatformEvent }) =>
      trackPlatformEvent({ eventName: step, source: "home", campaign: "funnel", metadata: { funnel: "note", ...meta } }),
    )
    .catch(() => {});
}

export function noteNewHref(c: { name: string; region?: string | null; id?: string | null }): string {
  const sp = new URLSearchParams();
  sp.set("apt", c.name);
  if (c.region) sp.set("region", c.region);
  if (c.id) sp.set("complexId", c.id);
  return `/notes/new?${sp.toString()}`;
}

export function NoteStartSearch({ tone = "light" }: { tone?: "light" | "dark" } = {}) {
  /* [1216 · 남색 판] 홈 머리는 남색 판(tone="dark") — 입력 · 제안은 흰 면 그대로, 아래 링크 글자만 한지색 */
  const dark = tone === "dark";
  const router = useRouter();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ComplexPreview[]>([]);
  /* [1218 · 4] 제안 조회가 끝난 검색어 — 끝났는데 비었을 때만 "이름으로 바로 쓰기" 한 줄(조회 중 깜빡임 없게) */
  const [doneQ, setDoneQ] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* [1218 · 2] 아래 링크 한 줄 — 처음 온 사람 = 임장 가이드 · 다시 온 사람(세션 · 최근 본 단지) = 내 노트.
     서버 · 첫 그림은 늘 "처음 온 사람"(useRecentComplexes 첫 값 [] · returning false) → 마운트 뒤에만 바뀐다(하이드레이션 어긋남 없음) */
  const { items: recents } = useRecentComplexes(true);
  const [authed, setAuthed] = useState(false);
  useEffect(() => {
    let alive = true;
    getSessionLite()
      .then((s) => {
        if (alive && s?.user) setAuthed(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const returning = authed || recents.length > 0;

  useEffect(() => {
    const query = q.trim();
    if (timer.current) clearTimeout(timer.current);
    if (query.length < 2) {
      setItems([]);
      setDoneQ("");
      return;
    }
    homeFunnel("home_note_search");
    const ac = new AbortController();
    timer.current = setTimeout(() => {
      fetch(`/api/search/unified?q=${encodeURIComponent(query)}`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { complexes?: ComplexPreview[]; suggestions?: ComplexPreview[] } | null) => {
          const list = [...(j?.complexes ?? []), ...(j?.suggestions ?? [])];
          const seen = new Set<string>();
          setItems(list.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).slice(0, MAX));
          setDoneQ(query);
        })
        .catch((e: unknown) => {
          /* 제안을 못 받으면 이름만으로 쓰기 — 끊긴 조회(다음 글자)는 "끝남"으로 치지 않는다 */
          if ((e as { name?: string })?.name !== "AbortError") {
            setItems([]);
            setDoneQ(query);
          }
        });
    }, 250);
    return () => {
      ac.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [q]);

  return (
    /* [1226] 소유자 PC 캡처 "정리정돈" — 폭 전체 카드 안에 검색 · 단추가 가운데 좁게(560px) 몰려 좌우가 비었다.
       PC 는 한 줄: 검색칸(늘어남) · 임장노트 쓰기 · 내 노트(글 링크). 제안 목록은 그 아래 한 줄을 다 쓴다(md:basis-full · order-last). 폰은 세로 그대로 */
    <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-3">
      <form
        role="search"
        aria-label="다녀온 단지 찾기"
        onSubmit={(e) => {
          e.preventDefault();
          const name = q.trim();
          homeFunnel("home_note_cta", { via: "enter", named: Boolean(name) });
          router.push(name ? noteNewHref({ name }) : "/notes/new");
        }}
        className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 md:min-w-0 md:flex-1"
      >
        <Icon name="search" size={20} className="shrink-0 text-text-3" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="다녀온 단지 · 주소"
          aria-label="다녀온 단지 · 주소"
          className="min-h-[52px] min-w-0 flex-1 bg-transparent t-body text-ink outline-none placeholder:text-text-3"
        />
      </form>
      {/* [1218 · 4] 2자 이상 · 조회 끝 · 제안 0 → 친 이름 그대로 쓰기 한 줄(막다른 빈칸 대신) */}
      {items.length === 0 && doneQ.length >= 2 && doneQ === q.trim() && (
        <Link
          href={noteNewHref({ name: doneQ })}
          prefetch={false}
          onClick={() => homeFunnel("home_note_pick", { complex: false })}
          className="press flex min-h-[48px] items-center rounded-2xl bg-surface px-3.5 t-sub font-bold text-primary no-underline md:order-last md:basis-full"
        >
          <span className="truncate">‘{doneQ}’ 이름으로 바로 쓰기 ›</span>
        </Link>
      )}
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col rounded-2xl bg-surface px-2.5 py-1 p-0 md:order-last md:basis-full" aria-label="단지 고르기">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={noteNewHref(c)}
                prefetch={false}
                onClick={() => homeFunnel("home_note_pick", { complex: true })}
                className="press flex min-h-[48px] items-center justify-between gap-3 border-b border-divider px-1 no-underline"
              >
                {/* [1221] 소유자 "이런건 한줄로" — 단지명 · 지역을 한 줄에 */}
                <span className="min-w-0 truncate">
                  <span className="t-body font-bold text-ink">{c.name}</span>
                  {c.region || c.area ? <span className="t-sub text-text-3"> · {[c.region, c.area].filter(Boolean).join(" ")}</span> : null}
                </span>
                <span className="shrink-0 t-sub font-bold text-primary">노트 쓰기 ›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={q.trim() ? noteNewHref({ name: q.trim() }) : "/notes/new"}
        prefetch={false}
        onClick={() => homeFunnel("home_note_cta", { via: "button", named: Boolean(q.trim()) })}
        className="btn-primary inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl t-body font-bold no-underline md:shrink-0 md:px-6"
      >
        <Icon name="notebook-pen" size={20} />
        임장노트 쓰기
      </Link>
      {/* [1218 · 2] 링크 셋(내 노트 · 템플릿 · 임장 가이드) → 하나. 템플릿은 임장노트 목록(/notes)이 잇는다 */}
      <div className={`flex items-center justify-center t-sub md:shrink-0 ${dark ? "text-on-dark-muted" : ""}`}>
        {returning ? (
          <Link href="/notes?tab=mine" prefetch={false} className={`tap-line font-bold no-underline ${dark ? "text-on-dark" : "text-text-2"}`}>
            내 노트
          </Link>
        ) : (
          <Link href="/imjang" prefetch={false} className={`tap-line font-bold no-underline ${dark ? "text-on-dark" : "text-text-2"}`}>
            임장 가이드
          </Link>
        )}
      </div>
    </div>
  );
}

export default NoteStartSearch;
