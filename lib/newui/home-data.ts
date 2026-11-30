/**
 * 새 디자인 홈(`app/page.tsx`) 전용 데이터 헬퍼.
 *
 * 구 코드베이스의 서버 함수를 그대로 사용한다:
 * - `loadHomeData()`            → 동네이야기 게시글·모임·리포트·통계 (lib/landing/data)
 * - `getAllRegionSnapshots()`   → 지역 시세 카드 (market_region_price, lib/market/store)
 * - `market_region_monthly`     → [1002] 지역 시세 카드 **폴백**(스냅샷 실패·0건 시 마지막 월 집계)
 * - `market_price_indices`      → 매매가격지수(REB 서울, 직접 select — 읽기 전용)
 * - `getRegionSeries()`         → 매매가격지수 폴백 (market_region_series, lib/market/store)
 * - `market_region_monthly`     → AI 시장 브리핑 (최근 월 등락 집계, 1시간 캐시)
 * - `platform_activity_events`  → 오늘 활동 건수(KST 오늘, 계측 이벤트 제외)
 * - `listPublicNoteCards()`     → 공개 임장노트 (inspection_notes, 카드 컬럼만 — 본문 제외)
 * - `getMortgageRates()`        → 주담대 금리 (금융감독원 finlife, lib/finance/mortgage-rates)
 *
 * 모든 조회는 실패/빈 데이터 시 null·빈 배열을 반환하고, 페이지 쪽에서
 * 기존 목업 값으로 폴백한다. DB 쓰기 없음.
 */
import "server-only";
import { NOTE_SCORE_HIGH } from "@/lib/notes/score-band";
import { newsImageUrl } from "@/lib/town/shared";
import { unstable_cache } from "next/cache";
import { loadHomeData, type HomeData, EMPTY_HOME_DATA } from "@/lib/landing/data";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import { isCollectingFromEmpty } from "@/lib/market/fresh-db";
import { getServiceSupabase } from "@/lib/supabase/service";
import { getAllRegionSnapshots, getRegionSeries } from "@/lib/market/store";
import type { RegionMarketSnapshot } from "@/lib/market/types";
import {
  listPublicNoteCards,
  inspectionAverageScore,
  type PublicNoteCard,
} from "@/lib/inspection/store-db";
import { getMortgageRates } from "@/lib/finance/mortgage-rates";
import { SEOUL_DISTRICTS } from "@/lib/map/seoul-districts";
import { isLabNoteLabel } from "@/lib/inspection/store-db";
import { readRelatedTownPosts } from "@/lib/newui/board-posts";
import { listHiddenPostIds } from "@/lib/moderation/reports-store";
import { postAttachments } from "@/lib/community/attachments";
import { isStoryPost } from "@/lib/town/post-href";
import { logger } from "@/lib/log";
import {
  CARD_REGIONS,
  CARD_REGION_MONTHLY_NAMES,
  deltaOf,
  fillMissingRegionCards,
  formatEok,
  periodLabelOf,
  regionCardsFromMonthly,
  applyCardSeries,
  cardSeriesFromRows,
  type CardSeries,
  type MonthlyRow,
} from "@/lib/newui/home-region-fallback";
import { briefingFromDeltas, briefingFromIndexRows, districtMovesFromIndexRows } from "@/lib/newui/home-briefing";

export type DeltaTone = "up" | "down" | "flat";

export interface HomeRegionCard {
  id: string;
  name: string;
  /** 예: "서울 · 37건" */
  meta: string;
  /** [950] 스냅샷 기준월 — 예: "7월". 티커·카드·한 줄 문장이 같은 시점을 적는다(홈 비판 ⑥). */
  periodLabel: string | null;
  /** 예: "32.5억" */
  price: string;
  /** 예: "▼ 4.2%" */
  delta: string;
  tone: DeltaTone;
  /** 카드 클릭 목적지 — 지도 지역 딥링크 */
  href: string;
  /** KB 주간 매매가격지수 최근 시계열(오름차순, 실데이터). 없으면 빈 배열 — 그리지 않는다. */
  spark: number[];
  /**
   * [1002] true 면 실시간 스냅샷이 아니라 `market_region_monthly` 의 **마지막 온전한 월
   * 집계**로 만든 카드다(lib/newui/home-region-fallback). 값은 실측이지만 시점이 오래됐으니
   * 화면은 "마지막 집계" 라고 적는다. 없으면(undefined) 스냅샷 카드.
   */
  stale?: boolean;
  /* ── [1009 · H] 표기 표준용 새 필드(기존 문자열 필드는 그대로 — /api/home/personal 등 소비자 호환) ── */
  /** 시/도 — "서울" · "경기" */
  city?: string;
  /** 거래 건수 — 없으면 null. **어느 달·어느 원천인지는 tradesYm·tradesSource** (카드 기준월과 다를 수 있다) */
  trades?: number | null;
  /**
   * [1009 · H 리뷰] trades 의 실제 달(yyyymm). 스냅샷 trade_count 는 스냅샷 기준월(지수 달, 예 202608)이 아니라
   * 부동산원 월간 거래량 시계열의 **최신 달(예 202607)** 값이었다 — 남양주 "8월 거래 2,646건"은 7월 값. 그래서 스냅샷
   * 값을 쓰지 않고 시계열(market_region_series trade_count)에서 제 달과 함께 싣는다. 모르면 null(화면은 "최근").
   */
  tradesYm?: string | null;
  /** trades 원천 — "reb": 한국부동산원 월간 거래량 · "molit": 국토부 신고 월 집계(계약월 기준) */
  tradesSource?: "reb" | "molit";
  /** changePct 가 가리키는 달(yyyymm) — 카드 기준월(periodLabel)과 다르면 화면이 그 달을 적는다 */
  changeYm?: string | null;
  /** 전월 대비 변동률(%) 원값 — `delta` 문자열의 근거. 모르면 null(화면은 "변동 미상") */
  changePct?: number | null;
  /**
   * 변동률이 무엇의 변화인가 — "index": 부동산원 매매가격지수 전월비(스냅샷 sale_change),
   * "avg": 국토부 신고 실거래 **평당가 평균** 전월비(월 집계 trend_delta_pct — 운영 DB 함수 refresh_market_region_monthly,
   * 두 달 모두 10건 이상일 때만 값, 거래 구성 변화 포함). 카드의 큰 숫자(평균 거래가)의 변화가 아니다.
   * 같은 "▲ 1.2%"라도 뜻이 달라 화면이 기준을 적는다(표기 표준: 비교 기준 명시).
   */
  changeBasis?: "index" | "avg";
}

export interface HomeNoteItem {
  id: string;
  title: string;
  /** 예: "78점" */
  score: string;
  hot: boolean;
  /** [950] "lab" = 내집나우 Lab 데이터·AI 편집 노트, "user" = 사람이 쓴 노트 */
  kind: "lab" | "user";
  /** [1015 · 썸네일] 행 왼쪽 정사각 썸네일 주소(고른 템플릿 → 첫 사진), 없으면 null */
  cover: string | null;
  /** 동네·단지 한 줄(메타) — 목록 행의 보조 줄 */
  region: string;
  /** [1218 · 3] 썸네일 아래 한 줄 — 단지 이름(apt_name, 없으면 제목 앞머리). 지역은 region(aria-label)에 */
  aptName: string;
}

/** [950] 커뮤니티 글이 없을 때 홈이 대신 보여 주는 자동수집 뉴스 한 줄 */
export interface HomeNewsItem {
  id: string;
  title: string;
  source: string | null;
  /** YYYY.MM.DD */
  when: string | null;
  /** [1007] 표시 시각(ISO) — source_published_at 없으면 created_at. <time dateTime> 용 */
  publishedAt: string | null;
  /** [1015] 원문 매체 대표 사진(og:image) — 없으면 null(사진 칸을 그리지 않는다) */
  image: string | null;
}

/**
 * [1007 · P2] 홈 "동네이야기" 블록의 이웃 글 한 장 — 1006 이야기 카드(.story-*)의 축약.
 * 뉴스(HomeNewsItem)와 **같은 배열**(readRelatedTownPosts, 5분 데이터 캐시)에서 isStoryPost 로
 * 갈라 만든다 — 추가 조회 없음. link_only·숨김(신고 누적) 글은 뺀다(/town 피드와 같은 규칙).
 */
export interface HomeStoryItem {
  id: string;
  title: string;
  author: string;
  /** "서울 송파구" — 없으면 null */
  region: string | null;
  createdAt: string;
  comments: number;
  photos: number;
}

export interface HomePostItem {
  id: string;
  rank: number;
  title: string;
  comments: number;
}

export interface HomeMeetingItem {
  id: string;
  /** 예: "과천지식정보타운 · 07/26(토) · 4/6" */
  label: string;
}

export interface HomeReportItem {
  id: string;
  title: string;
  /** 예: "9,900원" */
  priceLabel: string;
}

export interface HomeBriefing {
  /** 예: "서울 주요 구 6곳 중 4곳 하락, 평균 ▼4.9%" */
  text: string;
  /** 예: "기준일 2026.07" */
  asOfLabel: string;
  /** [950] 무엇을 잰 값인지 — 예: "REB 매매가격지수 전월비". 티커·지역 카드와 같은 기준임을 화면에 적는다. */
  basis: string;
}

export interface NewHomeData {
  /** 최신 서울(강남 대표) 매매가격지수 — 데이터 없으면 null */
  saleIndexSeoul: string | null;
  /** 은행권 변동금리 하단 (예: "3.62%") — 실공시 아닐 때 null */
  loanRate: string | null;
  /**
   * 위 loanRate 의 **공시 기준시점**(금감원 finlife `dcls_month`, "YYYY-MM").
   * loanRate 가 null 이면 같이 null 이다 — 값 없는 기준시점은 남기지 않는다.
   * 화면에서 이 값이 필요한 이유: 옆 칸의 기준금리는 일 단위(예: 2026.08.04)로
   * 갱신되는데 이 금리는 월 공시라, 둘을 나란히 놓으면 두 달 차이 나는 숫자가
   * 같은 시점처럼 읽힌다.
   */
  loanRateAsOf: string | null;
  /** KST 오늘 등록된 공개 임장노트 수(정확 카운트) — 조회 실패 시 null */
  notesToday: number | null;
  /**
   * 누적 공개 임장노트 수 — 홈 지표 카드용. "오늘 새 노트"(notesToday)는 활동이
   * 적은 날 구조적으로 0이라 신규 방문자에게 "빈 사이트" 인상을 준다(제품 리뷰
   * 실측). 누적 공개 노트 수는 같은 사실 위에서 더 의미 있는 값이며 0이 아니다.
   * 지어낸 수가 아니라 실카운트다 — 조회 실패 시 null.
   */
  publicNotesTotal: number | null;
  /** AI 시장 브리핑 — market_region_monthly 최근 등락 기반, 생성 불가 시 null */
  briefing: HomeBriefing | null;
  /**
   * KST 오늘의 행위 이벤트 수(계측 전용 이벤트 제외) — 조회 실패 시 null.
   * **사람 수가 아니다.** 왜 사람으로 세지 않는지는 loadActivityToday() 주석 참고.
   */
  activityToday: number | null;
  regions: HomeRegionCard[];
  /**
   * [1049] 서울 25개 구 매매가격지수 전월비(한국부동산원 월간) — 홈 막대 그래프. 브리핑과 같은 기준월·같은 계산
   * (lib/newui/home-briefing districtMovesFromIndexRows). 지수 시계열을 못 읽으면 null(그래프를 그리지 않는다).
   */
  seoulMoves: { period: string; rows: { id: string; name: string; pct: number }[] } | null;
  /**
   * [1002] regions 가 스냅샷이 아니라 마지막 월 집계 폴백일 때 true. 이때
   * `failed.regions` 는 false 다 — 데이터는 진짜고 시점만 오래됐다. 폴백까지
   * 실패하면 regionsStale=false · failed.regions=true 로 예전 그대로 실패를 말한다.
   */
  regionsStale: boolean;
  notes: HomeNoteItem[];
  posts: HomePostItem[];
  /** [1007] 최신 이웃 글 3건(사람의 기록) — 홈 동네이야기 블록. 0건이면 빈 상태(가짜 카드 없음) */
  stories: HomeStoryItem[];
  /** [950] 자동수집 뉴스 3건 — [1007] 홈 "오늘의 뉴스" 스트립(이야기와 다른 재질) */
  news: HomeNewsItem[];
  meetings: HomeMeetingItem[];
  reports: HomeReportItem[];
  /**
   * 조회 자체가 실패한 섹션. 빈 배열이 "아직 없음"인지 "못 불러옴"인지는
   * 배열만 봐서는 구분이 안 된다 — 화면이 둘을 다르게 말하려면 이 값이 필요하다.
   * 예전에는 전부 `.catch(() => [])` 라, DB 가 죽으면 홈이 "아직 올라온 글이
   * 없어요"라고 말했다. 글은 있는데 그렇게 말한 것이다.
   */
  failed: {
    regions: boolean;
    notes: boolean;
    posts: boolean;
    /** [1007] 이야기·뉴스는 같은 조회(readRelatedTownPosts)라 실패도 하나다 */
    town: boolean;
    meetings: boolean;
    reports: boolean;
  };
}

export const EMPTY_NEW_HOME_DATA: NewHomeData = {
  saleIndexSeoul: null,
  loanRate: null,
  loanRateAsOf: null,
  notesToday: null,
  publicNotesTotal: null,
  briefing: null,
  activityToday: null,
  regions: [],
  seoulMoves: null,
  regionsStale: false,
  notes: [],
  posts: [],
  stories: [],
  news: [],
  meetings: [],
  reports: [],
  /* 이 상수가 쓰이는 경로는 "로더가 통째로 실패했다" 하나뿐이다.
     그러니 전 섹션이 실패다 — 빈 데이터가 아니다. */
  failed: {
    regions: true,
    notes: true,
    posts: true,
    town: true,
    meetings: true,
    reports: true,
  },
};

/* [1002] CARD_REGIONS · formatEok · deltaOf · periodLabelOf 는 lib/newui/home-region-fallback
   (순수 모듈)로 옮겼다 — 스냅샷 카드와 월 집계 폴백 카드가 **같은 규칙**으로 만들어져야
   하고, 테스트가 server-only 없이 부를 수 있어야 해서다. 아래 두 export 는 그 래퍼다. */

/* 캡처 개선(2026-08-04) — 관심지역 행별 시세 칩이 이 포맷터를 재사용한다.
   포맷 규칙을 /api/home/personal 에 복사하면 홈 카드와 다른 숫자 얼굴이 된다. */
export function formatRegionPriceEok(won: number): string {
  return formatEok(won);
}
export function deltaOfChangePct(changePct: number | undefined): {
  delta: string;
  tone: DeltaTone;
} {
  return deltaOf(changePct);
}

/** 0~5 평균 점수 → 100점 만점 라벨 */
function noteScoreOf(note: PublicNoteCard): number {
  return Math.round(inspectionAverageScore(note.scores) * 20);
}

/* KST(UTC+9 고정·서머타임 없음) 오늘 0시의 UTC 시각.
   서버는 UTC 로 돌기 때문에 "오늘"을 서버 로컬로 재면 한국 시간 0~9시 사이에
   등록된 것이 전부 "어제"로 빠진다(lib/points/store-db.ts 의 kstDateString 과
   같은 이유). 홈의 "오늘" 두 숫자는 이 경계를 쓴다. */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function kstStartOfTodayIso(now: Date = new Date()): string {
  const kstNow = new Date(now.getTime() + KST_OFFSET_MS);
  const kstMidnight = Date.UTC(
    kstNow.getUTCFullYear(),
    kstNow.getUTCMonth(),
    kstNow.getUTCDate(),
  );
  return new Date(kstMidnight - KST_OFFSET_MS).toISOString();
}

/** "3.62~5.13%" → 3.62 */
function parseRateMin(range: string): number | null {
  const m = /([0-9]+(?:\.[0-9]+)?)/.exec(range);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) && v > 0 ? v : null;
}

async function loadSaleIndexSeoul(): Promise<string | null> {
  // 1순위: market_price_indices (REB 서울 아파트 매매지수, 월 단위 적재)
  try {
    const sb = getReadOnlySupabase();
    if (sb) {
      const { data, error } = await sb
        .from("market_price_indices")
        .select("value, month")
        .eq("index_type", "reb_apt_sale")
        .eq("region_code", "SEOUL")
        .not("value", "is", null)
        .order("month", { ascending: false })
        .limit(1);
      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0] as { value: unknown; month: unknown };
        const v = Number(row.value);
        /* [A006 2026-08-31] 기준월을 함께 쓴다. 이 표의 최신 행이 202605 인
           채로 석 달을 흘렀는데, 홈 티커는 "매매지수 서울 198.8" 을 시점 없이
           띄우고 있었다 — 5월 지수가 오늘 지수처럼 읽혔다. 값은 사실이어도
           시점을 감추면 지어낸 값과 다를 게 없다(기준금리·주담대에 시점을
           붙인 것과 같은 판단). */
        if (Number.isFinite(v) && v > 0) {
          const m = String(row.month ?? "");
          const label = /^\d{6}$/.test(m) ? ` (${m.slice(0, 4)}.${m.slice(4)})` : "";
          return `${v.toFixed(1)}${label}`;
        }
      }
    }
  } catch (e) {
    logger.error("[loadSaleIndexSeoul:indices]", e);
  }
  // 폴백: 시도 단위 적재가 없으면 "서울" 지역 주간 시계열에서 최신값을 쓴다.
  for (const candidate of ["seoul", "서울"]) {
    const rows = await getRegionSeries(candidate, "sale_index", "weekly", 1).catch(() => []);
    const latest = rows[rows.length - 1];
    /* [1054] 폴백에도 시점을 붙인다(위 [A006] 과 같은 이유 — 주간 지수라 "YYYY.MM.DD 주") */
    if (latest && Number.isFinite(latest.value)) {
      const d = String(latest.period ?? "");
      const label = /^\d{4}-\d{2}-\d{2}/.test(d) ? ` (${d.slice(0, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)} 주)` : "";
      return `${latest.value.toFixed(2)}${label}`;
    }
  }
  /* 여기까지 왔으면 서울 지수는 없는 것이다 — null("—") 로 둔다.
     예전엔 강남·마포·송파 3개 구 주간 지수를 평균해 돌려줬는데, 홈 KPI 는
     이 값을 "매매지수 서울" 라벨로 띄운다. 3개 구 평균은 서울 지수가 아니고,
     라벨에는 아무 단서도 없었다 — 평균을 지역 지표로 위장하는 것도
     지어낸 값이다 (facilities "전체/25" 제거와 같은 판단). */
  return null;
}

/* ---------- AI 시장 브리핑 (market_region_monthly, 1시간 캐시) ---------- */

interface MonthlyTrendRow {
  region_name: string | null;
  month: string | null;
  trend_delta_pct: number | string | null;
}

async function computeBriefing(): Promise<HomeBriefing | null> {
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from("market_region_monthly")
    .select("region_name, month, trend_delta_pct")
    .eq("deal_type", "trade")
    .eq("property_type", "apartment")
    .like("region_name", "서울%")
    .order("month", { ascending: false })
    .limit(80);
  if (error || !Array.isArray(data) || data.length === 0) return null;

  const rows = data as MonthlyTrendRow[];
  const latestMonth = rows[0]?.month;
  if (!latestMonth || !/^\d{6}$/.test(latestMonth)) return null;

  const deltas = new Map<string, number>();
  for (const r of rows) {
    if (r.month !== latestMonth || !r.region_name) continue;
    const d = Number(r.trend_delta_pct);
    if (!Number.isFinite(d) || deltas.has(r.region_name)) continue;
    deltas.set(r.region_name, d);
  }
  const n = deltas.size;
  if (n === 0) return null;

  const values = [...deltas.values()];
  const falling = values.filter((d) => d < -0.1).length;
  const rising = values.filter((d) => d > 0.1).length;
  const avg = values.reduce((a, b) => a + b, 0) / n;
  const arrow = avg > 0.05 ? "▲" : avg < -0.05 ? "▼" : "—";

  const lead =
    falling >= rising
      ? `서울 주요 구 ${n}곳 중 ${falling}곳 하락`
      : `서울 주요 구 ${n}곳 중 ${rising}곳 상승`;
  const avgLabel =
    arrow === "—" ? "평균 보합" : `평균 ${arrow}${Math.abs(avg).toFixed(1)}%`;
  const text = `${lead}, ${avgLabel}`;
  const asOfLabel = `기준일 ${latestMonth.slice(0, 4)}.${latestMonth.slice(4, 6)}`;
  return { text, asOfLabel, basis: "신고 실거래 평균가 전월비(거래 구성 변화 포함)" };
}

/* [950] 브리핑을 **티커·지역 카드와 같은 원천**(market_region_price · REB 지수 전월비)
   으로 만든다. 예전 computeBriefing 은 market_region_monthly(실거래 평균가 전월비,
   거래 구성 변화 포함)를 읽어 "서울 25곳 중 18곳 하락 ▼5.7%"(8월) 를 내놓았고, 바로
   위 티커는 같은 화면에서 "강남구 ▲0.6%"(7월 지수) 를 흘렸다 — 둘 다 사실이지만
   기준이 달라 읽는 사람에게는 데이터가 서로 모순돼 보였다(홈 비판 ⑥).
   같은 스냅샷에서 세면 문장과 숫자가 한 기준으로 맞는다. 옛 함수는 남겨 둔다
   (market_region_monthly 기반 문장이 필요한 화면이 생기면 basis 를 적어 쓰면 된다). */
function briefingFromSnapshots(
  snapshots: Map<string, RegionMarketSnapshot>,
): HomeBriefing | null {
  const deltas: number[] = [];
  let period: string | null = null;
  for (const d of SEOUL_DISTRICTS) {
    const snap = snapshots.get(d.id);
    const v = snap?.saleChangeMonthly;
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    deltas.push(v);
    if (!period && snap?.period) period = String(snap.period);
  }
  /* 서울 구 5곳 미만이면 "서울" 을 대표한다고 말하지 않는다 — 문장 규칙은 lib/newui/home-briefing.ts 한 곳 */
  return briefingFromDeltas(deltas, period ?? "");
}

/**
 * [1009 · H 리뷰] 홈 카드 곁값 — market_region_series 세 갈래를 **한 캐시(1시간)**로 읽는다.
 *  ① 주간 매매가격지수(카드 4곳) — 스파크라인. 예전 attachRegionSparks 는 캐시 없이 카드마다 1회씩(ISR 재생성마다 최대 4회) 읽었다.
 *  ② 부동산원 월간 거래량(카드 4곳) — 거래 건수를 **제 달**과 함께(스냅샷 trade_count 는 기준월과 다른 달 값이었다).
 *  ③ 부동산원 월간 매매가격지수(서울 25개 구 + 카드 지역, 최근 3개월) — 브리핑과 월 집계 카드의 등락이 같은 행을 쓴다.
 * 모양 맞추기는 순수 함수(lib/newui/home-region-fallback cardSeriesFromRows · applyCardSeries). 실패는 던져 캐시에 남기지 않는다.
 */
const loadCardSeriesCached = unstable_cache(
  async (): Promise<CardSeries | null> => {
    const sb = getReadOnlySupabase();
    if (!sb) return null;
    const cardIds = CARD_REGIONS.map((t) => t.id);
    const indexIds = [...new Set([...SEOUL_DISTRICTS.map((d) => d.id), ...cardIds])];
    const read = (metric: string, periodType: string, ids: string[], limit: number) =>
      sb
        .from("market_region_series")
        .select("region_id, period, value")
        .eq("property_type", "apt")
        .eq("source", "reb") // [1054] 화면 각주가 "한국부동산원"이다 — 다른 원천(KB 적재)이 섞이지 않게 고정
        .eq("metric", metric)
        .eq("period_type", periodType)
        .in("region_id", ids)
        .order("period", { ascending: false })
        .limit(limit);
    const [weekly, trades, index] = await Promise.all([
      read("sale_index", "weekly", cardIds, cardIds.length * 20),
      read("trade_count", "monthly", cardIds, cardIds.length * 3),
      read("sale_index", "monthly", indexIds, indexIds.length * 3),
    ]);
    if (weekly.error) throw new Error(`market_region_series(주간 지수) 조회 실패: ${weekly.error.message}`);
    if (trades.error) throw new Error(`market_region_series(월간 거래량) 조회 실패: ${trades.error.message}`);
    if (index.error) throw new Error(`market_region_series(월간 지수) 조회 실패: ${index.error.message}`);
    return cardSeriesFromRows({ weekly: weekly.data, trades: trades.data, index: index.data }, 16);
  },
  ["home-card-series-v1"],
  { revalidate: 3600 },
);

async function loadCardSeries(where: string): Promise<CardSeries | null> {
  try {
    return await loadCardSeriesCached();
  } catch (err) {
    logger.warn(`[${where}] 카드 시계열(스파크라인·거래량·지수) 조회 실패 — 곁값 없이`, err);
    return null;
  }
}

const SEOUL_DISTRICT_IDS = new Set(SEOUL_DISTRICTS.map((d) => d.id));

/**
 * [1009 · H] 브리핑 폴백 — 스냅샷의 서울 구 행이 비어(운영 실측: 25개 구 전부 sale_change null) 스냅샷 브리핑이 늘 null 이었다.
 * 같은 원천(부동산원 월간 매매가격지수)의 서울 구 행으로 구마다 전월비를 구한다(위 카드 곁값 캐시의 ③).
 */
function briefingFromCardSeries(series: CardSeries | null): HomeBriefing | null {
  if (!series) return null;
  return briefingFromIndexRows(
    series.index.filter((r) => r.region_id && SEOUL_DISTRICT_IDS.has(String(r.region_id))),
    { basis: "한국부동산원 월간 매매가격지수 · 구별 전월비의 단순 평균(지역 카드 등락과 같은 기준)" },
  );
}

/** [1049] 서울 25개 구 전월비 — 브리핑과 같은 행 · 같은 기준월. 이름은 SEOUL_DISTRICTS 그대로 */
function seoulMovesFromCardSeries(series: CardSeries | null): NewHomeData["seoulMoves"] {
  if (!series) return null;
  const r = districtMovesFromIndexRows(
    series.index.filter((x) => x.region_id && SEOUL_DISTRICT_IDS.has(String(x.region_id))),
  );
  if (!r) return null;
  const names = new Map(SEOUL_DISTRICTS.map((d) => [d.id, d.name]));
  const rows = r.moves
    .map((m) => ({ id: m.id, name: names.get(m.id) ?? m.id, pct: Math.round(m.pct * 100) / 100 }))
    .sort((a, b) => b.pct - a.pct);
  return rows.length >= 5 ? { period: r.period, rows } : null;
}

const loadBriefingCached = unstable_cache(
  async () => {
    try {
      return await computeBriefing();
    } catch (e) {
      logger.error("[computeBriefing]", e);
      return null;
    }
  },
  ["newui-home-briefing"],
  { revalidate: 3600 },
);
void loadBriefingCached; // 950: 홈은 briefingFromSnapshots 를 쓴다(위 주석). 참조만 남겨 삭제를 막는다.

/* ---------- 오늘 활동 (platform_activity_events, KST 오늘) ---------- */

/**
 * 예전 이름은 `loadActiveNow` 였고 화면에는 **"접속 중 N명"** 으로 나갔다.
 * 그 숫자는 사람 수가 아니었다.
 *
 * ── 무엇이 틀렸나 (2026-08-06 실측) ────────────────────────────────────
 * 그 함수는 최근 15분 행을 최대 5,000건 끌어와 `metadata.session_id ?? user_email
 * ?? row.id` 로 중복을 제거했다. 그런데 표 전체 8,261행 중 `session_id` 가 있는
 * 행은 **4건**뿐이고, 이메일이 있는 행은 1,620건이다. 나머지는 전부 `row.id` 로
 * 떨어진다 — **행 하나가 사람 한 명**이 된다는 뜻이다. 게다가 최근 14일 이벤트의
 * 사실상 전량이 `viewport_group_change`(창 크기 그룹이 바뀔 때 쏘는 계측)이라,
 * 15분 최대 버킷은 **이벤트 153건 / 전부 비로그인 / 로그인 이메일 최대 2개**였다.
 * 즉 화면에는 "접속 중 153명"이 뜰 수 있었고, 실제 사람은 한두 명이었다.
 *
 * ── 왜 "사람 수"로 고치지 않았나 ──────────────────────────────────────
 * 사람을 세려면 브라우저마다 붙는 방문자 키가 있어야 한다. 이 저장소는 그 키
 * (`page_view_events.session_key`·`visitor_key`)를 **분석 동의 뒤에서만** 수집하기로
 * 이미 정해 두었다(app/api/metrics/pageview/route.ts). 그리고 그 표는 오늘 기준
 * 총 55행 — 최근 15분 0행이다. 동의 없이 새 식별자를 심으면 그 결정을 뒤집는 것이고,
 * 동의된 표만 쓰면 이번엔 100배 과소집계가 된다. **정직하게 셀 수 없는 숫자는
 * 세는 척하지 않는다** — 그래서 라벨을 데이터에 맞췄다.
 *
 * 지금 세는 것: KST 오늘 0시 이후의 **행위 이벤트 수**. 계측 전용 이벤트는 뺀다
 * (창 크기 변화는 사용자가 한 일이 아니다). `head: true` 정확 카운트라 행을
 * 한 건도 가져오지 않는다 — 5,000행 상한(최적화 6)도 함께 사라진다.
 */

/** 사람의 행위가 아니라 계측 자체인 이벤트 — "활동"에서 뺀다. */
const INSTRUMENTATION_EVENTS = ["viewport_group_change"] as const;

async function loadActivityToday(): Promise<number | null> {
  // 이벤트 테이블은 select 정책이 없어 Service Role 로만 조회 가능
  const sb = getServiceSupabase();
  if (!sb) return null;
  const { count, error } = await sb
    .from("platform_activity_events")
    .select("id", { count: "exact", head: true })
    .gte("created_at", kstStartOfTodayIso())
    .not("event_name", "in", `(${INSTRUMENTATION_EVENTS.join(",")})`);
  /* 조회 실패는 0건이 아니다 — null 로 올려 화면이 "—"로 말하게 한다. */
  if (error || typeof count !== "number") return null;
  return count;
}

/* ---------- 오늘 새 노트 (inspection_notes, KST 오늘) ---------- */

/**
 * 예전에는 `listPublicNotes(10)` 가 돌려준 10건 중 오늘 것을 세었다. 홈 목록에
 * 3건만 쓰려고 10건만 받아오는 조회였으므로, **오늘 11건이 올라와도 화면은 영원히
 * 10건**이었다. 목록용 조회와 카운트용 조회는 다른 질문이다.
 */
async function countPublicNotesToday(): Promise<number | null> {
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  const { count, error } = await sb
    .from("inspection_notes")
    .select("id", { count: "exact", head: true })
    .eq("is_public", true)
    .gte("created_at", kstStartOfTodayIso());
  if (error || typeof count !== "number") return null;
  return count;
}

/** 누적 공개 임장노트 수 — 홈 지표 카드용(오늘 0이어도 의미 있는 실카운트). */
async function countPublicNotesTotal(): Promise<number | null> {
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  const { count, error } = await sb
    .from("inspection_notes")
    .select("id", { count: "exact", head: true })
    .eq("is_public", true);
  if (error || typeof count !== "number") return null;
  return count;
}

/* ---------- 지역 시세 카드 (스냅샷 → 카드) ---------- */

/** 스냅샷 맵에서 홈 지역 시세 카드를 만든다. DB 접근 없음(순수 변환). */
function buildRegionCards(
  snapshots: Map<string, RegionMarketSnapshot>,
): HomeRegionCard[] {
  const regions: HomeRegionCard[] = [];
  for (const target of CARD_REGIONS) {
    const snap = snapshots.get(target.id);
    if (!snap) continue;
    const priceWon = snap.avgSale ?? snap.medianSale;
    if (typeof priceWon !== "number" || priceWon <= 0) continue;
    /* [1009 · H 리뷰] 등락은 **월간** 지수 전월비만 — 예전엔 월간이 비면 주간(전주 대비)을 "전월 대비"로 적었다.
       월간이 비면 곁값 캐시의 같은 지수 전월비로 채운다(applyCardSeries). 거래 건수는 스냅샷 trade_count 를 쓰지 않는다 —
       기준월(지수 달, 예 202608)이 아니라 부동산원 거래량 시계열 최신 달(202607) 값이었다(남양주 "8월 2,646건"은 7월 값). */
    const change = snap.saleChangeMonthly;
    const changePct = typeof change === "number" && Number.isFinite(change) ? change : null;
    const { delta, tone } = deltaOf(changePct ?? undefined);
    const periodLabel = periodLabelOf(snap.period);
    regions.push({
      id: target.id,
      name: target.name,
      meta: `${target.city}${periodLabel ? ` (${periodLabel})` : ""}`,
      periodLabel,
      price: formatEok(priceWon),
      delta,
      tone,
      href: `/map?region=${encodeURIComponent(target.name)}`,
      spark: [],
      city: target.city,
      trades: null,
      tradesYm: null,
      changePct,
      changeBasis: "index",
      changeYm: changePct !== null && /^\d{6}$/.test(String(snap.period)) ? String(snap.period) : null,
    });
  }
  return regions;
}

/* ---------- [1002] 지역 시세 카드 폴백 (market_region_monthly, 마지막 온전한 달) ---------- */

/**
 * 스냅샷(market_region_price)이 실패하거나 0건일 때의 폴백. 신고 실거래 월 집계에서
 * 카드 지역 4곳의 **거래 10건 이상인 가장 최근 달**로 카드를 만든다(순수 변환은
 * lib/newui/home-region-fallback). 실패·0건은 빈 배열 — 호출부가 예전 실패 경로를 탄다.
 *
 * 왜 40행인가: 지역 4곳 × 최근 10개월. 당월이 부분 집계(예: 202609 거래 4건)라
 * 건너뛰어도 그 앞 달이 넉넉히 들어온다. 같은 표를 읽는 computeBriefing 과 달리
 * 여기서는 region_name 을 정확히 4개로 좁힌다.
 */
async function loadRegionCardsFallback(): Promise<HomeRegionCard[]> {
  const sb = getReadOnlySupabase();
  if (!sb) return [];
  const names = CARD_REGIONS.map((t) => CARD_REGION_MONTHLY_NAMES[t.id]).filter(Boolean);
  if (names.length === 0) return [];
  const { data, error } = await sb
    .from("market_region_monthly")
    .select("region_name, month, transaction_count, avg_deal_amount_krw, trend_delta_pct")
    .eq("deal_type", "trade")
    .eq("property_type", "apartment")
    .in("region_name", names)
    .order("month", { ascending: false })
    .limit(names.length * 10); /* [1022] 지역 수 × 최근 10개월 */
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  /* [1009 · H] 신고 기한이 지난 달만 — 신고 중인 달의 반쪽 평균을 카드에 올리지 않는다 */
  return regionCardsFromMonthly(data as MonthlyRow[], CARD_REGIONS, { now: new Date() });
}

/**
 * [1009 · H] 스냅샷이 **일부 지역만** 값이 있을 때(운영: 서울 3구 부동산원 행이 비어 있다) 빈 칸을 월 집계 카드로 채운다.
 * 월 집계는 하루 한 번 바뀌는 표라 1시간 데이터 캐시(홈 ISR 5분·로그인 홈 /api/home/personal 이 같은 값을 쓴다).
 * 실패는 던져서 캐시에 남기지 않고, 여기서 삼켜 스냅샷 카드만 그대로 둔다(예전과 같은 화면).
 */
/* [1010] 1시간 → 1일 + market 태그. 이 캐시가 /analysis 의 실질 TTL 이었다(fetch·데이터 캐시
   중 가장 작은 값이 라우트 revalidate 의 뚜껑이 된다). 실거래 적재가 market 태그를 비운다. */
const loadRegionCardsFallbackCached = unstable_cache(loadRegionCardsFallback, ["home-region-fill-v2"], {
  revalidate: 86_400,
  tags: ["market"],
});

async function fillFromMonthly(cards: HomeRegionCard[], where: string): Promise<HomeRegionCard[]> {
  if (cards.length >= CARD_REGIONS.length) return cards;
  try {
    const fallback = await loadRegionCardsFallbackCached();
    const merged = fillMissingRegionCards(cards, fallback, CARD_REGIONS);
    if (merged.length > cards.length) {
      logger.warn(`[${where}] 스냅샷 값이 빈 지역 ${merged.length - cards.length}곳을 월 집계로 채움`);
    }
    return merged;
  } catch (err) {
    logger.warn(`[${where}] 빈 지역 월 집계 채우기 실패 — 스냅샷 카드만`, err);
    return cards;
  }
}

/**
 * 스냅샷 실패 뒤에 부른다. 폴백 카드가 1장 이상이면 그 카드를(경고 로그와 함께),
 * 폴백도 실패·0건이면 빈 배열을 돌려준다 — 그때는 호출부가 "조회 실패"를 그대로 말한다.
 * 폴백의 예외는 여기서 삼킨다: 스냅샷도 죽고 월 집계도 죽은 상황에서 홈 전체가
 * 죽을 이유는 없다.
 */
async function regionCardsAfterSnapshotFailure(where: string): Promise<HomeRegionCard[]> {
  try {
    const cards = await loadRegionCardsFallback();
    if (cards.length > 0) {
      logger.warn(
        `[${where}] 지역 스냅샷 실패 → market_region_monthly 마지막 월 집계로 폴백`,
        { cards: cards.length, months: cards.map((c) => c.periodLabel) },
      );
    } else {
      logger.warn(`[${where}] 지역 스냅샷 실패 · 월 집계 폴백도 0건 — 실패로 표시`);
    }
    return cards;
  } catch (err) {
    logger.warn(`[${where}] 지역 스냅샷 실패 · 월 집계 폴백 조회도 실패 — 실패로 표시`, err);
    return [];
  }
}

/**
 * 최적화 27 — **지역 시세 카드만** 필요한 소비자를 위한 최소 로더.
 *
 * `/api/home/personal` 은 관심지역 1건을 매칭하려고 `loadNewHomeData()` 를
 * 통째로 불렀다. 그 함수는 7갈래를 병렬로 돌리는데, 여기서 실제로 쓰이는 건
 * `getAllRegionSnapshots()` 하나뿐이고 나머지는 전부 버려졌다. 그중 넷은
 * 캐시가 없어 **로그인 홈 방문마다** 실제로 DB 를 때렸다:
 *   · listPublicNoteCards(10) — inspection_notes (당시엔 select("*") 였다 — 최적화 8)
 *   · loadActiveNow()      — platform_activity_events 최대 5,000행(metadata 포함)
 *   · loadSaleIndexSeoul() — market_price_indices 조회
 *   · getMortgageRates()   — public_data_cache 조회
 * 지역 카드는 스냅샷 맵의 순수 변환이므로 나머지를 부를 이유가 없다.
 *
 * 실패와 "카드 0장"을 구분해야 해서 `null` 을 실패로 쓴다 — 빈 배열로 뭉개면
 * 호출부가 조회 실패를 "해당 지역 없음"으로 오인한다.
 *
 * [1002] 스냅샷이 실패·0건이면 월 집계 폴백(카드에 `stale: true`)을 먼저 시도하고,
 * 그것마저 없을 때만 null 이다 — 홈(loadNewHomeDataInternal)과 같은 판정.
 */
export async function loadHomeRegionCards(): Promise<HomeRegionCard[] | null> {
  /* [1009 · H 리뷰] 홈과 같은 곁값(거래 건수의 제 달 · 등락 기준 통일)을 붙인다 — 로그인 홈의 "오늘의 한 줄"이 이 카드를 쓴다 */
  const withSeries = async (cards: HomeRegionCard[]) => {
    const series = await loadCardSeries("loadHomeRegionCards");
    return series ? applyCardSeries(cards, series) : cards;
  };
  try {
    const snapshots = await getAllRegionSnapshots();
    if (snapshots.size > 0) {
      return withSeries(await fillFromMonthly(buildRegionCards(snapshots), "loadHomeRegionCards"));
    }
    /* 0건은 준비 중이 아니라 조회 이상이다 — loadNewHomeDataInternal 과 동일 판정.
       아래 폴백으로 떨어진다. */
  } catch (err) {
    logger.error("[loadHomeRegionCards] 지역 스냅샷 조회 실패", err);
  }
  const fallback = await regionCardsAfterSnapshotFailure("loadHomeRegionCards");
  return fallback.length > 0 ? withSeries(fallback) : null;
}

async function loadNewHomeDataInternal(): Promise<NewHomeData> {
  /* 실패를 삼키되 "삼켰다는 사실"은 남긴다. 아래 failed 로 화면까지 전달된다. */
  let regionsFailed = false;
  let notesFailed = false;
  let townFailed = false;
  const [
    home,
    snapshots,
    publicNotes,
    saleIndexSeoul,
    mortgage,
    newsPosts,
    activityToday,
    notesToday,
    publicNotesTotal,
  ] = await Promise.all([
      loadHomeData().catch((err): HomeData => {
        logger.error("[loadNewHomeData] loadHomeData 실패", err);
        return EMPTY_HOME_DATA;
      }),
      getAllRegionSnapshots().catch((err) => {
        logger.error("[loadNewHomeData] 지역 스냅샷 조회 실패", err);
        regionsFailed = true;
        return new Map<string, never>();
      }),
      /* 최적화 30 — 홈은 최대 3건만 쓴다. 50행(전 컬럼)을 끌어오던 것을 10행으로.
         (여유분은 비공개 전환 등 후처리 필터 대비)
         최적화 8 — 그 10행이 `select("*")` 였다. 오늘 실측(공개노트 8건):
         전 컬럼 143,707B 중 body_md 만 77,943B, metadata 15,524B, check_items
         7,434B … 반면 홈이 실제로 쓰는 건 id·title·apt_name·점수 5개뿐이라
         1,439B 다. 100배를 받아서 99%를 버리고 있었다. 카드용 조회로 바꾼다. */
      listPublicNoteCards(10).catch((err): PublicNoteCard[] => {
        logger.error("[loadNewHomeData] 공개 임장노트 조회 실패", err);
        notesFailed = true;
        return [];
      }),
      loadSaleIndexSeoul().catch(() => null),
      getMortgageRates().catch(() => null),
      /* [950] 자동수집 뉴스 — 커뮤니티 글이 비어 있을 때의 대체 읽을거리(5분 데이터 캐시) */
      readRelatedTownPosts().catch((err): Awaited<ReturnType<typeof readRelatedTownPosts>> => {
        logger.error("[loadNewHomeData] 뉴스 목록 조회 실패", err);
        townFailed = true;
        return [];
      }),
      loadActivityToday().catch((): number | null => null),
      countPublicNotesToday().catch((): number | null => null),
      countPublicNotesTotal().catch((): number | null => null),
    ]);

  // ── 지역 시세 카드 (market_region_price 스냅샷) ──
  /* 스냅샷 0건은 "데이터 준비 중"이 아니라 조회 이상이다(키 부재·ETL 재적재
     창 — 운영에서 이 표가 정말로 빈 적은 없다). 예전엔 이 경우 EmptyState
     ("준비되면 표시됩니다")로 나가 실패가 준비 중으로 위장됐다(2026-08-04
     소유자 캡처). 실패로 분류해 "지금 불러오기 실패"로 말한다. */
  /* [1133] 단, 새로 만든 DB(실거래 0건 · 수집 시작 전)는 정말로 빈 것이다 — 그때는 실패가 아니라 "없음" */
  if (!regionsFailed && snapshots.size === 0 && !(await isCollectingFromEmpty("market_region_price"))) regionsFailed = true;
  let regions = buildRegionCards(snapshots);
  /* [1002] 스냅샷 실패 → 월 집계 폴백. 카드가 1장이라도 나오면 그건 실패가 아니라
     "오래된 실측"이다(regionsStale). 폴백도 비면 예전처럼 실패로 말한다. */
  let regionsStale = false;
  if (regionsFailed) {
    const fallback = await regionCardsAfterSnapshotFailure("loadNewHomeData");
    if (fallback.length > 0) {
      regions = fallback;
      regionsStale = true;
      regionsFailed = false;
    }
  } else {
    /* [1009 · H] 스냅샷은 성공했지만 값이 빈 지역(서울 3구) — 카드가 1장만 나가던 것을 월 집계로 채운다 */
    regions = await fillFromMonthly(regions, "loadNewHomeData");
  }
  /* 곁값(스파크라인 · 거래 건수의 제 달 · 월 집계 카드 등락을 부동산원 지수로)은 폴백 카드에도 붙인다
     (별도 표 market_region_series — 살아 있을 수 있다). 1시간 캐시 한 벌 */
  const cardSeries = await loadCardSeries("loadNewHomeData");
  if (cardSeries) regions = applyCardSeries(regions, cardSeries);

  // ── 공개 임장노트 (inspection_notes) ──
  /* [950] 사람(이웃) 노트를 Lab 데이터 노트보다 앞에 둔다 — 최신순은 유지하되
     종류로 먼저 가른다. 10건 중 사람 노트가 하나라도 있으면 홈 3칸에 반드시 들어간다. */
  const notes: HomeNoteItem[] = toHomeNotes(publicNotes);
  /* [950] 브리핑은 지역 카드와 같은 스냅샷에서 센다 — 한 화면 한 기준.
     [1009 · H] 스냅샷이 비어 못 세면 같은 부동산원 지수의 월간 시계열로(위 카드 곁값 캐시 · briefingFromCardSeries) */
  const briefing = briefingFromSnapshots(snapshots) ?? briefingFromCardSeries(cardSeries);
  /* [1049] 서울 구별 전월비 막대 — 위 카드 곁값 캐시의 월간 지수(③)를 그대로(추가 조회 0) */
  const seoulMoves = seoulMovesFromCardSeries(cardSeries);
  const news: HomeNewsItem[] = newsPosts
    .filter((p) => !isStoryPost(p)) // 뉴스만 — 사람 글은 아래 stories 가 맡는다(같은 판정의 반대)
    .slice(0, 3)
    .map((p) => {
      const iso = p.sourcePublishedAt || p.createdAt || null;
      return {
        id: String(p.id),
        title: String(p.title ?? ""),
        source: p.sourceName ? String(p.sourceName) : null,
        when: iso ? String(iso).slice(0, 10).replace(/-/g, ".") : null,
        publishedAt: iso ? String(iso) : null,
        image: newsImageUrl(p),
      };
    });
  /* [1007] 이웃 글 — 같은 배열에서 사람 글만(readRelatedTownPosts 는 posts 스토어를 병합한다).
     link_only 제외, 숨김(신고 누적)은 posts.visibility='hidden' 을 따로 물어야 안다(rowToPost 가
     그 값을 undefined 로 접는다 — lib/town/story.ts listStoryPosts 와 같은 절차). 후보가 0건이면
     그 질의도 없다 — 지금 운영(사람 글 0건)에서는 추가 왕복이 없다. */
  const storyCandidates = newsPosts
    .filter((p) => isStoryPost(p) && p.visibility !== "link_only")
    .slice(0, 6);
  const hiddenIds =
    storyCandidates.length > 0
      ? await listHiddenPostIds(storyCandidates.map((p) => p.id)).catch(() => new Set<string>())
      : new Set<string>();
  const stories: HomeStoryItem[] = storyCandidates
    .filter((p) => !hiddenIds.has(p.id))
    .slice(0, 3)
    .map((p) => ({
      id: String(p.id),
      title: String(p.title ?? ""),
      author: (p.authorLabel || "이웃").trim() || "이웃",
      region: [p.city, p.district].filter(Boolean).join(" ").trim() || null,
      createdAt: String(p.createdAt),
      comments: Math.max(0, Number(p.commentCount) || 0),
      photos: postAttachments(p).length,
    }));
  /* notesToday 는 위 Promise.all 의 countPublicNotesToday() 결과다 — 목록(3건)과
     같은 조회에서 세지 않는다. 목록은 10건만 받아오므로 오늘 11건째부터는
     영원히 10건으로 굳었다. */

  // ── 동네이야기 인기글 (posts 테이블, loadHomeData 정렬 그대로) ──
  const posts: HomePostItem[] = home.posts.slice(0, 3).map((p, i) => ({
    id: p.id,
    rank: i + 1,
    title: p.title,
    comments: p.commentCount,
  }));

  // ── 임장 모임 · 전문가 리포트 (사이드바) ──
  const meetings: HomeMeetingItem[] = home.meetings.slice(0, 2).map((m) => ({
    id: m.id,
    label: `${m.title} · ${m.scheduleLabel} · ${m.currentMembers}/${m.maxMembers}`,
  }));
  const reports: HomeReportItem[] = home.reports.slice(0, 2).map((r) => ({
    id: r.id,
    title: r.title,
    priceLabel: r.price > 0 ? `${r.price.toLocaleString("ko-KR")}원` : "무료",
  }));

  // ── 대출금리 (finlife 공시 — 실공시일 때만) ──
  let loanRate: string | null = null;
  /* 기준시점은 값이 실제로 만들어졌을 때만 붙인다 — 금리는 못 구했는데
     "2026.06 기준"만 남으면 없는 숫자에 날짜를 다는 꼴이 된다. */
  let loanRateAsOf: string | null = null;
  if (mortgage && mortgage.live) {
    const mins = mortgage.rates
      .map((r) => parseRateMin(r.variable))
      .filter((v): v is number => v !== null);
    if (mins.length > 0) {
      loanRate = `${Math.min(...mins).toFixed(2)}%`;
      loanRateAsOf = mortgage.asOf ?? null;
    }
  }

  return {
    saleIndexSeoul,
    loanRate,
    loanRateAsOf,
    notesToday,
    publicNotesTotal,
    briefing,
    activityToday,
    regions,
    seoulMoves,
    regionsStale,
    notes,
    posts,
    stories,
    news,
    meetings,
    reports,
    failed: {
      regions: regionsFailed,
      notes: notesFailed,
      posts: home.failedSources.includes("posts"),
      town: townFailed,
      meetings: home.failedSources.includes("meetings"),
      reports: home.failedSources.includes("reports"),
    },
  };
}

/** 홈 RSC 가 어떤 오류에도 죽지 않도록 하는 안전 로더 */
/** [1218 · 3] 홈 썸네일 아래 단지 이름 — apt_name 이 있으면 그것, 없으면 제목 앞머리를 짧게 자른다.
 *  제목 꼴: "단지명 [면적] 임장노트 · 2026년 11월" · Lab "e편한세상다산 실거래가·시세(Lab #120)". 둘 다 못 얻으면 지역 */
export function homeNoteAptName(n: { title: string; aptName: string | null; region: string }): string {
  const apt = n.aptName?.trim();
  if (apt) return apt;
  const head = n.title.split(/\s*\[|\s*\(|\s+(?:실거래|임장노트|시세)|\s+[·—-]\s/)[0]?.trim() ?? "";
  return head || n.region;
}

/** [1216] 공개 노트 카드 → 홈 노트 줄(사람 노트 먼저 · 최대 6) — loadNewHomeData · loadHomeNotes 가 같이 쓴다 */
function toHomeNotes(publicNotes: PublicNoteCard[]): HomeNoteItem[] {
  return publicNotes
    .map((n) => {
      const score = noteScoreOf(n);
      return {
        id: n.id,
        /* [1015 · 규칙 D] 단지명은 메타 줄(region)에 — 제목에 "단지 — 제목" 으로 잇지 않는다 */
        title: n.title,
        score: `${score}점`,
        hot: score >= NOTE_SCORE_HIGH,
        kind: (isLabNoteLabel(n.authorLabel) ? "lab" : "user") as HomeNoteItem["kind"],
        cover: n.cover,
        region: [n.region, n.aptName && !n.title.includes(n.aptName) ? n.aptName : null].filter(Boolean).join(" · "),
        aptName: homeNoteAptName(n),
      };
    })
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "user" ? -1 : 1))
    /* [1216] 노트 중심 홈의 공개 임장노트 격자 — 3 → 6(폰 2열 × 3줄 · PC 3열 × 2줄, 빈 칸 없이) */
    .slice(0, 6);
}

/** [1216 · 노트 중심 홈] 홈은 공개 노트 · 총 편수만 쓴다 — 시세 · 뉴스 · 브리핑까지 받는 loadNewHomeData 대신 이것만.
 *  실패는 failed 로(빈 목록과 "못 불러옴"은 다른 사실) */
export async function loadHomeNotes(): Promise<{ notes: HomeNoteItem[]; publicNotesTotal: number | null; failed: boolean }> {
  let failed = false;
  const [cards, total] = await Promise.all([
    listPublicNoteCards(10).catch((err): PublicNoteCard[] => {
      logger.error("[loadHomeNotes] 공개 임장노트 조회 실패", err);
      failed = true;
      return [];
    }),
    countPublicNotesTotal().catch((): number | null => null),
  ]);
  return { notes: toHomeNotes(cards), publicNotesTotal: total, failed };
}

export async function loadNewHomeData(): Promise<NewHomeData> {
  try {
    return await loadNewHomeDataInternal();
  } catch (err) {
    logger.error("[loadNewHomeData]", err);
    return EMPTY_NEW_HOME_DATA;
  }
}
