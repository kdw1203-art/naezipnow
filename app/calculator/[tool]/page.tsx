import { redirect } from "next/navigation";
import { PageShell } from "@/app/components/PageShell";
import { Explain } from "@/app/components/explain/Explain";
import { BROKERAGE_BASIS } from "@/lib/finance/brokerage";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { howToJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { CalculatorNav } from "../CalculatorNav";
import { CalculatorExplainer } from "../CalculatorExplainer";
import { CALCULATOR_TOOLS, findCalculatorTool } from "../tools";
import Link from "@/app/components/IntentLink";
import { calculatorExplainer } from "@/lib/calculator/explainers";

/* [992] 계산기 4종 — 한 파일. 표(../tools.tsx)에 없는 id(구 Vite 앱의 /calculator/tax·investment
   등 색인된 옛 주소 포함)는 대출 계산기(/calculator)로 보낸다 — 예전엔 redirect-map 에 넷을
   따로 적었는데, 동적 라우트 아래 정적 규칙은 게이트가 막는다. URL 은 예전 그대로다. */

export const revalidate = 86400;

export function generateStaticParams() {
  return CALCULATOR_TOOLS.map((t) => ({ tool: t.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const t = findCalculatorTool(tool);
  if (!t) return {};
  return buildPageMetadata({
    title: t.title,
    description: t.description,
    path: `/calculator/${t.id}`,
    og: { badge: "계산기", sub: t.ogSub },
  });
}

export default async function CalculatorToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const t = findCalculatorTool(tool);
  if (!t) redirect("/calculator");
  return (
    <PageShell breadcrumb={`투자 도구 › ${t.label}`} title={t.label}>
      {/* [1084 · D-057] 가운데 정렬(mx-auto) → 왼쪽 정렬 — 제목·크럼(PageShell 왼쪽)과 본문의 왼쪽 선이 어긋났다 */}
      <div className="w-full max-w-[640px]">
        <CalculatorNav current={`/calculator/${t.id}`} />
        {/* [1015 · 규칙 B] 소개 한 줄 + "이용 방법" 3단계는 ⓘ 하나로 접는다(데스크톱 hover 미리보기 · 폰 탭 시트).
            HowTo JSON-LD 는 같은 배열(t.howTo.steps)에서 만든다 — 화면(시트)과 스키마가 같은 글이다. */}
        <p className="rise-in mb-4 flex flex-wrap items-center gap-x-1 t-body leading-[1.75] text-text-2 max-md:mb-3">
          <span>{t.intro}</span>
          {t.howTo && (
            <Explain
              title="이용 방법"
              body={t.howTo.steps.map((s, i) => `${i + 1}. ${s.name}: ${s.text}`)}
              source={BROKERAGE_BASIS}
            />
          )}
        </p>
        <div className="rise-in-1">{t.render()}</div>
        {/* [1231] 결과 바로 아래 "이어서" — 계산을 마친 사람이 다음 화면으로 가는 길(예전엔 맨 아래 "관련"까지 내려가야 보였다).
            링크는 본문(lib/calculator/explainers)의 관련 목록 앞 셋 — 같은 출처라 따로 관리할 표가 없다. */}
        {(() => {
          const next = calculatorExplainer(t.id)?.related.slice(0, 3) ?? [];
          if (next.length === 0) return null;
          return (
            <nav aria-label="이어서 볼 화면" className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="t-sub font-semibold text-text-3">이어서</span>
              {next.map((r) => (
                <Link
                  key={r.href}
                  href={r.href}
                  className="chip press shrink-0 border border-line bg-surface px-3 py-1.5 t-sub font-semibold text-text-2 no-underline"
                >
                  {r.label} ›
                </Link>
              ))}
            </nav>
          );
        })()}
        {/* [1081 · #13] 계산 방법·예시·확인 사항·관련 — 검색엔진이 읽는 본문 */}
        <CalculatorExplainer id={t.id} />

        {t.howTo && (
          <>
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: jsonLdScript([
                  howToJsonLd({
                    name: t.howTo.name,
                    description: t.howTo.description,
                    path: `/calculator/${t.id}`,
                    steps: t.howTo.steps,
                  }),
                ]),
              }}
            />
          </>
        )}
      </div>
    </PageShell>
  );
}
