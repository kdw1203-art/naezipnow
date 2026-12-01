/* [1022 · 정렬·글씨·테마] 지시 4 — 머리 한 모양(PageHead) · 램프 글자 · 흰 카드 테마 · 사실 문장. 자세한 사유는 본문의 [1022 · 정렬·글씨·테마] 주석. */
import Link from "@/app/components/IntentLink";
import { PageShell } from "../../components/PageShell";
import { PageHead } from "@/app/components/PageHead";
import { AIPanel } from "../../components/AIPanel";
import { CompareView } from "./CompareView";
import { safeAuth } from "@/lib/safe-auth";
import {
  getNote,
  listNotes,
  listNotesByAuthorForApt,
  listNotesByAuthorForComplex,
  type InspectionNote,
} from "@/lib/inspection/store-db";
import { compareCandidates, type CompareCandidate } from "@/lib/inspection/compare-candidates";
import {
  buildVisitCompareModel,
  type CellTone,
  type VisitCompareModel,
} from "@/lib/inspection/visit-compare";
import { AiFeedbackButtons } from "@/app/components/AiFeedbackButtons";
import { CompareFunnelPing } from "./CompareFunnelPing";
import { noteCoverUrl } from "@/lib/notes/cover/resolve";
import { Timeline, VisitThumb } from "./Timeline";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { COMPARE_TABS } from "@/lib/nav/section-tabs";

/* 시안 9e — 노트 다회차 비교.
   실데이터: listNotesByAuthorForApt. 예시 목업 제거 — 회차 부족 시 empty+CTA. */

export const dynamic = "force-dynamic";

/* note= 쿼리로 본인 노트를 비교하는 개인 화면 — URL 마다 내용이 다르고
   로그인한 작성자에게만 의미가 있다. 검색엔진에 들어갈 페이지가 아니므로
   noindex (N7 파라미터 canonical 감사 기준). */
export const metadata = {
  title: "임장노트 회차 비교 | 내집나우",
  robots: { index: false, follow: false },
};

const TONE_CLASS: Record<CellTone, string> = {
  good: "font-bold text-primary",
  avg: "font-bold text-text-2",
  bad: "font-bold text-danger",
  none: "text-text-3",
};

function firstParam(
  v: string | string[] | undefined,
): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0].trim() || null;
  return null;
}

async function loadCompareNotes(
  noteId: string | null,
  email: string | null,
): Promise<
  | { kind: "ok"; notes: InspectionNote[]; model: VisitCompareModel }
  | { kind: "need_login" }
  /* [1097 · 기능] noteId 없이 들어오면(노트 허브 레일 "노트 비교") 내 노트 중 같은 단지 2회 이상인 단지를 골라 준다 — 전엔 "골라 주세요"뿐이라 막다른 길이었다 */
  | { kind: "need_note"; candidates: CompareCandidate[] }
  | { kind: "need_more"; aptName: string; count: number; noteId: string }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
> {
  if (!email) return { kind: "need_login" };
  const pickable = async (): Promise<CompareCandidate[]> => compareCandidates(await listNotes(email).catch(() => [] as InspectionNote[]));
  if (!noteId) return { kind: "need_note", candidates: await pickable() };

  try {
    const note = await getNote(noteId);
    if (!note) return { kind: "need_note", candidates: await pickable() };
    if (note.authorEmail.trim().toLowerCase() !== email.trim().toLowerCase()) {
      return { kind: "forbidden" };
    }
    const apt = note.aptName?.trim();
    const complexId =
      typeof note.metadata?.complexId === "string" ? note.metadata.complexId.trim() : "";
    /* complexId 가 있으면 표기 다른 aptName 끼리도 같은 단지로 묶는다.
       둘 다 없으면 비교 자체가 성립하지 않으므로 soft-empty. */
    if (!complexId && !apt) {
      return { kind: "need_more", aptName: "단지 미지정", count: 1, noteId };
    }
    const notes = complexId
      ? await listNotesByAuthorForComplex(email, complexId, 20)
      : await listNotesByAuthorForApt(email, apt!, 20);
    const label = apt || complexId || "단지";
    if (notes.length < 2) {
      return {
        kind: "need_more",
        aptName: label,
        count: notes.length,
        noteId,
      };
    }
    const model = buildVisitCompareModel(notes);
    if (!model) return { kind: "need_more", aptName: label, count: notes.length, noteId };
    return { kind: "ok", notes, model };
  } catch (e) {
    return {
      kind: "error",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

function CompareTable({ model, covers }: { model: VisitCompareModel; covers: (string | null)[] }) {
  const n = model.colCount;
  const gridStyle = {
    gridTemplateColumns: `90px repeat(${n}, minmax(72px, 1fr))`,
  } as const;
  const first = model.scores[0]?.value ?? 0;
  const last = model.scores[model.scores.length - 1]?.value ?? 0;

  return (
    <div className="rise-in-1 card overflow-x-auto rounded-3xl px-[22px] py-5 max-md:px-3.5 max-md:py-3.5">
      {/* [1015 · 규칙 I] 회차 표 = 리퀴드 판(점수 = blue) */}
      <div className="lq-panel min-w-[520px]" data-tone="blue">
        <div
          className="grid items-end gap-2 border-b border-divider pb-2.5 pt-2 t-sub text-text-3"
          style={gridStyle}
        >
          <span />
          {model.headers.map((h, i) => (
            <div
              key={h.noteId}
              className={`flex flex-col items-center text-center ${
                h.latest ? "rounded-lg bg-[rgba(27, 75, 145,.05)] p-0.5" : ""
              }`}
            >
              <VisitThumb src={covers[i] ?? null} seed={h.noteId} />
              <Link
                href={`/notes/${encodeURIComponent(h.noteId)}`}
                className={`font-bold no-underline ${
                  h.latest ? "text-primary" : "text-text-1"
                }`}
              >
                {h.n}
              </Link>
              <br />
              {h.meta}
            </div>
          ))}
        </div>
        {model.rows.map((row) => (
          <div
            key={row.label}
            className="grid items-center gap-2 border-b border-divider py-[9px] t-sub"
            style={gridStyle}
          >
            <span className="text-text-2">{row.label}</span>
            {row.cells.map((c, i) => (
              <span key={i} className={`text-center ${TONE_CLASS[c.tone]}`}>
                {c.text}
              </span>
            ))}
          </div>
        ))}
        <div
          className="grid items-center gap-2 py-[9px] t-sub"
          style={gridStyle}
        >
          <span className="text-text-2">기록 점수</span>
          {model.scores.map((s, i) => (
            /* [1125 · 표에 그래프] 회차별 기록 점수 — 숫자 아래 막대(0~100 · 길이 = 점수). 회차 사이 오르내림이 한눈에 */
            <span key={i} className={`flex flex-col items-center gap-1 text-center font-bold ${s.cls}`}>
              {s.value}
              <span className="block h-1.5 w-full max-w-[72px] overflow-hidden rounded-full bg-divider" aria-hidden="true">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, Number(s.value) || 0))}%` }} />
              </span>
            </span>
          ))}
        </div>
        <div className="mt-3 t-sub text-text-3">
          점수 추이 {first} → {last} · 작성자 5축 평균×20 (0~100)
        </div>
      </div>
    </div>
  );
}

export default async function NotesComparePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (await searchParams) ?? {};
  const noteId = firstParam(sp.noteId);
  const session = await safeAuth();
  const email = session?.user?.email?.trim() ?? null;
  const result = await loadCompareNotes(noteId, email);

  if (result.kind === "ok") {
    const { model, notes } = result;
    /* [1015 · 규칙 H] 회차 열 순서(headers)대로 커버 주소 — 표 머리칸·타임라인 공용 */
    const byId = new Map(notes.map((n) => [n.id, n]));
    const covers = model.headers.map((h) => {
      const n = byId.get(h.noteId);
      return n ? noteCoverUrl(n) : null;
    });
    return (
      <PageShell breadcrumb={`임장노트 › 회차 비교 › ${model.aptName}`}>
        <CompareFunnelPing
          noteId={noteId ?? model.headers[model.headers.length - 1]?.noteId ?? ""}
          aptName={model.aptName}
        />
        <div className="flex flex-col gap-3.5 max-md:gap-3">
          {/* [1022 · 정렬·글씨·테마] 공용 PageHead(아이콘 칩 40 · h1 · 사실 한 줄 | 오른쪽 회차 칩) */}
          <PageHead
            icon="repeat"
            title="노트 다회차 비교"
            sub={`${model.region ? `${model.region} · ` : ""}${model.aptName} · 방문 ${model.colCount}회`}
            subOnPhone
            className="px-1"
            actions={
            <div className="flex flex-wrap items-center gap-1.5 t-sub">
              {model.headers.map((h) => (
                <Link
                  key={h.noteId}
                  href={`/notes/${encodeURIComponent(h.noteId)}`}
                  className="chip-tag px-2.5 py-1.5 no-underline"
                >
                  {h.n}
                </Link>
              ))}
              <Link
                href={`/map?apt=${encodeURIComponent(model.aptName)}${
                  model.region ? `&region=${encodeURIComponent(model.region)}` : ""
                }`}
                className="rounded-full border border-primary/30 bg-primary-soft px-2.5 py-1.5 font-bold text-primary no-underline"
              >
                지도에서 비교
              </Link>
            </div>
            }
          />
          {/* [1215 · 2] "비교" 입구 하나 — 머리 칩 "후보 단지 비교"는 이 탭 줄의 "단지"와 같은 곳이라 걷었다 */}
          <SectionTabs tabs={COMPARE_TABS} current="/notes/compare" label="비교" />

          <CompareView
            timeline={<Timeline steps={model.timeline} covers={covers} />}
            table={<CompareTable model={model} covers={covers} />}
          />

          <div className="rise-in-2">
            <AIPanel title="다회차 종합 (규칙 요약)">
              {model.summaryText}
            </AIPanel>
            <div className="mt-2">
              <AiFeedbackButtons
                targetType="visit_compare"
                targetId={noteId ?? model.headers[model.headers.length - 1]?.noteId}
                context={{ aptName: model.aptName, visits: model.colCount }}
              />
            </div>
          </div>

          {/* [1015 · 규칙 B] 사용법 문장("같은 단지를 한 번 더 기록하면 표에 새 열이 붙어요")은 뺐다 */}
          <div className="rise-in-3 card flex flex-col items-start gap-2.5 rounded-3xl px-[22px] py-5 max-md:px-3.5 max-md:py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="t-body font-bold text-ink">다음 방문 기록</div>
            <Link
              href={`/notes/new?apt=${encodeURIComponent(model.aptName)}${
                model.region ? `&region=${encodeURIComponent(model.region)}` : ""
              }`}
              className="btn-primary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
            >
              이 단지 노트 쓰기
            </Link>
          </div>
        </div>
      </PageShell>
    );
  }

  const emptyTitle =
    result.kind === "need_login"
      ? "로그인 필요"
      : result.kind === "forbidden"
        ? "내 노트만 비교 가능"
        : result.kind === "error"
          ? "회차 비교 불러오기 실패"
          : result.kind === "need_more"
            ? `${result.aptName} 방문이 ${result.count}회예요`
            : result.kind === "need_note" && result.candidates.length > 0
              ? "비교할 단지 선택"
              : "비교할 노트 없음";

  /* [1230 · C2] 빈 상태 글 — 머리 부제(회차별 점수 비교)와 같은 말을 다시 하지 않는다. 로그인 칸은 왜 로그인인지(내 노트만),
     마지막 칸의 덧붙임("노트 상세의 ‘회차 전체 비교’에서도")은 걷고 한 줄. 빈 상태 단추들은 폰 33px → 40px(inline-flex min-h-10) */
  const emptyDesc =
    result.kind === "need_login"
      ? "내 임장노트만 비교 가능"
      : result.kind === "forbidden"
        ? "다른 사람의 임장노트 회차는 비교 화면에서 열 수 없어요."
        : result.kind === "error"
          ? /* [1097] 예외 문장(result.message)을 그대로 보이지 않는다 — 사실 낱말 한 줄 · 원문은 서버 로그에 */
            "회차 비교 불러오기 실패 · 잠시 후 다시"
          : result.kind === "need_more"
            ? "같은 단지 노트 2회 이상 필요"
            : result.kind === "need_note" && result.candidates.length > 0
              ? `같은 단지를 2회 이상 기록한 단지 ${result.candidates.length}곳 · 누르면 회차 비교`
              : "같은 단지를 2회 이상 기록하면 비교 가능";

  return (
    <PageShell breadcrumb="임장노트 › 회차 비교">
      <div className="flex flex-col gap-3.5">
        {/* [1022 · 정렬·글씨·테마] 공용 PageHead */}
        <PageHead icon="repeat" title="노트 다회차 비교" sub="같은 단지 회차별 점수 비교" subOnPhone className="px-1" />
        {/* [1121] 비교 묶음 탭 */}
        <SectionTabs tabs={COMPARE_TABS} current="/notes/compare" label="비교" className="mt-2" />
        <div className="card flex flex-col gap-3 rounded-3xl px-[22px] py-8 text-center">
          <div className="t-section text-ink">{emptyTitle}</div>
          <p className="mx-auto max-w-[420px] t-body text-text-2">
            {emptyDesc}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            {result.kind === "need_login" ? (
              <Link
                /* [970 · B-14] noteId 를 callbackUrl 에 실어야 로그인 뒤 같은 비교로 돌아온다 */
                href={`/login?callbackUrl=${encodeURIComponent(
                  noteId ? `/notes/compare?noteId=${noteId}` : "/notes/compare",
                )}`}
                className="btn-primary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
              >
                로그인
              </Link>
            ) : result.kind === "need_more" ? (
              <>
                <Link
                  href={`/notes/new?apt=${encodeURIComponent(result.aptName)}`}
                  className="btn-primary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
                >
                  같은 단지 한 번 더 기록
                </Link>
                <Link
                  href={`/notes/${encodeURIComponent(result.noteId)}`}
                  className="btn-secondary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
                >
                  노트 상세로
                </Link>
              </>
            ) : (
              <>
                {/* [1097 · 기능] 비교 가능한 단지(같은 단지 2회 이상) — 바로 그 비교로 */}
                {result.kind === "need_note" && result.candidates.length > 0 && (
                  <div className="mb-2 flex w-full flex-wrap justify-center gap-1.5" aria-label="비교 가능한 단지">
                    {result.candidates.map((c) => (
                      <Link
                        key={c.noteId}
                        href={`/notes/compare?noteId=${encodeURIComponent(c.noteId)}`}
                        className="tile inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 t-sub font-bold text-ink no-underline md:min-h-8"
                      >
                        {c.label}
                        <span className="font-medium text-text-3">{c.count}회</span>
                      </Link>
                    ))}
                  </div>
                )}
                <Link
                  href="/notes?mine=1"
                  className="btn-primary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
                >
                  내 노트 보기
                </Link>
                <Link
                  href="/notes/new"
                  className="btn-secondary inline-flex min-h-10 items-center rounded-xl px-4 py-2.5 t-body no-underline"
                >
                  임장노트 쓰기
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
