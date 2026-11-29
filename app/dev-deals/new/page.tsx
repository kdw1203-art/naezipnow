import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeAuth } from "@/lib/safe-auth";
import { PageShell } from "../../components/PageShell";
import { DealForm } from "./DealForm";
import { FooterNote } from "@/app/components/FooterNote";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  /* [970 · C-25] 제목 접미 통일 `| 내집나우` */
  title: "개발물건 등록 | 내집나우",
  description:
    "시행사·부동산사업자가 개발물건을 등록하고 시공사·설계사·신탁·PF 등 협력업체의 참여 문의를 받습니다.",
  robots: { index: false, follow: false },
};

export default async function DevDealNewPage() {
  const session = await safeAuth();
  if (!session?.user?.email) {
    redirect("/login?callbackUrl=/dev-deals/new");
  }

  return (
    <PageShell breadcrumb="개발물건 중개 › 등록" title="개발물건 등록">
      <div className="rise-in mb-4 rounded-xl bg-[rgba(27, 75, 145,.06)] px-4 py-3 t-body leading-[1.7] text-text-2">
        정비사업·신축·부지 등 개발물건을 등록하면 <b>시공사·설계사·신탁·PF·기타 협력업체</b>가
        참여 문의를 보낼 수 있어요. 내집나우는 소개·매칭만 담당하며, 계약·정산은 당사자 간에
        진행됩니다.
      </div>

      <DealForm />

      <div className="mt-8 max-w-[680px] rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        개발물건 소개·정보 게시 플랫폼 · 당사자 간 계약·자금 정산에 관여하지 않음 · 게시 정보 정확성은 등록자 책임
      </div>
      {/* [1216 · 간결] 자문 권고 · 수수료 기준은 푸터 각주로(글 유지) */}
      <FooterNote label="개발물건" as="p" className="mt-2 max-w-[680px] px-4 t-sub leading-[1.7] text-text-3">
        거래·인허가·수수료 약정은 당사자 확인 + 전문가(법무·세무·공인중개사) 자문 · 표기 수수료는 기준(규모·조건별 협의)
      </FooterNote>
    </PageShell>
  );
}
