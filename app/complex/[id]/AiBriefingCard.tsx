"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/app/components/IntentLink";
import type { NoteDraft } from "@/lib/ai/note-draft-core";
import { FooterNote } from "@/app/components/FooterNote";

/* [944 · AI 대개편] 단지 상세 "AI 예습 브리핑" — 방문 전에 데이터 예습을 한 장으로.
 * 같은 초안 엔진(/api/ai/note-draft)을 쓰므로 한도도 같은 카운터(무료 월 10회)다.
 * 브리핑 → "이 내용으로 노트 시작" 은 기존 프리필 링크로 잇는다(작성 화면의
 * AI 초안 패널이 같은 내용을 다시 만들 수 있어, 여기서는 이동만 한다). */

/* [1012 · 규칙 4] 체크리스트의 빈 네모 — Icon.tsx 규격(24 뷰박스 · stroke 1.8 · round)과 같게 */
function CheckSquare() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="mt-[3px] shrink-0 text-text-3"
    >
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  );
}

export function AiBriefingCard({
  complexId,
  region,
  aptName,
  noteHref,
  autoRun = false,
}: {
  complexId: string;
  region: string;
  aptName: string;
  noteHref: string;
  /** [1008 · Q] AiBriefingLazy 가 "브리핑 받기"를 누른 뒤 이 청크를 받아 띄운다 — 마운트 즉시 한 번 실행 */
  autoRun?: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "quota" | "error">(autoRun ? "busy" : "idle");
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number | null; plan: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  /* 개발 모드의 효과 두 번 실행에도 요청은 한 번 — 인스턴스와 함께 사는 ref 로 막는다 */
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoRun || autoStarted.current) return;
    autoStarted.current = true;
    void run(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(force = false) {
    if (state === "busy" && !force) return;
    setState("busy");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/note-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regionName: region, aptName, complexId }),
      });
      if (res.status === 401) {
        setErrorMsg("예습 브리핑 · 로그인 필요");
        setState("error");
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reason?: string;
        draft?: NoteDraft;
        usage?: { used: number; limit: number | null; plan: string };
        error?: string;
      };
      if (json.usage) setUsage(json.usage);
      if (json.ok === false && json.reason === "quota") {
        setState("quota");
        return;
      }
      if (!res.ok || !json.ok || !json.draft) {
        setErrorMsg(json.error ?? "브리핑을 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
        setState("error");
        return;
      }
      setDraft(json.draft);
      setState("done");
    } catch {
      setErrorMsg("연결이 불안정해요. 잠시 후 다시 시도해 주세요.");
      setState("error");
    }
  }

  return (
    <section className="card flex flex-col gap-2 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {/* [1011] 재료 나열(실거래·시세·공급 데이터)을 걷었다(소유자 지시) — 쓰는 사람에게 필요한 것은
                무엇으로 만드는지가 아니라 이 버튼이 무엇을 해 주는지다. */}
          {/* [1012 · 규칙 4·8] 반짝이 이모지 제거 · 800 → 700 */}
          <h2 className="t-body font-bold text-ink">AI 예습 브리핑</h2>
          {/* [1012 · 규칙 6] "예습하세요" → 어디서(단지명)·언제(방문 전) — 1011 의 재료 나열 금지는 유지 */}
          <p className="mt-0.5 t-caption text-text-3">
            {aptName} 방문 전에 볼 것을 한 장으로 요약.
          </p>
        </div>
        {state !== "done" && (
          <button
            type="button"
            onClick={() => void run()}
            disabled={state === "busy"}
            className="btn-soft rounded-xl px-3.5 py-2 t-sub font-bold text-primary disabled:opacity-50"
          >
            {state === "busy" ? "브리핑 만드는 중…" : "브리핑 받기"}
          </button>
        )}
      </div>

      {state === "done" && draft && (
        <div className="flex flex-col gap-2">
          <p className="t-body font-bold text-ink">{draft.summary}</p>
          {draft.evidence.length > 0 && (
            <ul className="flex flex-col gap-1">
              {/* [967 · 18] AI 가 만든 문장 목록엔 id 가 없고 같은 문장이 반복될 수 있다 —
                  문장+순번으로 키를 짓는다(순번만 쓰면 목록이 바뀔 때 노드가 어긋난다) */}
              {draft.evidence.slice(0, 6).map((e, i) => (
                <li key={`${e}-${i}`} className="t-sub text-text-2">
                  · {e}
                </li>
              ))}
            </ul>
          )}
          {draft.todo.length > 0 && (
            <div>
              {/* [1012 · 규칙 8] 800 → 700 */}
              <div className="t-sub font-bold text-text-1">현장 확인 사항</div>
              <ul className="mt-1 flex flex-col gap-1">
                {draft.todo.slice(0, 5).map((t, i) => (
                  /* [1012 · 규칙 4] "☐" 활자 → 선 아이콘(빈 네모). Icon.tsx 에 square 가 없어 같은
                     획 규격(1.8 · round)의 인라인 SVG 로 그린다 — 통합자가 square 를 추가하면 교체 */
                  <li key={`${t}-${i}`} className="flex items-start gap-1.5 t-sub text-text-2">
                    <CheckSquare />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {draft.scoreRationale && (
            <p className="t-caption text-text-3">
              <b className="text-warning">AI 추정(현장 확인 전)</b> — {draft.scoreRationale}
            </p>
          )}
          <Link
            href={noteHref}
            className="btn-primary mt-1 w-fit rounded-xl px-3.5 py-2 t-sub font-bold no-underline"
          >
            {/* [1012 · 규칙 5] "시작 →" → 동사 + 구체 대상 */}
            {aptName} 임장노트 쓰기
          </Link>
        </div>
      )}

      {state === "quota" && (
        <p className="t-caption text-text-2">
          이번 달 AI 초안·브리핑 {usage?.limit ?? ""}회를 모두 썼어요.{" "}
          {usage?.plan === "free" ? (
            <>
              <Link href="/subscription" className="font-bold text-primary underline">
                플러스
              </Link>
              에서 월 100회까지 이용할 수 있어요.
            </>
          ) : (
            "다음 달 1일에 초기화됩니다."
          )}
        </p>
      )}
      {state === "error" && errorMsg && (
        <p role="alert" className="t-caption font-semibold text-danger">
          {errorMsg}
        </p>
      )}

      <FooterNote as="p" className="t-caption text-text-3">
        공개 데이터 기반 참고용이며, 투자 판단의 책임은 이용자 본인에게 있습니다.
      </FooterNote>
    </section>
  );
}
