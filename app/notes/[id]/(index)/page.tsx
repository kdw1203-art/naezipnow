/* [1026 · 노트 쓰기] 저장 직후(?saved=1 · 작성자) "저장 완료" 카드(app/notes/new/NoteSavedCard) — 판단 카드 아래 "다음 행동" 자리 한 곳만.
   그 밖의 구조·조회·캐시·SEO 는 그대로다. */
/* [1023 · 임장노트] docs/review-1022.md 1장 — ① RelatedNotes 에 aptName 을 넘겨 같은 단지를 앞줄로 · ② 댓글 조회 실패 자리에 "다시 시도"
   (CommentsRetry — 서버 조회를 router.refresh 로 다시 돌린다) · ③ 지역·단지 칩 마지막 칩의 네이비 채움 → 테두리 칩 + 굵기(화면당 채움 1개 규칙).
   [1022 · 정렬·글씨·테마] 지시 4 — 머리 한 모양(PageHead) · 램프 글자 · 흰 카드 테마 · 사실 문장. 자세한 사유는 본문의 [1022 · 정렬·글씨·테마] 주석. */
import { countSavedForTarget } from "@/lib/bookmarks/settings-store";
import { areaBandDisplayLabel } from "@/lib/complex/area-band-label";
import Link from "@/app/components/IntentLink";
import { CommentsRetry } from "../comments-retry";
import { displayAuthorLabel, isLabAuthor } from "@/lib/notes/author-label";
import { noteDisplayTitle, noteMetaTitle, noteShareTitle, ogNoteBadgesParam, ogNoteScoreParam } from "@/lib/notes/title-rule";
import { authorProfileHref } from "@/lib/profile/author-href";
import { cache, Suspense } from "react";
import { loadNote, type LoadResult } from "../load-note";
import { StartSteps } from "@/app/components/nav/StartSteps";
import { AdZone } from "@/app/components/ads/AdZone";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ShellBreadcrumb } from "@/app/components/PageShell";
import { AIPanel } from "../../../components/AIPanel";
import { ReportButton } from "../../../components/ReportButton";
import { NextActions } from "../../../components/NextActions";
import {
  getNote,
  hasInspectionScores,
  inspectionAverageScore,
  listNotesByAuthorForApt,
  listNotesByAuthorForComplex,
  type InspectionNote,
} from "@/lib/inspection/store-db";
import { NotePhotoCarousel } from "../NotePhotoCarousel";
/* [1218 · 20] 카카오톡 공유는 상단 "공유" 메뉴(NoteShareMenu) 안으로 — 따로 선 단추는 걷었다 */
/* [1232 · F10] AI 피드백 · AI 다시 요청 · AI 정리 기다림 · 비교 담기(작성자 · 저장 직후에만)도 따로 받는 청크 — 보는 사람은 내려받지 않는다 */
import { NoteAudioToolsLazy as NoteAudioTools, NoteCommentsLazy as NoteComments, NoteSoftWallLazy as NoteSoftWall, ShareArrivalBandLazy, NoteHelpfulLazy, AiFeedbackButtonsLazy as AiFeedbackButtons, AiPendingCardLazy as AiPendingCard, AiRetryButtonLazy as AiRetryButton, CompareTrayButtonLazy as CompareTrayButton } from "../NoteLazyParts";
import { safeAuth } from "@/lib/safe-auth";
import { findPaidReportIdByNote } from "@/lib/reports/store-db";
import { hasPurchased } from "@/lib/report-purchases/store-db";
import { monthlyPrice } from "@/lib/subscriptions/billing-periods";
import { complexIdFromHref as complexIdFromHrefOf, resolveComplexHref } from "@/lib/newui/complex-link";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { NoteDetailActions } from "../note-actions";
import {
  aiStateOf,
  analysisModeOf,
  hasAiAnalysis,
  isQuotaFallback,
  noteAiIntent,
  readAiQuery,
} from "@/lib/notes/ai-status";
import { areaBandLabels } from "@/lib/notes/area-band-label";
import { noteContentHash, storedContentHash } from "@/lib/notes/content-hash";
import { NoteToolsRow } from "../NoteToolsRow";
import DeepDivePanel from "../DeepDivePanel";
import { NoteSignals } from "../NoteSignals";
import { Icon } from "@/app/components/Icon";
import { Explain } from "@/app/components/explain/Explain";
import { JsonLd } from "@/app/components/JsonLd";
import { publisherRef } from "@/lib/seo/jsonld";
import { RelatedNotes } from "../RelatedNotes";
import { listComplexesInDistrict } from "@/lib/complex/complex-store";
import { complexHrefFromId } from "@/lib/seo/complex-slug";
import { seoAlternates } from "@/lib/seo/alternates";
import { NoteMiniMap } from "../NoteMiniMap";
import { NoteVerdictCard } from "../NoteVerdictCard";
import type { RadarItem } from "@/app/components/viz/ScoreRadar";
import { resolveComplexPrice } from "@/lib/market/complex-price";
import { noteCoordsFromMetadata } from "@/lib/notes/note-coords";
import type { NoteCommentView } from "../NoteComments";
import { NoteRatingLazy } from "../NoteRatingLazy";
import { NoteRatingChip } from "../NoteRatingChip";
import { getNoteRating } from "@/lib/inspection/note-ratings";
import { listNoteCommentsForViewer, type NoteComment } from "@/lib/inspection/note-comments";
import {
  getPublicNoteCached,
  listPublicNoteCommentsCached,
  listPublicVisitGroupCached,
  shouldLogNoteTiming,
} from "@/lib/inspection/note-cache";
import { relativeTime } from "@/lib/notes/feed-note";
import { shortDate } from "@/lib/format/short";
import { isAdmin } from "@/lib/auth/is-admin";
import { decisionFromMetadata } from "@/lib/inspection/decision";
/* [1032] 임장한 타입 · 세부 기록 · 평면도 사진 — 작성 폼이 metadata.unit/fieldDetail/photoRoles 에 남긴 값(없으면 블록 없음) */
import { photoCaptionsFromMetadata } from "@/lib/notes/unit-core";
import { fieldDetailFromMetadata, photoRolesFromMetadata, unitFromMetadata, unitSummary } from "@/lib/notes/unit-detail";
import { fieldDetailLines } from "@/lib/notes/unit-detail-lines";
import { buildRevisitDelta, revisitOfId, type RevisitDelta } from "@/lib/inspection/revisit";
import { resolveNoteCover } from "@/lib/notes/cover/resolve";
import { isAllowedCoverPhoto } from "@/lib/notes/cover/spec";
/* [1026 · 노트 쓰기] 저장 직후(?saved=1 · 작성자) "저장 완료" 카드 — 이 파일은 그 카드를 놓는 자리만 바뀐다 */
import { NoteSavedCard } from "../../new/NoteSavedCard";
import { isSavedFlag } from "@/lib/notes/form-progress";
import { splitBodyPreview } from "@/lib/notes/body-preview";
import { sameComplexLink, savedCardView } from "@/lib/notes/note-preview";
import { loadExpertBadges } from "@/lib/experts/badges";
import { ExpertBadge } from "@/app/components/ExpertBadge";

/* 시안 6c(노트 상세 + AI) + 10f(AI 노트 분석) + 20a(공개 임장노트 표준 11항목) + 20b(SEO)
   실데이터: inspection_notes → getNote(id) — 공개 노트만 index, 비공개·목업은 noindex */

export const dynamic = "force-dynamic";

const BASE_URL = "https://naezipnow.com";

/* ---------- 뷰 모델 ---------- */

type AxisLevel = "상" | "중" | "하";
/* [1232 · F3] fromScore — 현장 체크 · 글 낱말이 아니라 축 점수(교통 점수)로만 정한 값. 판단 카드 레이더가 같은 점수를 이미 그린다 */
type Axis = { icon: string; label: string; level: AxisLevel; fromScore?: boolean };
/* [1006] id — 같은 단지의 다른 회차로 가는 링크(예전엔 글자만 있고 갈 길이 없었다) */
type Visit = { id: string; label: string; summary: string; latest: boolean };
type ScoreBar = { label: string; value: number; bad: boolean };

type NoteView = {
  breadcrumb: string;
  chips: string[]; // 지역 › 단지 › 평형 칩 (20a ①)
  oneLiner: string; // 한 줄 총평 = 제목 (20a ③)
  directVisit: boolean; // 직접 방문 배지 (20a ①)
  fieldVerified: boolean; // [#71] 현장 인증 배지 (위치 확인 통과)
  visitMeta: string; // 방문일·날씨 (20a ②) — 작성자는 아래 author 로 따로(링크를 달기 위해)
  /** [1056 · B8] 작성자 이름 · 사람이면 공개 프로필(/u/{이름}) 주소, 아니면 null */
  author: string;
  authorHref: string | null;
  /** [983] 운영진(Lab)이 쓴 글인가 — 화면에 "운영진 예시"로 적는다 */
  lab: boolean;
  axes: Axis[]; // 채광·소음·주차·교통 4축 (20a ④)
  body: string;
  photos: string[];
  visits: Visit[];
  goodPoints: string[]; // 좋았던 점 (20a ⑤)
  cautionPoints: string[]; // 주의할 점 (20a ⑥)
  evidenceNote: string;
  aiInline: string; // 본문 내 AI 요약 (20a ⑨ — AIPanel로 구분)
  aiBadge: string; // 저장된 AI 분석 vs 규칙 기반 문구 구분 배지
  aiSummary: string;
  /** 입력 축이 없으면 null — 0점을 "종합 점수"로 보여 주지 않는다 */
  totalScore: number | null;
  scoreBars: ScoreBar[];
  /** [1038] 레이더용 5축 — 미입력 축은 null(꼭짓점 없음) */
  radar: RadarItem[];
  /** [1038] 항목 평점 평균(5점 만점) — 규칙 요약 게이지·칩 */
  avgScore: number | null;
  scoredAxisCount: number;
  /** [993] 판단 카드용 — 입력된 축 중 가장 낮은 것(없으면 null) */
  weakestAxis: { label: string; score: number } | null;
  checklistDone: number;
  checklistTotal: number;
  sourceLabel: string; // 출처 각주 (20a ⑦)
  baseDate: string; // 데이터 기준일 (20a ⑧)
  regionLabel: string;
  complexLabel: string;
};

/* G10: 예전에는 조회 실패·미존재 시 MOCK_VIEW(허구의 "공작아파트 3차 임장" 노트)를
   실제 URL 로 그대로 내보냈다. 존재하지 않는 임장 기록을 사실처럼 읽히게 하므로 삭제하고,
   아래 loadNote() 의 3분기(정상·미존재·조회실패)로 대체한다. */

/* [1066] LoadResult·loadNote 는 app/notes/[id]/load-note.ts 로 옮겼다 —
   같은 요청 안에서 레이아웃(존재 확인 → 진짜 404)과 본문이 **같은** React cache() 를 보게 하려면
   두 파일이 한 모듈을 가져와야 한다. 내용은 그대로(캐시 먼저 · 비공개는 실조회 · 3분기 반환). */

/* ---------- 실데이터 → 표준 뷰 변환 ---------- */

function axisToneClass(level: AxisLevel): string {
  if (level === "상") return "text-success";
  if (level === "하") return "text-danger";
  return "text-text-1";
}

function levelFromScore(score: number): AxisLevel {
  if (score >= 4) return "상";
  if (score > 0 && score <= 2) return "하";
  return "중";
}

/* [1006] 본체는 lib/notes/ai-status.noteAiIntent — 목록 배지·내용 해시가 같은 규칙을 본다 */
function retryDefaultIntent(note: InspectionNote): "실거주" | "투자" | "전월세" {
  return noteAiIntent(note.metadata);
}

function splitLines(text?: string | null): string[] {
  if (!text) return [];
  return text
    .split(/\n|·|,|;/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
}

/* [1253 · 34] 날짜 표기 하나 — 한 화면에 "2026.12.6"(기준일) · "26.12.06"(판정 카드) · "2026-12-06"(방문 · 회차)이 섞여 있었다.
   [1215] 화면 날짜 표기(shortDate "26.12.06")로 모은다. 못 읽는 값은 받은 글 그대로 */
function dayLabel(iso?: string | null): string {
  if (!iso) return "";
  return shortDate(iso) || iso;
}

function toView(n: InspectionNote, visitsOverride?: Visit[]): NoteView {
  const s = n.scores;
  const scored = hasInspectionScores(s);
  const avg = inspectionAverageScore(s);
  const total = scored ? Math.round(avg * 20) : null;
  const scoredAxisCount = [s.location, s.school, s.transport, s.facility, s.future].filter(
    (v) => v > 0,
  ).length;
  const displayTitle = n.aptName?.trim() || n.title;
  const pros = n.sections.pros ?? "";
  const cons = n.sections.cons ?? "";

  const goodPoints = splitLines(n.sections.pros);
  const cautionPoints = splitLines(n.sections.cons);
  const scoreEntries: [string, number][] = [
    ["입지", s.location],
    ["학군", s.school],
    ["교통", s.transport],
    ["시설", s.facility],
    ["미래가치", s.future],
  ];
  if (goodPoints.length === 0) {
    scoreEntries
      .filter(([, v]) => v >= 4)
      .forEach(([label, v]) => goodPoints.push(`${label} 우수 (${v}/5)`));
  }
  if (cautionPoints.length === 0) {
    scoreEntries
      .filter(([, v]) => v > 0 && v <= 2)
      .forEach(([label, v]) => cautionPoints.push(`${label} 취약 (${v}/5)`));
  }
  /* [1015 · 규칙 D] "기록된 확정 강점이 아직 없어요" → 두 글자. aiSummary 의 `includes("아직")` 판정도 같이 바꿨다
     [1222 · 15] "기록 없음" 자리 글자도 걷었다 — 비면 빈 배열 그대로, 화면은 그 칸(좋았던 점 · 주의할 점)을 통째로 그리지 않는다 */

  /* 20a ④ 4축: [970 · B-10] 폼이 고른 항목만 fieldRatings 에 남기므로 그 값을 먼저 쓰고,
     없으면 텍스트 키워드, 그것도 없으면 축 점수 — 점수가 0(미입력)인 축은 "중"으로
     지어내지 않고 **뺀다**. 예전엔 안 건드린 노트도 4축이 전부 "중"으로 나갔다. */
  const rawRatings = ((n.metadata ?? {}) as Record<string, unknown>).fieldRatings;
  const ratings =
    rawRatings && typeof rawRatings === "object" ? (rawRatings as Record<string, unknown>) : null;
  const ratedLevel = (key: string): AxisLevel | null => {
    const v = ratings?.[key];
    return v === "좋음" ? "상" : v === "보통" ? "중" : v === "아쉬움" ? "하" : null;
  };
  const axisOrNull = (
    key: string,
    keywords: string[],
    fallbackScore: number,
  ): AxisLevel | null => {
    const rated = ratedLevel(key);
    if (rated) return rated;
    const hit = (text: string) => keywords.some((k) => text.includes(k));
    if (hit(cons)) return "하";
    if (hit(pros)) return "상";
    return fallbackScore > 0 ? levelFromScore(fallbackScore) : null;
  };
  const axisCandidates: { icon: string; label: string; level: AxisLevel | null; fromScore?: boolean }[] = [
    /* [1052] 축 점수로 메우는 것은 교통(= 교통 점수)만. 채광·주차를 '시설' 점수로, 소음을 '입지' 점수로 메우면
       작성자가 매기지 않은 감각 항목을 지어낸다(시설 5점 → "채광 상"). 현장 체크·글 낱말이 없으면 뺀다 */
    { icon: "sun", label: "채광", level: axisOrNull("채광", ["채광", "햇빛", "일조", "남향"], 0) },
    { icon: "volume", label: "소음", level: axisOrNull("소음", ["소음", "시끄", "조용"], 0) },
    { icon: "pin", label: "주차", level: axisOrNull("주차", ["주차", "이중주차"], 0) },
    { icon: "train", label: "교통", level: axisOrNull("교통", [], s.transport), fromScore: !ratedLevel("교통") && s.transport > 0 },
  ];
  const axes: Axis[] = axisCandidates.filter((a): a is Axis => a.level !== null);

  const doneCount = n.checklist.filter((c) => c.done).length;
  const meta: string[] = [`방문 ${dayLabel(n.visitDate)}`];
  /* [1230 · C3] Lab 노트의 날씨 칸에는 "자료 조사(현장 방문 아님)"가 들어 있다 — 바로 앞 "자료 조사" 배지와 같은 말이 한 줄에 두 번이었다 */
  if (n.weather && !(isLabAuthor(n.authorLabel) && n.weather.includes("자료 조사"))) meta.push(n.weather);
  /* [983] Lab 표기 7종을 하나로 — 저장값은 그대로 둔다(lib/notes/author-label)
     [1056 · B8] 작성자는 meta 줄에 섞지 않고 따로 — 사람 이름이면 /u/{이름} 링크를 단다(/u 로 들어오는
     링크가 사이트에 0개였다). Lab·마스킹·익명은 글자 그대로. */
  const author = displayAuthorLabel(n.authorLabel) || "내집나우 스카우트";

  /* [1217 · 개선 10] 칩은 지역 하나 — 단지 이름은 바로 위 경로 줄(공개 임장노트 › 단지)과 제목에 이미 있다(같은 이름 세 번) */
  const chips = [n.region].filter(Boolean);
  const weakest = scoreEntries
    .filter(([, v]) => v > 0)
    .sort((a, b) => a[1] - b[1])[0];

  /* AI 요약 — 저장된 note.aiAnalysis(실호출 결과)를 우선 표시.
     없을 때만 규칙 기반 문구로 폴백하고, 배지로 출처를 구분한다. */
  const ai = (n.aiAnalysis ?? null) as Record<string, unknown> | null;
  const storedAiText = [ai?.narrativeSummary, ai?.summary, ai?.detailedConclusion].find(
    (x): x is string => typeof x === "string" && x.trim().length > 0,
  );
  const aiEngine = typeof ai?.engine === "string" ? ai.engine : "";
  const ruleInline = scored
    ? `항목 평점 ${avg.toFixed(1)}/5 · 입력 ${scoredAxisCount}개 축. ${
        weakest ? `${weakest[0]} 축(${weakest[1]}/5)이 감점 요인.` : "축별 점수 참고."
      }`
    : "축 점수 미입력. 기록 점수 없음.";
  const aiBadge = storedAiText
    ? aiEngine.startsWith("rule-based")
      ? "규칙 기반 분석"
      : "AI 생성"
    : "규칙 기반 요약";

  return {
    breadcrumb: `공개 임장노트 › ${displayTitle}`,
    chips,
    oneLiner: n.title,
    /* [1030 · 2차] Lab(자료 조사) 노트는 방문일이 있어도 "직접 방문" 도장을 찍지 않는다 — 데스크 리서치다(동네 피드 [959] 와 같은 규칙) */
    directVisit: Boolean(n.visitDate) && !isLabAuthor(n.authorLabel),
    /* [#71] 현장 인증 — 작성 시점 위치 확인(거리 버킷만 저장) 통과 여부 */
    fieldVerified: Boolean(n.metadata?.visitVerified),
    visitMeta: meta.join(" · "),
    author,
    authorHref: authorProfileHref(author),
    lab: isLabAuthor(n.authorLabel),
    axes,
    body:
      n.summary?.trim() ||
      n.sections.memo?.trim() ||
      "본문 메모 없이 점수·체크리스트만 기록된 노트입니다.",
    photos: n.photos,
    visits:
      visitsOverride && visitsOverride.length > 0
        ? visitsOverride
        : [
            {
              id: n.id,
              label: `1차 · ${dayLabel(n.visitDate)}`,
              summary: scored
                ? `항목 평점 ${avg.toFixed(1)}/5 · 체크 ${doneCount}/${n.checklist.length}`
                : `점수 미입력 · 체크 ${doneCount}/${n.checklist.length}`,
              latest: true,
            },
          ],
    goodPoints: goodPoints.slice(0, 4),
    cautionPoints: cautionPoints.slice(0, 4),
    evidenceNote: scored
      ? `입력 ${scoredAxisCount}개 축 + 체크 ${n.checklist.length}건 기준`
      : `점수 미입력 · 체크 ${n.checklist.length}건`,
    aiInline: storedAiText ?? ruleInline,
    aiBadge,
    /* [1217 · 개선 9] "남양주시 e편한세상다산 방문 기록 기준 항목 평점 3.6/5. 강점 입지 우수 (4/5), 축별 점수 참고." —
       지역 · 단지 이름은 바로 위 머리에 있고, "축별 점수 참고"는 아무것도 말하지 않았다. 숫자 · 강점 · 약점만 한 줄로 */
    aiSummary: scored
      ? [
          `항목 평점 ${avg.toFixed(1)}/5`,
          goodPoints[0] ? `강점 ${goodPoints[0]}` : null,
          cautionPoints[0] ? `약점 ${cautionPoints[0]}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "축 점수 미입력 · 기록 점수 없음",
    totalScore: total,
    scoredAxisCount,
    weakestAxis: weakest ? { label: weakest[0], score: weakest[1] } : null,
    // 값이 기록되지 않은 축(0점)은 막대에서 생략 — 없는 기록을 있는 것처럼 그리지 않는다
    scoreBars: scoreEntries
      .filter(([, v]) => v > 0)
      .map(([label, v]) => ({
        label,
        value: Math.round(v * 20),
        bad: v <= 2,
      })),
    radar: scoreEntries.map(([label, v], i) => ({ key: ["location", "school", "transport", "facility", "future"][i], label, score: v > 0 ? Math.round(v * 20) : null })),
    avgScore: scored ? Math.round(avg * 10) / 10 : null,
    checklistDone: doneCount,
    checklistTotal: n.checklist.length,
    // 이 화면의 수치는 전부 작성자가 직접 남긴 방문 기록에서 나온다 —
    // 실거래가를 근거로 쓰지 않으므로 출처에 적지 않는다.
    sourceLabel: isLabAuthor(n.authorLabel) ? "내집나우 Lab 자료 조사(실거래·통계·언론 원문)" : "작성자 직접 방문 기록",
    baseDate: dayLabel(n.updatedAt) || dayLabel(n.visitDate),
    regionLabel: n.region,
    complexLabel: displayTitle,
  };
}

/* ---------- SEO (20b): generateMetadata — 공개 노트만 index ---------- */
/* fetchPublicNote 헬퍼는 제거 — 실패와 없음을 둘 다 null 로 뭉개서
   소프트 404 수복(아래)에 필요한 구분을 지우고 있었다. */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  /* [969 · 20] 페이지와 같은 요청 메모(React cache) — 예전엔 여기서 getNote 를 따로 불러
     요청마다 노트 조회가 두 번이었다. 실패·없음은 예전처럼 noindex 로 접는다. */
  const loaded = await loadNote(id);
  const note: InspectionNote | null = loaded.kind === "ok" ? loaded.note : null;
  if (!note || !note.isPublic) {
    // 비공개 노트·없는 노트·조회 실패는 색인 금지 (20b 색인 정책)
    return {
      /* [970 · C-25] 제목 접미 통일 `| 내집나우`(아래 정상 경로와 같은 접미) */
      title: "임장노트 | 내집나우",
      robots: { index: false, follow: false },
    };
  }

  const displayTitle = note.aptName?.trim() || note.title;
  /* [1082] 예전 규칙 제목("○○ 임장 기록")은 보여 줄 때 새 규칙으로(lib/notes/title-rule) · "임장노트" 접미 중복 금지 */
  const seoTitle = noteDisplayTitle(note, unitFromMetadata(note.metadata));
  const title = noteMetaTitle(seoTitle, note.region);
  const description = (
    note.summary?.trim() ||
    note.sections.memo?.trim() ||
    `${note.region} ${displayTitle} ${isLabAuthor(note.authorLabel) ? "자료 조사 기록(실거래·통계)" : "직접 방문 임장 기록"}. 채광·소음·주차·교통 평가와 좋았던 점·주의할 점.`
  ).slice(0, 150);
  const canonical = `${BASE_URL}/notes/${note.id}`;

  // 동적 OG 이미지 — 실데이터(제목·점수·4축)를 URL 인코딩 (metadataBase 기준 절대화)
  /* [1222 · 11] 공유 미리보기 = "<단지명> 임장노트" + 숫자 하나(기록 점수 링). 큰 글자 칸(title)에 단지명을 — 예전엔 노트 제목
     ("○○ 84㎡ 임장노트 · 2026년 11월")이 큰 글자, 단지명은 그 위 작은 줄이었다. 단지명이 없으면 노트 제목 그대로.
     빈 점수 · 빈 축은 라우트가 예시 값("81" · 예시 4축)으로 채우므로 "없음" 꼴로 보낸다(ogNoteScoreParam · ogNoteBadgesParam) */
  const view = toView(note);
  const shareTitle = noteShareTitle(note);
  const aptTrim = note.aptName?.trim() ?? "";
  const ogQuery = new URLSearchParams({
    title: aptTrim || seoTitle,
    score: ogNoteScoreParam(view.totalScore),
    badges: ogNoteBadgesParam(view.axes.map((a) => `${a.label} ${a.level}`)),
  });
  // 좌표가 있으면 OG 카드에 네이버 Static Map 썸네일 노출(키 있을 때). 없으면 지도 없이 폴백.
  {
    const m = (note.metadata ?? {}) as Record<string, unknown>;
    const lat = Number(m.lat ?? m.latitude);
    const lng = Number(m.lng ?? m.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      ogQuery.set("lat", String(lat));
      ogQuery.set("lng", String(lng));
    }
  }

  /* [1012 · 썸네일] 고른 썸네일이 있으면 공유 카드 다음 장으로(정사각) — 없으면 지금 카드만.
     [1218 · 50] 첫 장(카카오 · 메신저 미리보기가 집는 og:image)은 썸네일 사진 + 점수 + 단지명이 든 노트 카드.
     사진은 우리 스토리지 주소만(isAllowedCoverPhoto — OG 라우트가 한 번 더 거른다). 없으면 사진 없는 카드 그대로 */
  const cover = resolveNoteCover(note);
  const ogPhoto = cover.photoUrl ?? note.photos.find((p) => isAllowedCoverPhoto(p)) ?? null;
  if (ogPhoto) ogQuery.set("photo", ogPhoto);
  /* [1222 · 11] apt(제목 위 작은 줄)는 보내지 않는다 — 단지명이 이미 큰 글자 칸에 있다(같은 이름 두 번) */
  if (isLabAuthor(note.authorLabel)) ogQuery.set("lab", "1");
  return {
    title,
    description,
    alternates: seoAlternates(`/notes/${note.id}`),
    robots: { index: true, follow: true },
    openGraph: {
      /* [1222 · 11] og:title = "<단지명> 임장노트" — <title>(검색 결과)은 위 규칙 그대로(면적 · 방문월 · 지역) */
      title: shareTitle,
      description,
      url: canonical,
      siteName: "내집나우",
      locale: "ko_KR",
      type: "article",
      publishedTime: note.createdAt,
      modifiedTime: note.updatedAt,
      images: [
        {
          url: `/api/og/note?${ogQuery.toString()}`,
          width: 1200,
          height: 630,
          alt: `${shareTitle} 카드`,
        },
        ...(cover.template && cover.url
          ? [{ url: cover.url, width: 720, height: 720, alt: `${note.title} 썸네일` }]
          : []),
      ],
    },
  };
}

/* ---------- JSON-LD (Article) — 공개 노트만 ---------- */

/* 문자열이 아니라 **객체**를 돌려준다. 예전에는 여기서 JSON.stringify 한 결과를 그대로
   dangerouslySetInnerHTML 에 넣었는데, note.title·authorLabel 은 사용자가 적는 값이라
   `</script><script>…` 를 넣으면 문서에 실행 가능한 스크립트가 그대로 박혔다(저장형 XSS).
   직렬화와 `<` 이스케이프는 공용 <JsonLd>(lib/seo/jsonld.ts jsonLdScript 와 같은 규칙)에
   맡긴다 — 이 파일의 다른 JSON-LD(noteJsonLd)도 이미 그 경로를 쓴다. */
function articleJsonLd(note: InspectionNote): Record<string, unknown> {
  const displayTitle = note.aptName?.trim() || note.title;
  /* [1232 · G5] Article 에 image 가 없었다(운영 JSON-LD 실측: 노트 15편 전부) — 표지 사진 → 첫 사진 → 사이트 기본 공유 그림.
     사진은 우리 스토리지 주소만(공유 카드와 같은 거름 isAllowedCoverPhoto). */
  const coverPhoto = resolveNoteCover(note).photoUrl ?? note.photos.find((p) => isAllowedCoverPhoto(p)) ?? null;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: noteDisplayTitle(note, unitFromMetadata(note.metadata)),
    description:
      note.summary?.trim() ||
      `${note.region} ${displayTitle} ${isLabAuthor(note.authorLabel) ? "자료 조사 기록" : "직접 방문 임장 기록"}`,
    datePublished: note.createdAt,
    dateModified: note.updatedAt,
    image: coverPhoto ?? `${BASE_URL}/og-image`,
    author: {
      "@type": "Person",
      name: displayAuthorLabel(note.authorLabel) || "내집나우 스카우트",
    },
    /* [1007 · P2] 전역 Organization 노드 참조(@id) — 페이지마다 다른 발행 주체 노드가 생기지 않게
       (WebPage·Dataset·뉴스 NewsArticle 과 같은 모양, lib/seo/jsonld.ts publisherRef) */
    publisher: publisherRef(),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${BASE_URL}/notes/${note.id}`,
    },
    articleSection: note.region,
    about: {
      "@type": "ApartmentComplex",
      name: displayTitle,
      address: note.region,
    },
  };
}

/* ---------- JSON-LD (항목 H37) — 공유 JsonLd 헬퍼용 오브젝트 빌더 ----------
   점수(0~100)가 있으면 Review. 존재하는 필드만 채워 반환한다.
   [1232 · G4] 점수가 없으면 null — 예전엔 두 번째 Article 을 내 한 쪽에 Article 이 두 개였다(위 articleJsonLd 와 같은 글 ·
   하나는 image · 발행자 없음). 글 노드는 articleJsonLd 하나로 둔다. */
function noteJsonLd(
  note: InspectionNote,
  view: NoteView,
): Record<string, unknown> | null {
  const apt = note.aptName?.trim() || undefined;
  const author = displayAuthorLabel(note.authorLabel) || "내집나우 스카우트";
  const datePublished = note.createdAt || undefined;
  const headline = noteDisplayTitle(note, unitFromMetadata(note.metadata)); // [1082] 예전 규칙 제목은 새 규칙으로
  const score = view.totalScore;

  if (score != null && score > 0) {
    return {
      "@context": "https://schema.org",
      "@type": "Review",
      headline,
      author: { "@type": "Person", name: author },
      reviewRating: {
        "@type": "Rating",
        ratingValue: score,
        bestRating: 100,
      },
      ...(apt ? { itemReviewed: { "@type": "Residence", name: apt } } : {}),
      ...(datePublished ? { datePublished } : {}),
    };
  }

  return null;
}

/* ---------- 페이지 ---------- */

/** [1180] 저장한 사람 수 한 칸 — 곁다리라 못 읽으면 없다 */
async function NoteSavedCount({ noteId }: { noteId: string }) {
  const n = await countSavedForTarget("note", noteId).catch(() => 0);
  if (!n) return null;
  return (
    <span className="chip inline-flex min-h-[32px] items-center border border-line bg-surface px-3 t-sub font-bold tabular-nums text-text-2">
      저장 {n.toLocaleString("ko-KR")}명
    </span>
  );
}

export default async function NoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ai?: string; quota?: string; saved?: string }>;
}) {
  const { id } = await params;
  const { ai: aiStatusRaw, quota: quotaRaw, saved: savedRaw } = await searchParams;
  /* [1005 · A4] `?ai=` 는 작성 화면이 남기는 단계 표시다 — pending(방금 요청) · ok · rule · fail.
     화이트리스트 밖은 null(일반 열람). 실제 상태는 아래에서 저장된 분석과 합쳐 판정한다. */
  const aiQuery = readAiQuery(aiStatusRaw);

  // 뷰어 세션 — 소유자면 비공개 노트도 열람 + 공개/비공개 토글 제공
  /* [949] 세션과 노트 본문은 서로 독립이라 나란히 받는다 — 예전엔 세션(Auth 쿠키
     검증) 뒤에 노트를 읽어 왕복 하나가 통째로 직렬이었다. 이 페이지는 동적
     렌더라 요청마다 이 직렬이 그대로 TTFB 였다(실측 콜드 0.98s). */
  /* [969 · 20] 계측 — 파도별 ms 를 아래 [note-timing] 한 줄로 남긴다(표본 1/20) */
  const t0 = Date.now();
  const [session, loaded] = await Promise.all([safeAuth(), loadNote(id)]);
  const tNote = Date.now();
  const viewerEmail = session?.user?.email?.trim().toLowerCase() ?? null;

  // 조회 실패 — "노트가 없다"고 말하면 거짓이므로 실패 그대로 알린다.
  if (loaded.kind === "error") {
    return (
      <>
        <ShellBreadcrumb>임장노트</ShellBreadcrumb>
        <ErrorState
          title="노트 불러오기 실패"
          desc="잠시 후 다시 시도해 주세요."
          cause={loaded.message}
          action={{ label: "임장노트 목록", href: "/notes" }}
        />
      </>
    );
  }

  // 미존재 노트는 404. 비공개 노트는 소유자가 아니면 존재 여부까지 숨긴다.
  if (loaded.kind === "missing") notFound();
  const realNote = loaded.note;
  const isOwner = Boolean(
    viewerEmail && realNote.authorEmail.toLowerCase() === viewerEmail,
  );
  /* 무료 소유자 판정 — 인라인 업그레이드 카드용(항목 38). 세션 plan 클레임만
     본다: 여기서 DB 를 또 읽을 만큼 중요한 판정이 아니고, 유료인데 무료로
     보이는 최악의 경우에도 카드 한 장이 더 보일 뿐이다. */
  const viewerPlanRaw = ((session?.user as { plan?: string } | undefined)?.plan ?? "free")
    .toLowerCase()
    .trim();
  const isFreeViewer = viewerPlanRaw === "free" || viewerPlanRaw === "basic" || viewerPlanRaw === "";
  /* 비공개 노트 — 소유자 외에는 원칙 차단. 단, 이 노트를 전달물로 파는 유료
     리포트를 **구매한 사람**은 열람한다(크리에이터 판매 루프의 전달 지점).
     실패는 잠기는 방향(비공개 유지)이라 안전하다. */
  /* [949] 여기부터의 조회 네 가지(구매 확인·단지 링크·회차 목록·비교 후보)는
     서로 독립이다 — 예전엔 차례로 await 해 왕복 4개가 직렬이었다. 함께 띄우고
     결과만 순서대로 판정한다. 구매 확인이 "잠금"으로 끝나면 나머지는 버려질
     뿐이고(화면에 닿지 않는다), 그 경우는 드물다(비공개 노트 + 비소유자 + 로그인). */
  const visitComplexId =
    typeof realNote.metadata?.complexId === "string"
      ? realNote.metadata.complexId.trim()
      : "";
  const visitApt = realNote.aptName?.trim() ?? "";
  /* [1005 · A4] AI 정리 상태 — 저장된 분석이 있으면 그것이 진실(ready/rule), 없으면 쿼리가
     말하는 단계(pending → 폴링 카드 · fail → 실패). 저장 직후(postSave)는 소유자가 `?ai=` 를
     달고 온 경우이되 pending 은 아직 아니다 — 결과가 오기 전엔 "다음 행동"을 재촉하지 않는다. */
  /* [1005 · M3] 수정 저장 — PATCH 는 옛 aiAnalysis 를 남기고 새 정리는 아직 도는 중이다. 저장된
     분석이 **지금 내용의 것인지**를 AI 라우트와 같은 해시(lib/notes/content-hash)로 대조한다.
     다르면(stale) 있는 분석을 무시하고 pending — 옛 요약을 "반영됐어요"로 내보내지 않는다.
     intent 는 작성 화면이 라우트에 보낸 값과 같은 규칙(방문 목적 → 실거주 기본)이다. */
  const hasAnalysis = hasAiAnalysis(realNote.aiAnalysis);
  const expectedHash = noteContentHash(realNote, retryDefaultIntent(realNote));
  const stale =
    aiQuery === "pending" && hasAnalysis && storedContentHash(realNote) !== expectedHash;
  const aiState = aiStateOf({
    query: aiQuery,
    hasAnalysis,
    analysisMode: analysisModeOf(realNote.aiAnalysis),
    stale,
  });
  const postSave = isOwner && aiQuery !== null && aiState !== "pending";
  const wantsNearby = postSave && Boolean(realNote.region.trim());
  /* NoteForm 이 예전엔 저장 리다이렉트에 quota=1 을 실어 보냈다 — AI 월간 한도에 걸린 채
     저장된 경우다. 그 값을 버리면 가치가 전달된 바로 그 화면(정리된 노트)에서 업그레이드
     안내가 나갈 기회가 사라진다(항목 38). [1005 · M7] 작성 화면은 이제 AI 응답을 기다리지
     않아 quota=1 을 보낼 수 없다 — 대신 라우트가 한도 폴백에 적는 engine 표기(`rule-based-v1
     (quota)`)를 저장 직후 화면에서 읽는다. 쿼리는 호환용으로 남긴다(/map WelcomeHandoff 동일). */
  const quotaHit = quotaRaw === "1" || (postSave && isQuotaFallback(realNote.aiAnalysis));
  /* [967 · 12] 댓글은 공개 노트(또는 소유자 본인)에만 — 이 페이지는 force-dynamic 이라
     요청마다 렌더되므로 다른 요청별 조회(구매 확인·회차 목록)와 같은 방식으로 서버에서
     함께 읽는다. 공개 캐시가 없으니 뷰어별 "내 댓글" 판정을 서버에서 해도 새지 않는다.
     실패는 댓글 섹션만 "못 불러왔다" 로 접는다(노트 본문이 우선). */
  const wantsComments = realNote.isPublic || isOwner;
  /* [969 · 20] 뷰어와 무관한 조회만 데이터 캐시로 — **공개 노트 + 비소유자** 에서만.
     · 회차 목록: 캐시본은 공개 회차만 담는다(비소유자 화면과 같은 집합). 소유자는
       비공개 회차도 봐야 하므로 실조회 그대로.
     · 댓글: 비로그인 뷰어만 캐시. 로그인 뷰어의 "내 댓글" 판정은 author_email 이
       필요한데 공개 응답 모양에는 없으므로 실조회(listNoteCommentsForViewer).
     · 단지 링크(resolveComplexHref)는 이미 6시간 데이터 캐시([948])라 손대지 않는다.
     · 구매 확인·인근 단지·세션·플랜은 뷰어별 값이라 캐시하지 않는다.
     캐시 로더는 공개 노트가 아니면 던지므로(assertPublic) 조건을 여기서 먼저 건다. */
  const useCachedVisits = realNote.isPublic && !isOwner;
  const useCachedComments = realNote.isPublic && !isOwner && !viewerEmail;
  /* [1043 · 임장노트 참여] 독자 평가(별점) — 공개 노트에만. 요약(인원·평균)과 보는 사람의 점수를 한 번에 읽는다.
     실패는 평가 칸만 접는다(노트 본문·댓글이 우선) — "평가 없음"으로 그리지 않는다. */
  const wantsRating = realNote.isPublic;
  /* [1232 · F7] 서버 대기 직렬 셋 → 이 파도 하나로. 예전엔 이 Promise.all 이 끝난 뒤에 ① 단지 대표 실거래가(단지 링크 → 가격)
     ② 작성자 전문가 마크 ③ 이어받은 노트(revisitOf)를 차례로 await 해 왕복이 최대 셋 더 직렬로 붙었다 — 동적 렌더라 그대로 첫 HTML 지연.
     운영 실측(390px): 응답 시작 → HTML 끝 약 350ms(본문이 그 뒤에야 그려진다). 셋 다 노트 행만 있으면 시작할 수 있어 여기서 함께 띄운다.
     가격은 단지 링크 해석에 이어 붙인다(같은 파도 안 · 다른 조회와 겹친다). 실패는 종전처럼 각자 빈칸. */
  const complexHrefP = resolveComplexHref(realNote.aptName, realNote.region).catch((): string | null => null);
  const verdictPriceP = complexHrefP.then((href) => {
    const cid = href && href.startsWith("/complex/") ? href.slice("/complex/".length) : null;
    if (!cid) return null;
    return resolveComplexPrice(cid)
      .then((r) =>
        r.ok
          ? {
              priceKrw: r.price.priceKrw,
              bandLabel: areaBandDisplayLabel(r.price.bandLabel),
              /* [1006] 평 표기도 같이 — 설정(면적 단위)이 평인 사람은 클라이언트 섬이 이걸 고른다 */
              bandLabelPyeong: areaBandLabels(r.price.bandSlug, r.price.bandLabel).pyeong,
              latestYm: r.price.latestYm,
            }
          : null,
      )
      .catch((): null => null);
  });
  /* [1047] 작성자가 인증 전문가면 메타 줄 끝(작성자 이름) 옆에 마크 — Lab 노트는 사람 작성자가 아니라 붙이지 않는다 */
  const expertBadgeP = isLabAuthor(realNote.authorLabel)
    ? Promise.resolve(null)
    : loadExpertBadges([realNote.authorEmail])
        .then((m) => m.get(realNote.authorEmail.trim().toLowerCase()) ?? null)
        .catch(() => null);
  const revisitOfEarly = revisitOfId(realNote);
  const prevLoadedP =
    revisitOfEarly && revisitOfEarly !== realNote.id ? loadNote(revisitOfEarly) : Promise.resolve(null);
  const [purchasedAccess, complexHref, groupedR, nearbyRowsR, commentsR, ratingR, verdictPrice, authorExpertBadge, prevLoaded] = await Promise.all([
    (async () => {
      if (realNote.isPublic || isOwner || !viewerEmail) return false;
      const reportId = await findPaidReportIdByNote(realNote.id);
      if (!reportId) return false;
      return hasPurchased(reportId, viewerEmail).catch(() => false);
    })(),
    // 아파트명(+지역)으로 실 단지 id 조회 — 못 찾으면 링크 숨김
    complexHrefP,
    // 방문 기록 비교 — complexId 우선, 없으면 aptName. 비소유자는 공개 회차만.
    visitComplexId || visitApt
      ? (useCachedVisits
          ? listPublicVisitGroupCached(realNote)
          : visitComplexId
            ? listNotesByAuthorForComplex(realNote.authorEmail, visitComplexId)
            : listNotesByAuthorForApt(realNote.authorEmail, visitApt)
        ).then(
          (rows) => ({ ok: true as const, rows }),
          () => ({ ok: false as const }),
        )
      : Promise.resolve({ ok: false as const }),
    wantsNearby
      ? listComplexesInDistrict(realNote.region.trim(), 6).then(
          (rows) => ({ ok: true as const, rows }),
          () => ({ ok: false as const }),
        )
      : Promise.resolve({ ok: false as const }),
    wantsComments
      ? (useCachedComments
          ? listPublicNoteCommentsCached(realNote).then(
              (comments): { comments: NoteComment[]; ownCommentIds: string[] } => ({
                comments,
                ownCommentIds: [],
              }),
            )
          : listNoteCommentsForViewer(realNote.id, viewerEmail)
        ).then(
          (r) => ({ ok: true as const, ...r }),
          (e: unknown) => {
            console.error("[/notes/[id]] 댓글 조회 실패:", e);
            return { ok: false as const };
          },
        )
      : Promise.resolve({ ok: false as const }),
    wantsRating
      ? getNoteRating(realNote.id, viewerEmail).then(
          (r) => ({ ok: true as const, ...r }),
          (e: unknown) => {
            console.error("[/notes/[id]] 독자 평가 조회 실패:", e);
            return { ok: false as const };
          },
        )
      : Promise.resolve({ ok: false as const }),
    verdictPriceP,
    expertBadgeP,
    prevLoadedP,
  ]);
  /* [969 · 20] [note-timing] — 노트 파도(세션∥노트행)와 곁다리 파도를 따로 잰다.
     path=cache 면 노트 행이 데이터 캐시에서 왔다는 뜻이고, visits/comments 는 그 조회가
     캐시(cache)·실조회(db)·생략(skip) 중 무엇이었는지다. 배포 뒤 이 줄로 "공개 비로그인
     열람에서 DB 왕복이 실제로 0이 됐는지" 를 읽는다. 이메일·제목은 싣지 않는다. */
  const tSide = Date.now();
  if (shouldLogNoteTiming()) {
    const viewerKind = isOwner ? "owner" : viewerEmail ? "member" : "anon";
    const visitsPath = !(visitComplexId || visitApt) ? "skip" : useCachedVisits ? "cache" : "db";
    const commentsPath = !wantsComments ? "skip" : useCachedComments ? "cache" : "db";
    /* 생략(skip)은 실패가 아니다 — 조회를 한 것만 센다 */
    const fail =
      (visitsPath !== "skip" && !groupedR.ok ? 1 : 0) +
      (commentsPath !== "skip" && !commentsR.ok ? 1 : 0);
    console.info(
      `[note-timing] path=${loaded.source} public=${realNote.isPublic ? 1 : 0} viewer=${viewerKind} ` +
        `visits=${visitsPath} comments=${commentsPath} note=${tNote - t0}ms side=${tSide - tNote}ms ` +
        `total=${tSide - t0}ms fail=${fail} id=${id.slice(0, 8)}`,
    );
  }
  if (!realNote.isPublic && !isOwner && !purchasedAccess) notFound();

  let visits: Visit[] | undefined;
  /* [#72] 재방문 변화 — 이 노트 직전 회차와의 점수·메모 변화 자동 요약 */
  let revisitDelta: RevisitDelta | null = null;
  /* [996 · 4] 이 노트가 "이어받았다"고 적은 노트(metadata.revisitOf — 995 프리필)가 있으면
     같은 단지 묶음의 순번이 아니라 **그 노트**와 견준다. 순번은 단지 id 로 묶은 것이라
     같은 단지를 다른 이름으로 적은 노트·중간에 지운 노트가 있으면 엉뚱한 것과 비교한다.
     열람 규칙은 회차 묶음과 같다: 같은 작성자의 노트만, 비소유자는 공개 노트만. */
  /* [1232 · F7] 이어받은 노트는 위 파도에서 함께 읽었다(prevLoaded) */
  if (prevLoaded) {
    if (
      prevLoaded.kind === "ok" &&
      prevLoaded.note.authorEmail.toLowerCase() === realNote.authorEmail.toLowerCase() &&
      (isOwner || prevLoaded.note.isPublic)
    ) {
      const prevRound = Number((prevLoaded.note.metadata as Record<string, unknown> | undefined)?.round);
      const fromIdx = Number.isInteger(prevRound) && prevRound >= 1 ? prevRound - 1 : 0;
      revisitDelta = buildRevisitDelta(prevLoaded.note, realNote, fromIdx, fromIdx + 1);
    }
  }
  if (groupedR.ok) {
    try {
      const grouped = groupedR.rows;
      let visible = isOwner ? grouped : grouped.filter((x) => x.isPublic);
      if (!visible.some((x) => x.id === realNote.id)) visible = [...visible, realNote];
      visits = visible.map((x, i) => {
        const scored = hasInspectionScores(x.scores);
        const avg = inspectionAverageScore(x.scores);
        const checks = `${x.checklist.filter((c) => c.done).length}/${x.checklist.length}`;
        return {
          id: x.id,
          label: `${i + 1}차 · ${dayLabel(x.visitDate)}`,
          summary: scored ? `항목 평점 ${avg.toFixed(1)}/5 · 체크 ${checks}` : `점수 미입력 · 체크 ${checks}`,
          latest: x.id === realNote.id,
        };
      });
      /* [#72] 이 노트가 2회차 이상이면 직전 회차와의 변화 요약을 만든다 —
         [996 · 4] revisitOf 로 이미 만들었으면 그것이 우선이다 */
      const currIdx = visible.findIndex((x) => x.id === realNote.id);
      if (currIdx > 0 && !revisitDelta) {
        revisitDelta = buildRevisitDelta(
          visible[currIdx - 1],
          visible[currIdx],
          currIdx - 1,
          currIdx,
        );
      }
    } catch {
      visits = undefined;
    }
  }
  /* [996 · 4] 작성자의 판단 — 판단 카드 헤드라인. 깨진 값은 null(없는 것으로 그린다) */
  const noteDecision = decisionFromMetadata(realNote.metadata);

  const v = toView(realNote, visits);
  const noteReviewLd = noteJsonLd(realNote, v); /* [1232 · G4] 점수 있는 노트만 Review — 없으면 null(글 노드는 articleJsonLd 하나) */
  /* [1047] 작성자 전문가 마크(authorExpertBadge)는 [1232 · F7] 위 파도에서 함께 읽었다 */
  const hasLlmAi = v.aiBadge === "AI 생성";
  const ruleBasedSummary = v.aiBadge.startsWith("규칙");
  /* [967 · 11] 미니맵 좌표 — metadata.lat/lng (NoteForm 이 저장, OG 이미지도 같은 값을 쓴다) */
  const noteCoords = noteCoordsFromMetadata(
    (realNote.metadata ?? null) as Record<string, unknown> | null,
  );
  /* [967 · 12] 댓글 뷰 — 상대시각은 서버에서 계산해 넘긴다(hydration 불일치 방지) */
  const commentViews: NoteCommentView[] = commentsR.ok ? commentsR.comments : [];
  const commentLabels = Object.fromEntries(
    commentViews.map((c) => [c.id, relativeTime(c.createdAt)]),
  );
  const canModerateComments = isOwner || isAdmin(session);
  /* [1232 · G6] 단지 href 가 정규 슬러그(`/complex/<지역-단지>.<id>`)로 바뀌어 순수 id 는 공용 되짚기로 */
  const complexIdFromHref = complexIdFromHrefOf(complexHref);
  const mapCompareParams = new URLSearchParams();
  if (realNote.region.trim()) {
    mapCompareParams.set("region", realNote.region.trim());
  }
  if (complexIdFromHref) mapCompareParams.set("complexId", complexIdFromHref);
  mapCompareParams.set("noteId", id);
  if (realNote.aptName?.trim()) {
    mapCompareParams.set("apt", realNote.aptName.trim());
  }
  const mapCompareHref = `/map?${mapCompareParams.toString()}`;

  /* [993] 판단 카드의 "대표 실거래가 + 기준월"(verdictPrice) — 단지가 실거래와 매칭될 때만. [1232 · F7] 위 파도에서 함께 읽었다 */
  /* [993] LLM 결론(inspectionReport.verdict·recommendedAction)은 저장만 되고 상세가 안 그렸다 */
  const storedReport = (realNote.metadata?.inspectionReport ?? null) as
    | { verdict?: unknown; recommendedAction?: unknown }
    | null;
  const reportVerdict =
    typeof storedReport?.verdict === "string" && storedReport.verdict.trim().length > 0
      ? storedReport.verdict.trim()
      : null;
  const reportAction =
    typeof storedReport?.recommendedAction === "string" && storedReport.recommendedAction.trim().length > 0
      ? storedReport.recommendedAction.trim()
      : null;

  /* [945 · 실사용50 #18] 저장 직후 "다음 행동" — 같은 구에서 거래가 활발한
     비교 후보 단지 3곳. 실거래 이력 있는 단지만 나오는 매트뷰 기반이라
     빈 추천을 지어내지 않는다. 실패는 조용히 접는다(저장 화면이 우선). */
  let nearbyCandidates: Array<{ id: string; name: string; sub: string }> = [];
  if (wantsNearby && nearbyRowsR.ok) {
    const sameApt = (realNote.aptName ?? "").trim();
    nearbyCandidates = nearbyRowsR.rows
      .filter((c) => c.name !== sameApt)
      .slice(0, 3)
      .map((c) => ({
        id: c.id,
        name: c.name,
        sub: [c.district, c.build_year ? `${c.build_year}년` : null]
          .filter(Boolean)
          .join(" · "),
      }));
  }

  /* [1005 · A4] 저장 직후 "다음 행동" 한 장 — 판단 카드(히어로) 바로 아래. 예전엔 위에 배너
     여섯 장이 쌓였다(LLM/규칙/실패 안내 · AI 진단 딥링크 · 근처 후보 · 한도). 첫 줄은 AI 결과가
     어떻게 됐는지(반영·규칙만·미반영)를 사실대로, 그 아래는 행동 셋뿐인 유리 알약 줄:
     지도 비교(루프) · AI 진단(단지가 있을 때, [AI-40] 가장 뜨거운 순간의 제안) · 카드 공유([D008]
     지금 있는 유일한 무료 홍보 채널). 단지가 없으면 AI 진단 자리에 회차 기록. 재시도 버튼은
     아래 AI 요약 패널에 있으므로 여기서 또 만들지 않는다. */
  const aptForTools = realNote.aptName?.trim() ?? "";
  /* [1015 · 규칙 D] 대시로 잇던 두 문장을 마침표로, 사실만 */
  const nextActionHeadline =
    aiState === "ready"
      ? "저장됨 · AI 정리 반영됨"
      : aiState === "rule"
        ? "저장됨 · 규칙 기반 요약만 있음. AI 정리 재시도는 아래 요약 패널에서."
        : "저장됨 · AI 정리 미반영. 재시도는 아래 요약 패널에서.";
  const nextActionLinks: Array<{ label: string; href: string }> = [
    { label: "지도에서 비교", href: mapCompareHref },
    aptForTools
      ? {
          label: "AI 진단",
          href: `/analysis/ai/ai-diagnosis?apt=${encodeURIComponent(aptForTools)}&region=${encodeURIComponent(realNote.region)}`,
        }
      : { label: "회차 기록", href: `/notes/new?revisit=${encodeURIComponent(realNote.id)}` },
    { label: "카드로 공유", href: `/notes/${realNote.id}/card` },
  ];
  const nextActionCard = postSave ? (
    <section aria-label="다음 행동" className="lg-glass rise-in flex flex-col gap-2.5 p-4">
      <p className={`t-body font-bold ${aiState === "ready" ? "text-ink" : "text-text-2"}`}>
        {nextActionHeadline}
      </p>
      {/* 유리 알약 줄 — 셋이 390px 안에 들어가지만(≈280px) 긴 단지명 폰트 확대에 대비해 가로 스크롤 */}
      <nav
        aria-label="다음 행동 바로가기"
        className="lg-capsule max-w-full self-start overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {nextActionLinks.map((a) => (
          <Link key={a.href} href={a.href} className="flex min-h-[40px] items-center">
            {a.label}
          </Link>
        ))}
      </nav>
      {/* [1022 · 정렬·글씨·테마] "실데이터 기준" 부연 라벨 삭제(1015 규칙 C 와 같은 처리) */}
      {aptForTools && (
        <p className="t-caption text-text-3">AI 진단 · {aptForTools} · 첫 실행 +100P</p>
      )}
    </section>
  ) : null;

  /* [945 #18] 저장 직후 다음 임장 후보 ①비교 후보 ②비교 담기 ③다음 임장 — 루프가 "저장"에서
     끝나지 않게 한다. [1005] 본문 아래(도구 줄 다음, 댓글 앞)로 내렸다 — 방금 쓴 노트보다
     먼저 읽을 것이 아니다. 후보가 없으면 통째로 접는다. */
  const nearbyCard =
    postSave && nearbyCandidates.length > 0 ? (
      <section
        aria-label="근처 비교 후보"
        className="rise-in-1 card flex flex-col gap-2 rounded-3xl p-5 max-md:p-3.5"
      >
        {/* [1015 · 규칙 D] 물음형 제목("다음 임장, 근처 비교 후보로 이어가 볼까요?") → 명사 + 사실 한 줄 */}
        <h2 className="t-section text-ink">근처 비교 후보</h2>
        <p className="t-caption text-text-3">{realNote.region} 최근 거래 많은 단지</p>
        {/* [1015 · 규칙 I] 단지 행 묶음 = 리퀴드 판(거래·단지 = blue) */}
        <div className="mt-1 flex flex-col divide-y" data-tone="blue">
          {nearbyCandidates.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 py-2">
              <Link
                href={complexHrefFromId(c.id)}
                className="inline-block min-w-0 flex-1 py-[5px] no-underline"
              >
                <span className="t-body font-bold text-ink">{c.name}</span>
                {c.sub && <span className="ml-1.5 t-caption text-text-3">{c.sub}</span>}
              </Link>
              <CompareTrayButton complexId={c.id} name={c.name} region={realNote.region} />
              <Link
                href={`/notes/new?apt=${encodeURIComponent(c.name)}&region=${encodeURIComponent(realNote.region)}`}
                className="btn-soft btn-sm shrink-0 no-underline"
              >
                다음 임장 노트
              </Link>
            </div>
          ))}
        </div>
      </section>
    ) : null;

  /* [1005 · A4] AI 요약 패널 — pending 이면 이 자리에 폴링 카드가 서고, 이 패널은 "나중에 볼게요"
     뒤의 폴백이 된다(규칙 기반 요약 + 재시도). 결과가 오면 폴링 카드가 ?ai=ok 로 다시 렌더한다. */
  /* [1078] 규칙 기반 "요약" 남색 판은 맨 위 판단 카드(기록 점수 링 · 레이더 · 약한 축)와 같은 수를 한 번 더 그렸다(운영 실측) →
     규칙 기반이면 그리지 않는다(소유자에게는 다시 요청 단추 한 줄만). AI 모델이 쓴 요약일 때만 남색 "AI 요약" 판. */
  const aiSummaryPanel = ruleBasedSummary ? (
    isOwner && !hasLlmAi ? (
      <div className="card flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3">
        <span className="t-sub text-text-3">AI 요약 없음 · 기록 점수는 위 판단 카드</span>
        <AiRetryButton noteId={id} defaultIntent={retryDefaultIntent(realNote)} />
      </div>
    ) : null
  ) : hasLlmAi && !reportVerdict ? null /* [1213 간결 · 46] 판단 카드가 이 글을 이미 한 줄로 든다 */ : (
    <AIPanel title="AI 요약" ai>
      <span className="mb-1.5 inline-flex items-center rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 t-caption font-bold text-emerald-100">
        {v.aiBadge}
      </span>
      <p className="t-body">{v.aiInline}</p>
    </AIPanel>
  );

  /* [1232 · F3] 판단 카드 레이더가 서는 조건 — 여기 둔 까닭: 간결 게이트(p1218-copy-a)가 `>` 뒤 한국어 문자열을 화면 글로 잘못 읽는다(NoteVerdictCard 와 같은 규칙 — 점수 있음 · 입력 축 3개 이상) */
  const radarShown = v.totalScore != null && v.radar.filter((r) => r.score != null).length >= 3;
  const showAxes = v.axes.some((a) => !a.fromScore) || (!radarShown && v.axes.length > 0);
  /* [1232 · F4] 머리 단추 묶음 — 작성자는 제목 카드 위 줄, 보는 사람은 제목 카드 첫 줄(아래) */
  const headActions = (
    <>
        {/* [1180] 공개 노트를 저장한 사람 수 — 0명 · 조회 실패면 그리지 않는다 */}
        {realNote.isPublic && (
          <Suspense fallback={null}>
            <NoteSavedCount noteId={realNote.id} />
          </Suspense>
        )}
        {/* [1086 · A7] 공개 노트 카카오톡 공유(키가 없으면 메뉴에 없다) — 노트는 가입 전 사람이 가장 많이 받는 링크다.
            [1218 · 20] 보는 사람의 단추는 "저장" · "공유" 둘 — 카카오톡은 "공유" 메뉴(링크 복사 · 카카오톡) 안으로 */}
        <NoteDetailActions
          noteId={id}
          isOwner={isOwner}
          initialIsPublic={realNote.isPublic}
          noteTitle={realNote.title}
          shareTitle={noteMetaTitle(noteDisplayTitle(realNote, unitFromMetadata(realNote.metadata)), realNote.region)}
          shareDescription={(realNote.summary?.trim() || `${realNote.region} 임장노트 · 채광·소음·주차·교통 평가`).slice(0, 100)}
        />
        {/* [993] "카드 덱"(/notes/[id]/deck) 버튼 제거 — 노트 출력 3종 중 card 만 남기고 보관(992)
            [1110] 노트 AI 실행 카드는 임장노트 분석 화면(/notes/analysis)에 */}
        {isOwner && !hasLlmAi && (
          <Link
            href={`/notes/analysis?noteId=${encodeURIComponent(id)}`}
            className="btn-soft px-3.5 py-2 t-body no-underline"
          >
            노트 AI 분석
          </Link>
        )}
        {/* [1217 · 상세 머리] "지도에서 비교"는 위 단추 줄에서 뺐다. [1218 · 25] 아래 다음 행동에서도 뺐다 — 판단 카드의 다음 행동(지역 보기)에 남는다 */}
    </>
  );

  return (
    <>
      <ShellBreadcrumb>{v.breadcrumb}</ShellBreadcrumb>
      {/* JSON-LD(Article) — 공개 실데이터 노트만 삽입 (20b). 이스케이프는 <JsonLd> 가 한다. */}
      <JsonLd data={articleJsonLd(realNote)} />
      {/* 항목 H37 — 공유 JsonLd 헬퍼로 Article/Review 구조화 데이터 삽입 */}
      {noteReviewLd && <JsonLd data={noteReviewLd} />}

      {/* [개선 #5] 비회원 소프트월 — 하루 3편까지 무료, 4편째부터 가입 안내.
          서버는 항상 전문을 렌더하므로 SEO·봇에 영향이 없다(컴포넌트 주석 참고).
          공개 노트에만 건다 — 구매 열람·본인 글은 realNote.isPublic 경로가 아니다. */}
      {realNote.isPublic && <NoteSoftWall noteId={realNote.id} />}
      {/* [1219 · 23] 공유 링크(utm_source=share|kakao)로 처음 온 비회원 — 노트 위 한 줄 "내집나우 · …" (한 번만 · 닫기) */}
      {realNote.isPublic && !isOwner && <ShareArrivalBandLazy />}

      {/* 구매 열람 안내 — 비공개 노트를 리포트 구매로 읽는 중임을 명시.
          이게 없으면 구매자가 "왜 남의 비공개 글이 보이지?" 하고 혼란스럽고,
          재열람 경로(/my 구매 목록)도 모른 채 떠난다. */}
      {/* [1015 · 규칙 C] 안내 띠 두 장의 파란 색면(bg-primary-soft) → 흰 카드 + 1px 선(.card) */}
      {purchasedAccess && (
        <div className="rise-in card mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 t-body text-text-1">
          <span>
            <span className="font-bold text-primary">구매한 리포트</span>의 전달물로 열람 중.
          </span>
          <Link href="/my" className="shrink-0 font-bold text-primary no-underline">
            내 구매 목록 ›
          </Link>
        </div>
      )}
      {/* AI 한도 도달 안내 — 노트는 저장됐다는 사실을 먼저, 다음 행동(구독)을
          가격과 함께. 가격은 billing-periods 단일 출처. */}
      {isOwner && quotaHit && (
        <div className="rise-in card mb-3 rounded-2xl px-4 py-3 t-body text-text-1">
          이번 달 AI 정리 한도 도달. 노트는 AI 정리 없이 저장됐어요.{" "}
          <Link href="/subscription" className="font-bold text-primary">
            PRO(월 {monthlyPrice("pro").toLocaleString("ko-KR")}원) 보기 ›
          </Link>
        </div>
      )}
      {/* [1005 · A4] 저장 직후 배너 6개(루프 안내 3종 · AI 진단 딥링크 · 근처 비교 후보 · 실패)를
          여기서 쌓지 않는다 — 390px 에서 방금 쓴 노트가 한 화면 아래로 밀렸다. 루프 안내와
          딥링크는 판단 카드 바로 아래 "다음 행동" 한 장(nextActionCard)으로 합쳤고, 근처 비교
          후보는 본문 아래(nearbyCard)로 내렸다. 소프트월·구매 안내·한도 안내는 게이트라 그대로. */}

      {/* 상단 액션 — 공유(클립보드)·공개 토글(소유자) 실동작.
          [1232 · F4] 보는 사람(저장 · 공유 두 단추)은 제목 카드 첫 줄(지역 칩 오른쪽)로 — 폰에서 단추 둘만 든 빈 줄(약 60px)이
          제목을 한 줄 아래로 밀었다. 단추가 여럿인 작성자(카드 만들기 · 수정 · 썸네일 · 공개 전환 · 삭제)는 종전 줄 그대로 */}
      {isOwner && <div className="rise-in mb-4 flex flex-wrap items-center justify-end gap-2">{headActions}</div>}

      {/* `1fr` 은 `minmax(auto, 1fr)` 이라 왼쪽 트랙이 min-content 아래로 안 줄었다.
          사진 썸네일 10장(가로 1172px)이 트랙을 밀어 올려, 400px 사이드바(판단
          근거·점수 축)가 통째로 컨테이너 밖으로 나가 있었다 — 실측: 뷰포트 1296
          에서 문서 scrollWidth 1690, 왼쪽 칼럼 1222px, aside 오른쪽 끝 1690.
          minmax(0,1fr) + min-w-0 로 고치면 왼쪽 780 / aside 848~1248 로 붙는다. */}
      {/* [1015 · 규칙 E] 폰 열 간격 gap-5 → 3, 카드 간격 4 → 3(데스크톱 그대로) */}
      <div className="grid grid-cols-1 gap-3 md:gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ===== 좌측: 노트 본문 (20a 표준 구조) ===== */}
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          {/* [1078] 머리(지역 칩 · 제목 · 방문 메타)를 판단 카드 **앞**으로 — 운영 실측: 노트를 열면 점수·레이더·AI 단추가 먼저 서고
              제목은 그 아래에 있었다(읽는 순서가 거꾸로). 무엇을 읽는지(제목)가 먼저, 판단은 그다음. 칩·제목·메타 마크업은 그대로. */}
          <div className="rise-in card flex flex-col gap-3 rounded-3xl p-6 max-md:gap-2.5 max-md:p-3.5">
            {/* ① 지역·단지 칩 */}
            {/* [1232 · F4] 보는 사람의 저장 · 공유 단추가 같은 줄 오른쪽에 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {v.chips.map((c, i) => (
                <span
                  key={c}
                  className={
                    /* [1023 · 임장노트 ③] 마지막 칩(단지)의 네이비 채움 → 테두리 칩 + 잉크 굵게 — 화면당 채움 1개는 판단 카드 */
                    i === v.chips.length - 1
                      ? "rounded-full border border-line-strong bg-surface px-2.5 py-1 t-sub font-bold text-ink"
                      : "rounded-full border border-line bg-surface px-2.5 py-1 t-sub font-bold text-text-2"
                  }
                >
                  {c}
                </span>
              ))}
            </div>
            {!isOwner && <div className="flex flex-wrap items-center justify-end gap-2">{headActions}</div>}
            </div>

            {/* ② 한 줄 총평 (= 제목) */}
            <h1 className="t-title text-ink">
              {v.oneLiner}
            </h1>

            {/* ③ 직접 방문 배지 + 방문일·작성자 */}
            <div className="flex flex-wrap items-center gap-2 t-sub">
              {v.directVisit ? (
                /* [962] 도장 — "다녀왔다"는 흔적을 배지가 아니라 도장으로. 주홍 이중 테두리, 살짝 기운 각도 */
                <span className="njn-stamp">
                  <span className="dot" aria-hidden="true" />
                  직접 방문
                </span>
              ) : (
                <span className="rounded-md bg-bg chip-pad t-sub font-bold text-text-3">
                  자료 조사
                </span>
              )}
              {/* [1043 · 임장노트 참여] 독자 평가·댓글 수 — 있을 때만, 누르면 아래 평가·댓글 칸으로.
                  [1058 · C5] 평가 칩은 클라이언트 조각(NoteRatingChip) — 평가를 남기면 머리 숫자도 바로 바뀐다(nz:note-rating).
                  서버가 그리는 첫 글자는 ratingFact 와 같은 규칙(0명이면 없음). */}
              {ratingR.ok && (
                <NoteRatingChip noteId={realNote.id} initial={{ count: ratingR.count, average: ratingR.average }} />
              )}
              {commentViews.filter((c) => !c.deleted).length > 0 && (
                <a href="#comments" className="rounded-md bg-bg chip-pad t-sub font-bold text-text-2 no-underline">
                  댓글 {commentViews.filter((c) => !c.deleted).length}
                </a>
              )}
              {/* [1215 · 39] 같은 단지 회차가 둘 이상이면 회차 비교로 가는 길을 머리에 바로(아래 "방문 기록 비교" 칸까지 내려가지 않게) */}
              {!v.lab && v.visits.length >= 2 && (
                <Link
                  href={`/notes/compare?noteId=${encodeURIComponent(id)}`}
                  className="rounded-md bg-bg chip-pad t-sub font-bold text-text-2 no-underline"
                >
                  회차 비교 {v.visits.length}회 ›
                </Link>
              )}
              {/* [#134] 사진 촬영 시각 — EXIF 기반 방문 시간(장식 신호, 사실 판정 아님) */}
              {realNote.metadata?.photoTakenAt && (
                <span className="rounded-md bg-bg chip-pad t-sub font-bold text-text-2">
                  {realNote.metadata.photoTakenAt.slice(5, 16).replace("T", " ")} 촬영
                </span>
              )}
              {/* [#71] 현장 인증 — 작성 시점에 단지 반경 2km 위치 확인을 통과한 노트.
                  [1009 · T] 설명이 title= 말풍선이라 휴대폰에서는 보이지 않았다 → 옆 ⓘ 시트(누르면 규칙·저장 범위).
                  how 는 app/notes/new/VisitVerifyCard.tsx 의 실제 판정(거리 ≤ 2,000m · 50m 버킷 · 좌표 비저장)과 같은 말.
                  [1009 · T 리뷰] 판정은 작성자 브라우저에서 하고 서버는 받은 metadata.visitVerified 를 검증 없이 저장한다(위조 가능 — 기존).
                  그래서 "근처에 있었다"고 단정하지 않고 "기기 위치로 브라우저가 판정한 표시"라고 사실대로 적는다. */}
              {v.fieldVerified && (
                <span className="inline-flex items-center gap-0.5">
                  <span className="rounded-md bg-primary-soft chip-pad t-sub font-bold text-primary">
                    현장 인증
                  </span>
                  <Explain
                    title="현장 인증"
                    body="노트를 쓸 때 작성자 기기의 위치로 브라우저가 단지 근처라고 판정한 표시예요. 서버가 위치를 다시 확인하지 않고, 적힌 내용의 사실 여부를 보증하지 않아요."
                    how={[
                      "노트를 쓸 때 ‘현재 위치로 인증하기’를 누르면 그 기기의 현재 위치와 단지 좌표 사이 거리를 브라우저 안에서 계산해요.",
                      "거리가 2km 안이면 인증 표시가 붙어요.",
                      "위치 좌표는 저장하지 않아요. 50m 단위로 뭉갠 거리와 확인 시각만 남아요.",
                    ]}
                    size={12}
                  />
                </span>
              )}
              <span className="text-text-3">
                {v.visitMeta} ·{" "}
                {/* [1056 · B8] 작성자 — 사람이면 공개 프로필 링크(글자 모양은 종전과 같다) */}
                {v.authorHref ? (
                  <Link href={v.authorHref} className="tap-line text-text-3">
                    {v.author}
                  </Link>
                ) : (
                  v.author
                )}
              </span>
              <ExpertBadge badge={authorExpertBadge} />
              {/* [1015 · 규칙 C] "운영진 예시" 설명 배지는 뺐다 — visitMeta 끝의 작성자 이름이 이미
                  "내집나우 Lab"(displayAuthorLabel)이라 메타 줄의 이름만으로 구분된다. */}
            </div>
          </div>
          {/* [993] 판단 카드 — 이 노트가 말하려는 것 한 장. [1078] 머리 다음 · 본문 앞. */}
          <NoteVerdictCard
            analysisHref={`/notes/analysis?noteId=${encodeURIComponent(id)}`}
            /* [1213 간결 · 46] 결론 문장이 없으면 AI 요약이 판단 줄이 된다 — 아래 "AI 요약" 판과 같은 글을 두 번 그리지 않는다 */
            verdict={reportVerdict ?? (hasLlmAi ? v.aiInline : v.aiSummary)}
            sourceBadge={reportVerdict ? (hasLlmAi ? "AI 생성" : v.aiBadge) : hasLlmAi ? "AI 생성" : "규칙 기반 요약"}
            recommendedAction={reportAction}
            totalScore={v.totalScore}
            scoredAxisCount={v.scoredAxisCount}
            weakestAxis={v.weakestAxis}
            radar={v.radar}
            visitDate={realNote.visitDate}
            checklistDone={v.checklistDone}
            checklistTotal={v.checklistTotal}
            price={verdictPrice}
            complexHref={complexHref}
            /* [996 · 4] 내 판단이 있으면 헤드라인, 없으면 소유자에게 "판단 남기기"(수정 3단계) */
            decision={noteDecision}
            decisionEditHref={isOwner && !noteDecision ? `/notes/${realNote.id}/edit#decision` : null}
            next={
              isOwner
                ? /* [995 · 3] apt·region 만 넘기던 것을 회차 프리필로 — 단지 id·좌표·태그·
                     체크리스트를 잇고 round 를 +1 한다(app/notes/new?revisit=). */
                  {
                    label: "이전 기록 불러와 다시 쓰기",
                    href: `/notes/new?revisit=${encodeURIComponent(realNote.id)}`,
                  }
                : realNote.aptName?.trim()
                  ? {
                      label: `${realNote.aptName.trim()} AI 종합 진단 받기`,
                      href: `/analysis/ai/ai-diagnosis?apt=${encodeURIComponent(realNote.aptName.trim())}&region=${encodeURIComponent(realNote.region)}`,
                    }
                  : { label: "지도에서 이 지역 보기", href: mapCompareHref }
            }
          />
          {/* [1005 · A4] 저장 직후에만 — 히어로 다음, 본문 앞. pending 동안은 안 그린다.
              [1026 · 노트 쓰기] 작성 화면이 단 ?saved=1(작성자)이면 같은 자리에 "저장 완료" 카드 — 결론 한 줄 + 공유(공개일 때) ·
              결정 카드에 담기 · 같은 단지 다른 노트. 이 카드가 있으면 다음 행동 카드는 그리지 않는다(같은 순간의 카드 두 장). */}
          {isOwner && isSavedFlag(savedRaw) ? (
            <NoteSavedCard
              noteId={realNote.id}
              {...savedCardView({
                aptName: realNote.aptName,
                title: realNote.title,
                totalScore: v.totalScore,
                decision: noteDecision?.choice ?? null,
                visitDate: realNote.visitDate,
                checklistDone: v.checklistDone,
                checklistTotal: v.checklistTotal,
                photoCount: realNote.photos.length,
              })}
              isPublic={realNote.isPublic}
              complex={
                visitComplexId || complexIdFromHref
                  ? { id: visitComplexId || (complexIdFromHref as string), name: visitApt || realNote.title, region: realNote.region }
                  : null
              }
              sameComplex={sameComplexLink({ noteId: realNote.id, visitCount: v.visits.length, complexHref })}
            />
          ) : (
            nextActionCard
          )}
          {/* 노트 카드 — 20a 표준 11항목 */}
          <div className="rise-in card flex flex-col gap-3.5 rounded-3xl p-6 max-md:gap-3 max-md:p-3.5">
            {/* ④ 4축 항목 평가 — 채광·소음·주차·교통 상중하. [970 · B-10] 미입력 축은 빠진다(보통으로 채우지 않는다).
                [1232 · F3] 상자를 그리는 것은 레이더에 없는 사실이 있을 때만 — 운영 실측(Lab 노트): 상자 안이 "교통 ●○○ 하" 한 칸뿐이었고,
                그 값은 교통 점수(2/5)로 정한 것이라 바로 위 판단 카드의 레이더(교통 40점) · 판단 줄(약점 교통 취약) · 주의할 점과 같은 사실이었다.
                축이 하나도 없으면 "항목 평가 · 미입력" 빈 상자도 그리지 않는다 */}
            {showAxes && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-3.5">
              <div className="flex items-center gap-1 t-sub font-bold text-text-3">
                항목 평가
                {/* [987 · 28] 이 상/중/하가 무엇인지 밝힌다 — 다녀온 사람의 인상이지 측정값이 아니다.
                    [1015 · 규칙 B] 설명 문장 한 줄이 제목 아래 상주하던 것을 ⓘ 하나로 접었다(데스크톱 hover · 폰 탭). */}
                {v.axes.length > 0 && (
                  <Explain
                    title="항목 평가"
                    body="다녀온 사람이 현장에서 느낀 인상(좋음·보통·아쉬움)을 상·중·하로 적은 값이에요. 측정한 값은 아니에요."
                    how="작성 화면의 현장 체크에서 고른 값을 먼저 쓰고, 없으면 좋았던 점·주의할 점 글의 낱말로 정해요. 교통만 교통 점수(4 이상 상 · 2 이하 하)로도 정해요. 입력이 없는 축은 빼요."
                    size={12}
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 md:grid-cols-4">
                {v.axes.map((a) => (
                  <div
                    key={a.label}
                    className="flex items-center justify-between rounded-lg bg-bg px-3 py-2 t-sub text-text-1"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Icon name={a.icon} size={16} /> {a.label}
                    </span>
                    {/* [1038 · 2] 상·중·하 글자 앞에 점 3개(●●○) — 색은 글자와 같은 토큰(bg-current) */}
                    <b className={`inline-flex items-center gap-1.5 font-bold ${axisToneClass(a.level)}`}>
                      <span aria-hidden="true" className="inline-flex items-center gap-0.5">
                        {[1, 2, 3].map((k) => (
                          <i key={k} className={`inline-block h-2 w-2 rounded-full ${k <= (a.level === "상" ? 3 : a.level === "중" ? 2 : 1) ? "bg-current" : "bg-line"}`} />
                        ))}
                      </span>
                      {a.level}
                    </b>
                  </div>
                ))}
              </div>
            </div>
            )}

            {/* [1032] 임장한 타입 · 세부 기록 — 작성 폼의 1단계(타입·동·층·향)·2단계(측정값)가 적은 값. 없는 칸은 빠지고,
                둘 다 비면 블록 자체가 없다. 타입은 그 단지 실거래 전용면적에서 고른 값이라 "타입"이라 부르되 평면도는 사진(역할)로만 */}
            {(() => {
              const u = unitSummary(unitFromMetadata(realNote.metadata));
              const fd = fieldDetailFromMetadata(realNote.metadata);
              const lines = fieldDetailLines(fd);
              const roles = photoRolesFromMetadata(realNote.metadata);
              /* [1038 · 9] 도보 분은 막대로(역·학교 · 최대 30분 기준) — 글줄에서는 뺀다 */
              const walks = [
                typeof fd.subwayWalkMin === "number" ? { label: fd.nearestStation ? `지하철 · ${fd.nearestStation}` : "지하철", min: fd.subwayWalkMin } : null,
                typeof fd.schoolWalkMin === "number" ? { label: "학교", min: fd.schoolWalkMin } : null,
              ].filter((w): w is { label: string; min: number } => w != null);
              const lineRows = walks.length > 0 ? lines.filter(([k]) => !/^(지하철|학교) 도보/.test(k)) : lines;
              const planN = v.photos.filter((p) => roles[p] === "floorplan").length;
              if (!u && lines.length === 0 && planN === 0) return null;
              return (
                <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-3.5">
                  <div className="t-sub font-bold text-text-3">임장한 타입 · 세부 기록</div>
                  {u && <p className="t-body font-bold t-num text-ink">{u}</p>}
                  {walks.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {walks.map((w) => (
                        <div key={w.label} className="flex items-center gap-2 t-sub">
                          <span className="w-28 shrink-0 truncate text-text-3">{w.label}</span>
                          <div className="relative h-2 flex-1 rounded bg-bg">
                            <div className={`absolute left-0 h-2 rounded ${w.min <= 10 ? "bg-success" : w.min <= 20 ? "bg-primary" : "bg-danger"}`} style={{ width: `${Math.min(100, Math.round((w.min / 30) * 100))}%` }} />
                          </div>
                          <b className="w-12 shrink-0 text-right t-num text-ink">도보 {w.min}분</b>
                        </div>
                      ))}
                    </div>
                  )}
                  {lineRows.length > 0 && (
                    <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2">
                      {lineRows.map(([k, val]) => (
                        <div key={k} className="flex gap-2 t-sub">
                          <dt className="w-24 shrink-0 text-text-3">{k}</dt>
                          <dd className="m-0 min-w-0 t-num text-text-1">{val}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {planN > 0 && <p className="t-caption text-text-3">평면도 사진 {planN}장 · 현장 사진에 포함</p>}
                </div>
              );
            })()}

            {/* 현장 사진 — 큰 무대 + 좌우 클릭 전환. 예전에는 110×78 썸네일을
                가로로 늘어놓기만 해서 차트가 섞인 사진을 읽을 수 없었다.
                본문 글은 사진 아래로 내린다(요청). slice(0,10) 로 조용히 잘라
                내던 것도 없앴다 — 캐러셀은 장수에 상관없이 다 보여 준다. */}
            {/* [1054] 자료 조사 노트의 그림은 카드·차트 — 스크린리더 이름도 "자료 이미지" */}
            {v.photos.length > 0 && (
              <NotePhotoCarousel
                photos={v.photos}
                roles={photoRolesFromMetadata(realNote.metadata)}
                captions={photoCaptionsFromMetadata(realNote.metadata)}
                label={v.lab ? "자료 이미지" : "현장 사진"}
              />
            )}

            {/* [987 · 26] 다녀온 사람이 쓴 글 — 종이 면 위에 둔다. 이 화면에서 제일
                귀한 글인데 예전에는 카드 안의 맨 <p> 였다(AI 요약만 제 면을 갖고
                있었다). 면이 곧 출처 표시다 — 사유는 globals.css .note-paper 주석. */}
            {/* [1218 · 23] 공책 줄 · 한지 면(.note-paper)은 걷었다 — 흰 카드 · 보통 줄 간격(t-body 램프 그대로) */}
            {/* [1222 · 16] 본문이 폰에서 약 8,000px — 앞부분(첫 문단 + ■ 마디 둘 · 약 900자)만 펴 두고 나머지는 접는다(<details> · JS 0).
                접힌 글도 HTML 에 그대로 있다(검색). 짧은 글은 접지 않는다(lib/notes/body-preview) */}
            {v.body.trim() && (() => {
              const bodyParts = splitBodyPreview(v.body);
              return (
              <div className="rounded-lg border border-line bg-surface p-3.5 t-body text-text-1">
                <div className="mb-1.5 t-caption font-bold text-text-3">
                  {v.lab ? "본문 · 자료 조사" : "현장에서 적은 것"}
                </div>
                <p className="whitespace-pre-wrap">{bodyParts.head}</p>
                {bodyParts.rest && (
                  <details className="group mt-2">
                    <summary className="tap-line inline-flex min-h-10 cursor-pointer list-none items-center t-sub font-bold text-primary [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">전체 읽기 ›</span>
                      <span className="hidden group-open:inline">접기</span>
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap">{bodyParts.rest}</p>
                  </details>
                )}
              </div>
              );
            })()}

            {/* ⑤⑥ 좋았던 점 · 주의할 점 */}
            {/* [1015 · 규칙 D] 대시 잇기 → 제목 칸 / 내용 칸 */}
            {/* [1038 · 4] 한 줄 나열 → 두 칸 카드(색 띠 · 항목마다 한 줄) */}
            {/* [1222 · 15] 빈 칸은 그리지 않는다 — "주의할 점 · 기록 없음" 상자가 한 칸을 통째로 쓰던 것. 한 칸만 있으면 한 열 */}
            {(v.goodPoints.length > 0 || v.cautionPoints.length > 0) && (
            <div className={`grid grid-cols-1 gap-2 ${v.goodPoints.length > 0 && v.cautionPoints.length > 0 ? "md:grid-cols-2" : ""}`}>
              {v.goodPoints.length > 0 && (
              <div className="rounded-lg border-l-4 border-success bg-bg px-3.5 py-3 t-sub leading-[1.6] text-text-1">
                <b className="text-success">좋았던 점 {v.goodPoints.length}</b>
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                  {v.goodPoints.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
              )}
              {v.cautionPoints.length > 0 && (
              <div className="rounded-lg border-l-4 border-danger bg-bg px-3.5 py-3 t-sub leading-[1.6] text-text-1">
                <b className="text-danger">주의할 점 {v.cautionPoints.length}</b>
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                  {v.cautionPoints.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              )}
            </div>
            )}

            {/* ⑨ AI 작성부 구분 표시 — 저장된 aiAnalysis 우선, 없으면 규칙 기반 문구 + 배지 구분 */}
            {/* [970 · B-15] 패널 CTA "지도에서 비교"는 상단 액션·아래 다음 행동과 같은 링크라
                뺐다(한 화면에 세 번) — 남은 두 곳: 상단 primary, 하단 퍼널 */}
            {/* [1005 · A4] ?ai=pending + 분석 없음 → 폴링 카드(결과가 오면 ?ai=ok 로 재렌더).
                그 외엔 평소 패널. 결과를 지어내지 않는다 — 90초 뒤엔 "늦어지고 있어요"다.
                [M3] 수정 저장(옛 분석이 남아 있음)만 해시 일치를 기다린다 — 신규는 종전대로 존재만. */}
            {aiState === "pending" ? (
              <AiPendingCard
                noteId={id}
                canRetry={isOwner}
                defaultIntent={retryDefaultIntent(realNote)}
                expectedHash={stale ? expectedHash : null}
                fallback={
                  stale && aiSummaryPanel ? (
                    /* "나중에 볼게요" 뒤에도 옛 요약이 새 것으로 읽히지 않게 — 무엇의 요약인지 적는다 */
                    <div className="flex flex-col gap-1.5">
                      <p className="t-caption text-text-3">
                        수정 전 기준 AI 정리 · 다시 열면 새로 반영
                      </p>
                      {aiSummaryPanel}
                    </div>
                  ) : (
                    aiSummaryPanel
                  )
                }
              />
            ) : (
              aiSummaryPanel
            )}
            {isOwner && aiState !== "pending" && (
              <div className="mt-2">
                <AiFeedbackButtons
                  targetType="note_ai"
                  targetId={id}
                  context={{
                    mode: hasLlmAi ? "llm" : "rule",
                    badge: v.aiBadge,
                  }}
                />
              </div>
            )}

            {/* [967 · 11] 위치 미니맵 — 좌표가 저장된 노트만. 지역 칩 글자로만 읽히던
                "어디" 를 지도로 보여 주고 /map 좌표 포커스로 잇는다. */}
            {noteCoords && (
              <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-3.5">
                <div className="flex items-center justify-between">
                  <span className="t-sub font-bold text-text-3">위치</span>
                  <span className="t-caption text-text-3">{v.regionLabel}</span>
                </div>
                <NoteMiniMap
                  lat={noteCoords.lat}
                  lng={noteCoords.lng}
                  label={realNote.aptName?.trim() || realNote.title}
                />
              </div>
            )}

            {/* ⑦⑧⑩ 출처·데이터 기준일 각주 + 지역·단지 실 내부 링크
                [1232 · F5] 한 줄 나열(점 · 출처 · 기준일 · 링크 · 신고)이 폰에서 접히며 초록 점이 홀로 한 줄, 다음 줄이 "· 서울 노원구 실거래가"처럼
                구분점으로 시작했다(운영 390px 실측). 출처 한 줄 + 링크 줄(왼쪽 실거래가 · 오른쪽 신고)로 나누고, 링크 둘은 누를 자리 40px
                (예전 20px · 24px). "○○ 단지 홈" 링크는 [1230 · C4] 대로 걷은 채, Q&A 링크는 [992 · A1] 대로 없다. */}
            <div className="flex flex-col gap-0.5 border-t border-line pt-3 t-sub text-text-3">
              <p className="m-0">
                <span aria-hidden="true" className="mr-1.5 inline-block h-[5px] w-[5px] rounded-full bg-success align-middle" />
                {v.sourceLabel} · 기준일 {v.baseDate}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                {/* 예전엔 "OO 시세"가 `/town/market` 으로 갔다(모임 리다이렉트 경유지 · 지역도 안 넘어감) → 지도 ?region=.
                    [1009 · T] "시세" → "실거래가" — 지도가 보여 주는 것은 국토부 실거래(시세 추정이 아니다) */}
                <Link
                  href={`/map?region=${encodeURIComponent(v.regionLabel)}`}
                  className="inline-flex min-h-10 items-center font-bold text-primary no-underline"
                >
                  {v.regionLabel} 실거래가 ›
                </Link>
                {/* 신고 연결(#81) — 타인의 노트만, POST /api/moderation/content-report */}
                {!isOwner && <ReportButton postId={realNote.id} className="min-h-10" />}
              </div>
            </div>
          </div>

          {/* AI 심화 분석 8축 — 저장된 것이 없으면 아무것도 그리지 않는다.
              (분석 실행 전 노트에 "분석 없음" 껍데기를 띄우지 않기 위해서다.) */}
          <DeepDivePanel
            analysis={(realNote.aiAnalysis ?? null) as Record<string, unknown> | null}
          />

          {/* [#133 → AI-36·37] 음성 메모 + 브리핑 듣기·전사 도구 */}
          {Array.isArray(realNote.metadata?.voiceMemos) &&
            realNote.metadata.voiceMemos.length > 0 && (
              <NoteAudioTools
                voiceMemos={realNote.metadata.voiceMemos}
                isOwner={isOwner}
                propertyLabel={realNote.aptName ?? realNote.title}
                briefingScript={[
                  `${realNote.title}. ${realNote.region}${realNote.aptName ? `, ${realNote.aptName}` : ""} 임장 브리핑입니다.`,
                  realNote.summary ?? "",
                  realNote.sections?.memo ? `메모. ${String(realNote.sections.memo).slice(0, 600)}` : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              />
            )}

          {/* [#131] 직전 저장본 — 본인에게만, 내용 수정이 있었던 노트만 */}
          {isOwner && realNote.metadata?.lastRevision && (
            <details className="rise-in-1 card rounded-3xl p-5 max-md:p-3.5">
              <summary className="cursor-pointer t-section text-ink">
                수정 전 저장본{" "}
                <span className="t-sub font-medium text-text-3">
                  {realNote.metadata.lastRevision.at.slice(0, 16).replace("T", " ")} · 직전 1벌만 보관
                </span>
              </summary>
              <div className="mt-2 flex flex-col gap-1.5 t-body text-text-2">
                {realNote.metadata.lastRevision.summary && (
                  <p>
                    <b className="text-ink">요약:</b> {realNote.metadata.lastRevision.summary}
                  </p>
                )}
                {realNote.metadata.lastRevision.memo && (
                  <p className="whitespace-pre-wrap">
                    <b className="text-ink">메모:</b> {realNote.metadata.lastRevision.memo}
                  </p>
                )}
              </div>
            </details>
          )}

          {/* [#72] 재방문 변화 리포트 — 직전 회차 대비, 바뀐 항목만 */}
          {revisitDelta && (
            <div className="rise-in-1 card flex flex-col gap-2 rounded-3xl p-6 max-md:p-3.5">
              <div className="flex flex-wrap items-center gap-1.5 t-section text-ink">
                재방문 변화
                {/* [996 · 4] 회차 — 프리필 사슬(metadata.round)이 적은 값 */}
                <span className="rounded-md bg-primary-soft px-1.5 py-0.5 t-caption font-bold text-primary">
                  {revisitDelta.round}회차
                </span>
                <span className="t-sub font-medium text-text-3">
                  {revisitDelta.fromLabel}({revisitDelta.prevVisitDate}) →{" "}
                  {revisitDelta.toLabel}
                </span>
                {/* [1015 · 규칙 B] 카드 맨 아래 설명 두 문장 → ⓘ */}
                <Explain
                  title="재방문 변화"
                  body="같은 단지에 남긴 직전 기록과 이번 기록을 견준 결과. 두 회차 모두 기록된 항목만 비교."
                  size={12}
                />
              </div>
              {/* [996 · 4] 판단이 바뀌었으면 그것이 첫 줄 — 항목 변화보다 먼저 답할 질문이다 */}
              {revisitDelta.decisionLine && (
                <p className="t-body font-bold text-ink">{revisitDelta.decisionLine}</p>
              )}
              {revisitDelta.changes.length > 0 ? (
                /* [1038 · 8] "입지 3→4" 칩 나열 → 항목 · 이전 · 이번 표(화살표 없는 변화는 칩 그대로) */
                <table className="w-full border-collapse t-sub">
                  <thead>
                    <tr className="text-left t-caption text-text-3">
                      <th className="border-b border-line py-1 pr-2 font-semibold">항목</th>
                      <th className="border-b border-line py-1 pr-2 font-semibold">이전</th>
                      <th className="border-b border-line py-1 font-semibold">이번</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revisitDelta.changes.map((c) => {
                      const m = /^(.+?)\s(\S+?)→(\S+)$/.exec(c);
                      return (
                        <tr key={c}>
                          <td className="border-b border-divider py-1.5 pr-2 text-text-2">{m ? m[1] : c}</td>
                          <td className="border-b border-divider py-1.5 pr-2 text-text-3">{m ? m[2] : "—"}</td>
                          <td className="border-b border-divider py-1.5 font-bold text-primary">{m ? m[3] : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : revisitDelta.decisionLine ? null : (
                <p className="t-body text-text-2">
                  비교한 {revisitDelta.comparable}개 항목 모두 직전 회차와 같음.
                </p>
              )}
            </div>
          )}

          {/* 방문 기록 비교 — [1030 · 2차] Lab 노트는 회차(방문)가 없으므로 그리지 않는다 */}
          {!v.lab && (
          <div className="rise-in-1 card flex flex-col gap-3 rounded-3xl p-6 max-md:p-3.5">
            <div className="flex items-center justify-between">
              <h2 className="t-section text-ink">방문 기록 비교</h2>
              {/* [1009 · T] "인쇄·PDF ›"(/notes/[id]/print) 링크 제거 — 992 에서 노트 출력 3종 중 card 만 남기고 print·deck 을
                  보관(lib/seo/archived-routes ARCHIVED_PATTERNS)했는데, 993 이 deck 버튼만 빼고 이 입구가 남아 있었다. */}
              {/* [1215 · 39] 회차가 하나뿐이면 비교 화면은 "2회 이상 필요"만 말한다 — 링크를 그리지 않는다 */}
              {v.visits.length >= 2 && (
                <Link
                  href={`/notes/compare?noteId=${encodeURIComponent(id)}`}
                  className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary"
                >
                  회차 전체 비교 ›
                </Link>
              )}
            </div>
            {/* [1015 · 규칙 I] 회차 행 묶음 = 리퀴드 판(사람이 쓴 기록 = hanji). 행 사이 선은 divide-y 가 긋는다 */}
            <div className="flex flex-col divide-y" data-tone="hanji">
              {/* [1006] 다른 회차는 링크 — 예전엔 글자만 있어 "이전 기록"으로 갈 길이 없었다.
                  현재 노트 줄은 링크가 아니다(자기 자신). 줄 높이 ≥40px(py-2.5 + 20px 줄). */}
              {v.visits.map((visit) => {
                const rowClass = "flex min-h-[40px] items-center justify-between py-2.5 t-body";
                const label = (
                  <span className={visit.latest ? "font-bold text-primary" : "text-text-2"}>
                    {visit.label}
                    {!visit.latest && <span aria-hidden="true"> ›</span>}
                  </span>
                );
                const summary = (
                  <span className={`t-num font-bold ${visit.latest ? "text-primary" : "text-text-1"}`}>
                    {visit.summary}
                  </span>
                );
                return visit.latest ? (
                  <div key={visit.id} className={rowClass} aria-current="true">
                    {label}
                    {summary}
                  </div>
                ) : (
                  <Link
                    key={visit.id}
                    href={`/notes/${visit.id}`}
                    className={`${rowClass} press no-underline`}
                  >
                    {/* [1253 · 43] aria-label("N차 · 날짜 노트 보기")을 뺐다 — 보이는 요약이 낭독 이름에 없었다.
                        이름 = 보이는 회차 · 요약 + sr-only "노트 보기" */}
                    {label}
                    {summary}
                    <span className="sr-only"> · 노트 보기</span>
                  </Link>
                );
              })}
            </div>
          </div>
          )}

          {/* [993] "좋았던 점 · 주의할 점 상세" 카드 삭제 — 위 ⑤⑥ 과 같은 내용을 두 번 그렸다.
              "다음 단계 제안"(재방문 기록) 링크는 맨 위 판단 카드의 다음 행동으로 옮겼다. */}
          {/* [986 · 19] 노트에서 도구로 — 저장 직후 배너([AI-40])의 딥링크 하나가
              12종 중 유일한 길이었고, 그 배너는 저장 직후에만 뜬다. 며칠 뒤 노트를
              다시 열면 다음에 할 일이 사라졌다. 소유자에게 상시로 둔다. */}
          {isOwner && (
            <NoteToolsRow
              aptName={realNote.aptName ?? ""}
              region={realNote.region}
              noteId={id}
              complexId={complexIdFromHref ?? (visitComplexId || null)}
            />
          )}
          {/* [1005 · A4] 근처 비교 후보 — 본문·도구 다음, 댓글 앞(저장 직후 소유자만) */}
          {nearbyCard}
        </div>

        {/* ===== 우측: AI 분석 ===== */}
        <aside className="flex flex-col gap-3 md:gap-4">
          {/* [993] "판단 근거 정리" 패널 삭제 — 결론·점수·체크는 맨 위 판단 카드로 갔다(모바일에서 맨 끝에 오던 문제). */}
          {/* [1101 · 같은 사실 한 번] 오른쪽 "기록 점수" 카드(링 110px + 축 막대 다섯)는 뺐다 — 맨 위 판단 카드가 같은 점수(알약 · 링)와
              같은 다섯 축(레이더 · 축마다 점수)을 이미 그렸다(운영 실측: 점수 60 이 한 화면에 세 번 · 다섯 축이 두 번). 계산 설명(ⓘ)은 판단 카드 줄에 있다. */}
          {/* 기록 완성도 (10f).
              [1015 · 규칙 E] 체크 N/N 은 판단 카드에도 있어 폰에서는 카드째 숨긴다(데스크톱 레일만).
              [1015 · 규칙 I] 통계 행 묶음 = 리퀴드 판(blue). "시간대 커버리지"는 실제 값(회차 수)과 이름이 달라 "방문 회차"로. */}
          <div className="rise-in-3 card flex flex-col gap-2 rounded-3xl p-[18px] max-md:hidden">
            <h2 className="t-section text-ink">기록 완성도</h2>
            <div className="flex flex-col divide-y" data-tone="blue">
              <div className="flex justify-between py-2 t-sub">
                <span className="text-text-2">체크 항목</span>
                <span className="t-num">
                  {v.checklistDone}/{v.checklistTotal}
                </span>
              </div>
              <div className="flex justify-between py-2 t-sub">
                <span className="text-text-2">방문 회차</span>
                <span className="t-num">{v.visits.length}회</span>
              </div>
              <div className="flex justify-between py-2 t-sub">
                <span className="text-text-2">미확인 항목</span>
                <span className="t-num text-danger">
                  {Math.max(v.checklistTotal - v.checklistDone, 0)}건
                </span>
              </div>
            </div>
          </div>

          {/* G10: '판단 편향 감지'·'체크 제안' 패널은 실제 분석 없이 문구만 고정돼 있던
              허구 패널이라 제거했다. 편향 분석이 실제로 붙으면 그때 되살린다. */}

          {/* [1048] AI 다요인 분석 — 이 노트 지역의 시장 신호 8요인 + 이 노트 기록 점수(현장). 늦으면 그리지 않는다(스트리밍).
              [1256 · E] 자리 순서: 기록 완성도 → 다요인 분석 → 광고. 늦게 오는 두 칸 중 더 늦은 광고를 맨 끝에 둔다.
                · 다요인 분석: 맨 위에 있을 때 늦게(운영 PC 1.7초) 끼어들며 "기록 완성도" 카드를 화면 밖으로 밀어냈다(PC CLS 0.027).
                  결과가 없으면 그리지 않는 칸이라 미리 높이를 잡을 수 없다. 자료는 서버 캐시(6시간)라 HTML 끝과 함께 온다.
                · 광고: 서버 HTML 에서는 빈 칸(0px · 오른쪽 칸 대체 카드 없음)이고, 336×280 상자는 하이드레이션 + 로그인 확인 뒤에
                  붙는다(운영 PC 3.5초). 다요인 분석을 이 아래에 두었더니 그 상자가 다요인 분석을 286px 밀었다(#506 운영 CLS 0.030).
                · 그래서 다요인 분석이 들어올 때 밀리는 것은 빈 광고 칸뿐이고, 광고 상자는 아래에 아무것도 없는 맨 끝에서 붙는다.
                  오른쪽 칸 대체 카드(하우스 광고 · 배너)를 켜면 광고 칸이 처음부터 높이를 가지니 이 순서를 다시 본다. */}
          <Suspense fallback={null}>
            <NoteSignals
              region={realNote.region}
              complexParam={complexIdFromHref ?? (visitComplexId || null)}
              totalScore={v.totalScore ?? null}
              lab={Boolean(v.lab)}
            />
          </Suspense>

          {/* [1015 · 규칙 G] 데스크톱 오른쪽 레일 광고 1곳(홈과 같은 hidden lg:block). 폰은 글 끝 article_end 하나뿐.
              [1256 · E] 레일 맨 끝 — 위 다요인 분석 주석 참고 */}
          <AdZone placement="sidebar" seed={0} plan={null} className="hidden lg:block" />
        </aside>
      </div>

      {/* [967 · 12] 댓글 — 공개 노트(과 소유자 본인)에만. id="comments" 는 받은편지함
          알림(/notes/[id]#comments)의 착지점이다 — 지우면 알림이 글 맨 위로 떨어진다. */}
      {wantsComments && (
        <section
          id="comments"
          className="rise-in-2 card mt-5 flex scroll-mt-24 flex-col gap-3 rounded-3xl p-6"
        >
          {/* [1043 · 임장노트 참여] 독자 평가 — 댓글과 한 카드. id="rating" 은 평가 알림(/notes/[id]#rating)의 착지점 */}
          {/* [1219 · 22] 도움됐어요 — 공개 노트만(독자 평가와 한 카드) */}
          {realNote.isPublic && (
            <NoteHelpfulLazy noteId={realNote.id} loggedIn={Boolean(viewerEmail)} isOwner={isOwner} />
          )}
          {wantsRating && ratingR.ok && (
            <div className="border-b border-line pb-4">
              <NoteRatingLazy
                noteId={realNote.id}
                initial={{ count: ratingR.count, average: ratingR.average }}
                initialMine={ratingR.mine}
                loggedIn={Boolean(viewerEmail)}
                isOwner={isOwner}
              />
            </div>
          )}
          {commentsR.ok ? (
            <NoteComments
              noteId={realNote.id}
              comments={commentViews}
              relativeLabels={commentLabels}
              ownCommentIds={commentsR.ownCommentIds}
              canModerate={canModerateComments}
              loggedIn={Boolean(viewerEmail)}
            />
          ) : (
            /* 조회 실패를 "댓글 없음" 으로 그리지 않는다. [1023 · 임장노트 ②] 같은 자리에 다시 시도(서버 조회를 다시 돌린다) */
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="alert" className="t-body text-text-2">
댓글 불러오기 실패
              </p>
              <CommentsRetry />
            </div>
          )}
        </section>
      )}

      {/* 항목 38 — 가치를 받은 화면의 상주 안내. AI 정리가 실제로 반영된
          노트를 보는 무료 소유자에게만 보인다(한도 문구가 아니라 가치 문구). */}
      {/* [1015 · 규칙 C·J] 파란 색면 → 흰 카드. 채움 파랑은 판단 카드 하나뿐이라 여기는 outline */}
      {isOwner && isFreeViewer && hasLlmAi && (
        <div className="card mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 max-md:mt-3">
          <p className="t-body text-text-1">
            PRO(월 {monthlyPrice("pro").toLocaleString("ko-KR")}원): 노트마다 AI 정리 제한 없음.
          </p>
          <Link href="/subscription" className="btn-outline btn-sm no-underline">
            요금제 보기
          </Link>
        </div>
      )}

      {/* 15h-43 노트→AI→지도 루프: 다음 행동을 퍼널 순서로.
          [1015 · 규칙 J] primary 표식 없이 — 화면의 채움 파랑은 판단 카드의 다음 행동 하나 */}
      {/* [1218 · 25] 다음 행동 4 → 2 — 보는 사람: 이 단지 노트 쓰기 · 단지 보기 / 작성자: AI 분석(실행 · 심화) · 단지 보기.
          "지도에서 비교"는 뺐다(판단 카드 · 저장 직후 카드에 길이 남아 있다) */}
      {(() => {
        const bottomActions = [
          ...(isOwner
            ? [
                {
                  label: hasLlmAi ? "심화 AI 분석" : "AI 분석 실행",
                  href: `/notes/analysis?noteId=${encodeURIComponent(id)}`,
                },
              ]
            : aptForTools
              ? /* [1217] 남의 노트를 본 사람 → 같은 단지 노트 쓰기(30초 노트 · 단지 미리 채움). 홈 NoteStartSearch 의 noteNewHref 와 같은 주소 꼴 */
                [{ label: "이 단지 노트 쓰기", href: `/notes/new?${new URLSearchParams({ apt: aptForTools, region: realNote.region, ...(complexIdFromHref ? { complexId: complexIdFromHref } : {}) }).toString()}` }]
              : []),
          ...(complexHref ? [{ label: "단지 보기", href: complexHref }] : []),
          /* [993] "이 단지 Q&A"(/qna) 제거 — Q&A 는 보관(비노출, 992) */
        ];
        return bottomActions.length > 0 ? (
          <div className="mt-5 max-md:mt-3">
            {/* [1230 · C5] 단추 둘(이 단지 노트 쓰기 · 단지 보기) 위 "추천 기능" 머리는 뺐다 — 단추 이름이 할 일을 말한다(한 줄 절약) */}
            <NextActions actions={bottomActions} />
          </div>
        ) : null;
      })()}

      {/* [3차] 같은 지역 다른 노트 + 지역 허브 연결 — 읽고 끝나는 상세를 순환로로
          [1222 · 7] "다음으로" — 같은 동네 · 시군구 노트 한 줄씩(최대 3) + 단지 실거래 한 줄. 서버 조각 · 상세가 쓰던 캐시 풀 */}
      {realNote.isPublic && (
        <RelatedNotes
          currentId={realNote.id}
          region={realNote.region}
          aptName={realNote.aptName}
          complexHref={complexHref}
          complexLabel={v.complexLabel}
        />
      )}

      {/* A9 공개노트 전환 훅 — 비로그인 열람자에게 관심단지·알림 로그인 유도 */}
      {/* [961] 광고 공간 — 글 끝. 본문을 다 읽은 뒤의 자연스러운 쉼에만 둔다 */}
      <AdZone placement="article_end" seed={0} plan={null} className="mt-6" />
      {/* [1124 · 유입 경로 — 임장노트] 공개 노트로 처음 들어온 비회원에게 다음 순서(가입 → 내 노트 → 지도 → 분석) */}
      {!viewerEmail && realNote.isPublic && <StartSteps from="note" returnTo={`/notes/${realNote.id}`} className="mt-4" />}
      {/* [1015 · 규칙 C·D·J] 물음형 제목("이 단지가 궁금하신가요?") → 명사, 파란 색면 → 흰 카드, 채움 → outline */}
      {!viewerEmail && complexHref && (
        <div className="card mt-4 p-5 text-center max-md:p-3.5">
          <div className="t-section text-ink">관심 단지 알림</div>
          <p className="mx-auto mt-1 max-w-[440px] t-body text-text-3">
            로그인 후 {realNote.aptName?.trim() || "이 단지"} 관심 단지 저장 · 실거래 변동 알림
          </p>
          <Link
            href={`/login?callbackUrl=${encodeURIComponent(complexHref)}`}
            className="btn-outline btn-md mt-3 inline-block no-underline"
          >
            로그인하고 실거래 알림 받기
          </Link>
        </div>
      )}
    </>
  );
}
