"use client";
/* [1219 · AI 분석에도] 소유자 2026-11-30 캡처(노트 상세 판단 카드 — 출처 배지 · 기록 점수 막대 · 축 레이더) "AI 분석에도 들어갈 수 있게".
   임장노트 분석(/notes/analysis?noteId=)에서 그 노트의 같은 카드를 맨 위에 보인다 — 노트 상세와 같은 계산(lib/notes/score-view) · 같은 꼴.
   화면은 ISR(사용자별 값 없음)이라 ?noteId= 는 마운트 뒤 읽고 /api/inspection/notes/[id] 로 받는다(공개 노트 · 내 노트만 열린다).
   noteId 가 없거나 · 못 받았거나 · 축 점수가 없으면 아무것도 그리지 않는다(지어내지 않는다). */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { ScoreRadar } from "@/app/components/viz/ScoreRadar";
import { noteScoreView, type NoteAxisScores, type NoteScoreView } from "@/lib/notes/score-view";

type Loaded = {
  id: string;
  name: string;
  isLlm: boolean;
  view: NoteScoreView;
};

function tone(score: number | null): "strong" | "mixed" | "weak" | "thin" {
  if (score == null) return "thin";
  if (score >= 70) return "strong";
  if (score >= 45) return "mixed";
  return "weak";
}

export function NoteScoreCard() {
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    let alive = true;
    const id = new URLSearchParams(window.location.search).get("noteId")?.trim();
    if (!id) return;
    fetch(`/api/inspection/notes/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { note?: { id?: string; title?: string; aptName?: string | null; scores?: NoteAxisScores; aiAnalysis?: { engine?: unknown; narrativeSummary?: unknown; summary?: unknown; detailedConclusion?: unknown } | null } } | null) => {
        const n = j?.note;
        if (!alive || !n) return;
        const view = noteScoreView(n.scores);
        if (view.total == null) return;
        /* [1219 · 배지 통일] 노트 상세(aiBadge)와 같은 규칙 — 저장된 AI 문장이 있고 엔진이 규칙 기반이 아닐 때만 "AI" (운영 실측: 상세 "규칙" · 여기 "AI" 로 갈렸다) */
        const ai = n.aiAnalysis ?? null;
        const engine = typeof ai?.engine === "string" ? ai.engine : "";
        const hasText = [ai?.narrativeSummary, ai?.summary, ai?.detailedConclusion].some((x) => typeof x === "string" && x.trim().length > 0);
        setData({
          id: n.id ?? id,
          name: (n.aptName ?? "").trim() || (n.title ?? "").trim(),
          isLlm: hasText && !engine.startsWith("rule-based"),
          view,
        });
      })
      .catch(() => {
        /* 못 받으면 카드 없이 — 아래 분석 실행 카드는 그대로 */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!data) return null;
  const { view } = data;
  const t = tone(view.total);
  const barClass = { strong: "bg-success", mixed: "bg-primary", weak: "bg-danger", thin: "bg-text-3" }[t];
  const avg = view.total != null ? (view.total / 20).toFixed(1) : "";
  const headline = [`항목 평점 ${avg}/5`, view.strongest ? `강점 ${view.strongest.label} (${view.strongest.score}/5)` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="lg-glass rise-in flex flex-col gap-3 p-5 max-md:gap-2.5 max-md:p-3.5" aria-label={`${data.name} 노트 점수`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate t-sub font-bold text-text-2">{data.name}</span>
        <Link href={`/notes/${encodeURIComponent(data.id)}`} prefetch={false} className="tap-line shrink-0 t-sub font-bold text-text-2 no-underline">
          노트 보기 ›
        </Link>
      </div>
      <p className="flex min-w-0 items-start gap-2">
        <span className="verdict-band mt-0.5 shrink-0 rounded-md px-2 py-0.5 t-caption font-bold tracking-wider" data-band={t}>
          {data.isLlm ? "AI" : "규칙"}
        </span>
        <span className="min-w-0 t-section text-ink" style={{ textWrap: "balance" }}>
          {headline}
        </span>
      </p>
      <div className="flex items-center gap-2" aria-label={`기록 점수 ${view.total} / 100`}>
        <span className="w-14 shrink-0 t-caption font-bold text-text-3">기록 점수</span>
        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden="true">
          <div className={`absolute inset-y-0 left-0 rounded-full ${barClass}`} style={{ width: `${Math.max(0, Math.min(100, view.total ?? 0))}%` }} />
        </div>
        <b className="shrink-0 t-sub tabular-nums text-ink">{view.total}/100</b>
      </div>
      {view.radar.filter((r) => r.score != null).length >= 3 && (
        <div className="flex justify-center rounded-lg bg-bg px-2 py-2 md:justify-start">
          <div className="min-w-0 max-w-full">
            <ScoreRadar items={view.radar} />
          </div>
        </div>
      )}
    </section>
  );
}

export default NoteScoreCard;
