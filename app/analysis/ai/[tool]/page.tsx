/* [1072 · 세부 디자인] 단지 분석 4종 머리의 둘째 경로 줄("AI 분석 › 단지 분석")을 걷었다 — PageShell 경로 줄과 겹쳤다(경로 줄은
   화면에 하나). 빈 상태 한 줄은 "단지 선택 → 결과" → 고르는 방법(PICK_WAYS). 면책은 문장 그대로 · 모양만(선 + 작은 글씨 + 읽는 폭). */
/* [1026b · AI 분석 8종] 나머지 8종(리스크 점검·비교·수익률 계산·갭·경제지표·자산 구성·체크리스트·계약 점검)도 1026 틀 — 도구 색 래퍼
   (.tool-scope + personaVars: 리스크 빨강·수익률 초록 …)를 12종 모두에서 걷고 전역 파랑 하나. 빈 상태 한 문장(EMPTY_LINE)은 12종 모두
   서버가 넘긴다(클라이언트 번들 0). 8종 머리는 흰 PageHead(premise 한 줄) 그대로 · 4종 머리는 WorkbenchClient. 면책·캐시·메타 그대로. */
/* [1026 · 단지 분석 4종] 1025 표준 "채움 파랑 하나 · 초록·주황 채움 금지" — 단지 분석 4종(진단·예측·동선·타이밍)은 도구 색 래퍼
   (.tool-scope + personaVars — 안쪽 --primary 를 도구 색으로 갈아 끼운다: 임장 동선 초록 · 매수 타이밍 주황)를 걷고 전역 파랑을 쓴다.
   나머지 8종은 예전 도구 색 그대로. 머리·면책·캐시·메타는 그대로. */
/* [1023 · AI 분석] 나머지 8종의 단지 고르기 전 머리 — 네이비 면(hub-hero + 한지 글리프 칸) → 흰 PageHead(아이콘 칩 40 · h1.t-title · premise 한 줄).
   브레드크럼은 PageShell 이 이미 그린다. 4종(frame) 머리·면책·캐시·메타는 그대로. */
/* [1022 · 단지 분석 고도화] 지시 3 — 시세 예측의 내 조건에 대출 비율·금리·상환 기간(prediction-cost-fields.ts)을 붙여
   부채꼴 위 "비용 포함 손익분기" 선의 재료로 쓴다(엔진이 읽는 키만). 나머지는 그대로. */
/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
/* [1021 · 단지 분석 /analysis/ai] 단지 분석 4종(진단·예측·동선·타이밍)은 시안(mock8)대로 — 네이비/흰 히어로 카드 대신
   머리 한 줄(아이콘 칩 · 제목 · identity.useCase · 기준 시점 칩)을 WorkbenchClient 가 그린다(칩은 결과가 선 뒤 값이라 클라이언트).
   페르소나 전제문(persona.premise)은 넣지 않는다(1015 규칙). 나머지 8종은 예전 머리 그대로. 캐시·메타·면책은 그대로. */
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ShellBreadcrumb } from "@/app/components/PageShell";
import { PageHead } from "@/app/components/PageHead";
import { ToolGlyph, WORKBENCH_GLYPH } from "../../ToolGlyph";
import { WORKBENCH_ICONS } from "../../tool-catalog";
import { ACTIVE_AI_TOOL_IDS, isAiAnalysisToolId, isRetiredAiToolId, retiredAiToolTarget, type AiAnalysisToolId } from "@/lib/ai/ai-tools";
import { TOOL_IDENTITIES } from "@/lib/ai/tool-identity";
import { TOOL_PERSONAS } from "@/lib/ai/tool-persona";
import { tuningFields } from "@/lib/ai/tool-tuning-fields";
import { isAnthropicConfigured, isOpenAiConfigured } from "@/lib/ai/env-keys";
import { getActiveComplexes } from "@/lib/ai/popular-complexes";
import { WorkbenchClient } from "./WorkbenchClient";
import { isFrameTool } from "./frame-tools";
import { PREDICTION_COST_FIELDS } from "./prediction-cost-fields";
import { FooterNote } from "@/app/components/FooterNote";

/* [AI-31·32] 통합 AI 워크벤치 — 12종 도구의 단일 실행 표면.
   [1008 · W] ① 단지 고르기 → (공공데이터 자동 계산 결과가 바로 선다: 결과 요약·숫자 타일·그래프)
   → ② 내 조건(선택) → ③ 분석 실행(내 조건 반영 + 원하면 AI 해설). 결과에는 데이터 출처(AI-01)·기준 시점
   (AI-17)·자료 부족 표시(AI-03)·결과가 달라지는 경우(AI-04)·다음 할 일 3개(AI-38)·피드백(AI-46)이 붙는다. */



/* [1026] 단지 분석 4종 빈 상태 한 문장 — 단지를 고르면 무엇이 바로 나오는지(값 없음). 서버가 넘긴다(클라이언트 번들 0)
   [1026b] 나머지 8종도 같은 자리에 한 문장(경제지표 모니터는 단지를 고르지 않아 빈 상태가 없다)
   [1028] 도구마다 달랐던 문장("단지를 고르면 … 바로 나와요")은 바로 위 머리 한 줄(useCase · premise)과 같은 말이었다 —
   무엇이 나오는지는 머리가 말하고, 빈 상태는 11종 공통 한 줄. */
/* [1072] "단지 선택 → 결과"(화살표 기호 문장) → 빈 상태 카드 제목("단지 고르기", 클라이언트) 아래 고르는 방법 한 줄.
   사실 낱말만 — 비교는 2~3곳을 담고, 자산 구성은 관심 단지를 불러온다(그 도구에 실제로 있는 단추). */
const PICK_WAYS = "이름 검색 · 지도에서 찾기";
const EMPTY_LINE: Partial<Record<AiAnalysisToolId, string>> = {
  "ai-diagnosis": PICK_WAYS,
  "ai-prediction": PICK_WAYS,
  "ai-inspection": PICK_WAYS,
  "ai-timing": PICK_WAYS,
  "ai-risk": PICK_WAYS,
  "ai-compare": `2~3곳 담기 · ${PICK_WAYS}`,
  "ai-simulator": PICK_WAYS,
  "ai-gap": PICK_WAYS,
  "ai-portfolio": `관심 단지 불러오기 · ${PICK_WAYS}`,
  "my-checklist": PICK_WAYS,
  "contract-risk": PICK_WAYS,
};

/* [1010] 1h → 1일. 실측(2026-09-20~22) 하루 1,512 렌더 — 도구 12개짜리 라우트가
   그만큼 돌았다는 건 크롤러 방문마다 다시 그렸다는 뜻이다. 서버 렌더에 들어가는
   유동 값은 getActiveComplexes()(market 태그·6시간 데이터 캐시) 하나뿐이고, 나머지는
   코드 상수(도구 정체성·설명)다. 이 경로는 SOURCE_MAP 목록에 없어서 비움이 없던 자리라,
   lib/region/invalidate-market.ts invalidateMarketAnalysisRoutes() 가 하루 1회
   라우트 전체를 비운다(12개라 셀 단위로 고를 이유가 없다). */
export const revalidate = 86_400;

/* [1109 · AI 분석 통폐합] 미리 그리는 것은 살아 있는 4종 — 통합된 8종 주소는 요청 때 같은 일을 하는 화면으로 308 (아래 AiToolPage) */
export function generateStaticParams() {
  return ACTIVE_AI_TOOL_IDS.map((tool) => ({ tool }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool } = await params;
  /* [970 · C-25] 접미 없던 제목에 `| 내집나우` */
  if (!isAiAnalysisToolId(tool)) return { title: "AI 분석 도구 | 내집나우" };
  /* [1109] 통합된 도구 — 본문이 308 로 보내므로 색인 메타는 두지 않는다 */
  if (isRetiredAiToolId(tool)) return { title: "AI 분석 도구 | 내집나우", robots: { index: false, follow: true } };
  const id = TOOL_IDENTITIES[tool as AiAnalysisToolId];
  return {
    title: `${id.title} — AI 분석 도구 | 내집나우`,
    description: `${id.tagline}. 국토교통부 실거래·전월세 신고·입주 예정·이웃 임장노트로 계산하고, 모든 수치에 출처를 표기합니다.`,
    alternates: { canonical: `/analysis/ai/${tool}` },
  };
}

export default async function AiToolPage({
  params,
}: {
  params: Promise<{ tool: string }>;
}) {
  const { tool } = await params;
  if (!isAiAnalysisToolId(tool)) notFound();
  /* [1109 · AI 분석 통폐합] 통합된 8종 — 같은 일을 하는 살아 있는 화면으로 308. redirect-map(정확 일치 표)에 넣으면 동적 라우트를
     가리는 규칙이라 검사가 막는다 — /digest/archive 처럼 라우트 안에서 보낸다. searchParams 는 읽지 않는다(읽으면 이 라우트
     전체가 동적이 되어 살아 있는 4종의 ISR 이 깨진다 — 1010 "하루 1,512 렌더" 실측). 안에서 잇는 링크(비교 결론 · 금리 알림)는
     목적지를 직접 바꿨다. */
  if (isRetiredAiToolId(tool)) permanentRedirect(retiredAiToolTarget(tool) ?? "/analysis");
  const tid = tool as AiAnalysisToolId;
  const identity = TOOL_IDENTITIES[tid];
  /* [980] 도구 성격 — 색·연출·말투를 여기 한 곳에서 꽂고, 안쪽은 전부 CSS 변수를 읽는다.
     클래스마다 색을 적으면 도구가 16종이 되는 순간 반드시 어긋난다. */
  const persona = TOOL_PERSONAS[tid];
  /* [1008 · W] 첫 방문 빠른 선택 — 거래 많은 단지(실데이터, 6시간 캐시). 비어 있으면 줄을 안 그린다.
     단지 하나 스코프가 아닌 경제 모니터·계약 점검에는 필요 없다. */
  const quickPicks = tid === "ai-economy" || tid === "contract-risk" ? [] : await getActiveComplexes(6);
  /* [1021] 단지 분석 4종 — 머리는 클라이언트가 그린다(아이콘은 서버가 그린 글리프를 넘긴다) */
  const complexHeader = isFrameTool(tid)
    ? { icon: <ToolGlyph id={WORKBENCH_GLYPH[tid] ?? "radar"} size={26} />, useCase: identity.useCase }
    : null;

  return (
    <>
      <ShellBreadcrumb>{`AI 분석 › ${identity.title}`}</ShellBreadcrumb>
      <div
        /* [993] 880 → 1240: 데스크톱은 입력 좌·결과 우 2열이라 폭이 필요하다(계산기·시나리오와 동일)
           [1026 → 1026b] 12종 모두 도구 색을 걷는다(버튼·그래프·칩이 전역 파랑 하나) */
        className="mx-auto flex w-full max-w-[1240px] flex-col gap-4"
        data-tool={tid}
      >
        {/* [958→1011→1023] 도구 머리 — 예전 네이비 면 + 한지 글리프 칸을 걷고 허브·지역 도구와 같은 흰 PageHead
            (아이콘 칩 40 · h1.t-title · 이 화면이 하는 일 한 줄 = persona.premise). 브레드크럼은 PageShell 의 것 하나.
            [1011] "넣는 것 · 자동으로 불러오는 것 · 보여 주는 것" 3칸은 그때 걷었다(소유자 지시). */}
        {!complexHeader && (
          <PageHead
            icon={WORKBENCH_ICONS[tid] ?? "sparkles"}
            title={identity.title}
            sub={persona.premise}
            subOnPhone
          />
        )}

        <WorkbenchClient
          tool={tid}
          title={identity.title}
          persona={persona}
          fields={tid === "ai-prediction" ? [...tuningFields(tid), ...PREDICTION_COST_FIELDS] : tuningFields(tid)}
          llmAvailable={isOpenAiConfigured() || isAnthropicConfigured()}
          quickPicks={quickPicks}
          header={complexHeader}
          /* [1232 · E7] "이름 검색 · 지도에서 찾기" 한 줄은 바로 아래 검색칸("단지 이름") · "지도로 찾기" 단추를 글로 다시 읽어 줄 뿐이다 —
             그 말만 있는 도구는 줄을 그리지 않는다. 그 도구에만 있는 단추를 앞에 단 줄(비교 "2~3곳 담기" · 자산 구성)은 남긴다 */
          emptyLine={EMPTY_LINE[tid] && EMPTY_LINE[tid] !== PICK_WAYS ? EMPTY_LINE[tid] : null}
        />

        {/* 면책 — check-ai-compliance.mjs 가 이 마커의 존재를 검사한다
            [1072] 회색 면 → t-caption. [1182] 읽는 폭 72자(4줄) → 화면 폭(2줄 안팎) · 위 카드 글자와 왼쪽 맞춤. 문장은 한 글자도 바꾸지 않았다 */}
        <p
          data-ai-compliance="notice"
          className="px-4 t-caption text-text-3 max-md:px-3.5"
        >
          {/* [1015 · 규칙 D] 어미만 다듬었다 — "투자 권유"·"책임" 등 면책 낱말은 그대로(check:ai-compliance) */}
          [AI 서술] = AI 문장 · 투자 권유 아님 · 판단·책임은 본인
        </p>
        {/* [1216 · 간결] 계산 출처 설명은 푸터 각주로 — 면책 낱말은 위 한 줄에 그대로 */}
        <FooterNote label="AI 분석" as="p" className="px-4 t-caption text-text-3 max-md:px-3.5">
          수익 보장·법률·세무 자문 아님 · 숫자 = 공공데이터 자동 계산
        </FooterNote>
      </div>
    </>
  );
}
