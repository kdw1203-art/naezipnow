/* [1023 · 임장노트] docs/review-1022.md 1장 ① — 같은 단지(aptName 일치)를 앞줄, 나머지 지역 일치를 뒤.
   [1222 · 7] 상세 끝 "다음으로" 한 칸 — 가로 넘김 카드 세 장(썸네일 · "같은 단지/같은 지역" 캡션 · ★ 평점)을 한 줄 행 셋으로 바꿨다.
   /notes 첫 화면에서 들어온 방문의 95% 가 첫 쪽에서 나간다 — 글 끝에서 갈 곳이 "다음 노트 한 줄"이면 손이 간다.
   행 = 단지 이름 · 지역 … 기록 점수(목록 카드와 같은 "기록 N점"). 같은 동네 · 시군구 → 모자라면 최신 공개 노트로 채운다
   (lib/notes/related-order pickNextNotes). 단지가 이어지면 맨 아래 "{단지} 실거래" 한 줄(단지 화면의 실거래 탭).
   서버 컴포넌트 · JS 0 · 조회는 상세가 쓰던 캐시(공개 카드 50장 · public-notes 태그) 그대로 — 새 조회 없음. */
import Link from "@/app/components/IntentLink";
import { ScoreBadge } from "@/app/components/ScoreBadge";
import { hasInspectionScores, inspectionAverageScore, type PublicNoteCard } from "@/lib/inspection/store-db";
import { listRelatedNotePoolCached, shouldLogNoteTiming } from "@/lib/inspection/note-cache";
import { pickNextNotes } from "@/lib/notes/related-order";
import { logger } from "@/lib/log";

/* [3차] 같은 지역의 다른 임장노트 — 노트 상세의 이탈 지점을 순환 지점으로. 조회 실패는 섹션 생략(fail-soft — 상세 본문이 우선).
 * [969 · 20] 풀은 데이터 캐시(public-notes 태그)의 **카드 컬럼** 50장이다 — 요청마다 실조회하지 않는다. */

/* [1219 · 21] 상한 3 */
const RELATED_CAP = 3;

export async function RelatedNotes({
  currentId,
  region,
  aptName,
  complexHref = null,
  complexLabel = null,
}: {
  currentId: string;
  region: string;
  /** [1023] 현재 노트의 단지명 — 같은 단지를 앞줄로. 생략하면 풀에서 현재 노트의 aptName 을 찾는다 */
  aptName?: string | null;
  /** [1222 · 7] 단지 화면 주소(/complex/…) — 있으면 "실거래" 한 줄 */
  complexHref?: string | null;
  complexLabel?: string | null;
}) {
  let notes: PublicNoteCard[] = [];
  const t0 = Date.now();
  try {
    notes = await listRelatedNotePoolCached();
  } catch (e) {
    logger.error("[related-notes]", e);
    notes = [];
  }
  if (shouldLogNoteTiming()) {
    console.info(`[note-timing] related pool=${Date.now() - t0}ms rows=${notes.length}`);
  }
  const currentApt = aptName ?? notes.find((n) => n.id === currentId)?.aptName ?? null;
  const ordered = pickNextNotes(notes, { id: currentId, region, aptName: currentApt }, RELATED_CAP);
  /* 단지 실거래 — 단지 화면의 실거래 탭(?tab=price · 단지 화면 "전체 N건" 과 같은 주소) */
  const txHref = complexHref && complexHref.startsWith("/complex/") ? `${complexHref}?tab=price` : null;
  if (ordered.length === 0 && !txHref) return null;
  const txLabel = complexLabel?.trim() || currentApt?.trim() || "이 단지";

  return (
    <section aria-labelledby="note-next-title" className="mt-6 max-md:mt-4">
      <h2 id="note-next-title" className="mb-2 t-section text-ink">
        다음으로
      </h2>
      {/* [1232 · F5] 줄 높이 min-h-12 → 44px 고정 — 폰은 간격 눈금이 3.5px 라 min-h-12 가 39px 로 줄어 40px 아래였다(운영 390px 실측) */}
      <ul className="card m-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-2xl p-0">
        {ordered.map(({ note: n }) => {
          const name = n.aptName?.trim() || n.title;
          const score = hasInspectionScores(n.scores) ? Math.round(inspectionAverageScore(n.scores) * 20) : null;
          return (
            <li key={n.id}>
              <Link
                href={`/notes/${n.id}`}
                className="flex min-h-[44px] items-center gap-3 px-3.5 py-2.5 no-underline tap-ripple"
              >
                <span className="min-w-0 flex-1 truncate t-body">
                  <span className="font-bold text-ink">{name}</span>
                  {n.region ? <span className="text-text-3"> · {n.region}</span> : null}
                </span>
                {score != null && score > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap t-caption font-bold text-text-3">
                    기록 <ScoreBadge score={score} />
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        {txHref && (
          <li>
            <Link href={txHref} className="flex min-h-[44px] items-center gap-3 px-3.5 py-2.5 no-underline tap-ripple">
              <span className="min-w-0 flex-1 truncate t-body font-bold text-ink">{txLabel} 실거래</span>
              <span className="shrink-0 t-sub font-bold text-primary">보기 ›</span>
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}
