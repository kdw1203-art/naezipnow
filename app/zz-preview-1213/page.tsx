import { RegionHero } from "@/app/region/[id]/RegionHero";
import { RegionTrendCard } from "@/app/region/[id]/RegionTrendCard";
import { buildRegionTrendDatasets } from "@/app/region/[id]/region-trends";
import { buildRegionOverview } from "@/app/region/[id]/region-overview";
import { PageShell } from "@/app/components/PageShell";
export const dynamic = "force-dynamic";
export default function P() {
  const months = Array.from({ length: 14 }, (_, i) => { const d = new Date(2025, 9 + i, 1); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const indexSeries = months.slice(0, 13).map((m, i) => ({ period: m, value: 100 - i * 0.3 }));
  const jeonseSeries = months.slice(0, 13).map((m, i) => ({ period: m, value: 43 + i * 0.1 }));
  const volume = months.map((m, i) => ({ month: m, count: 100 + i * 10, avgPrice: 2.7e9 }));
  const now = new Date(2026, 10, 29);
  const overview = buildRegionOverview({ name: "강남구", snapshot: { period: "202610", avgSale: 2.72e9 }, indexSeries, jeonseSeries, volume, now });
  const datasets = buildRegionTrendDatasets({ name: "강남구", indexSeries, jeonseSeries, volume, now });
  return (
    <PageShell breadcrumb="x" title="미리보기">
      <RegionHero id="gangnam" name="강남구" mapRegion="서울 강남구" overview={overview} links={[{ key: "temperature", label: "시장 온도", href: "#" }, { key: "report", label: "월간 리포트", href: "#" }, { key: "imjang", label: "임장 가이드", href: "#" }]} />
      <RegionTrendCard heading="강남구 시세 흐름" datasets={datasets} />
    </PageShell>
  );
}
