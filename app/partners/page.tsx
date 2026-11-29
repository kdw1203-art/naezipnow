import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { PageShell } from "../components/PageShell";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { PARTNER_TABS } from "@/app/town/hub-tabs";
import { PartnerForm } from "./PartnerForm";
import { buildPageMetadata } from "@/lib/seo/page-metadata";

/* ============================================================
   중개사 제휴 안내 — /partners
   혜택 안내 + 제휴 신청 폼 → partnership_inquiries 저장 (POST /api/partners).
   ============================================================ */

/* [970 · A-31|C-25] `· 내집나우` 접미를 buildPageMetadata 경유(`| 내집나우` 자동)로 —
   사이트맵에 있는 공개 페이지라 canonical 도 같이 붙는다. */
export const metadata: Metadata = buildPageMetadata({
  title: "중개사 제휴 안내",
  description:
    "개업공인중개사를 위한 내집나우 제휴 프로그램 — 매물 노출, 전문가 프로필, 상담 연결까지.",
  path: "/partners",
  archived: true /* [1040] 보관 화면 — 메타 robots 를 머리(X-Robots-Tag)와 맞춘다 */,
});

const BENEFITS = [
  {
    title: "매물 노출",
    desc: "보유 매물 → 실매물 목록 등록 · 단지 실거래가 페이지에 연결 노출",
  },
  {
    title: "전문가 프로필",
    desc: "중개사무소·대표 소개 · 전문 분야 프로필",
  },
  {
    title: "상담 연결",
    desc: "단지·지역을 탐색하던 이웃의 상담 요청을 제휴 중개사에게 연결합니다.",
  },
];

export default function PartnersPage() {
  return (
    <PageShell breadcrumb="홈 › 중개사 제휴">
      {/* [970 · A-37] 데스크톱 폭 혼재(720 · 전폭 · 640 · 720)를 한 래퍼(760px 가운데)로 통일 */}
      <div className="mx-auto w-full max-w-[760px]">
      {/* [1215 · 9] 제휴 묶음 탭(중개사 · 프로 · 크리에이터 · 개발자) — 네 화면이 같은 줄로 잇는다 */}
      <SectionTabs tabs={PARTNER_TABS} current="/partners" label="제휴" className="mb-3" />
      <div className="mb-6">
        <h1 className="rise-in t-display font-bold leading-[1.35] text-ink">
          동네 매물, 내집나우에서 더 많은 이웃에게
        </h1>
        <p className="mt-2 t-body leading-[1.7] text-text-2">
          {/* [1030 · 2차] 해요체 → 낱말 */}
          내집나우 = 국토부 실거래가를 보는 이웃이 모이는 곳 · 제휴 중개사무소 = 그 이웃에게 보유 매물
          노출 · 중개 행위는 제휴 중개사가 직접 수행 · 내집나우는 광고 매체로서 매물 정보 게재
        </p>
        <p className="mt-2 t-body leading-[1.7] text-text-3">
          상담·리포트 판매용 전문가 인증(세무사·감정평가사 포함)은{" "}
          <Link href="/town/experts" className="font-bold text-primary underline underline-offset-2">
            전문가 페이지
          </Link>
          에서 신청
        </p>
      </div>

      <div className="rise-in-1 mb-8 grid grid-cols-1 gap-3 md:grid-cols-3">
        {BENEFITS.map((b) => (
          <div key={b.title} className="card card-pad-sm">
            <div className="t-section font-bold text-ink">{b.title}</div>
            <p className="mt-1.5 t-body leading-[1.7] text-text-2">{b.desc}</p>
          </div>
        ))}
      </div>

      <div className="rise-in-1">
        <h2 className="mb-3 t-section font-bold text-ink">제휴 신청</h2>
        <PartnerForm />
      </div>

      <div className="mt-8 rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        제휴는 개업공인중개사(중개사무소 등록번호 보유)에 한해 가능합니다. 신청
        내용은 검토 목적으로만 사용하며,{" "}
        <Link href="/legal/privacy" className="underline">
          개인정보처리방침
        </Link>
        에 따라 처리됩니다.
      </div>
      </div>
    </PageShell>
  );
}
