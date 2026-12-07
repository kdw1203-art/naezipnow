import { PageShell } from "@/app/components/PageShell";
import { FooterNote } from "@/app/components/FooterNote";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { REDEV_TABS } from "@/app/town/hub-tabs";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { NATIONAL_DATASET, NATIONAL_DATASET_URL, parseNationalParams } from "@/lib/redevelopment/national";
import { loadNationalList, loadNationalSidos } from "@/lib/redevelopment/national-list";
import { RedevListClient } from "./RedevListClient";

/* [1149 · 전국 정비구역 목록] 국토교통부 공표 목록(약 1,600곳)을 시도 · 시군구 · 구역 이름으로 찾아본다.
   이 자료에는 좌표가 없어 지도에는 찍지 않는다(지도는 좌표가 확인된 구역만 — /redevelopment). 검색 화면이라 색인하지 않는다. */
/* [1253 · 20] force-dynamic → ISR 6시간. 서버는 기본 첫 쪽(조건 없음)과 시도 목록만 그리고, 검색 · 쪽 넘김은 RedevListClient 가
   /api/redev-list(CDN 1시간)에서 받는다 — 방문마다 오리진 렌더 + DB 세 번 · no-store 이던 것. 공표 목록은 주 1회 적재(redev-national-ingest),
   지도 구역 잇기는 하루 두 번(redev-zone-locate)이라 6시간이면 늦어도 반나절 안에 따라온다. */
export const revalidate = 21_600;
export const metadata = buildPageMetadata({
  title: "전국 정비구역 목록",
  description: "국토교통부가 공표한 전국 재개발 · 재건축 · 주거환경개선 정비구역을 시도 · 시군구 · 구역 이름으로 찾아봅니다.",
  path: "/redev-list",
  noIndex: true,
});

export default async function RedevListPage() {
  const [initial, sidos] = await Promise.all([loadNationalList(parseNationalParams({})), loadNationalSidos()]);

  return (
    <PageShell title="전국 정비구역 목록" breadcrumb="정비사업 › 전국 목록" column={960}>
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-3">
        {/* [1215 · 4] 정비사업 입구 하나 — 지도(/redevelopment) | 전국 목록(여기). 정비사업 화면과 같은 탭 줄 */}
        <SectionTabs tabs={REDEV_TABS} current="/redev-list" label="정비사업" />
        {/* [1230 · D11] 탭 줄 아래 출처 · 범위 설명 세 줄(폰)은 푸터 "이 화면의 기준 · 출처"로 — 다른 화면과 같은 자리([1213] 설명은 푸터로).
            목록이 첫 화면에서 한 칸 위로 올라온다. 글 · 링크는 그대로 */}
        <FooterNote label="전국 정비구역 목록">
          재개발 · 재건축 · 주거환경개선 정비구역 ·{" "}
          <a href={NATIONAL_DATASET_URL} target="_blank" rel="noreferrer" className="tap-line font-bold text-primary">
            {NATIONAL_DATASET}
          </a>{" "}
          · 서울은 대표 지번이 확인된 구역만 지도에 표시
          {/* [1215 · 4] "지도에서 보기 ›"는 위 탭 줄 "지도"와 같은 곳이라 뺐다 */}
        </FooterNote>

        {/* [1253 · 20] 검색 양식 · 표 · 쪽 번호 — 조건은 주소(?sido=…)에서 마운트 뒤 읽는다(ISR 화면이라 서버는 searchParams 를 읽지 않는다) */}
        <RedevListClient initial={initial} sidos={sidos} />
      </div>
    </PageShell>
  );
}
