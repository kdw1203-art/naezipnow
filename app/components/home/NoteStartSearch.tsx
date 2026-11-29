"use client";
/* [1216 · 노트 중심 홈] 소유자 2026-11-29 "임장노트 작성 위주의 홈" — 첫 화면 = 다녀온 단지를 찾으면 바로 노트 쓰기.
   단지를 고르면 /notes/new?apt=&region=&complexId= 로(노트 쓰기 화면의 위치 프리필 규칙 · app/notes/new/NoteForm),
   이름만 치고 들어가면 ?apt= 만. 제안은 머리 검색과 같은 원천(/api/search/unified)의 단지 묶음만 쓴다. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import type { ComplexPreview } from "@/lib/search/complex-preview";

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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const query = q.trim();
    if (timer.current) clearTimeout(timer.current);
    if (query.length < 2) {
      setItems([]);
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
        })
        .catch(() => {
          /* 제안을 못 받으면 이름만으로 쓰기 */
        });
    }, 250);
    return () => {
      ac.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [q]);

  return (
    <div className="flex flex-col gap-2.5">
      <form
        role="search"
        aria-label="다녀온 단지 찾기"
        onSubmit={(e) => {
          e.preventDefault();
          const name = q.trim();
          homeFunnel("home_note_cta", { via: "enter", named: Boolean(name) });
          router.push(name ? noteNewHref({ name }) : "/notes/new");
        }}
        className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3.5"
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
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col rounded-2xl bg-surface px-2.5 py-1 p-0" aria-label="단지 고르기">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={noteNewHref(c)}
                prefetch={false}
                onClick={() => homeFunnel("home_note_pick", { complex: true })}
                className="press flex min-h-[48px] items-center justify-between gap-3 border-b border-divider px-1 no-underline"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate t-body font-bold text-ink">{c.name}</span>
                  <span className="truncate t-caption text-text-3">{[c.region, c.area].filter(Boolean).join(" ")}</span>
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
        className="btn-primary inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl t-body font-bold no-underline"
      >
        <Icon name="notebook-pen" size={20} />
        임장노트 쓰기
      </Link>
      <div className={`flex items-center justify-center gap-4 t-sub ${dark ? "text-on-dark-muted" : ""}`}>
        <Link href="/notes?tab=mine" prefetch={false} className={`tap-line font-bold no-underline ${dark ? "text-on-dark" : "text-text-2"}`}>
          내 노트
        </Link>
        <span aria-hidden="true" className={dark ? "text-on-dark-muted" : "text-text-3"}>·</span>
        <Link href="/notes/templates" prefetch={false} className={`tap-line font-bold no-underline ${dark ? "text-on-dark" : "text-text-2"}`}>
          템플릿
        </Link>
        <span aria-hidden="true" className={dark ? "text-on-dark-muted" : "text-text-3"}>·</span>
        <Link href="/imjang" prefetch={false} className={`tap-line font-bold no-underline ${dark ? "text-on-dark" : "text-text-2"}`}>
          임장 가이드
        </Link>
      </div>
    </div>
  );
}

export default NoteStartSearch;
