/* [1213 간결 · 36] "주변" 한 칸 — 예전엔 학교 · 지하철(ComplexNearbyPoi) · 인근 정비사업(NearbyRedevelopment) · 인근 입주물량(UpcomingSupply)이
   화면 여기저기 세 머리로 섰다. 셋을 함께 기다려(Promise.all — 예전에도 페이지가 셋을 다 기다렸다) 값이 있는 것만 칩으로 · 하나뿐이면 칩 없이.
   셋 다 없으면 칸 자체가 없다(껍데기 금지). 서버 조각 — 칩 줄만 클라이언트(AroundTabs). */
import type { ReactNode } from "react";
import { AroundTabs } from "./AroundTabs";
import { ComplexNearbyPoi, loadComplexNearbyPoi } from "./ComplexNearbyPoi";
import { NearbyRedevelopment, loadNearbyRedevelopment } from "./NearbyRedevelopment";
import { UpcomingSupply, loadNearbySupply } from "./UpcomingSupply";

export async function ComplexAround({
  lat,
  lng,
  name,
  sigungu,
  city,
}: {
  lat: number | null | undefined;
  lng: number | null | undefined;
  name: string;
  sigungu: string;
  city?: string | null;
}) {
  const [poi, redev, supply] = await Promise.all([
    loadComplexNearbyPoi(lat, lng),
    loadNearbyRedevelopment(sigungu, city ?? ""),
    loadNearbySupply(sigungu, city ?? ""),
  ]);
  const tabs: { key: string; label: string; sub: string | null; node: ReactNode }[] = [];
  if (poi) tabs.push({ key: "poi", label: "학교 · 역", sub: null, node: <ComplexNearbyPoi poi={poi} name={name} /> });
  if (redev)
    tabs.push({
      key: "redev",
      label: "정비사업",
      sub: `${redev.gu} · ${redev.projects.length}곳`,
      node: <NearbyRedevelopment gu={redev.gu} projects={redev.projects} />,
    });
  if (supply)
    tabs.push({
      key: "supply",
      label: "입주 예정",
      sub: `${supply.name}${supply.totalHouseholds > 0 ? ` · 약 ${supply.totalHouseholds.toLocaleString("ko-KR")}세대` : ""}`,
      node: <UpcomingSupply shown={supply.shown} />,
    });
  if (tabs.length === 0) return null;

  return (
    /* [968 · 7] cv-auto — 뷰포트 밖이면 레이아웃·페인트를 미룬다(page.tsx 주석 참고) */
    <section id="around" aria-labelledby="around-title" className="cv-auto rise-in-5 mt-6 scroll-mt-24 max-md:mt-3">
      <h2 id="around-title" className="mb-2 px-1 t-section text-ink">
        주변
        {tabs.length === 1 ? (
          <span className="ml-1.5 t-sub font-medium text-text-3">
            {tabs[0].label}
            {tabs[0].sub ? ` · ${tabs[0].sub}` : ""}
          </span>
        ) : null}
      </h2>
      {tabs.length === 1 ? (
        tabs[0].node
      ) : (
        <AroundTabs tabs={tabs.map(({ key, label, sub }) => ({ key, label, sub }))} panels={tabs.map((t) => t.node)} />
      )}
    </section>
  );
}

export default ComplexAround;
