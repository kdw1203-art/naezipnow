import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeAuth } from "@/lib/safe-auth";
import { PageShell } from "../../../components/PageShell";
import { PartnerForm } from "./PartnerForm";
import { FooterNote } from "@/app/components/FooterNote";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  /* [970 · C-25] 제목 접미 통일 `| 내집나우` */
  title: "협력업체 등록 | 내집나우",
  description:
    "시공사·설계사·신탁·PF 등 협력업체를 등록하고 조건에 맞는 개발물건 매칭을 받아 보세요.",
  robots: { index: false, follow: false },
};

export default async function DevPartnerNewPage() {
  const session = await safeAuth();
  if (!session?.user?.email) {
    redirect("/login?callbackUrl=/dev-deals/partners/new");
  }

  return (
    <PageShell breadcrumb="개발물건 중개 › 협력업체 등록" title="협력업체 등록">
      <div className="rise-in mb-4 rounded-xl bg-[rgba(27, 75, 145,.06)] px-4 py-3 t-body leading-[1.7] text-text-2">
        협력업체 등록 → 디렉터리 노출 · <b>개발물건 매칭·참여 기회</b> 안내
      </div>

      <PartnerForm />

      <div className="mt-8 max-w-[680px] rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        소개·게시 플랫폼 · 계약·정산 미관여 · 정보 책임은 등록자
      </div>
      {/* [1216 · 간결] 자문 권고 · 수수료 기준은 푸터 각주로(글 유지) */}
      <FooterNote label="개발물건" as="p" className="mt-2 max-w-[680px] px-4 t-sub leading-[1.7] text-text-3">
        약정은 당사자 확인 + 법무·세무·중개 자문 · 수수료는 기준값
      </FooterNote>
    </PageShell>
  );
}
