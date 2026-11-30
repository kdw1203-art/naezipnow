import { FooterNote } from "@/app/components/FooterNote";
import { PageShell } from "../components/PageShell";
import { GuestGate } from "@/app/components/GuestGate";
import { safeAuth } from "@/lib/safe-auth";
import { listAgentModels } from "@/lib/agent/loop";
import { AgentChat } from "./AgentChat";
import { buildPageMetadata } from "@/lib/seo/page-metadata";

export const metadata = buildPageMetadata({
  title: "AI 에이전트",
  description:
    "내 임장노트와 국토교통부 실거래 데이터를 직접 조회해 답하는 내집나우 AI 에이전트.",
  path: "/agent",
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* 내집나우 AI 에이전트 — 임장노트·실거래 grounding 챗.
   로그인하지 않으면 채팅 대신 로그인 안내를 보여 준다(도구가 본인 노트를 읽는다). */

export default async function AgentPage() {
  const session = await safeAuth();
  const signedIn = Boolean(session?.user?.email);

  return (
    <PageShell breadcrumb="AI 분석 › AI 에이전트">
      <div className="mb-4">
        <h1 className="rise-in t-title text-ink">내집나우 AI 에이전트</h1>
        {/* [1030 · 2차] 해요체 → 낱말 · [1075] 설명 두 줄 → 사실 한 줄(AI 분석과의 비교 문장은 걷음 · 기준 범위는 남김) */}
        <p className="rise-in-1 mt-1 max-w-xl t-body text-text-2">
          내 임장노트 · 국토교통부 실거래 <b>직접 조회</b> 후 답변 · 기억·추정 시세 없음
        </p>
        {/* [1218 · 문구] 조회 목록 표시는 채팅 빈 화면이 말한다(한 번) · 기준 범위는 푸터 */}
        <FooterNote label="에이전트" as="p" className="mt-1 t-caption text-text-3">
          수도권 실거래 기준
        </FooterNote>
      </div>

      {signedIn ? (
        <div className="rise-in-2">
          {/* 모델 선택지는 서버에서 계산 — 키가 설정된 벤더의 모델만 노출된다 */}
          <AgentChat models={listAgentModels()} />
        </div>
      ) : (
        /* [970 · C-40] 공용 GuestGate — 이 화면은 위에 h1 이 있으므로 카드 제목은 h2 */
        <div className="rise-in-2">
          <GuestGate
            as="h2"
            title="로그인 필요 · 에이전트"
            desc="에이전트 = 내 임장노트를 읽고 답변 · 로그인 계정 기준"
            pathname="/agent"
          />
        </div>
      )}
    </PageShell>
  );
}
