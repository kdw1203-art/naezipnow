"use client";
/* [1023 · 지도] 관심 단지 레이어(/api/me/watchlist + 지도가 가진 좌표) · 뷰포트 단지·거래 한 줄 · 레이어 실패 고지 재시도 버튼 ·
   타일 실패·셸 면 그라데이션 → bg-bg. 새 API·새 계산 없음(lib/map/watch-layer). */
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "@/app/components/IntentLink";
import { Logo } from "../components/Logo";
import { HeaderAuth } from "../components/HeaderAuth";
import { NotificationBell } from "../components/NotificationBell";
import { MobileMenu } from "../components/MobileMenu";
import { WelcomeHandoff } from "./WelcomeHandoff";
import { summarizeMapFilters } from "@/lib/map/filter-summary";
import { isLowSample } from "@/lib/map/trade-stats";
import { MOBILE_LIST_SORTS, appendViewportPoints, mobileListTitle, pointToListItem, sortMobileList, type MobileListSort } from "@/lib/map/mobile-list";
import { readStoredMobileView, safeLocalStorage, writeStoredMobileView } from "@/lib/map/mobile-view-pref";
import {
  CX_STORAGE_KEY,
  EMPTY_CX,
  HEATING_LABEL,
  MARKER_METRIC_OPTIONS,
  cxActive,
  cxCounts,
  cxSummary,
  hoverFacts,
  metricLabel,
  parseCx,
  parseMetric,
  passesCx,
  pyeongHistogram,
  type ComplexExtraFilters,
  type HeatingKey,
  type MarkerMetric,
  type MetricPoint,
} from "@/lib/map/complex-filters";
import {
  CHROME_COMPACT_MEDIA,
  CHROME_RESTORE_DELAY_MS,
  nextChromeState,
  shouldScheduleRestore,
  type MapChromeEvent,
  type MapChromeState,
} from "@/lib/map/chrome-state";
import { NaverMap, type MapIdleInfo, type MapMarkerData, type MapPolygonData, type NaverBaseMap } from "@/components/map/NaverMap";
/* [1009 · C] 호버 말풍선 등락 표기 — 사이트 공통 규칙(상승 ▲ 빨강 · 하락 ▼ 파랑 · 보합) */
import { DELTA_CLASS, deltaDir, deltaText } from "@/lib/format/delta";
import { stepLevel, syncCenterState, syncLevelState } from "@/lib/map/viewport-sync";
import { MAP_HOME_VIEW, initialMapLevel } from "@/lib/map/home-view";
import { isEmphasized, keepPickFor, makeSearchPick, pickMarker, type SearchPick } from "@/lib/map/search-pick";
import { inKoreaRough, locateFailureFromCode, locateFailureText } from "@/lib/map/locate";
import { useToast } from "@/app/components/toast/use-toast";
import {
  MapSearchBox,
  type MapSearchSelectAddress,
  type MapSearchSelectComplex,
} from "./MapSearchBox";
import dynamic from "next/dynamic";

/* 첫 페인트에 렌더되지 않는 패널은 지연 로드 — 라우트 청크에서 분리(웹 성능).
   ComplexInfoPanel(915줄)·매물 미리보기·히스토그램 슬라이더·코치마크는 전부
   상호작용 후에만 열린다. ssr:false — 지도 위 오버레이라 서버 HTML 이 필요 없다. */
const ComplexInfoPanel = dynamic(
  () => import("./ComplexInfoPanel").then((m) => m.ComplexInfoPanel),
  { ssr: false },
);
const HistogramRangeSlider = dynamic(
  () => import("./HistogramRangeSlider").then((m) => m.HistogramRangeSlider),
  {
    ssr: false,
    /* [1103] 받는 동안 같은 높이 자리(제목 줄 + 막대 38 + 손잡이 줄 20 + 수 한 줄 ≈ 96px) — 예전엔 빈칸이었다가
       슬라이더 넷이 한꺼번에 튀어나와 패널 아래 칸(단지 조건 · 레이어)이 380px 쯤 밀려 내려갔다 */
    loading: () => <div aria-hidden="true" className="h-[96px] rounded-lg bg-[rgba(16,28,54,.04)]" />,
  },
);
const ListingPreviewPanel = dynamic(
  () => import("./ListingPreviewPanel").then((m) => m.ListingPreviewPanel),
  { ssr: false },
);
/* [1211] 단지 vs 단지 비교 팝업 — ?pair= 로 들어왔을 때만 받는다 */
const ComplexPairPopup = dynamic(() => import("./ComplexPairPopup").then((m) => m.ComplexPairPopup), { ssr: false });
import {
  PROJECT_GROUPS,
  STAGES,
  colorForType,
  labelForType,
  type ProjectGroupKey,
  type RedevelopmentProject,
  type StageKey,
} from "@/lib/redevelopment/types";
import {
  REDEV_LABEL_MODES,
  buildRedevInfoHtml,
  escapeHtml,
  filterRedevProjects,
  isRedevLabelMode,
  redevGroupCounts,
  REDEV_COLOR_MODES,
  redevLegendEntry,
  redevMarkerColor,
  redevMarkerLabel,
  type RedevColorMode,
  redevMarkerSubLabel,
  redevStageCounts,
  type RedevLabelMode,
} from "@/lib/redevelopment/map-layer";
import { ZONE_HISTORY_COLOR, ZONE_HISTORY_LABEL, ZONE_SHAPES_CREDIT, ZONE_SHAPES_URL, historyShapesIn, matchZoneShape, type ZoneShape, type ZoneShapeFile } from "@/lib/redevelopment/zone-shapes";
import { NEWTOWN_SHAPES_NOTE, NEWTOWN_SHAPES_URL } from "@/lib/redevelopment/newtown-shapes";
import { VWORLD_ZONE_SHAPES_URL } from "@/lib/redevelopment/vworld-zone-shapes";
import { Icon } from "@/app/components/Icon";
import { FooterNote } from "@/app/components/FooterNote";
import { Explain } from "@/app/components/explain/Explain";
import { TabBar } from "@/app/components/TabBar";
import {
  NO_DATA_COLOR,
  PRICE_TIERS,
  pyeongPriceLabel,
  tierColor,
  tierTextColor,
} from "@/lib/map/price-tiers";
import { placeWatchItems, viewportCountLabel } from "@/lib/map/watch-layer";
import { useCopy } from "@/lib/ui/use-copy";
import { formatKrwManwon } from "@/lib/format/krw";

/** [968 · 25] 모바일 목록 뷰 한 번에 그리는 카드 수 — "더 보기" 마다 이만큼 더 */
const MAP_LIST_PAGE_SIZE = 40;

/** [1028] 실거래가 없는 칸의 글자 — 회색 알약(마커)과 범례가 같은 말을 쓴다.
    lib/map/price-tiers 의 NO_DATA_LABEL("데이터 없음")은 뜻(실거래 없음)을 범례가 괄호로 풀어야 했다. */
const NO_PRICE_LABEL = "실거래 없음";
/** [1216 · 중복은 하나로] 가격 범례의 기준 한 줄 — 폰 범례(필터 패널)와 md+ 좌하단 범례가 같은 말을 쓴다 */
const PRICE_LEGEND_BASIS = "국토교통부 실거래가 평균 · 매물 호가 아님";

/* [1101 · 첫 화면] A1 첫 방문 안내 카드(가운데 모달)는 걷었다. [1215] 폰 범례 단추 글자("금액 = 실거래 평균")도 걷었다 —
   같은 사실은 필터 패널의 폰 범례("국토교통부 실거래가 평균 · 매물 호가 아님") · md+ 좌하단 범례에 있다. */

/* ============================================================
   지도 탐색 (6a) — 실제 네이버 지도 + 글래스 오버레이 UI
   단지 목록·시세는 서버(page.tsx)에서 Supabase 실데이터로 주입,
   실패 시 목업 폴백. SDK 로드 실패 시 그라데이션 폴백 유지.
   ============================================================ */

export interface TradeItem {
  date: string;
  price: string;
  sub: string;
  delta: string;
  tone: "up" | "down" | "flat";
}

export interface DanjiItem {
  id: string;
  name: string;
  note: string | null;
  meta: string;
  price: string;
  delta: string;
  deltaTone: "up" | "down" | "flat";
  size: string;
  lat: number;
  lng: number;
  avgPriceWon: number | null;
  momPct: number | null;
  /** 최근 실거래 평균 전용면적(㎡) — 면적대 필터용, 없으면 null */
  areaM2: number | null;
  /** 준공연도 — 준공연도 필터용, 없으면 null */
  buildYear: number | null;
  /** 세대수 — 세대수 규모 필터용, 없으면 null */
  households: number | null;
  /** 건물유형(아파트/오피스텔/빌라 등) — 매물유형 필터용, 없으면 null */
  buildingType: string | null;
  trades: TradeItem[];
  /** 최신 거래월 라벨("2026.07") — 대표가격 근거 표기용, 없으면 null */
  latestYm: string | null;
  /** 최신월 거래 건수 — 대표가격 근거·표본 부족 판단용, 없으면 null */
  latestDealCount: number | null;
}

type Zoom = "city" | "dong" | "danji";

/* [1213 간결] 줌 탭(시·군·구 · 동 · 단지)을 걷었다 — 표시 단계는 지도 축척을 그대로 따른다(zoomForLevel).
   예전엔 탭이 무엇을 그릴지(구 평균 버블 · 단지 이름)를 정해, 핀치로 단지까지 확대해도 탭이 "시·군·구"면 구 버블이 남았다. */
/* [1028] 단계가 켜는 내용만 한 줄로 말한다. 축척 숫자("줌 레벨 N")는 개발 용어라 화면에 내지 않는다
   ([1027] 까지는 실제 줌(21 − level)을 앞에 적었다). */
const ZOOM_CAPTION_TEXT: Record<Zoom, string> = {
  city: "시·군·구별 평균",
  dong: "동별 평균 · 거래량",
  danji: "단지별 실거래",
};
function zoomCaption(tab: Zoom, _level: number): string {
  return ZOOM_CAPTION_TEXT[tab];
}

/** 내부 level(1~14) — naver zoom = 21 - level (city 9 / dong 12 / danji 15) */
const LEVEL_BY_ZOOM: Record<Zoom, number> = { city: 12, dong: 9, danji: 6 };

/** [1213 간결] 축척 → 표시 단계. level 10 이상 = 시·군·구(홈 화면 level 10 = 구 평균 버블) · 8~9 = 동 · 7 이하 = 단지 */
function zoomForLevel(level: number): Zoom {
  if (level >= MAP_HOME_VIEW.level) return "city";
  if (level >= 8) return "dong";
  return "danji";
}


function HomeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2.6 L22 10.4 V20 a1.4 1.4 0 0 1 -1.4 1.4 H14.8 V14.6 H9.2 V21.4 H3.4 A1.4 1.4 0 0 1 2 20 V10.4 Z"
        fill="#8b95a1"
      />
    </svg>
  );
}

function deltaClass(tone: "up" | "down" | "flat"): string {
  return tone === "down" ? "delta-down" : tone === "up" ? "delta-up" : "delta-flat";
}

/* ===== 필터 (네이버부동산·직방식 가격대·면적대·준공연도) =====
   서버 클러스터(지역 집계 버블)는 셀 단위 합계라 적용 불가 —
   단지 목록·단지 마커(포인트 모드)에만 클라이언트 필터링. */

/** 거래유형(매물 레이어) — 매매/전세/월세 → /api/map/listings?type= */
const LISTING_TRADE_OPTIONS: { key: string; label: string; type?: string }[] = [
  { key: "all", label: "전체" },
  { key: "sale", label: "매매", type: "sale" },
  { key: "jeonse", label: "전세", type: "jeonse" },
  { key: "monthly", label: "월세", type: "monthly" },
];

/** 건물 유형 — 매물 레이어 필터 (/api/map/listings?kind=) */
const PROPERTY_KIND_OPTIONS: { key: string; label: string; kind?: string }[] = [
  { key: "all", label: "전체" },
  { key: "apartment", label: "아파트", kind: "apartment" },
  { key: "villa", label: "빌라", kind: "villa" },
  { key: "detached", label: "단독주택", kind: "detached" },
  { key: "officetel", label: "오피스텔", kind: "officetel" },
  { key: "commercial", label: "상가", kind: "commercial" },
];

const ROOM_OPTIONS: { key: string; label: string; min?: number }[] = [
  { key: "all", label: "전체" },
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({
    key: String(n),
    label: `${n}개+`,
    min: n,
  })),
];

const BATH_OPTIONS: { key: string; label: string; min?: number }[] = [
  { key: "all", label: "전체" },
  ...[1, 2, 3, 4].map((n) => ({
    key: String(n),
    label: `${n}개+`,
    min: n,
  })),
];

const PARKING_OPTIONS: { key: string; label: string; min?: number }[] = [
  { key: "all", label: "전체" },
  { key: "1", label: "1대+", min: 1 },
  { key: "2", label: "2대+", min: 2 },
  { key: "3", label: "3대+", min: 3 },
];

/* 가격대·면적대·준공연도 고정 칩(PRICE_OPTIONS/AREA_OPTIONS/YEAR_OPTIONS)과
   그 판정 함수 inRange 는 2026-07-27 삭제했다. 막대그래프 범위 슬라이더로
   교체하면서 화면에서는 이미 사라졌는데 상수와 상태만 남아, 필터 활성 판정
   (danjiFilterActive)이 그 죽은 키를 보는 바람에 슬라이더가 지도에 전혀
   반영되지 않았다. 판정은 withinSel(RangeSel) 하나로 일원화. */

/** 필터 패널 내 라벨 + 칩 그룹 (모바일 친화 — 줄바꿈 칩) */
function FilterChipGroup({
  label,
  options,
  valueKey,
  onSelect,
}: {
  label: string;
  options: { key: string; label: string }[];
  valueKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="t-body font-bold text-ink">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = o.key === valueKey;
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(o.key)}
              /* [1102] 고른 칩 = 옅은 채움(레이어 칩과 같은 꼴). 진한 파랑 채움은 패널 한 장에 열 개 넘게 떠서
                 맨 아래 "보기" 단추(btn-primary)와 무게를 다퉜다 */
              className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
                active
                  ? "border border-primary bg-primary-soft font-bold text-primary"
                  : "border border-line bg-surface text-text-2"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 지역(구/시) 실시세 마커 — 서버(region-market)에서 REB 실데이터로 주입 */
export type RegionMarker = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  avgManwon: number;
  perM2Manwon: number | null;
  changePct: number | null;
  tradeCount: number;
  jeonseRatio: number | null;
  period: string;
  /** [지도확장] 주간 시장 온도(0~100) — 아카이브 없으면 null/미전달 */
  tempScore?: number | null;
  /** 온도 기준 주 (YYYY-MM-DD) */
  tempWeek?: string | null;
};

interface MapClientProps {
  danji: DanjiItem[];
  regionLabel: string;
  regionMarkers: RegionMarker[];
  /**
   * 2026-07-26: 서버에서 단지 목록 조회가 **실패**했는지. 예전에는 실패도 빈 배열로
   * 내려와서 좌측 패널이 "수도권 단지 0", 모바일 목록이 "이 지역 단지 목록을 준비
   * 중이에요" 라고 썼다 — 좌표 캐시를 못 읽은 것뿐인데 서비스가 미완성인 것처럼
   * 보인다. 실패는 "—" 와 안내 문구로 구분해서 그린다.
   */
  danjiLoadFailed?: boolean;
  /** 지역 시세 마커 조회가 실패했는지 — 실패면 가격 말풍선이 통째로 빠진다 */
  regionMarkersLoadFailed?: boolean;
  /**
   * `/map?region=서울 마포구` 로 들어왔을 때 처음 비출 지역.
   *
   * 2026-07-27 이전에는 MapPage 가 인자를 하나도 받지 않았다. 그래서 홈·개인화
   * 화면의 "관심지역" 칩(PersonalHome.tsx, HomeResumePanel.tsx)이 무엇을
   * 가리키든 /map 은 늘 같은 수도권 화면을 띄웠다 — 칩이 지역별로 다르게
   * 생겼는데 결과가 같으니, 눌러도 아무 일도 안 일어난 것처럼 보였다.
   * 이름을 legal_regions 좌표로 풀어 서버에서 넘긴다.
   */
  initialFocus?: { name: string; lat: number; lng: number } | null;
  /** 공유 주소의 축척 — ?z=(네이버 줌 6~19)를 내부 level(21 − 줌)로 바꾼 값(lib/map/entry-params). 없으면 진입 포커스 규칙으로 */
  initialLevel?: number | null;
  /** 노트→지도 핸드오프 — 단지 패널을 바로 연다 */
  initialComplexFocus?: {
    id: string;
    name: string;
    noteId?: string | null;
    lat?: number | null;
    lng?: number | null;
  } | null;
  /** 웰컴/URL 예산 — 가격 슬라이더·거래유형 프리필 (억 단위) */
  initialBudget?: {
    type: "sale" | "jeonse";
    minEok: number | null;
    maxEok: number | null;
    label: string | null;
  } | null;
  /** URL `?type=sale|jeonse|monthly` — 매물 레이어 거래유형 */
  initialListingType?: string | null;
  /** [968 · 23] 서버가 읽은 NCP Client ID(공개 값) — NaverMap 의 sdk-config fetch 를 건너뛴다 */
  ncpKeyId?: string | null;
  /** [995 · S6] 로그인 사용자는 "실거래 + 내 노트 핀" 이 기본 — 저장된 취향(nz_map_prefs)이 있으면 그쪽이 이긴다 */
  initialMyNotes?: boolean;
}

/* ===== 서버 클러스터링 (/api/map/clusters) ===== */

interface ClusterItem {
  /** 그리드 셀 키 — 마커 id 의 재료. 없을 수도 있게 둔다(구버전 응답 캐시가
      s-maxage=300 로 최대 5분 살아 있어서, 배포 직후 몇 분은 key 없는 응답이
      온다. 그때 id 가 "cluster:undefined" 로 뭉치면 클러스터가 한 개로
      보이므로, 없으면 예전처럼 좌표로 만든다). */
  key?: string;
  lat: number;
  lng: number;
  count: number;
  /** 셀 실거래 평단가(만원/평) — 매매 실거래가 있는 셀에만 존재 (C1) */
  pyeongManwon?: number;
  /** 그 평단가를 만든 실거래 건수 */
  txCount?: number;
}

/** 만원 → "12억" / "8.0억" / "8,200만" 라벨 (없으면 null)
 *  [967 · 31] 본체는 lib/format/krw.ts "listing" 스타일 — null 은 호출부가 자리를 비우는 신호라 여기서 유지 */
function manwonLabel(manwon: number | undefined): string | null {
  if (manwon === undefined || !Number.isFinite(manwon) || manwon <= 0) return null;
  return formatKrwManwon(manwon, { style: "listing" });
}

interface ClusterPointItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** 단지 실거래 평단가(만원/평) — 매매 실거래가 있는 단지에만 존재 (C1) */
  pyeongManwon?: number;
  /** 그 평단가를 만든 실거래 건수 */
  txCount?: number;
  /** 전세 평균 보증금(만원) — type=rent 요청 시에만 존재 */
  jeonseManwon?: number;
  /** 그 평균을 만든 전세 실거래 건수 */
  jeonseCount?: number;
  /* 상세 필터(범위 슬라이더)용 속성 — /api/map/clusters 가 complex_tx_stats 에서
     실어 보낸다. 모르는 축은 필드가 아예 없다(undefined). */
  avgPriceManwon?: number;
  avgAreaM2?: number;
  buildYear?: number;
  households?: number;
  /* [1053] 단지 조건(K-apt 대장 · 실거래) — lib/map/complex-filters · 모르면 필드가 없다 */
  recentTrades?: number;
  parkingPerHh?: number;
  buildings?: number;
  elevators?: number;
  heating?: HeatingKey;
  builder?: string;
}

/* [1097] 예전 "단지 클릭 → 상세 팝업"(selected 모달 · 요약·매물·실거래·노트·이야기 탭 · 약 450줄)은 1024 뒤로 열리는 길이 없었다 —
   selectedId 를 값으로 놓는 코드가 어디에도 없어 늘 null 이었고(목록·마커 모두 ComplexInfoPanel), 노트·매물 탭 조회 효과와
   그 타입(ComplexNoteItem · ComplexListingItem)도 같이 죽어 있었다. 지도 청크에서 뺐다. */

/** 범례가 "언제 신고된 거래인지"를 말하게 하는 근거 — 서버가 뷰포트 기준으로 계산 */
interface PriceMeta {
  latestYm: number | null;
  txCount: number;
  complexCount: number;
}

const EMPTY_PRICE_META: PriceMeta = { latestYm: null, txCount: 0, complexCount: 0 };

/** 202607 → "2026.07". 값이 없으면 null */
function ymLabel(ym: number | null): string | null {
  if (ym == null || !Number.isFinite(ym)) return null;
  const s = String(Math.trunc(ym));
  if (s.length !== 6) return null;
  return `${s.slice(0, 4)}.${s.slice(4, 6)}`;
}

interface ClustersResponse {
  mode: "clusters" | "points";
  clusters: ClusterItem[];
  points: ClusterPointItem[];
  priceMeta?: PriceMeta;
  /** 포인트 상한(거래량 상위 300)에 걸려 일부 단지가 잘렸는가 */
  truncated?: boolean;
}

/** bounds 변경 → fetch 디바운스(ms) */
const CLUSTER_FETCH_DEBOUNCE_MS = 350;

/* [1053] 뷰포트 → 줌별 격자 스냅(밖으로 확장). 처음엔 클러스터 조회 안에만 있었다(아래
   scheduleClusterFetch 주석 참고). 인기 단지·분포·매물 요청은 원시 bounds(소수점 열몇 자리)를
   그대로 실어서, 팬 한 번마다 URL 이 달라져 s-maxage CDN 캐시가 한 번도 재사용되지 못했다 —
   네 요청이 같은 격자를 쓰도록 한 군데로 모은다. 격자는 항상 원래 뷰포트를 포함한다(내림/올림). */
function snapViewportBounds(
  b: { swLat: number; swLng: number; neLat: number; neLng: number },
  mapZoom: number,
): { swLat: string; swLng: string; neLat: string; neLng: string } {
  const step = mapZoom >= 15 ? 0.01 : mapZoom >= 12 ? 0.05 : 0.2;
  const down = (v: number) => (Math.floor(v / step) * step).toFixed(4);
  const up = (v: number) => (Math.ceil(v / step) * step).toFixed(4);
  return { swLat: down(b.swLat), swLng: down(b.swLng), neLat: up(b.neLat), neLng: up(b.neLng) };
}

/* ===== 인기 단지 패널 (/api/map/popular) =====
   예전 좌측 패널은 서버 렌더 때 전국 거래량순 30개를 받아 놓고 그중 한 지역
   이름을 붙여 "수원 단지 30" 이라고 적었다. 목록에 안양·창원·수원이 섞여 있었고
   지도를 움직여도 그대로였다 — 지역 필터가 없었기 때문이다. 이제 지도가 멈출
   때마다 보이는 영역의 인기 단지를 다시 받아 온다. */

/** 이 줌 미만이면 화면이 너무 넓어 "이 지역"이라 부를 수 없다 → 전국 기준으로 조회 */
const POPULAR_NATIONWIDE_MAX_ZOOM = 10;
/** 패널에 표시할 인기 단지 수 (소유자 요청) */
const POPULAR_LIMIT = 10;
/** 지도 idle → 인기 단지 재조회 디바운스(ms) */
const POPULAR_FETCH_DEBOUNCE_MS = 400;
/* [1053] 스냅한(넓어진) 범위로 물을 때는 서버 상한(30)만큼 받아 **실제 화면 안**만 남긴 뒤
   POPULAR_LIMIT 개로 자른다 — 넓어진 격자의 상위 10곳을 그대로 쓰면 화면 밖 단지가 "이 지역"
   목록에 섞인다. 순위 순서는 서버 그대로라, 격자 상위 30곳 안에 화면 안 단지가 10곳 이상이면
   결과는 원시 bounds 로 물었을 때와 같다(격자는 화면의 최대 몇 배라 보통 그렇다). */
const POPULAR_SNAPPED_FETCH_LIMIT = 30;
/** [1053] 지도 idle → 분포(막대그래프) 재조회 디바운스(ms) — 패널이 열려 있을 때만 조회한다 */
const FACETS_FETCH_DEBOUNCE_MS = 400;

/** [1211] 정비구역 목록이 같은가 — 길이 · 순서대로 id · 단계(색 · 이름표가 단계를 쓴다) · 갱신 시각만 본다 */
function sameRedevItems(a: readonly RedevelopmentProject[], b: readonly RedevelopmentProject[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].stageKey !== b[i].stageKey || a[i].updatedAt !== b[i].updatedAt) return false;
  }
  return true;
}

/** [1212] 넓게 본 화면의 정비구역 마커 상한 */
const REDEV_WIDE_MAX = 300;

interface PopularItem {
  id: string;
  name: string;
  regionName: string;
  lat: number;
  lng: number;
  recentTradeCount: number;
  tradeCount: number;
  viewCount: number;
  avgPriceManwon: number | null;
  avgAreaM2: number | null;
  buildYear: number | null;
  households: number | null;
}

/* ===== 상세 필터 (막대그래프 슬라이더) =====
   예전 필터는 "5억 이하 / 5~10억" 같은 고정 칩이었고, 무엇보다 서버 렌더 때
   받아 둔 전국 30개에만 적용됐다. 지도를 옮겨도 대상이 그대로라 "이 화면에서
   8억 이하"가 실제로는 "전국 30개 중 8억 이하"였다.
   이제 뷰포트 분포(/api/map/facets)를 막대로 그리고, 손잡이 값을 그대로
   서버 조건으로 넘긴다. */

/** 한 축의 분포 (서버 map_filter_facets 응답) */
interface FacetAxis {
  lo: number | null;
  hi: number | null;
  n: number;
  bins: number[];
}
interface MapFacets {
  total: number;
  buckets: number;
  price: FacetAxis;
  area: FacetAxis;
  year: FacetAxis;
  households: FacetAxis;
}

/** 네 축의 선택 범위. null = 그 끝은 제한 없음 */
type RangeSel = [number | null, number | null];
interface RangeFilters {
  price: RangeSel;
  area: RangeSel;
  year: RangeSel;
  households: RangeSel;
}
const EMPTY_RANGES: RangeFilters = {
  price: [null, null],
  area: [null, null],
  year: [null, null],
  households: [null, null],
};

/** 억 → 만원 (지도 가격 슬라이더 단위) */
function eokToManwon(eok: number | null | undefined): number | null {
  if (eok == null || !Number.isFinite(eok) || eok < 0) return null;
  return Math.round(eok * 10_000);
}

function tradeKeyFromEntry(
  listingType: string | null | undefined,
  budget: MapClientProps["initialBudget"],
): string {
  if (listingType === "sale" || listingType === "jeonse" || listingType === "monthly") {
    return listingType;
  }
  if (budget?.type === "jeonse") return "jeonse";
  if (budget?.type === "sale") return "sale";
  return "all";
}

/** [1215] nz_map_prefs.filters → 상세 필터(모양이 틀린 칸은 기본값 · 통째로 틀리면 null) */
function parseSavedFilters(raw: unknown): {
  ranges: RangeFilters;
  propertyKind: string;
  rooms: string;
  bathrooms: string;
  parking: string;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 10_000_000 ? v : null);
  const sel = (v: unknown): RangeSel => (Array.isArray(v) ? [num(v[0]), num(v[1])] : [null, null]);
  const r = (o.ranges && typeof o.ranges === "object" ? o.ranges : {}) as Record<string, unknown>;
  const key = (v: unknown, opts: readonly { key: string }[]) =>
    typeof v === "string" && opts.some((x) => x.key === v) ? v : "all";
  return {
    ranges: { price: sel(r.price), area: sel(r.area), year: sel(r.year), households: sel(r.households) },
    propertyKind: key(o.propertyKind, PROPERTY_KIND_OPTIONS),
    rooms: key(o.rooms, ROOM_OPTIONS),
    bathrooms: key(o.bathrooms, BATH_OPTIONS),
    parking: key(o.parking, PARKING_OPTIONS),
  };
}

/** [1215] 고른 단지 → 주소(?complexId · ?apt). 진입 파라미터와 같은 이름이라 받은 링크가 같은 시트로 열린다(lib/map/entry-params) */
function writeComplexParams(sp: URLSearchParams, c: { id: string; name: string } | null): void {
  if (c && c.id && !c.id.startsWith("mock-")) {
    sp.set("complexId", c.id);
    if (c.name && c.name !== "단지") sp.set("apt", c.name);
    else sp.delete("apt");
  } else {
    sp.delete("complexId");
    sp.delete("apt");
  }
}

function rangesFromBudget(budget: MapClientProps["initialBudget"]): RangeFilters {
  if (!budget) return EMPTY_RANGES;
  const min = eokToManwon(budget.minEok);
  const max = eokToManwon(budget.maxEok);
  if (min == null && max == null) return EMPTY_RANGES;
  return { ...EMPTY_RANGES, price: [min, max] };
}

/**
 * 값이 선택 범위 안인가.
 *
 * 값을 모르는 단지(null)는 **제외**한다. 슬라이더를 "2010년 이후"로 좁혔는데
 * 준공연도를 모르는 단지가 결과에 남아 있으면, 사용자는 그걸 조건을 만족한
 * 단지로 읽는다. 우리는 그걸 확인한 적이 없다. 다만 축 자체에 손을 안 댔으면
 * (양끝 모두 null) 아무것도 거르지 않는다 — 그때는 모르는 값도 그대로 둔다.
 */
function withinSel(value: number | null, sel: RangeSel): boolean {
  const [min, max] = sel;
  if (min === null && max === null) return true;
  if (value === null || !Number.isFinite(value)) return false;
  if (min !== null && value < min) return false;
  if (max !== null && value > max) return false;
  return true;
}

/** 만원 → "12억" / "8.0억" / "8,200만"
 *  [967 · 31] 본체는 lib/format/krw.ts "listing"(구분 없음). 빈값 방어가 없던 함수라 empty:false 로 기존 출력 유지 */
function manwonShort(manwon: number): string {
  return formatKrwManwon(manwon, { style: "listing", groupEok: false, empty: false });
}

/* ===== 매물 레이어 (/api/map/listings) — 유저 등록 매물을 지도 마커로 ===== */

interface MapListingItem {
  id: string;
  lat: number;
  lng: number;
  priceLabel: string;
  listingType: "sale" | "jeonse" | "monthly";
  boosted: boolean;
  propertyKind?: string | null;
  rooms?: number | null;
  bathrooms?: number | null;
  parkingSpaces?: number | null;
}

/** listing_type → 한글 라벨 (서버 모듈 import 없이 클라이언트 로컬) */
const LISTING_TYPE_LABEL_MAP: Record<MapListingItem["listingType"], string> = {
  sale: "매매",
  jeonse: "전세",
  monthly: "월세",
};

/** 매물 마커 전용 색 — 회색 단지 시세 마커와 시각적으로 구분 */
const LISTING_MARKER_COLOR = "#1b4b91";
/** 전세(평균 보증금) 마커 색 — 매매 평단가 색상 티어와 구분되는 단일 색 */
const JEONSE_MARKER_COLOR = "#177a4a";
/** [1053] 마커에 평당가 말고 다른 값(거래 수 · 준공 · 세대수 · 주차)을 적을 때의 중립 색 — 가격 색 단계와 섞이지 않게 */
const METRIC_MARKER_COLOR = "#475569";
/** 매물 bounds fetch 디바운스(ms) */
const LISTING_FETCH_DEBOUNCE_MS = 350;

/* 지도 편의 레이어(지하철/학교/마트 POI)는 사실 우선 원칙에 따라 제거했다.
   lib/listings/poi.ts 가 구 중심 좌표를 시드로 역·학교·마트를 지어내고 있었다.
   실존 노선명(2·3·5·7·9호선·신분당선·GTX-A)과 실존 체인(이마트·홈플러스·
   롯데마트·코스트코·하나로마트)을 붙인 마커를 지도 위 임의 좌표에 찍었고,
   nearestSubway() 는 그 가짜 좌표로 "도보 N분"까지 계산했다. 실재하지 않는
   역·마트를 보고 임장 동선을 짜게 되는 종류의 오류라 레이어째 걷어냈다.
   실제 교통·학군·상권 소스(서울열린데이터광장 등)가 연결되면 다시 세운다. */

/* ===== 출퇴근 필터 (#10) — 회사 위치 기준 예상 소요시간 ===== */
const COMMUTE_OPTIONS: { key: string; label: string; max: number | null }[] = [
  { key: "off", label: "전체", max: null },
  { key: "30", label: "30분 이내", max: 30 },
  { key: "45", label: "45분 이내", max: 45 },
  { key: "60", label: "60분 이내", max: 60 },
];
/** 출퇴근 추정 요청 단지 수 상한(서버와 별개의 클라 가드) */
const COMMUTE_MAX_POINTS = 60;

interface CommuteResponse {
  office: { lat: number; lng: number } | null;
  basis: "directions" | "haversine";
  results: { id: string; minutes: number }[];
  note?: string;
  error?: string;
}

/** 두 좌표 간 거리(m) — 하버사인. C3 반경 필터용. */
function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** C3 반경 프리셋(m) */
const RADIUS_PRESETS = [300, 500, 1000, 2000, 3000] as const;

/* [967 · 22] URL 이 목적지를 말하는 파라미터 — 하나라도 있으면 자동 현재위치 이동을
   하지 않는다. 서버(app/map/page.tsx)가 읽는 키 + 클라이언트가 마운트 후 푸는 ?q=,
   idle 때 써 두는 ?lat&lng&z, 웰컴 핸드오프 ?from= 까지. */
const URL_FOCUS_PARAMS = [
  "region",
  "district",
  "q",
  "complexId",
  "noteId",
  "apt",
  "lat",
  "lng",
  "z",
  "from",
] as const;

/** 거리 표기 — 1km 미만은 m, 그 이상은 소수 둘째 자리 km. */
function formatDistanceM(m: number): string {
  if (!Number.isFinite(m) || m < 0) return "—";
  if (m < 1000) return `${Math.round(m).toLocaleString("ko-KR")}m`;
  return `${(m / 1000).toFixed(2)}km`;
}

export function MapClient({
  danji,
  regionLabel,
  regionMarkers,
  danjiLoadFailed = false,
  regionMarkersLoadFailed = false,
  initialFocus = null,
  initialLevel = null,
  initialComplexFocus = null,
  initialBudget = null,
  initialListingType = null,
  ncpKeyId = null,
  initialMyNotes = false,
}: MapClientProps) {
  /* 좌표 단독 공유 URL 은 name 이 "" 다 — 라벨은 기본값으로 폴백(|| 가 의도) */
  const focusedRegion = initialFocus?.name || null;
  const hasEntryFocus = Boolean(initialFocus || initialComplexFocus);
  /* [1027] 첫 화면 축척 — 목적지가 없으면 홈 화면(서울시청 · level 10). 예전엔 단지 목록만 있으면
     단지 줌이었고 중심은 그 목록 좌표의 평균이라, 전국 인기 단지 30곳의 평균인 충북 진천 산속이
     단지 줌으로 열렸다(운영 실측 — lib/map/home-view.ts). 홈 화면의 탭은 "시·군·구" — 그 축척에서 지도가
     그리는 것이 구 평균 버블이다(탭은 표시만이 아니라 무엇을 그릴지도 정한다). */
  const [level, setLevel] = useState<number>(() =>
    initialMapLevel({ initialLevel, hasEntryFocus, focusLevel: LEVEL_BY_ZOOM.danji }),
  );
  /* [1213 간결] 표시 단계 = 축척(탭 없음). 공유 URL ?z · 홈 화면 · 목적지 진입 모두 level 하나에서 나온다 */
  const zoom: Zoom = zoomForLevel(level);
  const [panelOpen, setPanelOpen] = useState(true);
  /* 모바일 지도↔목록 전환 — 데스크탑은 좌측 목록 패널이 항상 있지만 모바일은
     지도뿐이었다. 저사양 기기·지도 로드 실패 시 대안이 없고, 목록으로 훑고
     싶은 사용자도 있다. "list"면 지도 위에 전체 화면 목록을 덮는다. */
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  /* [970 · B-37] 지도 SDK 폴백(로드 실패·키 없음) 상태 — 폴백 화면 위에 ± 줌 버튼이 남아
     있었다(누르면 level 만 바뀌고 아무것도 안 움직인다). NaverMap 이 error 를 확정하는
     순간 한 번 알려 준다(onFallbackChange). */
  const [mapFallback, setMapFallback] = useState(false);
  /* [1215] 지도 SDK 를 못 불러오면(실패 · 10초 지연 워치독 — NaverMap onFallbackChange) 빈 남색 화면 대신 목록으로 넘긴다.
     폰 = 목록 뷰, md+ = 왼쪽 인기 단지 패널을 편다. 실패로 바뀔 때 한 번만 — 그 뒤 "지도 보기"를 누르면 그대로 둔다. */
  useEffect(() => {
    if (!mapFallback) return;
    setMobileView("list");
    setPanelOpen(true);
  }, [mapFallback]);
  /* [1218 · 34] 폰 "지도 / 목록" 기억(nz_map_view) — 마운트 뒤 한 번 복원(하이드레이션 일치). 주소가 목적지를 말하면
     (단지 · 노트 · 지역 · 검색어 — lib/map/mobile-view-pref) 저장값을 쓰지 않는다. 저장은 아래 토글 단추를 누른 손만 —
     목록 카드를 눌러 지도로 돌아가는 것은 "고른 보기"가 아니다. */
  useEffect(() => {
    if (hasEntryFocus) return;
    let search = "";
    try {
      search = window.location.search;
    } catch {
      search = "";
    }
    const saved = readStoredMobileView(search, safeLocalStorage());
    if (saved) setMobileView(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [center, setCenter] = useState(() => {
    // ?region= 으로 지목된 지역이 있으면 그 좌표가 최우선이다.
    if (initialFocus) return { lat: initialFocus.lat, lng: initialFocus.lng };
    if (
      initialComplexFocus?.lat != null &&
      initialComplexFocus?.lng != null &&
      Number.isFinite(initialComplexFocus.lat) &&
      Number.isFinite(initialComplexFocus.lng)
    ) {
      return { lat: initialComplexFocus.lat, lng: initialComplexFocus.lng };
    }
    const focusDanji = initialComplexFocus
      ? danji.find((d) => d.id === initialComplexFocus.id)
      : null;
    if (focusDanji) return { lat: focusDanji.lat, lng: focusDanji.lng };
    /* [1027] 목적지 없는 진입 — 단지 목록 좌표의 평균을 쓰지 않는다(전국 목록의 평균은 아무 데도 아니다) */
    return { lat: MAP_HOME_VIEW.lat, lng: MAP_HOME_VIEW.lng };
  });

  /* ===== 지도 진입 시 현재 위치로 맞추기 =====
     예전에는 늘 단지 좌표 평균(사실상 수도권 어딘가)에서 시작했다. 처음 들어온
     사람은 자기 동네를 직접 찾아 들어가야 했다.

     네 가지를 지킨다.
       · ?region=·complexId·noteId 로 지목된 목적지가 있으면 그쪽이 우선이다.
         [967 · 22] 서버가 못 푼 ?q=(단지명), 공유·뒤로가기의 ?lat&lng&z(idle 때
         써 두는 "마지막 화면" — 이 지도는 localStorage 가 아니라 URL 에 마지막
         화면을 남긴다), /welcome 핸드오프(?from=welcome)도 목적지다.
       · [967 · 22] **권한이 이미 허용된 경우에만** 움직인다. 예전에는 들어오자마자
         getCurrentPosition 을 불러 첫 방문자에게 위치 권한 창부터 띄웠다 — 아래
         NaverMap 의 "내 위치" 버튼 주석("자동 요청 없음")과도 어긋나던 동작이다.
         permissions.query 가 prompt/denied 를 돌려주거나 API 자체가 없으면
         (구형 Safari) 아무것도 하지 않는다. 권한 창은 버튼을 누른 손에만 뜬다.
       · 한 번만 시도한다. 지도를 옮긴 뒤 다시 끌려가면 안 된다.
       · 국내 대략 범위 밖 좌표는 버린다. VPN·기기 오차로 태평양 한복판을 잡으면
         단지가 하나도 없는 빈 지도가 되어 "고장" 처럼 보인다.
     거부하거나 실패하면 조용히 기존 시작 위치를 쓴다. 이동 자체는 NaverMap 의
     "내 위치" 버튼과 같은 결과(center·level props)로 간다 — 버튼 내부 함수는
     컴포넌트 밖으로 노출돼 있지 않아 같은 props 경로를 쓴다. */
  const [geoApplied, setGeoApplied] = useState(false);
  const geoTriedRef = useRef(false);
  useEffect(() => {
    if (hasEntryFocus) return;
    if (geoTriedRef.current) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    geoTriedRef.current = true;
    try {
      const sp = new URLSearchParams(window.location.search);
      if (URL_FOCUS_PARAMS.some((k) => sp.has(k))) return;
    } catch {
      /* URL 파싱 실패 — 목적지가 없다고 보고 진행 */
    }
    const perms = navigator.permissions;
    if (!perms || typeof perms.query !== "function") return;
    perms
      .query({ name: "geolocation" })
      .then((status) => {
        if (status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
            if (latitude < 32.5 || latitude > 39.5 || longitude < 124 || longitude > 132.5) return;
            setCenter({ lat: latitude, lng: longitude });
            setLevel(LEVEL_BY_ZOOM.danji);
            setGeoApplied(true);
          },
          () => undefined,
          { enableHighAccuracy: false, timeout: 8_000, maximumAge: 300_000 },
        );
      })
      .catch(() => undefined);
  }, [hasEntryFocus]);

  // 위치로 맞췄다는 안내는 잠깐만 — 지도 위에 계속 떠 있을 이유가 없다.
  useEffect(() => {
    if (!geoApplied) return;
    const t = setTimeout(() => setGeoApplied(false), 4_000);
    return () => clearTimeout(t);
  }, [geoApplied]);

  /* ===== 검색 선택 · 단지 정보 패널 (item1·item2) =====
     infoComplex: 목록 밖 단지(검색/포인트)용 정보 패널 대상.
     searchMarker: 목록 밖 단지를 지도에 하이라이트하기 위한 임시 마커. */
  const [infoComplex, setInfoComplex] = useState<{ id: string; name: string } | null>(
    () =>
      initialComplexFocus
        ? { id: initialComplexFocus.id, name: initialComplexFocus.name }
        : null,
  );
  const [searchMarker, setSearchMarker] = useState<
    { id: string; name: string; lat: number; lng: number } | null
  >(() => {
    if (!initialComplexFocus) return null;
    if (
      initialComplexFocus.lat != null &&
      initialComplexFocus.lng != null &&
      Number.isFinite(initialComplexFocus.lat) &&
      Number.isFinite(initialComplexFocus.lng)
    ) {
      return {
        id: initialComplexFocus.id,
        name: initialComplexFocus.name,
        lat: initialComplexFocus.lat,
        lng: initialComplexFocus.lng,
      };
    }
    const d = danji.find((x) => x.id === initialComplexFocus.id);
    return d
      ? { id: d.id, name: d.name, lat: d.lat, lng: d.lng }
      : null;
  });
  const [focusNoteId] = useState<string | null>(
    () => initialComplexFocus?.noteId ?? null,
  );
  /* [1219 · 34] 지도 검색으로 고른 단지 — 시트를 닫아도 다른 단지를 고를 때까지 핀을 강조한다(lib/map/search-pick) */
  const [searchPick, setSearchPick] = useState<SearchPick | null>(null);
  useEffect(() => {
    setSearchPick((prev) => keepPickFor(prev, infoComplex?.id ?? null));
  }, [infoComplex?.id]);
  const complexFocusAppliedRef = useRef(false);

  /* 노트→지도: 단지 패널·줌을 한 번만 맞춘다 (ComplexInfoPanel onLoaded 가 좌표를 보강) */
  useEffect(() => {
    if (!initialComplexFocus || complexFocusAppliedRef.current) return;
    complexFocusAppliedRef.current = true;
    setLevel(LEVEL_BY_ZOOM.danji);
    setInfoComplex({
      id: initialComplexFocus.id,
      name: initialComplexFocus.name,
    });
    const d = danji.find((x) => x.id === initialComplexFocus.id);
    if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) {
      setSearchMarker({ id: d.id, name: d.name, lat: d.lat, lng: d.lng });
      setCenter({ lat: d.lat, lng: d.lng });
    } else if (
      initialComplexFocus.lat != null &&
      initialComplexFocus.lng != null &&
      Number.isFinite(initialComplexFocus.lat) &&
      Number.isFinite(initialComplexFocus.lng)
    ) {
      setSearchMarker({
        id: initialComplexFocus.id,
        name: initialComplexFocus.name,
        lat: initialComplexFocus.lat,
        lng: initialComplexFocus.lng,
      });
      setCenter({
        lat: initialComplexFocus.lat,
        lng: initialComplexFocus.lng,
      });
    }
    void fetch("/api/map/focus-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        complexId: initialComplexFocus.id,
        noteId: initialComplexFocus.noteId ?? null,
      }),
    }).catch(() => undefined);
  }, [initialComplexFocus, danji]);

  /* ===== 매물 레이어 상태 — 토글 ON일 때만 현재 뷰포트 매물을 마커로 ===== */
  const [showListings, setShowListings] = useState(
    () =>
      initialListingType === "sale" ||
      initialListingType === "jeonse" ||
      initialListingType === "monthly",
  );
  const [listingFetchStatus, setListingFetchStatus] = useState<
    "idle" | "ok" | "error"
  >("idle");
  /* ===== C3 반경 그리기 =====
     예전에는 중심이 늘 "지도 중심"이었다. 그래서 어떤 단지 주변 500m를 보려면
     그 단지가 화면 정중앙에 오도록 지도를 밀어야 했고, 필터를 만지는 동안 지도가
     계속 움직여 원도 같이 따라다녔다. 이제 지도를 클릭한 지점이 중심이 된다.
     radiusCenter 가 null 이면 아직 안 찍은 것 — 그때만 지도 중심으로 대신한다. */
  const [radiusMode, setRadiusMode] = useState(false);
  const [radiusM, setRadiusM] = useState<number>(1000);
  const [radiusCenter, setRadiusCenter] = useState<{ lat: number; lng: number } | null>(null);

  /* ===== 거리 재기 =====
     지점을 차례로 찍으면 직선으로 잇고 구간·누적 거리를 보여 준다.
     드래그·선택 삭제·수정, 차량/도보 점선 경로까지 지원. */
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<{ lat: number; lng: number }[]>([]);
  const [selectedMeasureIdx, setSelectedMeasureIdx] = useState<number | null>(null);
  /** 수정 모드 — 다음 지도 클릭이 선택 지점을 이동 */
  const [measureRelocate, setMeasureRelocate] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeResult, setRouteResult] = useState<{
    straightM: number;
    driving: {
      distanceM: number;
      durationMin: number;
      path: { lat: number; lng: number }[];
      basis: string;
    } | null;
    walking: {
      distanceM: number;
      durationMin: number;
      path: { lat: number; lng: number }[];
      basis: string;
    } | null;
  } | null>(null);
  const [showDrivingRoute, setShowDrivingRoute] = useState(true);
  const [showWalkingRoute, setShowWalkingRoute] = useState(true);
  const [listingItems, setListingItems] = useState<MapListingItem[]>([]);

  /* ===== 가격대·면적대·준공연도 필터 상태 (확대 · item3) =====
     세대수·유형은 실데이터 소스가 없어 필터에서 제외 — 패널에 "데이터 준비 중"으로 표시 */
  /** 거래유형(매물 레이어) — /api/map/listings?type= 로 서버 재조회 */
  const [listingTradeKey, setListingTradeKey] = useState(() =>
    tradeKeyFromEntry(initialListingType, initialBudget),
  );
  /** 매물 상세 필터 — 유형·방·화장실·주차 (등록 매물 기준) */
  const [propertyKindKey, setPropertyKindKey] = useState("all");
  /** API가 상세 컬럼 폴백이면 false — 칩은 유지하되 안내 문구로 정직하게 */
  const [detailFiltersSupported, setDetailFiltersSupported] = useState(true);
  const [roomsKey, setRoomsKey] = useState("all");
  const [bathroomsKey, setBathroomsKey] = useState("all");
  const [parkingKey, setParkingKey] = useState("all");
  /* URL로 type/가격이 온 경우만 필터 패널을 연다 — 로그인 preferences 조용 프리필은 패널을 강제하지 않음 */
  const [filtersExpanded, setFiltersExpanded] = useState(() =>
    Boolean(initialListingType),
  );

  /* 하단 카테고리 바가 실제로 차지하는 높이를 재서 --nz-map-nav-h 로 내보낸다.
     예전에는 예약 레인이 "51px 이겠지"라는 손으로 적은 숫자였고, 폰트가 바뀌거나
     글자가 한 줄 늘어나는 순간(768폭에서 실제로 71px 이었다) 그 숫자만 조용히
     틀려서 좌우 범례가 전부 바에 깔렸다. 낡은 실측치는 낡은 코드보다 위험하다 —
     그러니 짐작하지 말고 매번 잰다. */
  const mapNavRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = mapNavRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const publish = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty("--nz-map-nav-h", `${h}px`);
    };
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => {
      ro.disconnect();
      /* 지도를 떠나면 값을 지운다 — 다른 화면이 이 토큰을 참조하게 되면
         지도에만 있는 바의 높이가 남의 레이아웃을 흔든다. */
      document.documentElement.style.removeProperty("--nz-map-nav-h");
    };
  }, []);

  /* 상세 필터 — 뷰포트 분포(막대그래프)와 선택 범위 */
  const [facets, setFacets] = useState<MapFacets | null>(null);
  /* [1053] 분포를 한 번도 못 받았을 때 "불러오는 중…"에 머물지 않고 실패라고 말한다 */
  const [facetsFailed, setFacetsFailed] = useState(false);
  const [ranges, setRanges] = useState<RangeFilters>(() => rangesFromBudget(initialBudget));
  /* 뷰포트 단지 점(포인트 모드) — [1053] 단지 조건이 목록(filteredDanji)에도 걸리도록 위로 옮겼다(선언 순서) */
  const [extraPoints, setExtraPoints] = useState<ClusterPointItem[]>([]);
  /* [1053 · 지도 상세 필터 2] 단지 조건(난방 · 세대당 주차 · 동 수 · 6개월 매매 · 승강기 · 시공사 · 평당가)과
     마커에 적을 값. 이 기기에만 저장(CX_STORAGE_KEY) — 주소에는 싣지 않는다. */
  const [cx, setCx] = useState<ComplexExtraFilters>(EMPTY_CX);
  const [markerMetric, setMarkerMetric] = useState<MarkerMetric>("pyeong");
  const cxOn = cxActive(cx);
  const cxLoaded = useRef(false);
  useEffect(() => {
    if (!cxLoaded.current) {
      cxLoaded.current = true;
      try {
        const raw = JSON.parse(window.localStorage.getItem(CX_STORAGE_KEY) ?? "null") as { cx?: unknown; metric?: unknown } | null;
        if (raw) {
          setCx(parseCx(raw.cx));
          setMarkerMetric(parseMetric(raw.metric));
        }
      } catch {
        /* 저장값을 못 읽으면 기본 */
      }
      return;
    }
    try {
      window.localStorage.setItem(CX_STORAGE_KEY, JSON.stringify({ cx, metric: markerMetric }));
    } catch {
      /* 프라이빗 모드 등 — 저장 없이 */
    }
  }, [cx, markerMetric]);
  const pointById = useMemo(() => new Map(extraPoints.map((p) => [p.id, p])), [extraPoints]);
  /* 칩 옆 수 · 평당가 막대 — 지금 화면에 찍힌 단지(거래 많은 순 최대 300곳) 기준 */
  const cxc = useMemo(() => cxCounts(extraPoints), [extraPoints]);
  const pyeongFacet = useMemo(() => pyeongHistogram(extraPoints), [extraPoints]);
  const facetsAbortRef = useRef<AbortController | null>(null);
  /* [1053] 분포는 필터 패널 안에서만 쓰인다 — 닫혀 있는 동안 지도 idle 마다 조회하던 것을
     멈추고(디바운스 타이머 + "낡음" 표시), 패널을 여는 순간 마지막 뷰포트로 한 번 받는다. */
  const facetsTimerRef = useRef<number | null>(null);
  const facetsStaleRef = useRef(true);
  const filtersExpandedRef = useRef(filtersExpanded);
  filtersExpandedRef.current = filtersExpanded;
  /* 최신 범위를 콜백 재생성 없이 참조 — 지도 idle 때마다 콜백을 다시 만들면
     디바운스 타이머가 매번 초기화돼 조회가 밀린다. */
  const rangesRef = useRef(ranges);
  rangesRef.current = ranges;

  const rangeActive =
    ranges.price[0] !== null || ranges.price[1] !== null ||
    ranges.area[0] !== null || ranges.area[1] !== null ||
    ranges.year[0] !== null || ranges.year[1] !== null ||
    ranges.households[0] !== null || ranges.households[1] !== null;
  /** 실거래 거래유형 토글 — 매매(trade) / 전세(rent, 평균 보증금). /api/map/clusters?type= */
  const [txType, setTxType] = useState<"trade" | "rent">(() =>
    tradeKeyFromEntry(initialListingType, initialBudget) === "jeonse" ? "rent" : "trade",
  );
  /** 모바일 접이식 범례 (item7) — 기본 접힘 */
  /* [1193] 데스크톱 범례 — 좌하단 둘 · 우하단 둘(넷)을 한 장으로 접는다. 소유자(2026-11-16): "지도에 띄워 있는 창이 너무 많아 보여" */
  const [deskLegendOpen, setDeskLegendOpen] = useState(false);

  /* ===== [968 · 24] 모바일 지도 크롬 접기 =====
     640px 폰에서 헤더+검색+줌 탭+필터 칩(≈210px)과 하단 목록 토글·범례·매물 등록이
     지도 가시 영역을 절반 이하로 만들었다. 손으로 끌기 시작하면 검색·필터·줌 탭을
     칩 한 줄(검색·필터 N·레이어 N)로 접고 하단 버튼을 가렸다가, 멈춘 뒤 1.2초
     또는 탭에 다시 편다. 전이 규칙은 lib/map/chrome-state.ts(순수 함수·단위테스트).
     접힌 동안에도 컨트롤은 DOM 에 남는다(inert) — 없애는 게 아니라 잠깐 비키는 것. */
  const [chromeState, setChromeState] = useState<MapChromeState>("expanded");
  const chromeStateRef = useRef<MapChromeState>("expanded");
  chromeStateRef.current = chromeState;
  const chromeNarrowRef = useRef(false);
  const chromeRestoreTimerRef = useRef<number | null>(null);
  const chromeLockRef = useRef({ filtersExpanded, mobileView });
  chromeLockRef.current = { filtersExpanded, mobileView };
  const dispatchChrome = useCallback((evt: MapChromeEvent) => {
    if (chromeRestoreTimerRef.current !== null) {
      window.clearTimeout(chromeRestoreTimerRef.current);
      chromeRestoreTimerRef.current = null;
    }
    /* 입력 중(검색창 포커스)에 접으면 blur → 키보드가 닫힌다. 필터 패널·목록 뷰가
       열려 있을 때도 접지 않는다 — 그 화면들은 크롬이 곧 내용이다. */
    const ae = typeof document !== "undefined" ? document.activeElement : null;
    const typing = ae instanceof HTMLInputElement || ae instanceof HTMLTextAreaElement;
    const ctx = {
      narrow: chromeNarrowRef.current,
      locked:
        typing || chromeLockRef.current.filtersExpanded || chromeLockRef.current.mobileView === "list",
    };
    const next = nextChromeState(evt, chromeStateRef.current, ctx);
    if (next !== chromeStateRef.current) {
      /* ref 를 즉시 맞춘다 — 리렌더 전에 다음 이벤트(dragstart 직후 idle)가 와도
         낡은 상태로 판정하지 않게 */
      chromeStateRef.current = next;
      setChromeState(next);
    }
    if (shouldScheduleRestore(evt, next)) {
      chromeRestoreTimerRef.current = window.setTimeout(() => {
        chromeRestoreTimerRef.current = null;
        dispatchChrome("idle-timeout");
      }, CHROME_RESTORE_DELAY_MS);
    }
  }, []);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(CHROME_COMPACT_MEDIA);
    const sync = () => {
      chromeNarrowRef.current = mq.matches;
      if (!mq.matches) dispatchChrome("widen");
    };
    sync();
    mq.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      if (chromeRestoreTimerRef.current !== null) window.clearTimeout(chromeRestoreTimerRef.current);
    };
  }, [dispatchChrome]);
  const chromeCompact = chromeState === "compact";
  /* 접기/펴기 전환 — 투명 + 살짝 위로. 감속 모션 설정이면 전환 없이 즉시(motion-safe:).
     접힌 요소는 inert 로 포커스·탭·접근성 트리에서도 빠진다(보이지 않는데 눌리는 일 방지). */
  /* Tailwind v4 의 translate-* 는 transform 이 아니라 `translate` 속성이다 — 전환 대상도 그것. */
  const chromeFoldClass = `motion-safe:transition-[opacity,translate] motion-safe:duration-200 ${
    chromeCompact ? "-translate-y-2 opacity-0" : ""
  }`;
  /* 하단 요소는 아래로 비킨다 */
  const chromeFoldDownClass = `motion-safe:transition-[opacity,translate] motion-safe:duration-200 ${
    chromeCompact ? "translate-y-2 opacity-0" : ""
  }`;

  /* ===== C1 시세 색상 오버레이 =====
     한때 있던 히트맵(#A2)은 구 단위 평균이 하드코딩 목업이라 사실 우선 원칙에 따라 걷어냈다.
     그 자리를 국토교통부 실거래(매매) 평단가로 다시 채운 것이 이 오버레이다.
     색은 lib/map/price-tiers.ts 의 전국 공통 절대 구간을 따르고, 거래가 없는 칸은
     색 대신 회색 + "데이터 없음"으로 남긴다. 끄면 예전처럼 개수만 보인다. */
  const [showPriceOverlay, setShowPriceOverlay] = useState(true);

  /* ===== 정비사업 레이어 — 재개발·재건축 사업장 (공개 자료). 토글 ON 시 1회 로드 ===== */
  /* [1182] 기본 켬 — 소유자(2026-11-15): "기본적으로 정비사업 레이어가 덮어져서 같이 보이도록". 끈 사람은 주소(noredev) · 저장값(redevV 2)으로 기억 */
  const [showRedevelopment, setShowRedevelopment] = useState(true);
  /* [1027] 정비사업 걸러 보기 — 사업종류 묶음(민간·공공·소규모·기타) · 진행단계 7 · 이름표 값.
     빈 집합 = 그 축은 걸지 않음. 뷰포트로 받아 온 목록(redevItems)에서만 거른다 — 새 조회 없음. */
  const [redevGroups, setRedevGroups] = useState<Set<ProjectGroupKey>>(() => new Set());
  const [redevStages, setRedevStages] = useState<Set<StageKey>>(() => new Set());
  const [redevLabelMode, setRedevLabelMode] = useState<RedevLabelMode>("both");
  /* [1157] 마커 색 기준 — 사업종류(기본) · 진행단계 */
  const [redevColorMode, setRedevColorMode] = useState<RedevColorMode>("type");
  /* [1161] 정비구역 경계 도형 — 정비사업 레이어를 처음 켤 때 한 번 받는다(약 0.3MB · 못 받으면 점만 보인다) */
  const [zoneShapes, setZoneShapes] = useState<ZoneShape[] | null>(null);
  /* [1166] 구역 경계 켜고 끄기 · 경계가 있는 구역만 보기 */
  const [showZoneShapes, setShowZoneShapes] = useState(true);
  const [onlyWithShape, setOnlyWithShape] = useState(false);

  /* ===== [1027] 바탕 지도 — 일반/위성 + 지적편집도. NaverMap 이 이미 받던 props(mapType ·
     nativeLayers.cadastral)인데 /map 만 넘기지 않았다. 지적편집도는 일반·위성 어느 쪽 위에도 얹힌다. */
  /* [1204] 일반 · 위성 · 겹쳐보기(위성 + 지명 — 예전 "위성") · 지형 */
  const [baseMap, setBaseMap] = useState<NaverBaseMap>("normal");
  const [showCadastral, setShowCadastral] = useState(false);

  /* ===== [#74] 입주 예정 레이어 — 자동 수집 입주물량(좌표 캐시분) ===== */
  const [showSupply, setShowSupply] = useState(false);
  const [supplyItems, setSupplyItems] = useState<
    Array<{
      lat: number;
      lng: number;
      name: string;
      region: string;
      moveInYm: string;
      households: number | null;
    }>
  >([]);
  const [supplyFailed, setSupplyFailed] = useState(false);
  /* 좌표가 아직 준비되지 않아 지도에 못 올린 단지 수 — 숨기지 않고 말한다 */
  const [supplyUncoordinated, setSupplyUncoordinated] = useState(0);

  /* ===== [#130] 내 노트 레이어 — 로그인 사용자의 임장 기록 (본인 전용) ===== */
  const [showMyNotes, setShowMyNotes] = useState(initialMyNotes);
  const [myNotes, setMyNotes] = useState<
    Array<{ id: string; lat: number; lng: number; title: string; visitDate: string | null; avgScore: number | null }>
  >([]);
  const [myNotesState, setMyNotesState] = useState<"idle" | "unauth" | "failed">("idle");
  /* [995 · S6] 응답이 온 뒤에만 "0건" 을 말한다(불러오는 중에 "없어요" 가 번쩍이던 것) —
     그리고 기본값으로 켜진 경우엔 0건 안내를 아예 내지 않는다. 손으로 켠 사람에게만 답한다. */
  const [myNotesLoaded, setMyNotesLoaded] = useState(false);
  const myNotesManualRef = useRef(false);
  /* [1218 · 37] 내 노트 레이어를 손으로 고른 적이 있는지(이번 방문 · 저장값) — 고른 적이 없으면 저장하지도 복원하지도 않는다.
     예전엔 늘 저장해서, 손님일 때 써 둔 myNotes:false 가 로그인 뒤 기본값(노트 있으면 켬)을 영영 덮었다. */
  const myNotesChosenRef = useRef(false);

  /* ===== [1023 · 지도] 관심 단지 레이어 — /api/me/watchlist(기존 읽기 API) 목록에 지도가 이미 가진
     좌표(SSR 시드·뷰포트 인기·클러스터 포인트)를 붙인다. 게스트(401)·실패·0건은 내 노트와 같은 규칙. */
  const [showWatchlist, setShowWatchlist] = useState(false);
  const [watchItems, setWatchItems] = useState<Array<{ complexId: string; complexName: string }>>([]);
  const [watchState, setWatchState] = useState<"idle" | "unauth" | "failed">("idle");
  const [watchLoaded, setWatchLoaded] = useState(false);
  const watchManualRef = useRef(false);

  /* [1023 · 지도] 레이어 실패 고지의 "다시 시도" — 키별 횟수를 올리면 해당 레이어 effect 가 다시 돈다
     (각 fetch 는 effect 안의 함수라 밖에서 부를 수 없다 · 호출 순서는 그대로). */
  const [layerRetry, setLayerRetry] = useState<Record<string, number>>({});
  const retryLayer = useCallback(
    (key: string) => setLayerRetry((m) => ({ ...m, [key]: (m[key] ?? 0) + 1 })),
    [],
  );

  /* ===== [#136] 월세 전환 레이어 — 지역별 월세 비중(신고 3개월) ===== */
  const [showRentShare, setShowRentShare] = useState(false);
  const [rentShareItems, setRentShareItems] = useState<
    Array<{ id: string; name: string; lat: number; lng: number; wolseShare: number; monthlyMedianKrw: number | null; sample: number }>
  >([]);
  const [rentShareFailed, setRentShareFailed] = useState(false);

  /* ===== [940] 구 버블 지표 전환 — 이미 실려 오는 실데이터(평균가·㎡당·전세가율·
     시장온도) 중 무엇을 버블 숫자로 띄울지. 값이 없는 구는 그 지표에서 숨기지 않고
     "—" 로 띄운다(없다는 사실도 정보다). */
  const [regionMetric, setRegionMetric] = useState<"avg" | "perM2" | "jeonse" | "temp">("avg");

  /* ===== [943 · #96] 학교·지하철 POI 레이어 — 공공데이터 표준데이터 2종.
     활용신청 승인 전엔 표가 비어 있다 — ready 플래그로 "준비 중"과 "이 지역에
     없음"을 구분해 말한다(빈 지도를 없다고 단정하지 않는다). */
  const [showSchools, setShowSchools] = useState(false);
  const [showStations, setShowStations] = useState(false);
  const [poiData, setPoiData] = useState<{
    schools: Array<{ name: string; category: string | null; lat: number; lng: number }>;
    stations: Array<{ name: string; line: string | null; lat: number; lng: number }>;
    schoolsReady: boolean;
    stationsReady: boolean;
    tooWide: boolean;
  } | null>(null);
  const [poiFailed, setPoiFailed] = useState(false);

  /* ===== [지도확장 2차 · 937] 공매 배지 레이어 — 온비드 진행 물건 구 단위 집계.
     물건에 좌표가 없어(주소 텍스트뿐) 개별 핀은 허위 위치가 된다 — 구 중심에
     "공매 N건" 배지만 올리고 상세는 /auctions?gu= 로 넘긴다. */
  const [showAuctions, setShowAuctions] = useState(false);
  const [auctionItems, setAuctionItems] = useState<
    Array<{
      id: string;
      name: string;
      lat: number;
      lng: number;
      count: number;
      minBidKrw: number | null;
      /** [940] 마감 임박 상위 3건 미리보기 */
      top?: Array<{ name: string; minBidKrw: number | null; endYmd: string | null }>;
    }>
  >([]);
  const [auctionsFailed, setAuctionsFailed] = useState(false);
  const [auctionsLoaded, setAuctionsLoaded] = useState(false);
  const [auctionsUncharted, setAuctionsUncharted] = useState(0);
  /* 새 레이어 발견성 — 한 번도 눌러 본 적 없으면 칩에 펄스 점을 단다.
     SSR 하이드레이션 일치를 위해 mount 후에만 계산(localStorage). */
  const [auctionChipIsNew, setAuctionChipIsNew] = useState(false);
  useEffect(() => {
    try {
      if (!window.localStorage.getItem("nz_seen_auction_layer")) setAuctionChipIsNew(true);
    } catch {
      /* 프라이빗 모드 — 점 없이 진행 */
    }
  }, []);

  /* 레이어·거래유형 선택 유지 — 예전엔 방문마다 전부 초기화됐다(localStorage 사용처가
     코치마크 한 줄뿐이었다). URL 이 명시한 값(?type= → 매물 ON)은 저장값보다 우선.
     초기값 대신 mount effect 로 복원하는 이유: 클라이언트 컴포넌트도 SSR 되므로
     useState 초기화에서 localStorage 를 읽으면 하이드레이션이 어긋난다. */
  const mapPrefsLoaded = useRef(false);
  useEffect(() => {
    if (mapPrefsLoaded.current) return;
    mapPrefsLoaded.current = true;
    /* [1215] 상세 필터(가격 · 면적 · 준공 · 세대수 범위 · 매물 유형 · 방 · 화장실 · 주차)도 다음 방문에 그대로.
       주소에 싣지 않는 값이라 ?layers= 여부와 무관하게 읽는다. 진입값(예산 · ?priceMin 등 initialBudget)이 있으면 범위는 그쪽이 이긴다.
       단지 조건(cx)은 따로 저장(CX_STORAGE_KEY). */
    try {
      const saved = JSON.parse(window.localStorage.getItem("nz_map_prefs") ?? "null") as { filters?: unknown } | null;
      const f = parseSavedFilters(saved?.filters);
      if (f) {
        if (!initialBudget) setRanges(f.ranges);
        setPropertyKindKey(f.propertyKind);
        setRoomsKey(f.rooms);
        setBathroomsKey(f.bathrooms);
        setParkingKey(f.parking);
      }
    } catch {
      /* 저장값을 못 읽으면 기본 필터 */
    }
    /* [940] ?layers= 가 있으면 그 조합이 곧 명시 의도다 — 공유받은 링크가
       내 저장값에 덮이면 "보낸 사람이 보던 지도"가 아니게 된다. URL 이 이기고,
       저장값 복원은 건너뛴다. (?type= 규칙과 같은 원칙) */
    try {
      const sp = new URLSearchParams(window.location.search);
      const layersRaw = sp.get("layers");
      /* [1213 · 지도 합치기] /redevelopment 의 "지도에서 보기" — 정비구역을 켜고 필터 패널(정비사업 칸)을 연다 */
      if (sp.get("filter") === "redev") {
        setShowRedevelopment(true);
        setFiltersExpanded(true);
      }
      if (layersRaw != null) {
        const on = new Set(layersRaw.split(",").map((s) => s.trim()).filter(Boolean));
        setShowPriceOverlay(on.has("price"));
        if (!initialListingType) setShowListings(on.has("listings"));
        /* [1182] 예전 주소(redev 토큰 없음)도 켠다 — 끈 것은 noredev 로 적는다 */
        setShowRedevelopment(!on.has("noredev"));
        setShowSupply(on.has("supply"));
        setShowMyNotes(on.has("mynotes"));
        setShowWatchlist(on.has("watchlist"));
        setShowRentShare(on.has("rentshare"));
        setShowAuctions(on.has("auctions"));
        setShowSchools(on.has("schools"));
        setShowStations(on.has("stations"));
        /* [1027] 지적편집도는 layers 토큰, 위성은 base=sat — 받은 사람이 같은 바탕으로 본다 */
        setShowCadastral(on.has("cadastral"));
        { const b = sp.get("base"); setBaseMap(b === "sat" ? "satellite" : b === "satonly" ? "satelliteOnly" : b === "terrain" ? "terrain" : "normal"); }
        const m = sp.get("metric");
        if (m === "avg" || m === "perM2" || m === "jeonse" || m === "temp") setRegionMetric(m);
        /* [1027] 주소에 싣지 않는 값(정비사업 이름표)은 저장값에서 — 이 화면은 늘 layers= 를 주소에 써 두므로,
           여기서 건너뛰면 새로고침할 때마다 이름표가 "구역명"으로 돌아가고 저장값까지 덮였다. */
        try {
          const saved = JSON.parse(window.localStorage.getItem("nz_map_prefs") ?? "null") as { redevLabel?: unknown } | null;
          if (saved && isRedevLabelMode(saved.redevLabel)) setRedevLabelMode(saved.redevLabel);
        } catch {
          /* 저장값을 못 읽으면 기본 이름표 */
        }
        return;
      }
    } catch {
      /* URL 파싱 실패 — 저장값 복원으로 진행 */
    }
    try {
      const raw = window.localStorage.getItem("nz_map_prefs");
      if (!raw) return;
      const p = JSON.parse(raw) as {
        overlay?: boolean;
        listings?: boolean;
        redev?: boolean;
        supply?: boolean;
        myNotes?: boolean;
        myNotesChosen?: boolean;
        watchlist?: boolean;
        rentShare?: boolean;
        auctions?: boolean;
        schools?: boolean;
        stations?: boolean;
        regionMetric?: string;
        tx?: "trade" | "rent";
        base?: string;
        cadastral?: boolean;
        redevLabel?: string;
        redevV?: number;
      };
      if (typeof p.overlay === "boolean") setShowPriceOverlay(p.overlay);
      // URL 로 매물이 켜진 진입(?type=)은 사용자의 명시 의도 — 저장값이 끄지 않는다
      if (typeof p.listings === "boolean" && !initialListingType) setShowListings(p.listings);
      /* [1182] 기본이 켬으로 바뀌기 전에 저장된 false 는 버린다(redevV 2 부터 읽는다) */
      if (typeof p.redev === "boolean" && p.redevV === 2) setShowRedevelopment(p.redev);
      if (typeof p.supply === "boolean") setShowSupply(p.supply);
      if (typeof p.myNotes === "boolean" && p.myNotesChosen === true) {
        setShowMyNotes(p.myNotes);
        myNotesChosenRef.current = true;
      }
      if (typeof p.watchlist === "boolean") setShowWatchlist(p.watchlist);
      if (typeof p.rentShare === "boolean") setShowRentShare(p.rentShare);
      if (typeof p.auctions === "boolean") setShowAuctions(p.auctions);
      if (typeof p.schools === "boolean") setShowSchools(p.schools);
      if (typeof p.stations === "boolean") setShowStations(p.stations);
      if (p.base === "satellite" || p.base === "normal" || p.base === "satelliteOnly" || p.base === "terrain") setBaseMap(p.base);
      if (typeof p.cadastral === "boolean") setShowCadastral(p.cadastral);
      if (isRedevLabelMode(p.redevLabel)) setRedevLabelMode(p.redevLabel);
      if (
        p.regionMetric === "avg" || p.regionMetric === "perM2" ||
        p.regionMetric === "jeonse" || p.regionMetric === "temp"
      ) {
        setRegionMetric(p.regionMetric);
      }
      if ((p.tx === "trade" || p.tx === "rent") && !initialListingType) setTxType(p.tx);
    } catch {
      /* 손상된 저장값은 무시 */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!mapPrefsLoaded.current) return;
    try {
      window.localStorage.setItem(
        "nz_map_prefs",
        JSON.stringify({
          overlay: showPriceOverlay,
          listings: showListings,
          redev: showRedevelopment,
          redevV: 2,
          supply: showSupply,
          myNotes: myNotesChosenRef.current ? showMyNotes : undefined,
          myNotesChosen: myNotesChosenRef.current || undefined,
          watchlist: showWatchlist,
          rentShare: showRentShare,
          auctions: showAuctions,
          schools: showSchools,
          stations: showStations,
          regionMetric,
          tx: txType,
          base: baseMap,
          cadastral: showCadastral,
          redevLabel: redevLabelMode,
          filters: {
            ranges,
            propertyKind: propertyKindKey,
            rooms: roomsKey,
            bathrooms: bathroomsKey,
            parking: parkingKey,
          },
        }),
      );
    } catch {
      /* 프라이빗 모드 등 — 유지 없이 진행 */
    }
    /* [940] 주소창을 현재 레이어 조합과 동기화 — 브라우저 주소를 그대로 복사해
       보내면 받은 사람이 같은 지도를 본다(공유 버튼 없이 URL 자체가 공유물).
       replaceState 라 히스토리를 오염시키지 않고, q·type 등 기존 파라미터는 남긴다. */
    try {
      const url = new URL(window.location.href);
      const tokens = [
        showPriceOverlay ? "price" : null,
        showListings ? "listings" : null,
        showRedevelopment ? "redev" : "noredev",
        showSupply ? "supply" : null,
        showMyNotes ? "mynotes" : null,
        showWatchlist ? "watchlist" : null,
        showRentShare ? "rentshare" : null,
        showAuctions ? "auctions" : null,
        showSchools ? "schools" : null,
        showStations ? "stations" : null,
        showCadastral ? "cadastral" : null,
      ].filter(Boolean);
      url.searchParams.set("layers", tokens.join(","));
      if (regionMetric !== "avg") url.searchParams.set("metric", regionMetric);
      else url.searchParams.delete("metric");
      if (baseMap === "satellite") url.searchParams.set("base", "sat");
      else if (baseMap === "satelliteOnly") url.searchParams.set("base", "satonly");
      else if (baseMap === "terrain") url.searchParams.set("base", "terrain");
      else url.searchParams.delete("base");
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* 주소창 동기화 실패 — 지도 동작과 무관 */
    }
  }, [showPriceOverlay, showListings, showRedevelopment, showSupply, showMyNotes, showWatchlist, showRentShare, showAuctions, showSchools, showStations, regionMetric, txType, baseMap, showCadastral, redevLabelMode, ranges, propertyKindKey, roomsKey, bathroomsKey, parkingKey]);
  const [redevItems, setRedevItems] = useState<RedevelopmentProject[]>([]);
  /* 조회 실패와 "정말 0건"은 지도에서 똑같이 보인다 — 둘 다 마커가 없다.
     그래서 실패는 따로 들고 있다가 말로 알린다. */
  const [redevFailed, setRedevFailed] = useState(false);
  /* [1027] 한 번이라도 받아 왔는가 — 받기 전의 "0곳"은 없다는 뜻이 아니라 아직 모른다는 뜻이다 */
  const [redevLoaded, setRedevLoaded] = useState(false);
  /* [1027] 걸러 본 결과·칩 숫자 — 마커·범례·패널이 전부 이 값 하나를 본다(화면 안에서 숫자가 어긋나지 않게) */
  /* [1213 · 지도 합치기] 구역명 · 주소 검색 — 예전 정비사업 지도의 검색 칸(공백 무시 부분일치 · 화면 안 구역에서) */
  const [redevQuery, setRedevQuery] = useState("");
  const redevFilterActive = redevGroups.size > 0 || redevStages.size > 0 || redevQuery.trim() !== "";
  const redevShown = useMemo(() => {
    const needle = redevQuery.trim().toLowerCase().replace(/\s+/g, "");
    const typed = filterRedevProjects(redevItems, redevGroups, redevStages);
    const base = needle
      ? typed.filter((p) => `${p.name}${p.address ?? ""}`.toLowerCase().replace(/\s+/g, "").includes(needle))
      : typed;
    /* [1166] 경계 있는 구역만 — 도형이 짝지어진 구역으로 좁힌다 */
    return onlyWithShape && zoneShapes ? base.filter((p) => matchZoneShape(p, zoneShapes) !== null) : base;
  }, [redevItems, redevGroups, redevStages, onlyWithShape, zoneShapes, redevQuery],
  );
  /* 칩의 수·비활성은 다 받아 온 뒤에만 — 그 전에는 전부 0 이라 고를 수 없는 것처럼 보인다 */
  const redevCountsReady = redevLoaded && !redevFailed;
  const redevGroupCount = useMemo(() => redevGroupCounts(redevItems, redevStages), [redevItems, redevStages]);
  const redevStageCount = useMemo(() => redevStageCounts(redevItems, redevGroups), [redevItems, redevGroups]);
  const toggleRedevGroup = useCallback((key: ProjectGroupKey) => {
    setRedevGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const toggleRedevStage = useCallback((key: StageKey) => {
    setRedevStages((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  /* ===== 매물 미리보기 패널 — 매물 마커 클릭 시 하단 시트로 미리보기(이탈 없이) ===== */
  const [listingPreviewId, setListingPreviewId] = useState<string | null>(null);

  /* ===== 출퇴근 필터 (#10) 상태 ===== */
  const [officeInput, setOfficeInput] = useState("");
  const [officeQuery, setOfficeQuery] = useState(""); // 적용된 회사 주소(제출값)
  const [commuteKey, setCommuteKey] = useState("off");
  const [commuteMinutes, setCommuteMinutes] = useState<Map<string, number> | null>(null);
  const [commuteBasis, setCommuteBasis] = useState<"directions" | "haversine" | null>(null);
  const [commuteOfficeResolved, setCommuteOfficeResolved] = useState(false);
  const [commuteLoading, setCommuteLoading] = useState(false);
  const [commuteError, setCommuteError] = useState<string | null>(null);
  const commuteAbortRef = useRef<AbortController | null>(null);
  const commuteThreshold = COMMUTE_OPTIONS.find((o) => o.key === commuteKey)?.max ?? null;
  const commuteActive =
    commuteThreshold !== null && commuteOfficeResolved && commuteMinutes !== null;

  const listingDetailFilterActive =
    propertyKindKey !== "all" ||
    roomsKey !== "all" ||
    bathroomsKey !== "all" ||
    parkingKey !== "all";
  /* activeCount · filterActive 는 아래 filterSummary 에서 센다(배지 숫자 = 요약 토막 수 = 초기화가 푸는 것). */

  /* [968 · 24] 접힌 칩 행의 "레이어 N" — 주소창 layers= 토큰과 같은 집합(가짜 숫자 금지) */
  const activeLayerCount = [
    showPriceOverlay,
    showListings,
    showRedevelopment,
    showSupply,
    showMyNotes,
    showWatchlist,
    showRentShare,
    showAuctions,
    showSchools,
    showStations,
    showCadastral,
  ].filter(Boolean).length;

  /* [967 · 23] 접힌 필터 바에 적을 요약 토막 — 토막 수는 activeCount 와 같다
     [1102 · 지도 필터] 매매 · 전세 · 월세는 위 세그먼트가 이미 보이는 "보기 방식"이라 필터로 세지 않는다.
     예전에는 전세를 누르면 "전세 · 1개 적용" + 필터 1 + 초기화가 붙었고, 다시 매매(기본)를 눌러도 "매매 · 1개 적용"이 남았다
     (운영 재현 2026-11-03) — 같은 사실이 세그먼트 · 요약 · 배지 세 곳에 적혔고 PC 머리줄 검색 칸이 아이콘만큼 눌렸다.
     단지 조건(cxSummary)은 요약에 있었는데 배지 · 초기화 노출에서 빠져 있었다 — 이제 한 셈. */
  const filterSummary = useMemo(
    () =>
      summarizeMapFilters({
        tradeKey: "all",
        propertyKindKey,
        roomsKey,
        bathroomsKey,
        parkingKey,
        commuteKey,
        ranges,
      })
        .concat(cxSummary(cx))
        /* [1213 · 지도 합치기] 정비사업 조건도 필터 패널에 있으니 단추 배지 · 요약 · 초기화에 같이 센다 */
        .concat(showRedevelopment && redevFilterActive ? ["정비사업 조건"] : []),
    [propertyKindKey, roomsKey, bathroomsKey, parkingKey, commuteKey, ranges, cx, showRedevelopment, redevFilterActive],
  );
  const activeCount = filterSummary.length;
  const filterActive = activeCount > 0;

  const resetFilters = useCallback(() => {
    setRanges(EMPTY_RANGES);
    /* [1102] 매매 · 전세 · 월세(보기 방식)는 그대로 — 필터를 풀었는데 보던 거래 종류가 바뀌면 안 된다 */
    setPropertyKindKey("all");
    setRoomsKey("all");
    setBathroomsKey("all");
    setParkingKey("all");
    setCommuteKey("off");
    setCx(EMPTY_CX);
    /* [1027] 정비사업 걸러 보기도 같이 푼다 — "전체 초기화" 뒤에 마커가 여전히 안 보이면 없는 줄 안다 */
    setRedevGroups(new Set());
    setRedevStages(new Set());
    setRedevQuery("");
  }, []);

  /* 범위 슬라이더를 적용한 단지 (출퇴근 추정 요청·비교의 기준 집합).
     ── 2026-07-27: 여기가 통째로 죽어 있었다 ────────────────────────────────
     예전 코드는 `if (!danjiFilterActive) return danji;` 로 시작했고,
     danjiFilterActive 는 priceKey/areaKey/yearKey 로 계산했다. 그런데 그 세
     키를 쓰던 고정 칩(FilterChipGroup + PRICE_OPTIONS…)은 막대그래프 슬라이더로
     교체하면서 화면에서 사라졌다. 남은 setter 는 resetFilters 뿐이라 세 키는
     영원히 "all" 이었고, 따라서 danjiFilterActive 는 영원히 false,
     rangeFilteredDanji === danji 였다.
     결과: 슬라이더를 아무리 끌어도 지도 마커도, 모바일 목록도, "단지 N 적용"
     숫자도 하나도 안 변했다. 좌측 인기 단지 패널만 서버(/api/map/popular)로
     범위를 보내고 있어서 그쪽만 반응하는 바람에 더 헷갈렸다.
     이제 ranges 를 직접 본다.

     단위: 슬라이더 값은 facets 와 같은 만원 단위(map_filter_facets 가 만원으로
     준다). DanjiItem.avgPriceWon 은 원이라 10,000 으로 나눠 맞춘다. */
  /* C7 densify — SSR 전국 top-N 시드에 뷰포트 인기 단지를 합쳐 좌측 목록이
     지도를 따라가게 한다. 마커(/api/map/clusters)는 이미 뷰포트 기준이다. */
  const [viewportDanji, setViewportDanji] = useState<DanjiItem[]>([]);
  /* 뷰포트 인기 목록이 채워진 동안은 전국 SSR 시드를 쓰지 않는다.
     (nationwide 로 돌아갈 때 viewportDanji 를 비워 시드로 복귀) */
  const densifiedDanji = useMemo(() => {
    if (viewportDanji.length > 0) return viewportDanji;
    return danji;
  }, [danji, viewportDanji]);

  const rangeFilteredDanji = useMemo(() => {
    if (!rangeActive) return densifiedDanji;
    return densifiedDanji.filter(
      (d) =>
        withinSel(d.avgPriceWon !== null ? d.avgPriceWon / 10_000 : null, ranges.price) &&
        withinSel(d.areaM2, ranges.area) &&
        withinSel(d.buildYear, ranges.year) &&
        withinSel(d.households, ranges.households),
    );
  }, [densifiedDanji, rangeActive, ranges]);

  // 출퇴근(#10) 필터를 범위 필터 위에 덧입힘 — 임계 초과 단지는 숨김.
  const filteredDanji = useMemo(() => {
    /* [1053] 단지 조건 — 값은 뷰포트 점(pointById)에만 있다. 점에 없는 단지는 조건 값을 모르므로 뺀다 */
    const cxFiltered = cxOn
      ? rangeFilteredDanji.filter((d) => {
          const p = pointById.get(d.id);
          return p !== undefined && passesCx(p, cx, { price: txType !== "rent" });
        })
      : rangeFilteredDanji;
    if (!commuteActive || commuteMinutes === null || commuteThreshold === null) {
      return cxFiltered;
    }
    return cxFiltered.filter((d) => {
      const m = commuteMinutes.get(d.id);
      return m !== undefined && m <= commuteThreshold;
    });
  }, [rangeFilteredDanji, commuteActive, commuteMinutes, commuteThreshold, cxOn, cx, pointById, txType]);

  /* ===== [968 · 25] 모바일 목록 뷰 페이지 — 처음 40개, "더 보기" 마다 +40 =====
     예전엔 filteredDanji 전체를 한 번에 그렸다(전국 시드 수백 개 → 카드 수백 개 마운트).
     상한은 "이 filteredDanji 배열에 대한 값"으로 들고 있어, 필터·뷰포트가 바뀌어
     배열이 새로 만들어지면(useMemo 재계산) 자동으로 40 으로 돌아간다 — effect 로
     setState 하는 대신 렌더에서 도출(React "props 변경 시 state 조정" 패턴). */
  const [listPage, setListPage] = useState<{ source: DanjiItem[]; limit: number } | null>(
    null,
  );
  /* [1222 · 23] 상한(listLimit) · 보이는 카드(visibleDanji)는 폰 목록 배열(mobileListDanji · 화면 점 + 정렬)에서 도출한다 —
     그 배열이 인기 단지 상태(popularScope) · 뷰포트(viewBounds) 선언 뒤에 있어 아래(인기 단지 패널 상태 다음)로 옮겼다 */
  const [listSort, setListSort] = useState<MobileListSort>("trades");

  /* ===== 마커 호버 요약 =====
     누르기 전에는 지도에서 값 하나(또는 이름 하나)밖에 알 수 없었다. 그래서 여러
     단지를 견주려면 하나씩 눌러 패널을 열었다 닫기를 반복해야 했다. 커서를 올리면
     세대수·준공연도·평균 전용면적까지 같이 보여, 그 비교가 지도 위에서 끝나게 한다.
     위치는 포인터를 그대로 따라간다 — 지도 투영 좌표 변환을 거치지 않아 어긋나지 않는다. */
  const [hoverMarker, setHoverMarker] = useState<MapMarkerData | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const mapWrapRef = useRef<HTMLDivElement>(null);

  const handleMarkerHover = useCallback((m: MapMarkerData | null) => {
    /* [1027] 정비사업 마커에는 단지용 호버 카드(세대수·준공·평균 전용)를 띄우지 않는다 — 칸이 전부 "—"이고,
       이름표를 진행단계·세대수로 바꾸면 카드 제목까지 그 글자가 된다. 구역 정보는 눌렀을 때의 안내창이 맡는다. */
    const next = m && String(m.id).startsWith("redev:") ? null : m;
    setHoverMarker(next);
    if (!next) setHoverPos(null);
  }, []);

  useEffect(() => {
    if (!hoverMarker) return;
    const el = mapWrapRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      setHoverPos({ x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener("mousemove", onMove);
    return () => el.removeEventListener("mousemove", onMove);
  }, [hoverMarker]);

  /* 반경 원의 실제 중심 — 찍은 지점이 있으면 그것, 없으면 지도 중심. */
  const radiusOrigin = radiusCenter ?? center;
  /* [1008 · M] 이제 center state 가 idle 마다 실제 지도 중심으로 갱신된다. 반경 보기가 꺼져 있을 때까지
     마커 목록 계산이 그 값에 걸려 있으면 지도를 끌 때마다 마커 배열(최대 300)을 다시 만들므로,
     반경 보기가 켜졌을 때만 의존하게 한다(켜져 있고 중심을 안 찍었으면 "화면 중앙 기준" 안내 그대로). */
  const radiusFilterLat = radiusMode ? radiusOrigin.lat : null;
  const radiusFilterLng = radiusMode ? radiusOrigin.lng : null;

  /* ===== 필터 패널 가로 위치 =====
     필터 패널은 좌측 상단에 고정돼 있었다. 그런데 같은 자리에 단지 정보(380px)·
     단지 상세(460px)·인기 단지(320px) 패널이 뜬다. 그래서 단지를 열어 둔 채
     "필터"를 누르면 두 카드가 포개져 글자가 서로 비쳐 보였다(소유자 지적).

     좌측 패널(인기 단지, 320px)의 오른쪽 끝을 계산해 그 옆으로 민다. 좁은 화면에서
     밀린 만큼 폭이 모자라지 않도록 max-width 도 같은 값으로 함께 줄인다.
     단지 상세·단지 정보는 이제 가운데 팝업이라 애초에 이 자리를 다투지 않는다.

     좌측 패널의 오른쪽 끝은 340px 인데 접기 핸들 ‹ 이 340~356 에 반쯤 걸쳐 있다.
     그래서 352 를 쓰면 패널이 핸들의 오른쪽 4px 을 덮어 핸들이 반만 눌린다
     (1280폭 실측 4×64px). 364 = 356 + 8 로 핸들 바깥에 세운다. */
  const leftPanelEdgePx = !infoComplex && panelOpen ? 364 : 0;
  const filterLeftMdPx = Math.max(364, leftPanelEdgePx);
  const filterLeftLgPx = Math.max(200, leftPanelEdgePx);

  /* 거리 재기 — 각 지점의 누적 거리 라벨과 구간 목록. */
  const measureLegs = useMemo(() => {
    const legs: { from: number; to: number; meters: number }[] = [];
    for (let i = 1; i < measurePoints.length; i += 1) {
      const a = measurePoints[i - 1];
      const b = measurePoints[i];
      legs.push({ from: i, to: i + 1, meters: haversineM(a.lat, a.lng, b.lat, b.lng) });
    }
    return legs;
  }, [measurePoints]);

  const measureTotalM = useMemo(
    () => measureLegs.reduce((s, l) => s + l.meters, 0),
    [measureLegs],
  );

  /* 첫 지점과 마지막 지점을 바로 잇는 직선거리 — 꺾어 잰 합계와 다르다.
     "역까지 실제로 몇 m냐"를 물을 때 필요한 건 이쪽인 경우가 많다. */
  const measureStraightM = useMemo(() => {
    if (measurePoints.length < 2) return 0;
    const a = measurePoints[0];
    const b = measurePoints[measurePoints.length - 1];
    return haversineM(a.lat, a.lng, b.lat, b.lng);
  }, [measurePoints]);

  const measurePath = useMemo(() => {
    if (!measureMode || measurePoints.length === 0) return null;
    let acc = 0;
    return measurePoints.map((p, i) => {
      if (i > 0) {
        const prev = measurePoints[i - 1];
        acc += haversineM(prev.lat, prev.lng, p.lat, p.lng);
      }
      return {
        ...p,
        label: i === 0 ? "시작" : formatDistanceM(acc),
        selected: selectedMeasureIdx === i,
      };
    });
  }, [measureMode, measurePoints, selectedMeasureIdx]);

  const routeOverlays = useMemo(() => {
    if (!measureMode || !routeResult) return null;
    const out: {
      id: string;
      path: { lat: number; lng: number }[];
      color: string;
      dashed?: boolean;
      strokeWeight?: number;
      strokeOpacity?: number;
    }[] = [];
    if (showDrivingRoute && routeResult.driving?.path?.length) {
      out.push({
        id: "driving",
        path: routeResult.driving.path,
        color: "#e67e22",
        dashed: true,
        strokeWeight: 3.5,
        strokeOpacity: 0.9,
      });
    }
    if (showWalkingRoute && routeResult.walking?.path?.length) {
      out.push({
        id: "walking",
        path: routeResult.walking.path,
        color: "#0d9488",
        dashed: true,
        strokeWeight: 3,
        strokeOpacity: 0.85,
      });
    }
    return out.length ? out : null;
  }, [measureMode, routeResult, showDrivingRoute, showWalkingRoute]);

  /* 시작·끝 바뀌면 차량/도보 경로 재조회 */
  useEffect(() => {
    if (!measureMode || measurePoints.length < 2) {
      setRouteResult(null);
      setRouteError(null);
      setRouteLoading(false);
      return;
    }
    const start = measurePoints[0];
    const goal = measurePoints[measurePoints.length - 1];
    const controller = new AbortController();
    setRouteLoading(true);
    setRouteError(null);
    const t = window.setTimeout(() => {
      fetch("/api/map/route-measure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start, goal }),
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j) {
            setRouteError("경로 불러오기 실패");
            setRouteResult(null);
            return;
          }
          setRouteResult({
            straightM: Number(j.straight?.distanceM) || 0,
            driving: j.driving
              ? {
                  distanceM: Number(j.driving.distanceM),
                  durationMin: Number(j.driving.durationMin),
                  path: Array.isArray(j.driving.path) ? j.driving.path : [],
                  basis: String(j.driving.basis ?? "directions"),
                }
              : null,
            walking: j.walking
              ? {
                  distanceM: Number(j.walking.distanceM),
                  durationMin: Number(j.walking.durationMin),
                  path: Array.isArray(j.walking.path) ? j.walking.path : [],
                  basis: String(j.walking.basis ?? "estimate"),
                }
              : null,
          });
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setRouteError("경로 불러오기 실패");
        })
        .finally(() => setRouteLoading(false));
    }, 280);
    return () => {
      controller.abort();
      window.clearTimeout(t);
    };
  }, [measureMode, measurePoints]);

  /* 지도 클릭 — 거리 재기가 켜져 있으면 지점 추가/수정, 반경 모드면 중심 이동. */
  const mapClickMode: "measure" | "radius" | null = measureMode
    ? "measure"
    : radiusMode
      ? "radius"
      : null;

  const handleMapClick = useCallback(
    (p: { lat: number; lng: number }) => {
      if (measureMode) {
        if (measureRelocate && selectedMeasureIdx != null) {
          setMeasurePoints((prev) =>
            prev.map((pt, i) => (i === selectedMeasureIdx ? p : pt)),
          );
          setMeasureRelocate(false);
          return;
        }
        setMeasurePoints((prev) => [...prev, p]);
        setSelectedMeasureIdx(null);
        return;
      }
      if (radiusMode) setRadiusCenter(p);
    },
    [measureMode, radiusMode, measureRelocate, selectedMeasureIdx],
  );

  const deleteSelectedMeasurePoint = useCallback(() => {
    if (selectedMeasureIdx == null) return;
    setMeasurePoints((prev) => prev.filter((_, i) => i !== selectedMeasureIdx));
    setSelectedMeasureIdx(null);
    setMeasureRelocate(false);
  }, [selectedMeasureIdx]);

  const openExternalDirections = useCallback(
    (mode: "car" | "walk") => {
      if (measurePoints.length < 2) return;
      const a = measurePoints[0];
      const b = measurePoints[measurePoints.length - 1];
      /* 네이버지도 길찾기 URL — 앱/웹이 처리 */
      const url = `https://map.naver.com/v5/directions/${a.lng},${a.lat},출발지,,,,/${b.lng},${b.lat},도착지,,,,/-/${mode === "walk" ? "walk" : "car"}`;
      window.open(url, "_blank", "noopener,noreferrer");
    },
    [measurePoints],
  );

  const { copy: copyMeasure } = useCopy();
  const copyMeasureSummary = useCallback(async () => {
    if (measurePoints.length < 2) return;
    const lines = [
      `직선 ${formatDistanceM(measureStraightM)}`,
      routeResult?.driving
        ? `차량 ${formatDistanceM(routeResult.driving.distanceM)} · 약 ${routeResult.driving.durationMin}분`
        : null,
      routeResult?.walking
        ? `도보 추정 ${formatDistanceM(routeResult.walking.distanceM)} · 약 ${routeResult.walking.durationMin}분`
        : null,
    ].filter(Boolean);
    /* [966] 공용 복사 — 성공·실패를 토스트로 말한다(예전엔 눌러도 아무 표시가 없었다) */
    await copyMeasure(lines.join("\n"), "거리를 복사했어요");
  }, [copyMeasure, measurePoints.length, measureStraightM, routeResult]);

  /** 상단 매매/전세/월세 강조 — 월세는 매물 레이어, 매매·전세는 실거래+매물 유형 */
  const topTradeKey =
    listingTradeKey === "monthly"
      ? "monthly"
      : txType === "rent"
        ? "jeonse"
        : "sale";

  // 컴팩트 칩 행: 매매/전세/월세 + 매물 + 필터 …
  const filterBar = (
    <>
      {/* ① 거래유형 — 서로 배타적이라 한 덩어리(세그먼티드)로 묶는다.
             칩 3개가 흩어져 있으면 "셋 중 하나"라는 규칙이 안 보인다. */}
      <div className="map-seg" role="group" aria-label="거래유형">
        {(
          [
            { key: "sale", label: "매매" },
            { key: "jeonse", label: "전세" },
            { key: "monthly", label: "월세" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={topTradeKey === t.key}
            onClick={() => {
              if (t.key === "monthly") {
                setListingTradeKey("monthly");
                setShowListings(true);
                return;
              }
              setTxType(t.key === "jeonse" ? "rent" : "trade");
              setListingTradeKey(t.key);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <span className="map-zone-sep" aria-hidden="true" />

      {/* ② 표시·필터 — 지도 위에 무엇을 얹을지 */}
      <button
        type="button"
        aria-pressed={showListings}
        onClick={() => setShowListings((v) => !v)}
        className="map-chip"
      >
        <Icon name="house" size={14} className="inline align-middle" /> 매물
      </button>
      <button
        type="button"
        aria-expanded={filtersExpanded}
        title={filterSummary.length > 0 ? filterSummary.join(" · ") : undefined}
        data-tour="map-filter"
        onClick={() =>
          setFiltersExpanded((v) => {
            const next = !v;
            if (next) {
              setInfoComplex(null);
            }
            return next;
          })
        }
        aria-label={filterActive ? `필터 ${activeCount} · ${filterSummary.join(", ")}` : undefined}
        className={`map-chip ${filterActive || filtersExpanded ? "map-chip-soft" : ""}`}
      >
        {/* [1218 · 36] 걸린 필터는 이 단추 하나로 접는다 — "필터 N"(N = 걸린 조건 묶음 수 = 요약 토막 수).
            예전엔 단추 · 채운 파랑 배지 · 요약 글줄 · "초기화" 넷이 칩 줄에 붙었다. 무엇이 걸렸는지는 title · 패널,
            푸는 길은 패널 아래 "초기화" 하나. */}
        <span className={filterActive ? "font-bold" : undefined}>{filterActive ? `필터 ${activeCount}` : "필터"}</span>{" "}
        {/* dead-control-ok: 필터 단추(<button aria-expanded>) 안 — 패널 펼침 표시 */}
        <span className={filtersExpanded ? "inline-block rotate-180" : "inline-block"}>▾</span>
      </button>

      {/* [1213 · 지도 첫 화면 단추 줄이기] 반경 · 거리(도구)는 필터 패널 안 "지도 도구" 줄로 — 첫 화면 칩은 거래유형 · 매물 · 필터만 */}
    </>
  );

  // 확장 패널: 모든 범위/유형 필터 (칩 그룹) — 모바일 친화 접이식
  /* [1053] 단지 조건에 맞는 화면 단지 수(패널 머리줄) */
  const cxMatchCount = useMemo(
    () => (cxOn ? extraPoints.filter((p) => passesCx(p, cx, { price: txType !== "rent" })).length : extraPoints.length),
    [extraPoints, cx, cxOn, txType],
  );
  const cxBuilderOptions = useMemo(() => {
    const top = cxc.builders.map((b) => ({ key: b.label, label: `${b.label} ${b.n}` }));
    /* 고른 시공사가 지금 화면 상위에 없으면 그 칩도 남긴다(풀 수 있게) */
    if (cx.builder !== "all" && !cxc.builders.some((b) => b.label === cx.builder)) top.push({ key: cx.builder, label: `${cx.builder} 0` });
    return [{ key: "all", label: "전체" }, ...top];
  }, [cxc.builders, cx.builder]);

  /* [1213 간결] 필터 패널 안 인라인 펼침 둘(각 한 단 · 서로 겹치지 않는다) — 조건 더보기 · 레이어 더보기 */
  const [condMoreOpen, setCondMoreOpen] = useState(false);
  const [layerMoreOpen, setLayerMoreOpen] = useState(false);
  const hiddenCondCount = [
    ranges.year[0] !== null || ranges.year[1] !== null,
    ranges.households[0] !== null || ranges.households[1] !== null,
    cxOn,
    commuteThreshold !== null,
  ].filter(Boolean).length;
  const hiddenLayerCount = [
    showSupply,
    showMyNotes,
    showWatchlist,
    showRentShare,
    showAuctions,
    showSchools,
    showStations,
    showCadastral,
    baseMap !== "normal",
  ].filter(Boolean).length;

  /* [1215] 필터 패널의 폰 범례가 읽으므로 패널보다 앞에서 만든다(예전 자리: 지역 마커 위) */
  const redevLegend = useMemo<{ color: string; label: string }[]>(() => {
    if (!showRedevelopment) return [];
    const seen = new Map<string, { color: string; label: string }>();
    for (const p of redevShown) {
      const e = redevLegendEntry(p, redevColorMode);
      if (!seen.has(e.key)) seen.set(e.key, { color: e.color, label: e.label });
    }
    return Array.from(seen.values());
  }, [showRedevelopment, redevShown, redevColorMode]);

  const filterPanel = filtersExpanded ? (
    /* 높이 상한은 바깥 래퍼가 화면 높이·상단 레인·하단 예약 레인으로 계산해
       내려준다(--nz-filter-max-h). 예전에는 여기서 `calc(100dvh-210px)` 로 잡았는데,
       모바일 상단이 218px 이라 패널 아래끝이 화면 밖으로 8px 밀려 있었다
       (402×874 실측: 218~882). 화면 밖으로 나간 필터는 스크롤로도 못 본다. */
    <div className="glass-strong flex max-h-[var(--nz-filter-max-h,calc(100dvh-210px))] w-full flex-col gap-3 overflow-y-auto rounded-3xl p-4 shadow-[0_16px_40px_rgba(16,28,54,.2)]">
      {/* [1215 간결] 머리 한 줄 — 제목 · ⓘ(기준 문장) · 닫기. "값 있는 단지 N / 화면 M" 은 슬라이더마다 적던 것을 여기 한 번 */}
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 t-body font-bold text-ink">
          상세 필터
          <Explain
            title="상세 필터"
            body={["단지 = 국토교통부 실거래", "값 없는 단지는 조건을 걸면 제외", "값 있는 단지 = 화면 단지 중 매매 평균이 있는 곳"]}
          />
        </span>
        <button
          type="button"
          onClick={() => setFiltersExpanded(false)}
          aria-label="필터 닫기"
          className="-mr-2 inline-flex h-[40px] w-[40px] items-center justify-center rounded-full text-text-3 transition-colors hover:text-primary"
        >
          <Icon name="x" size={18} />
        </button>
      </div>
      {/* [1213 간결] 매물 조건 — 예전 접는 묶음(<details> · 패널 안 3단)을 걷었다. 매물이 켜져 있으면 칩을 패널 맨 위에 바로,
          꺼져 있으면 한 줄("매물 조건 · 매물 켜기"). 고르면 매물이 켜지는 건 그대로. 빈 화면 안내는 지도 위 고지 하나(여기 중복 없음). */}
      {showListings || listingDetailFilterActive ? (
        <div className="flex flex-col gap-3 border-b border-line pb-3" data-testid="map-listing-conditions">
          <span className="t-body font-bold text-ink">매물 조건</span>
          <FilterChipGroup
            label="건물 유형"
            options={PROPERTY_KIND_OPTIONS}
            valueKey={propertyKindKey}
            onSelect={(key) => {
              setPropertyKindKey(key);
              if (key !== "all") setShowListings(true);
            }}
          />
          <FilterChipGroup
            label="방 개수"
            options={ROOM_OPTIONS}
            valueKey={roomsKey}
            onSelect={(key) => {
              setRoomsKey(key);
              if (key !== "all") setShowListings(true);
            }}
          />
          <FilterChipGroup
            label="화장실"
            options={BATH_OPTIONS}
            valueKey={bathroomsKey}
            onSelect={(key) => {
              setBathroomsKey(key);
              if (key !== "all") setShowListings(true);
            }}
          />
          <FilterChipGroup
            label="주차"
            options={PARKING_OPTIONS}
            valueKey={parkingKey}
            onSelect={(key) => {
              setParkingKey(key);
              if (key !== "all") setShowListings(true);
            }}
          />
          <FooterNote label="매물 조건" as="p" className="t-caption text-text-3">
            등록 매물 기준 · 값 없는 매물 제외
          </FooterNote>
          {!detailFiltersSupported && (
            <p className="t-caption font-bold text-warning">유형 · 방 · 화장실 · 주차 자료 없음 · 참고용</p>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b border-line pb-3" data-testid="map-listing-conditions">
          <span className="t-body font-bold text-ink">매물 조건</span>
          <button type="button" onClick={() => setShowListings(true)} className="map-chip">
            매물 켜기
          </button>
        </div>
      )}
      {/* ── 범위 슬라이더 (막대그래프) ──────────────────────────────────
          고정 칩("5억 이하 / 5~10억")을 걷어냈다. 남의 기준이라 "이 동네에서
          6~9억"을 고를 수 없었고, 무엇보다 그 구간에 몇 개가 있는지 모른 채
          눌러야 했다. 막대는 지금 보이는 지역의 실측 분포다.
          [1102] 값 없는 단지 제외 규칙을 슬라이더마다 적던 것(네 번)을 여기 한 번으로. 슬라이더 밑에는 수만.
          [1215] 그 문장은 머리 ⓘ 로 · 가격 · 면적 밑에 두 번 적던 "값 있는 단지 N / 화면 M" 은 여기 한 줄로. */}
      {facets ? (
        <>
          {facets.price.n < facets.total && (
            <p className="-mt-2 t-caption tabular-nums text-text-3" data-testid="map-filter-known">
              값 있는 단지 {facets.price.n.toLocaleString("ko-KR")} / 화면 {facets.total.toLocaleString("ko-KR")}
            </p>
          )}
          <HistogramRangeSlider
            label="가격대(매매 평균)"
            lo={facets.price.lo ?? 0}
            hi={facets.price.hi ?? 0}
            bins={facets.price.bins}
            value={ranges.price}
            onChange={(v) => setRanges((p) => ({ ...p, price: v }))}
            format={manwonShort}
            step={500}
          />
          <HistogramRangeSlider
            label="전용면적"
            lo={facets.area.lo ?? 0}
            hi={facets.area.hi ?? 0}
            bins={facets.area.bins}
            value={ranges.area}
            onChange={(v) => setRanges((p) => ({ ...p, area: v }))}
            format={(v) => `${Math.round(v)}㎡`}
            step={1}
          />
        </>
      ) : facetsFailed ? (
        <div className="py-2 t-sub text-text-3">분포 불러오기 실패 · 잠시 후 다시</div>
      ) : (
        <div className="py-2 t-sub text-text-3">이 지역 분포를 불러오는 중…</div>
      )}
      {/* [1213 간결] 가격 · 면적만 먼저 — 준공 · 세대수 · 단지 조건 · 출퇴근은 "조건 더보기" 한 번 아래(그 안에는 접는 것 없음) */}
      <button
        type="button"
        aria-expanded={condMoreOpen}
        aria-controls="map-cond-more"
        onClick={() => setCondMoreOpen((v) => !v)}
        className={`map-chip self-start ${hiddenCondCount > 0 ? "map-chip-soft" : ""}`}
      >
        {condMoreOpen ? "조건 접기" : `조건 더보기${hiddenCondCount > 0 ? ` · ${hiddenCondCount}개 적용` : ""}`}
      </button>
      {condMoreOpen && (
        <div id="map-cond-more" className="flex flex-col gap-3">
      {facets && (
        <>
          <HistogramRangeSlider
            label="준공연도"
            lo={facets.year.lo ?? 0}
            hi={facets.year.hi ?? 0}
            bins={facets.year.bins}
            value={ranges.year}
            onChange={(v) => setRanges((p) => ({ ...p, year: v }))}
            format={(v) => `${Math.round(v)}년`}
            available={facets.year.n}
            total={facets.total}
            step={1}
          />
          {/* 세대수 — 예전엔 "데이터 준비 중" 비활성이었다. 국토부 상세(V4)
              백필이 돌면서 값이 들어오기 시작해 이제 실제로 동작한다.
              아직 값이 없는 단지가 많다는 사실은 슬라이더 아래에 그대로 적힌다.
              [1006 · B] 왜 비는지도 적는다 — 세대수는 K-apt 대장(complex_master_link)이
              연결된 단지만 안다(2026-09-20 실측 전국 53%). 나머지는 대부분 비의무관리
              (소규모)라 대장 자체가 없다 — 곧 채워질 값이 아니다. 비율은 손으로 적지 않고
              facets(화면 안 값 있는 단지 수/전체)에서 그때그때 계산한다 — 적어 둔 숫자는
              갱신되지 않으면 거짓이 된다. */}
          <HistogramRangeSlider
            label="세대수 규모"
            lo={facets.households.lo ?? 0}
            hi={facets.households.hi ?? 0}
            bins={facets.households.bins}
            value={ranges.households}
            onChange={(v) => setRanges((p) => ({ ...p, households: v }))}
            format={(v) => `${Math.round(v).toLocaleString("ko-KR")}세대`}
            available={facets.households.n}
            total={facets.total}
            step={10}
            /* [1102] 비율(51%)은 바로 위 "값 있는 단지 N / 화면 M" 과 같은 사실이라 뺐다 — 왜 비는지만 */
            note="세대수 = K-apt 대장 단지만 · 대장 없는 소규모 단지 공란"
          />
        </>
      )}
      {/* ── [1053 · 지도 상세 필터 2] 단지 조건 ─────────────────────────────
          K-apt 단지 대장(난방 · 세대당 주차 · 동 수 · 승강기 · 시공사)과 국토교통부 실거래(6개월 매매 · 평당가).
          수는 지금 화면에 찍힌 단지(거래 많은 순 최대 300곳) 기준 · 대장 없는 단지는 조건을 걸면 빠진다(지어 채우지 않는다). */}
      <div className="flex flex-col gap-3 border-t border-line pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="t-body font-bold text-ink">단지 조건</span>
          {cxOn && (
            <button
              type="button"
              onClick={() => setCx(EMPTY_CX)}
              className="inline-flex min-h-[40px] items-center t-sub font-bold text-text-3 underline md:min-h-6"
            >
              단지 조건 풀기
            </button>
          )}
        </div>
        <p className="t-caption text-text-3">
          {cxc.total > 0
            ? `화면 단지 ${cxc.total.toLocaleString("ko-KR")}곳${cxOn ? ` · 맞는 단지 ${cxMatchCount.toLocaleString("ko-KR")}곳` : ""} · 확대 시 적용`
            : "화면 단지 없음 · 확대 시 조건 열림"}
        </p>
        {/* [1102 · 빈 칸 접기] 넓게 볼 때(단지 0곳) 칩 여섯 줄이 전부 "0"으로 그려졌다(운영 재현: 난방 0 · 주차 0 · 동 수 0 …).
            고를 수 없는 칩은 접고, 걸어 둔 조건이 있으면(cxOn) 풀 수 있게 그대로 둔다. */}
        {(cxc.total > 0 || cxOn) && (
        <>
        {pyeongFacet.n > 0 && pyeongFacet.lo !== null && pyeongFacet.hi !== null && (
          <HistogramRangeSlider
            label="평당가(실거래 평균)"
            lo={pyeongFacet.lo}
            hi={pyeongFacet.hi}
            bins={pyeongFacet.bins}
            value={cx.pyeong}
            onChange={(v) => setCx((p) => ({ ...p, pyeong: v }))}
            format={(v) => `${Math.round(v).toLocaleString("ko-KR")}만`}
            available={pyeongFacet.n}
            total={cxc.total}
            step={100}
          />
        )}
        <FilterChipGroup
          label={`난방 · 대장 있는 단지 ${cxc.heatingKnown}곳`}
          options={[
            { key: "all", label: "전체" },
            ...(["district", "individual", "central"] as const).map((k) => ({ key: k, label: `${HEATING_LABEL[k]} ${cxc.heating[k]}` })),
          ]}
          valueKey={cx.heating}
          onSelect={(k) => setCx((p) => ({ ...p, heating: k as ComplexExtraFilters["heating"] }))}
        />
        <FilterChipGroup
          label={`세대당 주차 · 값 있는 단지 ${cxc.parkingKnown}곳`}
          options={[
            { key: "all", label: "전체" },
            ...(["1", "1.2", "1.5"] as const).map((k) => ({ key: k, label: `${k}대 이상 ${cxc.parking[k]}` })),
          ]}
          valueKey={cx.parkingMin}
          onSelect={(k) => setCx((p) => ({ ...p, parkingMin: k as ComplexExtraFilters["parkingMin"] }))}
        />
        <FilterChipGroup
          label={`동 수 · 값 있는 단지 ${cxc.buildingsKnown}곳`}
          options={[
            { key: "all", label: "전체" },
            { key: "2", label: `2개 동 이상(나홀로 제외) ${cxc.buildings["2"]}` },
            { key: "5", label: `5개 동 이상 ${cxc.buildings["5"]}` },
            { key: "10", label: `10개 동 이상 ${cxc.buildings["10"]}` },
          ]}
          valueKey={cx.buildingsMin}
          onSelect={(k) => setCx((p) => ({ ...p, buildingsMin: k as ComplexExtraFilters["buildingsMin"] }))}
        />
        <FilterChipGroup
          label="최근 6개월 매매(국토교통부)"
          options={[
            { key: "all", label: "전체" },
            ...(["1", "5", "10"] as const).map((k) => ({ key: k, label: `${k}건 이상 ${cxc.recent[k]}` })),
          ]}
          valueKey={cx.recentMin}
          onSelect={(k) => setCx((p) => ({ ...p, recentMin: k as ComplexExtraFilters["recentMin"] }))}
        />
        <FilterChipGroup
          label={`승강기 · 값 있는 단지 ${cxc.elevatorKnown}곳`}
          options={[
            { key: "all", label: "전체" },
            { key: "yes", label: `있음 ${cxc.elevator}` },
          ]}
          valueKey={cx.elevator}
          onSelect={(k) => setCx((p) => ({ ...p, elevator: k === "yes" ? "yes" : "all" }))}
        />
        {cxBuilderOptions.length > 1 && (
          <FilterChipGroup
            label={`시공사 · 화면 상위 ${cxc.builders.length}곳`}
            options={cxBuilderOptions}
            valueKey={cx.builder}
            onSelect={(k) => setCx((p) => ({ ...p, builder: k }))}
          />
        )}
        <FooterNote label="단지 조건" as="p" className="t-caption text-text-3">
          단지 조건 = K-apt 대장 · 국토부 실거래 · 인기 순위 미반영
        </FooterNote>
        </>
        )}
      </div>
      {/* ===== 출퇴근 필터 (#10) — 회사 주소 + 임계 소요시간 ===== */}
      {/* [1104] 구분선 border-line(다크에서 보이게 · 위 절과 같은 값) */}
      <div className="flex flex-col gap-1.5 border-t border-line pt-2.5">
        <div className="t-body font-bold text-ink">출퇴근 (회사 위치)</div>
        <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={officeInput}
          onChange={(e) => setOfficeInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              setOfficeQuery(officeInput.trim());
            }
          }}
          placeholder="회사 주소"
          aria-label="회사 주소"
          className="min-w-0 flex-1 rounded-lg border border-line bg-[var(--glass-bg-strong)] px-2.5 py-1.5 t-sub text-text-1 placeholder:text-text-3"
        />
          <button
            type="button"
            onClick={() => setOfficeQuery(officeInput.trim())}
            className="btn-soft inline-flex min-h-[40px] shrink-0 items-center rounded-lg px-3 py-1.5 t-sub font-bold md:min-h-8"
          >
            주소 적용
          </button>
        </div>
        {/* [1102] 주소 적용 단추는 주소 칸 옆 · 시간 칩은 다른 칩 줄과 같은 꼴(고른 칩 옅은 채움 · "전체" = 조건 없음) */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="출퇴근 시간">
          {COMMUTE_OPTIONS.map((o) => {
            const active = o.key === commuteKey;
            return (
              <button
                key={o.key}
                type="button"
                aria-pressed={active}
                onClick={() => setCommuteKey(o.key)}
                className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
                  active
                    ? "border border-primary bg-primary-soft font-bold text-primary"
                    : "border border-line bg-surface text-text-2"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {commuteLoading && (
          <div className="t-caption text-text-3">소요시간 계산 중…</div>
        )}
        {commuteError && <div className="t-caption text-danger">{commuteError}</div>}
        {!commuteError && commuteOfficeResolved && commuteBasis === "haversine" && (
          <div className="t-caption text-text-3">
            직선거리 기준 추정 소요시간
          </div>
        )}
        {!commuteError && commuteOfficeResolved && commuteBasis === "directions" && (
          <div className="t-caption text-text-3">실시간 경로 기준 소요시간</div>
        )}
        {commuteActive && commuteThreshold !== null && (
          <div className="t-caption font-bold text-primary">
            출퇴근 {commuteThreshold}분 이내 · 단지 {filteredDanji.length}개
          </div>
        )}
      </div>

        </div>
      )}
        {/* [1027] 정비사업 걸러 보기 — 레이어가 켜져 있을 때만. 칩의 수는 "눌렀을 때 보이는 수"
            (다른 축 조건을 건 뒤 센다 — lib/redevelopment/map-layer). 0곳인 칩은 고를 게 없어 비활성.
            [1213 간결] 꺼진 동안의 "정비구역 보기" 줄은 아래 레이어 칩 "정비사업"과 같아 뺐다. */}
        {showRedevelopment && (
          /* [1104] 하위 판 바탕 = 잉크 5% — 남색 4% 고정값은 다크에서 판과 그 안 칩 알약이 통째로 사라졌다(잉크는 다크에서 밝은 색이라 판이 살짝 떠오른다) */
          <div className="flex flex-col gap-1.5 rounded-xl bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="t-caption font-bold text-text-2">정비사업</span>
              {/* 받아 오기 전·실패는 숫자로 말하지 않는다 — "0곳"은 다 받은 뒤에만 사실이다 */}
              <span className="t-caption tabular-nums text-text-3" role="status">
                {redevFailed
                  ? "불러오기 실패"
                  : !redevLoaded
                    ? "불러오는 중"
                    : redevFilterActive
                      ? `화면 안 ${redevItems.length.toLocaleString("ko-KR")}곳 중 ${redevShown.length.toLocaleString("ko-KR")}곳`
                      : `화면 안 ${redevItems.length.toLocaleString("ko-KR")}곳`}
              </span>
            </div>
            <input
              type="search"
              value={redevQuery}
              onChange={(e) => setRedevQuery(e.target.value)}
              placeholder="구역명 · 주소"
              aria-label="정비구역 이름 · 주소 검색"
              className="min-h-[40px] w-full rounded-xl border border-line bg-surface px-3 t-sub text-ink placeholder:text-text-3 md:min-h-9"
            />
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="사업종류">
              <span className="basis-full t-caption font-bold text-text-2">사업종류</span>
              <button
                type="button"
                aria-pressed={redevGroups.size === 0}
                onClick={() => setRedevGroups(new Set())}
                className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors ${
                  redevGroups.size === 0
                    ? "border border-primary bg-primary-soft font-bold text-primary"
                    : "border border-line bg-surface text-text-2"
                }`}
              >
                전체
              </button>
              {PROJECT_GROUPS.map((g) => {
                const on = redevGroups.has(g.key);
                const n = redevGroupCount[g.key];
                return (
                  <button
                    key={g.key}
                    type="button"
                    aria-pressed={on}
                    disabled={redevCountsReady && n === 0 && !on}
                    onClick={() => toggleRedevGroup(g.key)}
                    className={`chip whitespace-nowrap px-2 py-1 t-caption tabular-nums transition-colors disabled:opacity-40 ${
                      on ? "border border-primary bg-primary-soft font-bold text-primary" : "border border-line bg-surface text-text-2"
                    }`}
                  >
                    {g.label}
                    {redevCountsReady ? ` ${n.toLocaleString("ko-KR")}` : ""}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="진행단계">
              <span className="basis-full t-caption font-bold text-text-2">진행단계</span>
              <button
                type="button"
                aria-pressed={redevStages.size === 0}
                onClick={() => setRedevStages(new Set())}
                className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors ${
                  redevStages.size === 0
                    ? "border border-primary bg-primary-soft font-bold text-primary"
                    : "border border-line bg-surface text-text-2"
                }`}
              >
                전체
              </button>
              {STAGES.map((st) => {
                const on = redevStages.has(st.key);
                const n = redevStageCount[st.key];
                return (
                  <button
                    key={st.key}
                    type="button"
                    aria-pressed={on}
                    disabled={redevCountsReady && n === 0 && !on}
                    onClick={() => toggleRedevStage(st.key)}
                    className={`chip whitespace-nowrap px-2 py-1 t-caption tabular-nums transition-colors disabled:opacity-40 ${
                      on ? "border border-primary bg-primary-soft font-bold text-primary" : "border border-line bg-surface text-text-2"
                    }`}
                  >
                    {st.label}
                    {redevCountsReady ? ` ${n.toLocaleString("ko-KR")}` : ""}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="이름표">
              <span className="basis-full t-caption font-bold text-text-2">이름표</span>
              {REDEV_LABEL_MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={redevLabelMode === m.key}
                  onClick={() => setRedevLabelMode(m.key)}
                  className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors ${
                    redevLabelMode === m.key
                      ? "border border-primary bg-primary-soft font-bold text-primary"
                      : "border border-line bg-surface text-text-2"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="구역 경계">
              <span className="basis-full t-caption font-bold text-text-2">경계</span>
              <button
                type="button"
                aria-pressed={showZoneShapes}
                onClick={() => setShowZoneShapes((v) => !v)}
                className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors ${showZoneShapes ? "border border-primary bg-primary-soft font-bold text-primary" : "border border-line bg-surface text-text-2"}`}
              >
                구역 경계
              </button>
              <button
                type="button"
                aria-pressed={onlyWithShape}
                disabled={!zoneShapes}
                onClick={() => setOnlyWithShape((v) => !v)}
                className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors disabled:opacity-40 ${onlyWithShape ? "border border-primary bg-primary-soft font-bold text-primary" : "border border-line bg-surface text-text-2"}`}
              >
                경계 있는 구역만
              </button>
            </div>
            {zoneShapes && showZoneShapes && (
              <>
                {/* [1203] 옅은 점선 = 서울시 지정 이력 구역(진행 목록과 짝 없음) — 구 단위로 확대하면 보인다 */}
                <p className="m-0 flex items-center gap-1.5 t-caption text-text-3">
                  <span aria-hidden="true" className="inline-block h-2.5 w-4 rounded-sm border border-dashed" style={{ borderColor: ZONE_HISTORY_COLOR }} />
                  {ZONE_HISTORY_LABEL} · 구 단위로 확대하면 표시
                </p>
                <FooterNote label="구역 경계" as="p" className="m-0 t-caption text-text-3">
                  {ZONE_SHAPES_CREDIT} · {NEWTOWN_SHAPES_NOTE}
                </FooterNote>
              </>
            )}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="마커 색">
              <span className="basis-full t-caption font-bold text-text-2">색</span>
              {REDEV_COLOR_MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={redevColorMode === m.key}
                  onClick={() => setRedevColorMode(m.key)}
                  className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors ${
                    redevColorMode === m.key
                      ? "border border-primary bg-primary-soft font-bold text-primary"
                      : "border border-line bg-surface text-text-2"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}
      {/* ===== 지도 레이어 — 정비사업(실적재 공개 자료) ===== */}
      {/* [968 · 24] id — 접힌 칩 행의 "레이어 N" 이 패널을 열고 여기로 스크롤한다 */}
      {/* [1104] 절 구분선 rgba(남색 8%) → border-line — 다크 패널에서 선이 사라져 위 "등록 매물 조건"과 붙어 보였다(위 두 절은 이미 border-line) */}
      <div
        id="map-layer-section"
        className="flex flex-col gap-2 border-t-2 border-line pt-3"
      >
        <div className="t-body font-bold text-ink">지도 레이어</div>
        <div className="flex flex-wrap gap-1.5">
          {/* C1 시세 색상 오버레이 토글 — 실거래 평단가 구간별 색 */}
          <button
            type="button"
            aria-pressed={showPriceOverlay}
            onClick={() => setShowPriceOverlay((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showPriceOverlay
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="tag" size={14} className="inline align-middle" /> 실거래가 색상
          </button>
          {/* [1213 간결] 매물 — 위 칩 줄 "매물"과 같은 상태(자주 쓰는 셋: 시세 · 매물 · 정비사업) */}
          <button
            type="button"
            aria-pressed={showListings}
            onClick={() => setShowListings((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showListings
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="house" size={14} className="inline align-middle" /> 매물
          </button>
          {/* 정비사업 레이어 토글 — 재개발·재건축 사업장을 사업종류별 색상 마커로 */}
          <button
            type="button"
            aria-pressed={showRedevelopment}
            /* [1155] 정비사업을 켜면 지적도(필지 경계)도 같이 켠다 — 구역이 어느 필지 묶음인지 보이게. 끌 때는 지적도를 건드리지 않는다(따로 끈다) */
            onClick={() => {
              if (!showRedevelopment) setShowCadastral(true);
              setShowRedevelopment((v) => !v);
            }}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showRedevelopment
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="landmark" size={14} className="inline align-middle" /> 정비사업
          </button>
          {/* [1213 간결] 나머지 레이어 · 바탕 지도 · 표시 방식은 "더보기" 한 번 아래(패널 안 인라인 · 팝업 없음) */}
          <button
            type="button"
            aria-expanded={layerMoreOpen}
            aria-controls="map-layer-more"
            onClick={() => setLayerMoreOpen((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              hiddenLayerCount > 0 ? "border border-primary bg-primary-soft font-bold text-primary" : "border border-line bg-surface text-text-2"
            }`}
          >
            {layerMoreOpen ? "접기" : `더보기${hiddenLayerCount > 0 ? ` ${hiddenLayerCount}` : ""}`}
            {!layerMoreOpen && auctionChipIsNew && (
              <span aria-hidden className="pulse-dot ml-1 align-middle" style={{ color: "var(--brand-red)" }} />
            )}
          </button>
        </div>
        {layerMoreOpen && (
          <div id="map-layer-more" className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
          {/* [#74] 입주 예정 레이어 토글 — 자동 수집 입주물량(청약홈) 좌표분 */}
          <button
            type="button"
            aria-pressed={showSupply}
            onClick={() => setShowSupply((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showSupply
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="construction" size={14} className="inline align-middle" /> 입주 예정
          </button>
          {/* [#130] 내 노트 레이어 — 로그인 사용자의 임장 기록 */}
          <button
            type="button"
            aria-pressed={showMyNotes}
            onClick={() => {
              myNotesManualRef.current = true;
              myNotesChosenRef.current = true;
              setShowMyNotes((v) => !v);
            }}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showMyNotes
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="notebook-pen" size={14} className="inline align-middle" /> 내 노트
          </button>
          {/* [1023 · 지도] 관심 단지 레이어 — 내 노트 옆. 목록은 기존 /api/me/watchlist */}
          <button
            type="button"
            aria-pressed={showWatchlist}
            onClick={() => {
              watchManualRef.current = true;
              setShowWatchlist((v) => !v);
            }}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showWatchlist
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="bookmark" size={14} className="inline align-middle" /> 관심 단지
          </button>
          {/* [#136] 월세 전환 레이어 — 지역별 월세 비중 */}
          <button
            type="button"
            aria-pressed={showRentShare}
            onClick={() => setShowRentShare((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-sub transition-colors ${
              showRentShare
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="coin" size={14} className="inline align-middle" /> 월세 비중
          </button>
          {/* [937] 공매 배지 레이어 — 온비드 진행 물건 구 단위 집계 */}
          <button
            type="button"
            aria-pressed={showAuctions}
            onClick={() => {
              setShowAuctions((v) => !v);
              if (auctionChipIsNew) {
                setAuctionChipIsNew(false);
                try {
                  window.localStorage.setItem("nz_seen_auction_layer", "1");
                } catch {
                  /* 저장 실패 — 다음 방문에 점이 다시 보일 뿐 */
                }
              }
            }}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-body transition-colors ${
              showAuctions
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="gavel" size={14} className="inline align-middle" /> 공매
            {/* [946] '지금 새로 올라옴' 신호 = 브랜드 주홍 */}
            {auctionChipIsNew && (
              <span
                aria-hidden
                className="pulse-dot ml-1 align-middle"
                style={{ color: "var(--brand-red)" }}
              />
            )}
          </button>
          {/* [943 · #96] 학교·지하철 POI — 공공데이터 표준데이터 */}
          <button
            type="button"
            aria-pressed={showSchools}
            onClick={() => setShowSchools((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-body transition-colors ${
              showSchools
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="school" size={14} className="inline align-middle" /> 학교
          </button>
          <button
            type="button"
            aria-pressed={showStations}
            onClick={() => setShowStations((v) => !v)}
            className={`chip whitespace-nowrap px-2.5 py-1.5 t-body transition-colors ${
              showStations
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            <Icon name="train" size={14} className="inline align-middle" /> 지하철
          </button>
            </div>
        {/* [1027] 바탕 지도 — 일반/위성은 둘 중 하나, 지적편집도는 그 위에 얹는 선(따로 켜고 끈다).
            지도를 못 그린 폴백 화면에서는 바꿀 바탕이 없어 비활성. */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="바탕 지도">
          <span className="basis-full t-caption font-bold text-text-2">바탕 지도</span>
          {(
            [
              ["normal", "일반"],
              ["satelliteOnly", "위성"],
              ["satellite", "겹쳐보기"],
              ["terrain", "지형"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={baseMap === key}
              disabled={mapFallback}
              onClick={() => setBaseMap(key)}
              className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors disabled:opacity-40 ${
                baseMap === key
                  ? "border border-primary bg-primary-soft font-bold text-primary"
                  : "border border-line bg-surface text-text-2"
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={showCadastral}
            disabled={mapFallback}
            onClick={() => setShowCadastral((v) => !v)}
            className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors disabled:opacity-40 ${
              showCadastral
                ? "border border-primary bg-primary-soft font-bold text-primary"
                : "border border-line bg-surface text-text-2"
            }`}
          >
            지적편집도
          </button>
        </div>
        {/* [1213 · 지도 합치기] 정비사업 걸러 보기는 필터 패널로 옮겼다(정비사업 지도 /redevelopment 의 지도도 여기로 합침) */}
        {/* [940] 구 버블 지표 전환 — 넓은 줌의 구 단위 버블에 어떤 숫자를 띄울지.
            단지 줌·전세 모드에서는 구 버블 자체가 숨으므로 비활성으로 보여 준다. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="basis-full t-caption font-bold text-text-2">구 표시</span>
          {(
            [
              ["avg", "평균가"],
              ["perM2", "㎡당"],
              ["jeonse", "전세가율"],
              ["temp", "온도"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={regionMetric === key}
              disabled={txType === "rent"}
              onClick={() => setRegionMetric(key)}
              className={`chip whitespace-nowrap px-2 py-1 t-caption transition-colors disabled:opacity-40 ${
                regionMetric === key
                  ? "border border-primary bg-primary-soft font-bold text-primary"
                  : "border border-line bg-surface text-text-2"
              }`}
            >
              {label}
            </button>
          ))}
          {txType === "rent" && (
            <span className="t-caption text-text-3">전세 모드 · 구 표시 숨김</span>
          )}
        </div>
        {/* [1102] 단지 마커에 적을 값 — 거르는 조건이 아니라 보이는 방식이라 "구 표시" 옆으로(단지 조건 절에서 옮김) */}
        <FilterChipGroup
          label="마커에 표시"
          options={MARKER_METRIC_OPTIONS.map((o) => ({ key: o.key, label: o.label }))}
          valueKey={markerMetric}
          onSelect={(k) => setMarkerMetric(parseMetric(k))}
        />
          </div>
        )}
        {/* [1215 간결] 폰 범례 — 지도 위 알약 대신 여기 한 칸(접지 않음). md+ 는 좌하단 범례 카드 그대로(패널이 열리면 카드는 접힌다) */}
        <div className="flex flex-col gap-1.5 border-t border-line pt-2 md:hidden" data-testid="map-phone-legend">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 t-caption text-text-1">
            <span className="font-bold text-text-2">범례</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[9px] w-[9px] shrink-0 rounded-sm bg-primary" />
              임장한 단지
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[9px] w-[9px] shrink-0 rounded-sm border border-line-strong bg-surface" />
              미방문
            </span>
            {txType === "rent" && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: JEONSE_MARKER_COLOR }} />
                전세 평균 보증금
              </span>
            )}
          </div>
          {txType !== "rent" && showPriceOverlay && (
            <div className="flex flex-col gap-1">
              <div className="flex overflow-hidden rounded-sm">
                {PRICE_TIERS.map((t) => (
                  <span key={t.slug} className="h-2 flex-1" style={{ background: t.color }} title={t.label} />
                ))}
              </div>
              <span className="t-caption text-text-2">{PRICE_LEGEND_BASIS}</span>
            </div>
          )}
          {showRedevelopment && redevLegend.length > 0 && (
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {redevLegend.map((it) => (
                <span key={it.label} className="inline-flex items-center gap-1.5 t-caption text-text-1">
                  <span className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: it.color }} />
                  <span className="whitespace-nowrap">{it.label}</span>
                </span>
              ))}
            </div>
          )}
          <span className="t-caption text-text-3">{zoomCaption(zoom, level)}</span>
        </div>
        <FooterNote label="지도 레이어" as="p" className="t-caption text-text-3">
          정비사업 = 공개 자료 참고값 · 단계는 구청 고시
          {showSupply && supplyItems.length > 0
            ? ` · 입주 예정 ${supplyItems.length}곳${supplyUncoordinated > 0 ? `(좌표 준비 ${supplyUncoordinated})` : ""} · 청약홈 공고`
            : ""}
          {showAuctions && auctionItems.length > 0
            ? ` · 공매 = 구 중심 건수${auctionsUncharted > 0 ? `(지도 밖 ${auctionsUncharted}건 제외)` : ""}`
            : ""}
        </FooterNote>
      </div>
      {/* [1213] 지도 도구 — 예전 칩 줄의 반경 · 거리. 켜면 패널을 닫아 지도를 바로 찍을 수 있게 한다(끝내기는 도구 카드에). */}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className="t-sub font-bold text-text-2">지도 도구</span>
        <button
          type="button"
          aria-pressed={radiusMode}
          onClick={() => {
            setMeasureMode(false);
            setMeasurePoints([]);
            setSelectedMeasureIdx(null);
            setMeasureRelocate(false);
            if (radiusMode) setRadiusCenter(null);
            setRadiusMode(!radiusMode);
            if (!radiusMode) setFiltersExpanded(false);
          }}
          className="map-chip"
        >
          반경
        </button>
        <button
          type="button"
          aria-pressed={measureMode}
          onClick={() => {
            setRadiusMode(false);
            setRadiusCenter(null);
            if (measureMode) {
              setMeasurePoints([]);
              setSelectedMeasureIdx(null);
              setMeasureRelocate(false);
              setRouteResult(null);
            }
            setMeasureMode(!measureMode);
            if (!measureMode) setFiltersExpanded(false);
          }}
          className="map-chip"
        >
          거리
        </button>
      </div>
      <div className="flex items-center justify-between border-t border-line pt-2.5">
        {/* [1218 · 36] 칩 줄의 "초기화"를 걷었다 — 푸는 길은 여기 하나(필터 · 단지 조건 · 정비사업 조건 모두) */}
        {filterActive ? (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex min-h-[40px] items-center t-sub font-bold text-text-3 underline md:min-h-6"
          >
            초기화
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={() => setFiltersExpanded(false)}
          /* [1232 · E10] 필터 패널을 닫는 단추 32px → 40px(폰 탭 면 · 옆 "초기화"와 같은 높이) */
          className="btn-primary inline-flex min-h-10 items-center rounded-lg px-4 t-sub md:min-h-8"
        >
          {/* [1102] 조건은 고르는 즉시 걸린다 — 이 단추는 패널을 닫고 지도를 본다. 넓게 볼 때 "단지 0 적용"은 거짓말처럼 읽혔다 */}
          {filteredDanji.length > 0 ? `단지 ${filteredDanji.length.toLocaleString("ko-KR")}곳 보기` : "지도 보기"}
        </button>
      </div>
    </div>
  ) : null;

  /* ===== 서버 클러스터링 상태 — 낮은 줌에서 42k 단지를 그리드 집계로 표시 ===== */
  const [clusterMode, setClusterMode] = useState<"points" | "clusters">("points");
  const [clusters, setClusters] = useState<ClusterItem[]>([]);
  /** C1 — 화면에 칠한 색의 출처(최근 계약월·건수). 범례가 이 값을 그대로 읽는다. */
  const [priceMeta, setPriceMeta] = useState<PriceMeta>(EMPTY_PRICE_META);
  /** item5 — 마지막 클러스터 조회 결과. "빈 결과"와 "조회 실패"를 구분해 안내한다. */
  const [clusterFetchStatus, setClusterFetchStatus] = useState<"idle" | "ok" | "error">(
    "idle",
  );
  /* 포인트 300개 상한 절단 여부 — 조용한 절단은 "이게 전부"라는 거짓이 된다 */
  const [pointsTruncated, setPointsTruncated] = useState(false);
  /** item5 — 현재 뷰포트(빈 지도 판정에 사용). idle 마다 갱신 */
  const [viewBounds, setViewBounds] = useState<MapIdleInfo["bounds"]>(null);
  const fetchTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // 거래유형(매매/전세) 최신값 참조 + 마지막 idle 정보(토글 변경 시 재조회용)
  const txTypeRef = useRef(txType);
  txTypeRef.current = txType;
  const lastIdleRef = useRef<{ bounds: NonNullable<MapIdleInfo["bounds"]>; zoom: number } | null>(
    null,
  );

  /* ===== 인기 단지 패널 상태 ===== */
  const [popular, setPopular] = useState<PopularItem[]>([]);
  /** "viewport" = 보이는 영역 기준, "nationwide" = 줌아웃(전국) */
  const [popularScope, setPopularScope] = useState<"viewport" | "nationwide">("nationwide");
  /* 조회 실패를 빈 목록으로 그리지 않기 위한 상태. 빈 목록과 실패는 다른 사실이다 —
     전자는 "이 지역엔 단지가 없다", 후자는 "우리가 못 읽었다". */
  const [popularFailed, setPopularFailed] = useState(false);
  const [popularLoading, setPopularLoading] = useState(true);
  /* 순위 막대의 기준값 — 1위 건수. 0이면 막대를 그리지 않는다. */
  const popularMax = popular.length > 0 ? Math.max(...popular.map((p) => p.recentTradeCount)) : 0;

  /* [1222 · 23] 폰 목록 = 보이는 지도 화면. 화면 기준(popularScope "viewport")일 때 인기 단지(10곳) 뒤에 화면 안 단지 점(extraPoints ·
     클러스터 API 가 이미 준 값 — 새 조회 없음)을 마커와 같은 조건(범위 · 단지 조건 · 출퇴근)으로 이어 붙이고, 정렬(거래 많은 순 / 가격순)을 건다.
     목록을 열었을 때만 계산한다 — 지도를 끌 때마다(포인트 최대 300) 다시 만들지 않게. */
  const mobileListDanji = useMemo((): DanjiItem[] => {
    if (mobileView !== "list") return filteredDanji;
    let pool: DanjiItem[] = filteredDanji;
    if (popularScope === "viewport" && viewBounds && extraPoints.length > 0) {
      const applyRange = rangeActive && txType !== "rent";
      pool = appendViewportPoints(pool, extraPoints, viewBounds, pointToListItem, (pt) => {
        if (
          applyRange &&
          !(
            withinSel(pt.avgPriceManwon ?? null, ranges.price) &&
            withinSel(pt.avgAreaM2 ?? null, ranges.area) &&
            withinSel(pt.buildYear ?? null, ranges.year) &&
            withinSel(pt.households ?? null, ranges.households)
          )
        )
          return false;
        if (cxOn && !passesCx(pt, cx, { price: txType !== "rent" })) return false;
        if (commuteActive && commuteMinutes !== null && commuteThreshold !== null) {
          const m = commuteMinutes.get(pt.id);
          if (m === undefined || m > commuteThreshold) return false;
        }
        return true;
      });
    }
    return sortMobileList(pool, listSort);
  }, [mobileView, filteredDanji, popularScope, viewBounds, extraPoints, rangeActive, txType, ranges, cxOn, cx, commuteActive, commuteMinutes, commuteThreshold, listSort]);
  const listLimit =
    listPage && listPage.source === mobileListDanji ? listPage.limit : MAP_LIST_PAGE_SIZE;
  const visibleDanji =
    mobileListDanji.length > listLimit ? mobileListDanji.slice(0, listLimit) : mobileListDanji;
  const listRemaining = mobileListDanji.length - visibleDanji.length;
  const popularTimerRef = useRef<number | null>(null);
  const popularAbortRef = useRef<AbortController | null>(null);

  /* ===== 매물 레이어 fetch/refs (상태 선언은 상단) ===== */
  const showListingsRef = useRef(showListings);
  showListingsRef.current = showListings;
  /* [1053] 마지막 뷰포트는 lastIdleRef(bounds + zoom) 하나만 — 매물 요청도 줌별 격자로 스냅한다 */
  const listingTimerRef = useRef<number | null>(null);
  const listingAbortRef = useRef<AbortController | null>(null);
  // 거래유형을 최신값으로 참조 (콜백 재생성 없이 type 파라미터 반영)
  /* [1102] 매물 거래유형 = 위 세그먼트(topTradeKey) 하나. 패널의 "거래유형 (매물)" 칩 줄(전체 · 매매 · 전세 · 월세)은
     세그먼트와 같은 말을 한 번 더 했고, 둘이 어긋날 수 있었다(세그먼트 매매 · 매물 전체). */
  const listingTradeRef = useRef(topTradeKey);
  listingTradeRef.current = topTradeKey;
  const propertyKindRef = useRef(propertyKindKey);
  propertyKindRef.current = propertyKindKey;
  const roomsKeyRef = useRef(roomsKey);
  roomsKeyRef.current = roomsKey;
  const bathroomsKeyRef = useRef(bathroomsKey);
  bathroomsKeyRef.current = bathroomsKey;
  const parkingKeyRef = useRef(parkingKey);
  parkingKeyRef.current = parkingKey;

  const fetchListings = useCallback((bounds: NonNullable<MapIdleInfo["bounds"]>, mapZoom: number) => {
    if (listingTimerRef.current !== null) window.clearTimeout(listingTimerRef.current);
    listingTimerRef.current = window.setTimeout(() => {
      listingAbortRef.current?.abort();
      const controller = new AbortController();
      listingAbortRef.current = controller;
      /* [1053] 클러스터와 같은 격자로 스냅 — URL 이 같아야 s-maxage=60 CDN 캐시를 같이 쓴다.
         격자가 화면보다 넓어 화면 밖 매물이 조금 더 올 수 있지만 마커는 화면 밖에 그려질 뿐이다. */
      const snapped = snapViewportBounds(bounds, mapZoom);
      const params = new URLSearchParams({
        swLat: snapped.swLat,
        swLng: snapped.swLng,
        neLat: snapped.neLat,
        neLng: snapped.neLng,
      });
      const tradeType = LISTING_TRADE_OPTIONS.find((o) => o.key === listingTradeRef.current)?.type;
      if (tradeType) params.set("type", tradeType);
      const kind = PROPERTY_KIND_OPTIONS.find((o) => o.key === propertyKindRef.current)?.kind;
      if (kind) params.set("kind", kind);
      const roomsMin = ROOM_OPTIONS.find((o) => o.key === roomsKeyRef.current)?.min;
      if (roomsMin != null) params.set("roomsMin", String(roomsMin));
      const bathroomsMin = BATH_OPTIONS.find((o) => o.key === bathroomsKeyRef.current)?.min;
      if (bathroomsMin != null) params.set("bathroomsMin", String(bathroomsMin));
      const parkingMin = PARKING_OPTIONS.find((o) => o.key === parkingKeyRef.current)?.min;
      if (parkingMin != null) params.set("parkingMin", String(parkingMin));
      fetch(`/api/map/listings?${params.toString()}`, { signal: controller.signal })
        .then(
          (res) =>
            res.ok
              ? (res.json() as Promise<{
                  items: MapListingItem[];
                  detailFiltersSupported?: boolean;
                }>)
              : null,
        )
        .then((json) => {
          if (controller.signal.aborted) return;
          if (!json) {
            setListingFetchStatus("error");
            return;
          }
          setListingItems(Array.isArray(json.items) ? json.items : []);
          setListingFetchStatus("ok");
          if (typeof json.detailFiltersSupported === "boolean") {
            setDetailFiltersSupported(json.detailFiltersSupported);
          }
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setListingFetchStatus("error");
        });
    }, LISTING_FETCH_DEBOUNCE_MS);
  }, []);

  // 토글 ON: 마지막 뷰포트로 즉시 로드 / OFF: 매물 마커 비우고 진행 중 요청 취소
  useEffect(() => {
    if (showListings) {
      const last = lastIdleRef.current;
      if (last) fetchListings(last.bounds, last.zoom);
    } else {
      if (listingTimerRef.current !== null) window.clearTimeout(listingTimerRef.current);
      listingAbortRef.current?.abort();
      setListingItems([]);
      setListingFetchStatus("idle");
    }
  }, [showListings, fetchListings]);

  // 매물 필터 변경 → 레이어가 켜져 있으면 서버 재조회
  useEffect(() => {
    const last = lastIdleRef.current;
    if (showListings && last) fetchListings(last.bounds, last.zoom);
  }, [
    topTradeKey,
    propertyKindKey,
    roomsKey,
    bathroomsKey,
    parkingKey,
    showListings,
    fetchListings,
  ]);

  /** 클러스터/포인트 조회 예약 — 디바운스 후 현재 거래유형(매매/전세)으로 요청 */
  const scheduleClusterFetch = useCallback(
    (bounds: NonNullable<MapIdleInfo["bounds"]>, mapZoom: number) => {
      if (fetchTimerRef.current !== null) window.clearTimeout(fetchTimerRef.current);
      fetchTimerRef.current = window.setTimeout(() => {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        /* 뷰포트를 줌별 격자에 스냅(밖으로 확장)해 URL 을 정규화한다.
           원시 bounds 는 픽셀 단위로 연속 변동해 팬 한 번마다 URL 이 달라지고,
           s-maxage=300 CDN 캐시가 사실상 한 번도 재사용되지 못했다 — 같은
           동네를 보는 사용자들이 전부 오리진 DB 를 때렸다. 스냅 격자는 항상
           원래 뷰포트를 포함하므로(밖으로 내림/올림) 화면에 빠지는 마커는 없다.
           [1053] 격자 계산은 snapViewportBounds 한 군데 — 인기·분포·매물 요청도 같은 격자를 쓴다. */
        const snapped = snapViewportBounds(bounds, mapZoom);
        const params = new URLSearchParams({
          minLat: snapped.swLat,
          maxLat: snapped.neLat,
          minLng: snapped.swLng,
          maxLng: snapped.neLng,
          zoom: String(mapZoom),
        });
        if (txTypeRef.current === "rent") params.set("type", "rent");
        fetch(`/api/map/clusters?${params.toString()}`, { signal: controller.signal })
          .then((res) => (res.ok ? (res.json() as Promise<ClustersResponse>) : null))
          .then((json) => {
            if (controller.signal.aborted) return;
            if (!json) {
              // HTTP 오류 — 기존 마커는 유지하되, 빈 결과 안내와 구분되는 실패 상태 기록
              setClusterFetchStatus("error");
              return;
            }
            setClusterMode(json.mode);
            setClusters(Array.isArray(json.clusters) ? json.clusters : []);
            setExtraPoints(Array.isArray(json.points) ? json.points : []);
            setPriceMeta(json.priceMeta ?? EMPTY_PRICE_META);
            setPointsTruncated(Boolean(json.truncated));
            setClusterFetchStatus("ok");
          })
          .catch(() => {
            // 실패 시 기존 마커 유지 — 상태만 오류로 (abort 는 오류 아님)
            if (!controller.signal.aborted) setClusterFetchStatus("error");
          });
      }, CLUSTER_FETCH_DEBOUNCE_MS);
    },
    [],
  );

  /**
   * 보이는 영역의 인기 단지 재조회.
   * 줌이 POPULAR_NATIONWIDE_MAX_ZOOM 이하면 화면이 너무 넓어 "이 지역"이라 부를 수
   * 없으므로 범위를 빼고 전국 기준으로 받는다(소유자 요청: 줌아웃 시 전국 인기).
   */
  const schedulePopularFetch = useCallback(
    (bounds: NonNullable<MapIdleInfo["bounds"]> | null, mapZoom: number) => {
      if (popularTimerRef.current !== null) window.clearTimeout(popularTimerRef.current);
      popularTimerRef.current = window.setTimeout(() => {
        popularAbortRef.current?.abort();
        const controller = new AbortController();
        popularAbortRef.current = controller;
        const useBounds = bounds !== null && mapZoom > POPULAR_NATIONWIDE_MAX_ZOOM;
        type PopularJson = { scope: "viewport" | "nationwide"; items: PopularItem[] };
        /* [1053] snap=true: 클러스터와 같은 격자 범위(CDN 캐시 재사용) · false: 원시 화면 범위(예전 요청) */
        const load = (snap: boolean): Promise<PopularJson> => {
          const qs = new URLSearchParams({
            limit: String(useBounds && snap ? POPULAR_SNAPPED_FETCH_LIMIT : POPULAR_LIMIT),
          });
          if (useBounds && bounds) {
            const b = snap
              ? snapViewportBounds(bounds, mapZoom)
              : {
                  swLat: String(bounds.swLat),
                  swLng: String(bounds.swLng),
                  neLat: String(bounds.neLat),
                  neLng: String(bounds.neLng),
                };
            qs.set("minLat", b.swLat);
            qs.set("maxLat", b.neLat);
            qs.set("minLng", b.swLng);
            qs.set("maxLng", b.neLng);
          }
          // 상세 필터 범위를 그대로 서버 조건으로 — 클라이언트에서 자르지 않는다
          // (화면에 안 온 단지는 클라이언트가 걸러 봐야 알 수 없다).
          const r = rangesRef.current;
          const put = (k: string, v: number | null) => {
            if (v !== null) qs.set(k, String(v));
          };
          put("priceMin", r.price[0]); put("priceMax", r.price[1]);
          put("areaMin", r.area[0]);   put("areaMax", r.area[1]);
          put("yearMin", r.year[0]);   put("yearMax", r.year[1]);
          put("hhMin", r.households[0]); put("hhMax", r.households[1]);
          return fetch(`/api/map/popular?${qs.toString()}`, { signal: controller.signal }).then((res) =>
            res.ok ? (res.json() as Promise<PopularJson>) : Promise.reject(new Error(String(res.status))),
          );
        };
        setPopularLoading(true);
        load(true)
          .then((j): PopularJson | Promise<PopularJson> => {
            if (!useBounds || !bounds || j.scope !== "viewport") return j;
            /* [1053] 격자 → 실제 화면 안만, 서버 순위 그대로 POPULAR_LIMIT 개 */
            const all = Array.isArray(j.items) ? j.items : [];
            const inView = all.filter(
              (it) =>
                it.lat >= bounds.swLat &&
                it.lat <= bounds.neLat &&
                it.lng >= bounds.swLng &&
                it.lng <= bounds.neLng,
            );
            /* 격자 상위 30곳이 꽉 찼는데 화면 안이 10곳 미만이면, 순위 밖에 화면 안 단지가 더 있을 수
               있다(한산한 화면 옆에 붐비는 동네) — 이때만 원시 범위로 한 번 더 묻는다. */
            if (inView.length < POPULAR_LIMIT && all.length >= POPULAR_SNAPPED_FETCH_LIMIT) {
              return load(false);
            }
            return { ...j, items: inView.slice(0, POPULAR_LIMIT) };
          })
          .then((j) => {
            if (controller.signal.aborted) return;
            const items = Array.isArray(j.items) ? j.items : [];
            setPopular(items);
            setPopularScope(j.scope === "viewport" ? "viewport" : "nationwide");
            setPopularFailed(false);
            setPopularLoading(false);
            /* 뷰포트: 좌측 목록을 뷰포트 단지로 교체. 전국: 뷰포트 목록 비워 SSR 시드 복귀 */
            if (j.scope === "viewport") {
              setViewportDanji(
                items
                  .filter(
                    (it) =>
                      Number.isFinite(it.lat) &&
                      Number.isFinite(it.lng) &&
                      it.id &&
                      it.name,
                  )
                  .map((it): DanjiItem => {
                    const avgWon =
                      it.avgPriceManwon != null && Number.isFinite(it.avgPriceManwon)
                        ? Math.round(it.avgPriceManwon * 10_000)
                        : null;
                    const priceLabel =
                      it.avgPriceManwon != null && it.avgPriceManwon >= 10_000
                        ? `${(it.avgPriceManwon / 10_000).toFixed(1)}억`
                        : it.avgPriceManwon != null
                          ? `${Math.round(it.avgPriceManwon).toLocaleString("ko-KR")}만`
                          : "—";
                    return {
                      id: it.id,
                      name: it.name,
                      note: null,
                      meta: it.regionName || "",
                      price: priceLabel,
                      delta: "",
                      deltaTone: "flat",
                      size:
                        it.avgAreaM2 != null
                          ? `${Math.round(it.avgAreaM2)}㎡`
                          : "",
                      lat: it.lat,
                      lng: it.lng,
                      avgPriceWon: avgWon,
                      momPct: null,
                      areaM2: it.avgAreaM2,
                      buildYear: it.buildYear,
                      households: it.households,
                      buildingType: null,
                      trades: [],
                      latestYm: null,
                      latestDealCount: it.recentTradeCount || null,
                    };
                  }),
              );
            } else {
              setViewportDanji([]);
            }
          })
          .catch((e) => {
            if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
            /* 직전 목록을 지우지 않는다 — 한 번 실패했다고 화면이 비어 버리면
               사용자는 "이 지역엔 단지가 없다"로 읽는다. 실패 표시만 켠다. */
            setPopularFailed(true);
            setPopularLoading(false);
          });
      }, POPULAR_FETCH_DEBOUNCE_MS);
    },
    [],
  );

  /**
   * 뷰포트 분포(막대그래프) 재조회.
   * 필터를 **걸기 전** 분포를 받는다 — 필터 후 분포를 그리면 손잡이를 좁힐수록
   * 막대가 사라져 되돌릴 기준을 잃는다.
   */
  /* [1053] 예전엔 지도 idle 마다 **즉시**(디바운스 없이) 불렀고, 패널이 닫혀 있어도 불렀다 —
     분포는 패널 안 막대그래프에만 쓰이는데 팬 한 번마다 map_filter_facets 집계가 돌았다.
     이제 ① 패널이 닫혀 있으면 조회하지 않고 "낡음"만 표시 ② 열려 있으면 디바운스 후 조회
     ③ 패널을 여는 순간(아래 effect) 낡았으면 마지막 뷰포트로 즉시 한 번. 범위는 클러스터와 같은
     격자로 스냅해 CDN 캐시를 같이 쓴다(분포는 화면보다 조금 넓은 격자 기준이 된다 — 손잡이
     위치를 고르는 막대라 그 정도 차이는 판단을 바꾸지 않는다). */
  const fetchFacets = useCallback(
    (bounds: NonNullable<MapIdleInfo["bounds"]> | null, mapZoom: number, immediate = false) => {
      if (facetsTimerRef.current !== null) {
        window.clearTimeout(facetsTimerRef.current);
        facetsTimerRef.current = null;
      }
      if (!filtersExpandedRef.current) {
        facetsStaleRef.current = true;
        return;
      }
      const run = () => {
        facetsTimerRef.current = null;
        facetsStaleRef.current = false;
        facetsAbortRef.current?.abort();
        const controller = new AbortController();
        facetsAbortRef.current = controller;
        const useBounds = bounds !== null && mapZoom > POPULAR_NATIONWIDE_MAX_ZOOM;
        const qs = new URLSearchParams({ buckets: "24" });
        if (useBounds && bounds) {
          const snapped = snapViewportBounds(bounds, mapZoom);
          qs.set("minLat", snapped.swLat);
          qs.set("maxLat", snapped.neLat);
          qs.set("minLng", snapped.swLng);
          qs.set("maxLng", snapped.neLng);
        }
        fetch(`/api/map/facets?${qs.toString()}`, { signal: controller.signal })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((j: MapFacets) => {
            if (controller.signal.aborted) return;
            setFacets(j);
            setFacetsFailed(false);
          })
          .catch(() => {
            /* 분포를 못 받으면 슬라이더를 그리지 않는다(HistogramRangeSlider 가
               축이 성립하지 않으면 안내 문구로 대체). 직전 분포는 지우지 않는다.
               [1053] 다음에 패널을 열 때 다시 묻도록 낡음으로 남긴다. */
            if (controller.signal.aborted) return;
            facetsStaleRef.current = true;
            setFacetsFailed(true);
          });
      };
      if (immediate) run();
      else facetsTimerRef.current = window.setTimeout(run, FACETS_FETCH_DEBOUNCE_MS);
    },
    [],
  );

  /* 첫 진입 — 지도 idle 이 오기 전에도 패널이 비어 있지 않도록 전국 기준으로 먼저 채운다.
     [1053] 분포는 아래 패널 effect 가 맡는다(패널이 열린 채 진입하면 그 effect 가 바로 받는다). */
  useEffect(() => {
    schedulePopularFetch(null, 0);
  }, [schedulePopularFetch]);

  /* [1053] 필터 패널을 열면 — 닫혀 있는 동안 지나간 뷰포트가 있으면(낡음) 마지막 뷰포트로 즉시
     한 번 받는다(지도 idle 전이면 전국 기준). 닫으면 대기 중인 분포 조회를 버린다. */
  useEffect(() => {
    if (!filtersExpanded) {
      if (facetsTimerRef.current !== null) {
        window.clearTimeout(facetsTimerRef.current);
        facetsTimerRef.current = null;
        facetsStaleRef.current = true;
      }
      return;
    }
    if (!facetsStaleRef.current) return;
    const last = lastIdleRef.current;
    fetchFacets(last?.bounds ?? null, last?.zoom ?? 0, true);
  }, [filtersExpanded, fetchFacets]);

  /* 손잡이를 놓으면 목록을 다시 받는다(분포는 그대로 — 위 주석 참고). */
  useEffect(() => {
    const last = lastIdleRef.current;
    schedulePopularFetch(last?.bounds ?? null, last?.zoom ?? 0);
  }, [ranges, schedulePopularFetch]);

  /* 지도 상태 → URL 동기화 — 중심·줌을 ?lat&lng&z 로 써 두면 지금 보는 화면을
     그대로 공유·북마크할 수 있다(여태 지도 상태는 공유 불가였다). 이름 기반
     파라미터(region·district·q)와 진입 전용(complexId·noteId·apt)은 지우는 게
     맞다 — 서버에서 이름 해석이 좌표보다 이기므로, 남겨 두면 팬 해서 옮긴
     화면을 공유해도 다시 원래 지역으로 튕긴다. 필터(type·priceMin/Max)는 유지. */
  const urlSyncTimerRef = useRef<number | null>(null);
  /* [1215] 고른 단지를 주소에 — ?complexId=(진입 파라미터와 같은 이름 · MapClientLazy 가 읽어 시트를 연다) · ?apt=(이름).
     주소를 그대로 보내면 받은 사람도 같은 단지 시트로 열린다. 시트를 닫으면 지운다. */
  const urlComplexRef = useRef<{ id: string; name: string } | null>(null);
  urlComplexRef.current = infoComplex;
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const before = sp.toString();
      writeComplexParams(sp, infoComplex);
      const after = sp.toString();
      if (after !== before) {
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${after ? `?${after}` : ""}`);
      }
    } catch {
      /* replaceState 불가 환경 — 공유만 조용히 비활성 */
    }
  }, [infoComplex]);
  const syncUrl = useCallback((lat: number, lng: number, z: number) => {
    if (urlSyncTimerRef.current !== null) window.clearTimeout(urlSyncTimerRef.current);
    urlSyncTimerRef.current = window.setTimeout(() => {
      try {
        const sp = new URLSearchParams(window.location.search);
        for (const k of ["region", "district", "q", "complexId", "noteId", "apt", "from", "ai", "quota"]) {
          sp.delete(k);
        }
        writeComplexParams(sp, urlComplexRef.current);
        sp.set("lat", lat.toFixed(5));
        sp.set("lng", lng.toFixed(5));
        sp.set("z", String(Math.round(z)));
        window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
      } catch {
        /* replaceState 불가 환경 — 공유 기능만 조용히 비활성 */
      }
    }, 800);
  }, []);

  /* [968 · 24] 손으로 끌기·핀치 시작 — 모바일이면 크롬을 접는다(NaverMap dragstart/pinchstart) */
  const handleMapInteractionStart = useCallback(() => dispatchChrome("dragstart"), [dispatchChrome]);

  const handleMapIdle = useCallback(
    (info: MapIdleInfo) => {
      /* [968 · 24] 지도가 멈췄다 — 접혀 있었다면 1.2초 뒤 크롬 복원 타이머 */
      dispatchChrome("idle");
      /* [1008 · M] 지도의 실제 중심·축척을 state 로 — 끌기·핀치·휠로 옮긴 자리가 기준이 된다.
         예전엔 state 가 마지막 "프로그램 이동" 값에 머물러 ＋/－ 를 누르면 그 자리로 되돌아갔고
         (소유자 제보), 핀치 12 → － 가 9 로 세 칸 튀었다. 같은 단지를 다시 골라도 state 가 같은
         값이라 지도가 안 움직이는 일도 이걸로 막힌다. 값이 같으면 이전 값을 그대로 돌려줘
         (syncCenterState·syncLevelState) 아래 setViewBounds 가 만드는 렌더 외에 늘지 않는다. */
      setCenter((prev) => syncCenterState(prev, info.center));
      setLevel((prev) => syncLevelState(prev, info.zoom));
      const bounds = info.bounds;
      if (!bounds) return;
      lastIdleRef.current = { bounds, zoom: info.zoom };
      setViewBounds(bounds);
      if (showListingsRef.current) fetchListings(bounds, info.zoom);
      scheduleClusterFetch(bounds, info.zoom);
      schedulePopularFetch(bounds, info.zoom);
      // [1053] 패널이 닫혀 있으면 조회하지 않고 낡음만 표시 · 열려 있으면 디바운스
      fetchFacets(bounds, info.zoom);
      // 중심 = 뷰포트 사각형의 중점 (idle 시점 기준)
      syncUrl((bounds.swLat + bounds.neLat) / 2, (bounds.swLng + bounds.neLng) / 2, info.zoom);
    },
    [fetchListings, scheduleClusterFetch, schedulePopularFetch, fetchFacets, syncUrl, dispatchChrome],
  );

  // 매매/전세 토글 변경 → 마지막 뷰포트로 즉시 재조회
  useEffect(() => {
    if (lastIdleRef.current) {
      scheduleClusterFetch(lastIdleRef.current.bounds, lastIdleRef.current.zoom);
    }
  }, [txType, scheduleClusterFetch]);

  useEffect(
    () => () => {
      if (fetchTimerRef.current !== null) window.clearTimeout(fetchTimerRef.current);
      abortRef.current?.abort();
      if (listingTimerRef.current !== null) window.clearTimeout(listingTimerRef.current);
      listingAbortRef.current?.abort();
      commuteAbortRef.current?.abort();
      if (popularTimerRef.current !== null) window.clearTimeout(popularTimerRef.current);
      popularAbortRef.current?.abort();
      if (urlSyncTimerRef.current !== null) window.clearTimeout(urlSyncTimerRef.current);
    },
    [],
  );

  // 출퇴근(#10): 회사 주소 제출 → /api/map/commute 로 (범위 필터된) 단지 소요시간 추정.
  // 임계값(commuteKey) 변경은 재조회 없이 클라 필터만 갱신하므로 deps 에서 제외.
  useEffect(() => {
    const q = officeQuery.trim();
    commuteAbortRef.current?.abort();
    if (!q) {
      setCommuteMinutes(null);
      setCommuteBasis(null);
      setCommuteOfficeResolved(false);
      setCommuteError(null);
      setCommuteLoading(false);
      return;
    }
    const controller = new AbortController();
    commuteAbortRef.current = controller;
    setCommuteLoading(true);
    setCommuteError(null);
    const points = rangeFilteredDanji
      .slice(0, COMMUTE_MAX_POINTS)
      .map((d) => ({ id: d.id, lat: d.lat, lng: d.lng }));
    fetch("/api/map/commute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ office: q, points }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<CommuteResponse>) : null))
      .then((json) => {
        if (!json || controller.signal.aborted) return;
        setCommuteBasis(json.basis ?? null);
        if (!json.office) {
          setCommuteMinutes(null);
          setCommuteOfficeResolved(false);
          setCommuteError(json.error ?? "회사 위치 확인 실패 · 잠시 후 다시");
          return;
        }
        const map = new Map<string, number>();
        for (const r of json.results ?? []) {
          if (typeof r.id === "string" && Number.isFinite(r.minutes)) map.set(r.id, r.minutes);
        }
        setCommuteMinutes(map);
        setCommuteOfficeResolved(true);
        setCommuteError(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCommuteError("소요시간 불러오기 실패");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCommuteLoading(false);
      });
    return () => controller.abort();
  }, [officeQuery, rangeFilteredDanji]);

  // 매물 레이어 마커 — 단지(회색 시세 말풍선)와 구분되는 파란 알약 + 유형·가격 라벨.
  // avgPricePerM2 정의 → price marker 스타일, tierColor로 파란 강조, 부스트는 ★.
  const listingMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showListings) return [];
    return listingItems.map((l) => {
      const typeLabel = LISTING_TYPE_LABEL_MAP[l.listingType] ?? "매물";
      return {
        id: `listing:${l.id}`,
        lat: l.lat,
        lng: l.lng,
        label: typeLabel,
        priceLabel: `${typeLabel} ${l.priceLabel}`.trim(),
        avgPricePerM2: 1, // 시세 말풍선 스타일 강제
        tierColor: LISTING_MARKER_COLOR,
        favorite: l.boosted, // 부스트 매물 우선 노출(★)
        infoHtml: "",
      };
    });
  }, [showListings, listingItems]);

  /* ===== 정비사업 레이어 — 뷰포트 기반 로드(idle 마다 bbox 재조회) =====
     서버(app/api/redevelopment/projects)는 조회 실패를 일부러 503 으로 돌려준다.
     주석까지 달려 있다 — "items: [] 로 답하면 지도가 '이 영역에 정비사업이
     없다'고 그리게 되고, 그건 장애를 사실로 바꿔 말하는 것이다."

     그런데 여기서 `r.ok ? r.json() : { items: [] }` 로 그 503 을 정확히 빈
     배열로 되돌려 놓고 있었다. 서버가 막으려던 오해를 화면에서 되살린 셈이다.
     이제 실패는 실패로 들고 와서 마커 대신 안내를 띄운다. */
  /* 뷰포트 기반 재조회 — 예전엔 전국 3,000건을 토글 시 1회에 다 받았다(서버
     API 는 처음부터 bbox 를 지원했는데 클라이언트가 안 보냈다). 이제 다른
     레이어처럼 idle 뷰포트로 좁혀 받는다. 첫 idle 전(viewBounds null)엔 종전처럼
     bbox 없이 받아 빈 지도를 만들지 않는다. */
  useEffect(() => {
    if (!showRedevelopment) return;
    const b = viewBounds;
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      setRedevFailed(false);
      /* [1211 · 지도 반응] 다른 레이어처럼 격자에 스냅(밖으로 확장) — 조금 옮기면 같은 주소 · 같은 결과(CDN 캐시 · 위 같은 목록 유지).
         줌 대신 화면 폭으로 격자를 고른다(snapViewportBounds 와 같은 단계: 0.01 · 0.05 · 0.2°) */
      const snapped = b
        ? snapViewportBounds(b, b.neLng - b.swLng < 0.06 ? 15 : b.neLng - b.swLng < 0.6 ? 12 : 10)
        : null;
      const bbox = snapped ? `&bbox=${snapped.swLat},${snapped.swLng},${snapped.neLat},${snapped.neLng}` : "";
      fetch(`/api/redevelopment/projects?limit=2000&view=map${bbox}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((json: { items?: RedevelopmentProject[] }) => {
          if (controller.signal.aborted) return;
          /* [1211 · 지도 반응] 같은 구역 묶음이면 예전 배열을 그대로 둔다 — 새 배열이면 짝짓기(구역 × 도형) · 마커 2천 개 다시 만들기 ·
             겹침 정리가 지도를 멈출 때마다 처음부터 돌았다(조금 옮겨도 같은 구역이 대부분이다) */
          const nextItems = Array.isArray(json.items) ? json.items : [];
          setRedevItems((prev) => (sameRedevItems(prev, nextItems) ? prev : nextItems));
          setRedevFailed(false);
          setRedevLoaded(true);
        })
        .catch((e) => {
          if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
          setRedevFailed(true);
        });
    }, 500);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [showRedevelopment, viewBounds, layerRetry.redev]);

  /* [#74] 입주 예정 레이어 — 토글 ON 시 1회 로드(전국 좌표분 ≤ 수백 건, 일 1회 갱신
     데이터라 뷰포트 재조회가 필요 없다). 실패는 실패로 들고 와 안내로 말한다. */
  useEffect(() => {
    if (!showSupply) return;
    if (supplyItems.length > 0) return; // 세션 내 재로드 불필요 (일 단위 데이터)
    const controller = new AbortController();
    setSupplyFailed(false);
    fetch("/api/map/supply-markers", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(
        (json: {
          items?: Array<{
            lat: number;
            lng: number;
            name: string;
            region: string;
            moveInYm: string;
            households: number | null;
          }>;
          uncoordinated?: number;
        }) => {
          if (controller.signal.aborted) return;
          setSupplyItems(Array.isArray(json.items) ? json.items : []);
          setSupplyUncoordinated(Number(json.uncoordinated) || 0);
        },
      )
      .catch((e) => {
        if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
        setSupplyFailed(true);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSupply, layerRetry.supply]);

  /* [#130] 내 노트 로드 — 토글 ON 시 1회. 401 이면 로그인 안내로 말한다. */
  useEffect(() => {
    if (!showMyNotes) return;
    if (myNotes.length > 0 || myNotesState === "unauth") return;
    const controller = new AbortController();
    setMyNotesState("idle");
    fetch("/api/map/my-notes", { signal: controller.signal })
      .then(async (r) => {
        if (r.status === 401) {
          setMyNotesState("unauth");
          return { items: [] };
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((json: { items?: typeof myNotes }) => {
        if (controller.signal.aborted) return;
        setMyNotes(Array.isArray(json.items) ? json.items : []);
        setMyNotesLoaded(true);
      })
      .catch((e) => {
        if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
        setMyNotesState("failed");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMyNotes, layerRetry.mynotes]);

  const myNoteMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showMyNotes) return [];
    return myNotes.map((n) => ({
      id: `mynote:${n.id}`,
      lat: n.lat,
      lng: n.lng,
      label: n.title,
      /* [961] 내 임장노트 = 브랜드 핀(처마+온점). 노트가 쌓일수록 지도 위에 심볼이 퍼진다 */
      brandPin: true,
      infoHtml: `<div style="min-width:160px"><p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(n.title)}</p><p style="font-size:12px;color:var(--text-3);margin:3px 0 0">${escapeHtml(n.visitDate ?? "내 임장 기록")}${n.avgScore ? ` · 평점 ${n.avgScore}/5` : ""}</p><a href="/notes/${encodeURIComponent(n.id)}" style="font-size:12px;color:var(--primary);font-weight:700">노트 열기 →</a></div>`,
    }));
  }, [showMyNotes, myNotes]);

  /* [1023 · 지도] 관심 단지 로드 — 토글 ON 시 1회. 401 은 로그인 안내(내 노트와 같은 처리). 재시도는 layerRetry.watch */
  useEffect(() => {
    if (!showWatchlist) return;
    if (watchItems.length > 0 || watchState === "unauth") return;
    const controller = new AbortController();
    setWatchState("idle");
    fetch("/api/me/watchlist", { signal: controller.signal })
      .then(async (r) => {
        if (r.status === 401) {
          setWatchState("unauth");
          return { items: [] };
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((json: { items?: Array<{ complexId?: unknown; complexName?: unknown }> }) => {
        if (controller.signal.aborted) return;
        const items = Array.isArray(json.items) ? json.items : [];
        setWatchItems(
          items
            .filter((w) => typeof w.complexId === "string" && w.complexId)
            .map((w) => ({
              complexId: String(w.complexId),
              complexName: typeof w.complexName === "string" ? w.complexName : "",
            })),
        );
        setWatchLoaded(true);
      })
      .catch((e) => {
        if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
        setWatchState("failed");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWatchlist, layerRetry.watch]);

  /* 좌표는 지도가 이미 가진 것만 — SSR 시드 · 뷰포트 인기 · 클러스터 포인트. 못 붙인 수는 고지로 말한다. */
  const watchPlacement = useMemo(() => {
    if (!showWatchlist || watchItems.length === 0) return { placed: [], unplaced: 0 };
    return placeWatchItems(watchItems, [...danji, ...viewportDanji, ...extraPoints]);
  }, [showWatchlist, watchItems, danji, viewportDanji, extraPoints]);
  const watchSourceIds = useMemo(
    () => new Set(watchPlacement.placed.map((p) => p.sourceId)),
    [watchPlacement],
  );
  const watchMarkers = useMemo<MapMarkerData[]>(
    () =>
      watchPlacement.placed.map((p) => ({
        id: `watch:${p.complexId}`,
        lat: p.lat,
        lng: p.lng,
        label: p.name,
        favorite: true,
        pinColor: "var(--warning)",
        infoHtml: "",
      })),
    [watchPlacement],
  );

  /* [#136] 월세 전환 로드 — 토글 ON 시 1회 (6h 캐시 API) */
  useEffect(() => {
    if (!showRentShare) return;
    if (rentShareItems.length > 0) return;
    const controller = new AbortController();
    setRentShareFailed(false);
    fetch("/api/map/rent-share", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: { items?: typeof rentShareItems }) => {
        if (controller.signal.aborted) return;
        setRentShareItems(Array.isArray(json.items) ? json.items : []);
      })
      .catch((e) => {
        if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
        setRentShareFailed(true);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRentShare, layerRetry.rentshare]);

  const rentShareMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showRentShare) return [];
    const color = (share: number) =>
      share >= 60 ? "#b4571e" : share >= 40 ? "#c9861e" : share >= 25 ? "#7aa5ea" : "#3d6ad1";
    const manwon = (v: number | null) =>
      v && v > 0 ? `${Math.round(v / 10_000).toLocaleString("ko-KR")}만` : null;
    return rentShareItems.map((r) => ({
      id: `rentshare:${r.id}`,
      lat: r.lat,
      lng: r.lng,
      label: `${r.name} 월세 ${r.wolseShare}%`,
      pinColor: color(r.wolseShare),
      infoHtml: `<div style="min-width:170px"><p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(r.name)}</p><p style="font-size:12px;margin:3px 0 0;color:#333">월세 비중 <b>${r.wolseShare}%</b> · 표본 ${r.sample.toLocaleString()}건</p>${manwon(r.monthlyMedianKrw) ? `<p style=\"font-size:12px;color:var(--text-3);margin:2px 0 0\">월세 중앙값 ${manwon(r.monthlyMedianKrw)}</p>` : ""}<p style="font-size:10px;color:#aaa;margin:3px 0 0">최근 3개월 신고 · 갱신·신규 미구분</p></div>`,
    }));
  }, [showRentShare, rentShareItems]);

  /* [937] 공매 배지 로드 — 토글 ON 시 1회 (1h 캐시 API) */
  useEffect(() => {
    if (!showAuctions) return;
    if (auctionItems.length > 0) return;
    const controller = new AbortController();
    setAuctionsFailed(false);
    fetch("/api/map/auctions", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: { items?: typeof auctionItems; uncharted?: number }) => {
        if (controller.signal.aborted) return;
        setAuctionItems(Array.isArray(json.items) ? json.items : []);
        setAuctionsUncharted(typeof json.uncharted === "number" ? json.uncharted : 0);
        setAuctionsLoaded(true);
      })
      .catch((e) => {
        if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
        setAuctionsFailed(true);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAuctions, layerRetry.auctions]);

  /* [943] POI 로드 — 정비사업과 같은 뷰포트 재조회 패턴(idle 후 500ms 디바운스).
     둘 중 하나라도 켜져 있으면 한 번에 받는다(학교·역이 같은 API). */
  useEffect(() => {
    if (!showSchools && !showStations) return;
    const b = viewBounds;
    if (!b) return; // 첫 idle 전 — 뷰포트가 잡히면 다시 돈다
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      setPoiFailed(false);
      fetch(
        `/api/map/poi?swLat=${b.swLat}&swLng=${b.swLng}&neLat=${b.neLat}&neLng=${b.neLng}`,
        { signal: controller.signal },
      )
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((json: NonNullable<typeof poiData>) => {
          if (controller.signal.aborted) return;
          setPoiData(json);
        })
        .catch((e) => {
          if (controller.signal.aborted || (e as Error)?.name === "AbortError") return;
          setPoiFailed(true);
        });
    }, 500);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [showSchools, showStations, viewBounds, layerRetry.poi]);

  const schoolMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showSchools || !poiData) return [];
    return poiData.schools.map((s) => ({
      id: `school:${s.name}:${s.lat.toFixed(5)}`,
      lat: s.lat,
      lng: s.lng,
      label: s.name,
      pinColor: "#2e7d32",
      infoHtml: `<div style="min-width:140px"><p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(s.name)}</p><p style="font-size:12px;color:#555;margin:2px 0 0">${escapeHtml(s.category ?? "학교")}</p><p style="font-size:12px;color:#aaa;margin:2px 0 0">전국초중등학교위치 표준데이터</p></div>`,
    }));
  }, [showSchools, poiData]);

  const stationMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showStations || !poiData) return [];
    return poiData.stations.map((s) => ({
      id: `station:${s.name}:${s.line ?? ""}`,
      lat: s.lat,
      lng: s.lng,
      label: s.line ? `${s.name} (${s.line})` : s.name,
      pinColor: "#00579b",
      infoHtml: `<div style="min-width:140px"><p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(s.name)}</p><p style="font-size:12px;color:#555;margin:2px 0 0">${escapeHtml(s.line ?? "도시철도")}</p><p style="font-size:12px;color:#aaa;margin:2px 0 0">전국도시철도역사 표준데이터</p></div>`,
    }));
  }, [showStations, poiData]);

  const auctionMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showAuctions) return [];
    const eok = (v: number | null) =>
      v && v > 0
        ? v >= 100_000_000
          ? `${(v / 100_000_000).toFixed(v >= 1_000_000_000 ? 0 : 1)}억`
          : `${Math.round(v / 10_000).toLocaleString("ko-KR")}만`
        : null;
    /* [1027] 안내창에 들어가는 글자는 공용 escapeHtml 로(lib/redevelopment/map-layer) — 예전 esc 는 & 와 < 만 바꿨다 */
    return auctionItems.map((a) => {
      const minBid = eok(a.minBidKrw);
      /* [940] 마감 임박 상위 3건 미리보기 — 목록으로 나가기 전에 지도 안에서
         "이 구에 지금 뭐가 있나"가 보인다. 마감일이 없는 물건은 날짜를 비워 둔다. */
      const topHtml =
        Array.isArray(a.top) && a.top.length > 0
          ? `<div style="margin:5px 0 0;border-top:1px solid rgba(16,28,54,.08);padding-top:5px">${a.top
              .map(
                (t) =>
                  `<p style="font-size:12px;margin:2px 0 0;color:var(--text-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px">${
                    t.endYmd ? `<b style="color:#7c3aed">${escapeHtml(t.endYmd)}</b> ` : ""
                  }${escapeHtml(t.name)}${eok(t.minBidKrw) ? ` <span style="color:var(--text-3)">${eok(t.minBidKrw)}~</span>` : ""}</p>`,
              )
              .join("")}</div>`
          : "";
      return {
        id: `auction:${a.id}`,
        /* 같은 구 중심에 시세 버블·월세 배지가 함께 설 수 있어 살짝 남쪽으로 비켜 세운다 */
        lat: a.lat - 0.006,
        lng: a.lng,
        label: `${a.name} 공매 ${a.count}건`,
        pinColor: "#7c3aed",
        infoHtml: `<div style="min-width:190px;max-width:240px"><p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(a.name)}</p><p style="font-size:13px;margin:3px 0 0;color:#333">공매 진행 <b>${a.count}건</b>${minBid ? ` · 최저입찰 ${minBid}~` : ""}</p>${topHtml}<p style="font-size:12px;color:var(--text-3);margin:4px 0 0">온비드(한국자산관리공사) · 구 단위 집계 · 위치는 구 중심 표시${a.top?.length ? " · 굵은 날짜는 입찰 마감일" : ""}</p><a href="/auctions?gu=${encodeURIComponent(a.name)}" style="font-size:12px;color:var(--primary);font-weight:700">물건 목록 보기 →</a></div>`,
      };
    });
  }, [showAuctions, auctionItems]);

  const supplyMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showSupply) return [];
    return supplyItems.map((s) => {
      const ymLabel =
        s.moveInYm.length === 6 ? `${s.moveInYm.slice(0, 4)}.${s.moveInYm.slice(4)}` : s.moveInYm;
      const hh = s.households
        ? `<p style="font-size:12px;color:var(--text-3);margin:2px 0 0">${s.households.toLocaleString()}세대</p>`
        : "";
      const infoHtml = `<div style="min-width:170px;max-width:230px">
        <p style="font-size:13px;font-weight:700;color:var(--ink);margin:0">${escapeHtml(s.name)}</p>
        <p style="font-size:12px;margin:3px 0 0;color:#0d9488;font-weight:700">${escapeHtml(ymLabel)} 입주 예정</p>
        <p style="font-size:12px;color:var(--text-3);margin:3px 0 0">${escapeHtml(s.region)} · 청약홈 공고 기준</p>
        ${hh}
      </div>`;
      return {
        id: `supply:${s.region}:${s.name}:${s.moveInYm}`,
        lat: s.lat,
        lng: s.lng,
        label: s.name,
        pinColor: "#0d9488",
        infoHtml,
      };
    });
  }, [showSupply, supplyItems]);

  /* [1027] 걸러 본 구역(redevShown)만 찍는다 · 이름표는 고른 값(구역명/진행단계/세대수) ·
     안내창은 /redevelopment 와 같은 것(lib/redevelopment/map-layer — 글자 이스케이프 · http(s) 출처만 ·
     구역 상세 링크). 예전 안내창은 구역명·주소·출처 주소를 이스케이프 없이 innerHTML 에 넣었다. */
  /* 넓게 본 화면인가 — 값(참/거짓)만 바뀔 때 마커를 다시 만든다(멈출 때마다가 아니라) */
  const redevWide = Boolean(viewBounds && viewBounds.neLng - viewBounds.swLng > 0.25);
  const redevelopmentMarkers = useMemo<MapMarkerData[]>(() => {
    if (!showRedevelopment) return [];
    /* [1030 · G5] 이름표는 시세 핀에 양보한다(priority −1 → 겹치면 구역이 색 점으로 접히고 시세 핀이 남는다).
       예전엔 동점(0)이라 id 사전순("redev:" < "region:")으로 구역 이름표가 이기고 구 시세 핀이 회색 점이 됐다. */
    /* [1212 · 지도 반응] 넓게 본 화면(폭 0.25° 넘음 · 시 하나 이상)에서는 구역 마커를 세대수 큰 순 300곳까지 — 수백~2천 개의 HTML 마커가
       끌 때마다 함께 움직여 지도가 굼떴다. 확대하면 그 범위의 구역이 전부 다시 나온다(조회는 화면 범위 · 위 격자 스냅) */
    const wide = redevWide;
    const shown = wide && redevShown.length > REDEV_WIDE_MAX
      ? [...redevShown].sort((a, b) => (b.households ?? 0) - (a.households ?? 0)).slice(0, REDEV_WIDE_MAX)
      : redevShown;
    return shown.map((p) => ({
      id: `redev:${p.id}`,
      lat: p.lat,
      lng: p.lng,
      label: redevMarkerLabel(p, redevLabelMode),
      subLabel: redevMarkerSubLabel(p, redevLabelMode),
      pinColor: redevMarkerColor(p, redevColorMode),
      infoHtml: buildRedevInfoHtml(p),
      priority: -1,
    }));
  }, [showRedevelopment, redevShown, redevLabelMode, redevColorMode, redevWide]);

  // 정비사업 레이어 범례 (#20) — 화면에 실제 존재하는 사업종류만 색상칩으로 노출
  useEffect(() => {
    if (!showRedevelopment || zoneShapes) return;
    let alive = true;
    /* [1204] 서울 도형 + 1기 신도시 근사 범위(선도지구 · 2차 후보 — 단지 좌표 볼록 껍질). 한쪽이 실패해도 다른 쪽은 그린다 */
    const getZones = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<ZoneShapeFile>) : null))
        .then((j) => (j && Array.isArray(j.zones) ? j.zones : []))
        .catch(() => [] as ZoneShape[]);
    /* [1206] 서울 밖 정비구역 참고 경계(브이월드 · 매월 갱신)는 느릴 수 있어 뒤따라 붙인다 — 서울 도형이 먼저 그려진다 */
    Promise.all([getZones(ZONE_SHAPES_URL), getZones(NEWTOWN_SHAPES_URL)]).then(([seoul, newtown]) => {
      if (alive && seoul.length + newtown.length > 0) setZoneShapes([...seoul, ...newtown]);
      void getZones(VWORLD_ZONE_SHAPES_URL).then((nation) => {
        /* alive 를 보지 않는다 — 앞의 setZoneShapes 가 이 효과를 다시 돌려(cleanup → alive=false) 늦게 온 전국 도형이 버려진다.
           언마운트 뒤 setState 는 React 18 에서 무해하다 */
        if (nation.length > 0) setZoneShapes((prev) => [...(prev ?? [...seoul, ...newtown]), ...nation]);
      });
    });
    return () => {
      alive = false;
    };
  }, [showRedevelopment, zoneShapes]);
  /* 지금 화면의 구역 가운데 도형이 짝지어진 것만 — 색은 마커와 같은 기준.
     [1211 · 지도 반응] 짝짓기(구역 2천 × 도형 2천여)는 화면 범위와 무관하다 — 예전엔 한 memo 에 범위(viewBounds)가 섞여
     지도를 멈출 때마다 짝짓기를 처음부터 다시 했다. 짝짓기 memo 와 범위 memo(옅은 이력 구역)를 나눈다. */
  const redevMatched = useMemo(() => {
    const out: MapPolygonData[] = [];
    const used = new Set<ZoneShape>();
    if (!showRedevelopment || !zoneShapes || !showZoneShapes) return { out, used };
    for (const p of redevShown) {
      const s = matchZoneShape(p, zoneShapes);
      if (!s || used.has(s)) continue;
      used.add(s);
      out.push({ id: `zone:${p.id}`, path: s.p, color: redevMarkerColor(p, redevColorMode) });
    }
    return { out, used };
  }, [showRedevelopment, zoneShapes, redevShown, redevColorMode, showZoneShapes]);
  const redevPolygons = useMemo<MapPolygonData[]>(() => {
    if (!showRedevelopment || !zoneShapes || !showZoneShapes) return [];
    /* [1203] 서울 전역 — 구 단위로 들어왔을 때(화면 폭 약 0.2° 이하) 나머지 지정 이력 구역도 옅은 점선으로.
       거르기(사업 종류 · 단계)를 걸었을 때는 그리지 않는다 — 이력 구역은 종류 · 단계를 모른다. */
    const zoomedIn = viewBounds && viewBounds.neLng - viewBounds.swLng <= 0.2;
    if (!zoomedIn || redevFilterActive || onlyWithShape) return redevMatched.out;
    const out = redevMatched.out.slice();
    for (const s of historyShapesIn(zoneShapes, redevMatched.used, viewBounds, 600)) {
      out.push({ id: `zonehist:${s.n}:${s.c[0]}`, path: s.p, color: ZONE_HISTORY_COLOR, faint: true });
    }
    return out;
  }, [showRedevelopment, zoneShapes, showZoneShapes, redevMatched, viewBounds, redevFilterActive, onlyWithShape]);

  // 지역(구/시) 실시세 마커 — 한국부동산원(REB) 실데이터. 시·군·구/동 줌에서만 노출.
  const regionMarketMarkers = useMemo<MapMarkerData[]>(() => {
    if (regionMarkers.length === 0) return [];
    return regionMarkers.map((r) => {
      const price = manwonLabel(r.avgManwon) ?? "—";
      /* [1009 · C 리뷰] 등락 표기 표준 — 예전엔 raw hex(#e11900·#1565d8), 0 을 "▲0.00%"(빨강)로(리뷰 실측: 계양구·과천시
         sale_change=0), 소수 둘째 자리, 기준 없음이었다. 한국부동산원 월간 매매가격 변동률이라 "전월 대비"를 붙인다. */
      const chgDir = deltaDir(r.changePct);
      const chgHtml =
        r.changePct != null && chgDir
          ? `<span style="color:${chgDir === "up" ? "var(--up)" : chgDir === "down" ? "var(--down)" : "var(--text-3)"};font-weight:700">${deltaText(r.changePct, { compact: true })}</span> <span style="font-size:12px;color:var(--text-3)">전월 대비 · 한국부동산원</span>`
          : "";
      /* [지도확장 2026-08-31] 주간 시장 온도 — /analysis/temperature 에만 있던
         지표를 지역 마커에 함께. 색은 온도계 관례(높음=붉음, 낮음=푸름, 50 중립).
         기준 주를 함께 적는다 — 시점 없는 숫자는 지어낸 값과 같다. */
      const t = r.tempScore;
      const tempColor = t == null ? "#888" : t >= 65 ? "#e11900" : t >= 50 ? "#e07f00" : t >= 35 ? "#1565d8" : "#0d47a1";
      /* [1009 · C 리뷰] 정보창 글자색만 토큰으로(값·계산은 그대로). 네이버 정보창 바탕은 테마를 타지 않는 흰색이라, 다크에서
         제목(var(--ink) — 밝은 색)이 흰 바탕에 묻혀 안 보였고, 토큰 등락색(다크에서 밝아진다)도 흰 바탕 위 대비가 모자랐다.
         허브 마커 정보창(NaverMap buildInfoHtml)처럼 내용에 토큰 바탕(--surface)을 깔고 회색 raw hex(#333·#555·#888·#aaa)를
         토큰으로 바꿨다. 온도 숫자 색은 정보창 안에서만 토큰(높음 --up · 중간 --warning · 낮음 --down) — 말풍선 색(tempColor)은 그대로. */
      const tempTok = t == null ? "var(--text-3)" : t >= 65 ? "var(--up)" : t >= 50 ? "var(--warning)" : "var(--down)";
      const tempHtml =
        t != null
          ? `<p style="font-size:12px;margin:2px 0 0;color:var(--text-2)">시장 온도 <b style="color:${tempTok}">${Math.round(t)}</b><span style="color:var(--text-3)">/100${r.tempWeek ? ` · ${r.tempWeek.slice(5).replace("-", ".")}주` : ""}</span></p>`
          : "";
      const infoHtml = `<div style="padding:10px 14px;min-width:150px;font-family:var(--font-sans);background:var(--surface);color:var(--ink)">
        <p style="font-weight:700;font-size:13px;margin:0;color:var(--ink)">${escapeHtml(r.name)}</p>
        <p style="font-size:12px;margin:3px 0 0;color:var(--text-2)">평균 매매 <b style="color:var(--ink)">${price}</b> ${chgHtml}</p>
        ${tempHtml}
        <p style="font-size:12px;color:var(--text-3);margin:2px 0 0">거래 ${r.tradeCount.toLocaleString("ko-KR")}건${r.jeonseRatio != null ? ` · 전세가율 ${Math.round(r.jeonseRatio)}%` : ""}</p>
        <p style="font-size:10px;color:var(--text-3);margin:2px 0 0">${r.period.slice(0, 4)}.${r.period.slice(4, 6)} · 한국부동산원 · 온도는 자체 산출</p>
      </div>`;
      /* [940] 지표 전환 — 버블 숫자를 평균가/㎡당/전세가율/온도로 바꿔 띄운다.
         인포윈도우는 항상 전체 지표를 담고 있으므로 그대로 둔다. 값이 없는 구는
         "—" — 지표를 바꿨더니 구가 사라지는 것보다 없다고 말하는 쪽이 정직하다. */
      let bubble = price;
      let bubbleColor: string | undefined;
      let momForBubble: number | undefined = r.changePct ?? undefined;
      if (regionMetric === "perM2") {
        bubble = r.perM2Manwon != null ? `㎡ ${r.perM2Manwon.toLocaleString("ko-KR")}만` : "—";
        momForBubble = undefined;
      } else if (regionMetric === "jeonse") {
        bubble = r.jeonseRatio != null ? `전세 ${Math.round(r.jeonseRatio)}%` : "—";
        bubbleColor =
          r.jeonseRatio == null ? "#9aa4b2"
          : r.jeonseRatio >= 75 ? "#b4571e"
          : r.jeonseRatio >= 60 ? "#c9861e"
          : undefined;
        momForBubble = undefined;
      } else if (regionMetric === "temp") {
        bubble = t != null ? `온도 ${Math.round(t)}` : "—";
        bubbleColor = t != null ? tempColor : "#9aa4b2";
        momForBubble = undefined;
      }
      return {
        id: `region:${r.id}`,
        lat: r.lat,
        lng: r.lng,
        label: r.name,
        priceLabel: bubble,
        avgPricePerM2: 1, // 시세 말풍선 스타일 플래그
        ...(bubbleColor ? { tierColor: bubbleColor } : {}),
        momPct: momForBubble,
        infoHtml,
      };
    });
  }, [regionMarkers, regionMetric]);

  const markers = useMemo<MapMarkerData[]>(() => {
    const infoId = infoComplex?.id ?? null;
    const pickId = searchPick?.id ?? null;
    /* [1053] 마커에 적을 값 · 호버 한 줄. 평당가(기본)면 글자는 예전 그대로 두고 호버 한 줄만 보탠다.
       다른 값을 고르면 그 값으로 알약을 바꾼다 — 값이 없는 단지는 알약 없이 점(지어 채우지 않는다). */
    const metricOverride = (id: string, fallback: MetricPoint): Partial<MapMarkerData> => {
      const p = pointById.get(id);
      const facts = p ? hoverFacts(p) : [];
      const extra: Partial<MapMarkerData> = facts.length > 0 ? { hoverFacts: facts } : {};
      if (markerMetric === "pyeong" || !showPriceOverlay) return extra;
      const merged: MetricPoint = { ...fallback, ...(p ?? {}) };
      const label = metricLabel(merged, markerMetric);
      if (!label) {
        return { ...extra, priceLabel: undefined, avgPricePerM2: undefined, avgPriceWon: undefined, momPct: undefined, tierColor: undefined };
      }
      return {
        ...extra,
        priceLabel: label,
        avgPricePerM2: 1, // 말풍선 스타일 플래그
        tierColor: markerMetric === "price" ? tierColor(merged.pyeongManwon) : METRIC_MARKER_COLOR,
        ...(markerMetric === "price" ? {} : { momPct: undefined }),
      };
    };
    // 지역 시세 마커는 시·군·구/동 줌에서만 — 매매 평균이라 전세 모드에선 숨김(값 혼동 방지)
    const regionLayer =
      zoom === "danji" || txType === "rent" ? [] : regionMarketMarkers;
    // 검색/포인트로 선택된 목록 밖 단지를 하이라이트 마커로 주입 (중복 id 제외)
    const withSearch = (input: MapMarkerData[]): MapMarkerData[] => {
      /* [1219 · 34] 검색으로 고른 단지가 화면 마커에 없으면 브랜드 핀(선택 파문)으로 — 아래 임시 마커보다 먼저 */
      const arr =
        searchPick && !input.some((m) => m.id === searchPick.id) ? [...input, pickMarker(searchPick)] : input;
      if (!searchMarker || arr.some((m) => m.id === searchMarker.id)) return arr;
      return [
        ...arr,
        {
          id: searchMarker.id,
          lat: searchMarker.lat,
          lng: searchMarker.lng,
          label: searchMarker.name,
          pinColor: "#1b4b91",
          selected: true,
          infoHtml: "",
        },
      ];
    };
    // 낮은 줌: 서버 그리드 클러스터만 표시 (개수 배지 원형 마커) + 매물 레이어
    if (clusterMode === "clusters" && clusters.length > 0) {
      const base: MapMarkerData[] = clusters.map((c) => {
        const common = {
          /* id 는 **셀 키**로 만든다. 예전에는 `cluster:${c.lat}:${c.lng}` 였는데
             그 좌표는 뷰포트 안 단지들의 무게중심이라 팬할 때마다 흔들렸고,
             NaverMap 은 id 로 마커 재사용을 판정하므로 화면의 클러스터 마커가
             매번 전부 파괴·재생성됐다. 셀은 안 움직인다. */
          id: `cluster:${c.key ?? `${c.lat}:${c.lng}`}`,
          lat: c.lat,
          lng: c.lng,
          label: c.count.toLocaleString("ko-KR"),
          infoHtml: "",
        };
        // 오버레이 OFF — 예전처럼 개수만 세는 파란 원형 배지.
        // 전세 모드도 개수만 — 셀 단위 보증금 집계가 없어서 색을 칠면 거짓이 된다.
        if (!showPriceOverlay || txType === "rent") {
          return { ...common, pinColor: "rgba(27, 75, 145,.85)" };
        }
        // ON — "N개 · 4,020만/평" 알약. 실거래가 없는 셀은 회색 + "실거래 없음"이라
        // 색이 없는 사실을 색으로 메우지 않는다. ([1028] 범례와 같은 말 — 예전 "데이터 없음")
        return {
          ...common,
          priceLabel: pyeongPriceLabel(c.pyeongManwon) ?? NO_PRICE_LABEL,
          pinColor: tierColor(c.pyeongManwon),
          pinTextColor: tierTextColor(c.pyeongManwon),
        };
      });
      return withSearch([
      ...regionLayer,
      ...base,
      ...listingMarkers,
      ...redevelopmentMarkers,
      ...supplyMarkers,
      ...myNoteMarkers,
      ...watchMarkers,
      ...rentShareMarkers,
      ...auctionMarkers,
      ...schoolMarkers,
      ...stationMarkers,
    ]);
    }
    // 높은 줌: 기존 시세 말풍선 마커 + 뷰포트 내 추가 단지 포인트.
    // 전세 모드에선 매매 평균 말풍선(danji 목록 마커)을 걷어내고, 서버 포인트의
    // 전세 평균 보증금 라벨로 대체한다 — 매매가를 전세가처럼 보이게 두지 않는다.
    const base: MapMarkerData[] =
      txType === "rent"
        ? []
        : filteredDanji.map((d) => ({
            id: d.id,
            lat: d.lat,
            lng: d.lng,
            label: d.name,
            priceLabel: d.price,
            avgPriceWon: d.avgPriceWon ?? undefined,
            // 시세 말풍선 스타일 강제 (avgPricePerM2 정의 시 price marker)
            avgPricePerM2: d.avgPriceWon ? d.avgPriceWon / 84 : 1,
            momPct: d.momPct ?? undefined,
            selected: isEmphasized(d.id, infoId, pickId), // [1219 · 34] 검색으로 고른 단지도
            infoHtml: "", // 인포윈도우 대신 글래스 상세 패널 사용
            // 단지 줌에서만 이름을 값과 함께 — 넓은 줌에선 이름끼리 겹친다.
            showName: zoom === "danji",
            households: d.households ?? undefined,
            buildYear: d.buildYear ?? undefined,
            avgAreaM2: d.areaM2 ?? undefined,
            ...metricOverride(d.id, {
              avgPriceManwon: d.avgPriceWon != null ? d.avgPriceWon / 10_000 : undefined,
              buildYear: d.buildYear ?? undefined,
              households: d.households ?? undefined,
            }),
          }));
    /* 지도에 실제로 찍히는 마커는 대부분 이 extraPoints 다(서버 렌더 목록은 30개).
       예전에는 여기에 필터로 쓸 값이 없어서 필터가 걸리면 통째로 숨겼는데,
       그러면 화면이 거의 비어 버렸다. 이제 clusters API 가 네 축을 함께 주므로
       같은 기준(withinSel)으로 걸러서 그린다.
       전세 모드는 매매 기준 범위 필터와 무관하므로 필터를 적용하지 않는다. */
    {
      const applyRange = rangeActive && txType !== "rent";
      const known = new Set(base.map((m) => m.id));
      for (const p of extraPoints) {
        if (known.has(p.id)) continue;
        if (
          applyRange &&
          !(
            withinSel(p.avgPriceManwon ?? null, ranges.price) &&
            withinSel(p.avgAreaM2 ?? null, ranges.area) &&
            withinSel(p.buildYear ?? null, ranges.year) &&
            withinSel(p.households ?? null, ranges.households)
          )
        ) {
          continue;
        }
        /* [1053] 단지 조건 — 전세 보기에서도 대장 조건(난방 · 주차 …)은 건다. 평당가(매매)만 뺀다 */
        if (cxOn && !passesCx(p, cx, { price: txType !== "rent" })) continue;
        const marker: MapMarkerData = {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          label: p.name,
          selected: isEmphasized(p.id, infoId, pickId),
          infoHtml: "",
          showName: zoom === "danji",
          households: p.households ?? undefined,
          buildYear: p.buildYear ?? undefined,
          avgAreaM2: p.avgAreaM2 ?? undefined,
        };
        if (txType === "rent") {
          // 전세 — 평균 보증금 말풍선(전용 색). 전세 실거래 없는 단지는 기본 마커.
          const rentLabel = p.jeonseManwon ? manwonLabel(p.jeonseManwon) : null;
          if (rentLabel) {
            marker.priceLabel = `전세 ${rentLabel}`;
            marker.avgPricePerM2 = 1; // 시세 말풍선 스타일 플래그
            marker.tierColor = JEONSE_MARKER_COLOR;
          }
        } else if (markerMetric !== "pyeong") {
          Object.assign(marker, metricOverride(p.id, p));
        } else {
          // C1 — 단지 줌에서도 색이 이어지도록 실거래 평단가를 말풍선으로.
          // 거래가 없는 단지는 손대지 않는다(기존 원형 마커 = 아무 시세도 주장하지 않음).
          const label = showPriceOverlay ? pyeongPriceLabel(p.pyeongManwon) : null;
          if (label) {
            marker.priceLabel = label;
            marker.avgPricePerM2 = 1; // 시세 말풍선 스타일 플래그
            marker.tierColor = tierColor(p.pyeongManwon);
          }
        }
        const facts = hoverFacts(p);
        if (facts.length > 0) marker.hoverFacts = facts;
        base.push(marker);
      }
    }
    // C3 반경 필터 — 찍은 중심(없으면 지도 중심)에서 radiusM 내 단지 마커만 표시
    const shownBase =
      radiusFilterLat !== null && radiusFilterLng !== null
        ? base.filter(
            (m) => haversineM(radiusFilterLat, radiusFilterLng, m.lat, m.lng) <= radiusM,
          )
        : base;
    /* [1023 · 지도] 관심 단지 — 이미 그려진 단지 마커에는 ★ 만 얹고(겹친 알약 방지),
       화면 마커에 없는 단지만 별도 핀으로 */
    const drawn = new Set(shownBase.map((m) => m.id));
    const starred = watchSourceIds.size
      ? shownBase.map((m) => (watchSourceIds.has(m.id) ? { ...m, favorite: true } : m))
      : shownBase;
    const watchExtra = watchMarkers.filter(
      (_, i) => !drawn.has(watchPlacement.placed[i]?.sourceId ?? ""),
    );
    return withSearch([
      ...regionLayer,
      ...starred,
      ...listingMarkers,
      ...redevelopmentMarkers,
      ...supplyMarkers,
      ...myNoteMarkers,
      ...watchExtra,
      ...rentShareMarkers,
      ...auctionMarkers,
      ...schoolMarkers,
      ...stationMarkers,
    ]);
  }, [
    clusterMode,
    clusters,
    extraPoints,
    showPriceOverlay,
    filteredDanji,
    rangeActive,
    ranges,
    infoComplex,
    searchMarker,
    searchPick,
    listingMarkers,
    redevelopmentMarkers,
    supplyMarkers,
    myNoteMarkers,
    watchMarkers,
    watchSourceIds,
    watchPlacement,
    rentShareMarkers,
    auctionMarkers,
    schoolMarkers,
    stationMarkers,
    regionMarketMarkers,
    zoom,
    txType,
    radiusM,
    radiusFilterLat,
    radiusFilterLng,
    cx,
    cxOn,
    markerMetric,
    pointById,
  ]);

  /* ===== item5 — 빈 지도 안내. 조회 실패("일시적 오류")와 빈 결과를 구분한다. ===== */
  const viewportEmpty = useMemo(() => {
    if (clusterFetchStatus !== "ok") return false;
    if (clusters.length > 0 || extraPoints.length > 0) return false;
    if (!viewBounds) return false;
    // 서버 주입 단지 마커가 뷰포트 안에 있으면 빈 지도가 아니다 (전세 모드는 미표시라 제외)
    if (txType !== "rent") {
      const anyInView = filteredDanji.some(
        (d) =>
          d.lat >= viewBounds.swLat &&
          d.lat <= viewBounds.neLat &&
          d.lng >= viewBounds.swLng &&
          d.lng <= viewBounds.neLng,
      );
      if (anyInView) return false;
    }
    return true;
  }, [clusterFetchStatus, clusters.length, extraPoints.length, viewBounds, filteredDanji, txType]);

  const selectDanji = (id: string) => {
    setFiltersExpanded(false);
    const d = danji.find((x) => x.id === id);
    // 목록·마커 모두 밀도 높은 ComplexInfoPanel 경로로 통일 (얇은 selected 모달 대체).
    setInfoComplex({ id, name: d?.name ?? id });
    if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) {
      setSearchMarker({ id: d.id, name: d.name, lat: d.lat, lng: d.lng });
      setCenter({ lat: d.lat, lng: d.lng });
    } else {
      setSearchMarker(null);
    }
  };

  /* ===== 검색 선택 · 정보 패널 핸들러 (item1·item2) ===== */
  const handleSearchSelectComplex = useCallback(
    (item: MapSearchSelectComplex) => {
      setFiltersExpanded(false);
      const inList = danji.find((d) => d.id === item.id);
      if (inList) {
        // 목록에 있는 단지 → 기존 리치 상세 패널 재사용
        selectDanji(item.id);
        setLevel(LEVEL_BY_ZOOM.danji);
        /* [1219 · 34] 그 자리로 옮기고(selectDanji) 핀 강조 */
        setSearchPick(makeSearchPick(inList.id, inList.name, inList.lat, inList.lng));
        return;
      }
      // 목록 밖 단지 → 정보 패널 + 주소 on-demand 지오코딩으로 지도 이동·핀
      setInfoComplex({ id: item.id, name: item.name });
      setLevel(LEVEL_BY_ZOOM.danji);
      const addr = item.address?.trim();
      if (!addr) {
        setSearchMarker(null);
        return;
      }
      fetch(`/api/map/geocode?q=${encodeURIComponent(addr)}&limit=1`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { items?: { lat: number; lng: number }[] } | null) => {
          const it = json?.items?.[0];
          if (it && Number.isFinite(it.lat) && Number.isFinite(it.lng)) {
            setCenter({ lat: it.lat, lng: it.lng });
            setSearchMarker({ id: item.id, name: item.name, lat: it.lat, lng: it.lng });
            /* [1219 · 34] 목록 밖 단지 — 브랜드 핀으로 강조(시트를 닫아도 남는다) */
            setSearchPick(makeSearchPick(item.id, item.name, it.lat, it.lng));
          }
        })
        .catch(() => {
          /* 지오코딩 실패 — 정보 패널만 유지 */
        });
    },
    // selectDanji는 매 렌더 새로 생성되지만 danji가 실질 의존성
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [danji],
  );

  const handleSearchSelectAddress = useCallback((item: MapSearchSelectAddress) => {
    setFiltersExpanded(false);
    setInfoComplex(null);
    setSearchMarker(null);
    setSearchPick(null); // [1219 · 34] 주소로 옮기면 다른 선택 — 강조를 푼다
    setCenter({ lat: item.lat, lng: item.lng });
    setLevel(LEVEL_BY_ZOOM.danji);
  }, []);

  const handleInfoLoaded = useCallback(
    (info: { id: string; name: string; lat: number; lng: number }) => {
      setSearchMarker({ id: info.id, name: info.name, lat: info.lat, lng: info.lng });
      setCenter({ lat: info.lat, lng: info.lng });
    },
    [],
  );

  /* [1211] 단지 vs 단지 비교 — 주소의 ?pair=(예전 /complex/compare/[slug] 이 이리로 영구 이동) 를 마운트 때 한 번 읽어 팝업을 연다 */
  const [pairSlug, setPairSlug] = useState<string | null>(null);
  useEffect(() => {
    try {
      const v = new URLSearchParams(window.location.search).get("pair")?.trim();
      if (v) setPairSlug(v);
    } catch {
      /* 주소를 못 읽으면 팝업 없음 */
    }
  }, []);
  /* [1213 간결] 팝업 위 팝업 없음 — 단지 시트에서 비교를 누르면 시트를 닫고 비교 팝업 하나만 띄운다.
     팝업을 닫으면 보던 단지 시트로 돌아간다(쌓아 두지 않고 기억만). */
  const pairReturnRef = useRef<{ id: string; name: string } | null>(null);
  const openPairFromPanel = useCallback(
    (slug: string) => {
      pairReturnRef.current = infoComplex;
      setInfoComplex(null);
      setPairSlug(slug);
    },
    [infoComplex],
  );
  const closePairPopup = useCallback(() => {
    setPairSlug(null);
    if (pairReturnRef.current) {
      setInfoComplex(pairReturnRef.current);
      pairReturnRef.current = null;
    }
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("pair");
      window.history.replaceState(window.history.state, "", u.toString());
    } catch {
      /* 무시 */
    }
  }, []);
  const locatePair = useCallback((c: { lat: number; lng: number }) => {
    setCenter(c);
    setLevel(LEVEL_BY_ZOOM.danji);
  }, []);

  const closeInfoPanel = useCallback(() => {
    setInfoComplex(null);
    setSearchMarker(null);
  }, []);

  /**
   * 인기 단지 목록에서 단지 선택 → 좌측 패널을 상세로 바꾸고 지도를 그 단지로 옮긴다.
   * 좌표를 이미 알고 있으므로(popular API 가 함께 준다) 상세 로드를 기다리지 않고
   * 바로 지도를 이동한다 — 클릭했는데 아무 반응이 없는 순간을 없애기 위해서다.
   */
  const openInfoPanel = useCallback(
    (id: string, name: string, lat: number, lng: number) => {
      setInfoComplex({ id, name });
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        setSearchMarker({ id, name, lat, lng });
        setCenter({ lat, lng });
        setLevel(LEVEL_BY_ZOOM.danji);
      }
    },
    [],
  );

  /* ===== 검색↔지도 연동 (#9a) — 마운트 시 ?q= 를 기존 선택 로직으로 재현 ===== */
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;
    let q = "";
    try {
      q = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    } catch {
      q = "";
    }
    if (!q) return;
    const controller = new AbortController();
    void (async () => {
      // 1) 단지 서제스트 우선 — 있으면 첫 후보를 선택(recenter+하이라이트)
      try {
        const r = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        const j = r.ok
          ? ((await r.json()) as {
              suggestions?: { id: string; name: string; region: string; fuzzy?: boolean }[];
            })
          : null;
        /* [1008] '비슷한 이름'(fuzzy — 오타 추정, /api/search/suggest v2) 은 자동으로 고르지 않는다 —
           "벽절골롯데" 로 들어왔는데 다른 단지로 지도가 날아가면 사용자는 그게 찾던 단지인 줄 안다.
           이름·토큰으로 확실히 맞은 첫 후보만 고르고, 없으면 주소 지오코딩으로 물러선다. */
        const first = j?.suggestions?.find((x) => !x.fuzzy);
        if (first) {
          handleSearchSelectComplex({ id: first.id, name: first.name, region: first.region });
          return;
        }
      } catch {
        // 서제스트 실패 → 지오코딩 폴백
      }
      // 2) 주소 지오코딩 폴백 — 좌표가 있으면 지도 이동
      try {
        const r = await fetch(`/api/map/geocode?q=${encodeURIComponent(q)}&limit=1`, {
          signal: controller.signal,
        });
        const j = r.ok
          ? ((await r.json()) as { items?: { address: string; lat: number; lng: number }[] })
          : null;
        const it = j?.items?.[0];
        if (it && Number.isFinite(it.lat) && Number.isFinite(it.lng)) {
          handleSearchSelectAddress({ address: it.address, lat: it.lat, lng: it.lng });
        }
      } catch {
        // 지오코딩 미설정/실패 — 조용히 무시
      }
    })();
    return () => controller.abort();
  }, [handleSearchSelectComplex, handleSearchSelectAddress]);

  const handleMarkerClick = (m: MapMarkerData) => {
    // 시세 히트맵 마커 — 표시 전용, 클릭 무시
    if (m.id.startsWith("heat:")) return;
    if (m.id.startsWith("redev:")) return; // 정비사업 마커는 네이티브 인포윈도우만
    // 지역 시세 마커 클릭 → 해당 지역으로 한 단계 확대(인포윈도우는 네이티브로 표시)
    if (m.id.startsWith("region:")) {
      setCenter({ lat: m.lat, lng: m.lng });
      setLevel((v) => Math.max(1, v - 2));
      return;
    }
    // 매물 마커 클릭 → 하단 미리보기 패널(이탈 없이). 상세는 패널의 "상세 보기"로.
    if (m.id.startsWith("listing:")) {
      setInfoComplex(null);
      setListingPreviewId(m.id.slice("listing:".length));
      return;
    }
    // [1023 · 지도] 관심 단지 핀 → 그 단지 패널(단지 마커와 같은 경로)
    if (m.id.startsWith("watch:")) {
      const id = m.id.slice("watch:".length);
      if (danji.some((d) => d.id === id)) {
        selectDanji(id);
        return;
      }
      setCenter({ lat: m.lat, lng: m.lng });
      setSearchMarker({ id, name: m.label, lat: m.lat, lng: m.lng });
      setInfoComplex({ id, name: m.label });
      return;
    }
    // 클러스터 클릭 → 해당 지점으로 두 단계 확대
    if (m.id.startsWith("cluster:")) {
      setCenter({ lat: m.lat, lng: m.lng });
      setLevel((v) => Math.max(1, v - 2));
      return;
    }
    if (danji.some((d) => d.id === m.id)) {
      selectDanji(m.id);
      return;
    }
    // API 포인트(목록 밖 단지) — 중심 이동 + 정보 패널 열기(item2)
    setCenter({ lat: m.lat, lng: m.lng });
    setSearchMarker({ id: m.id, name: m.label, lat: m.lat, lng: m.lng });
    setInfoComplex({ id: m.id, name: m.label });
  };

  /* [1219 · 33] "내 위치로" — NaverMap 내장 단추(enableGeolocation)는 거부·실패를 말없이 삼켰다.
     같은 자리(우하단 78~122)의 단추 하나를 여기서 그리고, 결과마다 짧은 한 줄(토스트)을 띄운다.
     위치 권한은 누른 순간에만 묻는다. 이동은 center·level props — idle 이 실제 중심을 state 에 담으므로
     ([1008 · M] viewport-sync) 끌어서 옮긴 뒤 다시 눌러도 그 자리로 간다. 확대는 단지 줌보다 넓으면만 */
  const { showToast } = useToast();
  const [locating, setLocating] = useState(false);
  const goToMyLocation = () => {
    if (locating) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToast(locateFailureText("unsupported"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        if (!inKoreaRough(latitude, longitude)) {
          showToast(locateFailureText("outside"));
          return;
        }
        setCenter({ lat: latitude, lng: longitude });
        setLevel((v) => Math.min(v, LEVEL_BY_ZOOM.danji));
        setGeoApplied(true);
      },
      (err) => {
        setLocating(false);
        showToast(locateFailureText(locateFailureFromCode(err?.code)));
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  /* ===== SDK 로드 실패/미설정 시 폴백 — 허위 시세 대신 정직한 안내 =====
     기존엔 가짜 지역 시세 버블(동안구 7.1억 등)을 그렸으나, 사실 우선 원칙에 따라
     실데이터가 아닌 수치는 표시하지 않고 "지도를 불러올 수 없어요" 상태로 대체. */
  const gradientFallback = (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-hidden bg-bg px-8 text-center">
      <Icon name="map" size={34} />
      <div className="t-section text-ink">지도 불러오기 실패</div>
      <p className="max-w-[300px] t-sub text-text-2">단지 목록은 그대로</p>
      {/* 막다른 길로 두지 않는다 — 지도 없이도 갈 수 있는 곳을 준다 */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-soft btn-md"
        >
          다시 시도
        </button>
        {/* [1215] "목록으로 보기" 칩은 걷었다 — 지도를 못 그리면 목록으로 저절로 넘어가고(아래 mapFallback effect), 되돌리기는 아래 가운데 단추 하나 */}
        {/* [1110] 면적대별 실거래가 · 가격 흐름 두 칩 → 지역 시세 분석 하나(시 · 구 · 동 → 지역 종합 화면). "시세" 낱말은 통계 화면 이름 */}
        <Link href="/analysis/timing" className="chip chip-soft px-3 py-1.5 t-sub no-underline">
          지역 시세 분석 ›
        </Link>
      </div>
    </div>
  );

  /* ===== 상태 안내 — 한 자리에 모아 쌓는다 ===============================
   *
   * 예전에는 안내 토스트가 저마다 `top: safe + 96px` 에 절대배치돼 있었다.
   * 그 자리는 모바일 검색창(safe + 82px, 높이 44)의 아래쪽 4px 뿐이라, 화면에는
   * 문장의 끝 두 글자만 삐져나왔다(소유자 스크린샷: "보여요"). 하필 그렇게 가려진
   * 게 "거래량 상위 300개 단지만 표시 중" 이라는 절단 안내였다 — 지금 보이는
   * 지도가 전부가 아니라고 말하는 유일한 문장이 가려져 있었던 것이다.
   * **가려진 안내는 없는 안내와 같다.** 게다가 서로 다른 안내 세 개가 같은
   * 좌표를 써서, 둘이 동시에 뜨면 완전히 포개졌다.
   *
   * 그래서 자리를 하나로 합쳤다. 모바일은 하단(‘목록으로 보기’ 위), md 이상은
   * 우측 열이다. 여러 개면 포개지 않고 세로로 쌓는다. 이 자리에 무엇이 오든
   * 다른 오버레이와 겹치지 않는지만 지키면 되고, 안내를 추가할 때 좌표를 새로
   * 고민할 일이 없다.
   */
  /* [1023 · 지도] 실패 고지에는 그 레이어를 다시 조회하는 손잡이(retry)를 단다 — 문구만 있고 손잡이가 없던 7종. */
  /* [1053] onTap — 고지 알약 **전체**가 버튼인 고지(문장이 곧 할 일인 경우). 폰 40px. */
  const mapNotices: {
    key: string;
    text: string;
    retry?: () => void;
    retryLabel?: string;
    onTap?: () => void;
    tapLabel?: string;
  }[] = [];
  /* [1053] 넓게 볼 때(클러스터 모드) 상세 필터(가격·면적·준공·세대수)는 마커에 걸리지 않는다.
     클러스터는 /api/map/clusters 가 complex_geocode 좌표만(최대 5,000행) 읽어 셀로 세는데,
     네 축 값은 map_complex_attrs RPC 에만 있고 그 RPC 는 좌표를 돌려주지 않으며 1,000행 상한이다 —
     DB 함수를 바꾸지 않고는 셀 개수를 필터로 다시 셀 싼 방법이 없다. 그래서 숫자를 고치는 대신
     "지금 이 숫자는 필터 전"이라고 말하고, 누르면 한 칸 확대한다(포인트 모드부터 필터가 걸린다).
     전세 모드는 확대해도 범위 필터를 쓰지 않으므로(아래 applyRange) 띄우지 않는다.
     시·군·구/동 축척의 지역 평균 말풍선(한국부동산원)도 필터와 무관한 값이다 — "10억 이하"를 걸어도 29억 구 평균이
     그대로 보인다(로컬 실측 1053). 그 말풍선이 떠 있을 때도 같은 고지를 띄운다. */
  const regionBubblesShown = zoom !== "danji" && regionMarketMarkers.length > 0;
  /* [1103] 월세는 실거래 마커가 없다(국토부 월세 집계를 지도에 싣지 않는다) — 월세를 고르면 매물 레이어가 켜지고, 단지 금액은
     직전에 보던 매매(또는 전세) 실거래가 그대로 남는다. 예전엔 그 사실을 어디에도 적지 않아 월세 화면의 "13억"이 월세처럼 읽혔다. */
  if (listingTradeKey === "monthly") {
    mapNotices.push({
      key: "monthly-basis",
      text: `월세 = 등록 매물 · 단지 금액은 ${txType === "rent" ? "전세 보증금" : "매매"} 실거래`,
    });
  }
  if ((rangeActive || cxOn) && txType !== "rent" && ((clusterMode === "clusters" && clusters.length > 0) || regionBubblesShown)) {
    mapNotices.push({
      key: "range-cluster",
      text: "넓게 볼 때 필터 미적용 · 확대하면 적용",
      onTap: () => setLevel((v) => stepLevel(v, -1)),
      tapLabel: "한 단계 확대",
    });
  }
  /* [1213 간결] 단지는 받아 왔는데 필터가 전부 걸러 지도가 빈 경우 — 한 줄 "조건에 맞는 단지 없음 · 조건 풀기".
     마커 그리기(위 markers 의 extraPoints 걸러내기)와 같은 기준으로 센다. */
  const pointsFilteredOut =
    clusterMode === "points" &&
    clusterFetchStatus === "ok" &&
    extraPoints.length > 0 &&
    ((rangeActive && txType !== "rent") || cxOn) &&
    !extraPoints.some(
      (p) =>
        (!(rangeActive && txType !== "rent") ||
          (withinSel(p.avgPriceManwon ?? null, ranges.price) &&
            withinSel(p.avgAreaM2 ?? null, ranges.area) &&
            withinSel(p.buildYear ?? null, ranges.year) &&
            withinSel(p.households ?? null, ranges.households))) &&
        (!cxOn || passesCx(p, cx, { price: txType !== "rent" })),
    );
  if (pointsFilteredOut) {
    mapNotices.push({ key: "filtered-out", text: "조건에 맞는 단지 없음", retry: resetFilters, retryLabel: "조건 풀기" });
  }
  if (viewportEmpty || clusterFetchStatus === "error") {
    mapNotices.push({
      key: "cluster",
      text:
        clusterFetchStatus === "error"
          ? "단지 정보 불러오기 실패 · 잠시 후 다시"
          : "이 화면 표시 단지 없음 · 이 지역 좌표 준비 중",
      retry:
        clusterFetchStatus === "error"
          ? () => {
              const last = lastIdleRef.current;
              if (last) scheduleClusterFetch(last.bounds, last.zoom);
            }
          : undefined,
    });
  }
  /* 절단 안내 — 조용히 두면 거짓 화면이 된다.
     · 포인트 모드: 거래량 상위 300개만 그려진 상태 ("이게 전부" 아님)
     · 클러스터 모드(#72 잔여): 소스 좌표 5,000개 하드캡에 걸려 셀 숫자가
       과소집계된 상태 ("이 지역 단지 수"가 실제보다 작게 보임) */
  if (pointsTruncated && !viewportEmpty && clusterFetchStatus === "ok") {
    mapNotices.push({
      key: "truncated",
      text:
        clusterMode === "points"
          ? "거래량 상위 300개 단지만 표시 · 확대 시 전체"
          : "넓은 화면 · 단지 수 일부 집계 · 확대 시 정확",
    });
  }
  /* 정비사업 조회 실패 — 마커가 없는 것과 구분해서 말한다. 이걸 안 그리면
     사용자는 빈 지도를 보고 "여긴 정비사업이 없구나"로 읽는다. 예전에는 우하단
     카드로 띄웠는데 그 자리가 현재 위치 버튼과 겹쳐서, 안내 카드가 버튼을 덮고
     있었다. 안내는 안내 자리로 옮긴다. */
  if (showRedevelopment && redevFailed) {
    mapNotices.push({
      key: "redev-failed",
      text: "정비사업 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("redev"),
    });
  }
  /* [1027] 정비사업 조건에 맞는 구역이 화면에 하나도 없다 — 패널을 닫으면 조건이 안 보여서, 말해 주지 않으면
     "여긴 정비사업이 없구나"로 읽힌다. 조건을 푸는 손잡이를 같이 단다. */
  if (showRedevelopment && redevCountsReady && redevFilterActive && redevItems.length > 0 && redevShown.length === 0) {
    mapNotices.push({
      key: "redev-filtered-out",
      text: `조건에 맞는 정비구역 없음 · 전체 ${redevItems.length.toLocaleString("ko-KR")}곳`,
      retry: () => {
        setRedevGroups(new Set());
        setRedevStages(new Set());
        setRedevQuery("");
      },
      retryLabel: "조건 풀기",
    });
  }
  /* [#130] 내 노트 — 로그인·실패·0건을 구분해 말한다 */
  if (showMyNotes && myNotesState === "unauth" && myNotesManualRef.current) {
    mapNotices.push({ key: "mynotes-auth", text: "내 노트 레이어 · 로그인 필요" });
  } else if (showMyNotes && myNotesState === "failed") {
    mapNotices.push({
      key: "mynotes-failed",
      text: "내 노트 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("mynotes"),
    });
  } else if (showMyNotes && myNotesState === "idle" && myNotesLoaded && myNotes.length === 0 && myNotesManualRef.current) {
    mapNotices.push({ key: "mynotes-empty", text: "좌표 있는 내 노트 없음 · 단지 고른 노트만 표시" });
  }

  /* [1023 · 지도] 관심 단지 — 로그인·실패·0건·좌표 못 붙인 수를 구분해 말한다(내 노트와 같은 규칙) */
  if (showWatchlist && watchState === "unauth" && watchManualRef.current) {
    mapNotices.push({ key: "watch-auth", text: "관심 단지 레이어 · 로그인 필요" });
  } else if (showWatchlist && watchState === "failed") {
    mapNotices.push({
      key: "watch-failed",
      text: "관심 단지 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("watch"),
    });
  } else if (showWatchlist && watchState === "idle" && watchLoaded && watchItems.length === 0 && watchManualRef.current) {
    mapNotices.push({ key: "watch-empty", text: "관심 단지 없음" });
  } else if (showWatchlist && watchLoaded && watchPlacement.unplaced > 0) {
    mapNotices.push({
      key: "watch-unplaced",
      text: `관심 단지 ${watchPlacement.placed.length}곳 표시 · 좌표 없음 ${watchPlacement.unplaced}곳`,
    });
  }

  /* [#136] 월세 전환 — 실패 안내 */
  if (showRentShare && rentShareFailed) {
    mapNotices.push({
      key: "rentshare-failed",
      text: "월세 비중 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("rentshare"),
    });
  }

  /* [937] 공매 배지 — 실패와 "0건"을 구분해 말한다 */
  if (showAuctions && auctionsFailed) {
    mapNotices.push({
      key: "auctions-failed",
      text: "공매 물건 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("auctions"),
    });
  } else if (showAuctions && auctionsLoaded && auctionItems.length === 0) {
    mapNotices.push({
      key: "auctions-empty",
      text: "이 권역 · 진행 중 공매 없음",
    });
  }

  /* [943] POI — 실패 / 데이터 미적재 / 줌아웃을 각각 구분해 말한다.
     빈 지도를 "학교가 없다"로 읽게 두는 것이 최악의 실패다. */
  if ((showSchools || showStations) && poiFailed) {
    mapNotices.push({
      key: "poi-failed",
      text: "학교·지하철 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("poi"),
    });
  } else if ((showSchools || showStations) && poiData) {
    if (poiData.tooWide) {
      mapNotices.push({
        key: "poi-zoom",
        text: "학교·지하철 · 확대 시 표시",
      });
    } else if (
      (showSchools && !poiData.schoolsReady) ||
      (showStations && !poiData.stationsReady)
    ) {
      mapNotices.push({
        key: "poi-not-ready",
        /* [1011] "— 공공데이터 활용신청 승인 후 자동으로 채워집니다" 를 걷었다(소유자 지시) —
           활용신청·승인은 운영 쪽 사정이고, 방문자가 알아야 할 사실은 "아직 없다" 하나다. */
        text: "학교·지하철 · 준비 중",
      });
    }
  }

  /* [#74] 입주 예정 레이어 — 실패와 "0곳"을 구분해 말한다 */
  if (showSupply && supplyFailed) {
    mapNotices.push({
      key: "supply-failed",
      text: "입주 예정 물량 불러오기 실패 · 잠시 후 다시",
      retry: () => retryLayer("supply"),
    });
  }
  if (geoApplied) {
    mapNotices.push({ key: "geo", text: "현재 위치 기준" });
  }

  /* 매물 레이어 안내(실패 / 빈 인벤토리)는 버튼이 달려 있어 같은 열에 카드로
     쌓는다. 조회 실패와 "재고 없음"을 구분하는 게 이 카드들의 존재 이유다. */
  const listingNoticeKind: "error" | "empty" | null =
    !showListings
      ? null
      : listingFetchStatus === "error"
        ? "error"
        : listingFetchStatus === "ok" && listingItems.length === 0 && !listingPreviewId
          ? "empty"
          : null;
  const listingFilterNarrowed = listingDetailFilterActive || rangeActive;

  /* md 좌측 사이드바(320px)가 열려 있으면 좌하단 범례가 그 사각형 안으로
     들어간다 — 사이드바는 top safe+92 부터 bottom 20 까지, 즉 왼쪽 기둥 전체를
     쓰기 때문이다. 열려 있는 동안만 사이드바 오른쪽(356px)으로 비켜 준다. */
  /* 왼쪽으로 비켜선 범례는 폭이 고정(216px)이라 오른쪽 범례 열까지 밀고
     들어갔다(834폭 실측 8×36px, md 768폭이면 54px). 왼쪽 오프셋만 정하고
     오른쪽 경계를 안 정한 게 원인이라, 최대폭을 우측 예약 열
     (--nz-map-right-lane)에서 빼서 같이 정한다. 자리가 좁으면 줄바꿈으로
     좁아질 뿐 사라지지는 않는다 — 겹침을 없애되 존재를 지우지 않는다. */
  /* [1023 · 지도] 뷰포트 한 줄 — 목록 헤더와 같은 수(filteredDanji) · 거래 수는 서버가 뷰포트 기준으로 센 값이 있을 때만.
     filterBar 는 priceMeta 선언보다 앞에서 만들어지므로 여기서 따로 만들어 칩 줄 끝에 붙인다. */
  /* [1084] 헤더 줄에는 단지 수만 — 지도 범위가 상태에 들어오면(1084 지도 수정) "단지 10 · 거래 340,753건"이 되어
     같은 줄의 검색 칸을 20px 까지 밀었다(운영 재현). 거래 수는 범례 "화면 내 N건"에 있고, 전체 문장은 풍선 도움말로 */
  /* [1215 간결] "단지 30" 은 무슨 수인지 안 읽혔다 — 지금 지도 화면에 찍힌(조건을 건 뒤) 단지 수라 "화면 단지 30곳".
     폰 목록 머리("○○ 단지 N")와 같은 수 · 전체 문장(거래 수 포함)은 풍선 도움말 그대로 */
  const viewportCountChip = (
    <span className="map-count t-caption" title={viewportCountLabel(filteredDanji.length, priceMeta.txCount, danjiLoadFailed)}>
      화면 단지 {danjiLoadFailed ? "—" : `${filteredDanji.length.toLocaleString("ko-KR")}곳`}
    </span>
  );

  const nativeMapLayers = useMemo(() => ({ cadastral: showCadastral }), [showCadastral]);

  const mdSidebarOpen = !infoComplex && panelOpen;
  const mdLeftLegendX = mdSidebarOpen
    ? "md:left-[356px] md:max-w-[calc(100vw_-_356px_-_var(--nz-map-right-lane))]"
    : "md:left-5 md:max-w-[calc(100vw_-_20px_-_var(--nz-map-right-lane))]";

  return (
    // fixed inset-0 + 100dvh: 문서 흐름에서 분리해 지도 아래 빈 공간(높이 계산 오차)을 제거.
    // dvh 미지원 브라우저는 inset-0(bottom:0)이 폴백으로 풀스크린 유지.
    <div
      ref={mapWrapRef}
      /* [1015 · 규칙 I] 지도는 <main> 밖(fixed) — 리퀴드 목록 톤은 .lq-scope 안에서만 그려진다 */
      /* [968 · 26] touch-manipulation: 더블탭 확대를 끄면 브라우저가 탭마다 두 번째 탭을
         기다리는 300ms 지연이 사라진다(지도 위 칩·버튼 응답). 핀치 줌은 그대로 — 지도
         SDK 가 자기 캔버스에서 직접 처리한다.
         [968 · 27] data-ptr-ignore: 지도 루트는 fixed inset-0 라 scrollY 가 늘 0 이다 —
         설치 앱(standalone)에서 지도를 아래로 끌면 당겨서 새로고침이 72px 에 발동해
         router.refresh() 로 지도가 통째로 다시 떴다. PullToRefresh 가 이 속성을 보고
         제스처를 무시한다(/map 은 경로로도 끈다 — 이 속성은 다른 화면에 삽입된 지도용). */
      data-ptr-ignore=""
      className="lq-scope fixed inset-0 h-[100dvh] w-full touch-manipulation overflow-hidden bg-bg"
      /* [968 · 24] 탭(끌지 않고 뗀 터치)은 클릭으로 온다 — 접힌 크롬을 즉시 편다.
         끌기는 click 을 만들지 않으므로 접힌 채 유지된다. */
      onClick={chromeCompact ? () => dispatchChrome("tap") : undefined}
    >
      <Suspense fallback={null}>
        <WelcomeHandoff />
      </Suspense>
      {/* ===== 실제 네이버 지도 (실패 시 그라데이션 폴백) ===== */}
      <NaverMap
        markers={markers}
        center={center}
        level={level}
        rounded={false}
        showControls={false}
        /* [1027] 바탕 지도 — 일반/위성 · 지적편집도(패널 "지도 레이어" 절에서 고른다) */
        mapType={baseMap}
        nativeLayers={nativeMapLayers}
        polygons={redevPolygons}
        ncpKeyId={ncpKeyId}
        onInteractionStart={handleMapInteractionStart}
        /* 모바일22 — 현재 위치 단추는 한 손 조작 반경(우하단)·44px·탭바 위.
           [1219 · 33] 내장 단추(enableGeolocation) 대신 아래 "내 위치로" 단추 — 거부·실패를 한 줄로 알린다 */
        /* 말풍선 겹침 정리 — 단지가 몰린 곳에서 값이 서로를 반쯤 가려
           "13.6억" 이 "13.0억" 으로 읽히던 문제. 진 쪽은 지우지 않고 점으로
           접으므로 단지는 그대로 있고 계속 누를 수 있다. */
        declutter
        declutterMaxLabels={60}
        className="absolute inset-0 z-0"
        onMarkerClick={handleMarkerClick}
        onIdle={handleMapIdle}
        fallback={gradientFallback}
        onFallbackChange={setMapFallback}
        circle={
          radiusMode ? { lat: radiusOrigin.lat, lng: radiusOrigin.lng, radiusM } : null
        }
        onMapClick={mapClickMode ? handleMapClick : undefined}
        measurePath={measurePath}
        onMeasurePointDragEnd={(index, point) => {
          setMeasurePoints((prev) =>
            prev.map((pt, i) => (i === index ? point : pt)),
          );
          setSelectedMeasureIdx(index);
          setMeasureRelocate(false);
        }}
        onMeasurePointClick={(index) => {
          setSelectedMeasureIdx(index);
          setMeasureRelocate(false);
        }}
        routeOverlays={routeOverlays}
        onRadiusCenterDragEnd={(point) => {
          setRadiusCenter(point);
        }}
        onRadiusEdgeDragEnd={(nextM) => {
          setRadiusM(nextM);
          setRadiusCenter((c) => c ?? radiusOrigin);
        }}
        crosshair={mapClickMode !== null}
        onMarkerHover={mapClickMode ? undefined : handleMarkerHover}
      />

      {/* ===== 마커 호버 요약 — 누르기 전에 보이는 단지 정보 ===== */}
      {hoverMarker && hoverPos && (
        <div
          className="pointer-events-none absolute z-[46] w-[212px] rounded-lg bg-[var(--glass-bg-strong)] px-3.5 py-3 shadow-[0_12px_30px_rgba(16,28,54,.22)] ring-1 ring-[rgba(16,28,54,.08)]"
          style={{
            // 커서 오른쪽 아래가 기본. 화면 끝에 닿으면 반대편으로 접는다.
            left: Math.min(hoverPos.x + 16, Math.max(8, (mapWrapRef.current?.clientWidth ?? 0) - 220)),
            top: Math.min(hoverPos.y + 16, Math.max(8, (mapWrapRef.current?.clientHeight ?? 0) - 180)),
          }}
        >
          <div className="truncate t-body font-bold text-ink">{hoverMarker.label}</div>
          {/* [1009 · C] 등락 표기 표준 — 상승 ▲ 빨강 · 하락 ▼ 파랑 · ±0.05% 미만 "보합"(lib/format/delta, 토큰 --up/--down).
              예전엔 하락을 text-primary 로 칠해 테마를 탔고(/map 은 파랑이라 티가 안 났을 뿐), 소수 둘째 자리("▲0.52%")와
              기준 없는 %였다. 비교 기준을 붙인다 — 지역 마커는 한국부동산원 월간 변동률("전월 대비"), 단지 마커는 거래가 있던
              바로 앞 달 평균과의 비교(app/map/page.tsx pctDelta — 달이 비면 더 앞 달)라 "직전 거래월 대비".
              "시세 준비 중" → 실거래만 있는 곳이라 "최근 실거래 없음". */}
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
            <span className="t-section text-primary tabular-nums">
              {hoverMarker.priceLabel ?? "최근 실거래 없음"}
            </span>
            {hoverMarker.momPct !== undefined && Number.isFinite(hoverMarker.momPct) && (
              <span className={`t-sub font-bold tabular-nums ${DELTA_CLASS[deltaDir(hoverMarker.momPct) ?? "flat"]}`}>
                {deltaText(hoverMarker.momPct)}
                <span className="ml-1 t-caption font-medium text-text-3">
                  {hoverMarker.id.startsWith("region:") ? "전월 대비" : "직전 거래월 대비"}
                </span>
              </span>
            )}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-[rgba(16,28,54,.07)] pt-2">
            <div>
              <div className="t-caption text-text-3">세대수</div>
              <div className="t-sub font-bold text-ink">
                {hoverMarker.households ? hoverMarker.households.toLocaleString("ko-KR") : "—"}
              </div>
            </div>
            <div>
              <div className="t-caption text-text-3">준공</div>
              <div className="t-sub font-bold text-ink">
                {hoverMarker.buildYear ?? "—"}
              </div>
            </div>
            <div>
              <div className="t-caption text-text-3">평균 전용</div>
              <div className="t-sub font-bold text-ink">
                {hoverMarker.avgAreaM2 ? `${Math.round(hoverMarker.avgAreaM2)}㎡` : "—"}
              </div>
            </div>
          </div>
          {/* [1053] 대장 · 실거래 한 줄 — 난방 · 세대당 주차 · 동 수 · 6개월 매매 · 시공사(값 있는 것만) */}
          {hoverMarker.hoverFacts && hoverMarker.hoverFacts.length > 0 && (
            <p className="mt-1.5 t-caption leading-snug text-text-2">{hoverMarker.hoverFacts.join(" · ")}</p>
          )}
        </div>
      )}

      {/* ===== 상태 안내 열 (모바일 하단 · md 우측) =====
           자리를 하나로 합친 이유는 return 위 mapNotices 주석에 적어 두었다.
           모바일 bottom 은 접이식 범례가 펼쳐졌는지에 따라 달라져야 하는데,
           inline style 은 md: 클래스를 덮어쓰므로 값만 CSS 변수로 넘기고
           위치는 클래스로 지정한다. */}
      {(mapNotices.length > 0 || listingNoticeKind) && (
        <div
          className="pointer-events-none absolute bottom-[var(--nz-notice-bottom)] left-4 right-[68px] z-40 flex flex-col items-start gap-1.5 md:bottom-auto md:left-auto md:right-5 md:top-[calc(env(safe-area-inset-top,0px)+176px)] md:w-[320px] md:items-stretch"
          style={
            {
              /* [1215] 폰 범례 알약을 걷어(범례는 필터 패널 안) 안내 자리는 한 값 */
              "--nz-notice-bottom": "calc(max(6px, env(safe-area-inset-bottom, 0px)) + 110px)",
            } as CSSProperties
          }
        >
          {mapNotices.map((n) =>
            n.onTap ? (
              /* [1053] 알약 전체가 버튼 — 폰 40px(md 이상 24px). 고지 열은 pointer-events-none 이라 이 줄만 살린다. */
              <div key={n.key} role="status" className="pointer-events-auto max-w-full">
                <button
                  type="button"
                  onClick={n.onTap}
                  aria-label={n.tapLabel ? `${n.text} · ${n.tapLabel}` : undefined}
                  className="min-h-[40px] max-w-full rounded-lg bg-[rgba(16,28,54,.82)] px-3.5 py-2 text-left t-sub font-semibold text-white shadow-[0_6px_18px_rgba(16,28,54,.25)] md:min-h-6 md:w-full"
                >
                  {n.text}
                </button>
              </div>
            ) : (
            <div
              key={n.key}
              role="status"
              className={`max-w-full rounded-lg bg-[rgba(16,28,54,.82)] px-3.5 py-2 t-sub font-semibold text-white shadow-[0_6px_18px_rgba(16,28,54,.25)] ${n.retry ? "pointer-events-auto" : ""}`}
            >
              {n.text}
              {/* [1023 · 지도] 재시도 손잡이 — 글 속 단추 기준 24px 이상 */}
              {n.retry && (
                <button
                  type="button"
                  onClick={n.retry}
                  className="map-notice-retry ml-2 inline-flex min-h-[24px] items-center align-middle t-sub font-bold"
                >
                  {n.retryLabel ?? "다시 시도"}
                </button>
              )}
            </div>
          ))}

          {listingNoticeKind === "error" && (
            /* [1213 간결] 제목 · 설명 두 줄 → 한 줄 */
            <div className="glass pointer-events-auto max-w-full rounded-xl px-3.5 py-2 t-sub text-text-2">
              <b className="text-ink">매물 불러오기 실패</b> · 지도를 옮기면 다시
            </div>
          )}

          {listingNoticeKind === "empty" && (
            /* [1193] 카드(제목 · 설명 · 단추 둘) → 한 줄. "매물 등록하기"는 우측 "매물 등록" 단추와 같은 곳이라 뺐다 */
            <div className="glass pointer-events-auto flex max-w-full items-center gap-2 rounded-xl px-3.5 py-2 t-sub text-text-2">
              <span>{listingFilterNarrowed ? "조건에 맞는 등록 매물 없음" : "이 화면에 등록 매물 없음"}</span>
              {listingFilterNarrowed && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="map-notice-retry inline-flex min-h-[40px] items-center t-sub font-bold md:min-h-6"
                >
                  조건 풀기
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===== 상단 플로팅 글래스 헤더 (카메라섬 아래로 세이프에어리어 오프셋) ===== */}
      <div
        /* [1217 · 테마 통일] 사이트 머리줄(Header)과 같은 높이 · 모서리 · 여백 — 폰 48 · PC 56, rounded-2xl */
        className="glass-strong absolute left-1/2 z-40 flex h-12 w-[calc(100%-28px)] max-w-[1180px] -translate-x-1/2 items-center gap-2 rounded-2xl px-3.5 md:h-14 md:gap-4 md:px-5"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 16px)" }}
      >
        <Link href="/" className="shrink-0">
          <Logo />
        </Link>
        {/* 단지·주소 검색 (item1) — 헤더 인라인 (md+) */}
        {/* [1102] 검색 칸 하한 — 머리줄이 빠듯하면 이 칸이 먼저 눌려 아이콘만 남았다(운영 1366 · 전세 누른 뒤) */}
        <div className="hidden w-[280px] min-w-[160px] md:block">
          <MapSearchBox
            variant="header"
            placeholder="아파트명·주소"
            onSelectComplex={handleSearchSelectComplex}
            onSelectAddress={handleSearchSelectAddress}
          />
        </div>
        {/* 매매/전세는 filterBar 안의 실제 토글 — 장식용 칩이었던 것을 배선(item2) */}
        <div className="hidden items-center gap-1.5 lg:flex">
          {filterBar}
          {viewportCountChip}
        </div>
        <div className="flex-1" />
        {/* 흐름 캡션("기록 → AI 정리 → 지도 비교")은 소유자 요청(2026-08-16)으로
            제거 — 버튼 문구만으로 충분하고, 캡션이 지도 위 컨트롤 행을 어지럽혔다. */}
        {/* [1213 간결] 파란 "이 지역 노트 쓰기"는 단지를 고른 뒤에만(그때는 단지 시트의 "임장노트 쓰기"가 맡는다).
            고르기 전에는 작은 글자 링크 하나 — 첫 화면의 채운 단추를 줄인다. */}
        {!infoComplex && (
          <Link
            href={
              regionLabel.trim()
                ? `/notes/new?region=${encodeURIComponent(regionLabel.trim())}`
                : "/notes/new"
            }
            data-tour="map-note-cta"
            /* [1217 · 테마 통일] 사이트 머리줄과 같은 꼴 — PC 는 outline "노트 쓰기"(Header 와 같은 클래스), 폰은 탭바 "기록"이 맡아 숨김 */
            className="btn-outline btn-cta press hidden shrink-0 whitespace-nowrap px-3 py-[9px] t-body md:block lg:px-4"
          >
            노트 쓰기
          </Link>
        )}
        {/* [1217 · 테마 통일] 소유자 "홈에서부터 내정보까지 화면 테마가 맞도록" — 지도만 머리줄 오른쪽이 달랐다("노트 쓰기" 밑줄 글자 하나).
            다른 탭 화면(Header)과 같은 부품: 로그인 · 알림 · 전체 메뉴 */}
        <HeaderAuth />
        <NotificationBell variant="desktop" />
        <div className="-mr-[8px] flex shrink-0 items-center gap-0 text-text-1 md:hidden">
          <NotificationBell variant="mobile" />
          <MobileMenu />
        </div>
      </div>

      {/* ===== 모바일 검색 (md 미만) — 패널 열려 있으면 숨김 ===== */}
      {/* [968 · 24] 접힌 동안은 투명·inert 로 비킨다(언마운트하지 않는다 — 입력값 유지).
          감속 모션이면 전환 없이 즉시(motion-safe). */}
      {/* [1103 · 조작 다이어트] 폰 위쪽 크롬이 네 줄(머리 16~74 · 검색 82~128 · 줌 탭 128~176 · 칩 176~223 = 화면의 26%)이었다.
          검색 칸과 줌 탭을 한 줄에 둔다 — 검색 칸은 줌 탭(약 154px) 왼쪽까지, 누르면(초점) 줄 전체로 넓어지고 줌 탭은 잠시 비킨다.
          칩 줄은 136 · 상세 필터 패널은 178 로 한 줄만큼(40px) 올렸다.
          [1213 간결] 줌 탭을 걷어 검색 칸이 늘 줄 전체(right-4) — 초점 때 넓히던 phoneSearchFocus 는 지웠다. */}
      {!infoComplex && (
        <div
          className={`absolute left-4 right-4 z-40 md:hidden ${chromeFoldClass}`}
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 70px)" }}
          inert={chromeCompact}
        >
          <MapSearchBox
            variant="floating"
            onSelectComplex={handleSearchSelectComplex}
            onSelectAddress={handleSearchSelectAddress}
          />
        </div>
      )}

      {/* ===== [968 · 24] 접힌 크롬 — 칩 한 줄 (md 미만, 끌기 중~멈춘 뒤 1.2초) =====
           검색·필터·레이어 셋 다 여기서 닿는다: 누르면 크롬을 펴고(검색), 펴면서
           상세 필터 패널을 연다(필터·레이어 — 레이어 토글은 그 패널 안 "지도 레이어"
           절에 있다). 숫자는 실제 적용 수(activeCount·activeLayerCount). */}
      {chromeCompact && !infoComplex && (
        <div
          role="group"
          aria-label="접힌 지도 컨트롤"
          className="glass-strong absolute left-4 z-40 flex items-center gap-1 rounded-full p-1 md:hidden motion-safe:animate-[fadeIn_.16s_ease-out]"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 70px)" }}
        >
          <button
            type="button"
            onClick={() => dispatchChrome("tap")}
            className="map-chip"
            aria-label="검색 펼치기"
          >
            <Icon name="search" size={14} className="inline align-middle" /> 검색
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchChrome("tap");
              setFiltersExpanded(true);
              setInfoComplex(null);
            }}
            className={`map-chip ${activeCount > 0 ? "map-chip-soft" : ""}`}
            aria-label={`필터 ${activeCount}개 적용 중, 펼치기`}
          >
            필터{activeCount > 0 ? ` ${activeCount}` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchChrome("tap");
              setFiltersExpanded(true);
              setInfoComplex(null);
              /* 패널이 열린 다음 프레임에 레이어 절로 스크롤 — 패널은 열릴 때 마운트된다 */
              window.requestAnimationFrame(() => {
                document
                  .getElementById("map-layer-section")
                  ?.scrollIntoView({ block: "nearest" });
              });
            }}
            className={`map-chip ${activeLayerCount > 0 ? "map-chip-soft" : ""}`}
            aria-label={`레이어 ${activeLayerCount}개 켜짐, 펼치기`}
          >
            레이어 {activeLayerCount}
          </button>
        </div>
      )}

      {/* [1238] 소유자 "위아래 빈 공간이 없도록 검색 · 목록 보기를 위아래로 붙여" — 폰: 검색 82→70(머리줄 밑 6px) · 칩 136→120 · 필터 패널 178→164 ·
          목록 뷰 134→122. 아래: 목록 보기 · 내 위치는 탭바 위 9px(max(6px, 안전 영역) + 62) · 안내 110 · 줌 118 · 매물 등록 216 */}
      {/* ===== 필터 바 (lg 미만 — lg 이상은 헤더에 표시) =====
           상단 오버레이는 서로 겹치지 않는 가로줄(레인)로 나눠 둔다. 값은
           safe-area-inset-top 기준이다.
             헤더   16 ~  74
             검색바 82 ~ 126 (모바일)
             줌 탭 128 ~ 166
             필터 칩 176 ~ 206  ← 여기
             필터 패널 218 ~
           예전에는 칩 줄이 140 이라 줌 탭(128~166)과 세로로 겹쳤고, 오른쪽 끝이
           막히지 않아 '매물'·'필터' 칩이 탭 아래로 들어가 눌리지 않았다.
           (소유자 스크린샷: 시·군·구 알약이 매물 칩을 절반쯤 덮은 상태)
           md 이상은 검색바가 헤더 안으로 들어가 그 레인이 비므로 88 을 쓴다.
           inline style 은 반응형 top 클래스를 덮어쓰므로 top 은 클래스로만 준다. */}
      {/* [968 · 24] 접힌 동안 투명·inert (md 미만에서만 접힌다).
          [968 · 27] 가로 스크롤 레일 — 설치 앱의 당겨서 새로고침이 여기서 시작되지 않게. */}
      <div
        data-ptr-ignore=""
        inert={chromeCompact}
        className={`scroll-x-hidden-bar absolute left-4 right-4 top-[calc(env(safe-area-inset-top,0px)+120px)] z-30 flex items-center gap-1.5 py-0.5 md:left-[356px] md:right-[240px] md:top-[calc(env(safe-area-inset-top,0px)+88px)] lg:hidden [&>*]:shrink-0 ${chromeFoldClass}`}
      >
        {filterBar}
        {viewportCountChip}
      </div>

      {/* ===== 상세 필터 확장 패널 (item3) — 접이식·모바일 친화 =====
           md 상단이 184 였을 때 우상단 줌 캡션(top 168~195, right-5)의 왼쪽
           64×11px 을 덮었다 — 768폭에서는 패널 오른쪽 끝이 664 까지 와서 캡션
           시작점(600)을 지나기 때문이다. 캡션을 숨기는 대신 패널을 캡션 아래
           204 로 내린다. 겹침을 없애되 존재를 지우지 않는다. */}
      {filtersExpanded && (
        <div
          className="absolute left-4 top-[calc(env(safe-area-inset-top,0px)+164px)] z-[41] w-[300px] max-w-[calc(100vw_-_32px)] [--nz-filter-max-h:calc(100dvh_-_env(safe-area-inset-top,0px)_-_164px_-_var(--nz-map-bottom-lane)_-_8px)] md:left-[var(--nz-filter-left)] md:top-[calc(env(safe-area-inset-top,0px)+204px)] md:max-w-[calc(100vw_-_var(--nz-filter-left)_-_16px)] md:[--nz-filter-max-h:calc(100dvh_-_env(safe-area-inset-top,0px)_-_204px_-_var(--nz-map-bottom-lane)_-_8px)] lg:left-[var(--nz-filter-left-lg)] lg:max-w-[calc(100vw_-_var(--nz-filter-left-lg)_-_16px)]"
          style={
            {
              "--nz-filter-left": `${filterLeftMdPx}px`,
              "--nz-filter-left-lg": `${filterLeftLgPx}px`,
            } as CSSProperties
          }
        >
          {filterPanel}
        </div>
      )}

      {/* 현재 위치 안내는 위쪽 상태 안내 열(mapNotices)에서 함께 쌓는다 —
          예전에는 절단 안내와 같은 좌표를 써서 둘이 동시에 뜨면 포개졌다. */}

      {/* ===== 반경 · 거리 재기 안내/결과 ===== */}
      {mapClickMode && (
        <div
          className="glass-strong absolute right-3 z-[42] flex max-h-[min(70dvh,520px)] w-[min(280px,calc(100vw-24px))] flex-col gap-2 overflow-y-auto rounded-2xl px-3.5 py-3 shadow-[0_12px_32px_rgba(16,28,54,.18)] sm:right-5"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 212px)" }}
        >
          {mapClickMode === "radius" ? (
            <>
              <div className="t-sub font-bold text-ink">반경 보기</div>
              <p className="t-sub text-text-3">
                {radiusCenter
                  ? "중심 · 테두리 끌어 조정 · 지도 누르면 중심 이동"
                  : "지도 누르면 중심 · 안 누르면 화면 중앙 기준"}
              </p>
              <div className="rounded-lg bg-[rgba(27, 75, 145,.07)] px-2.5 py-2 t-sub font-bold text-primary">
                반경 {radiusM >= 1000 ? `${radiusM / 1000}km` : `${radiusM}m`} 안 단지 표시
              </div>
              {/* [1102] 크기 고르기 — 예전엔 위 칩 줄에 붙어 있었다(줄이 950px 까지) */}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="반경 크기">
                {RADIUS_PRESETS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadiusM(r)}
                    aria-pressed={radiusM === r}
                    className={`map-chip ${radiusM === r ? "map-chip-soft" : ""}`}
                  >
                    {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 t-sub text-text-2">
                <span className="shrink-0 font-bold">직접 입력</span>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  step={50}
                  value={radiusM}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (!Number.isFinite(n)) return;
                    setRadiusM(Math.min(5000, Math.max(100, Math.round(n))));
                  }}
                  className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 t-sub font-bold text-ink"
                  aria-label="반경 미터"
                />
                <span className="text-text-3">m</span>
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRadiusCenter(null)}
                  className="flex-1 rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                >
                  중심 삭제
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRadiusCenter(center);
                  }}
                  className="flex-1 rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                >
                  화면 중앙으로
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="t-sub font-bold text-ink">거리 재기</span>
                <span className="t-caption text-text-3">{measurePoints.length}개 지점</span>
              </div>
              <p className="t-sub text-text-3">
                {measureRelocate
                  ? "지도 누르면 고른 지점이 그 자리로 이동"
                  : "누르면 지점 추가 · 번호 끌어 이동 · 번호 누르면 수정 · 삭제"}
              </p>
              {measurePoints.length < 2 ? (
                <p className="t-sub text-text-3">
                  두 지점 이상이면 직선·차량·도보 거리 표시.
                </p>
              ) : (
                <>
                  <div className="rounded-lg bg-[rgba(27, 75, 145,.07)] px-2.5 py-2">
                    <div className="t-caption text-text-3">직선 (실선)</div>
                    <div className="t-section text-primary">
                      {formatDistanceM(measureStraightM)}
                    </div>
                  </div>
                  {routeLoading && (
                    <div className="t-caption text-text-3">차량·도보 경로 찾는 중…</div>
                  )}
                  {routeError && (
                    <div className="t-caption text-danger">{routeError}</div>
                  )}
                  {routeResult?.driving && (
                    <button
                      type="button"
                      /* [1104] 켜고 끄는 단추 — 상태를 보조기기에도(글자 "표시/숨김"은 눈으로만 읽혔다) */
                      aria-pressed={showDrivingRoute}
                      onClick={() => setShowDrivingRoute((v) => !v)}
                      className={`rounded-lg px-2.5 py-2 text-left ${
                        showDrivingRoute
                          ? "bg-[rgba(230,126,34,.12)]"
                          : "bg-bg"
                      }`}
                    >
                      <div className="flex items-center justify-between t-caption text-text-3">
                        <span>차량 (주황 점선)</span>
                        <span>{showDrivingRoute ? "표시" : "숨김"}</span>
                      </div>
                      <div className="t-body font-bold text-warning">
                        {formatDistanceM(routeResult.driving.distanceM)} · 약{" "}
                        {routeResult.driving.durationMin}분
                      </div>
                    </button>
                  )}
                  {!routeLoading && !routeResult?.driving && measurePoints.length >= 2 && (
                    <div className="rounded-lg bg-bg px-2.5 py-2 t-caption text-text-3">
                      차량 경로 없음 · 직선만 표시
                    </div>
                  )}
                  {routeResult?.walking && (
                    <button
                      type="button"
                      aria-pressed={showWalkingRoute}
                      onClick={() => setShowWalkingRoute((v) => !v)}
                      className={`rounded-lg px-2.5 py-2 text-left ${
                        showWalkingRoute
                          ? "bg-[rgba(13,148,136,.12)]"
                          : "bg-bg"
                      }`}
                    >
                      <div className="flex items-center justify-between t-caption text-text-3">
                        <span>
                          도보{" "}
                          {routeResult.walking.basis === "estimate" ? "추정" : ""}{" "}
                          (청록 점선)
                        </span>
                        <span>{showWalkingRoute ? "표시" : "숨김"}</span>
                      </div>
                      <div className="t-body font-bold text-success">
                        {formatDistanceM(routeResult.walking.distanceM)} · 약{" "}
                        {routeResult.walking.durationMin}분
                      </div>
                    </button>
                  )}
                  {measureLegs.length > 1 && (
                    <div className="flex flex-col gap-0.5">
                      {measureLegs.map((l) => (
                        <div
                          key={`${l.from}-${l.to}`}
                          className="flex items-center justify-between t-sub text-text-2"
                        >
                          <span>
                            {l.from} → {l.to}
                          </span>
                          <span className="font-bold text-text-1">
                            {formatDistanceM(l.meters)}
                          </span>
                        </div>
                      ))}
                      <div className="mt-0.5 flex items-center justify-between border-t border-line pt-1 t-sub">
                        <span className="text-text-3">이어 잰 합계</span>
                        <span className="font-bold text-ink">
                          {formatDistanceM(measureTotalM)}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}

              {selectedMeasureIdx != null && (
                <div className="rounded-lg border border-primary/30 bg-[rgba(27, 75, 145,.06)] px-2.5 py-2">
                  <div className="t-sub font-bold text-ink">
                    지점 {selectedMeasureIdx + 1} 선택됨
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMeasureRelocate(true)}
                      className="flex-1 rounded-lg bg-primary min-h-[40px] px-2 py-1.5 t-sub font-bold text-white md:min-h-6"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={deleteSelectedMeasurePoint}
                      className="flex-1 rounded-lg border border-danger/40 bg-danger-soft min-h-[40px] px-2 py-1.5 t-sub font-bold text-danger md:min-h-6"
                    >
                      삭제
                    </button>
                  </div>
                </div>
              )}

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMeasurePoints((p) => p.slice(0, -1));
                    setSelectedMeasureIdx(null);
                    setMeasureRelocate(false);
                  }}
                  disabled={measurePoints.length === 0}
                  className="flex-1 rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 disabled:opacity-40 md:min-h-6"
                >
                  되돌리기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMeasurePoints([]);
                    setSelectedMeasureIdx(null);
                    setMeasureRelocate(false);
                    setRouteResult(null);
                  }}
                  disabled={measurePoints.length === 0}
                  className="flex-1 rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 disabled:opacity-40 md:min-h-6"
                >
                  전체 삭제
                </button>
              </div>

              {measurePoints.length >= 2 && (
                <div className="flex flex-col gap-1.5 border-t border-line pt-2">
                  <div className="t-caption font-bold text-text-3">액션</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyMeasureSummary()}
                      className="rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                    >
                      거리 복사
                    </button>
                    <button
                      type="button"
                      onClick={() => openExternalDirections("car")}
                      className="rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                    >
                      차량 길찾기
                    </button>
                    <button
                      type="button"
                      onClick={() => openExternalDirections("walk")}
                      className="rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                    >
                      도보 길찾기
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMeasureIdx(0);
                        setMeasureRelocate(true);
                      }}
                      className="rounded-lg border border-line min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
                    >
                      시작점 수정
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setRadiusMode(false);
              setRadiusCenter(null);
              setMeasureMode(false);
              setMeasurePoints([]);
              setSelectedMeasureIdx(null);
              setMeasureRelocate(false);
              setRouteResult(null);
            }}
            /* [1104] 바탕 잉크 7% — 남색 6% 고정값은 다크 카드에서 단추 면이 안 보여 글자만 떠 있었다 */
            className="rounded-lg bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] min-h-[40px] px-2 py-1.5 t-sub font-bold text-text-2 md:min-h-6"
          >
            끝내기
          </button>
        </div>
      )}

      {/* [1213 간결] 줌 탭 판(폰 · md)과 그 캡션 상자를 걷었다 — 단계는 축척을 따른다. 캡션은 범례 안 한 줄 */}
      {/* 줌별 하단 정보 오버레이(보는 사람 수·전문가 수·조회수·급매 등)는
          집계 소스가 없어 허위 수치였으므로 사실 우선 원칙에 따라 제거함. */}

      {/* ===== 좌측 사이드 패널 (320px, 접기 핸들) =====
          단지를 고르면(infoComplex = 목록·마커·검색·인기목록 클릭 — [1097] 예전 selected 모달은 어디서도 열리지 않아 지웠다)
          이 목록은 사라지고 같은 자리에 단지 상세가 들어선다. 예전에는 infoComplex
          를 조건에서 빠뜨려, 마커를 눌러도 목록이 그대로 남고 상세가 지도 하단을
          가리는 채로 둘 다 떠 있었다(소유자 지적). */}
      {!infoComplex && panelOpen && (
        <aside
          data-tour="map-price-panel"
          className="glass-strong absolute bottom-[var(--nz-map-bottom-lane)] left-5 z-30 hidden w-[320px] flex-col overflow-hidden rounded-3xl md:flex"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 92px)" }}
        >
          <div className="flex items-baseline justify-between px-5 pb-2.5 pt-4">
            <div className="t-section text-ink">
              {popularScope === "viewport" ? "이 지역 인기 단지" : "전국 인기 단지"}
            </div>
            {/* [1215 간결] 범위 줄("보이는 지도 범위 기준")을 따로 두지 않고 머리 오른쪽 한 마디로 */}
            <div className="t-sub text-text-3">{popularScope === "viewport" ? "최근 거래순" : "확대 시 이 지역"}</div>
          </div>
          {/* ?region= 으로 들어왔음을 화면에서도 확인할 수 있게 — 관심지역 칩을
              눌렀는데 늘 같은 화면이 뜨던 예전과 달라졌다는 신호. */}
          {focusedRegion && (
            <div className="px-5 pb-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 t-sub font-bold text-primary">
                <Icon name="pin" size={11} />
                {focusedRegion}에서 시작
              </span>
            </div>
          )}
          {popularFailed && (
            /* [1028] "지도는 그대로 쓸 수 있어요" 꼬리를 뺐다. [1213 간결] 제목 · 설명 두 줄 → 한 줄 */
            <div className="mx-3 mb-2 rounded-lg border border-line bg-surface px-3.5 py-2.5 t-sub text-text-2">
              <b className="text-ink">인기 단지 불러오기 실패</b> · 잠시 후 다시
            </div>
          )}
          {danjiLoadFailed && (
            /* [970 · B-38] 실패한 건 지도 마커용 목록이다(아래 인기 단지는 멀쩡하다). [1213 간결] 한 줄 */
            <div className="mx-3 mb-2 rounded-lg border border-line bg-surface px-3.5 py-2.5 t-sub text-text-2">
              <b className="text-ink">지도에 표시할 단지 불러오기 실패</b> · 잠시 후 다시
            </div>
          )}
          {!danjiLoadFailed && regionMarkersLoadFailed && (
            <div className="mx-3 mb-2 rounded-lg border border-line bg-surface px-3.5 py-2.5 t-sub text-text-2">
              <b className="text-ink">시·군·구별 평균 불러오기 실패</b> · 잠시 후 다시
            </div>
          )}
          {txType === "rent" && (
            <div className="px-5 pb-1.5 t-caption text-text-3">
              목록 가격은 매매 실거래 평균 · 전세 보증금은 지도 마커
            </div>
          )}
          {/* [1213 간결] 빈 상태 한 줄 — "조건에 맞는 단지 없음 · 조건 풀기" */}
          {!danjiLoadFailed && (rangeActive || commuteActive || cxOn) && filteredDanji.length === 0 && (
            <div className="flex items-center justify-center gap-2 px-5 py-4 t-sub text-text-2">
              <span>조건에 맞는 단지 없음</span>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[40px] items-center t-sub font-bold text-primary underline md:min-h-6"
              >
                조건 풀기
              </button>
            </div>
          )}
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-3">
            {/* [1028] 가격·면적·준공·세대수 범위는 인기 목록 조회에 그대로 실린다(/api/map/popular) — "상세 필터와 무관"은
                틀린 말이었다. 반영되지 않는 것은 출퇴근 조건뿐이라 그때만 적는다. */}
            {/* [1053] 단지 조건(난방 · 주차 · 시공사 …)도 서버 순위에는 실리지 않는다. [1213 간결] 두 줄 → 한 줄 */}
            {(commuteActive || cxOn) && popular.length > 0 && (
              <div className="px-2 pb-1 t-caption text-text-3">
                {[commuteActive ? "출퇴근" : null, cxOn ? "단지 조건" : null].filter(Boolean).join(" · ")} = 인기 순위 미반영
              </div>
            )}
            {!popularFailed && !popularLoading && popular.length === 0 && (
              <div className="px-2 py-6 text-center t-sub text-text-3">
이 영역에는 실거래가 기록된 단지 없음
              </div>
            )}
            {/* 목록이 채워지기 전에는 빈 칸이었다 — 결과가 통째로 튀어나오며
                패널이 점프했다. 같은 모양으로 자리를 먼저 잡는다. */}
            {popularLoading && popular.length === 0 && !popularFailed && (
              <div className="flex flex-col gap-2 px-1 py-1">
                {[0, 1, 2, 3, 4].map((k) => (
                  <div key={k} className="card flex items-center gap-3 rounded-lg px-4 py-3">
                    <span className="skeleton h-4 w-4 rounded" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="skeleton h-3.5 w-[70%] rounded" />
                      <span className="skeleton h-2.5 w-[45%] rounded" />
                    </span>
                    <span className="skeleton h-7 w-12 rounded" />
                  </div>
                ))}
              </div>
            )}
            {popular.map((p, i) => {
              /* 순위 근거(최근 6개월 거래 건수)를 **길이**로도 보인다.
                 숫자만 세로로 늘어놓으면 1위와 9위의 차이가 안 읽힌다. */
              const barPct = popularMax > 0
                ? Math.max(4, Math.round((p.recentTradeCount / popularMax) * 100))
                : 0;
              const priceLabel = manwonLabel(p.avgPriceManwon ?? undefined);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openInfoPanel(p.id, p.name, p.lat, p.lng)}
                  /* 선택 상태 테두리는 두지 않는다 — 이 목록은 아무것도 선택되지
                     않았을 때만 그려지므로(위 조건) 선택된 항목이 있을 수 없다. */
                  className="tile card flex items-center gap-3 rounded-lg px-4 py-3 text-left"
                >
                  {/* 순위를 눈에 보이게 — "왜 이 순서인가"가 목록의 뜻이다 */}
                  {/* [1232 · E10] 순위 1~3 · 평균가 · 막대가 파랑이었다 — 잉크 테마(파랑은 글 안 링크 · 하락에만): 1~3위 잉크 굵게 · 평균가 잉크 · 막대 회색 */}
                  <span
                    className={`t-num shrink-0 t-body ${
                      i < 3 ? "font-bold text-ink" : "text-text-3"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="t-section block truncate text-ink">{p.name}</span>
                    <span className="t-caption flex flex-wrap items-center gap-x-1.5 text-text-3">
                      <span className="truncate">{p.regionName}</span>
                      {p.buildYear ? <span>· {p.buildYear}년</span> : null}
                      {priceLabel ? (
                        <span className="t-num font-bold text-ink">· 평균 {priceLabel}</span>
                      ) : null}
                    </span>
                    <span className="rank-track text-text-3" aria-hidden="true">
                      <span className="rank-fill" style={{ width: `${barPct}%` }} />
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {/* 순위 근거를 그대로 적는다 — 숨은 점수로 줄 세우지 않는다 */}
                    <span className="t-num block t-body text-ink">
                      {p.recentTradeCount.toLocaleString("ko-KR")}건
                    </span>
                    <span className="t-caption block text-text-3">최근 6개월</span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* ===== 모바일 목록 뷰 (지도↔목록 전환) — 데스크탑은 좌측 패널이 담당 ===== */}
      {mobileView === "list" && (
        <div
          className="absolute inset-x-0 bottom-0 z-30 flex flex-col bg-bg md:hidden"
          /* [970 · B-19] 86px 은 상단 검색 카드 높이에 못 미쳐 목록 헤더("○○ 단지 N")가
             검색창 아래 깔렸다(감사 실측) — 검색 카드 아래(134px)에서 시작한다. */
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 122px)" }}
        >
          <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-3">
            {/* [1222 · 23] 머리 이름 = 목록이 실제로 무엇인지(화면 기준 "이 지역 단지" / 줌아웃 "전국 인기 단지") — 예전 "{regionLabel} 단지 30"은
                전국 시드에 최빈 시/도 이름을 붙인 것이라 지도를 옮겨도 "서울"이었다. 수는 화면 점까지 이은 목록 길이 */}
            <div className="min-w-0 truncate t-section text-ink">
              {mobileListTitle(popularScope)} {danjiLoadFailed ? "—" : mobileListDanji.length}
              {!danjiLoadFailed && (rangeActive || commuteActive) && (
                <span className="ml-1 t-sub font-bold text-primary">필터 적용</span>
              )}
            </div>
            {/* [1221] 소유자 "이런 문구는 생략" — 머리 오른쪽 「국토부 실거래 평균」 꼬리표를 뺐다 */}
            {/* [1222 · 23] 정렬 두 가지 — 거래 많은 순(최근 거래 건수) · 가격순(평균 매매가 높은 순). 두 곳 이상일 때만 */}
            {mobileListDanji.length > 1 && (
              <div className="seg shrink-0" role="group" aria-label="목록 정렬">
                {MOBILE_LIST_SORTS.map((o) => (
                  <button key={o.id} type="button" aria-pressed={listSort === o.id} onClick={() => setListSort(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {mobileListDanji.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-5 py-10 text-center">
              {/* 2026-07-26: 조회 실패도 여기로 떨어져서 "이 지역 단지 목록을 준비 중이에요"
                  라고 안내했다 — 수집이 안 된 것과 못 읽은 것은 전혀 다른 사건이다. [1213 간결] 문구 · 단추 한 줄 */}
              <div className="t-sub text-text-2">
                {danjiLoadFailed
                  ? "단지 목록 불러오기 실패 · 잠시 후 다시"
                  : rangeActive || commuteActive
                    ? "조건에 맞는 단지 없음"
                    : "이 지역 단지 목록 준비 중"}
              </div>
              {!danjiLoadFailed && (rangeActive || commuteActive) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[40px] items-center t-sub font-bold text-primary underline md:min-h-6"
                >
                  조건 풀기
                </button>
              )}
            </div>
          ) : (
            <div
              className="flex flex-1 flex-col gap-2 overflow-y-auto px-4"
              style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 96px)" }}
            >
              {/* [968 · 25] 처음 40개만 + "더 보기". 각 카드는 .cv-auto(content-visibility:
                  auto, globals.css [968 · 7]) — 스크롤 밖 카드는 레이아웃·페인트를 미룬다. */}
              {visibleDanji.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    selectDanji(d.id);
                    setMobileView("map"); // 상세 패널이 지도 위에 뜨므로 지도로 복귀
                  }}
                  className="cv-auto card flex min-w-0 items-baseline gap-2 rounded-lg bg-surface px-4 py-3 text-left"
                >
                  {/* [1220] 소유자 "이런건 한줄로" — 이름 · 연식 · 동(· 면적 · 내 노트) · 가격을 한 줄에. 길면 이름 쪽만 줄임표 */}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="t-body font-bold text-ink">{d.name}</span>
                    {/* [1218 · 38] 노트 수 — 내 노트 수만(로그인 · 덧입힘) */}
                    <span className="t-sub text-text-3">
                      {[d.meta, d.size].filter(Boolean).length ? ` · ${[d.meta, d.size].filter(Boolean).join(" · ")}` : ""}
                      {d.note ? <span className="font-bold text-text-2"> · 내 {d.note}</span> : null}
                    </span>
                  </span>
                  {/* [1218 · 35] "표본 부족" 꼬리표 대신 가격을 회색으로 — 표본이 적은 값이라는 뜻(전월비는 생략) */}
                  {isLowSample(d.latestDealCount) ? (
                    <span className="shrink-0 t-body font-bold tabular-nums text-text-3" title="최근 달 거래 3건 미만">{d.price}</span>
                  ) : (
                    <span className="shrink-0 tabular-nums">
                      <span className="t-body font-bold text-ink">{d.price}</span>
                      {d.delta ? <span className={`ml-1 t-sub ${deltaClass(d.deltaTone)}`}>{d.delta}</span> : null}
                    </span>
                  )}
                </button>
              ))}
              {listRemaining > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setListPage({
                      source: mobileListDanji,
                      limit: listLimit + MAP_LIST_PAGE_SIZE,
                    })
                  }
                  className="btn-soft mt-1 rounded-lg px-4 py-3 t-body font-bold"
                >
                  더 보기 ({listRemaining.toLocaleString("ko-KR")}개 남음)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 모바일 지도↔목록 토글 (탭바 위 플로팅) */}
      {/* 상세 필터 패널이 열려 있으면 숨긴다 — 패널이 이 버튼(131~271 × 737~778)
          위에 그대로 덮여(실측 140×41px) 눌리지 않는다. */}
      {/* [968 · 24] 끌기 중엔 아래로 비킨다(inert) — 멈추면 1.2초 뒤 제자리 */}
      {!filtersExpanded && (
        <button
          type="button"
          inert={chromeCompact}
          onClick={() => {
            /* [1218 · 34] 고른 보기를 기억한다(다음 방문에 그대로) */
            const next = mobileView === "map" ? "list" : "map";
            setMobileView(next);
            writeStoredMobileView(next, safeLocalStorage());
          }}
          className={`glass-strong absolute left-1/2 z-40 inline-flex min-h-10 items-center gap-1.5 -translate-x-1/2 rounded-full px-5 py-2.5 t-body font-bold text-ink shadow-[0_8px_22px_rgba(16,28,54,.2)] md:hidden ${chromeFoldDownClass}`}
          style={{ bottom: "calc(max(6px, env(safe-area-inset-bottom, 0px)) + 62px)" }}
        >
          {/* [1012 · 규칙 4] 이모지(☰·🗺) → 선 아이콘 */}
          <Icon name={mobileView === "map" ? "menu" : "map"} size={16} />
          {mobileView === "map" ? "목록 보기" : "지도 보기"}
        </button>
      )}

      {/* 접기 핸들 ‹ */}
      <button
        type="button"
        onClick={() => setPanelOpen((v) => !v)}
        aria-label={panelOpen ? "패널 접기" : "패널 열기"}
        className={`absolute top-1/2 z-30 hidden h-16 w-4 -translate-y-1/2 items-center justify-center rounded-r-xl border border-line bg-[var(--glass-bg-strong)] t-sub text-text-3 shadow-[6px_0_14px_rgba(16,28,54,.08)] md:flex ${
          panelOpen ? "left-[340px]" : "left-0"
        }`}
      >
        {panelOpen ? "‹" : "›"}
      </button>

      {/* ===== 단지 정보 패널 (item2) — 검색/포인트 선택 시 실데이터 하단 시트 ===== */}
      {infoComplex && (
        <ComplexInfoPanel
          complexId={infoComplex.id}
          initialName={infoComplex.name}
          focusNoteId={focusNoteId}
          onClose={closeInfoPanel}
          onLoaded={handleInfoLoaded}
          onComparePair={openPairFromPanel}
          /* [1219 · 32] 작은 카드의 내 노트 수 — 목록이 이미 아는 값(page.tsx myNoteCount) */
          myNoteLabel={danji.find((d) => d.id === infoComplex.id)?.note ?? null}
        />
      )}

      {/* ===== [1211] 단지 vs 단지 비교 팝업 ===== */}
      {pairSlug && <ComplexPairPopup slug={pairSlug} onClose={closePairPopup} onLocate={locatePair} />}

      {/* ===== 매물 미리보기 패널 (하단 시트) ===== */}
      {listingPreviewId && (
        <ListingPreviewPanel
          listingId={listingPreviewId}
          onClose={() => setListingPreviewId(null)}
        />
      )}

      {/* ===== [1219 · 33] 내 위치로 — NaverMap 내장 단추와 같은 자리 · 같은 44px(review-1054 D5) ===== */}
      <button
        type="button"
        onClick={goToMyLocation}
        disabled={locating}
        aria-busy={locating}
        aria-label="내 위치로 이동"
        title="내 위치로"
        data-testid="map-locate"
        className={`max-md:bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+62px)] md:bottom-[calc(env(safe-area-inset-bottom,0px)+78px)] glass absolute right-[15px] z-30 h-[44px] w-[44px] items-center justify-center rounded-full text-text-1 shadow-md disabled:opacity-60 ${
          mapFallback ? "hidden" : mobileView === "list" ? "hidden md:flex" : "flex"
        }`}
      >
        {locating ? <span className="t-body leading-none">…</span> : <Icon name="pin" size={20} />}
      </button>

      {/* ===== 우하단 세로 스택 =====
           safe-area-inset-bottom 기준으로 위로 쌓는다. 겹치지 않게 한 번에 적어 둔다.
             현재 위치 ◎ ([1219 · 33] 내 위치로)  78 ~ 122
             줌 컨트롤 ＋ －             134 ~ 220   ([1053] 버튼 34 → 40px)
             매물 등록                   232 ~ 276
           예전에는 여기 ◎ 가 두 개였다. NaverMap 의 44px 버튼(78~122)과 아래 줌
           열의 34px ◎(88~122)가 같은 자리에 겹쳐 그려져, 실제로는 위에 있는 하나만
           눌렸다. 그런데 가려진 쪽(줌 열)이 아니라 보이는 쪽이 더 나은 구현이라
           다행이었을 뿐이다 — 줌 열 버튼은 확대도 하지 않고, 위치 실패를 알려 주지도
           않으며, center 상태가 그대로면 두 번째 누름이 아무 일도 하지 않았다.
           그래서 줌 열의 ◎ 를 지우고 NaverMap 것만 남긴다. */}
      {/* [1213 간결] 매물 레이어가 켜져 있을 때만 — 실거래만 보는 동안엔 지도 위 단추 하나를 덜 띄운다 */}
      {showListings && (
      <Link
        href="/listings/new"
        aria-label="매물 등록"
        /* 모바일(402폭)에서 상세 필터 패널은 16~316 을 차지하고 이 버튼은
           272~382 이라 44×43px 이 겹친다. md 768폭에서도 패널(364~664)이 이
           버튼(638~748)의 왼쪽 26px 을 덮었다(실측 26×43px). 패널이 떠 있는
           동안은 lg 이상에서만 둔다 — 덮인 버튼은 눌리지 않으면서 눌릴 것처럼
           보인다. lg 에서는 패널이 200~500 이라 겹치지 않는다. */
        /* [968 · 24] 모바일 끌기 중엔 비킨다 — md 이상에서는 chromeCompact 가 늘 false */
        inert={chromeCompact}
        /* [1084] 채운 파랑 → 흰 알약 — 한 화면에 채운 파랑이 셋(노트 쓰기 · 매물 등록 · 적용)이었다(운영 실측). 지도의 주 행동은
           "이 지역 노트 쓰기" 하나로 두고 매물 등록은 보조 단추로 */
        className={`max-md:bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+216px)] md:bottom-[calc(env(safe-area-inset-bottom,0px)+232px)] press absolute right-5 z-30 items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-3 t-body font-bold text-ink no-underline shadow-[0_6px_18px_rgba(16,28,54,.18)] ${
          filtersExpanded ? "hidden lg:flex" : "flex"
        } ${chromeFoldDownClass}`}
        
      >
        <span className="t-body leading-none">＋</span>
        매물 등록
      </Link>
      )}

      {/* ===== 우하단 줌 컨트롤 =====
          [970 · B-37] 폴백(지도를 못 그림)에서는 숨기고, 모바일 목록 뷰가 지도를 덮고 있을
          때도 숨긴다(md 이상은 목록이 사이드바라 지도가 보인다).
          [1008 · M] level 은 idle 마다 실제 줌으로 맞춰지므로 한 칸은 "지금 보이는 축척"에서 한 칸이다.
          범위는 SDK 줌 범위(6~21)와 같게 — 예전 1~14 자르기는 핀치로 끝까지 간 뒤 반대로 튀었다. */}
      <div
        className={`max-md:bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+118px)] md:bottom-[calc(env(safe-area-inset-bottom,0px)+134px)] absolute right-5 z-30 flex-col gap-1.5 ${
          mapFallback ? "hidden" : mobileView === "list" ? "hidden md:flex" : "flex"
        }`}
        
      >
        {/* [1053] 34px → 40px(폰 탭 하한). 열 높이 74 → 86 이라 아래 매물 등록 버튼을 220 → 232 로 올렸다. */}
        <button
          type="button"
          aria-label="확대"
          onClick={() => setLevel((v) => stepLevel(v, -1))}
          className="glass flex h-[40px] w-[40px] items-center justify-center rounded-lg t-body text-text-1"
        >
          ＋
        </button>
        <button
          type="button"
          aria-label="축소"
          onClick={() => setLevel((v) => stepLevel(v, 1))}
          className="glass flex h-[40px] w-[40px] items-center justify-center rounded-lg t-body text-text-1"
        >
          －
        </button>
      </div>

      {/* [1193] 우하단 범례 열(정비사업 종류 · 임장한 단지)은 좌하단 범례 한 장으로 합쳤다 */}
      {/* [1215 간결] 폰 좌하단 "금액 = 실거래 평균 ▸" 알약(+ 펼침 범례)은 걷었다 — 아래 가운데 "목록 보기"와 단추 둘이 나란히 떠 있었다.
          범례는 상세 필터 패널의 "지도 레이어" 칸 안(data-testid="map-phone-legend")으로 옮겼다. */}

      {/* 정비사업 종류 범례(#20)는 위 우하단 범례 열 안으로 옮겼고, 조회 실패
          안내는 상태 안내 열(mapNotices)로 옮겼다. 매물 레이어의 실패/빈 인벤토리
          안내도 같은 열에 있다 — 상단 88px 자리는 모바일 검색창과 md 필터 칩이
          쓰고 있어 카드가 그 아래로 깔렸기 때문이다. */}

      {/* 좌하단 범례 열 — C1 시세 색상 범례(위) + C8 가격 표기 범례(아래).
          예전에는 둘이 각각 absolute 였고, 위 카드가 아래 카드의 높이를 손으로
          적어(`bottom + 88px` = C8 실측 79 + 여백 9) 자리를 잡았다. 폭이 좁아져
          C8 이 한 줄 늘어나는 순간 그 숫자만 조용히 틀려서 두 범례가 24px 겹쳤다
          (768폭 실측 130×24px). 형제의 높이는 짐작하지 말고 레이아웃이 재게 둔다.
          두 범례 모두 상세 필터 패널이 열리면 접는다. 패널은 md 364~664 를
          차지해 이 자리를 통째로 덮는데(실측 216×128px 완전 포함), 덮인 범례는
          읽을 수 없으면서 "지도에 안내가 있다"는 인상만 남긴다. */}
      {/* [1193] 범례 한 장 — 접힌 때는 색 막대 한 줄 + "범례 ▾". 펼치면 눈금 · 출처 · 가격 표기 · 정비사업 종류 · 임장한 단지.
          예전에는 좌하단 둘(평단가 · 가격 표기 안내) + 우하단 둘(정비사업 종류 · 임장한 단지) 네 장이 늘 떠 있었다. */}
      {!filtersExpanded && (
        <div
          className={`absolute bottom-[var(--nz-map-bottom-lane)] z-30 hidden w-[216px] flex-col md:flex ${mdLeftLegendX}`}
        >
          <div className="glass flex max-h-[calc(100vh_-_260px)] flex-col gap-1.5 overflow-y-auto rounded-xl px-3 py-2">
            {deskLegendOpen && (
              <div className="flex flex-col gap-1.5 border-b border-line pb-2">
            {showPriceOverlay && (
            <>
            {txType === "rent" ? (
              <>
                {/* item2 — 전세 모드 범례: 매매 평단가 색표를 보증금에 갖다 붙이지 않는다 */}
                <div className="t-sub font-bold text-ink">전세 평균 보증금</div>
                <div className="flex items-center gap-1.5 t-sub text-text-1">
                  <span
                    className="h-[9px] w-[9px] shrink-0 rounded-full"
                    style={{ background: JEONSE_MARKER_COLOR }}
                  />
                  <span>확대하면 단지별 보증금 표시</span>
                </div>
                <div className="t-caption text-text-3">
                  국토교통부 전월세 실거래 중 전세 계약 기준 · 월세 계약 제외
                  {ymLabel(priceMeta.latestYm) ? ` · ~${ymLabel(priceMeta.latestYm)} 신고분` : ""}
                  {priceMeta.txCount > 0
                    ? ` · 화면 내 ${priceMeta.txCount.toLocaleString("ko-KR")}건`
                    : ""}
                </div>
              </>
            ) : (
              <>
                <div className="t-sub font-bold text-ink">실거래 평단가 (만원/평)</div>
                <div>
                  <div className="flex overflow-hidden rounded-sm">
                    {PRICE_TIERS.map((t) => (
                      <span
                        key={t.slug}
                        className="h-[10px] flex-1"
                        style={{ background: t.color }}
                        title={t.label}
                      />
                    ))}
                  </div>
                  {/* 눈금 — 색이 갈리는 지점을 정확한 값으로 표시 */}
                  <div className="relative mt-[3px] h-[12px]">
                    {PRICE_TIERS.slice(1).map((t, i) => (
                      <span
                        key={t.slug}
                        className="absolute top-0 -translate-x-1/2 t-caption text-text-3"
                        style={{ left: `${((i + 1) / PRICE_TIERS.length) * 100}%` }}
                      >
                        {t.minManwon.toLocaleString("ko-KR")}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 t-sub text-text-1">
                  <span
                    className="h-[9px] w-[9px] shrink-0 rounded-sm"
                    style={{ background: NO_DATA_COLOR }}
                  />
                  <span>{NO_PRICE_LABEL}</span>
                </div>
                {/* [1053] 마커에 평당가 말고 다른 값을 적는 중이면 범례가 그 사실을 말한다(색 단계는 단지 묶음 · 평균가에만) */}
                {markerMetric !== "pyeong" && (
                  <div className="t-caption font-bold text-text-2">
                    단지 마커 숫자 = {MARKER_METRIC_OPTIONS.find((o) => o.key === markerMetric)?.label ?? ""}
                    {markerMetric === "price" ? "" : " · 가격 색 없음"}
                  </div>
                )}
                <div className="t-caption text-text-3">
                  {PRICE_LEGEND_BASIS}
                  {ymLabel(priceMeta.latestYm) ? ` · ~${ymLabel(priceMeta.latestYm)} 신고분` : ""}
                  {priceMeta.txCount > 0
                    ? ` · 화면 내 ${priceMeta.txCount.toLocaleString("ko-KR")}건`
                    : ""}
                </div>
              </>
            )}
            </>
            )}
                {showListings && (
                  <div className="flex flex-col gap-1">
                    <div className="t-caption font-bold text-ink">가격 표기</div>
                    <div className="flex items-center gap-1.5 t-caption text-text-1">
                      <span className="h-[8px] w-[8px] shrink-0 rounded-full bg-primary" />
                      <span>매물 = 호가(등록가)</span>
                    </div>
                    <div className="flex items-center gap-1.5 t-caption text-text-1">
                      <span className="h-[8px] w-[8px] shrink-0 rounded-full" style={{ background: JEONSE_MARKER_COLOR }} />
                      <span>실거래 = 국토부 확정가</span>
                    </div>
                  </div>
                )}
                {showRedevelopment && redevLegend.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <div className="t-caption font-bold text-ink">정비사업 종류</div>
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      {redevLegend.map((it) => (
                        <div key={it.label} className="flex items-center gap-1 t-caption text-text-1">
                          <span className="h-[8px] w-[8px] shrink-0 rounded-full" style={{ background: it.color }} />
                          <span className="whitespace-nowrap">{it.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="t-caption text-text-3">{zoomCaption(zoom, level)}</div>
                <div className="flex gap-3 t-caption text-text-1">
                  <span className="flex items-center gap-1.5">
                    <span className="h-[8px] w-[8px] rounded-sm bg-primary" />
                    임장한 단지
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-[8px] w-[8px] rounded-sm border border-line-strong bg-surface" />
                    미방문
                  </span>
                </div>
              </div>
            )}
            <button
              type="button"
              aria-expanded={deskLegendOpen}
              onClick={() => setDeskLegendOpen((v) => !v)}
              className="flex min-h-8 w-full items-center gap-2 text-left t-caption font-bold text-text-1"
            >
              {deskLegendOpen ? (
                <span className="flex-1" />
              ) : txType !== "rent" && showPriceOverlay ? (
                <span className="flex h-[8px] flex-1 overflow-hidden rounded-sm" aria-hidden="true">
                  {PRICE_TIERS.map((t) => (
                    <span key={t.slug} className="h-full flex-1" style={{ background: t.color }} />
                  ))}
                </span>
              ) : (
                <span className="flex-1">{txType === "rent" ? "전세 평균 보증금" : "지도 표시"}</span>
              )}
              {/* dead-control-ok: 이 줄 전체가 범례를 여닫는 button — 꺾쇠는 열림 표시 */}
              <span className="shrink-0">범례 {deskLegendOpen ? "▾" : "▴"}</span>
            </button>
          </div>
        </div>
      )}

      {/* ===== 중앙 하단 플로팅 카테고리 바 (홈 인디케이터 위로 세이프에어리어 오프셋) =====
           `left-1/2 + -translate-x-1/2` 로 가운데를 잡으면 이 바가 쓸 수 있는 가로는
           화면의 절반뿐이다(shrink-to-fit 의 포함 블록이 left 기준 오른쪽 남은 폭).
           md 768폭에서 필요한 402px 를 384px 로 눌러 "동네이야기"가 줄바꿈했고,
           바 높이가 51 → 71px 로 늘어 아래 예약 레인(51px 기준)을 20px 뚫고 올라와
           좌우 범례 다섯 개를 11px 씩 덮었다(768폭 실측).
           inset-x-0 + mx-auto 로 바꾸면 가운데 정렬은 그대로면서 가로 전체를 쓴다. */}
      {/* [1101 · 아래 바 통일] 폰(md 미만)은 다른 화면과 같은 탭바(홈 · 지도 · 기록 · 동네 · 마이)를 쓴다 — 예전엔 지도만
          "홈 · 임장노트 · 지도" 알약이라 화면을 옮기면 아래 바의 이름 · 순서 · 모양이 바뀌었다. 단지 판(z-48 바닥 시트)이
          열린 동안은 탭바가 그 아래 단추를 덮으므로 그리지 않는다. md+ 는 이 알약이 내비(헤더 메뉴와 같은 이름). */}
      {!infoComplex && <TabBar />}
      <nav
        ref={mapNavRef}
        className="glass-strong absolute inset-x-0 z-40 mx-auto hidden w-fit max-w-[calc(100vw_-_24px)] items-center gap-0.5 rounded-full p-1.5 md:flex"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
      >
        <Link
          href="/"
          className="flex items-center gap-1.5 rounded-full px-4 py-[9px] t-body font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary"
        >
          <HomeIcon />홈
        </Link>
        <Link
          href="/notes"
          className="rounded-full px-4 py-[9px] t-body font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary"
        >
          임장노트
        </Link>
        {/* 현재 페이지 표시 — 옆의 <Link> 들과 생김새가 비슷해 눌러 보게 되므로
            aria-current 로 "여기가 지금 보고 있는 화면"임을 스크린리더에도 알린다. */}
        <span
          aria-current="page"
          className="rounded-full bg-[rgba(27, 75, 145,.12)] px-4 py-[9px] t-body font-bold text-primary"
        >
          지도
        </span>
        <Link
          href="/analysis"
          className="hidden rounded-full px-4 py-[9px] t-body font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary md:block"
        >
          AI 분석
        </Link>
        <Link
          href="/town"
          className="hidden rounded-full px-4 py-[9px] t-body font-semibold text-text-1 transition-colors hover:bg-[rgba(27, 75, 145,.08)] hover:text-primary md:block"
        >
          동네
        </Link>
      </nav>

    </div>
  );
}
