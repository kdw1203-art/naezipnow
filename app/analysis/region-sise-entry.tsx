/* [1110 · AI 분석 2차 통폐합] "지역 시세 분석" 입구 — 서버 조각. 허브(/analysis #tier-market)와 /analysis/timing(독립 화면)이 같은 조각을 그린다.
   소유자 2026-11-07: 지역 시세 도구 5줄 → 하나 — "눌렀을 때 지역을 검색하거나 지역(시 · 구 · 동) 단위로 분석해서 종합적으로".
   구성: 검색칸(시 · 구는 즉시 · 동은 검색 API) → 시/도 필터(규칙: 5개를 넘으면 필터식 — 107곳을 한 번에 펼치지 않는다) → 그 시/도의
   시 · 구 줄(지금 값: 평균 매매가 · 전세가율 · 시장 온도) → 종합 화면 /region/[id](개요 · 실거래 구간 · 전월세 · 시장 온도 · 동네 · 월간 리포트 탭 · 1101).
   예전 다섯 도구가 하던 일은 그 종합 화면과 비교 화면(전국 온도 지도 · 전세가율·갭 순위 · 시나리오)이 맡는다 — 같은 사실을 두 곳에 두지 않는다.
   데이터: 부동산원 스냅샷 전 지역(getAllRegionSnapshots · 갭 스크리너와 같은 표) + 이번 주 시장 온도(listLatestTemperatures · 온도 지도와 같은 표).
   둘 다 프리렌더 예산 안(20초)에서 읽고, 못 읽으면 그 칸이 "—" + "불러오기 실패 · 잠시 후 다시" 한 줄 — 빈 값으로 위장하지 않는다. */
import { isCollectingFromEmpty } from "@/lib/market/fresh-db";
import Link from "@/app/components/IntentLink";
import { REGION_ALIASES, REGION_CATALOG } from "@/lib/region/catalog";
import { findTemperatureRegion } from "@/lib/market/temperature";
import { getAllRegionSeriesSince, getAllRegionSnapshots } from "@/lib/market/store";
import { buildTickerPages, seriesSince, type TickerPage } from "@/lib/region/region-ticker";
import { RegionTickerBoard } from "./region-ticker-board";
import { listLatestTemperatures } from "@/lib/market/temperature-archive";
import { formatWeekKorean } from "@/lib/market/week-label";
import { formatKrwShort, formatYm } from "@/lib/market/format";
import { loadWithinPrerenderBudget } from "@/lib/data/prerender-budget";
import {
  buildRegionSiseGroups,
  listRegionSiseRegions,
  type RegionSiseGroup,
  type RegionSiseRegion,
} from "@/lib/region/region-sise";
import { RegionSiseClient } from "./region-sise-client";
import { regionSiseMapMarkers, type RegionMapMarker } from "@/lib/region/region-map";

export type RegionSiseData = {
  regions: RegionSiseRegion[];
  groups: RegionSiseGroup[];
  /** [1111] 지도 보기 말풍선(값 = 평균 매매가 · 없으면 온도) */
  markers: RegionMapMarker[];
  /** 스냅샷 기준월("2026.10") — 못 읽었으면 null */
  periodLabel: string | null;
  /** 온도 기록 주("11월 둘째 주") — 못 읽었으면 null */
  weekLabel: string | null;
  snapshotFailed: boolean;
  tempFailed: boolean;
  /** [1115] 시세판 쪽(서울 주요 구 · 상승 · 하락 — 쪽마다 16칸) */
  tickerPages: TickerPage[];
  tickerFailed: boolean;
  /** [1133] 새로 만든 DB — 실거래 0건(수집 시작 전) */
  collecting: boolean;
};

const BUDGET_MS = 20_000;

export async function loadRegionSiseData(what = "[region-sise]"): Promise<RegionSiseData> {
  /* [1112] 지수 · 온도가 있는 62곳은 대시보드(/analysis/timing?region=)로 — 소유자 "이런 식으로 해줘". 그 밖은 지역 종합 화면 */
  const regions = listRegionSiseRegions(REGION_CATALOG, REGION_ALIASES).map((r) =>
    findTemperatureRegion(r.id) ? { ...r, href: `/analysis/timing?region=${encodeURIComponent(r.id)}` } : r,
  );
  const [snap, temp, series] = await Promise.all([
    loadWithinPrerenderBudget(`${what} 스냅샷`, () => getAllRegionSnapshots(), BUDGET_MS),
    loadWithinPrerenderBudget(`${what} 온도`, () => listLatestTemperatures(), BUDGET_MS),
    /* [1115] 시세판 선 — 전 지역 월간 매매가격지수 14개월(쪽 나눔 한 묶음) */
    loadWithinPrerenderBudget(`${what} 지수 시계열`, () => getAllRegionSeriesSince("sale_index", "monthly", seriesSince(new Date())), BUDGET_MS),
  ]);
  /* 스냅샷 0행은 키 부재 · 재적재 창 — "값이 없는 지역 107곳"이 아니라 못 읽은 것이다(lib/market/store 주석) */
  const snapshots = snap.ok && snap.data.size > 0 ? snap.data : null;
  const temps = temp.ok ? temp.data.rows.map((r) => r.current) : null;
  let periodLabel: string | null = null;
  if (snapshots) {
    const counts = new Map<string, number>();
    for (const s of snapshots.values()) counts.set(s.period, (counts.get(s.period) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    periodLabel = top ? formatYm(top[0]) : null;
  }
  const groups = buildRegionSiseGroups(regions, snapshots, temps);
  const seriesMap = series.ok && series.data.size > 0 ? series.data : null;
  /* [1133] 새로 만든 DB(실거래 0건)면 0행은 조회 이상이 아니라 수집 시작 전이다 — "불러오기 실패"라고 하지 않는다 */
  const collecting = (snapshots === null || seriesMap === null) && snap.ok && series.ok ? await isCollectingFromEmpty(snapshots === null ? "market_region_price" : "market_region_series") : false;
  const coords = new Map(REGION_CATALOG.map((r) => [r.id, { lat: r.lat, lng: r.lng }] as const));
  return {
    regions,
    groups,
    tickerPages: seriesMap ? buildTickerPages(groups.flatMap((g) => g.rows), seriesMap) : [],
    tickerFailed: seriesMap === null && !collecting,
    collecting,
    markers: regionSiseMapMarkers(groups.flatMap((g) => g.rows), coords, formatKrwShort),
    periodLabel,
    weekLabel: temp.ok && temp.data.weekStart ? formatWeekKorean(temp.data.weekStart) : null,
    snapshotFailed: snapshots === null && !collecting,
    tempFailed: temps === null,
  };
}

export function RegionSiseEntry({ data, compact = false }: { data: RegionSiseData; autoFocus?: boolean; compact?: boolean }) {
  /* [1209] AI 분석 첫 화면(compact) — 소유자 "화면 구성을 단순하게". 시세판 + 검색칸만 두고 시 · 구 전체 표 · 지도 · 지역 비교 링크는
     지역 시세 분석 화면(/analysis/timing)에 맡긴다. 첫 화면이 3,229px(폰)이던 가장 긴 덩어리가 이 표였다. */
  if (compact) {
    return (
      <div className="flex flex-col gap-3">
        <RegionTickerBoard pages={data.tickerPages} failed={data.tickerFailed} />
        <RegionSiseClient regions={data.regions} markers={data.markers} sidos={[]} counts={[]} panels={[]} searchOnly />
        {/* [1211] 소유자 "더보기로 옮겨줘" — 지역 비교 화면 셋(온도 지도 · 전세가율·갭 · 시나리오)은 접힌 "더보기" 안으로 */}
        {/* [1232 · E2] 두 글자 링크 줄 34px → 40px(폰 탭 면) */}
        <div className="flex flex-wrap items-center gap-x-3 px-1 t-sub">
          <Link href="/analysis/timing" className="inline-flex min-h-10 items-center font-bold text-primary no-underline">
            모든 지역 · 지역 비교 보기 ›
          </Link>
          <details className="group relative">
            <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 font-bold text-text-3 [&::-webkit-details-marker]:hidden">
              더보기 <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="card absolute left-0 z-20 mt-1 flex w-max flex-col rounded-xl p-1.5 shadow-[var(--shadow-md)]">
              {[
                ["/analysis/temperature", "전국 시장 온도 지도"],
                ["/analysis/gap", "전세가율·갭 순위"],
                ["/analysis/scenario", "시장·대출 시나리오"],
              ].map(([href, label]) => (
                <Link key={href} href={href} className="flex min-h-10 items-center rounded-lg px-3 t-sub font-bold text-text-2 no-underline hover:bg-bg">
                  {label} ›
                </Link>
              ))}
            </div>
          </details>
        </div>
      </div>
    );
  }
  /* [1211] 소유자 "삭제해줘" — 시 · 구 전체 표(평균 매매가 · 전세가율 · 시장 온도 · 표/지도 · 시도 칩)는 지웠다. 이 조각은 첫 화면용(compact) 하나뿐 */
  return null;
}
