import Link from "@/app/components/IntentLink";
import { formatKrwWon } from "@/lib/format/krw";
import { shortDate, shortYm } from "@/lib/format/short";
import { decisionBand, decisionLabel, type NoteDecision } from "@/lib/inspection/decision";
import { AreaBandText } from "./AreaBandText";
import { FooterNote } from "@/app/components/FooterNote";
import { ScoreRadar, type RadarItem } from "@/app/components/viz/ScoreRadar";
import { radarRow } from "@/lib/notes/note-preview";

/* ============================================================
   [993] 임장노트 판단 카드 — 상세 첫 화면.

   왜: 31블록짜리 화면에서 결론(우측 400px 패널)이 모바일에선 맨 끝에 왔고, LLM 이
   만든 verdict·recommendedAction 은 DB 에 저장만 되고 그리지 않았다(카드 출력에서만).
   이 카드는 노트가 **말하려는 것** 한 장이다: 결론 · 추천 행동 · 기록 점수 · 사실 3개
   (방문일 · 체크 · 대표 실거래가+기준월) · 다음 행동 하나. 서버 컴포넌트 — 값은 전부
   호출부(page.tsx)가 이미 계산한 것이고, 여기서 새 수치를 만들지 않는다.

   [996 · 4] 작성자가 고른 판단(metadata.decision)이 있으면 그것이 헤드라인이다 —
   "내 판단 · 살까" + 근거 ≤3줄. 규칙/LLM 요약은 그 아래 보조 줄로 내려간다(같은
   문장이면 뺀다). 띠 색은 판단으로(살까 strong · 보류 mixed · 패스 weak · 다시 보기 thin).
   없으면 소유자에게만 "판단 남기기 ›"(수정 화면 3단계)를 한 줄로 둔다.

   [1005] 이 카드가 화면의 **히어로**다 — 독자가 처음 보는 것이므로 본문 카드(.card)와
   같은 면이 아니라 유리판(.lg-glass, globals.css [1000])으로 띄운다. 본문 섹션은 .card,
   AI 요약은 AIPanel 그대로 — 세 면이 서로 다른 출처(판단·기록·AI)를 말한다.
   ============================================================ */

export type NoteVerdictProps = {
  /** [1038 · 1] 5축(미입력 null) — 점수가 있을 때 링 + 레이더 한 장 */
  radar?: readonly RadarItem[];
  /** LLM 결론(inspectionReport.verdict) 또는 규칙 요약 */
  verdict: string;
  /** 결론의 출처 라벨 — "AI 생성" / "규칙 기반 …" */
  sourceBadge: string;
  recommendedAction: string | null;
  totalScore: number | null;
  scoredAxisCount: number;
  weakestAxis: { label: string; score: number } | null;
  visitDate: string;
  checklistDone: number;
  checklistTotal: number;
  /** 단지가 실거래와 매칭될 때만 — 없으면 칸을 그리지 않는다.
      [1006] bandLabelPyeong — 같은 구간의 평 표기. 설정(면적 단위)이 평이면 클라이언트 섬이 이걸 고른다 */
  price: { priceKrw: number; bandLabel: string; bandLabelPyeong?: string; latestYm: string } | null;
  complexHref: string | null;
  /** 다음 행동 1개 */
  next: { label: string; href: string };
  /** [996 · 4] 작성자의 판단 — 없으면 null */
  decision?: NoteDecision | null;
  /** [996 · 4] 판단이 없을 때 소유자에게만 보이는 "판단 남기기" 링크(수정 화면 3단계) */
  decisionEditHref?: string | null;
  /** [1219 · AI 분석에도] 이 카드를 임장노트 분석(/notes/analysis?noteId=)에서 이어 보기 */
  analysisHref?: string | null;
};

function scoreTone(score: number | null): "strong" | "mixed" | "weak" | "thin" {
  if (score == null) return "thin";
  if (score >= 70) return "strong";
  if (score >= 45) return "mixed";
  return "weak";
}

export function NoteVerdictCard(p: NoteVerdictProps) {
  const isLlm = p.sourceBadge.startsWith("AI");
  const decision = p.decision ?? null;
  const tone = decision ? decisionBand(decision.choice) : scoreTone(p.totalScore);
  const scoreText =
    p.totalScore != null ? `기록 점수 ${p.totalScore} / 100` : "점수 미입력";
  const scoreHint =
    p.totalScore != null ? `${p.scoredAxisCount}개 축 평균 × 20` : "현장 체크 미입력";
  const summaryLabel = isLlm ? "AI 요약" : "규칙 요약";
  /* 근거를 이어 붙인 문장과 요약이 같으면 두 번 읽히지 않게 뺀다.
     [1213 간결 · 46] 규칙 요약은 점수 막대 · 좋았던/주의할 점 칩과 같은 사실이라 판단이 있으면 뺀다(AI 결론만 보조 줄) */
  const summaryDuplicate =
    decision != null && (!isLlm || decision.reasons.join(" · ").trim() === p.verdict.trim());
  const headline = decision ? decisionLabel(decision.choice) : p.verdict;
  /* [1232 · F2] 약한 축 캡션 — 판단 줄에 그 축 이름이 없을 때만(AI 결론 · 내 판단이면 남는다) */
  const weakestCaption = p.weakestAxis
    ? headline.includes(p.weakestAxis.label)
      ? null
      : `약한 축 ${p.weakestAxis.label} ${p.weakestAxis.score}/5`
    : "축 점수 없음";
  const barClass = { strong: "bg-success", mixed: "bg-primary", weak: "bg-danger", thin: "bg-text-3" }[tone];
  return (
    /* [1015 · 규칙 E] 폰 안쪽 여백 p-5 → 3.5 */
    <section className="lg-glass rise-in flex flex-col gap-3 p-5 max-md:gap-2.5 max-md:p-3.5" aria-label="이 노트의 판단">
      {/* [1213 간결 · 46] 판단 한 줄(출처 칩 + 결론) + 점수 막대 하나 — 예전엔 점수가 띠 칩 · 캡션 · 링(ScoreRing)으로 세 번,
          출처가 캡션 · 아래 AI 요약 판으로 두 번 보였다. 점수 계산 기준은 푸터 각주로 */}
      <p className="flex min-w-0 items-start gap-2">
        {/* [1218 · 22 → 되돌림] 소유자 2026-11-30 캡처 "이건 그대로 해줘" — 출처 배지(내 판단 · AI · 규칙) 예전 그대로 */}
        <span className="verdict-band mt-0.5 shrink-0 rounded-md px-2 py-0.5 t-caption font-bold tracking-wider" data-band={tone}>
          {decision ? "내 판단" : isLlm ? "AI" : "규칙"}
        </span>
        <span className={`min-w-0 text-ink ${headline.length > 60 ? "t-body font-bold" : "t-section"}`} style={{ textWrap: "balance" }}>
          {headline}
        </span>
      </p>
      <div className="flex items-center gap-2" aria-label={scoreText}>
        {/* [1230 · C6] 폭 56px 고정이라 폰에서 "기록 / 점수" 두 줄로 접혔다 → 제 폭 한 줄 */}
        <span className="shrink-0 whitespace-nowrap t-caption font-bold text-text-3">기록 점수</span>
        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden="true">
          {p.totalScore != null && (
            <div className={`absolute inset-y-0 left-0 rounded-full ${barClass}`} style={{ width: `${Math.max(0, Math.min(100, p.totalScore))}%` }} />
          )}
        </div>
        <b className="shrink-0 t-sub tabular-nums text-ink">{p.totalScore != null ? `${p.totalScore}/100` : "미입력"}</b>
      </div>
      {/* [1218 · 재검수] 대표 실거래가 칸의 세 줄 캡션(규칙 · 기준월 · 출처) → 칸에는 면적대 · 기준월만, 규칙 · 출처는 푸터 */}
      {p.price ? <FooterNote label="대표 실거래가">면적대 최근 최대 6건 평균 · 국토부 실거래</FooterNote> : null}
      <FooterNote label="기록 점수">{scoreHint} · {decision ? "작성자가 직접 고른 판단" : isLlm ? "AI 생성 결론" : "규칙 기반 요약"}</FooterNote>

      {decision ? (
        <>
          {decision.reasons.length > 0 && (
            <ul className="flex flex-col gap-1 t-body text-text-1">
              {decision.reasons.slice(0, 3).map((r) => (
                <li key={r} className="flex gap-1.5">
                  <span aria-hidden="true" className="shrink-0 text-text-3">
                    ·
                  </span>
                  <span className="min-w-0">{r}</span>
                </li>
              ))}
            </ul>
          )}
          {!summaryDuplicate && (
            <p className="t-sub text-text-3">
              <b className="font-bold">{summaryLabel}:</b> {p.verdict}
            </p>
          )}
        </>
      ) : (
        p.decisionEditHref && (
          /* [989] 문장 옆 텍스트 링크 — 24px(py-[5px] + 12px 글자). 판단이 없다는 사실을
             숨기지 않고, 남길 길을 같은 자리에 둔다. */
          <p className="-mt-1 t-sub text-text-3">
            내 판단 없음 ·{" "}
            <Link href={p.decisionEditHref} className="inline-block py-[5px] font-bold text-primary no-underline">
              판단 남기기 ›
            </Link>
          </p>
        )
      )}
      {p.recommendedAction && (
        <p className="t-body text-text-2">
          <b className="mr-1.5 font-bold text-ink">추천 행동</b>
          {p.recommendedAction}
        </p>
      )}

      {/* [1038 · 1] 축 점수는 레이더 — 입력 축이 3개 이상일 때만 모양이 된다(ScoreRadar 규칙).
          [1218 · 21 → 되돌림] 소유자 2026-11-30 캡처 "이건 그대로 해줘" — 레이더 다시 */}
      {/* [1249 · 디자인 13] 소유자 승인 — PC 에선 레이더(300px) 오른쪽이 카드 폭의 절반 넘게 비었다. 그 자리에 항목 점수표(이름 · 막대 · n/5).
          레이더는 그대로 · 폰은 레이더만(표는 md 이상). 같은 축 점수라 새 수치는 없다 */}
      {p.totalScore != null && p.radar && p.radar.filter((r) => r.score != null).length >= 3 && (
        <div className="flex justify-center gap-6 rounded-lg bg-bg px-2 py-2 md:items-center md:justify-start md:px-4">
          <div className="min-w-0 max-w-full shrink-0">
            <ScoreRadar items={p.radar} />
          </div>
          <dl className="m-0 hidden min-w-0 flex-1 flex-col gap-2 md:flex" aria-label="항목 점수">
            {/* [1249 · 13 고침] 축 점수는 0~100(레이더 "60점") — 5 척도로 읽어 "60/5" · 막대 가득이던 것. 머리의 "4/5" 와 같은 눈금으로 */}
            {p.radar.map((r) => {
              const row = radarRow(r.score);
              return (
                <div key={r.key} className="flex min-w-0 items-center gap-3">
                  <dt className="w-20 shrink-0 truncate t-sub font-bold text-text-2">{r.label}</dt>
                  <dd className="m-0 flex min-w-0 flex-1 items-center gap-2">
                    <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                      {row && <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${row.width}%` }} />}
                    </span>
                    <b className="w-10 shrink-0 text-right t-sub tabular-nums text-ink">{row ? row.label : "—"}</b>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
      {/* [1219 · AI 분석에도] 소유자 "AI 분석에도 들어갈 수 있게" — 같은 카드가 임장노트 분석 맨 위에 선다. 점수가 있을 때만 */}
      {p.analysisHref && p.totalScore != null && (
        <Link href={p.analysisHref} prefetch={false} className="tap-line inline-flex min-h-10 items-center self-end t-sub font-bold text-text-2 no-underline">
          AI 분석에서 보기 ›
        </Link>
      )}

      {/* [1015 · 규칙 J] 실거래 매칭이 없으면 "매칭 없음" 빈 타일을 그리지 않는다(2칸). 방문 칸의 설명 캡션도 뺐다 */}
      <div className={`grid gap-2 ${p.price ? "grid-cols-3" : "grid-cols-2"}`}>
        <div className="rounded-lg bg-bg px-3 py-2.5">
          <div className="t-caption font-bold text-text-3">방문</div>
          {/* [1218 · 재검수] "2026-11-29" 가 좁은 칸에서 두 줄로 접혔다 → "26.11.29" */}
          <div className="mt-0.5 truncate t-body font-bold tabular-nums text-ink">{shortDate(p.visitDate) || p.visitDate}</div>
        </div>
        <div className="rounded-lg bg-bg px-3 py-2.5">
          <div className="t-caption font-bold text-text-3">체크</div>
          <div className="mt-0.5 t-body font-bold tabular-nums text-ink">
            {p.checklistDone}/{p.checklistTotal}
          </div>
          {/* [1232 · F2] 판단 줄이 이미 약점 축을 말하면(규칙 요약 "약점 교통 취약 (2/5)") 같은 말을 칸 아래 또 적지 않는다 */}
          {weakestCaption && <div className="t-caption text-text-3">{weakestCaption}</div>}
        </div>
        {/* [1008 · 리뷰 A-14] 대표가 규칙이 화면마다 다르다(AI 분석: 가장 많이 거래된 평형 최근 6건 · 여기: 면적대
            최근 최대 6건, lib/market/complex-price) — 규칙은 두고 "무엇의 평균인지"를 적어 구분한다 */}
        {p.price && p.complexHref ? (
          /* [1005] 단지 링크가 있을 때만 링크다 — 예전 `href={complexHref ?? "#"}` 는 갈 곳 없는
             링크를 만들 수 있었다(실제로는 price 가 complexHref 에 종속이라 안 나왔지만, 규칙대로). */
          <Link href={p.complexHref} className="rounded-lg bg-bg px-3 py-2.5 no-underline">
            <div className="t-caption font-bold text-text-3">대표 실거래가</div>
            <div className="mt-0.5 t-body font-bold tabular-nums text-ink">
              {formatKrwWon(p.price.priceKrw, { style: "short" })}
            </div>
            <div className="t-caption text-text-3">
              <AreaBandText m2={p.price.bandLabel} pyeong={p.price.bandLabelPyeong ?? p.price.bandLabel} /> · {shortYm(p.price.latestYm)}
            </div>
          </Link>
        ) : p.price ? (
          <div className="rounded-lg bg-bg px-3 py-2.5">
            <div className="t-caption font-bold text-text-3">대표 실거래가</div>
            <div className="mt-0.5 t-body font-bold tabular-nums text-ink">
              {formatKrwWon(p.price.priceKrw, { style: "short" })}
            </div>
            <div className="t-caption text-text-3">
              <AreaBandText m2={p.price.bandLabel} pyeong={p.price.bandLabelPyeong ?? p.price.bandLabel} /> · {shortYm(p.price.latestYm)}
            </div>
          </div>
        ) : null}
      </div>

      {/* [1232 · F2] 단추 옆 사실 칩(좋았던 점 n · 주의할 점 n · 미확인 n)은 걷었다 — 좋았던/주의할 점은 바로 아래 노트 카드의 목록이,
          미확인은 같은 카드의 "체크 0/6" 칸이 이미 말한다(폰에서 칩이 단추 아래 둘째 줄로 접혀 같은 사실이 한 화면에 두 번). 단추 하나만 */}
      <Link
        href={p.next.href}
        className="btn-primary btn-cta self-start rounded-lg px-4 py-2.5 t-body font-bold no-underline"
      >
        {p.next.label} ›
      </Link>
    </section>
  );
}
