/* [1023 · 동네 ①] 질문 카드의 단지명·지역 배지 → 링크(단지 허브는 행에 complexId 가 있을 때만 · 지역은 카탈로그 매핑이 있을 때만).
   오른쪽 "이 단지의 다른 기록" 의 공개 노트 링크는 지역 매핑이 있으면 /notes 대신 그 동네 홈(공개 임장노트 묶음) — /notes 에 검색 파라미터가 없다. */
import { FooterNote } from "@/app/components/FooterNote";
import { cache } from "react";
import { AdZone } from "@/app/components/ads/AdZone";
import { regionIdForName } from "@/lib/region/catalog";
import Link from "@/app/components/IntentLink";
import type { Metadata } from "next";
import { PageShell } from "@/app/components/PageShell";
import { Icon } from "@/app/components/Icon";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { TownCategoryNav } from "@/app/town/TownCategoryNav";
import { getQuestion } from "@/lib/qna/store";
import { resolveComplexHref } from "@/lib/newui/complex-link";
import { logger } from "@/lib/log";
import type { QnaAnswer } from "@/lib/qna/types";
import { topicsOf, QNA_TOPIC_BY_KEY } from "@/lib/qna/topics";
import { AnswerForm } from "./AnswerForm";
import { relativeTimeLabel } from "@/lib/format/relative-time";
import { ARCHIVED_ROBOTS } from "@/lib/seo/archived-routes";

/* 비용 실측(2026-08-10): force-dynamic 이라 크롤 1회 = 함수 호출 1회였다.
   렌더에 auth·cookies·쿼리 파라미터·쓰기 부작용 0건(check-cache-policy 감시).
   유일한 변이(답변 등록 API)가 revalidatePath 로 즉시 재생성한다. */
/* [1010] 600초 → 7일. 이 화면의 유일한 변이는 답변 등록이고, 그 API 가 이미
   revalidatePath(`/qna/{id}`) 를 부른다(질문 자체는 등록 뒤 수정·삭제 경로가 없다).
   ※ 지금까지는 세그먼트 값이 아니라 단지 링크 해석 캐시(complex-href-v2, 6시간)가 실제 TTL 을
     정하고 있었다 — 그 캐시도 7일 + "market" 태그(실거래 적재가 비움)로 바꿨다. */
export const revalidate = 604_800;
// 동적 세그먼트는 이게 없으면 "요청마다 서버 렌더"로 분류된다
export function generateStaticParams() {
  return [];
}

/* 목록(/qna)과 같은 청록 테마 — 카테고리를 오가도 색이 바뀌지 않게.
   [970 · C-18] 인라인 style 은 다크에서도 연한 청록(#e3f5f2)이 그대로 남아 흰 얼룩이 됐다 —
   globals.css `.qna-theme` / `.dark .qna-theme` 토큰(I1)으로. */
const QNA_THEME_CLASS = "qna-theme";

/* 같은 요청 내에서 getQuestion(및 조회수 증가)이 한 번만 실행되도록 캐시
   → generateMetadata 와 페이지 렌더가 결과를 공유(중복 조회·중복 view +1 방지).
 *
 * 2026-07-27: getQuestion 은 이제 "조회 실패" 를 던진다(예전에는 실패도 null 로
 * 뭉개서 살아 있는 질문이 삭제된 것처럼 보였다). 그 예외를 여기서 안 잡으면
 * DB 가 잠깐 흔들릴 때 화면이 통째로 5xx 가 된다. 그래서 {ok} 유니온으로 받아
 * "없음(null)" 과 "못 읽음(error)" 을 끝까지 따로 들고 간다 — /qna, /auctions 와
 * 같은 방식이다. */
type Loaded =
  | { ok: true; data: Awaited<ReturnType<typeof getQuestion>> }
  | { ok: false };

const loadQuestion = cache(
  async (id: string): Promise<Loaded> =>
    getQuestion(id).then(
      (data) => ({ ok: true as const, data }),
      (err: unknown) => {
        /* [970 · C-09] 원인 원문은 로그로만 — 화면엔 DB 오류 문구를 내보내지 않는다 */
        logger.error(`[qna] 질문 상세 조회 실패 (${id})`, err);
        return { ok: false as const };
      },
    ),
);

/** [967 · 32] 하루 이내는 시간, 30일 이내는 N일 전, 이후는 YYYY.MM.DD — Q&A 목록과 같은 얼굴.
 *  본체는 lib/format/relative-time.ts */
function shortDate(iso: string): string {
  return relativeTimeLabel(iso, Date.now(), { unit: "hour", maxDays: 30 });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadQuestion(id);
  /* 못 읽은 것은 없는 것이 아니다 — 색인만 막고 제목은 실패라고 정확히 쓴다. */
  if (!loaded.ok) {
    return { title: "질문 불러오기 실패 | 내집나우", robots: { index: false, follow: false } };
  }
  if (!loaded.data) {
    return { title: "질문 없음 | 내집나우", robots: { index: false, follow: false } };
  }
  const { title, body } = loaded.data.question;
  return {
    title: `${title} | 단지 Q&A | 내집나우`,
    description: (body || title).slice(0, 150),
    robots: ARCHIVED_ROBOTS /* [1040] 보관 화면 — 머리(X-Robots-Tag)와 같은 신호 */,
  };
}

/* [1056 · C5] "채택된 답변" 배지·테두리를 뺐다 — complex_answers.is_accepted 를 true 로 만드는 API 가 없다
   (app/api/qna/[id]/answers 는 POST 등록뿐 · 채택 라우트 없음 · 운영 DB 채택 행 0건 실측). 데이터가 가질 수 없는
   상태를 그리는 코드는 "채택 기능이 있다"는 거짓 신호다. 채택 API 가 생기면 그때 다시 그린다. */
function AnswerCard({ a }: { a: QnaAnswer }) {
  return (
    <article className="card">
      <div className="flex items-center gap-2 t-sub text-text-3">
        <span className="inline-flex items-center gap-1">
          <Icon name="user" size={13} />
          {a.authorLabel}
        </span>
        <span className="ml-auto">{shortDate(a.createdAt)}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap t-body text-text-1">{a.body}</p>
    </article>
  );
}

export default async function QnaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const loaded = await loadQuestion(id);

  /* 조회 자체가 실패한 경우 — "없는 질문" 이라고 말하지 않는다. 답변을 기다리던
     질문자에게 자기 글이 지워졌다고 알리는 셈이기 때문이다. */
  if (!loaded.ok) {
    return (
      <PageShell breadcrumb="동네이야기 › 단지 Q&A" title="단지 Q&A" wide>
        <TownCategoryNav stick />
        <div className={QNA_THEME_CLASS}>
          <ErrorState
            title="질문 불러오기 실패"
            desc="잠시 후 다시 시도해 주세요."
            action={{ href: "/qna", label: "목록으로 돌아가기" }}
          />
        </div>
      </PageShell>
    );
  }

  if (!loaded.data) {
    return (
      <PageShell breadcrumb="동네이야기 › 단지 Q&A" title="질문 없음" wide>
        <TownCategoryNav stick />
        <div className={`${QNA_THEME_CLASS} card rise-in flex flex-col items-start gap-3`}>
          <p className="t-body text-text-2">
            질문 없음 · 삭제됐거나 잘못된 주소
          </p>
          <Link href="/qna" className="btn-primary press">
            목록으로 돌아가기
          </Link>
        </div>
      </PageShell>
    );
  }

  const { question, answers } = loaded.data;

  /* 연동(1): 이 질문이 가리키는 단지의 실제 허브 주소. 못 찾으면 링크를 걸지
     않을 뿐 질문은 그대로 보인다 — 없는 페이지로 보내는 죽은 링크보다 낫다. */
  let complexHref: string | null = null;
  if (question.complexId) {
    complexHref = `/complex/${encodeURIComponent(question.complexId)}`;
  } else if (question.complexName) {
    try {
      complexHref = await resolveComplexHref(question.complexName, question.region);
    } catch {
      complexHref = null;
    }
  }
  const topics = topicsOf(question);
  /* [1023 · 동네 ①] 배지 링크의 근거 — 단지는 행의 id 만(이름 검색 결과로 배지를 링크로 만들지 않는다), 지역은 카탈로그 매핑 */
  const complexIdHref = question.complexId ? `/complex/${encodeURIComponent(question.complexId)}` : null;
  const regionId = question.region ? regionIdForName(question.region) : null;
  const townHref = regionId ? `/town/${regionId}` : null;
  const badgeCls = "rounded-full bg-primary-soft chip-pad t-sub font-semibold text-primary";
  const badgeLinkCls = `${badgeCls} inline-flex min-h-[24px] items-center no-underline hover:underline`;

  const body = (
    <>
      <div className="mb-3">
        <Link href="/qna" className="inline-flex items-center gap-1 t-body text-text-3">
          <Icon name="messages-square" size={14} />
          단지 Q&amp;A 목록
        </Link>
      </div>

      <article className="card rise-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {question.complexName &&
              (complexIdHref ? (
                <Link href={complexIdHref} className={badgeLinkCls} aria-label={`${question.complexName} 단지 보기`}>
                  {question.complexName}
                </Link>
              ) : (
                <span className={badgeCls}>{question.complexName}</span>
              ))}
            {question.region &&
              (townHref ? (
                <Link href={townHref} className={badgeLinkCls} aria-label={`${question.region} 동네 홈`}>
                  {question.region}
                </Link>
              ) : (
                <span className={badgeCls}>{question.region}</span>
              ))}
            {question.bountyPoints > 0 && (
              <span className="rounded-full bg-primary-soft chip-pad t-sub font-semibold text-primary">
                현상금 {question.bountyPoints.toLocaleString()}P
              </span>
            )}
          </div>
          {question.isSample && (
            <span className="shrink-0 rounded-full bg-[rgba(127,140,158,.12)] chip-pad t-sub font-semibold text-text-3">
              예시
            </span>
          )}
        </div>

        {question.body && (
          <p className="mt-3 whitespace-pre-wrap t-body text-text-1">
            {question.body}
          </p>
        )}

        {question.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {question.tags.map((t) => (
              <span key={t} className="chip t-sub">
                #{t}
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 t-sub text-text-3">
          <span className="inline-flex items-center gap-1">
            <Icon name="user" size={13} />
            {question.authorLabel}
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="messages-square" size={13} />
            답변 {question.answerCount}
          </span>
          <span>조회 {question.viewCount.toLocaleString()}</span>
          <span className="ml-auto">{shortDate(question.createdAt)}</span>
        </div>
      </article>

      <section className="mt-5">
        <h2 className="mb-2.5 t-body font-bold text-ink">답변 {answers.length}</h2>
        {answers.length === 0 ? (
          <div className="card t-body text-text-3">
            {/* [1012] 규칙 6 — 권유 대신 사실 · [1015] 한 줄로 */}
이 질문에 달린 답변 없음
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {answers.map((a) => (
              <AnswerCard key={a.id} a={a} />
            ))}
          </div>
        )}
      </section>

      <div className="mt-5">
        <AnswerForm questionId={id} isSample={question.isSample} />
      </div>

      {/* [1218 · 문구] 답변 면책은 푸터 각주로 */}
      <FooterNote label="답변" as="p" className="mt-6 t-sub text-text-3">
        이용자 개인 의견 · 정확성 보장 없음 · 투자·계약 판단 책임은 본인
      </FooterNote>
    </>
  );

  /* 연동(2): 이 질문에서 곧장 갈 수 있는 곳. 전부 실제로 존재하는 경로만 넣고,
     단지 허브는 위에서 조회에 성공했을 때만 넣는다. */
  const linkedName = question.complexName ?? question.region ?? null;
  const related: { href: string; icon: string; label: string; desc: string }[] = [];
  /* [1015] 링크 부제는 명사만, 카드 머리의 안내문("답변을 기다리는 동안 …예요")은 걷었다(브리프 규칙 B·D) */
  if (complexHref && linkedName) {
    related.push({
      href: complexHref,
      icon: "building",
      label: `${linkedName} 단지 보기`,
      desc: "실거래 · 지도 · 임장노트",
    });
  }
  related.push({
    href: "/map",
    icon: "map",
    label: "지도에서 위치 보기",
    desc: "주변 단지 · 실거래",
  });
  /* [1023 · 동네 ①] 지역 매핑이 있으면 그 동네 홈(이웃 글 · 뉴스 · 공개 임장노트 묶음)으로, 없으면 전체 공개 노트 */
  if (townHref && question.region) {
    related.push({
      href: townHref,
      icon: "pin",
      label: `${question.region} 동네 홈`,
      desc: "이웃 글 · 뉴스 · 공개 임장노트",
    });
  } else {
    related.push({
      href: "/notes",
      icon: "clipboard",
      label: "공개 임장노트",
      desc: "현장 기록",
    });
  }
  related.push({
    href: "/notes/new",
    icon: "notebook-pen",
    label: "임장노트 쓰기",
    desc: "내 현장 기록",
  });

  const aside = (
    <div className="flex flex-col gap-3">
      <section className="card flex flex-col gap-2 p-[18px] max-md:p-3.5">
        <h2 className="t-body font-bold text-ink">이 단지의 다른 기록</h2>
        <div className="mt-1 flex flex-col gap-2">
          {related.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="press flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 no-underline"
            >
              {/* [1012] 규칙 9 — 아이콘 칩 회색 한 가지 */}
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-bg text-text-2">
                <Icon name={l.icon} size={16} />
              </span>
              <span className="flex flex-col">
                <span className="t-body font-bold text-ink">{l.label}</span>
                <span className="t-sub text-text-3">{l.desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {topics.length > 0 && (
        <section className="card flex flex-col gap-2 p-[18px] max-md:p-3.5">
          <h2 className="t-body font-bold text-ink">비슷한 주제</h2>
          {/* 주제는 태그·본문에서 추정한 값이라 단정하지 않고 "검색 링크" 로만 쓴다 */}
          <div className="flex flex-wrap gap-1.5">
            {topics.map((k) => {
              const t = QNA_TOPIC_BY_KEY[k];
              if (!t) return null;
              return (
                <Link
                  key={k}
                  href={`/qna?topic=${k}`}
                  className="press chip border border-line bg-surface px-3 py-1.5 text-xs text-text-2 no-underline"
                >
                  {/* [1012] 규칙 4 — 주제 이모지 → 선 아이콘 */}
                  <Icon name={t.icon} size={12} className="mr-1 inline-block align-[-2px]" />
                  {t.label}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <PageShell breadcrumb="동네이야기 › 단지 Q&A" title={question.title} wide>
      <TownCategoryNav stick />
      <div className={`${QNA_THEME_CLASS} mt-4 grid grid-cols-1 gap-4 max-md:mt-3 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px]`}>
        <div>{body}</div>
        {aside}
      </div>
      {/* [961] 광고 공간 — 질문·답변을 다 읽은 뒤 */}
      <AdZone placement="page_bottom" seed={3} plan={null} className="mt-6" />
    </PageShell>
  );
}
