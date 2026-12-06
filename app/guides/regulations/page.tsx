import { FooterNote } from "@/app/components/FooterNote";
import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { PageShell } from "@/app/components/PageShell";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { FaqCompact } from "@/app/components/compact/FaqCompact";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { HELP_TABS } from "@/app/town/hub-tabs";

/* ============================================================
   항목 F28 — 부동산 규제·의무 안내 (정보성 콘텐츠)
   세율·한도·지정 여부 등 구체 수치는 자주 바뀌므로 개념 설명 위주로 작성하고,
   최신 수치는 국세청·국토교통부·청약홈 등 관련 기관 확인을 반복 안내한다.
   자동 판정·수치를 지어내지 않으며 투자 판단 면책을 포함한다.

   [1062 · 글 줄이기] 소유자 지시 "글씨가 많이 나온 페이지들을 표·요약·키워드 형식으로 심플하게"(10-12).
   제도 5장이 각각 머리말 문단 + 항목 3~4개(제목+문단)로 늘 펼쳐져 있어 한 화면이 글로 덮였다.
   이제 제도마다 접힌 행 목록이다 — 행 제목(개요·용어·확인 방법) 한 줄과 핵심 낱말 칩만 보이고,
   문장은 눌러야 펼쳐진다. 글은 한 문장도 지우지 않았다(DOM 에 그대로 · 검색 발췌 유지).
   칩(keys)은 그 행의 문장 안에 있는 낱말만 쓴다 — 문장에 없는 말을 칩에 쓰지 않는다.
   아이콘 색면(bg-primary-soft 사각형)은 걷었다 — 강조는 굵기·크기로, 강조색은 하나만.
   ============================================================ */

const PATH = "/guides/regulations";

export const metadata: Metadata = {
  title: "부동산 규제·의무 안내 | 내집나우",
  description:
    "규제지역, 실거주 의무·전매제한, 대출 규제(LTV·DSR), 취득세·양도세·종부세, 청약 자격까지 부동산 규제와 의무의 핵심 개념을 쉽게 정리했습니다.",
  alternates: seoAlternates(PATH),
  openGraph: pageOpenGraph(PATH) /* [1250] 그 쪽 제목·설명 + og:url — 루트(홈) 카드를 물려받지 않게 */,
};

type Point = { term: string; desc: string; keys: string[] };
type Section = {
  title: string;
  lead: string;
  leadKeys: string[];
  points: Point[];
};

const SECTIONS: Section[] = [
  {
    title: "규제지역(투기과열지구·조정대상지역)",
    lead: "정부(국토교통부)가 주택 가격이 급등하거나 투기 우려가 큰 곳을 지정해 대출·세제·청약·전매 등을 더 엄격하게 적용하는 제도입니다. 지정·해제는 시장 상황에 따라 수시로 바뀝니다.",
    leadKeys: ["국토교통부", "대출·세제·청약·전매", "수시로 바뀝니다"],
    points: [
      {
        term: "투기과열지구",
        desc: "규제 강도가 가장 높은 단계로, 대출 한도 축소·자금조달계획서 제출·전매제한 강화·청약 재당첨 제한 등이 함께 적용됩니다.",
        keys: ["규제 강도가 가장 높은 단계", "대출 한도 축소", "자금조달계획서 제출", "전매제한 강화"],
      },
      {
        term: "조정대상지역",
        desc: "과열이 우려되는 지역에 지정되며, 대출·세제(다주택 중과 등)·청약 규제가 비규제지역보다 강화됩니다.",
        keys: ["과열이 우려되는 지역", "다주택 중과", "비규제지역보다 강화"],
      },
      {
        term: "확인 방법",
        desc: "특정 지역이 현재 규제지역인지, 어떤 규제가 적용되는지는 국토교통부 공고·청약홈 등에서 최신 지정 현황을 반드시 확인하세요.",
        keys: ["국토교통부 공고", "청약홈", "최신 지정 현황"],
      },
    ],
  },
  {
    title: "실거주 의무·전매제한 개념",
    lead: "분양받은 주택에는 일정 기간 팔 수 없거나(전매제한), 실제로 살아야 하는(실거주 의무) 조건이 붙을 수 있습니다. 위반하면 처벌·환수 대상이 될 수 있어 계약 전 반드시 확인해야 합니다.",
    leadKeys: ["전매제한", "실거주 의무", "위반하면 처벌·환수"],
    points: [
      {
        term: "전매제한",
        desc: "분양권·입주권 등을 일정 기간 타인에게 되팔 수 없도록 제한하는 규정입니다. 지역·주택 유형·분양 방식에 따라 기간이 다릅니다.",
        keys: ["분양권·입주권", "일정 기간 제한", "지역·주택 유형·분양 방식"],
      },
      {
        term: "실거주 의무",
        desc: "분양가상한제 적용 주택 등 일부 주택은 입주 후 일정 기간 실제 거주해야 하는 의무가 부과될 수 있습니다.",
        keys: ["분양가상한제 적용 주택", "입주 후 일정 기간"],
      },
      {
        term: "확인 방법",
        desc: "적용 여부와 기간은 입주자모집공고문과 청약홈·지자체 고시에서 확인하세요. 제도 변경이 잦은 영역입니다.",
        keys: ["입주자모집공고문", "청약홈·지자체 고시", "제도 변경이 잦은 영역"],
      },
    ],
  },
  {
    title: "대출 규제(LTV·DSR) 개요",
    lead: "주택담보대출은 '집값 대비 얼마까지(LTV)'와 '소득 대비 갚을 능력이 되는가(DSR)'라는 두 축으로 한도가 정해집니다. 규제지역·보유 주택 수·소득에 따라 달라지고 자주 바뀝니다.",
    leadKeys: ["LTV", "DSR", "규제지역·보유 주택 수·소득", "자주 바뀝니다"],
    points: [
      {
        term: "LTV (주택담보인정비율)",
        desc: "주택 가격 대비 빌릴 수 있는 최대 대출 금액의 비율입니다. 집값의 몇 %까지 담보로 대출받을 수 있는지를 나타냅니다.",
        keys: ["주택 가격 대비", "최대 대출 금액의 비율"],
      },
      {
        term: "DSR (총부채원리금상환비율)",
        desc: "연 소득 대비 보유한 모든 대출의 연간 원리금 상환액 비율입니다. 소득에 견줘 상환 부담이 과도한지를 봅니다.",
        keys: ["연 소득 대비", "연간 원리금 상환액 비율"],
      },
      {
        term: "DTI (총부채상환비율)",
        desc: "주택담보대출 원리금과 기타 대출 이자를 소득과 비교하는 지표로, 지역·상품에 따라 함께 적용될 수 있습니다.",
        keys: ["원리금과 기타 대출 이자", "소득과 비교", "지역·상품에 따라"],
      },
      {
        term: "확인 방법",
        desc: "구체적인 한도·우대 요건은 금융기관과 상담하고, 최신 규제 기준은 금융위원회·국토교통부 발표를 확인하세요.",
        keys: ["금융기관과 상담", "금융위원회·국토교통부 발표"],
      },
    ],
  },
  {
    title: "취득세·양도세·종부세 개요",
    lead: "부동산에는 살 때(취득), 가지고 있을 때(보유), 팔 때(양도)마다 세금이 붙습니다. 세율·공제·기준은 세법 개정으로 자주 바뀌므로 개념만 잡고 최신 수치는 별도로 확인하세요.",
    leadKeys: ["취득·보유·양도", "세율·공제·기준", "세법 개정"],
    points: [
      {
        term: "취득세",
        desc: "부동산을 취득(매수)할 때 내는 세금입니다. 주택 수·가격·지역에 따라 세율이 달라지며 다주택은 중과될 수 있습니다.",
        keys: ["취득(매수)할 때", "주택 수·가격·지역", "다주택은 중과"],
      },
      {
        term: "양도소득세",
        desc: "부동산을 팔아 생긴 차익에 대해 내는 세금입니다. 보유·거주 기간과 주택 수에 따라 세율, 1세대 1주택 비과세, 장기보유특별공제 등이 달라집니다.",
        keys: ["차익에 대해", "보유·거주 기간", "1세대 1주택 비과세", "장기보유특별공제"],
      },
      {
        term: "종합부동산세",
        desc: "공시가격 합산액이 일정 기준을 넘는 부동산을 보유하면 매년 부과되는 보유세입니다. 1주택자와 다주택자의 공제·세율이 다릅니다.",
        keys: ["공시가격 합산액", "매년 부과되는 보유세", "1주택자와 다주택자의 공제·세율"],
      },
      {
        term: "확인 방법",
        desc: "세율·공제·과세 기준은 국세청(홈택스)·지방자치단체에서 확인하고, 실제 신고·납부는 세무사 등 전문가 상담을 권합니다.",
        keys: ["국세청(홈택스)", "지방자치단체", "세무사 등 전문가 상담"],
      },
    ],
  },
  {
    title: "청약 자격·1주택 규제 개요",
    lead: "새 아파트 분양은 청약통장과 자격 요건을 갖춘 사람에게 우선권을 주는 청약 제도로 공급됩니다. 무주택 여부와 세대 구성이 자격에 큰 영향을 줍니다.",
    leadKeys: ["청약통장", "자격 요건", "무주택 여부와 세대 구성"],
    points: [
      {
        term: "청약통장·가점제",
        desc: "주택청약종합저축 가입 기간, 무주택 기간, 부양가족 수 등으로 가점을 매기는 가점제와, 추첨으로 뽑는 추첨제가 함께 운영됩니다.",
        keys: ["주택청약종합저축 가입 기간", "무주택 기간", "부양가족 수", "가점제와 추첨제"],
      },
      {
        term: "세대·무주택 요건",
        desc: "세대주 여부, 무주택 세대구성원 요건, 과거 당첨 이력에 따른 재당첨 제한 등이 자격에 영향을 줍니다.",
        keys: ["세대주 여부", "무주택 세대구성원 요건", "재당첨 제한"],
      },
      {
        term: "특별공급·1주택 규제",
        desc: "생애최초·신혼부부·다자녀 등 특별공급이 있으며, 기존 1주택자는 기존 주택 처분 조건 등 제약이 따를 수 있습니다.",
        keys: ["생애최초·신혼부부·다자녀", "기존 주택 처분 조건"],
      },
      {
        term: "확인 방법",
        desc: "자격·가점·일정·규제 내용은 청약홈(한국부동산원)과 각 단지 입주자모집공고문에서 반드시 확인하세요.",
        keys: ["청약홈(한국부동산원)", "입주자모집공고문"],
      },
    ],
  },
];

export default function RegulationsGuidePage() {
  /* 개념 설명 페이지라 HowTo(절차)·FAQ(문답) 어느 쪽도 아니다 —
     구조를 속이지 않고 BreadcrumbList 만 넣는다. 접힌 행도 질문·답이 아니므로
     FaqCompact 에는 jsonLd={false}(FAQPage 를 내지 않는다). */
  const crumbs = breadcrumbJsonLd([
    { name: "홈", url: "/" },
    { name: "부동산 규제·의무 안내", url: PATH },
  ]);

  return (
    <PageShell
      breadcrumb="가이드 › 부동산 규제·의무 안내"
      title="부동산 규제·의무 안내"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(crumbs) }}
      />
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 max-md:gap-3">
        {/* [1121 · 기능 통폐합] 가이드 묶음 탭 */}
        <SectionTabs tabs={HELP_TABS} current="/guides/regulations" label="도움말" />
        {/* 최신 수치 확인 안내 — 수치를 지어내지 않는다. [1015 · 규칙 B·C] 파란 안내 블록 → 사실 한 줄 */}
        <p className="rise-in -mt-1 t-sub text-text-2">
          세율·한도·규제지역은 수시 변경 · 최신 수치는 홈택스·국토부·청약홈
        </p>

        {/* 개념 섹션 — 제도마다 접힌 행 목록(개요 + 용어 + 확인 방법) */}
        {SECTIONS.map((s, i) => (
          <FaqCompact
            key={s.title}
            className={`rise-in-${Math.min(i + 1, 4)}`}
            title={s.title}
            jsonLd={false}
            items={[
              { q: "개요", a: s.lead, keys: s.leadKeys },
              ...s.points.map((p) => ({ q: p.term, a: p.desc, keys: p.keys })),
            ]}
          />
        ))}

        {/* 투자 판단 면책 — 고지문은 접지 않는다(법적 고지는 늘 보이는 자리에) */}
        <div className="card rounded-2xl border-line p-5 max-md:p-3.5">
          <h2 className="t-body font-bold text-ink">투자 판단 안내</h2>
          <p className="measure mt-2 t-sub leading-[1.7] text-text-2">
            매수·매도·청약 권유나 수익 보장 아님 · 판단과 결과 책임은 본인
          </p>
        </div>

        {/* 관련 가이드 */}
        <Link
          href="/guides/contract"
          className="tile flex items-center justify-between rounded-2xl border border-line bg-surface px-5 py-4 no-underline"
        >
          <div>
            <div className="t-body font-bold text-ink">
              계약 전 체크리스트 &amp; 특약 가이드
            </div>
            <div className="mt-0.5 t-sub text-text-2">단계별 확인사항 · 표준계약서 핵심 조항 · 특약 예시</div>
          </div>
          <span className="shrink-0 rounded-lg bg-primary-soft px-3.5 py-2 t-sub font-bold text-primary">
            가이드 보기 ›
          </span>
        </Link>

        {/* 공통 면책 — [1008 · J] 법률 서비스(법무사) 권고 없음 원칙(계약 가이드와 같은 문장) */}
        <FooterNote label="가이드" as="p" className="px-1 pb-2 t-sub leading-[1.7] text-text-3">
          일반 정보 · 법률·세무 자문 아님 · 실제 거래는 전문가·기관 확인
        </FooterNote>
      </div>
    </PageShell>
  );
}
